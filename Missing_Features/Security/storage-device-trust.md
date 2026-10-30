# Storage Device Trust Boundary

Feature Name: Device identity, mount validation, LUKS/provider unlock, and privileged-helper isolation.

Risk: A malicious or incorrect storage device can trigger mount escape, data loss, or credential misuse.

Severity: CRITICAL.

Suggested Files: `backend/src/storage/device-discovery.service.ts`, `mount-manager.service.ts`, `cryptsetup.provider.ts`, `privileged-helper/` with narrow command allowlist.

Suggested Database Changes: stable serial/UUID/model/transport identity, encryption/lock/mount state, mount/unlock events.

Suggested APIs: discover, inspect, unlock, mount, lock, trusted state, safe diagnostics.

Suggested Tests: symlink/mount escape, wrong UUID, device swap, hotplug, concurrent unlock, read-only/full disk, locked LUKS fixture.

Implementation Notes: Do not rely on `/dev/sdX`, names, or a claimed mount path. Validate stable identifiers and constrain all mounts below an allowed customer-data root.