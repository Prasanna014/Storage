# Unlock, Mount, and Automatic Re-Unlock

Feature Name: Admin Unlock Workflow and Trusted Boot-Time Re-Unlock.

Priority: CRITICAL.

Reason: A locked drive must transition through detect, authenticate, unlock, validate, mount, index, and ready states without silently failing.

Suggested Folder: `backend/src/storage/` and `frontend/web/storage/`.

Suggested Backend Files:

- `storage-unlock.service.ts`
- `mount-manager.service.ts`
- `storage-state-machine.ts`
- `storage-unlock.controller.ts`
- privileged helper for `cryptsetup open`, mount, and close operations

Suggested Frontend Files:

- `unlock-storage-device-view.ts`
- `storage-password-page.ts`
- `unlock-attempt-status.ts`
- `storage-recovery-guidance.ts`

Suggested APIs:

- `POST /api/storage/devices/:id/unlock`
- `POST /api/storage/devices/:id/mount`
- `POST /api/storage/devices/:id/lock`
- `GET /api/storage/devices/:id/unlock-status`
- `POST /api/storage/devices/:id/retry-unlock`

Suggested Database Tables: `StorageDevice`, `StorageCredential`, `StorageUnlockEvent`, `StorageMountEvent`.

Suggested Security Controls:

- Require ADMIN authorization and recent reauthentication for manual unlock.
- Pass secret via protected stdin/file descriptor, never CLI arguments or environment variables.
- Rate-limit failed unlock attempts per device and session.
- Validate mapper path and mount target against an allowlist.
- Ensure mounted content stays under configured customer data root.
- Clear in-memory secret buffers where runtime allows and never return password in API responses.

Suggested Tests:

- Successful unlock/mount/index flow.
- Invalid password retries and rate limit.
- Reboot trusted re-unlock.
- Untrusted/revoked device does not auto-unlock.
- Mount failure, disconnected drive, wrong UUID, read-only drive, and concurrent unlock attempts.

Estimated Effort: 4-8 engineer weeks, including privileged-helper threat model and Pi hardware tests.