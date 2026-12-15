#!/usr/bin/env bash
set -euo pipefail

# Burned / Replacement Raspberry Pi Disaster Recovery Script
#
# Use this when replacing a damaged Raspberry Pi while keeping the customer's external HDD/SSD.
# It validates the SHA-256 recovery metadata bundle stored on the HDD, restores the Pi's local
# metadata mirror, and prepares MyNAS to serve all existing users, folders, files, and shares.
#
# Usage:
#   sudo MYNAS_DATA_ROOT=/mnt/mynas-data bash scripts/rebuild-on-new-pi.sh

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this recovery script with sudo."
  exit 1
fi

DATA_ROOT="${MYNAS_DATA_ROOT:-/mnt/mynas-data}"
PI_MIRROR_ROOT="${MYNAS_LOCAL_METADATA_BACKUP_ROOT:-/var/lib/mynas/metadata-backup}"
HDD_BUNDLE="${DATA_ROOT}/.nas-system/recovery-bundle/latest-bundle.json"

if [[ ! -d "${DATA_ROOT}" ]]; then
  echo "ERROR: External HDD data root ${DATA_ROOT} does not exist. Mount your external drive first."
  exit 1
fi

if [[ ! -f "${HDD_BUNDLE}" ]]; then
  echo "ERROR: No HDD recovery bundle found at ${HDD_BUNDLE}."
  echo "Make sure the customer HDD is mounted at ${DATA_ROOT}."
  exit 1
fi

echo "Verifying SHA-256 checksum of HDD recovery metadata bundle..."
node -e '
const fs = require("fs");
const crypto = require("crypto");
const bundle = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (bundle.schemaVersion !== 2 || !bundle.bundleSha256 || !bundle.artifacts) {
  console.error("Invalid bundle schema");
  process.exit(1);
}
const { bundleSha256, ...rest } = bundle;
const computed = crypto.createHash("sha256").update(JSON.stringify(rest), "utf8").digest("hex");
if (computed !== bundleSha256) {
  console.error("Bundle SHA-256 mismatch! Try restoring from history/ snapshot.");
  process.exit(1);
}
console.log("Verified OK:", {
  bundleId: bundle.bundleId,
  createdAt: bundle.createdAt,
  counts: bundle.counts,
});
' "${HDD_BUNDLE}"

if id -u mynas >/dev/null 2>&1; then
  install -d -o mynas -g mynas -m 0750 "${PI_MIRROR_ROOT}" "${PI_MIRROR_ROOT}/history"
  cp "${HDD_BUNDLE}" "${PI_MIRROR_ROOT}/latest-bundle.json"
  chown mynas:mynas "${PI_MIRROR_ROOT}/latest-bundle.json"
  chmod 0600 "${PI_MIRROR_ROOT}/latest-bundle.json"
fi

echo "Syncing verified metadata bundle onto replacement Raspberry Pi..."
if systemctl list-unit-files | grep -q "^mynas.service"; then
  systemctl restart mynas
  echo "mynas.service restarted."
fi

echo ""
echo "Replacement Raspberry Pi recovery preparation complete!"
echo "Next step: sign in as your existing administrator and click"
echo "  Storage & Recovery -> Rebuild from HDD"
echo "to reconcile any files added between the last snapshot and hardware failure."
