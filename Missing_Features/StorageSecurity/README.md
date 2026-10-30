# Storage Security Missing Features

This roadmap covers password-protected and encrypted external storage only. It is based on the storage/security requirements and current implementation evidence in [PASSWORD_PROTECTED_DRIVE_AUDIT.md](../../docs/audit/PASSWORD_PROTECTED_DRIVE_AUDIT.md).

| Feature | Priority | Reason | Suggested Folder |
|---|---|---|---|
| Block-device discovery and encryption detection | CRITICAL | NAS cannot recognize locked devices or expose safe states. | `backend/src/storage/` |
| LUKS/cryptsetup unlock provider | CRITICAL | Required for supported Linux-native encrypted storage. | `backend/src/storage/providers/` |
| Encrypted drive credential vault | CRITICAL | Required for remembered-device automatic unlock without plaintext storage. | `backend/src/security/storage-credentials/` |
| Storage unlock API and UI | CRITICAL | Required to let authenticated admins unlock detected storage. | `backend/src/storage/`, `frontend/web/storage/` |
| Trusted device automatic re-unlock | HIGH | Enables safe reboot recovery for approved drives. | `backend/src/storage/` |
| Drive audit, retry, recovery guidance | HIGH | Required for operations, troubleshooting, and user-safe failure handling. | `backend/src/storage/`, `frontend/web/storage/` |
| Multiple-drive controller | HIGH | Required for independent encrypted SSD/HDD state and credentials. | `backend/src/storage/` |
| Vendor drive capability adapters | MEDIUM | Vendor hardware encryption differs and cannot be assumed compatible. | `backend/src/storage/providers/` |

Do not implement vendor-specific drive unlock by passing passwords to undocumented tools. Each provider needs explicit supported-device testing and a secure command/DBus boundary.