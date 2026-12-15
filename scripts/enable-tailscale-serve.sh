#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this helper with sudo."
  exit 1
fi

if ! command -v tailscale >/dev/null 2>&1; then
  echo "Install and authenticate Tailscale on this Pi first."
  exit 1
fi

if ! systemctl is-active --quiet mynas.service; then
  echo "MyNAS must be running before enabling private HTTPS access."
  exit 1
fi

# Security requirement: Keep Tailscale Funnel DISABLED unless owner explicitly enables public exposure.
if tailscale funnel status 2>/dev/null | grep -qiE 'funnel on|https://'; then
  echo "WARNING: Tailscale Funnel appears enabled! Disabling public Funnel to keep NAS private to tailnet."
  tailscale funnel --https=443 off >/dev/null 2>&1 || true
fi

tailscale serve --bg --https=443 http://127.0.0.1:3000
echo "Private Tailscale Serve HTTPS configured (Funnel remains OFF)."
tailscale serve status
