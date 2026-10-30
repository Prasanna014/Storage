# Raspberry Pi Readiness Report

## Supported Today

- Raspberry Pi OS/Debian-style Linux manual setup path.
- Detailed fresh-device procedure in [RASPBERRY_PI_FROM_SCRATCH.md](RASPBERRY_PI_FROM_SCRATCH.md), including temporary no-external-disk testing.
- Node/NestJS API and static web UI, subject to ARM64 native dependency installation.
- Configurable customer data root on a manually mounted HDD/SSD; the Pi installer and service now refuse to start against an unmounted data root.
- Local account bootstrap, JWT auth, coarse RBAC, file storage, resumable browser uploads, download, basic thumbnails, recovery metadata, and full content-plus-metadata snapshots with checksum verification.
- Private remote web access through Tailscale Serve HTTPS for approved tailnet clients; no public MyNAS gateway is included.
- Existing hardened API `systemd` unit.

## Unsupported Or Incomplete

- One-command clean-Pi appliance bootstrap.
- Disk discovery and mounted UUID verification are available through the admin storage-manager API; mount/reconnect automation, SMART health, and formatting UI remain incomplete.
- Full PostgreSQL runtime repository migration, seeds, and automatic database initialization.
- Worker, indexer, media, and scanner service topology.
- Native mobile application, camera backup, sync engine.
- TLS proxy, remote gateway, outbound tunnel binary, remote device discovery.
- Updates, rollback, observability, comprehensive tests.

## Critical Blockers

1. PostgreSQL schema exists, but active repositories are not fully migrated to it at runtime.
2. Disk mounting and UUID-based reconnect depend on manual Linux administration.
3. Full backups require a second mounted destination and are not an off-site backup service.
4. Tailscale remote access requires each user device to join the private tailnet; there is no public MyNAS gateway/account system.
5. No native mobile client, mobile auto-backup, or independent worker/indexer service exists.
6. Required failure/security/performance/Pi test coverage is absent.

## Risks

- ARM64: native `argon2`/`sharp` install can fail without compilers or suitable prebuilt packages.
- Storage: JSON index is not transactional and cannot meet the concurrent/scale requirements. The public health endpoint now reports live process uptime and storage availability, but does not measure Pi temperature.
- Database: deploying PostgreSQL adds an unused service today.
- Network: port 3000 remains plain HTTP on the LAN; Tailscale Serve supplies HTTPS only to tailnet clients. Do not expose port 3000 publicly.
- Performance: image thumbnail work still runs in the API process; there is no resource-controlled media queue or separate worker.

## Final Answer

The answer remains **PARTIAL**. You can manually install the web/API on a Pi, use it on the LAN, and optionally access it remotely over private Tailscale HTTPS. Do not treat this as a production-ready public personal cloud: the PostgreSQL runtime migration, automatic storage lifecycle, independent workers, mobile clients, off-site backups, and full Pi failure/security validation remain incomplete.