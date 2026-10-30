# MyNAS Raspberry Pi: From HDMI First Boot to Web Access

This guide installs the current MyNAS web/API prototype on Raspberry Pi OS and takes you from connecting a monitor to testing the web UI on your home network. It also covers optional private HTTPS access through Tailscale.

This is not a public cloud service. Authentication and file metadata currently use local JSON files, not PostgreSQL. Do not port-forward the Pi or expose TCP port 3000 to the Internet. Android/iOS applications, automatic phone backup, automatic disk mounting, media workers, and a public MyNAS gateway are not included.

## What You Need

- Raspberry Pi 5 recommended, 4 GB RAM or more.
- Power supply suitable for the Pi model.
- HDMI cable/adapter for your model (Pi 5 uses micro-HDMI), monitor/TV, and keyboard.
- Separate system microSD/NVMe drive with Raspberry Pi OS Lite 64-bit or Desktop 64-bit.
- External USB HDD/SSD dedicated to MyNAS customer data.
- Ethernet cable recommended for setup; Wi-Fi is also supported.
- Another computer/phone on the same LAN for browser testing.
- Optional second disk for local full-content backups.
- Internet access during installation.

Keep the OS disk separate from customer storage. A second local backup disk does not protect against theft, fire, or damage to both disks; keep another off-device backup for important files.

## 1. Connect the Pi and Install Raspberry Pi OS

1. With the Pi powered off, connect the monitor to HDMI, attach a keyboard, connect Ethernet if available, and insert the system microSD/NVMe drive. Do not format the customer HDD.
2. On another computer, install Raspberry Pi Imager from the official Raspberry Pi website.
3. Select Raspberry Pi OS Lite (64-bit), or Desktop (64-bit) if you want a graphical desktop. Select the system drive, not the customer HDD.
4. In Imager customization, set a unique hostname such as `mynas`, create a non-default Linux user and strong password, set locale/time zone, configure Wi-Fi if needed, and enable SSH if desired.
5. Write the image, safely eject the system drive, put it in the Pi, and connect power.
6. Complete first-boot prompts and sign in on the attached screen. With Lite, you will see a text login. HDMI is for initial setup and maintenance; the MyNAS interface is opened in another device's browser later.

Confirm 64-bit OS and update it:

```bash
uname -m
cat /etc/os-release
sudo apt update
sudo apt full-upgrade -y
sudo reboot
```

After reboot, sign in again. For SSH administration, get the Pi address with `hostname -I`, then connect from another computer:

```bash
ssh <linux-user>@<pi-ip-address>
```

## 2. Install System Packages and Node.js 22

```bash
sudo apt update
sudo apt install -y \
  git curl ca-certificates build-essential python3 pkg-config \
  openssl ffmpeg util-linux e2fsprogs smartmontools
```

Install Node.js 22 LTS for ARM64 from the official Node.js distribution or a trusted Debian-compatible package source. Example using NodeSource:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node --version
npm --version
dpkg --print-architecture
```

Node should be 22.x and Debian architecture should be `arm64`. `argon2` and `sharp` include native code; compilers, Python, pkg-config, and network access may be needed when npm cannot use a compatible prebuilt ARM64 package. FFmpeg is installed, but video processing/streaming workers are not implemented.

PostgreSQL is not required for this prototype. The repository has a Prisma schema, but runtime authentication and NAS metadata remain in JSON compatibility storage. Installing PostgreSQL does not migrate those stores.

## 3. Connect and Mount the Customer Data Disk

Connect the external disk to a USB 3 port. Use a powered enclosure/hub if the drive is unstable or needs more power than the Pi can provide. Identify it by model, serial, and capacity:

```bash
lsblk -o NAME,PATH,SIZE,FSTYPE,LABEL,UUID,MOUNTPOINTS,MODEL,SERIAL
sudo blkid
```

Never assume the drive is `/dev/sda1`; device names can change. Do not run `mkfs` on a disk with files you need.

The supported first-install path is a dedicated MyNAS disk. The current app does not safely import/index arbitrary files already on a disk. Keep existing files backed up and separate until a migration/import workflow exists.

### New, empty, dedicated disk only

Only after positively confirming the selected partition is empty and disposable, format it as ext4. This permanently erases the selected partition:

```bash
sudo mkfs.ext4 -L MYNAS_DATA /dev/<confirmed-partition>
```

Get its UUID and prepare the mount path:

```bash
sudo blkid /dev/<confirmed-partition>
sudo mkdir -p /mnt/mynas-data
```

Add a UUID entry to `/etc/fstab`, replacing `<confirmed-uuid>` with the UUID from `blkid`:

```text
UUID=<confirmed-uuid> /mnt/mynas-data ext4 defaults,noatime,nofail,x-systemd.device-timeout=30 0 2
```

Mount and verify it is an actual mount point:

```bash
sudo mount -a
findmnt /mnt/mynas-data
mountpoint /mnt/mynas-data
```

Do not continue until `mountpoint` confirms `/mnt/mynas-data` is mounted. The production installer and service refuse to initialize against an ordinary directory.

## 4. Get the MyNAS Source

Clone using your actual repository URL; `<YOUR_REPOSITORY_URL>` is a placeholder:

```bash
cd ~
git clone <YOUR_REPOSITORY_URL> mynas-source
cd ~/mynas-source
test -f scripts/install-raspberry-pi.sh
test -f backend/package-lock.json
test -f frontend/web/index.html
```

For a private repository, authenticate with your normal secure Git method. Do not put access tokens in the URL or shell history. Alternatively, copy the complete source tree securely, retaining `backend`, `frontend`, `scripts`, and `infrastructure`.

## 5. Install MyNAS

Run the installer as root through `sudo`; keep the source directory owned by your normal Linux account. It creates the restricted `mynas` service user, installs ARM64 dependencies, generates Prisma client artifacts, builds the API, writes protected runtime configuration, renders systemd paths, and enables the service.

```bash
cd ~/mynas-source
sudo env \
  MYNAS_INSTALL_ROOT=/opt/mynas \
  MYNAS_DATA_ROOT=/mnt/mynas-data \
  MYNAS_BACKUP_ROOT=/mnt/mynas-backups \
  bash scripts/install-raspberry-pi.sh
```

The installer prompts for a MyNAS administrator username and password. Use a username of 3-64 letters/numbers/dots/underscores/hyphens and a unique password of at least 12 characters. Protect the Pi Linux account and `/etc/mynas/mynas.env`; never share that file.

The install can take several minutes while npm downloads and builds ARM64 dependencies. Do not run MyNAS as root to bypass errors. If installation fails, see Troubleshooting.

### Custom paths and updates

If changing `MYNAS_INSTALL_ROOT`, `MYNAS_DATA_ROOT`, or `MYNAS_BACKUP_ROOT`, pass the same values on every installer update. The installer stops if the existing protected environment file disagrees. Do not edit the installed systemd unit by hand; it is rendered from the source template.

### Disposable test without an external disk

Only for throwaway testing on the OS disk; never store important files here:

```bash
sudo mkdir -p /var/lib/mynas-test-data
sudo chown "$USER":"$USER" /var/lib/mynas-test-data
cd ~/mynas-source
sudo env \
  MYNAS_INSTALL_ROOT=/opt/mynas \
  MYNAS_DATA_ROOT=/var/lib/mynas-test-data \
  MYNAS_BACKUP_ROOT=/var/lib/mynas-test-backups \
  MYNAS_ALLOW_UNMOUNTED_DATA_ROOT=true \
  bash scripts/install-raspberry-pi.sh
```

## 6. Check the Service and Open the Web UI

```bash
sudo systemctl status mynas --no-pager
sudo journalctl -u mynas -n 100 --no-pager
curl --fail http://127.0.0.1:3000/api/health
hostname -I
```

From another laptop/phone on the same trusted home LAN, open `http://<pi-ip-address>:3000`, then sign in with the MyNAS admin credentials entered during installation. Create a family user and test first with a disposable text file: upload, download, rename, favorite, trash, restore, and permanently delete. Confirm it appears under `/mnt/mynas-data` before adding real files.

The LAN service uses HTTP. Keep it on a trusted network. Do not configure router port forwarding for port 3000.

## 7. Optional Separate Backup Disk

Full-content local backups are optional. If using a second disk, identify it independently, mount it by UUID at `/mnt/mynas-backups`, and confirm it is separate from the customer data disk. For a dedicated ext4 backup disk:

```bash
sudo mkdir -p /mnt/mynas-backups
sudo blkid /dev/<confirmed-backup-partition>
```

Add a separate UUID line to `/etc/fstab`:

```text
UUID=<confirmed-backup-uuid> /mnt/mynas-backups ext4 defaults,noatime,nofail,x-systemd.device-timeout=30 0 2
```

Then mount it and grant the service account access:

```bash
sudo mount -a
mountpoint /mnt/mynas-backups
sudo chown mynas:mynas /mnt/mynas-backups
sudo chmod 0750 /mnt/mynas-backups
```

Snapshots copy data and metadata and can verify checksums. A restore procedure and off-site backup service are not yet provided. Test recovery manually before relying on these snapshots.

## 8. Optional Private HTTPS Access with Tailscale

Tailscale access requires each approved device to join your private tailnet; this is not a public MyNAS login/gateway service.

On the Pi:

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up --ssh
tailscale ip -4
sudo bash ~/mynas-source/scripts/enable-tailscale-serve.sh
tailscale serve status
```

Complete the sign-in flow. Copy the HTTPS hostname printed by `tailscale serve status`, then set `MYNAS_PUBLIC_URL=https://<your-pi-name>.<your-tailnet>.ts.net` in `/etc/mynas/mynas.env` using `sudoedit`. Restart MyNAS:

```bash
sudoedit /etc/mynas/mynas.env
sudo systemctl restart mynas
```

Install Tailscale on the remote laptop/phone and sign into the same tailnet. Open the HTTPS hostname in its browser. Verify HTTPS access and generated share links from that device. Never expose port 3000 through the router. See [Remote Access and UI Testing](REMOTE_ACCESS_AND_UI_TESTING.md).

## 9. Reboot Acceptance Test

Before adding valuable files, reboot and verify the external data mount and service:

```bash
sudo reboot
```

After signing back in:

```bash
mountpoint /mnt/mynas-data
sudo systemctl status mynas --no-pager
curl --fail http://127.0.0.1:3000/api/health
```

With the customer disk absent, production MyNAS should not start. Reconnect and mount the same disk before starting the service. Automatic disk mounting/reconnection and wrong-disk recovery are not implemented.

## Troubleshooting

### Installer says the data root is not mounted

```bash
lsblk -f
sudo mount -a
findmnt /mnt/mynas-data
mountpoint /mnt/mynas-data
```

Do not bypass this for real customer data.

### npm fails for `argon2` or `sharp`

```bash
uname -m
node --version
sudo apt install -y build-essential python3 pkg-config
```

Confirm 64-bit ARM, Node 22, and network access. Do not copy `node_modules` from Windows or another CPU architecture.

### Service does not start

```bash
sudo systemctl status mynas --no-pager
sudo journalctl -u mynas -n 200 --no-pager
sudo systemctl cat mynas
```

Check the data mount, protected environment file, Node path, and that install paths match those used by the installer.

### Browser cannot connect

```bash
hostname -I
sudo ss -ltnp | grep ':3000'
curl --fail http://127.0.0.1:3000/api/health
```

If local curl works but another device cannot connect, check that both devices are on the same LAN, firewall rules, Wi-Fi client isolation, and guest-network isolation.

### Upload permission error

```bash
findmnt /mnt/mynas-data
sudo -u mynas test -w /mnt/mynas-data && echo writable
```

Do not run the service as root to bypass permissions.

### Tailscale links use HTTP

Set the exact HTTPS origin shown by `tailscale serve status` as `MYNAS_PUBLIC_URL` in `/etc/mynas/mynas.env`, then restart MyNAS.

## Not Included Yet

PostgreSQL-backed runtime repositories/data migration, automatic disk mount/reconnect, full SMART monitoring, a public MyNAS gateway, Android/iOS apps and camera backup, separate background workers/indexer/media services, full video transcoding/streaming, production observability, and tested off-site backup/restore remain unfinished.

See [Raspberry Pi Readiness](RASPBERRY_PI_READINESS.md) and [Implementation Status](../docs/IMPLEMENTATION_STATUS.md) for current scope.