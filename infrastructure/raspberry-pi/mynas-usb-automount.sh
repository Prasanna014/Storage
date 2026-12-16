#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — Customer Plug-and-Play External USB HDD/SSD Auto-Mounter
# ==============================================================================
# Safe, non-destructive external storage mounter triggered automatically by:
#   1) sudo bash scripts/install-raspberry-pi.sh (during installation)
#   2) systemd boot unit mynas-usb-automount-boot.service (on Pi boot)
#   3) udev rule 99-mynas-storage.rules (when customer plugs in a USB HDD/SSD)
#
# Strict Safety Guarantees:
#   - NEVER formats, partitions, or erases any drive.
#   - NEVER touches the Raspberry Pi SD card (mmcblk*) or OS root disk.
#   - NEVER hijacks /mnt/mynas-data if an external drive is already mounted there.
#   - Preserves 100% of existing customer files in human-readable folders.
#
# Usage:
#   mynas-usb-automount.sh --scan [--no-restart] [MOUNT_POINT]
#   mynas-usb-automount.sh <PARTITION_OR_DEVNAME> [--no-restart] [MOUNT_POINT]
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

# Safety guard #1: Never disturb an already-mounted drive unless explicit --remount was requested by Owner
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

# Determine the OS root disk so we NEVER touch it
ROOT_SOURCE="$(findmnt -n -o SOURCE / 2>/dev/null || true)"
ROOT_DISK="$(lsblk -no PKNAME "${ROOT_SOURCE}" 2>/dev/null | head -n1 || true)"

is_valid_usb_data_partition() {
  local part="$1"
  [[ -b "${part}" ]] || return 1

  local type pkname tran fstype uuid size
  type="$(lsblk -no TYPE "${part}" 2>/dev/null | head -n1 | tr -d '[:space:]')"
  [[ "${type}" == "part" || "${type}" == "disk" ]] || return 1

  pkname="$(lsblk -no PKNAME "${part}" 2>/dev/null | head -n1 | tr -d '[:space:]')"
  if [[ -n "${ROOT_DISK}" && ( "${pkname}" == "${ROOT_DISK}" || "${part}" == "/dev/${ROOT_DISK}"* ) ]]; then
    return 1
  fi
  if [[ "${part}" == /dev/mmcblk* || "${part}" == /dev/loop* || "${part}" == /dev/ram* || "${part}" == /dev/zram* ]]; then
    return 1
  fi

  # Verify disk transport is USB (external HDD/SSD enclosure)
  local parent_dev="${part}"
  [[ -n "${pkname}" ]] && parent_dev="/dev/${pkname}"
  tran="$(lsblk -no TRAN "${parent_dev}" 2>/dev/null | head -n1 | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')"
  [[ "${tran}" == "usb" ]] || return 1

  fstype="$(blkid -o value -s TYPE "${part}" 2>/dev/null || true)"
  uuid="$(blkid -o value -s UUID "${part}" 2>/dev/null || true)"
  size="$(lsblk -bno SIZE "${part}" 2>/dev/null | head -n1 | tr -d '[:space:]')"

  [[ -n "${fstype}" && -n "${uuid}" ]] || return 1
  case "${fstype}" in
    ntfs|exfat|ext4) ;;
    *) return 1 ;;
  esac

  # Skip tiny system/EFI/MSR partitions (< 512 MB)
  if [[ -n "${size}" && "${size}" -lt 536870912 ]]; then
    return 1
  fi
  return 0
}

find_best_usb_partition() {
  local best_part=""
  local best_size=0
  while IFS= read -r devpath; do
    [[ -n "${devpath}" ]] || continue
    if is_valid_usb_data_partition "${devpath}"; then
      local sz
      sz="$(lsblk -bno SIZE "${devpath}" 2>/dev/null | head -n1 | tr -d '[:space:]')"
      sz="${sz:-0}"
      if [[ "${sz}" -gt "${best_size}" ]]; then
        best_size="${sz}"
        best_part="${devpath}"
      fi
    fi
  done < <(lsblk -rnpo PATH,TYPE | awk '$2=="part" || $2=="disk" {print $1}')
  echo "${best_part}"
}

SELECTED_PART=""
if [[ "${MODE}" == "scan" ]]; then
  SELECTED_PART="$(find_best_usb_partition)"
  if [[ -z "${SELECTED_PART}" ]]; then
    echo "[MyNAS Auto-Mount] No compatible external USB HDD/SSD partition (NTFS/exFAT/ext4) currently connected."
    exit 2
  fi
else
  if [[ "${TARGET_DEV}" != /dev/* ]]; then
    TARGET_DEV="/dev/${TARGET_DEV}"
  fi
  if ! is_valid_usb_data_partition "${TARGET_DEV}"; then
    echo "[MyNAS Auto-Mount] Ignoring non-data or non-USB device: ${TARGET_DEV}"
    exit 0
  fi
  SELECTED_PART="${TARGET_DEV}"
fi

FSTYPE="$(blkid -o value -s TYPE "${SELECTED_PART}")"
UUID="$(blkid -o value -s UUID "${SELECTED_PART}")"

if ! id -u mynas >/dev/null 2>&1; then
  useradd --system --home /opt/mynas --shell /usr/sbin/nologin mynas
fi
MYNAS_UID="$(id -u mynas)"
MYNAS_GID="$(id -g mynas)"

# If Raspberry Pi OS Desktop auto-mounted this USB partition under /media/..., release it cleanly
EXISTING_MP="$(findmnt -n -o TARGET --source "${SELECTED_PART}" 2>/dev/null | head -n1 || true)"
if [[ -n "${EXISTING_MP}" && "${EXISTING_MP}" != "${MOUNT_POINT}" ]]; then
  echo "[MyNAS Auto-Mount] Releasing desktop automount at ${EXISTING_MP}..."
  if ! umount "${EXISTING_MP}" 2>/dev/null; then
    echo "[MyNAS Auto-Mount] ${EXISTING_MP} is currently open in File Manager — attempting clean release..."
    sleep 1
    if ! umount "${EXISTING_MP}" 2>/dev/null; then
      echo "ERROR: Could not move ${SELECTED_PART} from ${EXISTING_MP} because a File Manager window or terminal is open inside it." >&2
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
