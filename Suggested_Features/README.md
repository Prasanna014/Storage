# Suggested Features

This tracker is generated from requirements that are `MISSING`, `PLANNED_ONLY`, or materially `PARTIALLY_IMPLEMENTED` in the repository audit. It does not alter the source requirements document.

| Feature Name | Reason It Is Needed / Business Value | Suggested Folder | Suggested Files | Database Changes | Suggested APIs | Suggested Tests | Dependencies | Priority |
|---|---|---|---|---|---|---|---|---|
| Appliance setup and storage registration | Makes a fresh Pi usable without manual Linux storage setup; prevents data loss. | `RaspberryPi/` | `setup-wizard.md`, `backend/src/storage/discovery.service.ts`, `frontend/web/setup/` | `storage_devices`, setup state | `GET /setup/disks`, `POST /setup/register-storage` | Pi install, disk safety, reconnect tests | `lsblk`, udev, mount policy | CRITICAL |
| PostgreSQL runtime migration | Provides durable metadata, transactions, queries, concurrent access, and upgrade path. | `Database/` | `backend/src/database/`, `backend/prisma/migrations/`, `database/seed.ts` | Apply schema; add ACL, device, media, download, quota tables | Internal repository services | Empty DB, migration, rollback tests | PostgreSQL 16, Prisma migrations | CRITICAL |
| Storage manager | Enforces UUID identity, mount state, free-space policy, and safe operations. | `Storage/` | `storage-manager.service.ts`, `mount-validator.ts` | storage device state/history | `GET /storage/devices`, `POST /storage/refresh` | disconnect, wrong disk, read-only, full tests | OS probing layer | CRITICAL |
| Background workers | Keeps API responsive while indexing and media processing execute safely. | `Backend/` | `worker.ts`, `jobs/`, `queue.service.ts` | job, job_attempt, media metadata | `GET /jobs`, retry/cancel endpoints | restart/retry/resource-limit tests | durable queue, FFmpeg | CRITICAL |
| File explorer completion | Delivers move/copy/folder tree, bulk actions, conflict resolution, and safe navigation. | `Frontend/` and `Storage/` | `file-explorer.ts`, move/copy services | folder hierarchy, file versions, conflict records | move, copy, children, bulk endpoints | permissions, duplicates, traversal, bulk tests | DB repositories | HIGH |
| Media preview and streaming | Required commercial photo/video/audio/document experience without modifying originals. | `Media/` | `media-capabilities.service.ts`, range stream, preview components | media metadata, derivatives | media stream, preview endpoints | range, codec, corrupt media tests | FFmpeg, image decoder | HIGH |
| Sharing policy completion | Adds protected collaboration links, ACLs, expiration, and audit. | `Security/` | `share-policy.service.ts`, share dialog | share passwords, access events, folder shares | create/list/revoke/access endpoints | password/expiry/revoke/ACL tests | DB repositories | HIGH |
| Identity recovery and verification | Makes family account lifecycle secure and usable. | `Security/` | `otp.service.ts`, `password-reset.service.ts`, mail/SMS adapters | verification tokens, account status, contact methods | OTP/reset endpoints | replay, expiry, rate-limit, masking tests | mail/SMS provider | HIGH |
| Remote access gateway | Enables secure remote use without router configuration. | `Infrastructure/` | gateway service, tunnel client, enrollment protocol | devices, tunnel sessions, revocations | device/session APIs | NAT, revocation, outage tests | hosted gateway, TLS/DNS | CRITICAL |
| Mobile client and backup queue | Enables photo/video backup and travel access. | `Mobile/` | native app, upload queue, network policy | mobile devices, backup history | mobile upload/device APIs | interruption/background/Wi-Fi tests | iOS/Android toolchains | CRITICAL |
| Observability and lifecycle operations | Supports reliable support, upgrades, and recovery. | `Monitoring/` and `Deployment/` | structured logger, metrics, updater, recovery runbooks | event/health history | metrics, update status APIs | outage/upgrade/rollback tests | systemd, package signing | CRITICAL |
| Quality gates | Enforces the definition of done rather than relying on manual inspection. | `Testing/` | unit, integration, e2e, security, performance suites | test fixtures only | API contract tests | full section 58 matrix | CI runner, Pi hardware lab | CRITICAL |

## Suggested Folder Ownership

- `Backend/`: job queue, API versioning, application services.
- `Frontend/`: desktop/mobile-responsive workflow components, accessibility, upload UX.
- `Database/`: migrations, seeds, constraints, indexes, backup/restore.
- `API/`: contract/versioning/search/pagination specifications.
- `Storage/`: discovery, mount validation, file transaction model, duplicate handling.
- `RaspberryPi/`: provisioning, hardware/mDNS, setup wizard, system services.
- `Deployment/`: packages, upgrades, rollback, reverse proxy and TLS.
- `Monitoring/`: structured logs, metrics, health, alerting.
- `Security/`: ACLs, OTP/reset, share policy, scanner integration.
- `Testing/`: required automated test matrix and acceptance fixtures.
- `Infrastructure/`: remote gateway, compose topology, CI/CD.
- `Mobile/`: native app and background backup.
- `Performance/`: pagination, virtual lists, load tests and resource limits.
- `FutureEnhancements/`: RAID, SMART, snapshots, version history, S3, dedupe, compression, OCR, AI search, face recognition, push notifications, multi-disk management, audit analytics.