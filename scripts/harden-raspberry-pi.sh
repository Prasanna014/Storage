#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# MyNAS — Raspberry Pi 5 OS Security Hardening & Audit Script (Phase 14)
# ==============================================================================
# Default mode is READ-ONLY AUDIT (safe, changes nothing).
# Pass --apply ONLY after reviewing output and confirming you will not lock out
# your active SSH session.
#
# Usage:
#   sudo bash scripts/harden-raspberry-pi.sh          # Read-only audit
#   sudo bash scripts/harden-raspberry-pi.sh --apply  # Apply safe hardening
# ==============================================================================

APPLY=false
if [[ "${1:-}" == "--apply" ]]; then
  APPLY=true
fi

echo "=============================================================="
echo "  MyNAS Raspberry Pi 5 Hardening $([[ "${APPLY}" == "true" ]] && echo '(APPLY MODE)' || echo '(READ-ONLY AUDIT)')"
echo "=============================================================="

echo ""
echo "[1] Checking MyNAS service user & file permissions..."
id mynas 2>/dev/null || echo "  WARN: Dedicated 'mynas' user not found yet."
if [[ -f /etc/mynas/mynas.env ]]; then
  stat -c "  /etc/mynas/mynas.env -> owner=%U:%G mode=%a" /etc/mynas/mynas.env
  if grep -q '^MYNAS_INITIAL_ADMIN_PASSWORD=' /etc/mynas/mynas.env 2>/dev/null; then
    echo "  WARN: Plaintext MYNAS_INITIAL_ADMIN_PASSWORD still present in /etc/mynas/mynas.env!"
  fi
fi

echo ""
echo "[2] Checking listening network ports..."
ss -tulnp 2>/dev/null | head -n 30 || true

echo ""
echo "[3] Checking Tailscale Serve & Funnel exposure..."
if command -v tailscale >/dev/null 2>&1; then
  tailscale status --peers=false 2>/dev/null || true
  if tailscale funnel status 2>/dev/null | grep -qiE 'funnel on|https://'; then
    echo "  CRITICAL: Tailscale Funnel appears ENABLED! Public exposure is NOT recommended."
  else
    echo "  OK: Tailscale Funnel is disabled."
  fi
else
  echo "  INFO: Tailscale not installed (LAN-only mode)."
fi

echo ""
echo "[4] Checking SSH hardening status..."
if [[ -f /etc/ssh/sshd_config ]]; then
  grep -iE '^(PermitRootLogin|PasswordAuthentication|PubkeyAuthentication)' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null || echo "  INFO: Using default sshd_config values."
fi

echo ""
echo "[5] Checking UFW firewall..."
if command -v ufw >/dev/null 2>&1; then
  ufw status verbose || true
else
  echo "  WARN: ufw is not installed (install via: sudo apt install ufw)."
fi

echo ""
echo "[6] Checking Device Guardian & MyNAS systemd services..."
systemctl is-active mynas.service 2>/dev/null || echo "  WARN: mynas.service is not active"
systemctl is-active mynas-device-guardian.service 2>/dev/null || echo "  WARN: mynas-device-guardian.service is not active"

if [[ "${APPLY}" != "true" ]]; then
  echo ""
  echo "Audit complete. No system settings were modified."
  echo "To apply least-privilege firewall & file permission hardening, run:"
  echo "  sudo bash scripts/harden-raspberry-pi.sh --apply"
  exit 0
fi

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: --apply requires sudo/root."
  exit 1
fi

echo ""
echo "Applying safe, non-lockout hardening changes..."

# 1. Enforce strict permissions on /etc/mynas & /var/lib/mynas-guardian
if [[ -d /etc/mynas ]]; then
  chmod 0750 /etc/mynas
  [[ -f /etc/mynas/mynas.env ]] && chmod 0640 /etc/mynas/mynas.env && chown root:mynas /etc/mynas/mynas.env
  [[ -f /etc/mynas/box-sticker-qr.json ]] && chmod 0600 /etc/mynas/box-sticker-qr.json
fi
install -d -o mynas -g mynas -m 0750 /var/lib/mynas-guardian

# 2. Configure UFW safely (NEVER lock out active SSH on LAN or tailscale0!)
if ! command -v ufw >/dev/null 2>&1; then
  apt-get update -qq && apt-get install -y -qq ufw
fi
ufw default deny incoming
ufw default allow outgoing
# Allow SSH from private RFC1918 LAN ranges and Tailscale interface only (never public WAN)
ufw allow from 192.168.0.0/16 to any port 22 proto tcp comment 'SSH LAN 192.168/16'
ufw allow from 10.0.0.0/8 to any port 22 proto tcp comment 'SSH LAN 10/8'
ufw allow from 172.16.0.0/12 to any port 22 proto tcp comment 'SSH LAN 172.16/12'
ufw allow in on tailscale0 to any port 22 proto tcp comment 'SSH Tailscale'
# Allow MyNAS HTTP on LAN + Tailscale only
ufw allow from 192.168.0.0/16 to any port 3000 proto tcp comment 'MyNAS LAN'
ufw allow from 10.0.0.0/8 to any port 3000 proto tcp comment 'MyNAS LAN/Hotspot'
ufw allow from 172.16.0.0/12 to any port 3000 proto tcp comment 'MyNAS LAN 172'
ufw allow in on tailscale0 to any port 3000 proto tcp comment 'MyNAS Tailscale'
# Allow mDNS (mynas.local) on LAN
ufw allow 5353/udp comment 'Avahi mDNS'
ufw --force enable

# 3. Disable root SSH login (safe — preserves user SSH password/key login so owner is NEVER locked out)
mkdir -p /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/90-mynas-hardening.conf <<'EOF'
PermitRootLogin no
MaxAuthTries 4
X11Forwarding no
EOF
sshd -t && systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true

# 4. Enable automatic security updates
apt-get install -y -qq unattended-upgrades || true
systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true

# 5. Ensure Device Guardian independent daemon is active
systemctl enable --now mynas-device-guardian.service >/dev/null 2>&1 || true

echo ""
echo "Hardening applied safely! Current UFW status:"
ufw status verbose
