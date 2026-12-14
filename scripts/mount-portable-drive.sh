#!/usr/bin/env bash
set -euo pipefail

# Mounts a single external HDD/SSD on Raspberry Pi 5 so that:
#  1) Data is stored in human-readable folders directly readable when plugged into Windows, Mac, or Linux.
#  2) Anti-corruption mount options (NTFS journaling / exFAT flush / ext4 data=ordered) protect files.
#  3) Existing customer files are NEVER formatted or erased.
#
# Usage:
#   sudo bash scripts/mount-portable-drive.sh /dev/sda1 [/mnt/mynas-data]

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this script with sudo."
  exit 1
fi

PARTITION="${1:-}"
MOUNT_POINT="${2:-/mnt/mynas-data}"

if [[ -z "${PARTITION}" || ! -b "${PARTITION}" ]]; then
  echo "Usage: sudo bash scripts/mount-portable-drive.sh <BLOCK_PARTITION> [MOUNT_POINT]"
  echo "Available external disks & partitions:"
  lsblk -o NAME,PATH,SIZE,FSTYPE,LABEL,UUID,MODEL,TRAN
  exit 1
fi

FSTYPE="$(blkid -o value -s TYPE "${PARTITION}" || true)"
UUID="$(blkid -o value -s UUID "${PARTITION}" || true)"

if [[ -z "${FSTYPE}" || -z "${UUID}" ]]; then
  echo "ERROR: Could not detect filesystem or UUID on ${PARTITION}."
  echo "This script NEVER auto-formats disks. Format the drive on Windows/Mac as:"
  echo "  - exFAT : Native Read/Write on Windows + macOS + Raspberry Pi"
  echo "  - NTFS  : Journaled Read/Write on Windows + Raspberry Pi (best power-cut protection)"
  exit 1
fi

if ! id -u mynas >/dev/null 2>&1; then
  useradd --system --home /opt/mynas --shell /usr/sbin/nologin mynas
fi

MYNAS_UID="$(id -u mynas)"
MYNAS_GID="$(id -g mynas)"

mkdir -p "${MOUNT_POINT}"

# If Raspberry Pi OS Desktop automounted this partition under /media/..., release it cleanly first
umount "${PARTITION}" >/dev/null 2>&1 || true
umount "${MOUNT_POINT}" >/dev/null 2>&1 || true

case "${FSTYPE}" in
  exfat)
    command -v fsck.exfat >/dev/null 2>&1 || (apt-get update -qq && apt-get install -y -qq exfatprogs)
    fsck.exfat -a "${PARTITION}" || true
    MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},fmask=0117,dmask=0007,noatime,flush,nofail,x-systemd.device-timeout=15s"
    FSTAB_TYPE="exfat"
    ;;
  ntfs)
    command -v ntfsfix >/dev/null 2>&1 || (apt-get update -qq && apt-get install -y -qq ntfs-3g)
    ntfsfix -d "${PARTITION}" || true
    if modprobe ntfs3 >/dev/null 2>&1; then
      FSTAB_TYPE="ntfs3"
      MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},umask=0007,noatime,nofail,x-systemd.device-timeout=15s"
    else
      FSTAB_TYPE="ntfs-3g"
      MOUNT_OPTS="uid=${MYNAS_UID},gid=${MYNAS_GID},umask=0007,noatime,windows_names,big_writes,nofail,x-systemd.device-timeout=15s"
    fi
    ;;
  ext4)
    MOUNT_OPTS="defaults,noatime,barrier=1,data=ordered,nofail,x-systemd.device-timeout=15s"
    FSTAB_TYPE="ext4"
    echo "NOTE: ext4 is journaled & reliable on Linux, but Windows/Mac require extra drivers to read ext4 directly."
    ;;
  *)
    echo "ERROR: Unsupported filesystem '${FSTYPE}'. Use exFAT (Windows+Mac+Pi), NTFS (Windows+Pi), or ext4."
    exit 1
    ;;
esac

umount "${MOUNT_POINT}" >/dev/null 2>&1 || true
mount -t "${FSTAB_TYPE}" -o "${MOUNT_OPTS}" "UUID=${UUID}" "${MOUNT_POINT}"

# Ensure persistent UUID mount in /etc/fstab (replace previous line for this mount point)
cp /etc/fstab "/etc/fstab.mynas.bak.$(date +%s)"
grep -v "[[:space:]]${MOUNT_POINT}[[:space:]]" /etc/fstab > /tmp/fstab.mynas.tmp || true
echo "UUID=${UUID}  ${MOUNT_POINT}  ${FSTAB_TYPE}  ${MOUNT_OPTS}  0  0" >> /tmp/fstab.mynas.tmp
mv /tmp/fstab.mynas.tmp /etc/fstab
systemctl daemon-reload

mkdir -p "${MOUNT_POINT}/files" "${MOUNT_POINT}/.nas-system"
if [[ "${FSTYPE}" == "ext4" ]]; then
  chown mynas:mynas "${MOUNT_POINT}" "${MOUNT_POINT}/files" "${MOUNT_POINT}/.nas-system"
fi

echo ""
echo "Portable drive mounted cleanly!"
echo "  Partition   : ${PARTITION}"
echo "  Filesystem  : ${FSTAB_TYPE} (UUID=${UUID})"
echo "  Mount Point : ${MOUNT_POINT}"
echo "  PC/Mac Ready: Files live directly in ${MOUNT_POINT}/files/<username>/..."
echo "  Anti-Corrupt: Durable fsync + flush/journaling enabled."
