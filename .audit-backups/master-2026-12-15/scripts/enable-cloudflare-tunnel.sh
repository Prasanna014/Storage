#!/usr/bin/env bash
set -euo pipefail

# Enables anywhere HTTPS remote access to MyNAS via an outbound Cloudflare Tunnel.
# Requires NO router port forwarding and NO VPN client on customer phones or laptops.
#
# Usage:
#   sudo bash scripts/enable-cloudflare-tunnel.sh <CLOUDFLARE_TUNNEL_TOKEN> <PUBLIC_HTTPS_URL>
#
# Example:
#   sudo bash scripts/enable-cloudflare-tunnel.sh eyJhIjoi... https://home.yourdomain.com

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this script with sudo."
  exit 1
fi

TUNNEL_TOKEN="${1:-}"
PUBLIC_URL="${2:-}"
ENV_FILE="/etc/mynas/mynas.env"

if [[ -z "${TUNNEL_TOKEN}" || -z "${PUBLIC_URL}" ]]; then
  echo "Usage: sudo bash scripts/enable-cloudflare-tunnel.sh <CLOUDFLARE_TUNNEL_TOKEN> <PUBLIC_HTTPS_URL>"
  echo ""
  echo "Steps in Cloudflare Zero Trust Dashboard (free plan works):"
  echo "  1. Networks -> Tunnels -> Create a tunnel -> Cloudflared"
  echo "  2. Copy the tunnel token."
  echo "  3. Add a Public Hostname (e.g. home.yourdomain.com) pointing to Service: http://127.0.0.1:3000"
  echo "  4. Run this script with that token and https://home.yourdomain.com"
  exit 1
fi

if [[ ! "${PUBLIC_URL}" =~ ^https:// ]]; then
  echo "PUBLIC_HTTPS_URL must start with https://"
  exit 1
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Installing cloudflared for ARM64/Debian..."
  ARCH="$(dpkg --print-architecture)"
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${ARCH}.deb" -o /tmp/cloudflared.deb
  dpkg -i /tmp/cloudflared.deb
  rm -f /tmp/cloudflared.deb
fi

echo "Installing cloudflared systemd service..."
cloudflared service uninstall >/dev/null 2>&1 || true
cloudflared service install "${TUNNEL_TOKEN}"
systemctl enable --now cloudflared

if [[ -f "${ENV_FILE}" ]]; then
  for pair in "MYNAS_PUBLIC_URL=${PUBLIC_URL}" "CORS_ORIGIN=${PUBLIC_URL},http://mynas.local:3000"; do
    key="${pair%%=*}"
    if grep -q "^${key}=" "${ENV_FILE}"; then
      sed -i "s|^${key}=.*|${pair}|" "${ENV_FILE}"
    else
      echo "${pair}" >> "${ENV_FILE}"
    fi
  done
  systemctl restart mynas
fi

echo ""
echo "Cloudflare Tunnel is active!"
echo "MyNAS is now accessible over HTTPS from anywhere (Web, Android, iOS) at:"
echo "  ${PUBLIC_URL}"
echo "No router port forwarding or client VPN is required."
