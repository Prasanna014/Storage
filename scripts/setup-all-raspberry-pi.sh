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

echo "[1/5] Installing required appliance packages..."
apt-get update -qq
apt-get install -y -qq curl ca-certificates openssl ffmpeg smartmontools exfatprogs ntfs-3g cryptsetup

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]]; then
  echo "Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y -qq nodejs
fi

echo ""
echo "[2/5] Detecting attached USB / External Storage Drives..."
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
echo "[3/5] Installing Raspberry Pi Safe Power & Eject helper..."
install -d -m 0750 /usr/local/lib/mynas
install -o root -g root -m 0750 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-power-helper" /usr/local/lib/mynas/mynas-power-helper
install -o root -g root -m 0440 "${REPO_ROOT}/infrastructure/raspberry-pi/mynas-power.sudoers" /etc/sudoers.d/mynas-power

echo ""
echo "[4/5] Installing & starting MyNAS Appliance Service..."
MYNAS_DATA_ROOT="${DATA_ROOT}" bash "${REPO_ROOT}/scripts/install-raspberry-pi.sh"

# Enable hardware safe-shutdown/eject & optional LUKS unlock support in /etc/mynas/mynas.env
ENV_FILE="/etc/mynas/mynas.env"
if [[ -f "${ENV_FILE}" ]]; then
  grep -q '^MYNAS_POWER_CONTROL_ENABLED=' "${ENV_FILE}" || echo "MYNAS_POWER_CONTROL_ENABLED=true" >> "${ENV_FILE}"
  systemctl restart mynas
fi

echo ""
echo "[5/5] Choose Secure Remote Access Mode (Zero Router Port Forwarding):"
echo "  1) Tailscale Private HTTPS  (Most secure for personal/family data — zero public exposure!)"
echo "  2) Cloudflare Tunnel HTTPS  (Custom HTTPS domain, no VPN app needed — add Cloudflare Access OTP)"
echo "  3) Skip for now             (Home Wi-Fi LAN only)"
read -r -p "Select option [1/2/3]: " REMOTE_CHOICE

case "${REMOTE_CHOICE}" in
  1)
    if ! command -v tailscale >/dev/null 2>&1; then
      curl -fsSL https://tailscale.com/install.sh | sh
    fi
    tailscale up --ssh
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

LAN_IP="$(hostname -I | awk '{print $1}')"
echo ""
echo "=============================================================="
echo "  MyNAS RASPBERRY PI 5 APPLIANCE IS LIVE!"
echo "=============================================================="
echo "  Home Wi-Fi URL : http://${LAN_IP}:3000"
echo "  Health Check   : $(curl -s http://127.0.0.1:3000/api/health || echo 'starting...')"
echo "  Data Drive     : ${DATA_ROOT} (Human-readable files/ + OPEN_MY_FILES_OFFLINE.html)"
echo "  Pi Meta Mirror : /var/lib/mynas/metadata-backup (Burned-Pi protection active)"
echo ""
echo "  Next Steps:"
echo "   1. Open http://${LAN_IP}:3000 on your phone/computer and sign in."
echo "   2. Go to Storage & Recovery -> Set Drive Password to require a drive password after login."
echo "   3. Go to Phone Backup on your iPhone Safari to back up your photos & videos!"
echo "=============================================================="
