# Password-Protected and Encrypted Drive Audit

## Verdict: MISSING

The source requirements require a storage manager, mount management, filesystem validation, storage states, security, and safe customer-data handling. They do **not** explicitly define support for password-protected USB drives, vendor unlock protocols, LUKS, remembered drive credentials, or drive-password recovery. The current repository contains no implementation of those capabilities.

## Repository Evidence

| Area | Status | Evidence Files | Explanation |
|---|---|---|---|
| Linux disk enumeration (`lsblk`) | MISSING | None | The deployment guide tells a human to run `lsblk -f`; application code never runs it. |
| Hotplug/device monitor (`udev`) | MISSING | None | No udev rules, watcher, or block-device event service exists. |
| Mount management | MISSING | `docs/RASPBERRY_PI_FROM_SCRATCH.md`, `scripts/install-raspberry-pi.sh` | Operator must manually mount the disk and set `MYNAS_DATA_ROOT`. |
| `udisks2` integration | MISSING | None | No dependency, command, DBus client, or service integration exists. |
| `cryptsetup` / LUKS detection | MISSING | None | No invocation, dependency, detection model, or unlock command exists. |
| Vendor password-protected drives | MISSING | None | No Seagate/WD/vendor capability layer exists. Vendor-specific hardware encryption is not universally unlockable on Linux and needs vendor/device validation. |
| Encryption/locked-state detection | MISSING | None | `StorageManifest.filesystem.uuid` is explicitly `null`; only `statfs` on an already accessible configured path is used. |
| Drive metadata discovery | MISSING | `backend/src/nas.service.ts` | It stores a generated storage ID and best-effort mounted filesystem metadata only; it does not obtain model, serial, manufacturer, capacity, encryption status, or lock state. |
| Unlock API/workflow | MISSING | `backend/src/nas.controller.ts` | No storage unlock, mount, credential, or device-management routes exist. |
| Unlock UI | MISSING | `frontend/web/index.html`, `frontend/web/app.js` | No storage-password, unlock, trusted-device, credential update, or credential removal pages exist. |
| Stored drive credential | MISSING | None | No table/file/keyring entry stores drive credentials. |
| Drive credential encryption at rest | MISSING | None | No envelope encryption, TPM/secure-element/keyring integration, or key-encryption key exists. |
| Drive password hashing | MISSING / NOT SUFFICIENT | `backend/src/auth.service.ts` | Argon2 hashes **application user passwords**, which cannot unlock a physical encrypted drive. A non-reversible unlock secret must be protected with encryption, not password hashing. |
| Credential rotation/update/delete | MISSING | None | No credential lifecycle or rotation API exists. |
| Trusted-device automatic re-unlock | MISSING | None | No secret retrieval or boot-time unlock service exists. |
| Drive unlock audit events | MISSING | `backend/src/nas.service.ts` | General storage/file audit entries exist, but no unlock attempt, unlock success/failure, mount, or credential lifecycle events exist. |
| Multiple encrypted drives | MISSING | None | Runtime has a single `MYNAS_DATA_ROOT`; planned Prisma schema has one generic `StorageDevice` model but no credential relation/runtime use. |
| Forgotten drive-password guidance | MISSING | None | No UI, vendor recovery guidance, warnings, or data-loss prevention flow exists. |

## Security Review

| Control | Status | Explanation |
|---|---|---|
| Application user-password hashing | IMPLEMENTED | Argon2id is used in `backend/src/auth.service.ts` for MyNAS account passwords only. |
| Application session validation | IMPLEMENTED | JWT validation, session versioning, and revoked token file are present. |
| Device enrollment private key protection | PARTIALLY_IMPLEMENTED | Remote enrollment private key is written mode `0600`; it is unrelated to drive unlocking. |
| Secret management for drive credentials | MISSING | No key vault, Linux keyring, TPM, secure element, or encrypted credential store exists. |
| Credential retrieval authorization | MISSING | No stored drive credential exists to retrieve. Future retrieval must be service-only, never returned by API. |
| Device ownership validation | PARTIALLY_IMPLEMENTED | Local app roles/device record exist; no physical storage ownership/serial validation exists. |
| Password change/update | MISSING | No drive credential management API or UI exists. |
| Credential leakage protection | MISSING | No drive credential flow is implemented. Future API must redact passwords from logs, audit payloads, errors, backups, manifests, and process arguments. |

## Expected UX Coverage

| Required Screen / Flow | Status | Files / Routes / APIs | Missing Functionality |
|---|---|---|---|
| Password Protected Storage Detected dashboard alert | MISSING | None | No lock detection or dashboard storage alert. |
| Unlock Storage Device screen | MISSING | None | No authenticated password entry or device facts view. |
| Storage Password page | MISSING | None | No credential creation/update/delete policy. |
| Manage Drive Credentials page | MISSING | None | No list of registered devices, secret state, or audit history. |
| Update Password page | MISSING | None | No secure re-encryption/re-wrap workflow. |
| Remove Stored Password page | MISSING | None | No credential deletion/revoke workflow. |
| Reset Device Link / trusted device page | MISSING | None | No automatic re-unlock trust relationship. |
| Locked-drive retry/error state | MISSING | None | No attempt limits, retry policy, or operator-safe messages. |
| Forgot password guidance | MISSING | None | No vendor/device recovery workflow; this must never promise password reset where encryption makes recovery impossible. |

## Database Audit

The Prisma schema is planned only and is not used at runtime. It contains `StorageDevice` with `filesystemUuid`, `name`, `mountPoint`, `filesystemType`, capacity, and state. It has no encrypted-drive credential or unlock audit models.

| Table / Model | Status | Purpose | Missing Fields / Required Changes |
|---|---|---|---|
| `StorageDevice` | PLANNED_ONLY | Basic registered storage identity | Add serial, manufacturer, model, transport, encryption type, lock state, mapper path, capability profile, last mount/unlock/error fields. |
| `StorageCredential` | MISSING | Encrypted per-device unlock secret metadata | Add encrypted secret ciphertext, nonce, key version, credential type, created/rotated/deleted time, service scope; never store plaintext. |
| `StorageUnlockEvent` | MISSING | Audit unlock/mount attempts | Add device ID, actor/service, outcome, safe error code, timestamp, source, IP/session context; no secret values. |
| `TrustedStorageBinding` | MISSING | Authorize automatic re-unlock | Add storage ID, appliance ID, key reference, enabled/revoked times, boot policy. |
| `StorageMountEvent` | MISSING | Track mount/unmount/reconnect | Add filesystem UUID, mapper/mount state, result, timestamp, safe diagnostics. |
| `StorageRecoveryGuide` | MISSING | Store non-secret vendor/recovery guidance selection | Add vendor family, model pattern, user-visible guidance version, acknowledgement timestamp. |

## Multiple Drives

Status: `MISSING`.

Current code accepts one configured root. A correct implementation needs per-device identity, per-device encrypted credential records, unique mount mappings, independent lock/mount/unlock state, capacity, health, audit events, and authorization. Never use only mount path or device name as identity.

## Forgot Password Behavior

Status: `MISSING`.

Correct future behavior must state that MyNAS cannot recover vendor or encryption passwords unless a vendor-approved recovery mechanism exists. The UI must show device-specific recovery guidance, warn that formatting/destructive actions can destroy data, never attempt automatic format, and retain safe audit records without storing the password.

## Conclusion

The platform does not currently support Seagate Secure/Toolkit, WD password-protected disks, LUKS drives, encrypted HDDs/SSDs, password-locked USB media, trusted auto-unlock, or encrypted storage credentials. Manually unlocking and mounting a supported external drive before starting MyNAS is the only possible current operating model.