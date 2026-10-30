#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="${MYNAS_APP_ROOT:-/opt/mynas}"
DATA_ROOT="${MYNAS_DATA_ROOT:-/mnt/mynas-data}"
STATE_ROOT="${MYNAS_STATE_ROOT:-/var/lib/mynas}"
SERVICE_USER="${MYNAS_SERVICE_USER:-mynas}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run with sudo."
  exit 1
fi

if [[ ! -d "${DATA_ROOT}" ]]; then
  echo "Refusing to create customer storage beneath an unmounted data root: ${DATA_ROOT}"
  exit 1
fi

install -d -m 0750 "${APP_ROOT}"/{app,config,logs,cache,tmp,backups}
install -d -m 0750 "${STATE_ROOT}"
install -d -o "${SERVICE_USER}" -g "${SERVICE_USER}" -m 0750 "${DATA_ROOT}"/{files,.nas-system}
echo "Created MyNAS runtime folders. Disk identity and mount validation remain a manual operator responsibility in the current release."