# Network Access Validation

Assumed Raspberry Pi address: `192.168.1.100`.

| Consumer | Current URL / Status | Evidence |
|---|---|---|
| Laptop browser | `http://192.168.1.100:3000` | Nest serves static web files. |
| Mobile browser on LAN | `http://192.168.1.100:3000` | Same responsive web UI; no native mobile app. |
| Backend API | `http://192.168.1.100:3000/api` | Global API prefix in `backend/src/main.ts`. |
| Health check | `http://192.168.1.100:3000/api/health` | Public health controller route. |
| Admin UI | No separate URL; sign in through web UI | Static web and API share port 3000. |
| Swagger/OpenAPI | Not available | No Swagger dependency/configuration. |
| Metrics | Not available | No metrics route/library. |
| Native mobile application | Not available | `mobile/` is empty. |
| Remote Internet URL | Not available | No deployed tunnel/gateway/TLS routing. |

For private remote browser use, configure Tailscale Serve HTTPS as described in [REMOTE_ACCESS_AND_UI_TESTING.md](REMOTE_ACCESS_AND_UI_TESTING.md). Approved clients must join the tailnet. This does not provide a public MyNAS gateway or public family login service. Do not expose port `3000` with router port forwarding.

For LAN access, allow only trusted subnet traffic to TCP `3000`; do not expose it through router port forwarding. Current static files and API are HTTP only. Add TLS/reverse proxy before any broader use.

## Local Discovery

`mynas.local` is documented, but the repository does not configure Avahi/mDNS. Use the Pi IP unless you independently configure local DNS/mDNS.