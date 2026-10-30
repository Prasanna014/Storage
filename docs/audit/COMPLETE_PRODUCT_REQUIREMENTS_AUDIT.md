# MyNAS Complete Product Requirements Audit

**Audit date:** 2026-10-30  
**Scope:** Repository evidence only; no Raspberry Pi, USB drive, locked-drive, mobile OS, or remote gateway hardware/service was available.  
**Source requirements:** `NAS_Project_Requirements_and_Test_Checklist.md` and the attached customer-product requirements.

## Executive Findings

The repository is a NestJS/TypeScript web/API prototype with a static browser client, local JSON metadata and authentication stores, mounted-data-root checks, a single-root file store, and Raspberry Pi install/systemd artifacts. There is a PostgreSQL Prisma schema, but current runtime reads and writes JSON files; having schema entities is not an active PostgreSQL implementation.

Do not treat this repository as ready for commercial customer data. Highest-priority confirmed gaps:

1. **Private-file administrator access:** `NasService.canAccess()` treats every `ADMIN` as able to read family files; the integration test explicitly confirms an admin can download a member's file. There is no client-side encryption/key separation, so neither the API nor Linux root is prevented from accessing plaintext.
2. **No production onboarding/ownership claim:** the first admin is seeded from installer-supplied environment credentials. There is no discovery/claim flow, one-time setup credential, ownership transfer/recovery protocol, or temporary credential invalidation workflow for claiming the appliance.
3. **Storage is not a multi-drive manager:** Linux block-device discovery and UUID registration exist, and a gated LUKS helper exists, but registration is not a full mount/hotplug/allocation manager. There are no dedicated/shared/hybrid allocation modes or actual Seagate Secure integration. No drive operation was executed during this audit.
4. **No mobile application:** `mobile/` is empty; there is no mobile camera backup, OS background transfer, Wi-Fi-only setting, or mobile upload queue.
5. **Recovery is incomplete:** a local manifest and JSON index exist, but no demonstrated reconstruction from an HDD on a replacement Pi or Windows/Linux recovery client. The current manifest is not a complete versioned catalogue/key recovery format. Same-disk metadata does not protect against disk failure.
6. **Remote service is not delivered:** private Tailscale Serve instructions are present, but no managed outbound client/control plane/gateway exists. An endpoint setting is not a remote tunnel. LAN HTTP is documented; no app-terminated HTTPS deployment is established.
7. **Production persistence and concurrency are incomplete:** file/user/auth/storage state is JSON-backed with synchronous whole-file writes, not transactional PostgreSQL. Cross-process races and crash-safe state transactions are not established.
8. **Verification gaps:** this environment reports existing TypeScript diagnostics in `backend/tsconfig.json` (rootDir/baseUrl configuration) and `backend/src/nas.controller.ts` (Express.Multer typing). Hardware, vendor-specific drive support, network security, and mobile lifecycle behavior require external testing.

## Status Summary

Statuses follow the request: `IMPLEMENTED` means complete and verified from code/tests; `PARTIALLY IMPLEMENTED` means a working subset exists; `NOT IMPLEMENTED` means absent; `NEEDS VERIFICATION` means hardware/vendor/deployment evidence is required. A code surface or schema alone is not proof of a complete workflow.

| Requirement | Initial Status | Evidence and audit note |
|---|---|---|
| Existing architecture and stack | PARTIALLY IMPLEMENTED | NestJS 10/TypeScript API, static HTML/CSS/JS browser client, JSON runtime stores, Prisma/PostgreSQL schema, Linux installer and systemd service. PostgreSQL is not the active data store. |
| Plug-and-play boot, discovery, ownership claim, permanent owner and recovery | PARTIALLY IMPLEMENTED | Installer/systemd boot and environment-seeded admin exist. No mobile discovery, first-owner claim, one-time setup credential, ownership recovery or end-to-end onboarding wizard. |
| Family users, temporary password setup/reset, roles and sessions | PARTIALLY IMPLEMENTED | Argon2id hashes, JWT, logout/revocation, first-login password setup flag, temporary account expiry, user administration and password reset issuance exist. No verified temporary credential delivery/recovery workflow, MFA, durable rate limiting, or full permission matrix. |
| Separate private user content and explicit sharing | PARTIALLY IMPLEMENTED | Per-user roots, owner checks for family users, file/folder shares and expiry/revocation exist. Admin role bypasses ownership in file access; no user-controlled/client-side encryption; thumbnails and metadata are plaintext. |
| Drive discovery and stable identity | PARTIALLY IMPLEMENTED | `lsblk` discovery includes serial/WWN/UUID and identifies Linux LUKS. No verified four-port capacity workflow, USB power handling, persistent hotplug monitoring, comprehensive duplicate identity policy, or physical validation. |
| Safe mount/unmount, disconnect/reconnect, health and no auto-format | PARTIALLY IMPLEMENTED | Mount inspection/registration and mounted-data-root guard exist. No full mount/unmount/hotplug lifecycle or recovery orchestration. No automatic formatting found in inspected storage paths. Hardware behavior untested. |
| Dedicated, shared-pool and hybrid allocation | NOT IMPLEMENTED | No allocation-mode model or working allocation UI/operations. Current quotas are logical per user on one filesystem root. |
| Quotas and reservation checks | PARTIALLY IMPLEMENTED | JSON-backed per-user quota/reservation checks exist. They are not per-drive/pool and not transactionally safe across concurrent processes. |
| Automatic mobile photo/video backup | NOT IMPLEMENTED | `mobile/` has no application source. Resumable backend upload endpoints exist, but no mobile client, OS background queue, camera selection, Wi-Fi policy or history UI. |
| Resumable uploads and web upload flow | PARTIALLY IMPLEMENTED | Chunk upload, status/finalize/cancel and quota reservation are present. No demonstrated mobile retry manager; process restart and concurrent multi-process correctness need tests. |
| Media metadata, thumbnails, gallery, albums and deduplication | PARTIALLY IMPLEMENTED | Type classification and image thumbnail generation/media status exist. No complete metadata extraction, albums, duplicate detection, scalable indexed gallery or protected metadata design. |
| HDD-resident recovery manifest and rebuild | PARTIALLY IMPLEMENTED | A local storage manifest and reconcile endpoint exist. Reconcile checks missing indexed files but does not reconstruct the catalogue; manifest does not supply a tested recovery process or full metadata catalog. |
| Raspberry Pi failure recovery and authentication | NOT IMPLEMENTED | No replacement-Pi recovery onboarding/rebuild acceptance test or user-key recovery flow. |
| Direct Windows/Linux recovery client | NOT IMPLEMENTED | No recovery desktop client or documented interoperable encrypted storage format. |
| Locked drive / Seagate Secure | PARTIALLY IMPLEMENTED | Opt-in LUKS helper and encrypted credential vault exist. They do not establish Seagate compatibility; helper does not demonstrate partition verification/mount success before reporting unlock. Vendor/model compatibility needs official documentation and hardware tests. |
| Remote access, TLS, identity, revocation and abuse defense | PARTIALLY IMPLEMENTED | JWT/session invalidation, login throttling in memory, device metadata and Tailscale Serve setup documentation exist. No deployed managed tunnel/control plane; CORS is only restricted when configured; API LAN TLS is not established. |
| Owner dashboard and storage manager UI | PARTIALLY IMPLEMENTED | Browser UI and admin APIs exist. No complete live four-drive/pool/allocation/health dashboard; normal-user hiding is not equivalent to backend authorization. |
| Backup, shutdown and integrity | PARTIALLY IMPLEMENTED | Full-data snapshots to an external configured root, checksums and verify API exist. No off-site backup, restore workflow, safe shutdown/unmount workflow, or physical failure evidence. |
| Security audit (auth, authorization, paths, upload, secrets, operations) | PARTIALLY IMPLEMENTED | Auth hashing/validation, file name handling, share token hashing, basic audit, mounted-root checks and optional scanner hook exist. Admin file access, lack of encryption, non-durable throttling, JSON concurrency, and unverified symlink/mount races remain. |
| Raspberry Pi 5 / Debian 12 compatibility | NEEDS VERIFICATION | Installer and deployment documentation target ARM64 Linux. No Pi 5/Debian 12 hardware run was available. |
| Existing tests and end-to-end verification | PARTIALLY IMPLEMENTED | Backend auth/service/API tests exist, including admin access to family files and resumable uploads. No mobile, four-drive, disconnect/reconnect, allocation modes, replacement recovery, Seagate, remote gateway or physical Pi evidence. Current workspace diagnostics also report TypeScript configuration and Multer typing issues. |

## Architecture and Evidence Anchors

- API composition and global auth guard: `backend/src/app.module.ts`, `backend/src/auth.guard.ts`.
- Auth state and password handling: `backend/src/auth.service.ts` (`.mynas-users.json`, JWT, in-memory login limit).
- File storage, JSON index, manifest, resumable uploads, backups and authorization: `backend/src/nas.service.ts`.
- Quotas/reservations: `backend/src/family-storage.service.ts`.
- Linux discovery/registration: `backend/src/storage-manager.service.ts`.
- Optional LUKS credential helper: `backend/src/storage-security.service.ts`.
- Declared, but not active, relational model: `backend/prisma/schema.prisma`.
- Browser client: `frontend/web/`.
- Raspberry Pi install/service: `scripts/install-raspberry-pi.sh`, `infrastructure/systemd/mynas.service`, `deployment/INSTALLATION_GUIDE.md`.
- Existing product-status evidence: `docs/IMPLEMENTATION_STATUS.md`, `docs/audit/REQUIREMENTS_COVERAGE_MATRIX.md`, `docs/audit/SECURITY_GAP_REPORT.md`.

## Architecture Choices and Boundaries

- A pooled filesystem is not currently implemented. A future choice needs to account for four heterogeneous USB drives, Pi USB bandwidth/power, and failure semantics. `mergerfs` may present independent filesystems as one namespace without striping, but does not add redundancy and needs explicit handling when a member disappears. LVM/RAID-like layouts can complicate portability/recovery and must not be introduced to existing customer data without a migration plan. No storage-mode change or formatting is performed by this audit.
- Linux filesystem permissions are useful defense in depth, not protection from Linux root. Real admin-resistant privacy needs client-side encryption with user-controlled keys and careful treatment of filenames, previews, thumbnails, search metadata, and sharing. No such end-to-end design is implemented today.
- LUKS support is not evidence for Seagate Secure support. Compatibility must be established for exact drive model/firmware and official supported unlock path before shipping.
- Filesystem-resident recovery metadata can aid Raspberry Pi replacement, but cannot protect against loss of the same disk. A separate/off-device backup is still required.

## Initial Implementation Order

1. Enforce private-file isolation at backend authorization boundaries and add regression tests, while retaining explicit family shares. This reduces accidental API access but does not provide encryption against Linux root.
2. Establish client-side encrypted-vault architecture before claiming private storage; assess key lifecycle, recovery, sharing, and encrypted metadata implications before changing stored content.
3. Make runtime persistence/concurrency and crash-safe upload/metadata operations production-grade; resolve current type/build diagnostics.
4. Design and test recovery manifests/rebuild and direct recovery requirements before changing customer storage layout.
5. Implement device onboarding and safe drive lifecycle/allocation only after explicit no-format, identity, disconnect, and migration behavior is testable.
6. Build mobile backup and remote access only with the required clients/services and security test environments; do not describe prototypes as shipped functionality.

No destructive operation, formatting, repartitioning, data migration, encryption conversion, or drive unlock was performed in this audit.
