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

tailscale serve --bg --https=443 http://127.0.0.1:3000
tailscale serve status