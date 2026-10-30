# MyNAS Implementation Status

This document maps the product specification in [NAS_Project_Requirements_and_Test_Checklist.md](../NAS_Project_Requirements_and_Test_Checklist.md) to the code currently in this repository. It prevents a development starter from being mistaken for a production appliance.

See the [complete product requirements audit](audit/COMPLETE_PRODUCT_REQUIREMENTS_AUDIT.md) for the requirement-by-requirement assessment, verification limits, architecture boundaries, and staged priorities.

## Implemented Foundation

- NestJS API starts, serves the responsive web UI, and has security headers enabled.
- Disk-backed file upload, file listing, query search, download, and share-link creation.
- File metadata persists in the NAS data root in `.mynas-index.json`; binary contents persist under `files/`.
- File names are sanitized before they are stored, and uploaded contents use unique IDs rather than user-controlled paths.
- Audit events persist to `.mynas-audit.jsonl` for upload, download, and sharing.
- Admins can create retention-managed snapshots of the complete NAS data root, including customer files, with streaming SHA-256 checksums and verification. Raspberry Pi mode requires the backup destination to be a separate mounted filesystem; this is not an off-site backup service.
- Optional `MYNAS_SCAN_COMMAND` scanning keeps rejected uploads in `.nas-system/quarantine`; unavailable or failed scanners leave staged upload data intact and auditable.
- Storage endpoints report filesystem capacity and tracked MyNAS usage. Pi install/startup enforces a mounted customer data filesystem, and file/upload paths recheck that mount.
- Raspberry Pi `systemd` unit and installer are included; the installer generates Prisma client artifacts and validates the mounted data disk.
- Browser uploads use resumable 8 MiB chunks. Public health reports process uptime and storage availability rather than demo constants; temperature is explicitly unavailable.
- Private remote browser access can be configured through Tailscale Serve HTTPS for tailnet-approved devices without router port forwarding.
- Safe local device registration persists non-secret identity and enrollment metadata in `.nas-system/device.json`; the paired private enrollment key is mode `0600`, never returned by APIs, and remote-access configuration is admin-only.

## Not Implemented Yet

- Authentication and basic RBAC are partially implemented: Argon2id password hashing, login/logout, expiring JWTs, token revocation, session-version invalidation, admin user management, temporary-user expiry, first-login password setup, self-service password change, and in-memory login throttling exist. Private file APIs deny implicit administrator access; owner-granted family shares remain explicit access paths. This does not protect plaintext from Linux root or provide client-side encryption. Automated password recovery, MFA, durable/rate-limited authentication controls, and a full permission matrix remain incomplete.
- PostgreSQL is not the active metadata store; production repository migration, data migration, and transactional operations remain incomplete. Several file features (trash, favorites, folders, rename/copy, quotas, and recovery metadata) do exist in the JSON-backed prototype and are not yet database-backed.
- Encrypted/off-device backups, at-rest encryption strategy, rate-limited authentication, content security policy, production secrets management, and automated malware-signature updates.
- Image thumbnails, video streaming/transcoding, document previews, archive browsing, duplicate detection, indexing, and media libraries.
- Public MyNAS remote-access gateway, managed outbound tunnel client/control plane, MyNAS DNS/TLS gateway, notifications, multi-device sync, mobile apps, and automatic mobile backup. Tailscale Serve is private tailnet access only. The checked-in `mynas-outbound-tunnel@.service` remains a future-client template.
- Customer onboarding wizard, safe disk registration/format UI, monitoring/alerting, update service, and full failure/recovery test suite.

## Delivery Gate

The current implementation is suitable for LAN prototyping and private Tailscale web access after Pi-specific validation. Do not port-forward it, publish it as a public MyNAS service, or rely on it as the only copy of important customer data. PostgreSQL persistence, off-device backups, operational monitoring, remote-gateway security, and independent failure/security testing remain required.

Public MyNAS remote access still needs an external control plane to validate enrollment and issue short-lived credentials, public DNS, and a TLS gateway that authenticates the outbound tunnel. No API configuration alone creates that Internet path; configured endpoints remain `disconnected` until a future client reports a live connection. Tailscale is a separate private-network option and requires each client to join the tailnet.