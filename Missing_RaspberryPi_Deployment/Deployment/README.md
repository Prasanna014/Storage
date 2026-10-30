# Deployment Gap

Feature: Signed, idempotent fresh-Pi installer and lifecycle operations.

Reason: Current installer requires Node.js and a mounted data root, omits required JWT/bootstrap admin environment values, and does not install PostgreSQL/migrations/workers/TLS.

Required Files: `scripts/bootstrap-raspberry-pi.sh`, `scripts/install.sh`, package manifest, upgrade/rollback/uninstall scripts, version metadata.

Required Scripts: Dependency bootstrap, signed artifact verification, safe installer, migration runner, upgrade, rollback, uninstall, configuration backup.

Required Folders: `/opt/mynas/{app,config,logs,cache,tmp,backups}`, `/var/lib/mynas`, configurable customer data mount.

Required Database Changes: Migration state and configuration backup metadata.

Required APIs: Update status, setup status, release compatibility only after service implementation.

Required Testing: Fresh OS, installer idempotency, failed install rollback, reboot order, update/rollback, disk absent at boot.

Priority: CRITICAL.