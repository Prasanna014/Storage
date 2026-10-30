# Multiple Drives, Auditing, and Recovery Guidance

Feature Name: Per-Device Credential Mapping, Multi-Drive State, and Forgotten-Password Guidance.

Priority: HIGH.

Reason: A consumer NAS may attach more than one encrypted SSD/HDD. Each needs isolated identity, credentials, lock state, and recovery advice.

Suggested Folder: `backend/src/storage/`, `frontend/web/storage/`, `docs/storage/`.

Suggested Backend Files:

- `multi-storage.service.ts`
- `storage-audit.service.ts`
- `vendor-recovery-guidance.service.ts`

Suggested Frontend Files:

- `storage-devices-page.ts`
- `manage-drive-credentials-page.ts`
- `forgot-drive-password-view.ts`
- `trusted-device-management-page.ts`

Suggested APIs:

- `GET /api/storage/devices`
- `GET /api/storage/devices/:id/audit`
- `GET /api/storage/devices/:id/recovery-guidance`
- `DELETE /api/storage/devices/:id/credentials`

Suggested Database Tables: `StorageDevice`, `StorageCredential`, `TrustedStorageBinding`, `StorageUnlockEvent`, `StorageMountEvent`, `StorageRecoveryGuide`.

Suggested Security Controls:

- Unique device mapping based on stable identifiers, never only model/mount path.
- Audit unlock, failure, mount, unmount, credential update/delete, trust/revoke actions.
- Provide vendor guidance only; do not claim password reset or automatically format locked storage.
- Mask serial numbers in non-admin views and redact diagnostic errors.

Suggested Tests:

- Two encrypted drives with independent credentials.
- Same model with different serials.
- Credential update/delete and audit history.
- Forgotten password UI warning and no destructive action.
- Drive swap, wrong secret, and owner authorization scenarios.

Estimated Effort: 3-5 engineer weeks after core unlock and vault features.