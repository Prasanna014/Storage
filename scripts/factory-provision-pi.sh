#!/usr/bin/env bash
set -euo pipefail

# Factory Provisioning Script for Company-Supplied Raspberry Pi 5 MyNAS Appliances
# Generates a unique device code, one-time pairing claim code, installs smartmontools + ffmpeg,
# configures safe power helper, and writes a printable QR sticker payload for the physical box.
#
# Usage:
#   sudo bash scripts/factory-provision-pi.sh [REMOTE_DOMAIN]
# Example:
#   sudo bash scripts/factory-provision-pi.sh mynas.in

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run with sudo."
  exit 1
fi

BASE_DOMAIN="${1:-mynas.local}"
ENV_FILE="/etc/mynas/mynas.env"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

DEVICE_SUFFIX="$(openssl rand -hex 2)"
DEVICE_SUFFIX_UP="$(echo "${DEVICE_SUFFIX}" | tr '[:lower:]' '[:upper:]')"
DEVICE_CODE="mynas-${DEVICE_SUFFIX}"
HOTSPOT_SSID="MyNAS-Setup-${DEVICE_SUFFIX_UP}"
HOTSPOT_PASS="$(openssl rand -base64 9 | tr -dc 'A-HJ-NP-Z2-9' | head -c 10)"
CLAIM_CODE="$(openssl rand -hex 4 | tr '[:lower:]' '[:upper:]')"
PUBLIC_URL="https://${DEVICE_CODE}.${BASE_DOMAIN}"

echo "Installing appliance media, SMART health, mDNS & Wi-Fi hotspot tools..."
apt-get update -qq
apt-get install -y -qq ffmpeg smartmontools avahi-daemon network-manager dnsmasq-base
systemctl enable --now avahi-daemon NetworkManager >/dev/null 2>&1 || true

install -d -m 0750 /usr/local/lib/mynas
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-power-helper" /usr/local/lib/mynas/mynas-power-helper
install -o root -g root -m 0440 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-power.sudoers" /etc/sudoers.d/mynas-power
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-wifi-helper" /usr/local/lib/mynas/mynas-wifi-helper
install -o root -g root -m 0440 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-wifi.sudoers" /etc/sudoers.d/mynas-wifi
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-wifi-watchdog.sh" /usr/local/lib/mynas/mynas-wifi-watchdog.sh
install -o root -g root -m 0644 "${REPO_ROOT}/infrastructure/systemd/mynas-wifi-watchdog.service" /etc/systemd/system/mynas-wifi-watchdog.service
systemctl daemon-reload
systemctl enable --now mynas-wifi-watchdog.service

mkdir -p /etc/mynas
cat > "${ENV_FILE}" <<EOF
NODE_ENV=production
PORT=3000
MYNAS_DATA_ROOT=/mnt/mynas-data
MYNAS_LOCAL_METADATA_BACKUP_ROOT=/var/lib/mynas/metadata-backup
MYNAS_BACKUP_ROOT=/mnt/mynas-backups
MYNAS_REQUIRE_MOUNTED_STORAGE=true
MYNAS_WEB_ROOT=/opt/mynas/frontend/web
MYNAS_DEVICE_CODE=${DEVICE_CODE}
MYNAS_DEVICE_NAME=MyNAS Home
MYNAS_SETUP_HOTSPOT_SSID=${HOTSPOT_SSID}
MYNAS_SETUP_HOTSPOT_PASSWORD=${HOTSPOT_PASS}
MYNAS_PUBLIC_URL=${PUBLIC_URL}
MYNAS_FACTORY_UNCLAIMED=true
MYNAS_FACTORY_CLAIM_CODE=${CLAIM_CODE}
MYNAS_USER_VAULT_DEFAULT=true
MYNAS_POWER_CONTROL_ENABLED=true
JWT_SECRET=$(openssl rand -base64 48)
MYNAS_STORAGE_MASTER_KEY=$(openssl rand -base64 32)
EOF
chmod 0640 "${ENV_FILE}"
chown root:mynas "${ENV_FILE}" 2>/dev/null || true

QR_JSON="{\"product\":\"MyNAS\",\"version\":1,\"deviceCode\":\"${DEVICE_CODE}\",\"setupHotspotSsid\":\"${HOTSPOT_SSID}\",\"setupHotspotPassword\":\"${HOTSPOT_PASS}\",\"remoteUrl\":\"${PUBLIC_URL}\",\"lanUrl\":\"http://mynas.local:3000\",\"claimCode\":\"${CLAIM_CODE}\"}"
echo "${QR_JSON}" > "/etc/mynas/box-sticker-qr.json"
chmod 0600 "/etc/mynas/box-sticker-qr.json"

echo ""
echo "=========================================================="
echo " MyNAS FACTORY PROVISIONING COMPLETE"
echo "=========================================================="
echo " Box ID             : ${DEVICE_CODE}"
echo " Setup Hotspot SSID : ${HOTSPOT_SSID}"
echo " Setup Hotspot Pass : ${HOTSPOT_PASS}"
echo " Box Claim PIN      : ${CLAIM_CODE}"
echo " Remote URL         : ${PUBLIC_URL}"
echo " Wi-Fi Join QR      : WIFI:T:WPA;S:${HOTSPOT_SSID};P:${HOTSPOT_PASS};;"
echo " App Setup QR JSON  : /etc/mynas/box-sticker-qr.json"
echo " Print both on the physical box sticker so ONLY this"
echo " customer can pair and claim their own MyNAS box."
echo "=========================================================="
