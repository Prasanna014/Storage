# MyNAS Security, Privacy & Reliability — Implementation Log

**Date:** 2026-12-15  
**Scope:** Safe, backward-compatible Phase A remediations derived from [SECURITY_AUDIT_REPORT.md](file:///C:/private-nas/SECURITY_AUDIT_REPORT.md).  
**Data Safety:** Zero user data was deleted or modified. Zero destructive commands, disk formatting, firewall modifications, production key rotations, or database migrations were executed.

---

## 1. Pre-Change Backup
Before editing any file, 50 backend, frontend, and script files were backed up to:
- `C:\private-nas\.audit-backups\2026-12-15\` (`backend/src/*.ts`, `frontend/web/app.js`, `scripts/install-raspberry-pi.sh`).

---

## 2. Detailed Log of Changes Implemented

### 2.1 [CRITICAL — V-01] Blocked Media Stream Ticket Token Confusion
- **Files Modified:**
  - `backend/src/auth.guard.ts`
  - `backend/src/auth.service.ts`
- **What Changed:**
  - Tagged regular API access tokens with `type: 'access'` in `AuthService.issueAccessToken`.
  - Updated `AuthGuard.canActivate` to reject any JWT where `payload.type && payload.type !== 'access'` (specifically blocking `{ type: 'stream' }` media tickets from being replayed as `Authorization: Bearer` tokens while remaining backward-compatible with already-issued tokens).

### 2.2 [CRITICAL — V-02] Hardened Important IDs Vault PIN & Added Forgot-PIN Recovery
- **Files Modified:**
  - `backend/src/user-vault.service.ts`
  - `backend/src/user-vault.controller.ts`
  - `backend/src/auth.service.ts`
  - `frontend/web/app.js`
- **What Changed:**
  - Replaced `===` comparison in `verifyIdsPin` with constant-time `crypto.timingSafeEqual`.
  - Added 5-attempt / 5-minute brute-force lockout (`HTTP 429`) on `POST /api/vault/pin/verify`.
  - Enforced `currentPin` verification on `POST /api/vault/pin/set` once a PIN is already configured (first-time setup remains seamless).
  - Added safe **Forgot PIN Recovery** (`POST /api/vault/pin/reset-otp` and `POST /api/vault/pin/reset`) supporting BOTH **MyNAS Account Password** (works 100% offline on Home Wi-Fi) and **6-Digit Email/Phone OTP** (`purpose: 'PIN_RESET'`), clearing lockouts and preserving all encrypted IDs.
  - Added `AuthService.verifyUserPassword` (re-authenticates without minting unnecessary sessions).
  - Wired **Forgot PIN?** modal and **Current PIN** field into `#ids-vault` in `frontend/web/app.js`.

### 2.3 [HIGH — V-03] Privacy-Scoped Notifications Endpoint
- **Files Modified:**
  - `backend/src/notifications.controller.ts`
  - `backend/src/notifications.service.ts`
- **What Changed:**
  - Replaced global alert broadcast with `notificationsForUser(actor)`:
    - `ADMIN`: Full security, hardware, backup, and quota alerts.
    - `FAMILY_USER`: Only their own personal quota warning (zero exposure of other members or system failed logins).
    - `TEMPORARY_USER`: Only their own temporary expiry reminder.

### 2.4 [HIGH — V-04] Neutralized Stored XSS on Inline SVG / HTML Previews
- **Files Modified:**
  - `backend/src/nas.controller.ts`
- **What Changed:**
  - `GET /api/files/:id/preview` now detects `.svg`, `.html`, `.htm`, and `image/svg+xml` / `text/html` MIME types and forces `Content-Type: text/plain; charset=utf-8`, `Content-Disposition: attachment`, and `Content-Security-Policy: sandbox`.

### 2.5 [HIGH — V-05] Completed `DriveLockGuard` Endpoint Coverage & Brute-Force Protection
- **Files Modified:**
  - `backend/src/drive-lock.guard.ts`
  - `backend/src/drive-lock.service.ts`
- **What Changed:**
  - Added `/api/contacts`, `/api/family-album`, and `/api/export` to `PROTECTED_DATA_PREFIXES`.
  - Added 5-attempt / 15-minute brute-force lockout on `DriveLockService.unlock`, switched admin password recovery verification to `verifyUserPassword`, and enforced non-fallback master key validation in `NODE_ENV=production`.

### 2.6 [HIGH — V-07] Active Sessions, Connected/Trusted Devices & Remote Session Termination
- **Files Modified:**
  - `backend/src/auth.service.ts`
  - `backend/src/auth.controller.ts`
  - `frontend/web/app.js`
- **What Changed:**
  - Persisted active sessions (`.nas-system/active-sessions.json`) and registered client devices (`.nas-system/trusted-devices.json`) atomically via `durableWriteJson`.
  - Recorded friendly device names (`iPhone · Safari`, `Windows PC · Chrome`, `Android · MyNAS App`), IP address, `createdAt`, and throttled `lastSeenAt`; logged `auth.new_device_seen` audit events when an unrecognized device signs in.
  - Added API endpoints:
    - `GET /api/auth/sessions` (own active sessions)
    - `GET /api/auth/sessions/all` (Admin — all active sessions across NAS)
    - `DELETE /api/auth/sessions/:jti` (immediate single-session revocation)
    - `GET /api/auth/devices`, `POST /api/auth/devices/:id/trust`, `DELETE /api/auth/devices/:id` (removes device and terminates its sessions).
  - Wired **Active Sessions** and **Connected & Trusted Devices** panels into `#security` in `frontend/web/app.js`.

### 2.7 [HIGH — V-08] Automated Security Monitoring Agent & Tamper-Evident Audit Hash Chain
- **Files Created / Modified:**
  - Created `backend/src/security-monitor.service.ts`
  - Created `backend/src/security-monitor.controller.ts`
  - Updated `backend/src/app.module.ts`
  - Updated `backend/src/auth.service.ts` (IP-wide rate limit & reversible IP blocklist with owner-session immunity)
  - Updated `frontend/web/app.js` (Security Monitoring Agent Dashboard)
- **What Changed:**
  - Implemented `SecurityMonitorService` monitoring all 15 audit signals: failed logins & IP spraying, permanent/temporary user creation, temporary user expirations, permission/role changes, unknown device logins, unauthorized file access bursts, mass file deletion bursts (≥10 in 5 min), suspicious IP activity, SMART/storage health & disk-full blocks, CPU temp / RAM / under-voltage, backup failures & mirror drift, and unexpected service restart loops (`.nas-system/service-boots.json`).
  - Implemented SHA-256 hash-chained integrity log (`.nas-system/security-chain.jsonl`) verifiable via `GET /api/security/agent/verify-chain`.
  - Implemented reversible 15-minute IP blocking after ≥10 failed logins in 15 min from a non-owner IP, with manual Admin override (`POST /api/security/agent/unblock-ip`) and toggle (`POST /api/security/agent/auto-protect`).
  - Strictly enforces read-only guardrails: cannot create users, cannot modify permissions, cannot delete user files, never blocks an IP with an active Admin session, and never sends private data to external AI services.

### 2.8 [HIGH — V-09, V-10, V-12, 4.15, 5.9] Reliability, Scheduled Incremental Backups, Safe Restore Guard & Data Takeout
- **Files Modified:**
  - `backend/src/nas.service.ts`, `backend/src/nas.controller.ts`
  - `backend/src/recovery.service.ts`, `backend/src/recovery.controller.ts`
  - `backend/src/onboarding.service.ts`, `backend/src/storage-security.service.ts`, `backend/src/storage-manager.service.ts`
  - `frontend/web/app.js`
- **What Changed:**
  - Replaced all remaining raw `writeFileSync` JSON metadata calls with `durableWriteJson` (`fsync` + atomic retry rename).
  - Added pre-flight disk-full safety reserve (`assertDiskSpaceAvailable`, returns `HTTP 507 Insufficient Storage` before physical disk hits 0 bytes).
  - Added scheduled automatic backup runner (`scheduleIntervalHours`) and incremental SHA-256 hardlink deduplication (`incremental: true`, tracks `reusedUnchangedFiles` & `copiedFiles`).
  - Added `familyAlbum` and sanitized `applianceConfig` to dual-resident SHA-256 recovery bundles.
  - Added non-destructive restore confirmation guard (`previewRebuild` & `409 Conflict` when live files are newer than the recovery bundle unless `confirmOverwriteNewer: true`).
  - Added vendor-free 1-click personal data takeout endpoint `GET /api/export/my-data` (decrypted files + `MYNAS_EXPORT_MANIFEST.json` + `MyNAS-Contacts.vcf`) and wired `📦 Export My Data (ZIP)` button in `#storage`.

### 2.9 [MEDIUM — V-13, 2.3, 2.19] Transport Hardening, Secret Hygiene & Dependency Health Script
- **Files Modified / Created:**
  - `backend/src/main.ts` — Added `Strict-Transport-Security` header on HTTPS requests and opt-in `MYNAS_ENFORCE_HTTPS_REMOTE=true` middleware.
  - `backend/src/user-vault.service.ts` — Blocked weak hardcoded fallback key when `NODE_ENV=production`.
  - `scripts/install-raspberry-pi.sh` — Automatically scrubs plaintext `MYNAS_INITIAL_ADMIN_PASSWORD` from `/etc/mynas/mynas.env` once Argon2id user store exists (normalized LF line endings).
  - Created read-only `scripts/security-health-check.sh` — Checks mount options, free space, SMART health, systemd restarts, `.env` secret hygiene, and `npm audit --omit=dev` (normalized LF line endings).

---

## 3. New Optional Environment Variables
| Variable | Default | Purpose |
|---|---|---|
| `MYNAS_MIN_FREE_BYTES` | `min(256 MiB, 2% of disk)` | Physical free-space reserve enforced before accepting uploads (`507` if breached). |
| `MYNAS_ENFORCE_HTTPS_REMOTE` | `false` *(awaiting approval)* | When set to `true`, rejects non-LAN requests arriving without HTTPS/`X-Forwarded-Proto: https` (`426`). |

---

## 4. Automated Test & Live Verification Results
- **Frontend JS Check:** `node --check frontend/web/app.js` — **PASSED (exit 0)**
- **Backend TypeScript Build:** `npm --prefix backend run build` — **PASSED (0 errors)**
- **Full Jest Test Suite (`npm --prefix backend test`):** **7/7 Suites PASSED — 31/31 Tests PASSED**
  - `PASS src/recovery.service.spec.ts`
  - `PASS src/wifi.service.spec.ts`
  - `PASS src/nas.service.spec.ts`
  - `PASS src/auth.service.spec.ts`
  - `PASS src/user-vault.service.spec.ts`
  - `PASS src/security-audit.spec.ts` (8 dedicated tests proving V-01, V-02, V-03, V-04, V-05, V-07, V-08, V-10, 4.15, and 5.9)
  - `PASS src/nas.integration.spec.ts`
- **Live Server Verification (`http://127.0.0.1:3100`):** Verified `/api/health`, `/api/security/agent/status`, `/api/security/agent/verify-chain`, `/api/auth/sessions/all`, and `/api/auth/devices`.

---

## 5. Features Explicitly Awaiting Owner Approval
The following items involve security policy changes, user-impacting tradeoffs, package upgrades, database migrations, or live Raspberry Pi OS/hardware changes and were **intentionally NOT activated without your explicit approval**:
1. **A-01 — Strict Zero-Knowledge Personal Folder Vault Mode:** Disabling `appliance-vault-keys.json` so even an Admin password reset cannot decrypt a user's private files (tradeoff: permanent data loss if a user forgets their password and loses their offline recovery key).
2. **A-02 — Mandatory Unknown-Device Hard Blocking:** Changing Trusted Devices from *detect-and-alert* to *hard-block until Admin approves*.
3. **A-03 — PostgreSQL Primary Runtime Migration:** Migrating live JSON stores to PostgreSQL ACID transactions via existing Prisma schema.
4. **A-04 — Dependency Upgrades (`multer` `1.4.5-lts.1` → `2.x` & `npm audit fix`).**
5. **A-05 — Live Raspberry Pi Hardware Hardening:** UFW firewall rules, HDD volatile write-cache check (`hdparm -W 0`), UPS NUT graceful shutdown daemon, and production secret rotation.
6. **A-06 — Strict Remote HTTPS-Only Enforcement (`MYNAS_ENFORCE_HTTPS_REMOTE=true`) & Active Remote-Access Proxy Cutoff.**


---

## 6. Master Prompt Implementation Log (Phases 2–15) — 2026-12-15

**Pre-Change Snapshot:** 77 files backed up to `C:\private-nas\.audit-backups\master-2026-12-15\`.

### 6.1 Phase 2 — Independent LLM-Free Device Guardian Daemon
- **Created:**
  - `infrastructure/raspberry-pi/mynas-device-guardian.js` (zero-dependency Node.js local daemon, `--once` flag supported, LF normalized)
  - `infrastructure/systemd/mynas-device-guardian.service` (`Restart=always`, `User=mynas`, `MemoryMax=96M`, `CPUQuota=15%`, independent of `mynas.service`)
- **Behavior:** Probes main MyNAS `/api/health`, inspects storage mount/read-only/capacity, inspects Tailscale Funnel & config drift, inspects Linux listening ports (`ss`), monitors CPU/RAM and auth-log bursts, maintains SHA-256 hash-chained `guardian-events.jsonl`, queues offline local alerts in `guardian-notifications.json`, writes `guardian-heartbeat.json`, and falls back to `/var/lib/mynas-guardian` if the external USB HDD disconnects.

### 6.2 Phases 3, 4 & 8 — Ed25519 Approved Device Registry, Default-Deny Enforcement, Refresh-Token Rotation & TOTP MFA
- **Created:**
  - `backend/src/totp.ts` (zero-dependency RFC 6238 TOTP + Base32 + 8 single-use recovery codes)
  - `backend/src/device-guardian.service.ts`
  - `backend/src/device-guardian.controller.ts`
- **Modified:**
  - `backend/src/auth.service.ts`, `backend/src/auth.controller.ts`, `backend/src/auth.guard.ts`, `backend/src/app.module.ts`
  - `backend/src/onboarding.service.ts`, `backend/src/user-vault.controller.ts`
- **Behavior:**
  - Ed25519 challenge-response pairing (`/api/guardian/pairing/challenge`, `/register`) with first-owner `MYNAS_INITIAL_SETUP_PASSWORD` anti-hijack protection; all other devices enter `PENDING` with zero tokens until explicit Owner approval.
  - Ed25519 challenge-response device auth (`/api/guardian/auth/challenge`, `/token`) that survives IP address changes (Wi-Fi ↔ 5G/Tailscale).
  - Full Owner controls: Approve (with granular permissions & optional temporary expiry), Reject, Revoke (immediately revoking all device JWTs & refresh tokens), Rename/Edit, Terminate Sessions, Emergency App Lock (preserving Owner access), and Sanitized Log Export.
  - Default-deny unknown devices across LAN & Tailscale when `MYNAS_REQUIRE_APPROVED_DEVICE=true`.
  - Refresh-token rotation (`POST /api/auth/refresh`) with replay/reuse detection that revokes the entire token family + active sessions on theft replay.
  - RFC 6238 TOTP MFA (`GET /api/auth/mfa/status`, `POST /api/auth/mfa/setup|enable|disable`) with AES-256-GCM encrypted TOTP secrets and SHA-256 hashed single-use recovery codes.

### 6.3 Phases 5, 6, 11 & 14 — Signed Updates, Storage & Raspberry Pi Hardening
- **Created:**
  - `backend/src/software-update.service.ts`, `backend/src/software-update.controller.ts` (Ed25519 signature check, SHA-256 digest check, semver & hardware arch check, Owner approval gate, pre-upgrade dual-mirror backup, automatic rollback on failed health check, manual rollback)
  - `scripts/harden-raspberry-pi.sh` (read-only audit by default; `--apply` configures safe non-lockout UFW for LAN + `tailscale0`, `PermitRootLogin no`, `/etc/mynas` `0640` permissions, `unattended-upgrades`, and `mynas-device-guardian.service`)
- **Modified:**
  - `backend/src/hardware-health.service.ts` (added `smartctl -d sat` USB-bridge fallback, explicit `smartBridgeLimitation` reporting, and `findmnt` read-only remount detection)
  - `backend/src/user-vault.controller.ts` (added `GET /api/vault/recovery-info`, switched vault password reset check to `verifyUserPassword`)
  - `infrastructure/raspberry-pi/mynas-power-helper` (rejected `..` path traversal segments in `MOUNT_TARGET`)
  - `scripts/setup-all-raspberry-pi.sh` (removed automatic `--ssh` from `tailscale up`; installs Device Guardian daemon & service)
  - `scripts/enable-tailscale-serve.sh` (verifies & enforces Tailscale Funnel OFF)
  - `scripts/install-raspberry-pi.sh` (installs & enables `mynas-device-guardian.service` + `/var/lib/mynas-guardian`)

### 6.4 Phase 9 — Dedicated Device Guardian Web & Mobile Dashboards
- **Modified:**
  - `frontend/web/index.html`, `frontend/web/app.js` (added `#guardian` sidebar item + full 6-section Owner Device Guardian dashboard + login MFA code support)
  - `mobile/src/api/mynasClient.ts`, `mobile/src/App.tsx` (added `🛡 Guard` Admin tab with Overview, Device Approvals/Revocations, Network/Storage Security, Alerts & Emergency App Lock)

### 6.5 New Environment Variables (Master Prompt)
| Variable | Default | Purpose |
|---|---|---|
| `MYNAS_REQUIRE_APPROVED_DEVICE` | `false` *(set `true` on commercial factory images)* | Default-denies all unapproved devices across LAN & Tailscale (`403`) until cryptographically paired & Owner-approved. |
| `MYNAS_INITIAL_SETUP_PASSWORD` | unset | Physical card setup password required to prevent QR hijacking during first-owner Ed25519 device enrollment. |
| `MYNAS_UPDATE_PUBKEY_PEM` / `MYNAS_UPDATE_PUBKEY_FILE` | `/etc/mynas/update-signing-pub.pem` | Pinned Ed25519 public key used to verify signed software update manifests before staging. |
| `MYNAS_GUARDIAN_INTERVAL_SEC` | `30` | Polling interval of the independent `mynas-device-guardian.js` daemon. |
| `MYNAS_GUARDIAN_FALLBACK_DIR` | `/var/lib/mynas-guardian` | Local Pi fallback directory where Guardian writes heartbeats, chained events & alerts if USB HDD disconnects. |

### 6.6 Phase 15 — Automated Security Suite Verification
- **Created:** `backend/src/device-guardian.spec.ts` (13 dedicated end-to-end security tests).
- **Syntax & Build Checks:** `node --check frontend/web/app.js` (0), `node --check infrastructure/raspberry-pi/mynas-device-guardian.js` (0), `npm --prefix backend run build` (0).
- **Final Test Suite Run:** **8/8 Jest Test Suites PASSED — 44/44 Tests PASSED, 0 FAILED** (see [FINAL_NAS_SECURITY_READINESS_REPORT.md](file:///C:/private-nas/FINAL_NAS_SECURITY_READINESS_REPORT.md)).
