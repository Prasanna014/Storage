#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — Customer-Ready Plug-and-Play Raspberry Pi 5 Installer & Updater
# ==============================================================================
# One command makes everything ready automatically:
#   1. Installs required packages (exFAT/NTFS drivers, ffmpeg, SMART, Avahi mDNS, Node 22)
#   2. Creates /mnt/mynas-data & auto-detects/mounts your attached USB HDD/SSD by UUID
#      (NEVER formats or deletes existing files; automatically moves desktop /media/... mounts)
#   3. Installs udev + boot plug-and-play USB auto-mount so customers just plug in any HDD/SSD
#   4. Builds & restarts MyNAS + Independent Device Guardian + Auto-Hotspot Wi-Fi Watchdog
#   5. Enforces External-Drive-Only storage (family users NEVER write to the Pi SD card)
#
# Usage:
#   sudo bash scripts/install-raspberry-pi.sh
# ==============================================================================

INSTALL_ROOT="${MYNAS_INSTALL_ROOT:-/opt/mynas}"
DATA_ROOT="${MYNAS_DATA_ROOT:-/mnt/mynas-data}"
BACKUP_ROOT="${MYNAS_BACKUP_ROOT:-/mnt/mynas-backups}"
PI_METADATA_MIRROR="${MYNAS_LOCAL_METADATA_BACKUP_ROOT:-/var/lib/mynas/metadata-backup}"
ENV_ROOT="/etc/mynas"
SERVICE_NAME="mynas"
REQUIRE_MOUNTED_STORAGE=true
REPOSITORY_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this installer with sudo: sudo bash scripts/install-raspberry-pi.sh"
  exit 1
fi

for path in "${INSTALL_ROOT}" "${DATA_ROOT}" "${BACKUP_ROOT}"; do
  if [[ "${path}" =~ [[:space:]] ]]; then
    echo "Install, data, and backup paths must not contain whitespace: ${path}"
    exit 1
  fi
done

echo ""
echo "=============================================================="
echo "  MyNAS — Customer-Ready Raspberry Pi 5 Setup & Auto-Mount"
echo "=============================================================="

# 1. Ensure essential appliance packages & USB HDD power stability are configured
if command -v apt-get >/dev/null 2>&1; then
  MISSING_PKGS=()
  command -v curl >/dev/null 2>&1 || MISSING_PKGS+=(curl ca-certificates)
  command -v openssl >/dev/null 2>&1 || MISSING_PKGS+=(openssl)
  command -v ffmpeg >/dev/null 2>&1 || MISSING_PKGS+=(ffmpeg)
  command -v smartctl >/dev/null 2>&1 || MISSING_PKGS+=(smartmontools)
  command -v fsck.exfat >/dev/null 2>&1 || MISSING_PKGS+=(exfatprogs)
  command -v ntfsfix >/dev/null 2>&1 || MISSING_PKGS+=(ntfs-3g)
  command -v cryptsetup >/dev/null 2>&1 || MISSING_PKGS+=(cryptsetup)
  command -v avahi-daemon >/dev/null 2>&1 || MISSING_PKGS+=(avahi-daemon)
  if [[ ${#MISSING_PKGS[@]} -gt 0 ]]; then
    echo "[1/6] Installing missing appliance packages: ${MISSING_PKGS[*]}..."
    apt-get update -qq
    apt-get install -y -qq "${MISSING_PKGS[@]}"
  fi
  systemctl enable --now avahi-daemon >/dev/null 2>&1 || true
fi

# Prevent Raspberry Pi 5 USB HDD brownouts & autosuspend during large backups
if [[ -f /boot/firmware/config.txt ]] && ! grep -q '^usb_max_current_enable=1' /boot/firmware/config.txt; then
  echo "usb_max_current_enable=1" >> /boot/firmware/config.txt
fi
if [[ -f /boot/firmware/cmdline.txt ]] && ! grep -q 'usbcore.autosuspend=-1' /boot/firmware/cmdline.txt; then
  sed -i 's/$/ usbcore.autosuspend=-1/' /boot/firmware/cmdline.txt
fi

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  echo "Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -qq nodejs
fi

if ! id -u mynas >/dev/null 2>&1; then
  useradd --system --home "${INSTALL_ROOT}" --shell /usr/sbin/nologin mynas
fi

# 2. Install plug-and-play USB external drive auto-mount helper & udev rule first
echo "[2/6] Installing plug-and-play external USB HDD/SSD auto-mount & helpers..."
install -d -m 0750 /usr/local/lib/mynas
install -o root -g root -m 0750 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-usb-automount.sh" /usr/local/lib/mynas/mynas-usb-automount.sh
install -o root -g root -m 0440 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-storage-mount.sudoers" /etc/sudoers.d/mynas-storage-mount
install -o root -g root -m 0644 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/99-mynas-storage.rules" /etc/udev/rules.d/99-mynas-storage.rules
install -o root -g root -m 0644 "${REPOSITORY_ROOT}/infrastructure/systemd/mynas-usb-automount@.service" /etc/systemd/system/mynas-usb-automount@.service
install -o root -g root -m 0644 "${REPOSITORY_ROOT}/infrastructure/systemd/mynas-usb-automount-boot.service" /etc/systemd/system/mynas-usb-automount-boot.service
install -o root -g root -m 0750 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-cryptsetup-helper" /usr/local/lib/mynas/mynas-cryptsetup-helper
install -o root -g root -m 0440 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-storage-unlock.sudoers" /etc/sudoers.d/mynas-storage-unlock
install -o root -g root -m 0750 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-power-helper" /usr/local/lib/mynas/mynas-power-helper
install -o root -g root -m 0440 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-power.sudoers" /etc/sudoers.d/mynas-power
install -o root -g root -m 0750 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-wifi-helper" /usr/local/lib/mynas/mynas-wifi-helper
install -o root -g root -m 0440 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-wifi.sudoers" /etc/sudoers.d/mynas-wifi
install -o root -g root -m 0750 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-wifi-watchdog.sh" /usr/local/lib/mynas/mynas-wifi-watchdog.sh
install -o root -g root -m 0644 "${REPOSITORY_ROOT}/infrastructure/systemd/mynas-wifi-watchdog.service" /etc/systemd/system/mynas-wifi-watchdog.service
install -o root -g root -m 0755 "${REPOSITORY_ROOT}/infrastructure/raspberry-pi/mynas-device-guardian.js" /usr/local/lib/mynas/mynas-device-guardian.js
install -o root -g root -m 0644 "${REPOSITORY_ROOT}/infrastructure/systemd/mynas-device-guardian.service" /etc/systemd/system/mynas-device-guardian.service
udevadm control --reload-rules >/dev/null 2>&1 || true

# 3. Automatically create /mnt/mynas-data and auto-mount any connected external USB HDD/SSD (NEVER formats!)
echo "[3/6] Detecting & mounting attached external USB HDD/SSD at ${DATA_ROOT}..."
mkdir -p "${DATA_ROOT}"

if ! mountpoint -q "${DATA_ROOT}"; then
  set +e
  /usr/local/lib/mynas/mynas-usb-automount.sh --scan --no-restart "${DATA_ROOT}"
  AUTOMOUNT_RC=$?
  set -e
  if [[ ${AUTOMOUNT_RC} -eq 3 ]]; then
    echo ""
    echo "Your external HDD/SSD was detected, but Raspberry Pi Desktop File Manager currently has it open."
    echo "Close File Manager on the Pi desktop and re-run: sudo bash scripts/install-raspberry-pi.sh"
    exit 1
  fi
fi

if [[ "${MYNAS_ALLOW_UNMOUNTED_DATA_ROOT:-false}" != "true" ]] && ! mountpoint -q "${DATA_ROOT}"; then
  echo ""
  echo "ERROR: No external USB HDD/SSD is currently mounted at ${DATA_ROOT}."
  echo "Attached block devices:"
  lsblk -o NAME,PATH,SIZE,FSTYPE,LABEL,MOUNTPOINT,MODEL,TRAN
  echo ""
  echo "Plug in an NTFS, exFAT, or ext4 external HDD/SSD into a blue USB 3.0 port and re-run:"
  echo "  sudo bash scripts/install-raspberry-pi.sh"
  echo "(MyNAS never writes customer files onto the Raspberry Pi SD card unless MYNAS_ALLOW_UNMOUNTED_DATA_ROOT=true is explicitly passed for disposable testing.)"
  exit 1
fi

if [[ "${MYNAS_ALLOW_UNMOUNTED_DATA_ROOT:-false}" == "true" ]] && ! mountpoint -q "${DATA_ROOT}"; then
  REQUIRE_MOUNTED_STORAGE=false
else
  REQUIRE_MOUNTED_STORAGE=true
fi

# 4. Copy & build MyNAS application
echo "[4/6] Installing & building MyNAS backend and Web UI..."
install -d -o mynas -g mynas -m 0750 "${INSTALL_ROOT}" "${PI_METADATA_MIRROR}" "${PI_METADATA_MIRROR}/history" /var/lib/mynas-guardian
mkdir -p "${DATA_ROOT}/files" "${DATA_ROOT}/.nas-system"
DATA_FS="$(findmnt -n -o FSTYPE --target "${DATA_ROOT}" 2>/dev/null || true)"
if [[ "${DATA_FS}" != "exfat" && "${DATA_FS}" != "ntfs" && "${DATA_FS}" != "ntfs3" && "${DATA_FS}" != "fuseblk" && "${DATA_FS}" != "vfat" ]]; then
  chown mynas:mynas "${DATA_ROOT}" "${DATA_ROOT}/files" "${DATA_ROOT}/.nas-system"
fi
tar --exclude='backend/node_modules' --exclude='backend/dist' -C "${REPOSITORY_ROOT}" -cf - backend frontend | tar -C "${INSTALL_ROOT}" -xf -
chown -R mynas:mynas "${INSTALL_ROOT}"

sudo -u mynas npm --prefix "${INSTALL_ROOT}/backend" ci
sudo -u mynas env DATABASE_URL="postgresql://mynas:build-only@127.0.0.1:5432/mynas?schema=public" npm --prefix "${INSTALL_ROOT}/backend" run prisma:generate >/dev/null 2>&1 || echo "Dual-Mirror JSON storage engine active."
sudo -u mynas npm --prefix "${INSTALL_ROOT}/backend" run build
sudo -u mynas npm --prefix "${INSTALL_ROOT}/backend" prune --omit=dev

# 5. Create or seamlessly update /etc/mynas/mynas.env
echo "[5/6] Configuring protected environment & systemd services..."
install -d -m 0750 "${ENV_ROOT}"
if [[ ! -f "${ENV_ROOT}/mynas.env" ]]; then
  ADMIN_USERNAME="${MYNAS_INITIAL_ADMIN_USERNAME:-}"
  ADMIN_PASSWORD="${MYNAS_INITIAL_ADMIN_PASSWORD:-}"
  if [[ -z "${ADMIN_USERNAME}" ]]; then
    read -r -p "Initial MyNAS administrator username: " ADMIN_USERNAME
  fi
  if [[ -z "${ADMIN_PASSWORD}" ]]; then
    read -r -s -p "Initial MyNAS administrator password (minimum 12 characters): " ADMIN_PASSWORD
    echo
  fi
  if [[ ${#ADMIN_PASSWORD} -lt 12 ]]; then
    echo "Initial administrator password must be at least 12 characters."
    exit 1
  fi
  DEVICE_SUFFIX="$(openssl rand -hex 2)"
  DEVICE_CODE="mynas-${DEVICE_SUFFIX}"
  DEVICE_SUFFIX_UP="$(echo "${DEVICE_SUFFIX}" | tr '[:lower:]' '[:upper:]')"
  HOTSPOT_SSID="MyNAS-Setup-${DEVICE_SUFFIX_UP}"
  HOTSPOT_PASS="$(openssl rand -base64 9 | tr -dc 'A-HJ-NP-Z2-9' | head -c 10)"
  CLAIM_CODE="$(openssl rand -hex 4 | tr '[:lower:]' '[:upper:]')"
  cat > "${ENV_ROOT}/mynas.env" <<EOF
NODE_ENV=production
PORT=3000
MYNAS_DATA_ROOT=${DATA_ROOT}
MYNAS_LOCAL_METADATA_BACKUP_ROOT=${PI_METADATA_MIRROR}
MYNAS_REQUIRE_MOUNTED_STORAGE=${REQUIRE_MOUNTED_STORAGE}
MYNAS_BACKUP_ROOT=${BACKUP_ROOT}
MYNAS_WEB_ROOT=${INSTALL_ROOT}/frontend/web
MYNAS_DEVICE_CODE=${DEVICE_CODE}
MYNAS_DEVICE_NAME=MyNAS Home
MYNAS_SETUP_HOTSPOT_SSID=${HOTSPOT_SSID}
MYNAS_SETUP_HOTSPOT_PASSWORD=${HOTSPOT_PASS}
MYNAS_FACTORY_CLAIM_CODE=${CLAIM_CODE}
MYNAS_POWER_CONTROL_ENABLED=true
CORS_ORIGIN=http://mynas.local:3000
JWT_SECRET=$(openssl rand -base64 48)
MYNAS_STORAGE_MASTER_KEY=$(openssl rand -base64 32)
MYNAS_USER_VAULT_DEFAULT=true
MYNAS_STORAGE_UNLOCK_ENABLED=false
MYNAS_STORAGE_UNLOCK_HELPER=
MYNAS_INITIAL_ADMIN_USERNAME=${ADMIN_USERNAME}
MYNAS_INITIAL_ADMIN_PASSWORD=${ADMIN_PASSWORD}
EOF
  chmod 0640 "${ENV_ROOT}/mynas.env"
  chown root:mynas "${ENV_ROOT}/mynas.env"
else
  # Seamlessly upgrade MYNAS_REQUIRE_MOUNTED_STORAGE when attaching/activating a real external HDD/SSD
  if grep -q '^MYNAS_REQUIRE_MOUNTED_STORAGE=' "${ENV_ROOT}/mynas.env"; then
    sed -i "s|^MYNAS_REQUIRE_MOUNTED_STORAGE=.*|MYNAS_REQUIRE_MOUNTED_STORAGE=${REQUIRE_MOUNTED_STORAGE}|" "${ENV_ROOT}/mynas.env"
  else
    echo "MYNAS_REQUIRE_MOUNTED_STORAGE=${REQUIRE_MOUNTED_STORAGE}" >> "${ENV_ROOT}/mynas.env"
  fi
fi

# Backfill box-unique hotspot & vault settings on upgraded installs without overwriting existing secrets
if ! grep -q '^MYNAS_DEVICE_CODE=' "${ENV_ROOT}/mynas.env"; then
  DEV_SFX="$(openssl rand -hex 2)"
  echo "MYNAS_DEVICE_CODE=mynas-${DEV_SFX}" >> "${ENV_ROOT}/mynas.env"
fi
if ! grep -q '^MYNAS_SETUP_HOTSPOT_SSID=' "${ENV_ROOT}/mynas.env"; then
  DEV_SFX_UP="$(grep '^MYNAS_DEVICE_CODE=' "${ENV_ROOT}/mynas.env" | tail -n1 | cut -d= -f2- | sed 's/.*-//' | tr '[:lower:]' '[:upper:]')"
  echo "MYNAS_SETUP_HOTSPOT_SSID=MyNAS-Setup-${DEV_SFX_UP:-HOME}" >> "${ENV_ROOT}/mynas.env"
fi
if ! grep -q '^MYNAS_SETUP_HOTSPOT_PASSWORD=' "${ENV_ROOT}/mynas.env"; then
  echo "MYNAS_SETUP_HOTSPOT_PASSWORD=$(openssl rand -base64 9 | tr -dc 'A-HJ-NP-Z2-9' | head -c 10)" >> "${ENV_ROOT}/mynas.env"
fi
if ! grep -q '^MYNAS_USER_VAULT_DEFAULT=' "${ENV_ROOT}/mynas.env"; then
  echo "MYNAS_USER_VAULT_DEFAULT=true" >> "${ENV_ROOT}/mynas.env"
fi
if ! grep -q '^MYNAS_POWER_CONTROL_ENABLED=' "${ENV_ROOT}/mynas.env"; then
  echo "MYNAS_POWER_CONTROL_ENABLED=true" >> "${ENV_ROOT}/mynas.env"
fi

# Ensure bootstrap admin exists if switching to a freshly mounted external drive that has no .mynas-users.json yet
if [[ ! -f "${DATA_ROOT}/.mynas-users.json" ]] && ! grep -q '^MYNAS_FACTORY_UNCLAIMED=true' "${ENV_ROOT}/mynas.env" && ! grep -q '^MYNAS_INITIAL_ADMIN_PASSWORD=' "${ENV_ROOT}/mynas.env"; then
  ADMIN_USERNAME="$(grep '^MYNAS_INITIAL_ADMIN_USERNAME=' "${ENV_ROOT}/mynas.env" 2>/dev/null | tail -n1 | cut -d= -f2- || true)"
  if [[ -z "${ADMIN_USERNAME}" ]]; then
    read -r -p "Initial MyNAS administrator username for this drive: " ADMIN_USERNAME
    echo "MYNAS_INITIAL_ADMIN_USERNAME=${ADMIN_USERNAME}" >> "${ENV_ROOT}/mynas.env"
  fi
  echo "New external drive detected (no MyNAS user store on ${DATA_ROOT} yet)."
  read -r -s -p "Set MyNAS administrator password for '${ADMIN_USERNAME}' (min 12 chars): " NEW_ADMIN_PASS
  echo
  if [[ ${#NEW_ADMIN_PASS} -lt 12 ]]; then
    echo "Administrator password must be at least 12 characters."
    exit 1
  fi
  echo "MYNAS_INITIAL_ADMIN_PASSWORD=${NEW_ADMIN_PASS}" >> "${ENV_ROOT}/mynas.env"
fi

for setting in "MYNAS_DATA_ROOT=${DATA_ROOT}" "MYNAS_BACKUP_ROOT=${BACKUP_ROOT}" "MYNAS_WEB_ROOT=${INSTALL_ROOT}/frontend/web"; do
  if ! grep -Fxq "${setting}" "${ENV_ROOT}/mynas.env"; then
    echo "Existing ${ENV_ROOT}/mynas.env does not match this install setting: ${setting}"
    echo "Preserve the current data paths or update the protected environment file deliberately before reinstalling."
    exit 1
  fi
done

# Keep MyNAS UI reachable even if a customer boots the pre-installed box before plugging in their HDD/SSD;
# MYNAS_REQUIRE_MOUNTED_STORAGE=true inside NasService still blocks all file writes until the external drive is mounted!
MOUNT_CONDITION="# Plug-and-play mode: UI stays accessible so customer can click 'Detect & Mount / Remount HDD/SSD' anytime"
sed \
  -e "s|@INSTALL_ROOT@|${INSTALL_ROOT}|g" \
  -e "s|@DATA_ROOT@|${DATA_ROOT}|g" \
  -e "s|@BACKUP_ROOT@|${BACKUP_ROOT}|g" \
  -e "s|@PI_METADATA_MIRROR@|${PI_METADATA_MIRROR}|g" \
  -e "s|@MOUNT_CONDITION@|${MOUNT_CONDITION}|g" \
  "${REPOSITORY_ROOT}/infrastructure/systemd/mynas.service" > "/etc/systemd/system/${SERVICE_NAME}.service"
chmod 0644 "/etc/systemd/system/${SERVICE_NAME}.service"

# 6. Enable & RESTART all services so updated code and attached HDD/SSD are live immediately!
echo "[6/6] Starting MyNAS, Device Guardian, Wi-Fi Watchdog & Plug-and-Play USB Auto-Mount..."
systemctl daemon-reload
systemctl enable mynas-usb-automount-boot.service >/dev/null 2>&1 || true
systemctl enable "${SERVICE_NAME}" mynas-wifi-watchdog.service mynas-device-guardian.service >/dev/null 2>&1 || true
systemctl restart "${SERVICE_NAME}"
systemctl restart mynas-device-guardian.service
systemctl restart mynas-wifi-watchdog.service >/dev/null 2>&1 || true

# Security Hygiene (Audit V-13): Scrub plaintext MYNAS_INITIAL_ADMIN_PASSWORD from mynas.env once Argon2id user store exists
for _attempt in 1 2 3 4 5 6; do
  if [[ -f "${DATA_ROOT}/.mynas-users.json" ]] && grep -q 'argon2id' "${DATA_ROOT}/.mynas-users.json" 2>/dev/null; then
    sed -i '/^MYNAS_INITIAL_ADMIN_PASSWORD=/d' "${ENV_ROOT}/mynas.env"
    break
  fi
  sleep 1
done

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '127.0.0.1')"
HOST_LOCAL="$(hostname 2>/dev/null || echo mynas)"
DRIVE_SUMMARY="$(df -h "${DATA_ROOT}" 2>/dev/null | awk 'NR==2 {print $1 " (" $2 " total, " $4 " free)"}' || echo "${DATA_ROOT}")"

echo ""
echo "=============================================================="
echo "  MyNAS IS READY TO USE!"
echo "=============================================================="
echo "  Web UI (Any Router) : http://${HOST_LOCAL}.local:3000"
echo "  Web UI (Home Wi-Fi) : http://${LAN_IP}:3000"
echo "  External Storage    : ${DRIVE_SUMMARY} -> ${DATA_ROOT}"
echo "  SD Card Protected   : User data strictly on external HDD/SSD (${REQUIRE_MOUNTED_STORAGE})"
echo "  Plug-and-Play USB   : Enabled (udev + boot auto-mount, NEVER formats)"
echo "  MyNAS Service       : $(systemctl is-active "${SERVICE_NAME}" 2>/dev/null || echo checking)"
echo "  Device Guardian     : $(systemctl is-active mynas-device-guardian.service 2>/dev/null || echo checking)"
echo "  Health Check        : $(curl -s http://127.0.0.1:3000/api/health || echo 'starting...')"
echo "=============================================================="
