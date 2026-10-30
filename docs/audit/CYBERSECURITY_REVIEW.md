# Cybersecurity-First NAS Review

## Final Verdict: NOT APPROVED

The repository is not secure enough for production use as a personal-cloud/NAS appliance. It contains a useful prototype baseline, but lacks mandatory production controls for encrypted drives, durable metadata, TLS/remote access, secrets, storage-device trust, mobile security, audit integrity, and the required security test evidence.

## Current Security Evidence

| Control | Status | Evidence | Limitation |
|---|---|---|---|
| Account password hashing | IMPLEMENTED | `backend/src/auth.service.ts` | Argon2id protects MyNAS user passwords only, not drive unlock secrets. |
| JWT bearer authentication | IMPLEMENTED | `backend/src/auth.guard.ts`, `backend/src/app.module.ts` | One-hour fixed expiry; `JWT_ACCESS_TTL` is declared but unused. |
| Logout/session revocation | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts` | Revocations are local JSON files, not transactionally durable/cluster-safe. |
| Coarse role authorization | PARTIALLY_IMPLEMENTED | `backend/src/auth.decorators.ts`, controllers | ADMIN/FAMILY/TEMPORARY roles exist; no granular ACL/permission inheritance. |
| Login brute-force control | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts` | In-memory, process-local limiter resets after restart and has no distributed/IP abuse controls. |
| Input validation / headers | PARTIALLY_IMPLEMENTED | `backend/src/main.ts`, DTOs | Helmet and whitelist validation exist; error envelope/request IDs/CSP policy review are missing. |
| CORS policy | PARTIALLY_IMPLEMENTED | `backend/src/main.ts` | Defaults to `true` when `CORS_ORIGIN` is omitted, permitting all origins. |
| At-rest secret vault | MISSING | None | No key hierarchy, envelope encryption, TPM, Linux keyring, Vault, rotation, or secure deletion. |
| TLS / encrypted network transport | MISSING | None | Current local web/API is plain HTTP; no reverse proxy or remote gateway is deployed. |
| Drive unlock security | MISSING | None | No discovery, lock state, cryptsetup/vendor integration, credentials, UI, API, or audit events. |
| Mobile security | MISSING | `mobile/` empty | No mobile app, OS keychain usage, certificate pinning, device binding, or secure background upload. |
| Structured audit/logging | PARTIALLY_IMPLEMENTED | JSONL audit files | No tamper evidence, retention policy, request ID correlation, secure export, or centralized monitoring. |

## Password-Protected Drive Security Decision

| Option | Result | Reason |
|---|---|---|
| A. Store plaintext password | REJECT | A database, filesystem, backup, log, crash dump, or administrator compromise reveals the drive password immediately. |
| B. Store password hash only | REJECT | A hash cannot be used to unlock LUKS/vendor encryption; drive unlock requires a recoverable secret. Hashing is correct for user login passwords, not a drive unlock key. |
| C. AES-256 encrypted password with a master key | ACCEPT WITH CONDITIONS | AES-256-GCM envelope encryption is viable only when the key-encryption key is outside PostgreSQL, access is service-only, key versions/rotation exist, and plaintext never enters logs/CLI arguments/backups. A filesystem-stored master key alone is insufficient against Pi theft. |
| D. Encrypted vault architecture | ACCEPT - PREFERRED | A credential vault using envelope encryption, TPM-backed or kernel-keyring-protected key-encryption keys, per-device data keys, rotation, revocation, audit, and secure deletion best balances auto-unlock and security. |

## Recommended Enterprise Design

### First Choice: TPM-Backed Envelope Vault

- Hash MyNAS user passwords with Argon2id.
- Encrypt each drive unlock secret with a per-credential data-encryption key using AES-256-GCM.
- Protect/wrap that data key with a key-encryption key sealed to TPM2 platform policy, optionally tied to measured boot or appliance configuration.
- Store only ciphertext, nonce, algorithm, key version, device binding, and lifecycle metadata in PostgreSQL.
- Perform unwrapping only inside a least-privileged local appliance service; do not return a secret through the API.
- Use a dedicated privileged helper to pass the secret over protected stdin/file descriptor to `cryptsetup`; never put it in process arguments, environment, or audit data.
- Require administrator reauthentication before enabling Remember This Drive or changing/deleting a credential.
- On reboot, auto-unlock only a trusted drive whose stable identity and policy match. Log every attempt.

### Second Choice: Linux Kernel Keyring with Envelope Encryption

- Use the same PostgreSQL ciphertext model, but retain the key-encryption key in a root/mynas-restricted kernel keyring or a root-owned local secret file with hardware protections where available.
- Suitable for Pi models without TPM hardware, but weaker against a physically stolen, running appliance.

### Third Choice: External Vault / Control Plane

- Store wrapping keys in a mutually authenticated external Vault/HSM and cache no long-lived key locally.
- Provides strong central controls but creates availability/deployment complexity and is inappropriate as the only key path for offline LAN NAS operation unless an offline recovery policy exists.

## Password and Key Storage Answers

| Question | Recommendation |
|---|---|
| Should drive passwords be stored in PostgreSQL? | Only AES-GCM ciphertext and metadata. Never plaintext or unprotected master keys. |
| Should passwords be stored in Linux keyring? | Use it as a secondary key provider or short-lived runtime cache, not the only database record. |
| Should passwords be stored in TPM? | Store/seal the key-encryption key in TPM when hardware is available; do not use TPM as a general database. |
| Should passwords be stored in Vault? | Optional for managed/remote deployments; it must not make LAN-only recovery impossible. |
| Should auto-unlock be supported? | Yes, only opt-in per trusted drive, with encrypted vault, reauthentication to enable, stable-device binding, boot policy, audit, revoke, and safe fallback. |
| Multiple drives | Use one encrypted credential record and one trusted binding per stable storage device; never reuse secrets implicitly. |

## Key Management Audit

| Requirement | Status | Evidence / Gap |
|---|---|---|
| Master-key management | MISSING | No master key or key provider exists. |
| Key rotation/versioning | MISSING | No encrypted credentials or key versions exist. |
| Secret revocation | MISSING | No drive credential/trusted binding exists. |
| Trusted device mode | MISSING | No automatic re-unlock binding exists. |
| Secure storage/retrieval | MISSING | No vault or service-only decryption boundary exists. |
| Secure recovery / backup | MISSING | Current recovery/backup avoids secrets; no encrypted credential recovery policy exists. |
| PostgreSQL theft resistance | MISSING | PostgreSQL is not runtime yet; future database must contain ciphertext only. |
| Filesystem theft resistance | MISSING | Current `.nas-system` contains JSON metadata and remote enrollment private key; no encrypted storage vault. |
| Application-server compromise resistance | MISSING | A compromised running service could access local files; no hardware key boundary, process isolation, or credential service exists. |

## Database Security Audit

| Expected Table | Status | Security Gaps | Recommended Changes |
|---|---|---|---|
| `storage_devices` | PLANNED_ONLY | Prisma `StorageDevice` lacks model/serial/encryption/lock/capability and is unused. | Add stable identity, transport, encryption type, lock/mount state, safe diagnostics, owner/device relation. |
| `storage_credentials` | MISSING | No stored credentials. | Ciphertext/nonce/key version/algorithm/device binding/rotation/revocation fields; no plaintext column. |
| `storage_events` | MISSING | Generic JSON audit only. | Immutable storage lifecycle event model with actor, result, safe code, request/session ID. |
| `storage_mount_events` | MISSING | No mount lifecycle record. | UUID, mapper, mount result, state transitions, safe error codes. |
| `storage_unlock_audit` | MISSING | No unlock events. | Attempt/success/failure, actor/service, trusted/manual source, timestamp; no secret values. |
| `trusted_devices` | MISSING | No trusted re-unlock policy. | Appliance/device binding, key reference, enabled/revoked time, boot policy, reauth proof. |

## Web Application Security Audit

| Control | Status | Evidence / Gap |
|---|---|---|
| CSRF | NOT APPLICABLE / INCOMPLETE | Current bearer token is in `sessionStorage`, so cookie CSRF is not the current primary risk. If cookies are introduced, CSRF tokens/SameSite policy are required. |
| XSS protection | PARTIALLY_IMPLEMENTED | Helmet is present, but no explicit CSP configuration or browser security tests are present; token in `sessionStorage` is exposed if XSS succeeds. |
| Secure cookies | MISSING | No cookie session strategy. |
| Session security | PARTIALLY_IMPLEMENTED | JWT, expiry, revocation and session version exist; no refresh-token rotation, idle timeout, device session page, or secure storage policy. |
| RBAC | PARTIALLY_IMPLEMENTED | Coarse roles/server guard exist; per-folder/action ACLs absent. |
| MFA | MISSING | Requirements list optional future MFA; no implementation exists. |
| Secret handling | MISSING | No drive-secret flow; the UI must never hold remembered drive passwords after unlock submission. |
| Audit logging | PARTIALLY_IMPLEMENTED | JSONL events exist but are not tamper-evident or complete. |

## Mobile Application Security Audit

Status: `MISSING`. No mobile source, transport policy, certificate pinning, device binding, token storage, secure logout, replay protection, or background drive-unlock design exists. A mobile application must never persist a drive password outside an OS secure enclave/keychain and should normally send it only over TLS to a local trusted appliance unlock endpoint after fresh user authentication. Prefer initiating unlock on the appliance with a stored trusted credential over transmitting a password from mobile.

## Threat Model

| Threat | Risk | Current Protection | Missing Protection | Recommended Controls |
|---|---|---|---|---|
| Stolen Raspberry Pi | CRITICAL | Service account/filesystem permissions; enrollment key mode `0600` | No full-disk encryption, TPM/vault, tamper response | Encrypt system state, TPM-sealed keys, disk credential vault, secure boot where feasible, revoke device. |
| Stolen HDD/SSD | HIGH | Customer data may be external | No required drive encryption/onboarding | Offer LUKS-compatible encrypted storage and vendor support matrix; do not assume proprietary drive security. |
| Database theft | HIGH | Runtime database not used | Future schema has no credential model/key architecture | Ciphertext-only secrets, least-privilege DB user, encrypted backups, key outside DB. |
| Backup theft | HIGH | Metadata-only backup excludes content | Backups are not encrypted/verified | Encrypt, sign, retain, verify, and access-control backups. |
| Rogue administrator | HIGH | Admin role checks | No reauth, MFA, separate audit protection, approval policy | Step-up auth, immutable audit export, least privilege, admin action alerts. |
| Session hijacking | HIGH | JWT expiry/revocation | Token in sessionStorage, no TLS, no refresh rotation/device binding | TLS, CSP, XSS tests, refresh rotation, device/session management. |
| Network sniffing | CRITICAL | None for local HTTP | API/UI serve plain HTTP | TLS reverse proxy, HSTS for remote, secure LAN certificate plan. |
| API abuse | HIGH | Login in-memory rate limit, validation | No global rate limiting/WAF/request quotas | Per-IP/account/device rate limits, body limits, abuse events, gateway controls. |
| Credential theft | CRITICAL | Argon2id for user passwords | No drive credential vault | Envelope encryption, TPM/keyring, no CLI/env/log secret exposure. |
| Malware infection | HIGH | Optional scanner hook/quarantine path | No scanner provisioning, policy, anti-ransomware behavior | Scanner daemon, signatures, quarantine workflow, anomaly detection, immutable recovery. |
| Physical device access | CRITICAL | Unix permissions | No secure boot, disk encryption, locked console policy | Full-disk encryption where supported, TPM, BIOS/boot protections, console hardening. |
| Unauthorized mobile client | HIGH | No mobile app | No device binding/pinning/replay controls | OAuth/device binding, keychain tokens, TLS pinning, nonce/replay controls, remote gateway auth. |

## Production Approval Conditions

Approval requires all of the following: production TLS, runtime PostgreSQL/migrations, storage device manager, encrypted drive vault and LUKS/provider design, secure trusted re-unlock, remote gateway security, mobile secure-client implementation, structured/tamper-evident audit and monitoring, hardened secrets, security testing, storage failure testing, and third-party penetration testing.