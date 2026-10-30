# Missing Features Report

Status is assigned only where no repository evidence proves the required behavior. The implementation plan is tracked in [Suggested_Features/README.md](../../Suggested_Features/README.md).

| Requirement | Document Reference | Status | Missing Work | Recommended Solution | Priority |
|---|---|---|---|---|---|
| Guided first boot and drive registration | 0.6, 0.15 | MISSING | Disk selection, destructive confirmation, admin/device/network configuration, indexing kickoff | `Suggested_Features/RaspberryPi/setup-wizard.md`; storage discovery service and web setup flow | CRITICAL |
| Drive discovery, mount management, UUID validation | 0.10, 0.13-0.15, 6 | MISSING | `lsblk`/udev integration, mount lifecycle, filesystem recognition, reconnect events | `Suggested_Features/Storage/storage-manager.md` | CRITICAL |
| PostgreSQL runtime persistence | 0.2, 24-25, 56 | MISSING | Prisma client setup, migrations, repositories, initialization, seed admin | `Suggested_Features/Database/postgresql-runtime.md` | CRITICAL |
| Worker/indexer/media process model | 0.8, 0.12, 26, 50-51 | MISSING | Durable queue, batched scanner, retry/cancel, CPU/resource limits, FFmpeg worker | `Suggested_Features/Backend/background-workers.md` | CRITICAL |
| Remote gateway and connection | 0.26-0.41, 45 | MISSING | Gateway service, outbound authenticated tunnel client, device registry, state heartbeats, revocation | `Suggested_Features/Infrastructure/remote-access-gateway.md` | CRITICAL |
| Mobile application and automatic backup | 0.30-0.37, 46 | MISSING | Native app, device pairing, background queue, camera backup, retry and network policy | `Suggested_Features/Mobile/mobile-client.md` | CRITICAL |
| Account verification/recovery/OTP | 4.1, 10.5-10.26 | MISSING | Verified email/phone, OTP issuance, reset flow, state machine, credential notification adapter | `Suggested_Features/Security/identity-recovery.md` | HIGH |
| Fine-grained folder permissions and delegated temporary accounts | 5, 10.8-10.35 | MISSING | ACL tables, inherited permission evaluator, delegated creator relationship, quota enforcement | `Suggested_Features/Backend/permissions-and-quotas.md` | CRITICAL |
| Move/copy/hierarchical folders and bulk operations | 7, 16, 22 | MISSING | Folder tree/path model, conflict policy, server-authorized move/copy, bulk jobs, empty trash | `Suggested_Features/Storage/file-explorer-operations.md` | HIGH |
| Duplicate decision and checksums | 18, 23, 25 | MISSING | Hash jobs, collision policy, client choice of replace/keep/cancel | `Suggested_Features/Storage/duplicate-management.md` | HIGH |
| Streaming/media/document experience | 8-15, 33 | MISSING | Range endpoint, media capability probe, video/audio player, image viewer, PDF/text preview, archive metadata | `Suggested_Features/Frontend/preview-experience.md` | HIGH |
| Search scale and advanced filters | 17, 38 | MISSING | Indexed metadata queries, filter API, pagination/cursors, virtualized views | `Suggested_Features/API/search-and-pagination.md` | HIGH |
| Full sharing policy/UI | 20 | MISSING | Password-protected shares, internal/folder shares, expiration/revoke UX, view-only enforcement, event analytics | `Suggested_Features/Backend/share-policy.md` | HIGH |
| Production error/logging/observability | 48, 52-53 | MISSING | Error envelope, request IDs, structured logs, health metrics, resource metrics, alerting | `Suggested_Features/Monitoring/observability.md` | CRITICAL |
| Pi packaging and operational lifecycle | 0.7, 0.20, 55 | MISSING | Signed packages, prerequisite bootstrap, system services, upgrades/rollback/uninstall, recovery runbooks | `Suggested_Features/Deployment/appliance-lifecycle.md` | CRITICAL |
| Full UI state/accessibility/performance requirements | 29-38 | MISSING | Context menus, dialogs, toasts, offline state, ARIA audit, focus states, virtual lists, responsive verification | `Suggested_Features/Frontend/ux-completion.md` | HIGH |
| Required test matrix | 0.22, 0.41, 57-59, 10.36 | MISSING | Unit/API/storage/security/UI/media/performance/failure/Pi/remote tests and CI enforcement | `Suggested_Features/Testing/quality-gates.md` | CRITICAL |