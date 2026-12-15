# FINAL NAS SECURITY READINESS REPORT (`FINAL_NAS_SECURITY_READINESS_REPORT.md`)

**Report Date:** 2026-12-15  
**Target Appliance:** MyNAS Commercial Raspberry Pi 5 Personal Cloud NAS (`C:\private-nas`)  
**Assessment Standard:** Honest, layered cybersecurity readiness evaluation. **This report explicitly does NOT declare the NAS commercially security-ready until the live Raspberry Pi 5 hardware, Tailscale, and external USB HDD/SSD penetration tests listed in Section 6 are completed.**

---

## 1. Companion Audit & Documentation Suite

All Phase 1–18 deliverables are maintained in the repository root:
1. [SECURITY_AUDIT_REPORT.md](file:///C:/private-nas/SECURITY_AUDIT_REPORT.md) — Complete 5-pillar security, privacy, reliability, recoverability & ownership audit
2. [DEVICE_GUARDIAN_AUDIT.md](file:///C:/private-nas/DEVICE_GUARDIAN_AUDIT.md) — Independent LLM-free Device Guardian & cryptographic device identity audit
3. [TAILSCALE_SECURITY_AUDIT.md](file:///C:/private-nas/TAILSCALE_SECURITY_AUDIT.md) — Tailscale, Serve/Funnel, SSH & network exposure audit
4. [STORAGE_SECURITY_AUDIT.md](file:///C:/private-nas/STORAGE_SECURITY_AUDIT.md) — External USB HDD/SSD encryption, SMART, USB-bridge & power-loss audit
5. [SECURITY_IMPLEMENTATION_LOG.md](file:///C:/private-nas/SECURITY_IMPLEMENTATION_LOG.md) — Complete chronological log of all code & script changes
6. [SECURITY_TEST_PLAN.md](file:///C:/private-nas/SECURITY_TEST_PLAN.md) — Repeatable test plan covering automated + live Pi hardware penetration testing
7. [SECURITY_RISK_REGISTER.md](file:///C:/private-nas/SECURITY_RISK_REGISTER.md) — Living risk register (`R-01` through `R-11`)
8. [FINAL_NAS_SECURITY_READINESS_REPORT.md](file:///C:/private-nas/FINAL_NAS_SECURITY_READINESS_REPORT.md) — This final executive readiness report

---

## 2. Direct Answers to the 10 Mandatory Security Questions

### 1. Can an unknown device access customer files?
- **No — when `MYNAS_REQUIRE_APPROVED_DEVICE=true` is active** (default commercial appliance policy, verified by automated tests). Every unauthenticated request to `/api/files` returns `401`, and even a caller with a valid username and password is rejected with `403 DEVICE_APPROVAL_REQUIRED` unless their device has registered an **Ed25519 cryptographic keypair** and been **explicitly approved by the NAS Owner** in Device Guardian.
- **Caveat (Honest Limitation):** On interactive/legacy setups where `MYNAS_REQUIRE_APPROVED_DEVICE` is left `false`, password login works from browsers without prior Ed25519 device approval (though logins are audited and alerted as new devices). For commercial deployment, factory provisioning MUST enable `MYNAS_REQUIRE_APPROVED_DEVICE=true` together with `MYNAS_INITIAL_SETUP_PASSWORD`.

### 2. Can a Tailscale-connected but unapproved device access the NAS?
- **No.** Tailscale is strictly an optional remote transport layer — **never** the NAS identity or permission system. Our automated security suite explicitly simulated requests arriving from a Tailscale CGNAT IP (`100.64.42.99`) and verified that unapproved devices are blocked with `401`/`403` on `/api/files`, `/api/auth/login`, and `/api/guardian/auth/challenge`.
- Furthermore, `scripts/setup-all-raspberry-pi.sh` no longer enables `tailscale up --ssh` automatically, and `scripts/enable-tailscale-serve.sh` actively verifies that public `tailscale funnel` remains disabled.

### 3. Can someone bypass authentication through direct API calls?
- **No across all audited routes.** NestJS enforces a global `APP_GUARD` (`AuthGuard`) and global `DriveLockGuard` across the entire `/api/*` namespace. Only explicitly `@Public()` endpoints (health, pairing challenge/register, login/OTP/refresh, and token-validated public share links) skip Bearer JWT authentication.
- Scoped 5-minute media `?ticket=` tokens (`type: 'stream'`) are explicitly rejected by `AuthGuard` if replayed as `Authorization: Bearer` tokens (`V-01` fixed & verified).
- Users cannot access another user's files by guessing or swapping file/folder IDs (strict backend `ownerId === user.id` and ACL checks verified across Admin, Family User, and Temporary User). Path traversal attempts (`../`, null bytes) are rejected on the backend.

### 4. Can a revoked device continue using an old session?
- **No.** Calling `POST /api/guardian/devices/:id/revoke` immediately:
  1. Transitions the device to `REVOKED` in `.nas-system/guardian-devices.json`,
  2. Pushes every active JWT `jti` for that `deviceId` into `.mynas-revoked-tokens.json`,
  3. Marks every refresh token bound to that `deviceId` as `revokedAt = now`, AND
  4. `AuthGuard` independently checks live device status on every request carrying a `did` claim.
- Verified in `device-guardian.spec.ts`: immediately after revocation, the old access token (`401`/`403`), old refresh token (`401`/`403`), and fresh Ed25519 auth challenge (`403 DEVICE_REVOKED`) all fail.
- Additionally, replaying an already-rotated refresh token triggers **refresh-token reuse detection**, immediately revoking the entire token family and active sessions.

### 5. Can someone read an encrypted storage drive after physically removing it?
- **If Per-User AES-256-GCM Vault (`MYNAS_USER_VAULT_DEFAULT=true`) and/or LUKS block encryption is enabled:** Removing the external HDD/SSD alone leaves user files stored as `.mynasenc` AES-256-GCM ciphertexts (or LUKS ciphertext), which **cannot** be read without the user's Vault Password (or LUKS passphrase). Even on a laptop, `OPEN_MY_FILES_OFFLINE.html` requires the user's password to decrypt locally in the browser.
- **Honest Limitations:**
  - Server-side file vault encryption protects file **contents** at rest; folder names, filenames, sizes, MIME types, and generated thumbnails remain visible to the local NAS service (this is **server-side encryption at rest on customer-owned hardware**, NOT client-side end-to-end encryption).
  - If an attacker steals **both the Raspberry Pi SD card AND the external HDD together**, and extracts `MYNAS_STORAGE_MASTER_KEY` from `/etc/mynas/mynas.env` alongside `appliance-vault-keys.json`, cached server-side DEK wraps could be decrypted (Risk `R-04`). Full-disk LUKS encryption or opt-in Strict Zero-Knowledge mode (`A-01`) is required to defend against combined Pi+HDD physical theft.
  - Application-level **Drive Password Lock** alone (without Per-User Vault or LUKS) only gates API access and does **not** encrypt raw disk sectors on a removed drive.

### 6. What happens when the Raspberry Pi loses power?
- **Software Protections Implemented:**
  - All file uploads stage into hidden `.part` temporary files and commit via `fsync` + atomic rename (`durable-fs.ts`), so partially uploaded files are never exposed as valid user files.
  - All JSON metadata stores use `durableWriteJson` (`fsync` + atomic rename with retry).
  - Dual-resident SHA-256 verified metadata mirrors persist on BOTH the external HDD (`.nas-system/recovery-mirror`) AND the Raspberry Pi local disk (`/var/lib/mynas/metadata-backup`).
  - `systemd` services (`mynas.service`, `mynas-device-guardian.service`, `mynas-wifi-watchdog.service`) restart automatically on boot.
  - On reboot, `HardwareHealthService` and the independent `mynas-device-guardian.js` daemon check `findmnt` for read-only (`ro`) filesystem remounts and alert the Owner without running destructive auto-repair.
- **Honest Hardware Limitation (`R-03`):** Software alone **cannot** guarantee zero corruption during a sudden power cut mid-sector on spinning USB 2.5" HDDs or SD cards. Commercial deployments MUST ship with the **official 27W Raspberry Pi 5 PSU** and strongly recommend a **Pi 5 UPS HAT or NUT-compatible UPS**.

### 7. What happens when the HDD or SSD disconnects?
- **Independent Monitoring Survives:** `mynas-device-guardian.js` detects that `MYNAS_DATA_ROOT` is unavailable, automatically fails over its heartbeat, SHA-256 hash-chained event ledger, and offline notification queue to local Pi storage (`MYNAS_GUARDIAN_FALLBACK_DIR=/var/lib/mynas-guardian`), and queues a `critical` `guardian.storage_disconnected` alert.
- **Safe Application Behavior:** `mynas.service` enforces `ConditionPathIsMountPoint=/mnt/mynas-data` on boot (`install-raspberry-pi.sh`), `/api/health` reports `storageState: 'disconnected'`, uploads cannot overwrite the root SD card silently when mounted storage is required, and drives are NEVER automatically formatted or partitioned upon reconnection.
- **Safe Eject Supported:** Owners can trigger `Safe Unmount` / `Safe Shutdown` from Device Health, which syncs dual-resident metadata mirrors, flushes kernel buffers (`sync`), and cleanly unmounts `/mnt/*` via the path-traversal-hardened `mynas-power-helper`.

### 8. Can the company access customer files or encryption keys?
- **No.**
  - There is **zero** vendor master decryption key, **zero** hidden vendor account, **zero** universal support password, **zero** mandatory external cloud storage, **zero** external LLM/AI service, and **zero** telemetry transmitting customer files, passwords, or keys.
  - Every `JWT_SECRET`, `MYNAS_STORAGE_MASTER_KEY`, user Argon2id hash, Ed25519 device key, TOTP MFA secret, and per-user AES-256-GCM vault DEK is generated locally on the customer's Raspberry Pi and stays strictly on customer-owned hardware.
  - Software update verification (`SoftwareUpdateService`) validates signed manifests locally using a pinned Ed25519 public key and sends zero customer data to any update server.

### 9. Can an update compromise customer privacy?
- **Cryptographic Verification Mitigates Tampering, NOT Compromised Publisher Code (`R-07`):**
  - `SoftwareUpdateService` verifies an **Ed25519 detached signature** over the canonical manifest, verifies the package **SHA-256 digest**, checks version & hardware architecture compatibility, takes an automatic **pre-upgrade backup**, requires **explicit Owner approval** by default, and **automatically rolls back** if post-upgrade health checks fail. Unsigned or tampered updates are strictly rejected (`403`).
  - **Honest Security Truth:** A valid Ed25519 signature proves the update came from the authorized publisher's signing key and was not altered in transit — it does **NOT** prove that the publisher's code itself is bug-free or harmless. If the company's private signing key were compromised (or malicious code were signed by an insider), a signed update running on the Pi could compromise the appliance. Therefore, commercial release pipelines MUST protect the Ed25519 signing key inside an offline HSM/air-gapped signing environment with multi-party code review, reproducible builds, and Owner-approved rollouts.

### 10. What security risks remain?
All remaining risks are transparently tracked in [SECURITY_RISK_REGISTER.md](file:///C:/private-nas/SECURITY_RISK_REGISTER.md):
- **R-02 / R-04 (High):** Server-side DEK convenience wrap in `appliance-vault-keys.json` allows Admin password reset to re-wrap a user's DEK, and combined physical theft of both Pi SD card + HDD could expose cached DEKs unless full-disk LUKS or Strict Zero-Knowledge mode is enabled.
- **R-03 (High):** Sudden power cuts without a hardware UPS can still corrupt spinning USB HDDs or SD cards despite atomic `fsync` writes.
- **R-05 (Medium):** Runtime metadata currently persists in atomic JSON/JSONL files rather than PostgreSQL ACID multi-entity transactions.
- **R-06 (Medium):** Optional Tailscale remote access relies on Tailscale's coordination servers and encrypted DERP relays when direct WireGuard NAT traversal is blocked (local LAN remains 100% independent).
- **R-07 (High — Operational):** Compromised publisher signing key could sign malicious updates; requires HSM + multi-party release governance.
- **R-08 (Medium):** `multer` is currently `1.4.5-lts.1` and awaits owner-approved upgrade to `2.x` + CI vulnerability scanning.
- **R-09 (Medium):** Web SPA stores short-lived access JWT in browser storage (mitigated by strict Helmet CSP, zero inline scripts, sandboxed SVG/HTML previews, and 15-min token expiry; `HttpOnly` refresh cookies over HTTPS recommended for commercial v2).
- **R-10 (Low/Hardware):** Some USB-to-SATA HDD enclosures block ATA SMART passthrough even with `-d sat` (now accurately detected & reported rather than hidden).
- **R-11 (Medium):** At-rest encryption on the Pi is NOT client-side zero-knowledge E2EE (filenames, folders, sizes, and thumbnails are visible to the local Pi NAS process).

---

## 3. Controls Implemented

| Domain | Implemented Controls | Key Files |
|---|---|---|
| **Independent Device Guardian Daemon (Phase 2)** | Zero-dependency, deterministic, LLM-free Node.js local daemon (`mynas-device-guardian.js`) + independent `systemd` unit (`Restart=always`, `MemoryMax=96M`, `CPUQuota=15%`), monitors main app liveness, storage mount/RO/capacity, Tailscale Funnel/config drift, listening ports, CPU/RAM, and auth log bursts; writes live heartbeat, SHA-256 hash-chained events, and offline local notifications with local fallback dir when HDD disconnects. | [mynas-device-guardian.js](file:///C:/private-nas/infrastructure/raspberry-pi/mynas-device-guardian.js), [mynas-device-guardian.service](file:///C:/private-nas/infrastructure/systemd/mynas-device-guardian.service) |
| **Approved Cryptographic Device Registry (Phase 3)** | Ed25519 SPKI public-key registry (`id`, `deviceName`, `deviceType`, `publicKeyPem`, `fingerprint`, `status`, `permissions`, `registeredAt`, `approvedAt`, `lastAuthenticatedAt`, `lastIpAddress`, `expiresAt`, `revokedAt`), single-use pairing & auth nonces, first-owner setup-password protection, Owner Approve / Reject / Revoke / Rename / Permissions / Temp Expiry / Session Termination controls. | [device-guardian.service.ts](file:///C:/private-nas/backend/src/device-guardian.service.ts), [device-guardian.controller.ts](file:///C:/private-nas/backend/src/device-guardian.controller.ts) |
| **Default-Deny Unknown Devices & Emergency Lock (Phase 4)** | `MYNAS_REQUIRE_APPROVED_DEVICE=true` blocks unapproved devices across LAN and Tailscale (`403`); `AuthGuard` enforces live `APPROVED` status, non-expiry, per-device permissions, and Emergency App Lock (blocking non-owners while keeping Owner access alive). | [auth.guard.ts](file:///C:/private-nas/backend/src/auth.guard.ts), [auth.service.ts](file:///C:/private-nas/backend/src/auth.service.ts) |
| **Tailscale & Network Security (Phase 5)** | Live Linux inspection of Tailscale daemon, Serve, Funnel, Tailscale SSH, UFW firewall, and `ss` sockets; LAN/Tailnet/Public exposure matrix + honest coordination/DERP architecture note; removed automatic `--ssh` from `setup-all-raspberry-pi.sh`; `enable-tailscale-serve.sh` forces Funnel OFF. | [device-guardian.service.ts](file:///C:/private-nas/backend/src/device-guardian.service.ts), [setup-all-raspberry-pi.sh](file:///C:/private-nas/scripts/setup-all-raspberry-pi.sh), [enable-tailscale-serve.sh](file:///C:/private-nas/scripts/enable-tailscale-serve.sh) |
| **External SSD/HDD Security & Reliability (Phase 6)** | Stable UUID drive identification, never auto-formats drives, `smartctl -d sat` USB-bridge fallback + explicit `smartBridgeLimitation` reporting, `findmnt` read-only (`ro`) remount detection, `mynas-power-helper` `..` path-traversal rejection, `durableWriteJson` (`fsync` + atomic rename), disk-full `507` safety reserve, per-user AES-256-GCM vault + `/api/vault/recovery-info`. | [hardware-health.service.ts](file:///C:/private-nas/backend/src/hardware-health.service.ts), [mynas-power-helper](file:///C:/private-nas/infrastructure/raspberry-pi/mynas-power-helper), [user-vault.controller.ts](file:///C:/private-nas/backend/src/user-vault.controller.ts) |
| **Auth, Refresh-Token Rotation & TOTP MFA (Phase 8)** | Argon2id password hashing, 15-min device-bound access tokens, rotating SHA-256-hashed refresh tokens with **replay/reuse detection** revoking the entire token family, zero-dependency RFC 6238 TOTP MFA (`AES-256-GCM` encrypted secret + 8 hashed single-use recovery codes), brute-force rate limiting & reversible IP blocks. | [totp.ts](file:///C:/private-nas/backend/src/totp.ts), [auth.service.ts](file:///C:/private-nas/backend/src/auth.service.ts), [auth.controller.ts](file:///C:/private-nas/backend/src/auth.controller.ts) |
| **Dedicated Web & Mobile Guardian Dashboards (Phase 9)** | Full `#guardian` Owner view on Web (Overview, Device Management w/ status filters & confirmation modals, Network/Tailscale Security, Storage Security, Owner TOTP MFA wizard, Signed Updates & Rollback, Offline Notifications, Chained Events, Emergency App Lock, Sanitized Log Export) + `🛡 Guard` Admin tab in Mobile App. | [index.html](file:///C:/private-nas/frontend/web/index.html), [app.js](file:///C:/private-nas/frontend/web/app.js), [mynasClient.ts](file:///C:/private-nas/mobile/src/api/mynasClient.ts), [App.tsx](file:///C:/private-nas/mobile/src/App.tsx) |
| **Offline Local Security Notifications (Phase 10)** | Structured notifications (`eventType`, `timestamp`, `deviceId`, `sourceAddress`, `severity`, `actionTaken`, `recommendedResponse`, `acknowledged`) persisted locally in `.nas-system/guardian-notifications.json` with secret redaction. | [device-guardian.service.ts](file:///C:/private-nas/backend/src/device-guardian.service.ts), [mynas-device-guardian.js](file:///C:/private-nas/infrastructure/raspberry-pi/mynas-device-guardian.js) |
| **Signed Software Updates & Rollback (Phase 11)** | Ed25519 manifest signature verification against pinned publisher public key, SHA-256 payload check, semver & hardware arch compatibility checks, mandatory Owner approval toggle, automatic pre-upgrade dual-mirror backup, automatic rollback on failed health check, and manual Owner rollback. | [software-update.service.ts](file:///C:/private-nas/backend/src/software-update.service.ts), [software-update.controller.ts](file:///C:/private-nas/backend/src/software-update.controller.ts) |
| **Backup, Recovery & Audit Logging (Phases 12 & 13)** | Scheduled incremental backups, dual-resident SHA-256 metadata mirrors, non-destructive restore guard (`409` without `confirmOverwriteNewer`), vendor-free ZIP takeout, SHA-256 hash-chained tamper-evident logs (`security-chain.jsonl` + `guardian-events.jsonl`), and sanitized JSON log export. | [recovery.service.ts](file:///C:/private-nas/backend/src/recovery.service.ts), [security-monitor.service.ts](file:///C:/private-nas/backend/src/security-monitor.service.ts) |
| **Raspberry Pi 5 OS Hardening (Phase 14)** | Non-destructive read-only audit + `--apply` hardening script (`harden-raspberry-pi.sh`): least-privilege UFW (LAN + `tailscale0` only), `PermitRootLogin no`, `/etc/mynas` `0640` permissions, `unattended-upgrades`, and `mynas-device-guardian.service` enablement without locking out SSH. | [harden-raspberry-pi.sh](file:///C:/private-nas/scripts/harden-raspberry-pi.sh), [install-raspberry-pi.sh](file:///C:/private-nas/scripts/install-raspberry-pi.sh) |

---

## 4. Controls Verified by Automated Tests

Executed via `npm --prefix C:\private-nas\backend test` (**8/8 Jest test suites PASSED, 44/44 tests PASSED, 0 FAILED**):

- **[device-guardian.spec.ts](file:///C:/private-nas/backend/src/device-guardian.spec.ts) (13/13 PASSED):**
  1. Default-deny raw password login & simulated Tailscale CGNAT IP (`100.64.42.99`) unapproved devices (`403`) + unauthenticated `/api/files` (`401`).
  2. First-owner enrollment hijacking protection (rejects missing/wrong `setupPassword` with `401`; approves valid Ed25519 + setup password).
  3. New family device enters `PENDING` with zero tokens (`403` before approval); Owner approval enables access (`200`); non-admin cannot approve/revoke (`403`); device IP handoff (`192.168.1.44` → `100.64.88.12`) still authenticates via Ed25519 key (`200`).
  4. Emergency App Lock blocks non-owner access (`403`) while Owner remains unlocked (`200`), and unlock restores access (`200`).
  5. Rejected device permanently blocked (`403 DEVICE_REJECTED`); revoked device immediately loses access on existing access token (`401`/`403`), existing refresh token (`401`/`403`), and new challenge (`403 DEVICE_REVOKED`).
  6. Expired temporary device authorization denied immediately on both existing token and fresh challenge (`403 DEVICE_EXPIRED`).
  7. Refresh-token rotation succeeds, and replaying an old refresh token detects reuse (`401`) and revokes the entire token family.
  8. RFC 6238 TOTP MFA blocks login without code (`401 MFA_REQUIRED`), allows valid 6-digit TOTP (`200`), consumes single-use recovery code once and rejects replay (`401`), and disables cleanly with password + TOTP.
  9. Repeated wrong passwords trigger rate limiting (`429`).
  10. Independent `mynas-device-guardian.js --once` child process runs out-of-band, detects unreachable main app (`mainAppHealthy: false`, `llmUsed: false`), writes fresh heartbeat, maintains intact SHA-256 event chain, and queues `guardian.main_app_unreachable` offline notification.
  11. Tailscale network exposure & storage security endpoints accurately report `funnelEnabled: false`, LAN independence, DERP architecture note, and UPS power-loss disclaimer.
  12. Ed25519 signed software updates reject tampered signatures (`403`), reject tampered checksums (`403`), enforce Owner approval (`403` without `ownerApproved: true`), automatically roll back on failed health check (`ROLLED_BACK`), apply cleanly when approved, and support manual Owner rollback.
  13. Exported security logs (`GET /api/guardian/export-logs`) contain zero passwords, zero private keys, and zero access/refresh tokens.
- **[security-audit.spec.ts](file:///C:/private-nas/backend/src/security-audit.spec.ts) (8/8 PASSED):** Stream ticket token confusion blocked (`V-01`), IDs PIN lockout + Forgot-PIN password & OTP recovery (`V-02`), privacy-scoped notifications (`V-03`), SVG/HTML XSS sandboxed attachment (`V-04`), DriveLockGuard coverage (`V-05`), active session termination & device management (`V-07`), hash-chained security agent + IP unblock override (`V-08`), incremental scheduled backup, non-destructive restore `409` guard, and ZIP data export.
- **Prior 6 Regression Suites (23/23 PASSED):** `auth.service.spec.ts`, `nas.service.spec.ts`, `nas.integration.spec.ts`, `user-vault.service.spec.ts`, `recovery.service.spec.ts`, `wifi.service.spec.ts`.

---

## 5. Controls Verified Manually & Controls That Failed

- **Verified Manually (on Windows development workstation):**
  - Clean TypeScript compilation (`npm --prefix C:\private-nas\backend run build` exited `0`).
  - JavaScript syntax verification (`node --check frontend/web/app.js` and `node --check infrastructure/raspberry-pi/mynas-device-guardian.js` both exited `0`).
  - LF (`\n`) line endings normalized on all Raspberry Pi bash scripts, Node.js daemon, and systemd units.
  - Static code inspection of every guard, controller, sudoers file, and shell script.
- **Controls That Failed:**
  - **0 automated tests failed** in the final verification run.

---

## 6. Controls NOT Yet Tested (Require Live Raspberry Pi 5 + External HDD/SSD Hardware)

Per our honest acceptance criteria, the following hardware/OS-dependent controls **MUST** be executed and verified on your live Raspberry Pi 5 during your upcoming penetration test:
1. Live `systemd` reboot persistence & crash recovery of both `mynas.service` and `mynas-device-guardian.service` (`sudo systemctl kill -s SIGKILL mynas` → verify `mynas-device-guardian.service` stays active and logs `guardian.main_app_unreachable` within 30s).
2. Live `tailscale up`, `tailscale serve`, `tailscale funnel status`, and UFW firewall rules (`sudo bash scripts/harden-raspberry-pi.sh`) probed from an external device on LAN and a second Tailscale peer.
3. Live USB HDD & SSD hot-plug, unexpected USB cable pull during active upload, reconnect (verifying no auto-format and fallback Guardian logging), and drive replacement recovery from `/var/lib/mynas/metadata-backup`.
4. Live `smartctl` / `smartctl -d sat` output on your specific Seagate external HDD enclosure.
5. Controlled sudden power-loss recovery test on a disposable test drive (NEVER on real family photos!) + official 27W PSU under-voltage check (`vcgencmd get_throttled`).
6. End-to-end iOS/Android Expo companion app live run against the Raspberry Pi over LAN and Tailscale.

---

## 7. Actions Required Before Commercial Deployment

1. **Run the live Raspberry Pi 5 hardware & penetration test checklist** (Section 6 above + [SECURITY_TEST_PLAN.md](file:///C:/private-nas/SECURITY_TEST_PLAN.md)).
2. **Generate an offline HSM-protected Ed25519 release signing keypair** and bake the public key into `/etc/mynas/update-signing-pub.pem` on factory images.
3. **Enable `MYNAS_REQUIRE_APPROVED_DEVICE=true` and per-unit random `MYNAS_INITIAL_SETUP_PASSWORD`** in `scripts/factory-provision-pi.sh` + print on each box's unique sticker card.
4. **Upgrade `multer` (`1.4.5-lts.1` → `2.x`)** and integrate automated `npm audit --omit=dev` into CI (`A-04`).
5. **Decide Owner Policy on Zero-Knowledge vs. Convenience Recovery (`A-01`)** and **PostgreSQL Runtime Migration (`A-03`)** before shipping high-volume commercial units.
6. **Hardware Bill of Materials:** Bundle **Official 27W Raspberry Pi 5 USB-C PSU** + UASP/SMART-capable USB 3.0 storage guidance + optional UPS HAT bundle.

---

## 8. Deployment, Owner Recovery & Troubleshooting Quick Guide

### Raspberry Pi 5 Installation & Hardening
```bash
# 1. Complete appliance installation (mounts existing drive without formatting, installs MyNAS + Device Guardian daemon)
sudo bash scripts/setup-all-raspberry-pi.sh

# 2. Run read-only Raspberry Pi OS security audit first
sudo bash scripts/harden-raspberry-pi.sh

# 3. After reviewing output, apply safe non-lockout UFW firewall & SSH hardening
sudo bash scripts/harden-raspberry-pi.sh --apply

# 4. Verify both independent services are active
sudo systemctl status mynas.service mynas-device-guardian.service
```

### Owner Recovery Procedures
- **Lost Authenticator App (TOTP MFA):** Sign in using one of your 8 offline **single-use Recovery Codes** (`XXXX-XXXX`), then reconfigure MFA in `#guardian`.
- **Forgotten Important IDs Vault PIN:** Click **Forgot PIN?** on `#ids-vault` and reset safely with your MyNAS account password (works 100% offline) or a 6-digit OTP — zero files lost.
- **Forgotten Drive Password Lock:** Use **Reset Drive Password** and authenticate with your Family Admin account password.
- **Burned / Dead Raspberry Pi Replacement:** Connect your external HDD/SSD to a replacement Raspberry Pi, mount it at `/mnt/mynas-data`, and restore from `.nas-system/recovery-mirror` via `#storage` → **Storage & Recovery** (or open `OPEN_MY_FILES_OFFLINE.html` directly on any Windows/Mac/Linux computer to decrypt your `.mynasenc` files with zero vendor dependency!).
- **Locked Out by Emergency App Lock or IP Block:** Owner sessions are immune to Emergency App Lock and automated IP blocks. If an external IP was blocked, sign in as Owner → `#guardian` / `#security` → click **Unblock IP**.

### Troubleshooting
- **Device Guardian shows `not-running` or `stale`:** Run `sudo systemctl restart mynas-device-guardian.service` and inspect `sudo journalctl -u mynas-device-guardian -n 50`.
- **SMART shows `UNAVAILABLE`:** Your USB-to-SATA drive enclosure bridge may block ATA SMART passthrough. Run `sudo smartctl -d sat -H /dev/sda` on the Pi to verify; capacity and read-only mount monitoring still remain active.
- **New phone says `DEVICE_PENDING_APPROVAL`:** Expected zero-trust behavior — open `#guardian` on the Owner's Web UI or `🛡 Guard` tab in the Owner's Mobile App and tap **Approve**.
