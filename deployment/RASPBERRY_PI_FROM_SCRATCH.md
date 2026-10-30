# MyNAS Raspberry Pi From-Scratch Installation Guide

This is the operator guide for installing the current MyNAS repository on a new Raspberry Pi and testing it on a local network.

## 1. What This Guide Installs

The current supported Pi deployment provides:

- A NestJS backend and static web UI on port `3000`.
- Local username/password authentication and role checks.
- File upload, download, folders, favorites, trash, sharing, quotas, and basic backup metadata flows.
- Customer files under a configured data root.
- A systemd service that starts the application after boot.
- Optional PostgreSQL connectivity and committed schema migrations, while application metadata remains in JSON compatibility storage for now.

This guide does not claim that the following are complete:

- Full PostgreSQL runtime repository migration.
- Automatic disk formatting, mounting, reconnect, or SMART monitoring.
- Background media workers, indexing workers, or scanner services.
- Internet exposure, TLS termination, or a remote gateway.
- Native iOS/Android client, camera backup, or sync engine.

Do not port-forward the Pi or expose this build directly to the Internet.

## 2. Recommended Hardware

### Minimum practical setup

- Raspberry Pi 5, 4 GB RAM or more.
- 64-bit Raspberry Pi OS Lite or another supported 64-bit Debian-based OS.
- 32 GB or larger high-endurance microSD card for the operating system, or an NVMe system disk.
- External USB 3 HDD or SSD for customer files.
- Reliable USB-C power supply suitable for the Pi model.
- Ethernet cable for the first installation.
- Separate backup disk or backup destination for anything important.

### Why two disks matter

Keep the operating system, application, logs, and PostgreSQL data on system storage. Keep customer files on the external data disk. A system-disk failure should not automatically destroy customer files.

A temporary directory on the system disk is acceptable for software testing, but it is not a NAS deployment and must not be used for irreplaceable data.

## 3. Prepare Raspberry Pi OS

Use Raspberry Pi Imager on another computer:

1. Select Raspberry Pi OS Lite (64-bit).
2. Configure a hostname such as `mynas`.
3. Create a non-default Linux user.
4. Enable SSH.
5. Configure Wi-Fi only if Ethernet is unavailable.
6. Write the image to the system microSD/NVMe disk.
7. Boot the Pi and connect it to the LAN.

Find the Pi address from the router or local network scan, then connect:

```bash
ssh <pi-user>@<pi-ip-address>
```

Update the operating system:

```bash
sudo apt update
sudo apt full-upgrade -y
sudo reboot
```

Reconnect after the reboot and confirm the architecture:

```bash
uname -m
cat /etc/os-release
```

Expected architecture is `aarch64` or another 64-bit ARM architecture. Do not continue with a 32-bit OS for this deployment.

## 4. Install Operating-System Dependencies

```bash
sudo apt update
sudo apt install -y \
  git curl ca-certificates build-essential python3 pkg-config \
  openssl ffmpeg rsync smartmontools util-linux e2fsprogs
```

Install Node.js 22 LTS for ARM64 using a trusted distribution. For a Debian/Raspberry Pi OS system, NodeSource can be used:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

Verify the toolchain:

```bash
node --version
npm --version
npm config get arch
```

Node must report version 22.x. `argon2` and `sharp` contain native components, so the compiler, Python, and network access are intentionally installed before `npm ci`.

## 5. Prepare the Customer Data Disk

### 5.1 Inspect first

Connect the external disk and inspect it:

```bash
lsblk -o NAME,PATH,SIZE,FSTYPE,LABEL,UUID,MOUNTPOINTS,MODEL,SERIAL
sudo blkid
```

Identify the correct partition by size, model, and serial. Never assume that `/dev/sda1` is the correct disk. The commands below can destroy data if pointed at the wrong device.

### 5.2 Existing disk with data

If the disk already contains data, do not format it. Mount it according to its existing filesystem and make sure the filesystem supports the required ownership and permissions. Confirm the UUID:

```bash
sudo mkdir -p /mnt/mynas-data
sudo mount /dev/<confirmed-partition> /mnt/mynas-data
findmnt /mnt/mynas-data
sudo blkid /dev/<confirmed-partition>
```

### 5.3 New empty disk

Only after confirming that the disk is empty and disposable, format the intended partition. The following example uses ext4:

```bash
sudo mkfs.ext4 -L MYNAS_DATA /dev/<confirmed-partition>
```

Create the mount point and retrieve the UUID:

```bash
sudo mkdir -p /mnt/mynas-data
sudo blkid /dev/<confirmed-partition>
```

Add a UUID-based entry to `/etc/fstab`:

```text
UUID=<confirmed-uuid> /mnt/mynas-data ext4 defaults,noatime,nofail,x-systemd.device-timeout=30 0 2
```

Test it:

```bash
sudo mount -a
findmnt /mnt/mynas-data
sudo touch /mnt/mynas-data/.write-test
sudo rm /mnt/mynas-data/.write-test
```

The `nofail` option prevents a missing external disk from blocking the entire operating system boot. It does not make the application safe to run without the disk; verify the mount before starting MyNAS.

## 6. Development Mode Without an External Disk

If the current computer or test Pi cannot access external devices, use a directory on the system disk only for a temporary functional test:

```bash
sudo mkdir -p /var/lib/mynas-test-data
sudo chown -R "$USER":"$USER" /var/lib/mynas-test-data
```

Set this as `MYNAS_DATA_ROOT` during the install. This validates login, UI, API, and file flows, but it does not validate disk capacity, removable-disk behavior, filesystem recovery, or data separation. Do not use it for production files.

## 7. Obtain the Repository

Clone the repository into a source directory. Keep the source directory separate from the runtime installation directory because the installer copies only the required backend and frontend files:

```bash
cd ~
git clone <REPOSITORY_URL> mynas-source
cd ~/mynas-source
git status
```

If the repository is transferred without Git, copy the complete project directory to the Pi with `rsync` or an equivalent secure file-transfer method. The project must include `backend/package-lock.json`, `backend/prisma`, `frontend/web`, `scripts`, and `infrastructure`.

## 8. Run the Installer

The installer must run as root and requires an existing data root. For a real external disk:

```bash
cd ~/mynas-source
sudo env \
  MYNAS_INSTALL_ROOT=/opt/mynas \
  MYNAS_DATA_ROOT=/mnt/mynas-data \
  bash scripts/install-raspberry-pi.sh
```

For temporary system-disk testing:

```bash
cd ~/mynas-source
sudo env \
  MYNAS_INSTALL_ROOT=/opt/mynas \
  MYNAS_DATA_ROOT=/var/lib/mynas-test-data \
  MYNAS_ALLOW_UNMOUNTED_DATA_ROOT=true \
  bash scripts/install-raspberry-pi.sh
```

The installer now refuses to create or use an unmounted data root by default. The override above is only for disposable tests; production config enables `MYNAS_REQUIRE_MOUNTED_STORAGE=true` and systemd also requires `/mnt/mynas-data` to be a mount point.

The installer:

1. Creates the restricted `mynas` Linux service account.
2. Copies backend and frontend files to `/opt/mynas`.
3. Installs ARM64 Node dependencies and generates the Prisma client required by the application runtime.
4. Builds the NestJS application.
5. Installs the LUKS helper and restricted sudoers entry.
6. Creates `/etc/mynas/mynas.env` if it does not already exist.
7. Installs and enables the systemd service.

The installer prompts for the initial administrator username and password. Use a unique password of at least 12 characters. The password is written to the protected environment file only on first installation. Re-running the installer requires the same install, data, and backup paths recorded in `/etc/mynas/mynas.env`; it stops rather than silently changing the service paths.

Full-content backups are optional. To enable them, mount a separate disk at `/mnt/mynas-backups`, then grant the service account access:

```bash
sudo chown mynas:mynas /mnt/mynas-backups
sudo chmod 0750 /mnt/mynas-backups
```

The service will not treat an unmounted directory as a backup destination in enforced appliance mode.

## 9. Review Runtime Configuration

Inspect the protected environment file:

```bash
sudo systemctl cat mynas
sudo sed -n '1,200p' /etc/mynas/mynas.env
sudo stat /etc/mynas/mynas.env
```

The important values are:

```dotenv
NODE_ENV=production
PORT=3000
MYNAS_DATA_ROOT=/mnt/mynas-data
MYNAS_WEB_ROOT=/opt/mynas/frontend/web
JWT_SECRET=<at-least-32-character-random-secret>
MYNAS_STORAGE_MASTER_KEY=<random-storage-vault-key>
MYNAS_STORAGE_UNLOCK_ENABLED=false
MYNAS_INITIAL_ADMIN_USERNAME=<initial-admin>
MYNAS_INITIAL_ADMIN_PASSWORD=<initial-password>
MYNAS_DATABASE_REQUIRED=false
```

The installer generates secrets with OpenSSL. Do not commit this file, paste it into chat, or reuse its secrets on another appliance.

The web app is same-origin, so CORS can remain unset for the standard deployment. Do not use `*`. For Tailscale Serve, set `MYNAS_PUBLIC_URL` in the protected environment file to the exact HTTPS URL shown by `tailscale serve status`; generated share links will use that URL. Restart MyNAS after changing it.

## 10. Start and Verify the Service

```bash
sudo systemctl daemon-reload
sudo systemctl enable mynas
sudo systemctl restart mynas
sudo systemctl --no-pager --full status mynas
```

Read recent logs:

```bash
sudo journalctl -u mynas -n 100 --no-pager
```

Check the local API from the Pi:

```bash
curl --fail http://127.0.0.1:3000/api/health
curl --fail -I http://127.0.0.1:3000/
```

From another computer on the same LAN, open:

```text
http://<pi-ip-address>:3000
```

Do not use HTTPS yet unless a TLS reverse proxy has been configured. Do not expose port `3000` through router port forwarding.

## 11. First Browser Login

1. Open the LAN URL.
2. Sign in with the initial administrator account.
3. Change the initial password if the UI requests first-login setup.
4. Create a normal family user from the administrator area.
5. Upload a small text file.
6. Download it and verify the contents.
7. Test rename, favorite, trash, restore, and permanent delete.
8. Confirm the file appears beneath the configured data root.

Check storage ownership if an upload fails:

```bash
sudo find /mnt/mynas-data -maxdepth 2 -printf '%M %u:%g %p\n' | head -50
```

The service user must be able to write the data root:

```bash
sudo -u mynas test -w /mnt/mynas-data && echo writable
```

## 12. PostgreSQL Status on the Current Build

PostgreSQL is optional for the current compatibility deployment. The application still stores active authentication and NAS metadata in JSON files. `DATABASE_URL` and the Prisma schema are present for the ongoing migration, but setting `MYNAS_DATABASE_REQUIRED=true` before all repositories are migrated will make startup/health checks fail when PostgreSQL is unavailable.

If you want to prepare PostgreSQL on the Pi:

```bash
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql
sudo -u postgres psql -c 'SELECT version();'
```

Do not treat a successful PostgreSQL connection as proof that the application has fully migrated to PostgreSQL. Keep:

```dotenv
MYNAS_DATABASE_REQUIRED=false
```

until runtime repository migration and data migration are complete.

## 13. Storage Security Features

The current storage security APIs can inspect Linux block devices and store encrypted drive credentials in the local system area. Automatic mount/reconnect and SMART monitoring are not complete.

Keep automatic unlock disabled initially:

```dotenv
MYNAS_STORAGE_UNLOCK_ENABLED=false
```

Only enable it after reviewing the helper, sudoers rule, threat model, and physical security of the appliance. Never place a raw drive password in a shell command or source file.

## 14. Updating the Application

Back up the system metadata and customer data before updating. Then:

```bash
sudo systemctl stop mynas
sudo cp -a /etc/mynas/mynas.env /etc/mynas/mynas.env.backup
cd ~/mynas-source
git pull --ff-only
sudo env \
  MYNAS_INSTALL_ROOT=/opt/mynas \
  MYNAS_DATA_ROOT=/mnt/mynas-data \
  bash scripts/install-raspberry-pi.sh
sudo systemctl status mynas
```

Do not delete `/mnt/mynas-data/.nas-system` during an update. It contains application state, audit data, and compatibility indexes used by the current runtime.

## 15. Troubleshooting

### `Node.js 22 LTS is required`

Install Node 22 and verify `node --version`. Do not rely on the older Node version from a default OS repository.

### `npm ci` fails for `argon2` or `sharp`

Confirm that the OS is 64-bit, internet access works, and the build dependencies are installed:

```bash
uname -m
sudo apt install -y build-essential python3 pkg-config
```

Review the native package error before retrying. Do not copy `node_modules` from Windows to the Pi.

### The service exits immediately

```bash
sudo journalctl -u mynas -n 200 --no-pager
sudo systemctl cat mynas
```

Common causes are a missing `JWT_SECRET`, an invalid data-root path, a missing frontend directory, or an environment file with incorrect permissions or syntax.

### The service starts but uploads fail

Confirm the disk is mounted and writable by `mynas`:

```bash
findmnt /mnt/mynas-data
sudo -u mynas test -w /mnt/mynas-data && echo writable
```

Do not simply run the service as root to bypass a permissions problem.

### The browser cannot connect

Check the Pi address and listener:

```bash
hostname -I
sudo ss -ltnp | grep ':3000'
curl --fail http://127.0.0.1:3000/api/health
```

If local curl works but another computer cannot connect, inspect the LAN, firewall, Wi-Fi isolation, and router client isolation settings.

### The external disk is missing after reboot

```bash
lsblk -f
findmnt /mnt/mynas-data
sudo mount -a
sudo systemctl restart mynas
```

The application does not yet remount or recover an unmounted disk automatically.

## 16. Acceptance Checklist

Mark each item only after performing it on the target Pi:

- [ ] 64-bit OS confirmed.
- [ ] Node 22 confirmed.
- [ ] External disk UUID recorded.
- [ ] Disk mounted by UUID through `/etc/fstab`.
- [ ] Data root is writable by `mynas`.
- [ ] Installer completed without errors.
- [ ] Environment file has protected permissions.
- [ ] systemd service starts after reboot.
- [ ] Local health endpoint returns success.
- [ ] Browser opens from another LAN device.
- [ ] Administrator login works.
- [ ] Small upload/download works.
- [ ] Trash and restore work.
- [ ] No router port forwarding is configured.
- [ ] Backup destination and recovery procedure are documented.

## 17. Testing the UI Before Pi Hardware Is Available

Yes. The web UI can be tested independently on the development computer because the backend serves static files from `frontend/web`.

For a realistic UI test, run the backend locally and open the browser at `http://127.0.0.1:3000`. This exercises both the browser UI and the local API. Use a temporary `MYNAS_DATA_ROOT` so test files do not mix with real data.

For layout-only testing, the HTML/CSS/JavaScript can also be served by a simple static server, but login, uploads, quotas, sharing, and other API-backed screens will not work without the backend.

The recommended order is:

1. Test responsive layout and navigation locally in the browser.
2. Test UI actions against the local JSON-compatible backend.
3. Install on a Pi and repeat the same browser flows over the LAN.
4. Test external-disk behavior and reboot recovery on the Pi.
5. Test production hardening only after TLS, backups, database migration, workers, and remote access are implemented.
