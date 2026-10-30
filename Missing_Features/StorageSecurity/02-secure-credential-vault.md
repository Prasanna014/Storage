# Secure Drive Credential Vault

Feature Name: Encrypted Per-Device Drive Credential Storage.

Priority: CRITICAL.

Reason: Remembered drive credentials require reversible secret retrieval for unlock. Password hashing alone cannot unlock an encrypted drive and plaintext storage is unacceptable.

Suggested Folder: `backend/src/security/storage-credentials/`.

Suggested Backend Files:

- `credential-vault.service.ts`
- `envelope-encryption.service.ts`
- `key-provider.interface.ts`
- `linux-keyring.provider.ts`
- `tpm2.provider.ts` (optional hardware-backed provider)

Suggested Frontend Files:

- `frontend/web/storage/credential-management-view.ts`
- `frontend/web/storage/trusted-device-dialog.ts`

Suggested APIs:

- `POST /api/storage/devices/:id/credentials`
- `PATCH /api/storage/devices/:id/credentials`
- `DELETE /api/storage/devices/:id/credentials`
- `POST /api/storage/devices/:id/trust`
- `DELETE /api/storage/devices/:id/trust`

Suggested Database Tables: `StorageCredential`, `TrustedStorageBinding`, `StorageUnlockEvent`.

Suggested Security Controls:

- Envelope encrypt drive secret using AES-256-GCM or equivalent authenticated encryption.
- Store ciphertext, nonce, algorithm, and key version only; never log or return plaintext.
- Keep the key-encryption key outside PostgreSQL, preferably TPM2 or Linux kernel keyring with restricted service access.
- Support key versioning, credential rotation, revocation, deletion, and service-only decryption.
- Require admin reauthentication/step-up for create, update, delete, and trust actions.
- Exclude credentials from recovery manifests, backups, JSON exports, error reports, and process arguments.

Suggested Tests:

- Ciphertext cannot be decrypted with a different appliance key.
- Rotation re-wraps credentials safely.
- Deleted/revoked binding cannot auto-unlock.
- Audit/error/log scans prove secret absence.
- Database backup contains no recoverable plaintext secret.

Estimated Effort: 4-6 engineer weeks; TPM/keyring integration and security review required.