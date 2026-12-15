# MyNAS Repeatable Security & Penetration Test Plan (`SECURITY_TEST_PLAN.md`)

**Date:** 2026-12-15  
**Purpose:** Repeatable automated and manual verification suite for pre-release testing and safe penetration testing on Raspberry Pi 5. **Never run destructive tests on real customer data — always use disposable test accounts and test files.**

---

## 1. Automated Backend Security Test Suites (`npm --prefix backend test`)

| Suite File | Focus Area |
|---|---|
| `src/device-guardian.spec.ts` *(New)* | Ed25519 QR pairing challenge-response, unknown-device default-deny (`MYNAS_REQUIRE_APPROVED_DEVICE=true`), Pending/Approved/Rejected/Revoked/Expired temporary devices, IP-change resilience, Tailscale unapproved-device blocking, Refresh-Token rotation + reuse theft detection, RFC 6238 TOTP MFA enforcement, Ed25519 Signed Software Updates + rollback, Independent Device Guardian daemon execution, Offline notification queueing, Emergency App Lock, Zero secrets in logs. |
| `src/security-audit.spec.ts` | Stream-ticket token confusion block (V-01), Vault PIN current-PIN/lockout/Forgot-PIN recovery (V-02), Privacy-scoped notifications (V-03), SVG XSS sanitization (V-04), DriveLockGuard full coverage (V-05), Active session termination (V-07), Automated IP spraying block + manual override + SHA-256 audit chain (V-08), Incremental scheduled backups & non-destructive restore guard & personal data takeout (V-10/4.15/5.9). |
| `src/nas.integration.spec.ts` | Full multi-user RBAC, private folder isolation, public/family shares, expiry/revocation, resumable chunks, dual-mirror recovery, per-user AES-256-GCM vault online & offline decryption, Contacts `.vcf`, Family Shared Album, ZIP downloads. |
| `src/auth.service.spec.ts` | Argon2id password change & immediate `sessionVersion` session invalidation. |
| `src/user-vault.service.spec.ts` | AES-256-GCM chunked crypto, AAD chunk-order tamper detection, offline decryption bit-for-bit match. |
| `src/recovery.service.spec.ts` | Dual-resident SHA-256 recovery mirror sync, tamper detection, burned-Pi rebuild + orphan adoption. |
| `src/wifi.service.spec.ts` | Neighbor-isolated Wi-Fi setup claim PIN enforcement & post-claim permanent lock. |
| `src/nas.service.spec.ts` | Path traversal, upload staging, malware quarantine, backup verification. |

---

## 2. Live Raspberry Pi 5 Manual & Penetration Test Checklist (Once Hardware Connected)

### A. Network & Tailscale Exposure Verification
1. Run `sudo bash scripts/security-health-check.sh` — confirm only expected ports are listening (`ss -tulnp`).
2. Confirm `tailscale funnel status` shows **Funnel OFF** (no public internet exposure).
3. From a **second unapproved device on the same home Wi-Fi AND same Tailscale tailnet**, attempt `GET /api/files` and `POST /api/auth/login` → verify **HTTP 403 Device Not Approved** when `MYNAS_REQUIRE_APPROVED_DEVICE=true`, and verify an alert appears immediately in Owner's **Device Guardian** dashboard!
4. Disconnect internet/Tailscale on Pi → verify local LAN access (`http://mynas.local:3000`) continues working and Guardian notifications queue locally!

### B. External HDD / SSD Reliability & Physical Security Verification
1. Boot Pi with SSD/HDD attached → confirm `mountpoint /mnt/mynas-data` succeeds by UUID and `mynas.service` + `mynas-device-guardian.service` are both `active (running)`.
2. Unplug test HDD cleanly after Safe Eject → verify `/api/health` degrades to `storageState: disconnected` and writes return `503` (never writing to SD card!).
3. Plug test HDD into a Windows/Mac laptop → verify `.mynasvault` files show ciphertext header `MYNASV01` (unreadable without that user's personal password), and `OPEN_MY_FILES_OFFLINE.html` decrypts cleanly ONLY with the owner's password!
4. Simulate main app stop (`sudo systemctl stop mynas`) → confirm `mynas-device-guardian.service` **stays running**, logs `guardian.main_app_unreachable` to the chained log, and queues a `critical` notification!

### C. Application Penetration Testing (Authorized Local Testing Only)
1. **IDOR / Broken Object Level Authorization:** Sign in as User B, attempt `GET /api/files/<UserA_File_ID>/download`, `PATCH`, `DELETE`, `POST /api/family-album/add` → verify `403`.
2. **Token Replay & Confusion:** Capture a media `?ticket=` URL and send as `Authorization: Bearer <ticket>` → verify `401`. Capture a rotated refresh token and replay it → verify `401` + entire token family revoked + `critical` Guardian alert!
3. **Path Traversal & Active Upload XSS:** Upload `../../etc/passwd` (filename) and `<svg onload=alert(1)>` → verify sanitized/blocked (`400`/`text/plain` + `sandbox` CSP).
4. **Brute Force:** Send 10 failed logins from a test IP → verify `429` auto-block + Guardian alert + Owner manual unblock restores access!
