# Device Guardian Security Audit (`DEVICE_GUARDIAN_AUDIT.md`)

**Audit Date:** 2026-12-15  
**Scope:** Independent LLM-free security agent, cryptographic device identity, QR pairing & owner approval workflow, unknown-device default-deny enforcement, and revocation guarantees.

---

## 1. Current Baseline Assessment (Pre-Phase 2/3/4 Implementation)

| Control | Status | Evidence & Affected Files | Risk | Proposed Fix |
|---|---|---|---|---|
| Dedicated independent background service (`Device Guardian`) | **NOT IMPLEMENTED** | Only in-process `SecurityMonitorService` exists inside `mynas.service` ([security-monitor.service.ts](file:///C:/private-nas/backend/src/security-monitor.service.ts)). If `mynas.service` crashes or stops, monitoring stops silently! | **High** — Main web app failure blinds monitoring. | Build standalone zero-dependency Node.js daemon `infrastructure/raspberry-pi/mynas-device-guardian.js` + `infrastructure/systemd/mynas-device-guardian.service` with live heartbeat & independent chained logs. |
| Deterministic, LLM-free rule engine (no external AI) | **IMPLEMENTED** | [security-monitor.service.ts](file:///C:/private-nas/backend/src/security-monitor.service.ts) uses purely deterministic local rules (`externalAiDataSharing: false`). | Low | Preserve strict zero-AI guarantee in both daemon and `DeviceGuardianService`. |
| Cryptographic device identity (Ed25519 public key) | **NOT IMPLEMENTED** | `trusted-devices.json` in [auth.service.ts](file:///C:/private-nas/backend/src/auth.service.ts#L604) currently hashes `userId|userAgent` — trivially spoofable by copying a `User-Agent` header! | **Critical** — Violates principle that IP/MAC/UA/name must NEVER prove device identity. | Implement true Ed25519 keypair device registry (`publicKeyPem`, `fingerprint = SHA-256(publicKeyPem)`) with signed cryptographic challenge-response pairing and login! |
| QR pairing challenge + Pending approval workflow | **NOT IMPLEMENTED** | [onboarding.service.ts](file:///C:/private-nas/backend/src/onboarding.service.ts#L86-L107) only generates static LAN/Remote URL QR; no challenge nonce, no `PENDING` device state, no owner approval queue. | **Critical** — Any device with credentials enters immediately without owner approval. | Implement `POST /api/guardian/pairing/challenge` → Ed25519 signed `POST /api/guardian/pairing/register` → `PENDING` state (zero file/admin access) → owner `approve`/`reject` → revocable device-bound tokens! |
| First-owner enrollment protection | **IMPLEMENTED** | [onboarding.service.ts](file:///C:/private-nas/backend/src/onboarding.service.ts#L121-L130) enforces single-use box sticker `claimCode` (SHA-256 hashed) + `claimed` lock. | Low | Bind first-owner claim to also optionally enroll the owner's primary cryptographic device so QR alone can never claim ownership. |
| Unknown device default-deny enforcement | **NOT IMPLEMENTED** | `AuthGuard` accepts any valid user JWT regardless of whether the device is approved. | **Critical** — LAN or Tailscale devices with leaked credentials are not blocked by device trust. | Enforce approved cryptographic device status (`status === 'APPROVED'`, non-expired, non-revoked) in `AuthGuard` & `DeviceGuardianService` (enforced by default via `MYNAS_REQUIRE_APPROVED_DEVICE=true` on appliances!). |
| Owner device lifecycle controls (Approve, Reject, Revoke, Rename, Permissions, Temp Expiry, Session Termination) | **PARTIALLY IMPLEMENTED** | Only basic `trust` / `remove` / `terminateSession` exist in [auth.controller.ts](file:///C:/private-nas/backend/src/auth.controller.ts). Missing `PENDING`/`REJECTED`/`REVOKED`/`EXPIRED` states, rename, per-device permissions, and temporary device expiry! | **High** | Build full Device Guardian registry + Web & Mobile approval controls with instant credential & refresh-token invalidation on revocation. |
| Local offline-queued security notifications | **PARTIALLY IMPLEMENTED** | Alerts computed dynamically on poll; no persisted offline notification queue with severity, action taken, and recommended response fields. | **Medium** | Persist structured notifications to `.nas-system/guardian-notifications.json` (`eventType`, `timestamp`, `deviceId`, `sourceAddress`, `severity`, `actionTaken`, `recommendedResponse`, `acknowledged`) so alerts survive internet outages and reboots! |
| Dedicated Device Guardian Dashboard (Web + Mobile) | **NOT IMPLEMENTED** | Only basic `#security` view on Web; **zero** security dashboard in Mobile App (`mobile/src/App.tsx`). | **High** | Build full `#guardian` Web dashboard + `🛡 Guardian` Mobile App tab with Emergency App Lock, Pending Approvals, Network/Tailscale Exposure, Storage Security, Events, MFA, and Signed Updates! |

---

## 2. Planned Verification Test Cases
1. Approved Ed25519 device completes challenge-response auth and reads files (`200`).
2. Unknown / unapproved device is denied (`403`) even over LAN or Tailscale headers.
3. Scanning QR alone grants zero access (`401`/`403`).
4. Newly paired device enters `PENDING` and receives zero access until owner approves (`403` before, `200` after).
5. Rejected device remains permanently blocked (`403`).
6. Revoked device immediately loses access on existing access token AND refresh token (`401`/`403`).
7. Expired temporary device immediately loses access (`403`).
8. Approved device whose IP address changes (Wi-Fi → 5G) still authenticates cleanly using its Ed25519 private key (`200`).
9. Non-owner (`FAMILY_USER` / `TEMPORARY_USER`) calling approve/reject/revoke gets `403`.
10. Independent `mynas-device-guardian.js` daemon runs outside `mynas.service`, writes valid heartbeat + SHA-256 chained event, and flags main app downtime!
