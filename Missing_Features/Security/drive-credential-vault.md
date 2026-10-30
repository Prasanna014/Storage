# Drive Credential Vault

Feature Name: TPM/keyring-backed envelope encryption for drive unlock credentials.

Risk: Plaintext or filesystem/database-exposed encrypted-drive passwords enable permanent storage compromise.

Severity: CRITICAL.

Suggested Files: `backend/src/security/storage-credentials/credential-vault.service.ts`, `envelope-encryption.service.ts`, `key-provider.interface.ts`, `tpm2.provider.ts`, `linux-keyring.provider.ts`, least-privileged unlock helper.

Suggested Database Changes: Add `StorageCredential`, `TrustedStorageBinding`, `StorageUnlockEvent`; ciphertext, nonce, algorithm, key version, device binding, lifecycle timestamps only.

Suggested APIs: credential create/update/delete, trust/revoke, unlock status; never return credential plaintext.

Suggested Tests: encryption isolation, key rotation, database/backup theft, log scan, deletion/revocation, auto-unlock policy.

Implementation Notes: Use AES-256-GCM envelope encryption. Keep key-encryption keys outside PostgreSQL. Prefer TPM2 sealing; use kernel keyring as a constrained fallback. Feed unlock secret over stdin/file descriptor, never command line/environment.