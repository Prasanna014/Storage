# Remote Access and UI Testing

## Private Remote Access

The current MyNAS service listens on HTTP port `3000` and does not yet include a production TLS reverse proxy or remote gateway. Do not expose port `3000` with router port forwarding.

### Recommended first option: Tailscale private HTTPS access

Tailscale creates an encrypted private network between approved devices. It avoids opening an inbound router port. The helper in `scripts/enable-tailscale-serve.sh` publishes MyNAS over Tailscale's HTTPS Serve endpoint only to authenticated tailnet devices.

#### Install on the Raspberry Pi

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh
```

Complete the browser authentication shown by `tailscale up`, enable HTTPS Serve, then display the Pi address and Serve URL:

```bash
tailscale ip -4
sudo bash scripts/enable-tailscale-serve.sh
tailscale serve status
```

Copy the HTTPS URL shown by `tailscale serve status` into `MYNAS_PUBLIC_URL` in `/etc/mynas/mynas.env`, then restart the service. This ensures generated share links point to the HTTPS hostname rather than the backend's internal HTTP connection.

#### Install on your laptop or phone

1. Install the Tailscale client from the official Tailscale download page.
2. Sign in to the same tailnet account.
3. Confirm that the Pi appears as an approved device.
4. Open the HTTPS hostname shown by `tailscale serve status` in the browser.

The API is available on the same HTTPS Serve hostname under `/api`. Restrict tailnet membership to trusted people and enable device approval or access-control rules before sharing the service with family members.

Tailscale Serve terminates HTTPS for approved tailnet clients and proxies to the local HTTP-only MyNAS process. Keep tailnet membership restricted, approve devices, use strong account passwords, and do not share administrator credentials. This is private remote access, not a public customer-account gateway; every client must be enrolled in the tailnet.

### Alternative: Cloudflare Tunnel

A Cloudflare Tunnel can publish the service without opening a router port, but it requires a Cloudflare account, a domain, DNS configuration, and an access policy. Use it only after placing a TLS-aware proxy or access layer in front of the application. Do not publish the raw unauthenticated service directly.

A production tunnel should include:

- HTTPS at the public hostname.
- Identity-aware access policy or an equivalent second access layer.
- No direct router port forwarding.
- Restricted origin connectivity to the Pi.
- Logs and a documented emergency disconnect procedure.

### Not supported safely yet

Do not use these approaches with the current build:

- Router port forwarding of TCP `3000`.
- Dynamic DNS pointing directly at the Pi.
- Sharing the Pi's public IP and HTTP URL.
- Running the API with `CORS_ORIGIN=*` for convenience.
- Exposing PostgreSQL port `5432`.

The project still needs a real remote gateway, TLS deployment, rate-limit review, production database migration, and broader security testing before direct public-cloud use.

## UI Testing Now

### Mode A: Visual-only UI test

This tests HTML, CSS, responsive layout, navigation markup, and static interactions. API-backed content such as login, files, users, quotas, and sharing will not work.

From the repository root, run a static server if Node.js is installed:

```powershell
npx --yes serve frontend/web -l 4173
```

Open:

```text
http://127.0.0.1:4173
```

To test mobile layout, use browser developer tools and select a phone viewport. Check login layout, sidebar collapse, tables, cards, dialogs, and long filenames at narrow widths.

### Mode B: Full local UI-flow test

This is the recommended mode. It tests the real browser UI against the local API without a Raspberry Pi or external disk.

From PowerShell at the repository root:

```powershell
$env:PORT='3100'
$env:JWT_SECRET='local-ui-test-secret-at-least-32-characters'
$env:MYNAS_DATA_ROOT='C:\private-nas\.tmp-ui-data'
$env:MYNAS_INITIAL_ADMIN_USERNAME='ui-admin'
$env:MYNAS_INITIAL_ADMIN_PASSWORD='UiTestPassword!123'
$env:MYNAS_WEB_ROOT='C:\private-nas\frontend\web'
node backend\dist\main.js
```

If `backend\dist\main.js` does not exist or is stale, build first from the backend directory:

```powershell
Set-Location C:\private-nas\backend
npm ci
npm run build
```

Then start the server from the repository root using the command above. Open:

```text
http://127.0.0.1:3100
```

Sign in with:

```text
Username: ui-admin
Password: UiTestPassword!123
```

Use a disposable data root for this test. Do not point `MYNAS_DATA_ROOT` at real customer files.

### Functional UI checklist

1. Sign in and confirm the dashboard loads.
2. Open Files and upload a small text or image file.
3. Download the file and verify it opens.
4. Rename the file.
5. Favorite it and open Favorites.
6. Move it to Trash, restore it, then permanently delete it.
7. Create a folder and upload into that folder.
8. As an administrator, create a temporary user.
9. Test quota and user-management screens.
10. Open Storage and Device Health; Linux-only device discovery may report unavailable on Windows.
11. Open Activity Logs and Security Dashboard.
12. Sign out and confirm protected views require authentication again.

### What can be tested without a backend

- Page composition and responsive layout.
- Navigation links and hash routes.
- Menu/sidebar behavior.
- Dialog appearance.
- Form labels, spacing, focus states, and error layout.
- Empty states and overflow behavior.

### What requires the backend

- Login and logout.
- API authorization and roles.
- Uploads and downloads.
- Files, folders, trash, favorites, sharing, and quotas.
- User management and password setup.
- Security and storage dashboards.

### What requires a Raspberry Pi

- Linux block-device discovery.
- External HDD/SSD mounting and UUID behavior.
- LUKS unlock helper and restricted sudoers operation.
- Reboot and disk-loss recovery.
- LAN access from a separate device.
- Tailscale connectivity from outside the home network.

## Recommended Testing Order

1. Run visual-only UI tests on the development computer.
2. Run full local UI-flow tests with a disposable JSON data root.
3. Install the same build on the Pi and repeat the browser checklist over LAN.
4. Add Tailscale and repeat the checklist from a different network, such as phone mobile data.
5. Only after TLS, remote gateway, backups, and security review are complete, consider broader remote access.
