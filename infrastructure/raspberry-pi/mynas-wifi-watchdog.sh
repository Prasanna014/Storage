#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — Automatic Setup Wi-Fi Hotspot Watchdog (Plug-and-Play Any-Network Mode)
# ==============================================================================
# Runs continuously on Raspberry Pi 5:
#  - If Ethernet or any saved home Wi-Fi connects -> normal NAS mode.
#  - If NO network is connected for ~45 seconds (brand-new home, moved house,
#    or changed router Wi-Fi password) -> automatically starts this box's
#    unique, WPA2 password-protected Setup Hotspot (MyNAS-Setup-XXXX on 10.42.0.1)
#    so ONLY the owner with the box sticker can pair their new Wi-Fi from phone.
# ==============================================================================

HELPER="/usr/local/lib/mynas/mynas-wifi-helper"
ENV_FILE="/etc/mynas/mynas.env"
HOTSPOT_CON="mynas-setup-hotspot"

load_env_var() {
  local key="$1"
  if [[ -f "${ENV_FILE}" ]]; then
    grep -E "^${key}=" "${ENV_FILE}" | tail -n1 | cut -d= -f2- || true
  fi
}

has_normal_network() {
  # Connected Ethernet OR connected Wi-Fi (excluding our temporary setup hotspot)
  if nmcli -t -f TYPE,STATE device status 2>/dev/null | grep -Eq '^ethernet:connected$'; then
    return 0
  fi
  local active_wifi
  active_wifi="$(nmcli -t -f NAME,TYPE connection show --active 2>/dev/null | awk -F: -v hs="${HOTSPOT_CON}" '$2=="802-11-wireless" && $1!=hs {print $1; exit}')"
  [[ -n "${active_wifi}" ]]
}

hotspot_running() {
  nmcli -t -f NAME connection show --active 2>/dev/null | grep -Fxq "${HOTSPOT_CON}"
}

DISCONNECTED_CHECKS=0
# Give NetworkManager initial time after boot to associate with a saved home Wi-Fi or Ethernet
sleep 15

while true; do
  if has_normal_network; then
    DISCONNECTED_CHECKS=0
    if hotspot_running; then
      "${HELPER}" stop-hotspot >/dev/null 2>&1 || true
    fi
  else
    DISCONNECTED_CHECKS=$((DISCONNECTED_CHECKS + 1))
    if [[ "${DISCONNECTED_CHECKS}" -ge 3 ]] && ! hotspot_running; then
      HS_SSID="$(load_env_var MYNAS_SETUP_HOTSPOT_SSID)"
      HS_PASS="$(load_env_var MYNAS_SETUP_HOTSPOT_PASSWORD)"
      DEV_CODE="$(load_env_var MYNAS_DEVICE_CODE)"
      if [[ -z "${HS_SSID}" ]]; then
        SUFFIX="$(echo "${DEV_CODE:-0001}" | sed 's/.*-//' | tr '[:lower:]' '[:upper:]')"
        HS_SSID="MyNAS-Setup-${SUFFIX}"
      fi
      if [[ -n "${HS_PASS}" && "${#HS_PASS}" -ge 8 ]]; then
        printf '%s\n' "${HS_PASS}" | "${HELPER}" start-hotspot "${HS_SSID}" >/dev/null 2>&1 || true
      fi
    fi
  fi
  sleep 15
done
