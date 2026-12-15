#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — Read-Only Security, Reliability & Dependency Health Audit Script
# ==============================================================================
# Safe to run anytime on Raspberry Pi 5 (makes ZERO destructive changes!).
# Checks:
#   1. npm dependency vulnerabilities (npm audit --omit=dev)
#   2. External drive mount options & available free disk space
#   3. SMART HDD/SSD health & temperature
#   4. systemd service status & unexpected restart count
#   5. Plaintext secret hygiene in /etc/mynas/mynas.env
# ==============================================================================

INSTALL_ROOT="${MYNAS_INSTALL_ROOT:-/opt/mynas}"
DATA_ROOT="${MYNAS_DATA_ROOT:-/mnt/mynas-data}"
ENV_FILE="/etc/mynas/mynas.env"

echo "=== MyNAS Read-Only Security & Reliability Check ($(date -Iseconds)) ==="

echo ""
echo "[1/5] Storage Mount & Free Space:"
findmnt --target "${DATA_ROOT}" -o SOURCE,TARGET,FSTYPE,OPTIONS 2>/dev/null || echo "WARNING: ${DATA_ROOT} is not a mounted filesystem!"
df -h "${DATA_ROOT}" 2>/dev/null || true

echo ""
echo "[2/5] SMART Drive Health:"
if command -v smartctl >/dev/null 2>&1; then
  for dev in /dev/sd?; do
    [[ -b "${dev}" ]] || continue
    echo "--- ${dev} ---"
    smartctl -H "${dev}" 2>/dev/null | grep -E "overall-health|SMART" || true
  done
else
  echo "smartctl not installed (install smartmontools)"
fi

echo ""
echo "[3/5] systemd Service Stability:"
systemctl show mynas.service -p ActiveState -p NRestarts -p MemoryCurrent 2>/dev/null || echo "mynas.service not installed"

echo ""
echo "[4/5] Configuration Secret Hygiene:"
if [[ -f "${ENV_FILE}" ]]; then
  if grep -q '^MYNAS_INITIAL_ADMIN_PASSWORD=' "${ENV_FILE}" && [[ -f "${DATA_ROOT}/.mynas-users.json" ]]; then
    echo "WARNING: Plaintext MYNAS_INITIAL_ADMIN_PASSWORD is still present in ${ENV_FILE} after bootstrap. Remove that line safely."
  else
    echo "OK: No leftover plaintext initial admin password in ${ENV_FILE}."
  fi
  stat -c "Permissions on ${ENV_FILE}: %a (%U:%G)" "${ENV_FILE}" 2>/dev/null || true
else
  echo "NOTE: ${ENV_FILE} not found (local dev host)."
fi

echo ""
echo "[5/5] Backend Production Dependency Vulnerability Check:"
if [[ -f "${INSTALL_ROOT}/backend/package-lock.json" ]]; then
  npm --prefix "${INSTALL_ROOT}/backend" audit --omit=dev --audit-level=moderate || true
else
  echo "Run: npm --prefix backend audit --omit=dev"
fi
