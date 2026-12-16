#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — Customer Plug-and-Play External USB HDD/SSD Auto-Mounter
# ==============================================================================
# Safe, non-destructive external storage mounter triggered automatically by:
#   1) sudo bash scripts/install-raspberry-pi.sh (during installation)
#   2) systemd boot unit mynas-usb-automount-boot.service (on Pi boot)
#   3) udev rule 99-mynas-storage.rules (when customer plugs in a USB HDD/SSD)
#   4) Admin UI button "Detect & Mount / Remount HDD / SSD"
#
# Strict Safety Guarantees:
#   - NEVER formats, partitions, or erases any drive.
#   - NEVER touches the Raspberry Pi SD card (mmcblk*) or OS root disk.
#   - NEVER hijacks /mnt/mynas-data unless explicit --remount is requested.
#   - Works reliably with ALL USB-to-SATA / UASP enclosures (Seagate, WD, SanDisk,
#     Samsung, etc.), even when UASP hides lsblk TRAN=usb!
# ==============================================================================

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run mynas-usb-automount.sh with sudo/root." >&2
  exit 1
fi

MODE="device"
TARGET_DEV=""
NO_RESTART=false
FORCE_REMOUNT=false
MOUNT_POINT="${MYNAS_DATA_ROOT:-/mnt/mynas-data}"

for arg in "$@"; do
  case "${arg}" in
    --scan)
      MODE="scan"
      ;;
    --remount)
      MODE="scan"
      FORCE_REMOUNT=true
      ;;
    --no-restart)
      NO_RESTART=true
      ;;
    /mnt/*)
      MOUNT_POINT="${arg}"
      ;;
    *)
      if [[ -z "${TARGET_DEV}" ]]; then
        TARGET_DEV="${arg}"
      fi
      ;;
  esac
done

# Reject path traversal segments in mount target
if [[ "${MOUNT_POINT}" != /mnt/* || "${MOUNT_POINT}" == *".."* ]]; then
  echo "Refusing unsafe mount point: ${MOUNT_POINT}" >&2
  exit 1
fi

mkdir -p "${MOUNT_POINT}"

# Safety guard #1: Never disturb an already-mounted drive unless explicit --remount was requested
if mountpoint -q "${MOUNT_POINT}"; then
  if [[ "${FORCE_REMOUNT}" == "true" ]]; then
    echo "[MyNAS Auto-Mount] Syncing & cleanly unmounting ${MOUNT_POINT} before remount..."
    sync
    if ! umount "${MOUNT_POINT}" 2>/dev/null; then
      echo "ERROR: ${MOUNT_POINT} is currently busy (active upload or open folder). Pause uploads and try Remount again." >&2
      exit 3
    fi
  else
    echo "[MyNAS Auto-Mount] ${MOUNT_POINT} is already mounted ($(findmnt -n -o SOURCE,FSTYPE --target "${MOUNT_POINT}" 2>/dev/null || echo ok))."
    exit 0
  fi
fi

# Determine the OS root disk so we NEVER touch it (even if booting Pi 5 from USB/NVMe)
ROOT_SOURCE="$(findmnt -n -o SOURCE / 2>/dev/null || true)"
ROOT_DISK="$(lsblk -dn -o PKNAME "${ROOT_SOURCE}" 2>/dev/null | tr -d '[:space:]' || true)"

is_valid_external_data_partition() {
  local part="$1"
  [[ -b "${part}" ]] || return 1

  # Never touch SD card, loop, RAM, or zram devices
  if [[ "${part}" == /dev/mmcblk* || "${part}" == /dev/loop* || "${part}" == /dev/ram* || "${part}" == /dev/zram* ]]; then
    return 1
  fi

  local type pkname cur_mp fstype uuid size tran
  type="$(lsblk -dn -o TYPE "${part}" 2>/dev/null | tr -d '[:space:]' || true)"
  [[ "${type}" == "part" || "${type}" == "disk" ]] || return 1

  # If this is a whole disk that already has child partitions, prefer its partitions instead
  if [[ "${type}" == "disk" ]]; then
    local child_count
    child_count="$(lsblk -rn -o TYPE "${part}" 2>/dev/null | grep -c '^part$' || true)"
    if [[ "${child_count}" -gt 0 ]]; then
      return 1
    fi
  fi

  pkname="$(lsblk -dn -o PKNAME "${part}" 2>/dev/null | tr -d '[:space:]' || true)"
  if [[ -n "${ROOT_DISK}" && ( "${pkname}" == "${ROOT_DISK}" || "${part}" == "/dev/${ROOT_DISK}" || "${part}" == "/dev/${ROOT_DISK}"[0-9p]* ) ]]; then
    return 1
  fi

  # Never touch OS system mounts (/, /boot, /boot/firmware, swap)
  cur_mp="$(findmnt -n -o TARGET --source "${part}" 2>/dev/null || true)"
  case "${cur_mp}" in
    /|/boot|/boot/*|/usr|/var|/home|"[SWAP]")
      return 1
      ;;
  esac

  # On Raspberry Pi 5, /dev/sd* disks are always external USB drives (even when UASP bridges omit TRAN=usb).
  # For non-/dev/sd* disks (e.g. USB NVMe), verify transport is USB.
  if [[ "${part}" != /dev/sd* ]]; then
    local parent_dev="${part}"
    [[ -n "${pkname}" ]] && parent_dev="/dev/${pkname}"
    tran="$(lsblk -dn -o TRAN "${parent_dev}" 2>/dev/null | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]' || true)"
    [[ "${tran}" == "usb" ]] || return 1
  fi

  fstype="$(blkid -o value -s TYPE "${part}" 2>/dev/null || lsblk -dn -o FSTYPE "${part}" 2>/dev/null | tr -d '[:space:]' || true)"
  uuid="$(blkid -o value -s UUID "${part}" 2>/dev/null || lsblk -dn -o UUID "${part}" 2>/dev/null | tr -d '[:space:]' || true)"
  size="$(lsblk -dbn -o SIZE "${part}" 2>/dev/null | tr -d '[:space:]' || echo 0)"

  [[ -n "${fstype}" && -n "${uuid}" ]] || return 1
  case "${fstype}" in
    ntfs|exfat|ext4|vfat) ;;
    *) return 1 ;;
  esac

  # Skip small system / EFI / MSR partitions (< 1 GB)
  if [[ "${size}" =~ ^[0-9]+$ && "${size}" -lt 1073741824 ]]; then
    return 1
  fi
  return 0
}

find_best_external_partition() {
  local best_part=""
  local best_size=0
  local candidates
  candidates="$(lsblk -rnpo PATH,TYPE 2>/dev/null | awk '$2=="part" || $2=="disk" {print $1}' || true)"
  while IFS= read -r devpath; do
    [[ -n "${devpath}" ]] || continue
    if is_valid_external_data_partition "${devpath}"; then
      local sz
      sz="$(lsblk -dbn -o SIZE "${devpath}" 2>/dev/null | tr -d '[:space:]' || echo 0)"
      [[ "${sz}" =~ ^[0-9]+$ ]] || sz=0
      if [[ "${sz}" -gt "${best_size}" ]]; then
        best_size="${sz}"
        best_part="${devpath}"
      fi
    fi
  done <<< "${candidates}"
  echo "${best_part}"
}

SELECTED_PART=""
if [[ "${MODE}" == "scan" ]]; then
  SELECTED_PART="$(find_best_external_partition)"
  if [[ -z "${SELECTED_PART}" ]]; then
    echo "[MyNAS Auto-Mount] No compatible external USB HDD/SSD partition (NTFS/exFAT/ext4/vfat >= 1GB) detected."
    exit 2
  fi
else
  if [[ "${TARGET_DEV}" != /dev/* ]]; then
    TARGET_DEV="/dev/${TARGET_DEV}"
  fi
  if ! is_valid_external_data_partition "${TARGET_DEV}"; then
    echo "[MyNAS Auto-Mount] Ignoring non-data or system device: ${TARGET_DEV}"
    exit 0
  fi
  SELECTED_PART="${TARGET_DEV}"
fi

FSTYPE="$(blkid -o value -s TYPE "${SELECTED_PART}" 2>/dev/null || lsblk -dn -o FSTYPE "${SELECTED_PART}" 2>/dev/null | tr -d '[:space:]')"
UUID="$(blkid -o value -s UUID "${SELECTED_PART}" 2>/dev/null || lsblk -dn -o UUID "${SELECTED_PART}" 2>/dev/null | tr -d '[:space:]')"

echo "[MyNAS Auto-Mount] Found external drive partition: ${SELECTED_PART} (FSTYPE=${FSTYPE}, UUID=${UUID})"

if ! id -u mynas >/dev/null 2>&1; then
  useradd --system --home /opt/mynas --shell /usr/sbin/nologin mynas
fi
MYNAS_UID="$(id -u mynas)"
MYNAS_GID="$(id -g mynas)"

# If Raspberry Pi OS Desktop auto-mounted this partition under /media/..., release it cleanly
EXISTING_MP="$(findmnt -n -o TARGET --source "${SELECTED_PART}" 2>/dev/null | awk 'NR==1{print $0}' || true)"
if [[ -n "${EXISTING_MP}" && "${EXISTING_MP}" != "${MOUNT_POINT}" ]]; then
  echo "[MyNAS Auto-Mount] Moving drive from Desktop automount (${EXISTING_MP}) -> ${MOUNT_POINT}..."
  if ! umount "${EXISTING_MP}" 2>/dev/null; then
    sleep 1
    if ! umount "${EXISTING_MP}" 2>/dev/null; then
      echo "ERROR: Could not unmount ${EXISTING_MP} because File Manager or a terminal is currently open inside it." >&2
      echo "Close File Manager on the Raspberry Pi desktop and re-run." >&2
      exit 3
    fi
  fi
fi

case "${FSTYPE}" in
  exfat)
    command -v fsck.exfat >/dev/null 2>&1 && fsck.exfat -a "${SELECTED_PART}" >/dev/null 2>&1 || true
    MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},fmask=0117,dmask=0007,noatime,flush,nofail,x-systemd.device-timeout=15s"
    FSTAB_TYPE="exfat"
    ;;
  ntfs)
    command -v ntfsfix >/dev/null 2>&1 && ntfsfix -d "${SELECTED_PART}" >/dev/null 2>&1 || true
    if modprobe ntfs3 >/dev/null 2>&1; then
      FSTAB_TYPE="ntfs3"
      MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},umask=0007,noatime,nofail,x-systemd.device-timeout=15s"
    else
      FSTAB_TYPE="ntfs-3g"
      MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},umask=0007,noatime,windows_names,big_writes,nofail,x-systemd.device-timeout=15s"
    fi
    ;;
  vfat)
    MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},fmask=0117,dmask=0007,noatime,flush,nofail,x-systemd.device-timeout=15s"
    FSTAB_TYPE="vfat"
    ;;
  ext4)
    FSTAB_TYPE="ext4"
    MOUNT_OPTS="defaults,noatime,barrier=1,data=ordered,nofail,x-systemd.device-timeout=15s"
    ;;
  *)
    echo "[MyNAS Auto-Mount] Unsupported filesystem: ${FSTYPE}" >&2
    exit 1
    ;;
esac

mount -t "${FSTAB_TYPE}" -o "${MOUNT_OPTS}" "UUID=${UUID}" "${MOUNT_POINT}"

# Persist stable UUID mount in /etc/fstab (non-destructive backup first)
if [[ -f /etc/fstab ]]; then
  cp /etc/fstab "/etc/fstab.mynas.bak" 2>/dev/null || true
  grep -v "[[:space:]]${MOUNT_POINT}[[:space:]]" /etc/fstab > /tmp/fstab.mynas.tmp || true
  echo "UUID=${UUID}  ${MOUNT_POINT}  ${FSTAB_TYPE}  ${MOUNT_OPTS}  0  0" >> /tmp/fstab.mynas.tmp
  mv /tmp/fstab.mynas.tmp /etc/fstab
fi

mkdir -p "${MOUNT_POINT}/files" "${MOUNT_POINT}/.nas-system"
if [[ "${FSTYPE}" == "ext4" ]]; then
  chown mynas:mynas "${MOUNT_POINT}" "${MOUNT_POINT}/files" "${MOUNT_POINT}/.nas-system"
fi

echo "[MyNAS Auto-Mount] Mounted ${SELECTED_PART} (${FSTAB_TYPE}, UUID=${UUID}) -> ${MOUNT_POINT}"

if [[ "${NO_RESTART}" != "true" ]] && command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload >/dev/null 2>&1 || true
  if systemctl list-unit-files mynas.service >/dev/null 2>&1; then
    systemctl restart mynas.service >/dev/null 2>&1 || true
  fi
  if systemctl list-unit-files mynas-device-guardian.service >/dev/null 2>&1; then
    systemctl restart mynas-device-guardian.service >/dev/null 2>&1 || true
  fi
fi
