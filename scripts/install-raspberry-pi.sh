#!/usr/bin/env bash
set -euo pipefail

INSTALL_ROOT="${MYNAS_INSTALL_ROOT:-/opt/mynas}"
DATA_ROOT="${MYNAS_DATA_ROOT:-/mnt/mynas-data}"
BACKUP_ROOT="${MYNAS_BACKUP_ROOT:-/mnt/mynas-backups}"
PI_METADATA_MIRROR="${MYNAS_LOCAL_METADATA_BACKUP_ROOT:-/var/lib/mynas/metadata-backup}"
ENV_ROOT="/etc/mynas"
SERVICE_NAME="mynas"
REQUIRE_MOUNTED_STORAGE=true
REPOSITORY_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this installer with sudo."
  exit 1
fi

if [[ ! -d "${DATA_ROOT}" ]]; then
  echo "Data root ${DATA_ROOT} does not exist. Mount and verify the customer disk first."
  exit 1
fi

if [[ "${MYNAS_ALLOW_UNMOUNTED_DATA_ROOT:-false}" != "true" ]] && ! mountpoint -q "${DATA_ROOT}"; then
  echo "Data root ${DATA_ROOT} is not a mounted filesystem. Mount the customer disk first, or explicitly set MYNAS_ALLOW_UNMOUNTED_DATA_ROOT=true for disposable testing."
  exit 1
fi

if [[ "${MYNAS_ALLOW_UNMOUNTED_DATA_ROOT:-false}" == "true" ]]; then
  REQUIRE_MOUNTED_STORAGE=false
fi

for path in "${INSTALL_ROOT}" "${DATA_ROOT}" "${BACKUP_ROOT}"; do
  if [[ "${path}" =~ [[:space:]] ]]; then
    echo "Install, data, and backup paths must not contain whitespace: ${path}"
    exit 1
  fi
done

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 LTS is required. Install it before running this installer."
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "OpenSSL is required to generate appliance secrets."
  exit 1
fi

if ! id -u mynas >/dev/null 2>&1; then
  useradd --system --home "${INSTALL_ROOT}" --shell /usr/sbin/nologin mynas
fi

install -d -o mynas -g mynas -m 0750 "${INSTALL_ROOT}" "${PI_METADATA_MIRROR}" "${PI_METADATA_MIRROR}/history" /var/lib/mynas-guardian
mkdir -p "${DATA_ROOT}/files" "${DATA_ROOT}/.nas-system"
# On exFAT/NTFS portable drives, uid/gid are set via mount options; chown applies to POSIX filesystems like ext4.
DATA_FS="$(findmnt -n -o FSTYPE --target "${DATA_ROOT}" 2>/dev/null || true)"
if [[ "${DATA_FS}" != "exfat" && "${DATA_FS}" != "ntfs" && "${DATA_FS}" != "ntfs3" && "${DATA_FS}" != "fuseblk" && "${DATA_FS}" != "vfat" ]]; then
  chown mynas:mynas "${DATA_ROOT}" "${DATA_ROOT}/files" "${DATA_ROOT}/.nas-system"
fi
tar --exclude='backend/node_modules' --exclude='backend/dist' -C "${REPOSITORY_ROOT}" -cf - backend frontend | tar -C "${INSTALL_ROOT}" -xf -
chown -R mynas:mynas "${INSTALL_ROOT}"

install -d -m 0750 /usr/local/lib/mynas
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

sudo -u mynas npm --prefix "${INSTALL_ROOT}/backend" ci
sudo -u mynas env DATABASE_URL="postgresql://mynas:build-only@127.0.0.1:5432/mynas?schema=public" npm --prefix "${INSTALL_ROOT}/backend" run prisma:generate || echo "Skipping optional Prisma client generation (Dual-Mirror JSON mode active)"
sudo -u mynas npm --prefix "${INSTALL_ROOT}/backend" run build
sudo -u mynas npm --prefix "${INSTALL_ROOT}/backend" prune --omit=dev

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

for setting in "MYNAS_DATA_ROOT=${DATA_ROOT}" "MYNAS_BACKUP_ROOT=${BACKUP_ROOT}" "MYNAS_REQUIRE_MOUNTED_STORAGE=${REQUIRE_MOUNTED_STORAGE}" "MYNAS_WEB_ROOT=${INSTALL_ROOT}/frontend/web"; do
  if ! grep -Fxq "${setting}" "${ENV_ROOT}/mynas.env"; then
    echo "Existing ${ENV_ROOT}/mynas.env does not match this install setting: ${setting}"
    echo "Preserve the current data paths or update the protected environment file deliberately before reinstalling."
    exit 1
  fi
done

MOUNT_CONDITION="ConditionPathIsMountPoint=${DATA_ROOT}"
if [[ "${REQUIRE_MOUNTED_STORAGE}" != "true" ]]; then
  MOUNT_CONDITION="# Mount requirement disabled for disposable testing"
fi
sed \
  -e "s|@INSTALL_ROOT@|${INSTALL_ROOT}|g" \
  -e "s|@DATA_ROOT@|${DATA_ROOT}|g" \
  -e "s|@BACKUP_ROOT@|${BACKUP_ROOT}|g" \
  -e "s|@PI_METADATA_MIRROR@|${PI_METADATA_MIRROR}|g" \
  -e "s|@MOUNT_CONDITION@|${MOUNT_CONDITION}|g" \
  "${REPOSITORY_ROOT}/infrastructure/systemd/mynas.service" > "/etc/systemd/system/${SERVICE_NAME}.service"
chmod 0644 "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
systemctl enable --now "${SERVICE_NAME}"
systemctl enable --now mynas-wifi-watchdog.service
systemctl enable --now mynas-device-guardian.service

# Security Hygiene (Audit V-13): Scrub plaintext MYNAS_INITIAL_ADMIN_PASSWORD from mynas.env once Argon2id user store exists
for _attempt in 1 2 3 4 5; do
  if [[ -f "${DATA_ROOT}/.mynas-users.json" ]] && grep -q 'argon2id' "${DATA_ROOT}/.mynas-users.json" 2>/dev/null; then
    sed -i '/^MYNAS_INITIAL_ADMIN_PASSWORD=/d' "${ENV_ROOT}/mynas.env"
    break
  fi
  sleep 1
done

systemctl --no-pager --full status "${SERVICE_NAME}"