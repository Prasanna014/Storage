# Deployment Readiness Report

## Verdict: MISSING

**Document sections:** 0.6-0.10, 0.20, 0.22-0.24, 55, 61.

| Requirement | Status | Evidence Files | Explanation | Recommended Solution | Priority |
|---|---|---|---|---|---|
| Fresh Pi one-command install | MISSING | `scripts/install-raspberry-pi.sh` | Existing script cannot start from a clean Raspberry Pi OS because it requires Node and a mounted data disk first. | Create signed bootstrap installer with prerequisite install, disk discovery, setup wizard. | CRITICAL |
| Idempotent installer | PARTIALLY_IMPLEMENTED | `scripts/install-raspberry-pi.sh` | Service account and environment creation are partly idempotent. Copy/install is not verified against existing active data/database. | Add version/state checks, migration backups, idempotency tests. | CRITICAL |
| Docker Compose deployment | PARTIALLY_IMPLEMENTED | `infrastructure/docker/docker-compose.yml` | Only PostgreSQL is defined. | Define API, worker, web/reverse proxy, volumes, network, health checks. | HIGH |
| systemd startup | PARTIALLY_IMPLEMENTED | `infrastructure/systemd/mynas.service` | API starts after filesystem target with hardening. | Add PostgreSQL, worker, indexer, media, storage dependencies and readiness gates. | HIGH |
| Upgrade/uninstall/rollback | MISSING | None | No operational implementation or runbook. | Signed artifact lifecycle with configuration/data backups. | CRITICAL |
| TLS/production reverse proxy | MISSING | None | HTTP only and no proxy config. | Add Caddy/Nginx or managed gateway TLS deployment. | CRITICAL |