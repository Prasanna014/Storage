# Device Discovery and Lock State

Feature Name: Linux Block Device Discovery, Hotplug Monitoring, and Encryption State Detection.

Priority: CRITICAL.

Reason: The application currently sees only an already mounted `MYNAS_DATA_ROOT`; it cannot detect a newly connected, locked, encrypted, or unsupported drive.

Suggested Folder: `backend/src/storage/`.

Suggested Backend Files:

- `device-discovery.service.ts`
- `udev-monitor.service.ts`
- `storage-capability.service.ts`
- `providers/lsblk.provider.ts`
- `providers/cryptsetup.provider.ts`

Suggested Frontend Files:

- `frontend/web/storage/detected-devices-view.ts`
- `frontend/web/storage/locked-device-card.ts`

Suggested APIs:

- `GET /api/storage/devices`
- `GET /api/storage/devices/:id`
- `GET /api/storage/devices/:id/capabilities`

Suggested Database Tables: `StorageDevice`, `StorageMountEvent`.

Suggested Security Controls:

- Execute fixed command arguments only; never pass user-controlled shell strings.
- Resolve stable device identity using UUID, serial, and transport metadata; do not trust `/dev/sdX` alone.
- Restrict low-level probing to a dedicated privileged helper with a narrow allowlist.
- Do not expose raw paths, serials, or low-level errors to non-admin users.

Suggested Tests:

- USB HDD/SSD hotplug and removal.
- Locked LUKS, unlocked LUKS, unencrypted ext4, unsupported filesystem, and malformed metadata fixtures.
- Device-name changes across reboot and wrong-device rejection.

Estimated Effort: 3-5 engineer weeks plus Raspberry Pi hardware compatibility testing.