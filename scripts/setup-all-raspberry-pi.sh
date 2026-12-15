#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — ONE-FILE COMPLETE RASPBERRY PI 5 APPLIANCE SETUP
# ==============================================================================
# Automates the entire Raspberry Pi 5 setup in one single run:
#   1. Installs Node.js 22 LTS, ffmpeg, smartmontools, exFAT & NTFS drivers, cryptsetup
#   2. Detects your connected External HDD/SSD (e.g. Seagate) & mounts safely (NEVER formats!)
#   3. Installs gated power helper (Safe Shutdown / Safe Eject) & SMART health support
#   4. Builds & installs MyNAS systemd service with Dual-Resident Metadata Mirroring
#   5. Configures Secure Remote Access (Tailscale Private HTTPS OR Cloudflare Tunnel HTTPS)
#
# Usage:
#   sudo bash scripts/setup-all-raspberry-pi.sh
# ==============================================================================

if [[ "${EUID}" -ne 0 ]]; then
  echo "Please run this script with sudo: sudo bash scripts/setup-all-raspberry-pi.sh"
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_ROOT="/mnt/mynas-data"

echo ""
echo "=============================================================="
echo "  MyNAS — COMPLETE ONE-FILE RASPBERRY PI 5 SETUP"
echo "=============================================================="

echo "[1/6] Installing required appliance packages (including mDNS & Wi-Fi hotspot support)..."
apt-get update -qq
apt-get install -y -qq curl ca-certificates openssl ffmpeg smartmontools exfatprogs ntfs-3g cryptsetup avahi-daemon network-manager dnsmasq-base
systemctl enable --now avahi-daemon >/dev/null 2>&1 || true
systemctl enable --now NetworkManager >/dev/null 2>&1 || true

# Set friendly any-router local hostname (http://mynas.local:3000) if still default
if [[ "$(hostname 2>/dev/null || true)" == "raspberrypi" ]]; then
  hostnamectl set-hostname mynas || true
fi

# Prevent Raspberry Pi 5 USB HDD disconnects & sleep during large phone backups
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

echo ""
echo "[2/6] Detecting attached USB / External Storage Drives..."
lsblk -o NAME,PATH,SIZE,FSTYPE,LABEL,MODEL,TRAN
echo ""
echo "NOTE: If you have a Seagate password-protected drive using Seagate Toolkit,"
echo "unlock & disable Seagate's Windows/Mac hardware lock once on PC/Mac so Linux"
echo "can mount it directly — then enable MyNAS Drive Password Lock in Storage & Recovery."
echo ""
read -r -p "Enter the external drive partition to mount (e.g. /dev/sda1) or press Enter if already mounted at ${DATA_ROOT}: " SELECTED_PART

if [[ -n "${SELECTED_PART}" ]]; then
  bash "${REPO_ROOT}/scripts/mount-portable-drive.sh" "${SELECTED_PART}" "${DATA_ROOT}"
fi

if ! mountpoint -q "${DATA_ROOT}"; then
  echo "ERROR: ${DATA_ROOT} is still not a mounted external drive. Connect & select your HDD/SSD partition first."
  exit 1
fi

echo ""
echo "[3/6] Installing Raspberry Pi Safe Power, Eject & Plug-and-Play Wi-Fi Helpers..."
install -d -m 0750 /usr/local/lib/mynas
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-power-helper" /usr/local/lib/mynas/mynas-power-helper
install -o root -g root -m 0440 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-power.sudoers" /etc/sudoers.d/mynas-power
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-wifi-helper" /usr/local/lib/mynas/mynas-wifi-helper
install -o root -g root -m 0440 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-wifi.sudoers" /etc/sudoers.d/mynas-wifi
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-wifi-watchdog.sh" /usr/local/lib/mynas/mynas-wifi-watchdog.sh
install -o root -g root -m 0644 "${REPO_ROOT}/infrastructure/systemd/mynas-wifi-watchdog.service" /etc/systemd/system/mynas-wifi-watchdog.service
install -o root -g root -m 0755 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-device-guardian.js" /usr/local/lib/mynas/mynas-device-guardian.js
install -o root -g root -m 0644 "${REPO_ROOT}/infrastructure/systemd/mynas-device-guardian.service" /etc/systemd/system/mynas-device-guardian.service

echo ""
echo "[4/6] Installing & starting MyNAS Appliance + Auto-Hotspot Watchdog Services..."
MYNAS_DATA_ROOT="${DATA_ROOT}" bash "${REPO_ROOT}/scripts/install-raspberry-pi.sh"

# Enable hardware safe-shutdown/eject & optional LUKS unlock support in /etc/mynas/mynas.env
ENV_FILE="/etc/mynas/mynas.env"
if [[ -f "${ENV_FILE}" ]]; then
  grep -q '^MYNAS_POWER_CONTROL_ENABLED=' "${ENV_FILE}" || echo "MYNAS_POWER_CONTROL_ENABLED=true" >> "${ENV_FILE}"
  systemctl restart mynas
fi

echo ""
echo "[5/6] Choose Secure Remote Access Mode (Zero Router Port Forwarding):"
echo "  1) Tailscale Private HTTPS  (Most secure for personal/family data — zero public exposure!)"
echo "  2) Cloudflare Tunnel HTTPS  (Custom HTTPS domain, no VPN app needed — add Cloudflare Access OTP)"
echo "  3) Skip for now             (Home Wi-Fi LAN only)"
read -r -p "Select option [1/2/3]: " REMOTE_CHOICE

case "${REMOTE_CHOICE}" in
  1)
    if ! command -v tailscale >/dev/null 2>&1; then
      curl -fsSL https://tailscale.com/install.sh | sh
    fi
    # Security hardening: do NOT enable Tailscale SSH automatically; keep least-privilege tailnet access.
    tailscale up
    bash "${REPO_ROOT}/scripts/enable-tailscale-serve.sh"
    TS_URL="$(tailscale serve status | grep -oE 'https://[^ ]+' | head -n1 || true)"
    if [[ -n "${TS_URL}" && -f "${ENV_FILE}" ]]; then
      sed -i '/^MYNAS_PUBLIC_URL=/d' "${ENV_FILE}"
      echo "MYNAS_PUBLIC_URL=${TS_URL}" >> "${ENV_FILE}"
      systemctl restart mynas
      echo "Tailscale Private HTTPS Active: ${TS_URL}"
    fi
    ;;
  2)
    read -r -s -p "Paste your Cloudflare Tunnel Token: " CF_TOKEN
    echo ""
    read -r -p "Enter your Public HTTPS URL (e.g. https://home.yourdomain.com): " CF_URL
    bash "${REPO_ROOT}/scripts/enable-cloudflare-tunnel.sh" "${CF_TOKEN}" "${CF_URL}"
    ;;
  *)
    echo "Skipping remote tunnel setup for now. You can run enable-tailscale-serve.sh or enable-cloudflare-tunnel.sh later."
    ;;
esac

echo ""
echo "[6/6] Saving Unique Box Sticker Credentials (/etc/mynas/box-sticker-qr.json)..."
LAN_IP="$(hostname -I | awk '{print $1}')"
HOST_LOCAL="$(hostname 2>/dev/null || echo mynas)"
DEV_CODE="$(grep '^MYNAS_DEVICE_CODE=' "${ENV_FILE}" 2>/dev/null | tail -n1 | cut -d= -f2- || echo 'mynas-home')"
HS_SSID="$(grep '^MYNAS_SETUP_HOTSPOT_SSID=' "${ENV_FILE}" 2>/dev/null | tail -n1 | cut -d= -f2- || echo 'MyNAS-Setup-HOME')"
HS_PASS="$(grep '^MYNAS_SETUP_HOTSPOT_PASSWORD=' "${ENV_FILE}" 2>/dev/null | tail -n1 | cut -d= -f2- || true)"
CLAIM_PIN="$(grep '^MYNAS_FACTORY_CLAIM_CODE=' "${ENV_FILE}" 2>/dev/null | tail -n1 | cut -d= -f2- || true)"
PUB_URL="$(grep '^MYNAS_PUBLIC_URL=' "${ENV_FILE}" 2>/dev/null | tail -n1 | cut -d= -f2- || echo "http://${LAN_IP}:3000")"

cat > /etc/mynas/box-sticker-qr.json <<EOF
{"product":"MyNAS","version":1,"deviceCode":"${DEV_CODE}","setupHotspotSsid":"${HS_SSID}","setupHotspotPassword":"${HS_PASS}","claimCode":"${CLAIM_PIN}","lanUrl":"http://${HOST_LOCAL}.local:3000","remoteUrl":"${PUB_URL}"}
EOF
chmod 0600 /etc/mynas/box-sticker-qr.json

echo ""
echo "=============================================================="
echo "  MyNAS RASPBERRY PI 5 APPLIANCE IS LIVE!"
echo "=============================================================="
echo "  Any-Router URL : http://${HOST_LOCAL}.local:3000"
echo "  Home Wi-Fi IP  : http://${LAN_IP}:3000"
echo "  Remote URL     : ${PUB_URL}"
echo "  Health Check   : $(curl -s http://127.0.0.1:3000/api/health || echo 'starting...')"
echo "  Data Drive     : ${DATA_ROOT} (Per-user AES-256-GCM vault + OPEN_MY_FILES_OFFLINE.html)"
echo "  Pi Meta Mirror : /var/lib/mynas/metadata-backup (Burned-Pi protection active)"
echo ""
echo "  --- UNIQUE BOX STICKER (FOR ANY-NETWORK WI-FI SETUP) ---"
echo "  Box ID               : ${DEV_CODE}"
echo "  Setup Hotspot Wi-Fi  : ${HS_SSID}  (auto-opens at 10.42.0.1 if Wi-Fi is lost)"
echo "  Setup Hotspot Pass   : ${HS_PASS}"
echo "  Box Claim PIN        : ${CLAIM_PIN}"
echo "  Box QR JSON          : /etc/mynas/box-sticker-qr.json"
echo ""
echo "  Next Steps:"
echo "   1. Open http://${HOST_LOCAL}.local:3000 (or http://${LAN_IP}:3000) on your phone/PC."
echo "   2. Go to Settings -> Wi-Fi Manager to switch/manage Home Wi-Fi from your phone."
echo "   3. Go to Storage & Recovery -> Set Drive Password (Admin unlocks once for family)."
echo "   4. Go to Phone Backup on iPhone Safari to back up your photos & videos!"
echo "=============================================================="
