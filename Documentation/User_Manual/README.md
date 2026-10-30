# MyNAS User Manual

This manual describes code currently in the workspace. Features marked unavailable are not customer-ready.

## Installation Guide

1. Use Raspberry Pi OS 64-bit and connect the Pi using Ethernet.
2. Connect the customer HDD/SSD and mount it at the configured `MYNAS_DATA_ROOT`.
3. Follow [deployment/INSTALLATION_GUIDE.md](../../deployment/INSTALLATION_GUIDE.md) for prerequisites, environment variables, Node build, and systemd service installation.
4. On first service start, MyNAS creates the initial administrator from `MYNAS_INITIAL_ADMIN_USERNAME` and `MYNAS_INITIAL_ADMIN_PASSWORD`.
5. Open the LAN URL such as `http://<pi-ip>:3000`.

PostgreSQL schema/migration files exist, but current runtime remains JSON-backed until the database repository migration is completed.

## Owner Guide

### Create Family Members

1. Sign in as the owner/administrator.
2. Open **Users**.
3. Select **Add User**, enter username, display name, role, temporary password, and expiry for a temporary account.
4. New users must replace the supplied temporary password on first sign-in before accessing files.

### Assign Storage

1. Open **Users**.
2. Use **Auto allocate equally** to divide mounted storage across active permanent members.
3. Use **Set quota** beside a member to set a custom quota in GB.
4. MyNAS blocks a new upload when active usage plus reserved uploads exceed the member quota.

Current limitation: allocation and usage are stored in local appliance JSON compatibility data until the PostgreSQL runtime migration is deployed.

### Monitor Usage

The Users page shows used, quota, and remaining capacity for each member. Owner storage and file actions are audited locally.

## User Guide

### First Login

Sign in using the temporary password provided by the owner. MyNAS presents **Set your password**. Enter a new password of at least 12 characters and sign in again. File access remains blocked until this is completed.

### Private Files

New files and folders are stored under an immutable user-ID private root beneath the NAS data disk. Other non-admin users cannot list, download, rename, share, or delete them through the API.

### Upload, Download, and Share

Use the Files page for upload and folders. File actions support download, favorite, rename, share, and trash. Public file links support expiry/revocation where configured. Shared-family-folder permissions are not available yet.

### Manage Profile

Self-service password change, password reset, email/phone recovery, MFA, and profile contact management are not available yet.

## Mobile App Guide

Native mobile application, camera backup, background sync, offline files, push notifications, Face ID, and fingerprint login are not implemented. Mobile browsers can access the responsive LAN web UI only.

## Storage Guide

### Add New Drive

Use the Raspberry Pi installation guide to identify and mount an approved drive. Automatic discovery/mount registration is under active implementation and not yet appliance-ready.

### Unlock Encrypted Drive

On Linux appliances, the Storage page lists detected block devices. For a supported locked LUKS volume, an administrator can submit a password to the protected unlock API. The root-owned helper is disabled by default and must be explicitly configured on the Pi. Vendor-specific Seagate/WD password-protected drives are not guaranteed supported.

### Enable Auto Unlock

After a successful supported LUKS unlock, choose **Remember this drive**. The appliance stores an AES-256-GCM encrypted credential under `MYNAS_STORAGE_MASTER_KEY`; it never stores the plaintext password in the vault JSON. Auto-unlock remains disabled until a reviewed Pi helper and trusted storage setup are enabled.

### Drive Health

Current storage health reports capacity, read-only, low-space, and full states. SMART monitoring, temperature trend, and failure prediction are not implemented.

## Sharing Guide

Create a share from a file action. MyNAS creates a random external token and can revoke/expire it. Password-protected shares, internal family shared folders, and read/write folder shares are not implemented.

## Backup Guide

Administrators can create metadata backup jobs and run snapshots. Current backups exclude customer file content and do not provide a restore wizard or verification workflow. Use only as prototype metadata backup.

## Security Guide

- Use unique administrator credentials and protect `/etc/mynas/mynas.env`.
- Keep `JWT_SECRET` and `MYNAS_STORAGE_MASTER_KEY` outside the customer data disk and database.
- Do not expose the current HTTP service to the Internet.
- Use only trusted local networks until TLS, remote gateway, MFA, and production monitoring are implemented.
- Review audit entries from the Audit Logs page.