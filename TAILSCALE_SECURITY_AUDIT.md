# Tailscale & Network Security Audit (`TAILSCALE_SECURITY_AUDIT.md`)

**Audit Date:** 2026-12-15  
**Scope:** Tailscale integration scripts, listening ports, Funnel/Serve exposure, Tailscale SSH, firewall posture, and honest remote-connectivity architecture.

---

## 1. Control Audit Table

| Control | Status | Evidence & Affected Files | Technical Findings & Risks | Priority |
|---|---|---|---|---|
| Tailscale daemon status inspection | **NOT IMPLEMENTED** | No backend/guardian probe checks `tailscale status --json`. *(Live Pi daemon status **NEEDS VERIFICATION** on physical Pi 5.)* | Owner has no visibility in UI if Tailscale is up, down, or misconfigured. | **High** |
| Tailscale Serve (private tailnet HTTPS) | **IMPLEMENTED** | [enable-tailscale-serve.sh](file:///C:/private-nas/scripts/enable-tailscale-serve.sh#L19) runs `tailscale serve --bg --https=443 http://127.0.0.1:3000`. | Exposes MyNAS over HTTPS strictly to authenticated tailnet peers (not public internet). | Low |
| Tailscale Funnel disabled by default | **PARTIALLY IMPLEMENTED** | [enable-tailscale-serve.sh](file:///C:/private-nas/scripts/enable-tailscale-serve.sh) never turns on Funnel, **but** never verifies `tailscale funnel status` is OFF or alerts if someone later enables Funnel! | **High** — Accidental `tailscale funnel` exposes NAS admin & login publicly! | **High** |
| Tailscale SSH least-privilege | **PARTIALLY IMPLEMENTED (RISK)** | [setup-all-raspberry-pi.sh](file:///C:/private-nas/scripts/setup-all-raspberry-pi.sh#L108) runs `tailscale up --ssh` automatically! | **High** — Auto-enabling Tailscale SSH without explicit owner confirmation widens administrative shell exposure across the tailnet. Fix: change default to `tailscale up` (no `--ssh` unless owner explicitly enables it). | **High** |
| Do not automatically trust every device in tailnet | **PARTIALLY IMPLEMENTED** | Backend requires JWT auth (`AuthGuard`), **but** until Device Guardian enforces approved cryptographic devices (`MYNAS_REQUIRE_APPROVED_DEVICE=true`), any tailnet device with leaked user creds could log in. | **High** — Tailscale is connectivity only; Device Guardian must independently verify approved Ed25519 device identity! | **High** |
| Local LAN access independent of Tailscale | **IMPLEMENTED** | [main.ts](file:///C:/private-nas/backend/src/main.ts#L53), [mynasClient.ts](file:///C:/private-nas/mobile/src/api/mynasClient.ts#L73-L87) | MyNAS binds local HTTP port `3000` (`http://mynas.local:3000` / LAN IP) and continues working with zero internet or Tailscale outage. | Low |
| Firewall rules & listening ports audit | **NOT IMPLEMENTED / NEEDS VERIFICATION** | No UFW configuration script exists in `scripts/`; no live `ss -tulnp` / `ufw status` audit in dashboard. | **High** — Unnecessary ports or public SSH on the Pi OS are not automatically audited or restricted. | **High** |
| Tailscale ACLs, Subnet Routers, Exit Nodes, MFA | **NEEDS VERIFICATION** | Configured in the customer's Tailscale Admin Console (not local Pi files). | Document exact least-privilege Tailscale ACL JSON policy template & mandatory IdP MFA guidance for owners; detect active subnet routes/exit nodes in Device Guardian! | Medium |

---

## 2. Honest Remote Connection Architecture (No False Claims)

When a customer optionally enables **Tailscale** for remote access:
- **Local LAN Mode (No Tailscale):** Zero external dependency. Phones/laptops talk directly to `http://mynas.local:3000` on home Wi-Fi.
- **Tailscale Remote Mode:**
  1. **Control / Coordination Plane:** Tailscale's coordination servers (`controlplane.tailscale.com`) exchange public WireGuard keys and NAT traversal endpoints. **Therefore, Tailscale remote connectivity is NOT 100% independent of external infrastructure** — it depends on Tailscale's control plane for key discovery (though file traffic itself is end-to-end WireGuard encrypted between customer devices!).
  2. **Direct P2P Data Path:** Whenever UDP NAT hole-punching succeeds, traffic flows **directly** peer-to-peer between the phone and Raspberry Pi over WireGuard.
  3. **DERP Relay Fallback:** Behind strict carrier-grade NAT (mobile 4G/5G / corporate firewalls), WireGuard-encrypted packets relay through Tailscale's regional DERP servers (still WireGuard-encrypted, so DERP sees only metadata/timing, not plaintext files).
- **Security Boundary:** Even after a packet traverses WireGuard + Tailscale Serve TLS, **MyNAS treats Tailscale strictly as a transport pipe** — every API call MUST pass:
  1. **Device Guardian** approved Ed25519 device check,
  2. **Short-lived JWT + User Auth** (Argon2id + optional TOTP MFA), AND
  3. **Backend File/Folder Ownership & ACL Authorization**.

---

## 3. Network Exposure Matrix (Target Commercial Posture)

| Service / Port | Local Home LAN | Tailnet (Optional) | Public Internet | Notes |
|---|---|---|---|---|
| MyNAS HTTP (`3000/tcp`) | **Allowed** (LAN subnet only) | Via `127.0.0.1:3000` → Tailscale Serve `443/tcp` | **DENIED** | Never port-forward port `3000` on home router. |
| Tailscale Serve (`443/tcp` on `tailscale0`) | N/A | **Allowed** (HTTPS, tailnet peers only) | **DENIED** | Tailscale Funnel MUST remain **OFF** (`funnel=false`). |
| Setup Hotspot (`10.42.0.1:3000`) | **Temporary WPA2 AP only** | N/A | **DENIED** | Active ONLY when no network for >45s; requires physical box sticker PIN. |
| SSH (`22/tcp`) | **Owner-Controlled (Key-only recommended)** | Optional owner opt-in | **DENIED** | Disabled on WAN; never password-only root SSH. |
| PostgreSQL (`5432/tcp`, if enabled) | **DENIED** (`127.0.0.1` only) | **DENIED** | **DENIED** | Verified `127.0.0.1:5432:5432` in `docker-compose.yml`. |
| mDNS / Avahi (`5353/udp`) | **Allowed** (`mynas.local`) | N/A | **DENIED** | LAN-local multicast only. |
