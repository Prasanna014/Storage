# Raspberry Pi Readiness Report

## Verdict: MISSING

**Document sections:** 0.1-0.25, 0.42-0.45, 55, 61.

| Requirement | Status | Evidence | Explanation | Missing Work |
|---|---|---|---|---|
| ARM64/Raspberry Pi OS/Debian support | PLANNED_ONLY | `docs/RASPBERRY_PI_FROM_SCRATCH.md` | Documentation names Raspberry Pi OS and Node 22, but no architecture build matrix or ARM artifact. | ARM64 CI, package builds, supported OS validation. |
| One command from fresh Pi | MISSING | `scripts/install-raspberry-pi.sh` | Script requires a preinstalled Node runtime and pre-mounted/verified disk. | Bootstrap OS dependencies, safe disk discovery and registration, interactive/noninteractive setup. |
| HDD/SSD support and mount management | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts` | Configurable data root and `statfs` use exist. | Device discovery, supported filesystem classification, mount/reconnect manager. |
| Two-storage separation | PARTIALLY_IMPLEMENTED | `scripts/install-raspberry-pi.sh`, `infrastructure/systemd/mynas.service` | Application path and data root are separated by convention. | Enforce system/app/log/cache/temp/backup roots; verified disk identity. |
| PostgreSQL service | PLANNED_ONLY | `infrastructure/docker/docker-compose.yml` | Compose has PostgreSQL only. The Pi installer and systemd unit do not install/start it. | Pi PostgreSQL service, migration at startup, backups/health checks. |
| Workers/indexer/media | MISSING | None | No separate executable/systemd worker/indexer/media service. | Queue worker and resource-limited media/index processes. |
| Local web/API | IMPLEMENTED | `backend/src/main.ts`, `infrastructure/systemd/mynas.service` | Nest static web/API server and a hardened systemd service exist. | Production TLS/reverse proxy and service health supervision. |
| Local discovery | MISSING | None | No Avahi/mDNS or configurable hostname service. | Add mDNS/DNS-SD installation and configuration. |
| Offline/LAN operation | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts` | Local API works independently of a gateway concept. | Real network state, offline UI, storage disconnect state, tested LAN-only behavior. |
| Remote access | PLANNED_ONLY | `infrastructure/systemd/mynas-outbound-tunnel@.service` | Unit refers to a non-existent `mynas-tunnel-client`; no gateway is in repo. | Implement/deploy secure outbound tunnel and registry. |
| Updates/rollback | MISSING | None | No signed package/update/rollback mechanism. | Versioned update manager and recovery procedure. |