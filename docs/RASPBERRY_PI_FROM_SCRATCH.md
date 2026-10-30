# MyNAS Raspberry Pi Installation

This guide turns a new Raspberry Pi into a MyNAS appliance without exposing the device directly to the public Internet. It deploys the API and web app from this repository; it does not install or enable a remote-access tunnel client.

## Hardware

- Raspberry Pi 4 or 5 with 4 GB RAM or more, official USB-C power supply, and a quality microSD card (32 GB or larger).
- USB 3 or SATA enclosure for the customer HDD/SSD. Do not use the microSD card for customer data.
- Wired Ethernet is strongly recommended for the appliance.

## Prepare Raspberry Pi OS

1. Flash **Raspberry Pi OS Lite (64-bit)** with Raspberry Pi Imager. Set a hostname, username, Wi-Fi only if Ethernet is unavailable, and enable SSH.
2. Boot the Pi, then connect using SSH: `ssh <user>@mynas.local`.
3. Update the system: `sudo apt update && sudo apt full-upgrade -y && sudo reboot`.
4. After reconnecting, install prerequisites: `sudo apt install -y git curl ca-certificates build-essential`.
5. Attach the data disk. Inspect it with `lsblk -f`. Confirm the target disk by capacity and serial number before formatting. Never format an unknown disk.

## Prepare Customer Storage

1. Create and mount the data filesystem only after the owner confirms the selected disk. For a new disk, use `sudo mkfs.ext4 -L MYNAS_DATA /dev/sdX1` where `/dev/sdX1` is the confirmed partition.
2. Create a mount point: `sudo mkdir -p /mnt/mynas-data`.
3. Get its UUID: `sudo blkid /dev/sdX1` and add the UUID to `/etc/fstab` with `defaults,noatime,nofail,x-systemd.device-timeout=30`.
4. Mount it with `sudo mount -a`, then create appliance directories: `sudo mkdir -p /mnt/mynas-data/{files,.nas-system}`.
5. Assign the service account ownership after creating it in the next section.

## Storage Identity And Recovery

On first start, MyNAS writes a non-secret recovery manifest to `MYNAS_DATA_ROOT/.nas-system/storage.json`. It contains a stable `storageId`, the data-root basename only, best-effort filesystem device metadata, and registration/last-seen timestamps. It never stores an absolute mount path, credentials, or file contents.

On Raspberry Pi OS/Linux, use the filesystem UUID in `/etc/fstab` to keep the intended disk mounted at the configured data root. The application does not execute `blkid` or claim a disk UUID: `filesystem.uuid` is intentionally `null` until a future trusted platform integration exists. `filesystem.device` is also best-effort and must not be used as the sole proof that a disk is the expected one.

Authenticated users can call `GET /api/storage/health`. It reports `connected`, `read-only`, `low-space` (10% or less free), `full`, or `unknown`; the response includes capacity and non-secret filesystem metadata. Administrators can review `GET /api/recovery/manifest` and run `POST /api/recovery/reconcile`. Reconciliation compares only entry IDs in `files/` to the local JSON index and reports indexed entries missing on disk plus disk entries missing from the index. It does not load file contents and makes no repairs.

## Future Remote Access Prerequisites

On first start, MyNAS creates `.nas-system/device.json` with a stable random device ID, enrollment request ID, public enrollment key, and disabled remote-access configuration. The paired private enrollment credential is kept separately in `.nas-system/tunnel-enrollment.key` with mode `0600`; it is never returned by any API. Administrators can inspect `GET /api/device` and configure `PATCH /api/device/remote-access`. Only `https://` and `wss://` endpoints are accepted.

This release does not create a tunnel. A configured and enabled endpoint reports `disconnected` until a future client establishes and continuously reports a live authenticated connection. The included `mynas-outbound-tunnel@.service` is a template only: the installer does not copy or enable it.

A production remote-access service requires all of the following external components: an enrollment/control-plane API that verifies device ownership and exchanges the public enrollment key for short-lived client credentials; a public DNS name mapped to a TLS gateway; and a TLS gateway with a publicly trusted certificate that authenticates the outbound tunnel and routes approved requests to that tunnel. The future client must initiate outbound HTTPS/WSS connections from the Pi; do not add router port forwarding or point DNS directly at the Pi.

## Install MyNAS

1. Install Node.js 22 LTS for ARM64 using the official NodeSource repository or a supported package source.
2. Clone this repository to `/opt/mynas`, then install production dependencies:

```bash
sudo mkdir -p /opt/mynas
sudo chown "$USER":"$USER" /opt/mynas
git clone <YOUR_REPOSITORY_URL> /opt/mynas
cd /opt/mynas/backend
npm ci
npm run build
```

3. Create a locked-down service account and allow it to access the data disk:

```bash
sudo useradd --system --home /opt/mynas --shell /usr/sbin/nologin mynas
sudo chown -R mynas:mynas /opt/mynas /mnt/mynas-data
```

4. Run the included installer from the repository root: `sudo ./scripts/install-raspberry-pi.sh`. It verifies the mounted data path, creates the `mynas` service account, installs the app under `/opt/mynas`, creates `/etc/mynas/mynas.env`, and enables the hardened `systemd` unit.
5. Review the generated environment file before exposing the device on a network: `sudoedit /etc/mynas/mynas.env`. Set the allowed `CORS_ORIGIN` to the real trusted web origin.

## Verify

1. Check service status: `systemctl status mynas`.
2. From the Pi, check: `curl http://127.0.0.1:3000/api/health`.
3. From a trusted local device, open `http://mynas.local:3000`. The UI should show the MyNAS Home status, storage overview, files, search, upload, and sharing controls.
4. Do not configure router port forwarding. A tunnel endpoint may be saved for future enrollment, but remote access remains unavailable until the required external control plane, DNS, TLS gateway, and live tunnel client are deployed.

## Production Checklist

- Use HTTPS through a locally trusted reverse proxy or the managed remote tunnel.
- The current metadata index is local JSON; PostgreSQL is not configured or required by this build.
- Add authentication, role checks, audit events, quota enforcement, malware scanning, resumable upload support, backups, and monitoring before handling real customer data.
- Test recovery with a disconnected/reconnected data drive, a power interruption, and a network outage.