# Private NAS / Personal Cloud — Product Requirements & Engineering Specification

**Document type:** GitHub Copilot implementation specification  
**Status:** Build specification  
**Target:** Production-quality V1 with extensible architecture  
**Primary goal:** Build an attractive, reliable, private NAS/personal-cloud product that lets users store, organize, preview, stream, upload, download, search, share, and back up **photos, videos, documents, archives, audio, and arbitrary files** on customer-owned storage.

---



# 0. Product Deployment Model — Raspberry Pi Appliance + Personal Cloud

## 0.1 Important architectural requirement

This project is **not only a web application**.

It is a complete **Raspberry Pi-based NAS appliance + private cloud platform**, built from scratch.

The Raspberry Pi is the customer's local NAS server/device.

The HDD/SSD connected to the Raspberry Pi is the customer's primary data storage.

The web application and mobile application are clients of the NAS platform.

The system must be designed so that a customer can start with a fresh Raspberry Pi, connect storage, install the product, configure it, and have a working personal cloud.

---

# 0.2 Target Raspberry Pi deployment

The first-class deployment target is:

```text
Raspberry Pi
     |
     +-- Linux OS
     |
     +-- NAS Application
     |
     +-- PostgreSQL
     |
     +-- Media Processing
     |
     +-- Storage Manager
     |
     +-- Background Workers
     |
     +-- Local Web/API Server
     |
     +-- Connected HDD/SSD
```

Recommended initial target:

- Raspberry Pi 5 or newer equivalent
- 64-bit Raspberry Pi OS / Debian-based Linux
- USB 3 storage
- Ethernet preferred for initial setup
- Wi-Fi supported
- External HDD/SSD as customer data storage

The architecture must not assume that the Raspberry Pi's SD card is the main data disk.

---

# 0.3 Two-storage model

The system should conceptually separate:

### System storage

Used for:

- Operating system
- Application binaries
- PostgreSQL
- Logs
- Application configuration
- Temporary processing
- Cache

Usually located on:

```text
SD card / NVMe / system SSD
```

### Customer data storage

Used for:

- Photos
- Videos
- Documents
- Audio
- Archives
- Any user files

Located on:

```text
External HDD / SSD
```

This separation is critical.

A failure of the Raspberry Pi system disk must not automatically mean loss of customer files.

---

# 0.4 Complete system architecture

```text
                         ┌──────────────────────────┐
                         │        INTERNET          │
                         └────────────┬─────────────┘
                                      │
                              HTTPS / Secure Tunnel
                                      │
                         ┌────────────▼─────────────┐
                         │     Optional Cloud       │
                         │      Control Plane       │
                         │                           │
                         │ Device Registry          │
                         │ Authentication           │
                         │ Remote Access Gateway    │
                         │ Notifications            │
                         └────────────┬─────────────┘
                                      │
                              Secure outbound
                                  connection
                                      │
                                      │
┌─────────────────────────────────────▼──────────────────────────────────┐
│                         CUSTOMER NETWORK                               │
│                                                                       │
│  ┌──────────────────┐       LAN        ┌───────────────────────────┐  │
│  │ Web Browser      │◄────────────────►│                           │  │
│  │                  │                  │       RASPBERRY PI         │  │
│  └──────────────────┘                  │                           │  │
│                                        │  ┌─────────────────────┐  │  │
│  ┌──────────────────┐                  │  │ Web/API Application │  │  │
│  │ Mobile App       │◄────────────────►│  │                     │  │  │
│  └──────────────────┘                  │  └──────────┬──────────┘  │  │
│                                        │             │             │  │
│                                        │  ┌──────────▼──────────┐  │  │
│                                        │  │ Authentication/RBAC │  │  │
│                                        │  └──────────┬──────────┘  │  │
│                                        │             │             │  │
│                                        │  ┌──────────▼──────────┐  │  │
│                                        │  │ File/Storage Manager│  │  │
│                                        │  └──────────┬──────────┘  │  │
│                                        │             │             │  │
│                                        │  ┌──────────▼──────────┐  │  │
│                                        │  │ Background Workers  │  │  │
│                                        │  │ Indexing/Media/etc.  │  │  │
│                                        │  └──────────┬──────────┘  │  │
│                                        │             │             │  │
│                                        │  ┌──────────▼──────────┐  │  │
│                                        │  │ PostgreSQL          │  │  │
│                                        │  │ Metadata            │  │  │
│                                        │  └─────────────────────┘  │  │
│                                        │                           │  │
│                                        └─────────────┬─────────────┘  │
│                                                      │                │
│                                                 USB 3 / SATA          │
│                                                      │                │
│                                        ┌─────────────▼─────────────┐  │
│                                        │       CUSTOMER HDD/SSD    │  │
│                                        │                           │  │
│                                        │ Photos                    │  │
│                                        │ Videos                    │  │
│                                        │ Documents                 │  │
│                                        │ Audio                     │  │
│                                        │ Archives                  │  │
│                                        │ Arbitrary files           │  │
│                                        │                           │  │
│                                        │ .nas-system/              │  │
│                                        │ recovery metadata         │  │
│                                        └───────────────────────────┘  │
└───────────────────────────────────────────────────────────────────────┘
```

---

# 0.5 Cloud means private personal cloud

The product should behave like a personal cloud:

```text
Customer HDD
     ↓
Raspberry Pi NAS
     ↓
Secure API
     ↓
Web / Mobile
     ↓
User can access files
```

The customer's data does **not** need to be copied to a central cloud merely to provide cloud-like access.

The Raspberry Pi is the customer's private storage server.

The optional cloud control plane should primarily handle:

- Device registration
- Authentication assistance
- Remote connection establishment
- Notifications
- Device status
- Optional future services

The architecture must not make the central cloud the only place where customer data exists.

---

# 0.6 First-boot installation experience

A fresh Raspberry Pi must be able to become a NAS through a guided installation process.

Target experience:

```text
Fresh Raspberry Pi
       ↓
Install OS
       ↓
Install NAS software
       ↓
First boot
       ↓
NAS Setup Wizard
       ↓
Detect HDD/SSD
       ↓
Show disk information
       ↓
User selects/registers disk
       ↓
Create administrator
       ↓
Configure device name
       ↓
Configure network
       ↓
Initialize NAS
       ↓
Index storage
       ↓
NAS ready
```

The installation process must not require the user to manually configure dozens of Linux commands.

---

# 0.7 Installation options

Provide an installation strategy that can eventually support:

### Option A — Installer script

Example concept:

```bash
curl -fsSL https://<official-domain>/install.sh | sudo bash
```

The final production implementation must use secure package/signature verification rather than blindly executing unverified remote content.

### Option B — Debian package

Example:

```bash
sudo apt install <nas-package>
```

### Option C — Docker-based installation

Example:

```text
docker compose up -d
```

### Option D — Future appliance image

A future release may provide:

```text
NAS OS image
```

that can be flashed directly to an SD card/NVMe.

The architecture should allow this evolution without redesigning the application.

---

# 0.8 Raspberry Pi services

The product should be divided into logical services.

Suggested architecture:

```text
nas-api
nas-worker
nas-indexer
nas-media
nas-storage
nas-web
postgresql
```

For an initial Raspberry Pi implementation, these may run as fewer processes/services to conserve resources.

The logical separation must remain clear even if physically deployed together.

---

# 0.9 Suggested local directory structure

Do not use arbitrary filesystem locations throughout the codebase.

Use a configurable structure similar to:

```text
/opt/nas/
    app/
    config/
    logs/
    cache/
    tmp/
    backups/

/var/lib/nas/
    application-data/

/mnt/nas-data/
    <customer-storage>/
```

The exact paths must be configurable.

Never assume `/mnt/nas-data` is always correct.

The storage manager must discover and validate the actual mounted filesystem.

---

# 0.10 Raspberry Pi boot behavior

After reboot:

```text
Linux boots
    ↓
Storage detection
    ↓
Database starts
    ↓
NAS API starts
    ↓
Storage Manager validates registered disks
    ↓
Workers start
    ↓
Indexer resumes incomplete work
    ↓
NAS becomes READY
```

The system must survive normal Raspberry Pi reboots.

If the HDD is not connected during boot:

```text
System boots successfully
        ↓
NAS remains available
        ↓
Storage = DISCONNECTED
        ↓
User reconnects HDD
        ↓
Storage Manager detects it
        ↓
UUID verified
        ↓
Storage becomes CONNECTED
        ↓
Reconciliation resumes
```

---

# 0.11 Local network discovery

For consumer usability, the future appliance should support discovery on the local network.

Potential mechanisms:

- mDNS
- DNS-SD
- Local hostname

Example:

```text
http://nas.local
```

The hostname should be configurable.

If local discovery fails, users should still be able to access the NAS through its IP address.

---

# 0.12 Raspberry Pi resource awareness

The implementation must account for Raspberry Pi limitations.

Do not assume:

- unlimited CPU
- unlimited RAM
- unlimited storage I/O
- server-class transcoding performance

Media processing must therefore be queued and resource controlled.

Example:

```text
Upload
  ↓
Stored safely
  ↓
Media job queued
  ↓
Worker checks CPU/resources
  ↓
Generate thumbnail
  ↓
Generate metadata
  ↓
Finish
```

A large 4K video should not cause the entire NAS UI/API to become unresponsive.

---

# 0.13 Hardware abstraction

Do not tightly couple the application to one exact Raspberry Pi model.

Create abstractions for:

- Storage devices
- Mount points
- Hardware information
- CPU/RAM metrics
- Network interfaces
- Temperature
- Disk health where available

This allows future support for:

- Raspberry Pi 4
- Raspberry Pi 5
- x86 mini PCs
- Other ARM boards
- Dedicated NAS hardware

---

# 0.14 HDD filesystem support

The storage layer should be designed to support common Linux-compatible filesystems.

Initial recommended support:

- ext4

Potential future support:

- Btrfs
- XFS
- exFAT where appropriate
- NTFS where appropriate

The application must identify the filesystem type rather than assuming ext4.

Filesystem-specific behavior must remain inside the storage abstraction.

---

# 0.15 Storage formatting safety

The application must NEVER automatically format a detected HDD.

When a new disk is detected:

```text
New storage detected

Device: 4 TB HDD
Filesystem: NTFS
UUID: XXXXX

[Use existing data]
[Format disk]
[Cancel]
```

Formatting must:

- Require explicit user action.
- Clearly display that existing data will be destroyed.
- Require a second confirmation.
- Never be triggered by automatic setup.

For V1, it is acceptable to support only mounting/registering existing supported filesystems and postpone formatting functionality.

---

# 0.16 Cloud access modes

The system should support three conceptual access modes.

### Mode 1 — Local

```text
Phone/PC
   ↓
Wi-Fi/LAN
   ↓
Raspberry Pi
   ↓
HDD
```

### Mode 2 — Remote

```text
Phone
   ↓
Internet
   ↓
Secure Remote Gateway
   ↓
Outbound secure connection
   ↓
Raspberry Pi
   ↓
HDD
```

### Mode 3 — Direct future integrations

Future support may include:

- Desktop sync client
- Smart TV
- Media server
- Backup clients
- Additional NAS nodes

---

# 0.17 Cloud synchronization terminology

Do not confuse:

### Cloud access

Accessing files remotely from the Raspberry Pi.

### Cloud backup

Copying files to another cloud storage provider.

### Cloud synchronization

Keeping multiple storage locations synchronized.

V1 should primarily provide:

**Private cloud access + NAS storage.**

Backup and synchronization can be separate future modules.

---

# 0.18 Device registration

Every NAS appliance should have a unique device identity.

Conceptually:

```text
Device ID
Device public key
Installation ID
Storage IDs
Software version
```

Never use:

- MAC address as the sole identity
- HDD serial number as the sole identity
- User-controlled device name as identity

Use cryptographically secure device credentials.

---

# 0.19 Device onboarding

Future cloud onboarding:

```text
Install NAS
    ↓
Open local setup
    ↓
Create admin
    ↓
Device generates identity
    ↓
User signs in / registers device
    ↓
Cloud control plane associates device
    ↓
Remote access becomes available
```

The local NAS must remain usable on the LAN even if cloud registration fails.

---

# 0.20 Update architecture

The NAS must eventually support safe updates.

Update flow:

```text
New version available
       ↓
Show release/version
       ↓
User starts update
       ↓
Backup configuration
       ↓
Download verified package/image
       ↓
Verify signature/checksum
       ↓
Apply update
       ↓
Restart services
       ↓
Health check
       ↓
Rollback if update fails
```

Do not implement automatic destructive upgrades.

---

# 0.21 System health page

The Raspberry Pi administration UI should have:

```text
System
--------------------------------
NAS Status        HEALTHY
Software Version  1.0.0
CPU               18%
Memory            42%
Temperature       48°C
Network           Connected

Storage
--------------------------------
HDD               CONNECTED
Capacity          4 TB
Used              2.4 TB
Free              1.6 TB
Filesystem        ext4
Health            HEALTHY

Services
--------------------------------
API               RUNNING
Database          RUNNING
Indexer           RUNNING
Media Worker      RUNNING
Remote Access     CONNECTED
```

The exact hardware metrics depend on what Linux/Raspberry Pi exposes.

---

# 0.22 Raspberry Pi installation testing

The testing plan must additionally verify:

- [ ] Fresh Raspberry Pi installation.
- [ ] Clean OS installation.
- [ ] NAS installer succeeds.
- [ ] Installer is idempotent.
- [ ] Re-running installer does not corrupt an existing installation.
- [ ] Services start automatically after reboot.
- [ ] PostgreSQL starts correctly.
- [ ] API starts correctly.
- [ ] Worker starts correctly.
- [ ] Indexer starts correctly.
- [ ] HDD is detected.
- [ ] HDD UUID is detected.
- [ ] Existing HDD data is preserved.
- [ ] New storage can be registered.
- [ ] Unsupported filesystem is clearly reported.
- [ ] HDD disconnect after boot is handled.
- [ ] HDD reconnect is handled.
- [ ] Raspberry Pi reboot with HDD connected works.
- [ ] Raspberry Pi reboot without HDD works.
- [ ] NAS remains usable while HDD is disconnected.
- [ ] System disk and customer data disk remain logically separated.
- [ ] Network hostname works.
- [ ] LAN access works.
- [ ] Remote access failure does not break LAN access.
- [ ] CPU-heavy media processing does not make the API unusable.
- [ ] Low-memory behavior is graceful.
- [ ] Disk-full behavior is graceful.
- [ ] Application upgrade preserves data.
- [ ] Application downgrade/rollback procedure is documented.
- [ ] Configuration backup/restore works.

---

# 0.23 From-scratch implementation requirement

GitHub Copilot must treat this as a **new product implementation**, not as an existing CRUD application.

Before implementing features:

1. Establish repository structure.
2. Establish architecture.
3. Establish development environment.
4. Establish database migrations.
5. Establish configuration management.
6. Establish logging.
7. Establish authentication.
8. Establish storage abstraction.
9. Establish testing infrastructure.
10. Establish CI pipeline.
11. Establish Raspberry Pi deployment.
12. Then implement user-facing features incrementally.

Do not create disconnected demos for individual features.

Every component must fit the overall architecture.

---

# 0.24 Recommended repository structure

A monorepo can initially be used:

```text
private-nas/
│
├── backend/
│   ├── api/
│   ├── storage/
│   ├── media/
│   ├── indexing/
│   ├── auth/
│   ├── sharing/
│   └── common/
│
├── frontend/
│   ├── web/
│   └── shared/
│
├── mobile/
│
├── infrastructure/
│   ├── docker/
│   ├── raspberry-pi/
│   ├── systemd/
│   ├── install/
│   └── cloud/
│
├── database/
│   └── migrations/
│
├── tests/
│   ├── integration/
│   ├── e2e/
│   ├── security/
│   ├── storage/
│   └── performance/
│
├── docs/
│
├── scripts/
│
├── docker-compose.yml
├── README.md
└── LICENSE
```

The exact language/framework can be selected during project initialization, but the separation of responsibilities should remain.

---

# 0.25 Critical architecture decision

The product consists of **three conceptual layers**:

```text
                    ┌──────────────────────────┐
                    │       CLIENT LAYER       │
                    │                          │
                    │ Web / Mobile / Desktop   │
                    └────────────┬─────────────┘
                                 │
                                 ▼
                    ┌──────────────────────────┐
                    │     NAS APPLICATION      │
                    │                          │
                    │ API                      │
                    │ Auth/RBAC                │
                    │ File Manager              │
                    │ Media                     │
                    │ Search                    │
                    │ Sharing                   │
                    │ Indexing                  │
                    │ Storage Manager            │
                    └────────────┬─────────────┘
                                 │
                  ┌──────────────┴──────────────┐
                  │                             │
                  ▼                             ▼
        ┌──────────────────┐          ┌────────────────────┐
        │ SYSTEM STORAGE   │          │ CUSTOMER STORAGE  │
        │                  │          │                    │
        │ App              │          │ HDD / SSD          │
        │ PostgreSQL       │          │                    │
        │ Cache            │          │ Actual files       │
        │ Logs             │          │ Recovery metadata  │
        └──────────────────┘          └────────────────────┘
```

The optional cloud layer sits outside the Raspberry Pi and should not become the primary storage location for customer data.

This architecture is the foundation for the entire project.




# 0.26 Remote Access From Anywhere — NAS Stays at Customer's Home

## Core requirement

The NAS appliance is intended to remain installed at a **fixed location**, normally the customer's home.

The customer must be able to use the NAS even when they are **far away from the physical device**.

Example:

```text
Customer's Home
────────────────────────────────────

        Internet
           │
           ▼
   ┌─────────────────┐
   │ Raspberry Pi NAS│
   │                 │
   │ HDD / SSD       │
   │ Photos          │
   │ Videos          │
   │ Documents       │
   └─────────────────┘


                INTERNET

                    │
                    │
                    ▼

Customer is in another city/country
           │
           ▼
     Mobile App / Web
           │
           ▼
     Secure connection
           │
           ▼
     Home NAS device
```

The customer must **not need to physically take the Raspberry Pi/NAS with them**.

The NAS can stay:

```text
Home
Office
Shop
Other fixed location
```

while the customer accesses it remotely.

---

# 0.27 Device Online / Offline Status

The cloud control plane must know whether the customer's NAS is reachable.

Device states:

```text
ONLINE
OFFLINE
CONNECTING
UPDATING
STORAGE_UNAVAILABLE
DEGRADED
```

Example mobile UI:

```text
My NAS

Home NAS
● Online

Storage
2.4 TB / 4 TB used

Last connected
Just now
```

If the NAS loses power or internet:

```text
Home NAS
○ Offline

Last seen:
Today, 8:42 PM
```

The customer must be able to distinguish:

```text
NAS offline
```

from:

```text
NAS online but HDD disconnected
```

and:

```text
NAS online but remote connection unavailable
```

---

# 0.28 Remote Access Must Not Require Port Forwarding

The product should be designed so normal customers do not have to configure:

- Router port forwarding
- Static public IP
- DDNS
- VPN software
- Firewall rules
- NAT configuration

The preferred architecture is an **outbound secure connection** from the customer's NAS to the remote-access/control infrastructure.

```text
                  CLOUD
                    │
              Secure session
                    │
                    │
              ┌─────▼─────┐
              │ Customer  │
              │ NAS       │
              │ Raspberry │
              │ Pi        │
              └───────────┘
                    │
                  HDD/SSD
```

The NAS establishes the outbound connection.

This is especially important because many home internet connections use NAT/CGNAT and do not provide a directly reachable public IP address.

---

# 0.29 Remote Authentication

The customer should be able to:

```text
Open mobile app
       ↓
Sign in
       ↓
See registered NAS devices
       ↓
Select Home NAS
       ↓
Connect
       ↓
Browse files
```

The system must verify:

- User identity
- Device identity
- Authorization
- Share permissions
- Session validity

A successful login must not automatically grant access to every NAS owned by the account unless the user has permission.

---

# 0.30 Remote Upload and Backup

A major product requirement is that the customer's phone/computer can be **far away from the NAS and still upload/backup files to the NAS located at home**.

Example:

```text
Customer traveling
      │
      │ Photos/videos
      ▼
Mobile App
      │
      │ Internet
      ▼
Secure Remote Gateway
      │
      ▼
Customer NAS at Home
      │
      ▼
Home HDD/SSD
```

The customer can therefore take photos/videos while traveling and back them up to the NAS at home.

The original files should be stored on the customer's HDD/SSD.

---

# 0.31 Automatic Photo/Video Backup

The mobile application should support automatic backup.

Example:

```text
Phone Camera
     │
     ▼
New photo/video
     │
     ▼
Mobile Backup Queue
     │
     ├── Internet unavailable
     │       ↓
     │    Wait/retry
     │
     └── Internet available
             ↓
       Secure connection
             ↓
        Home NAS
             ↓
          HDD/SSD
```

The backup system must support:

- Background upload where the mobile OS permits it
- Resume after interruption
- Retry
- Duplicate detection
- Upload progress
- Wi-Fi-only option
- Mobile-data option
- Battery-aware behavior
- User-selected backup folders/albums
- Backup history
- Failed-upload list
- Manual retry

---

# 0.32 Device Discovery From Anywhere

The user should not need to know the home's:

- Public IP address
- Local IP address
- Router model
- Port number
- DDNS hostname

Instead:

```text
Account
   │
   ▼
Registered Devices
   │
   ├── Home NAS       ● Online
   ├── Office NAS     ● Online
   └── Parents NAS    ○ Offline
```

The app identifies the NAS through its registered device identity.

The term "detected" in this context means **the cloud/app can identify and establish a secure connection to the registered NAS**, even when the customer is not on the same LAN.

---

# 0.33 Remote Access Failure Behavior

If the customer is away from home and the NAS is offline:

```text
Home NAS

○ Offline

Last seen:
Today, 7:32 PM

You can still view cached metadata where appropriate.
Files that require the NAS cannot be opened until it reconnects.
```

The application must not falsely show remote files as available when the NAS cannot be reached.

If the NAS reconnects:

```text
NAS online
     ↓
Secure connection established
     ↓
Pending operations evaluated
     ↓
Backup queue resumes
     ↓
Metadata refreshed
```

---

# 0.34 Network Interruption During Remote Upload

Example:

```text
1. User starts 5 GB video upload.
2. 2 GB uploaded.
3. Mobile network disconnects.
4. Upload session is retained.
5. User reconnects later.
6. Upload resumes from the appropriate checkpoint.
7. File is finalized only after successful completion.
```

The system must not create a corrupt 5 GB final file simply because the connection was interrupted.

---

# 0.35 Remote Streaming

Where network conditions permit, users should be able to stream videos stored at home while away.

```text
Phone
  │
  ▼
Internet
  │
  ▼
Secure Remote Connection
  │
  ▼
Home NAS
  │
  ▼
HDD
  │
  ▼
Video
```

The media service should account for remote bandwidth.

Possible future behavior:

```text
Original 4K video
       ↓
Network capability detection
       ↓
Choose appropriate stream
       ↓
Original / remuxed / transcoded stream
```

The original video must remain untouched.

---

# 0.36 Remote Download

Users should be able to download files from the home NAS while away.

Examples:

- Download a document
- Download a photo
- Download an album
- Download a video
- Download multiple files

Large downloads should support appropriate streaming/resume behavior.

---

# 0.37 Remote Backup From Multiple Devices

A customer may have:

```text
Phone
Laptop
Tablet
Desktop
```

all accessing the same home NAS.

Example:

```text
             ┌── Phone ───────┐
             │                │
             ├── Laptop ──────┤
             │                │
Internet ────┼── Tablet ──────┼──► Home NAS
             │                │
             └── Desktop ─────┘
```

All devices must respect the same:

- User identity
- RBAC
- Storage quotas
- Folder permissions
- Sharing rules
- Audit logging

---

# 0.38 Multiple NAS Devices Per Account

The architecture should support an account owning multiple NAS appliances in the future.

Example:

```text
My Devices

Home NAS       ● Online
Office NAS     ● Online
Parents NAS    ○ Offline
```

Each NAS must have a unique device identity.

Files must remain associated with the correct device.

---

# 0.39 Important Connectivity Principle

The system must distinguish these two concepts:

### Local access

```text
Phone
  ↓
Home Wi-Fi
  ↓
NAS
```

### Remote access

```text
Phone anywhere
  ↓
Internet
  ↓
Secure remote infrastructure
  ↓
NAS at home
```

The user experience should be as similar as possible in both modes.

The application may optimize the connection when the user is on the same LAN, but this should be transparent to the user.

---

# 0.40 Remote Connectivity Security Requirements

Remote connectivity must:

- Use encrypted transport.
- Authenticate both user and device.
- Avoid exposing the NAS filesystem directly to the internet.
- Avoid unauthenticated inbound connections.
- Use short-lived access/session credentials where appropriate.
- Support credential/token revocation.
- Support device revocation.
- Log important remote access events.
- Rate-limit authentication and abuse attempts.
- Never expose storage paths.
- Never trust a remote client merely because it knows a device ID.

The cloud gateway should act as a secure connection layer, not as an unrestricted proxy to the customer's filesystem.

---

# 0.41 Remote Access Testing Checklist

- [ ] NAS is online at home.
- [ ] Phone is on the same LAN and can access NAS.
- [ ] Phone switches to mobile data.
- [ ] NAS remains accessible remotely.
- [ ] Phone is connected to another Wi-Fi network.
- [ ] NAS remains accessible remotely.
- [ ] Customer travels to another city.
- [ ] NAS remains registered.
- [ ] Customer can see NAS online.
- [ ] Customer can browse files remotely.
- [ ] Customer can upload a photo remotely.
- [ ] Customer can upload a large video remotely.
- [ ] Customer can download a file remotely.
- [ ] Customer can stream a supported video remotely.
- [ ] Remote search works.
- [ ] Remote sharing works.
- [ ] Remote authentication works.
- [ ] Unauthorized user cannot access the NAS.
- [ ] NAS power is turned off.
- [ ] App shows NAS offline.
- [ ] NAS is powered back on.
- [ ] App detects NAS online again.
- [ ] Home internet disconnects.
- [ ] App shows remote access unavailable.
- [ ] Home internet reconnects.
- [ ] Remote connection automatically recovers.
- [ ] Mobile connection drops during upload.
- [ ] Upload resumes after connectivity returns.
- [ ] NAS restarts during remote upload.
- [ ] Upload recovery behaves safely.
- [ ] HDD is disconnected while remote user is connected.
- [ ] UI correctly reports storage unavailable.
- [ ] HDD reconnects.
- [ ] Storage becomes available again.
- [ ] Multiple users can access the same NAS according to permissions.
- [ ] Multiple devices can connect.
- [ ] Remote access does not require customer router port forwarding.
- [ ] Remote access does not require customer-installed VPN software.
- [ ] Device revocation prevents further remote access.
- [ ] Expired sessions are rejected.
- [ ] Remote audit events are recorded.


# 1. Product Vision

Build a consumer-friendly NAS/private-cloud platform that provides a polished experience similar to modern cloud drives and photo libraries, while keeping the customer's original files on their own physical storage.

The product must:

- Work with customer-owned HDD/SSD storage.
- Support photos, videos, audio, documents, archives, and arbitrary files.
- Never assume that the system only contains photos/videos.
- Provide a modern responsive web UI.
- Be designed so a mobile application can use the same API.
- Support multiple users and role-based permissions.
- Support family/private/shared storage.
- Support temporary users and controlled sharing.
- Maintain file metadata separately from file content.
- Identify storage devices reliably using filesystem UUID.
- Preserve metadata/recovery information on the storage device.
- Continue working after device/application restarts.
- Detect disconnected/reconnected storage safely.
- Avoid corrupting or silently deleting customer data.
- Provide clear errors and recovery guidance.
- Support large files and long-running uploads/downloads.
- Support remote access through a secure architecture without requiring customers to install Tailscale.
- Be extensible for future storage expansion, AI indexing, media processing, and additional clients.

---

# 2. Core Product Principles

## 2.1 Data ownership

Customer files remain on customer-controlled storage.

The database stores metadata and application state, not the only copy of customer files.

## 2.2 Never silently destroy data

No operation may permanently delete data without an explicit destructive action and confirmation.

Trash/recycle-bin behavior should be the default where practical.

## 2.3 Filesystem is the source of truth for physical data

The application database is a searchable metadata/index layer.

If the database is lost but the storage metadata/recovery manifest remains available, the system should provide a path to rebuild/re-index the library.

## 2.4 Graceful degradation

If:

- storage is disconnected,
- database is temporarily unavailable,
- thumbnail generation fails,
- media transcoding fails,
- network connectivity is lost,

the UI must clearly explain the state instead of appearing broken.

## 2.5 File-type agnostic

The system must not be limited to a fixed list of extensions.

Known formats get enhanced previews and metadata.

Unknown formats must still be stored, listed, downloaded, renamed, moved, copied, deleted, and shared according to permissions.

---

# 3. Recommended High-Level Architecture

```text
                         Internet / LAN
                              |
                    +---------+---------+
                    |                   |
                 Web App            Mobile App
                    |                   |
                    +---------+---------+
                              |
                         HTTPS / API
                              |
                    +---------v---------+
                    | API / Backend     |
                    | Spring Boot       |
                    +---------+---------+
                              |
              +---------------+----------------+
              |               |                |
         Authentication   File Service     Media Service
         Authorization    Storage API      Thumbnail/Metadata
              |               |                |
              +---------------+----------------+
                              |
                    +---------+---------+
                    | PostgreSQL       |
                    | Metadata / Auth  |
                    +------------------+

                              |
                         Storage Manager
                              |
                    +---------v---------+
                    | Customer HDD/SSD |
                    | Photos            |
                    | Videos            |
                    | Documents         |
                    | Audio             |
                    | Archives          |
                    | Any files         |
                    +-------------------+
```

The exact implementation technology may evolve, but responsibilities must remain separated.

---

# 4. Functional Modules

## 4.1 Authentication

Support:

- Login
- Logout
- Session/token management
- Password change
- Password reset/recovery architecture
- Optional future MFA
- Device/session management
- Session expiration
- Secure password hashing
- Brute-force protection
- Rate limiting

Never store plaintext passwords.

---

# 5. User and RBAC Model

## Roles

### ADMIN

Can:

- Configure the device
- Register/manage storage
- Create users
- Disable users
- Assign roles
- Set quotas
- View storage health
- View audit logs
- Configure sharing
- Configure backups/indexing
- Manage system settings

### FAMILY_USER

Can:

- Access permitted private folders
- Access shared folders
- Upload files
- Download files
- Create folders
- Rename/move files where permitted
- Search permitted content
- Manage personal favorites
- Manage personal trash where permitted

### TEMPORARY_USER

Can have:

- Expiration date/time
- Read-only access
- Download permission
- Specific folder access
- Share-token access

Access must automatically expire.

---

# 6. Storage Management

The system must detect storage devices and maintain a stable storage identity.

## Required storage information

Store:

- Storage ID
- Filesystem UUID
- Device name
- Mount point
- Filesystem type
- Total capacity
- Used capacity
- Free capacity
- Health/status
- First registration time
- Last seen time

## Storage states

At minimum:

- `CONNECTED`
- `DISCONNECTED`
- `MOUNTING`
- `MOUNT_FAILED`
- `READ_ONLY`
- `LOW_SPACE`
- `FULL`
- `UNKNOWN`

The UI must show these states clearly.

## Reconnection behavior

If a registered HDD is disconnected:

- Do not delete metadata.
- Mark storage as disconnected.
- Do not perform file operations.
- Existing metadata can remain visible but must clearly indicate that the original content is unavailable.
- When the same filesystem UUID returns, automatically recognize it.
- Revalidate mount path.
- Resume indexing/reconciliation safely.

---

# 7. File and Folder Management

The application must support:

- Create folder
- Rename
- Move
- Copy
- Upload
- Download
- Delete
- Restore
- Permanent delete
- Multi-select
- Bulk operations
- Drag-and-drop upload
- Folder upload
- Search
- Sort
- Filter
- Favorites
- Recent files
- Shared files
- File details

## File operation rules

### Rename

Must validate:

- Illegal characters
- Duplicate names
- Empty names
- Path traversal attempts
- Reserved system names

### Move

Must:

- Validate destination.
- Prevent moving a folder inside itself.
- Prevent path traversal.
- Preserve metadata.
- Update indexed paths transactionally.

### Copy

Must:

- Preserve source.
- Create a new destination file.
- Prevent accidental overwrite unless explicitly selected.

### Delete

Default behavior:

```text
Delete -> Trash -> Restore/Permanent Delete
```

Permanent deletion must require confirmation.

---

# 8. File-Type Support

The application must support **all normal file categories found on modern consumer storage**.

## 8.1 Images

Examples:

- JPG/JPEG
- PNG
- GIF
- WebP
- BMP
- TIFF
- HEIC/HEIF
- AVIF
- RAW camera formats where supported
- SVG

Features:

- Thumbnail
- Full preview
- Zoom
- Rotate
- Download
- Metadata
- Slideshow
- Favorite
- Share

For unsupported image decoding, show a generic file icon and allow download.

---

# 9. Video Support

Video support must be broad.

The application must not restrict videos to MP4.

Support should include common containers/codecs such as:

### Containers

- MP4
- MOV
- M4V
- MKV
- AVI
- WebM
- MPEG/MPG
- TS/M2TS
- 3GP
- FLV
- OGV

### Common codecs

- H.264/AVC
- H.265/HEVC
- AV1
- VP8
- VP9
- MPEG-2
- MPEG-4
- Common audio codecs used inside video containers

The architecture must use a media capability layer rather than hard-coding assumptions.

## Video behavior

### Browser-compatible video

Play directly where supported.

### Unsupported browser codec

The backend/media service may provide:

- Transcoding
- Remuxing
- Streamable derivative
- Download original

The original file must never be modified.

### Video player

Provide:

- Play/pause
- Seek
- Volume
- Fullscreen
- Playback speed
- Picture-in-picture where browser supports it
- Duration
- Current time
- Loading state
- Buffering state
- Error state

For very large videos:

- Do not load the entire file into memory.
- Support HTTP range requests.
- Support seeking without downloading the entire file.

---

# 10. Audio Support

Support common formats:

- MP3
- AAC
- M4A
- FLAC
- WAV
- OGG
- OPUS
- AIFF
- WMA where supported by available libraries

Features:

- Play
- Pause
- Seek
- Volume
- Duration
- Album/artist/title metadata where available
- Download
- Favorites

---

# 11. Document Support

Support common document types.

Examples:

- PDF
- DOC
- DOCX
- XLS
- XLSX
- PPT
- PPTX
- TXT
- CSV
- JSON
- XML
- YAML
- MD
- RTF

Where safe and technically supported, provide browser previews.

For unsupported documents:

- Show file type icon.
- Show metadata.
- Provide download.

Do not execute uploaded documents as code.

---

# 12. Archive Support

Recognize:

- ZIP
- TAR
- TAR.GZ
- TGZ
- 7Z
- RAR
- BZ2
- XZ

The system should:

- Show archive metadata where possible.
- Allow download.
- Optionally show archive contents in read-only mode.
- Never automatically extract untrusted archives into the user's storage without explicit action.
- Protect against archive path traversal/zip-slip during extraction.

---

# 13. Arbitrary/Unknown Files

For any unknown extension:

```text
File icon
Name
Extension
Size
Modified date
Location
Owner
Download
Rename
Move
Copy
Delete
Share
Favorite
```

Unknown file types must not break indexing or UI rendering.

---

# 14. Photo Gallery

Provide a dedicated modern gallery.

Views:

- All photos
- Recent
- Favorites
- Albums
- Timeline
- Folders

Group photos by:

- Date
- Month
- Year

Future-ready for:

- Faces
- Objects
- Places
- AI search

Do not make AI features mandatory for V1.

---

# 15. Video Library

Provide:

- All videos
- Recently added
- Large videos
- Favorites
- Folders
- Timeline

Generate thumbnails/posters asynchronously.

Never block the main file upload because thumbnail generation failed.

---

# 16. Universal File Explorer

Provide a Google Drive-like explorer.

Features:

- Breadcrumbs
- Grid view
- List view
- Sorting
- Filtering
- Multi-select
- Context menu
- Drag/drop
- Upload progress
- Folder creation
- Search
- File preview
- Details panel

---

# 17. Search

Search must support:

- Filename
- Extension
- File type
- Folder
- Owner
- Date
- Size
- Favorites
- Shared files

Examples:

```text
photo
*.mp4
videos larger than 1 GB
PDF files
files modified this month
```

Advanced natural-language search can be added later.

Search must only return content the authenticated user is authorized to see.

---

# 18. Upload System

Support:

- Single file upload
- Multiple files
- Folder upload
- Drag/drop
- Large files
- Resumable uploads
- Upload cancellation
- Retry
- Progress

## Upload pipeline

```text
Client
  |
  v
Upload session
  |
  v
Temporary file
  |
  v
Checksum / validation
  |
  v
Final storage path
  |
  v
Metadata transaction
  |
  v
Background indexing
```

Never expose partially uploaded files as completed files.

If an upload fails:

- Clean up temporary data safely.
- Do not corrupt existing files.
- Allow retry.

---

# 19. Download System

Support:

- Single file download
- Multiple files as ZIP
- Folder download
- Large-file streaming
- HTTP range support where applicable
- Resume-capable downloads

Do not load large files entirely into backend memory.

---

# 20. File Sharing

Support:

- Internal sharing
- Temporary external links
- Expiration time
- Password protection
- Download permission
- View-only permission
- Revoke access
- Access audit

Example:

```text
Share link
https://device.example/share/<secure-token>
```

Tokens must be cryptographically random and non-guessable.

Never expose filesystem paths in public URLs.

---

# 21. Favorites

Users can favorite:

- Files
- Folders
- Photos
- Videos

Favorites should be user-specific.

---

# 22. Trash

Trash must:

- Preserve deleted files.
- Record deletion time.
- Record original path.
- Allow restore.
- Allow permanent delete.
- Allow empty-trash operation.

Trash must not restore a file over another file without conflict handling.

---

# 23. Duplicate File Handling

When uploading a file with the same name:

Provide options:

- Replace
- Keep both
- Cancel

For safer operation, default to keeping both or asking the user.

Use hashes for optional duplicate detection.

---

# 24. Metadata Database

PostgreSQL should contain entities similar to:

```text
users
roles
permissions
user_roles
storage_devices
folders
files
file_versions
shares
share_permissions
favorites
trash_items
audit_logs
upload_sessions
download_sessions
media_metadata
thumbnails
device_sessions
system_settings
```

The schema may be refined during implementation.

---

# 25. File Metadata

Store:

- File ID
- Storage ID
- Parent folder ID
- Original name
- Normalized name
- Relative path
- Extension
- MIME type
- Size
- Hash/checksum
- Created timestamp
- Modified timestamp
- Indexed timestamp
- Owner
- Current state
- Deleted state
- Media metadata where applicable

Never store an absolute host-specific filesystem path as the only reference.

---

# 26. Indexing / Reconciliation

The system must have a background indexing engine.

Responsibilities:

- Discover files.
- Discover folders.
- Detect new files.
- Detect removed files.
- Detect renamed/moved files where possible.
- Update metadata.
- Detect stale database entries.
- Generate media metadata.
- Queue thumbnails.

## Important

Indexing must be:

- Restartable
- Idempotent
- Interruptible
- Resumable
- Safe for millions of files

Do not load the entire filesystem into RAM.

Use pagination/batching.

---

# 27. Recovery Manifest

Store an application recovery manifest on the customer storage.

Example:

```text
.nas-system/
    storage.json
    database-export/
    metadata/
    recovery/
```

The application must never expose `.nas-system` as a normal user folder.

The recovery structure should contain enough information to identify the storage and assist database/index reconstruction.

Do not put secrets/passwords/API keys into the recovery manifest.

---

# 28. Storage Safety

Protect against:

- Path traversal
- Symlink attacks
- Directory traversal
- Malicious filenames
- Special device files
- Unauthorized filesystem access
- Race conditions
- Permission bypass
- Mount-point escape

All paths must be resolved and validated against the configured storage root.

---

# 29. UI/UX Requirements

The UI must feel like a modern commercial product.

Design goals:

- Clean
- Premium
- Fast
- Minimal
- Responsive
- Accessible
- Mobile friendly
- Consistent

Do not build a generic admin dashboard and call it a NAS UI.

The primary experience should feel like:

```text
Google Drive
+
Google Photos
+
Synology-style storage management
```

but with the product's own visual identity.

---

# 30. Main Navigation

Recommended navigation:

```text
Dashboard
Photos
Videos
Files
Shared
Favorites
Recent
Trash
Storage
Users
Activity
Settings
```

Navigation should adapt according to permissions.

---

# 31. Dashboard

Display:

- Storage used
- Free space
- Total space
- Photos
- Videos
- Documents
- Recent files
- Recent uploads
- Shared items
- Storage health
- Connected/disconnected status
- Quick actions

Quick actions:

- Upload
- New folder
- Photos
- Videos
- Files
- Share

---

# 32. File Grid Cards

Cards should show:

- Thumbnail/icon
- Filename
- Type
- Size where useful
- Modified date
- Favorite state
- Shared state
- Selection checkbox

Use real thumbnails for media where available.

Do not show broken image placeholders indefinitely.

---

# 33. File Preview

Preview panel/modal must support:

- Image viewer
- Video player
- Audio player
- PDF viewer
- Text viewer
- Metadata
- Download
- Share
- Favorite
- Rename
- Delete

Unsupported types show:

```text
Preview unavailable

[Download file]
```

---

# 34. Responsive Design

Must work on:

- Desktop
- Laptop
- Tablet
- Mobile

Desktop:

- Sidebar
- Large grid
- Details panel

Tablet:

- Collapsible navigation
- Adaptive grid

Mobile:

- Bottom navigation or compact navigation
- Touch-friendly actions
- Mobile upload
- Photo gallery
- File explorer
- Preview
- Share

No horizontal scrolling for normal application pages.

---

# 35. UI States

Every screen must handle:

- Loading
- Empty
- Error
- Offline
- Unauthorized
- Storage unavailable
- No search results
- Uploading
- Upload failed
- Processing
- Permission denied

Example empty state:

```text
No files yet

Upload your first file or create a folder.

[Upload] [New folder]
```

---

# 36. Notifications

Use non-intrusive toast/notification behavior for:

- Upload complete
- Upload failed
- File renamed
- File moved
- File deleted
- Restore complete
- Share created
- Storage disconnected
- Storage connected
- Background processing completed

Critical system errors should remain visible until acknowledged.

---

# 37. Accessibility

Support:

- Keyboard navigation
- Visible focus
- ARIA labels
- Screen readers
- Sufficient contrast
- Accessible dialogs
- Accessible forms
- Reduced-motion preference
- Touch targets suitable for mobile

---

# 38. Performance Requirements

The UI must remain responsive with:

- 100K+ files
- 1M+ indexed files as an architectural target
- Large folders
- Large videos
- Large uploads

Never render thousands of files simultaneously.

Use:

- Pagination
- Cursor pagination
- Virtualized lists/grids
- Lazy loading
- Thumbnail caching
- Background processing

---

# 39. Security Requirements

Mandatory:

- HTTPS for remote access
- Secure authentication
- Authorization on every protected API
- Password hashing
- Secure random tokens
- Rate limiting
- Input validation
- Path validation
- File upload validation
- MIME/type validation
- Maximum upload limits
- Audit logging
- CSRF protection where cookie authentication is used
- CORS restrictions
- Secure headers
- No filesystem path disclosure
- No stack traces in production API responses

Never trust:

- Filename
- MIME type
- Extension
- User-provided path
- Share token
- Client-side permission information

Authorization must always be server-side.

---

# 40. Malware / Dangerous File Handling

The system should be architected so antivirus scanning can be added.

For V1:

- Do not execute files.
- Do not automatically run uploaded scripts.
- Do not render executable content.
- Treat archives as untrusted.
- Treat office documents as untrusted.
- Sanitize filenames.
- Optionally quarantine suspicious uploads when scanning is available.

---

# 41. Audit Logging

Record important actions:

```text
LOGIN
LOGOUT
FILE_UPLOAD
FILE_DOWNLOAD
FILE_RENAME
FILE_MOVE
FILE_COPY
FILE_DELETE
FILE_RESTORE
FILE_PERMANENT_DELETE
SHARE_CREATE
SHARE_REVOKE
USER_CREATE
USER_UPDATE
USER_DISABLE
STORAGE_CONNECT
STORAGE_DISCONNECT
SETTINGS_CHANGE
```

Audit entries should include:

- Timestamp
- User
- Action
- Target
- Result
- IP/device information where appropriate
- Additional safe metadata

Do not log passwords, tokens, or secrets.

---

# 42. Storage Health

Dashboard should show:

```text
Storage
------------------------
Total       4 TB
Used        2.4 TB
Free        1.6 TB

Status      Healthy
Filesystem  ext4
UUID        ********
```

Low-storage thresholds should be configurable.

Suggested states:

- Normal
- Warning
- Critical
- Full

The application should not abruptly stop without explaining why.

---

# 43. Backup and Disaster Recovery

The architecture must distinguish:

### Original data

Customer files on HDD.

### Metadata

Database records.

### Recovery metadata

Recovery information on the HDD.

Future backup options:

- Second HDD
- USB backup
- Remote backup
- Cloud backup

The architecture must allow these later without redesigning the entire system.

---

# 44. Offline / LAN Operation

The NAS should work on the local network even if internet connectivity is unavailable, provided the local device and authentication services are operational.

Remote access may be unavailable while LAN access continues.

The UI should distinguish:

```text
LAN available
Internet unavailable
Remote access unavailable
```

rather than showing the entire NAS as offline.

---

# 45. Remote Access Architecture

Do not require customers to install a VPN application.

Use a secure outbound connection architecture.

Potential architecture:

```text
Customer NAS
    |
    | outbound TLS/WebSocket
    v
Remote Gateway
    |
    v
Authenticated Client
```

The customer device should preferably establish outbound connections rather than requiring inbound router port forwarding.

Never expose the customer's filesystem directly to the internet.

---

# 46. Mobile Application Readiness

The backend API must be mobile-client friendly.

Mobile features:

- Login
- Photos
- Videos
- Files
- Search
- Upload
- Auto backup
- Download
- Share
- Favorites
- Trash
- User profile

Photo/video auto backup must:

- Show upload status.
- Resume interrupted uploads.
- Avoid duplicate uploads.
- Handle background restrictions.
- Allow Wi-Fi-only configuration.
- Allow mobile-data configuration.
- Respect battery constraints.

---

# 47. API Design

Use REST APIs with consistent responses.

Example:

```text
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/me

GET    /api/files
GET    /api/files/{id}
POST   /api/files/upload
POST   /api/files/{id}/copy
POST   /api/files/{id}/move
PATCH  /api/files/{id}
DELETE /api/files/{id}

GET    /api/folders/{id}/children
POST   /api/folders

GET    /api/search

GET    /api/photos
GET    /api/videos

POST   /api/shares
GET    /api/shares
DELETE /api/shares/{id}

GET    /api/storage
GET    /api/storage/health

GET    /api/admin/users
POST   /api/admin/users
PATCH  /api/admin/users/{id}

GET    /api/audit
```

Exact endpoints can be adjusted during implementation, but API conventions must remain consistent.

---

# 48. API Error Format

Use a consistent error structure:

```json
{
  "timestamp": "2026-09-24T10:00:00Z",
  "status": 404,
  "code": "FILE_NOT_FOUND",
  "message": "The requested file could not be found.",
  "requestId": "..."
}
```

Do not expose internal exceptions.

---

# 49. Concurrency

Multiple users may access the NAS simultaneously.

The backend must handle:

- Concurrent uploads
- Concurrent downloads
- Simultaneous file moves
- Simultaneous rename
- Same file deleted while another user previews it
- Storage disconnect during operation

Use locking/transaction strategies where necessary.

Do not use one global application lock for all file operations.

---

# 50. Background Jobs

Use a background job mechanism for:

- File indexing
- Thumbnail generation
- Video metadata extraction
- Video transcoding
- Duplicate detection
- Cleanup
- Storage reconciliation
- Recovery metadata updates

Background jobs must have:

- Status
- Retry
- Error tracking
- Cancellation where safe
- Idempotency

---

# 51. Media Processing

Use mature media tooling such as FFmpeg where appropriate.

Never replace originals.

Generated artifacts should be stored separately:

```text
.nas-system/
    thumbnails/
    media-cache/
    transcoded/
```

Cache can be regenerated if lost.

---

# 52. Logging

Application logs must be structured.

Log:

- Timestamp
- Level
- Service
- Request ID
- User ID where safe
- Operation
- Duration
- Result

Never log:

- Passwords
- Authentication tokens
- Share secrets
- Private file contents

---

# 53. Observability

Provide health endpoints such as:

```text
/actuator/health
```

Monitor:

- API health
- Database health
- Storage health
- Background jobs
- Disk space
- Memory
- CPU
- Active uploads
- Active downloads
- Error rates

---

# 54. Configuration

Do not hard-code:

- Storage root
- Database credentials
- JWT secrets
- External gateway credentials
- Port
- Upload limits
- Thumbnail settings

Use environment/configuration management.

Secrets must come from secure configuration.

---

# 55. Docker / Deployment

Development should support Docker Compose where practical.

Example:

```text
docker-compose.yml

services:
  backend
  postgres
  frontend
```

Storage should be mounted explicitly.

Do not accidentally mount the host filesystem root.

Production should have documented:

- Installation
- Upgrade
- Backup
- Restore
- Uninstall
- Troubleshooting

---

# 56. Database Migration

Use a migration tool such as Flyway or Liquibase.

Never manually depend on database schema state.

Every schema change must have a migration.

---

# 57. Testing Strategy

Testing is mandatory before declaring a feature complete.

Required levels:

1. Unit tests
2. Integration tests
3. API tests
4. Storage tests
5. Security tests
6. UI tests
7. Responsive tests
8. Media tests
9. Performance tests
10. Recovery tests
11. Failure-injection tests
12. End-to-end tests

---

# 58. Detailed Test Checklist

## Authentication

- [ ] Valid login succeeds.
- [ ] Invalid password fails.
- [ ] Unknown user fails.
- [ ] Disabled user cannot log in.
- [ ] Logout invalidates session/token as designed.
- [ ] Expired session is rejected.
- [ ] Password is never returned in API responses.
- [ ] Password is not logged.
- [ ] Brute-force/rate limiting works.

## RBAC

- [ ] Admin can access admin settings.
- [ ] Normal user cannot access admin settings.
- [ ] User cannot access another user's private files.
- [ ] Shared folder permissions work.
- [ ] Temporary user expires correctly.
- [ ] Expired share cannot be used.
- [ ] Revoked share cannot be used.
- [ ] API authorization cannot be bypassed by changing IDs.

## Storage

- [ ] Storage is detected.
- [ ] Filesystem UUID is recorded.
- [ ] Capacity is correct.
- [ ] Used/free space is correct.
- [ ] Disconnect is detected.
- [ ] UI shows disconnected state.
- [ ] File operations fail safely when storage is disconnected.
- [ ] Reconnection is detected.
- [ ] Same UUID is recognized.
- [ ] Different disk is not incorrectly treated as the old disk.
- [ ] Read-only storage is handled.
- [ ] Low-space warning appears.
- [ ] Full disk is handled gracefully.

## File operations

- [ ] Create folder.
- [ ] Rename file.
- [ ] Rename folder.
- [ ] Move file.
- [ ] Move folder.
- [ ] Copy file.
- [ ] Copy folder.
- [ ] Delete file.
- [ ] Delete folder.
- [ ] Restore from trash.
- [ ] Permanent delete.
- [ ] Multi-select.
- [ ] Bulk delete.
- [ ] Bulk download.
- [ ] Duplicate-name conflict works.
- [ ] Invalid filename is rejected.
- [ ] Path traversal is rejected.
- [ ] Folder cannot be moved into itself.
- [ ] Unicode filenames work.
- [ ] Spaces work.
- [ ] Very long filenames are handled gracefully.

## Images

- [ ] JPG preview.
- [ ] PNG preview.
- [ ] WebP preview.
- [ ] GIF behavior works.
- [ ] HEIC behavior works where decoder exists.
- [ ] TIFF behavior works where decoder exists.
- [ ] RAW behavior is graceful if unsupported.
- [ ] Thumbnail generation works.
- [ ] Broken image is handled gracefully.
- [ ] Zoom works.
- [ ] Slideshow works.
- [ ] Download original works.

## Videos

- [ ] MP4 playback.
- [ ] MOV playback/handling.
- [ ] MKV handling.
- [ ] WebM playback.
- [ ] AVI handling.
- [ ] MPEG handling.
- [ ] M2TS handling.
- [ ] H.264 playback.
- [ ] HEVC handling.
- [ ] AV1 handling where infrastructure supports it.
- [ ] Unsupported codec shows a useful message.
- [ ] Original download works.
- [ ] Seeking works.
- [ ] Large video does not load fully into RAM.
- [ ] HTTP range requests work.
- [ ] Thumbnail generation works.
- [ ] Transcoding/remuxing does not modify original.
- [ ] Transcoding failure does not delete original.

## Audio

- [ ] MP3 playback.
- [ ] M4A playback/handling.
- [ ] FLAC handling.
- [ ] WAV handling.
- [ ] OGG/Opus handling.
- [ ] Metadata display works where available.
- [ ] Unsupported audio shows download option.

## Documents

- [ ] PDF preview.
- [ ] TXT preview.
- [ ] CSV handling.
- [ ] JSON preview.
- [ ] XML preview.
- [ ] Markdown preview.
- [ ] DOCX handling.
- [ ] XLSX handling.
- [ ] PPTX handling.
- [ ] Unsupported document downloads correctly.
- [ ] Uploaded document is never executed.

## Archives

- [ ] ZIP recognized.
- [ ] TAR recognized.
- [ ] GZ recognized.
- [ ] 7Z recognized.
- [ ] RAR recognized.
- [ ] Archive metadata works.
- [ ] Archive download works.
- [ ] Archive extraction, if implemented, prevents zip-slip/path traversal.
- [ ] Malformed archive does not crash the service.

## Unknown files

- [ ] Unknown extension uploads.
- [ ] Unknown extension appears in explorer.
- [ ] Rename works.
- [ ] Move works.
- [ ] Copy works.
- [ ] Delete works.
- [ ] Download works.
- [ ] Share works if permitted.
- [ ] Unknown file cannot crash thumbnail worker.

## Upload

- [ ] Small upload.
- [ ] Large upload.
- [ ] Multiple uploads.
- [ ] Folder upload.
- [ ] Drag/drop upload.
- [ ] Progress is accurate enough for UX.
- [ ] Cancel works.
- [ ] Retry works.
- [ ] Interrupted upload is recoverable.
- [ ] Partial file is not shown as completed.
- [ ] Duplicate handling works.
- [ ] Storage disconnect during upload is safe.
- [ ] Server restart during upload is safe.

## Download

- [ ] Small file.
- [ ] Large file.
- [ ] Multiple-file ZIP.
- [ ] Folder download.
- [ ] Download permission enforced.
- [ ] Range/resume works where implemented.
- [ ] Storage disconnect during download is handled.

## Search

- [ ] Filename search.
- [ ] Extension search.
- [ ] Type filter.
- [ ] Date filter.
- [ ] Size filter.
- [ ] Owner filter.
- [ ] Favorites filter.
- [ ] Search respects authorization.
- [ ] Search handles large result sets.
- [ ] Empty search result has proper UI.

## Sharing

- [ ] Internal share.
- [ ] External share.
- [ ] Expiration.
- [ ] Password protection.
- [ ] View-only.
- [ ] Download enabled.
- [ ] Revoke.
- [ ] Expired link rejected.
- [ ] Invalid token rejected.
- [ ] Token is not predictable.
- [ ] Filesystem path is never exposed.

## Trash

- [ ] Deleted item enters trash.
- [ ] Original location retained.
- [ ] Restore works.
- [ ] Restore conflict handled.
- [ ] Permanent deletion works.
- [ ] Empty trash works.
- [ ] Unauthorized user cannot restore another user's private item.

## Indexing

- [ ] New file discovered.
- [ ] New folder discovered.
- [ ] Removed file reconciled.
- [ ] Existing database entries preserved.
- [ ] Restart during indexing resumes safely.
- [ ] Indexer handles millions of files in batches.
- [ ] Indexer does not exhaust RAM.
- [ ] Duplicate processing does not create duplicate metadata.
- [ ] Thumbnail failures do not stop indexing.

## Recovery

- [ ] Database backup restores.
- [ ] Recovery manifest exists.
- [ ] Storage UUID is recoverable.
- [ ] Re-indexing works after database recreation.
- [ ] Missing metadata can be rebuilt.
- [ ] Cache loss does not destroy originals.
- [ ] Application reinstall can reconnect to existing storage.
- [ ] Wrong storage disk is rejected.

## Security

- [ ] Authentication enforced.
- [ ] Authorization enforced.
- [ ] Path traversal blocked.
- [ ] Symlink escape blocked.
- [ ] SQL injection blocked.
- [ ] XSS protections tested.
- [ ] CSRF protections tested where applicable.
- [ ] CORS restricted.
- [ ] Rate limiting tested.
- [ ] Malicious filenames tested.
- [ ] Oversized upload tested.
- [ ] Malformed media tested.
- [ ] Malicious archive tested.
- [ ] Secrets absent from logs.
- [ ] Filesystem paths not exposed through errors.

## UI

- [ ] Desktop layout.
- [ ] Laptop layout.
- [ ] Tablet layout.
- [ ] Mobile layout.
- [ ] Dark/light theme if implemented.
- [ ] Loading states.
- [ ] Empty states.
- [ ] Error states.
- [ ] Offline states.
- [ ] Storage disconnected state.
- [ ] Toast notifications.
- [ ] Keyboard navigation.
- [ ] Screen-reader labels.
- [ ] Touch-friendly controls.
- [ ] No unnecessary horizontal scrolling.
- [ ] No broken thumbnails.
- [ ] No console errors in normal usage.

## Performance

- [ ] 1,000 files in folder.
- [ ] 10,000 files.
- [ ] 100,000 indexed files.
- [ ] Large image gallery.
- [ ] Large video library.
- [ ] Large file upload.
- [ ] Multiple concurrent uploads.
- [ ] Multiple concurrent downloads.
- [ ] Search performance tested.
- [ ] Thumbnail generation tested under load.
- [ ] API response times measured.
- [ ] Database indexes verified.

## Failure Testing

- [ ] PostgreSQL unavailable.
- [ ] HDD disconnected.
- [ ] HDD reconnects.
- [ ] Network disconnected.
- [ ] Internet unavailable.
- [ ] Backend restarted.
- [ ] Frontend restarted.
- [ ] Media worker crashes.
- [ ] Thumbnail generation fails.
- [ ] Upload interrupted.
- [ ] Download interrupted.
- [ ] Disk becomes read-only.
- [ ] Disk becomes full.
- [ ] Corrupt media file.
- [ ] Corrupt archive.
- [ ] Unexpected application shutdown.

---

# 59. Definition of Done

A feature is NOT complete merely because the happy-path demo works.

A feature is complete only when:

- Backend implementation exists.
- Frontend implementation exists where required.
- Authorization is implemented.
- Error handling is implemented.
- Loading/empty/error states exist.
- Database migration exists.
- Unit tests exist.
- Integration tests exist where appropriate.
- UI behavior is tested.
- Security implications are tested.
- Large-file behavior is tested where relevant.
- Restart behavior is tested.
- Logs are appropriate.
- Documentation exists.
- No secrets are committed.
- No TODO placeholders remain in production paths.
- No fake/mock behavior remains in production paths unless explicitly documented.
- Existing functionality still works.

---

# 60. GitHub Copilot Instructions

Implement this project incrementally, but maintain the complete architecture described here.

## Rules for Copilot

1. Do not generate a fake UI that only looks functional.
2. Every visible action must connect to a real backend behavior or be explicitly marked as not yet implemented.
3. Do not use mock data in production flows.
4. Do not hard-code user permissions.
5. Enforce authorization server-side.
6. Do not store files inside PostgreSQL.
7. Do not load large files completely into memory.
8. Do not expose absolute filesystem paths to users.
9. Never trust client-provided paths.
10. Never trust client-provided MIME types.
11. Never execute uploaded files.
12. Preserve original files when generating thumbnails/transcoded media.
13. Make background jobs restartable.
14. Use database migrations.
15. Add tests with each significant feature.
16. Keep APIs versionable.
17. Keep storage logic behind a storage abstraction.
18. Keep media processing behind a media abstraction.
19. Keep authentication/authorization centralized.
20. Do not introduce unnecessary dependencies.
21. Prefer mature, maintained libraries.
22. Document architectural decisions.
23. Use clear error codes.
24. Use structured logging.
25. Never commit secrets.
26. Avoid TODO-based fake implementations.
27. Do not silently swallow exceptions.
28. Do not silently overwrite files.
29. Do not silently permanently delete files.
30. Preserve backward compatibility when modifying APIs.

---

# 61. Suggested Implementation Order

## Phase 1 — Foundation

- Project structure
- Docker Compose
- PostgreSQL
- Database migrations
- Authentication
- RBAC
- Configuration
- Logging
- Error handling

## Phase 2 — Storage

- Storage detection
- UUID identification
- Mount management
- Storage health
- Storage abstraction
- File/folder model

## Phase 3 — File Explorer

- Folder navigation
- Upload
- Download
- Rename
- Move
- Copy
- Delete
- Trash
- Search

## Phase 4 — Media

- Image thumbnails
- Image viewer
- Video metadata
- Video thumbnails
- Video streaming
- Audio player
- PDF/document previews

## Phase 5 — Sharing

- Internal sharing
- Public temporary links
- Expiration
- Password protection
- Revocation
- Audit

## Phase 6 — Recovery

- Recovery manifest
- Reconciliation
- Re-indexing
- Database backup/restore
- Storage replacement detection

## Phase 7 — Premium UI

- Dashboard
- Gallery
- File explorer
- Mobile responsive layout
- Animations
- Accessibility
- Loading/error/empty states

## Phase 8 — Remote Access

- Secure gateway
- Outbound connection
- Device registration
- Remote authentication
- Secure streaming

## Phase 9 — Mobile

- Mobile API validation
- Photo backup
- Video backup
- Upload queue
- Resume support
- Mobile UX

## Phase 10 — Hardening

- Security testing
- Performance testing
- Failure testing
- Recovery testing
- Load testing
- Production deployment documentation

---

# 62. Important Product Behavior Examples

## Example A — HDD disconnected

```text
HDD disconnected
      |
      v
Storage Manager detects failure
      |
      v
Storage marked DISCONNECTED
      |
      v
UI shows warning
      |
      v
File operations disabled
      |
      v
Metadata remains available
      |
      v
HDD reconnects
      |
      v
Filesystem UUID verified
      |
      v
Storage reconnected
      |
      v
Reconciliation begins
```

## Example B — User uploads 20 GB video

```text
User selects video
        |
        v
Upload session created
        |
        v
Chunks uploaded
        |
        v
Progress displayed
        |
        v
Upload completed
        |
        v
Checksum calculated
        |
        v
Original moved into final location
        |
        v
Metadata committed
        |
        v
Background media analysis
        |
        +--> Thumbnail
        |
        +--> Codec information
        |
        +--> Duration
```

The UI should immediately show the file as processing only after the file is safely committed.

## Example C — Unknown file

```text
backup.xyz
```

The application should still display:

```text
backup.xyz
Unknown file type
Size: 4.2 GB

[Download] [Rename] [Move] [Share] [Delete]
```

No crash. No failed page.

---

# 63. Final Product Quality Requirement

The final application should feel like a real commercial NAS/private-cloud product, not a college project or CRUD demonstration.

The user should be able to:

```text
Connect HDD
   ↓
Register storage
   ↓
Create users
   ↓
Upload files
   ↓
Browse photos
   ↓
Play videos
   ↓
Open documents
   ↓
Search files
   ↓
Share content
   ↓
Access from mobile
   ↓
Disconnect/reconnect HDD
   ↓
Recover/re-index storage
```

All major workflows must be functional, secure, testable, and resilient.

When implementing new functionality, always ask:

> "What happens when this succeeds, fails, is interrupted, the disk disappears, the server restarts, the user lacks permission, or the file is huge?"

The implementation must handle those states deliberately.



# 10. Multi-User Identity, Family Accounts, Temporary Users & Credential Management

## 10.1 Core requirement

Every person using the NAS must have their **own individual account**.

Never use one shared family username/password for multiple people.

Example:

```text
Family NAS

Main Family Admin
  Username: father@example.com

Family Member
  Username: mother@example.com

Family Member
  Username: child@example.com

Temporary User
  Username: guest-abc123
```

Every account must have an independent:

- User ID
- Username
- Email address
- Phone number where required
- Account type
- Password/authentication state
- Permissions
- Storage permissions
- Audit history
- Account status

This allows the system to know exactly which person performed an action.

---

# 10.2 Account types

The system must support at least:

```text
PERMANENT_FAMILY_USER
TEMPORARY_USER
```

The primary family account/device administrator is the main administrative account.

Example:

```text
Home NAS

Main Family Admin
├── Permanent Family User: Person A
├── Permanent Family User: Person B
├── Permanent Family User: Person C
├── Temporary User: Guest 1
└── Temporary User: Guest 2
```

---

# 10.3 Main Family Administrator

The main family user who owns/manages the NAS has administrative authority.

The admin can:

- Create permanent family users.
- Create temporary users.
- Modify user permissions.
- Disable users.
- Re-enable users.
- Reset passwords.
- Initiate password reset.
- Configure storage access.
- Configure shared folders.
- View audit logs.
- View user activity.
- Revoke temporary access.
- Configure temporary-user expiration.
- Configure download/view/edit/delete permissions.
- Manage user email/phone verification.
- Manage device-level security.

The admin must not be able to silently impersonate another user.

Password reset should reset the user's authentication credential rather than reveal the existing password.

---

# 10.4 Permanent family users

A permanent family user is intended to have long-term/lifelong access until explicitly disabled or removed.

Example:

```text
Account Type:
PERMANENT

Expiration:
NONE

Status:
ACTIVE
```

A permanent account does not automatically expire because of time.

The account remains active until:

- Admin disables it.
- Admin removes it.
- User/device security policy disables it.
- Account recovery/security process requires intervention.

---

# 10.5 Permanent-user creation

The main family administrator creates a permanent user.

Required information:

```text
Full Name
Username
Email
Phone Number
Account Type = Permanent
Permissions
Storage Quota
Shared Folder Access
```

The system must verify ownership of the email address.

Recommended flow:

```text
Admin enters:
    Name
    Username
    Email
    Phone
        ↓
System sends OTP to email
        ↓
User verifies OTP
        ↓
Account becomes provisionally created
        ↓
Initial credential workflow
        ↓
User completes first login
        ↓
User MUST create their own password
```

---

# 10.6 Permanent-user initial password requirement

For permanent users, the system should **not permanently assign a common/default password**.

The initial account should be in a:

```text
PASSWORD_SETUP_REQUIRED
```

state.

The user can receive:

- Username
- Account activation instructions
- One-time login/recovery information

The first successful authentication must require the user to set their own password.

Example:

```text
Username:
mother@example.com

Password:
Not yet configured

[Verify email OTP]
       ↓
Create new password
       ↓
Confirm password
       ↓
Account activated
```

Do not send a permanent user's reusable password through SMS/email.

---

# 10.7 Temporary users

Temporary users are intended for controlled, time-limited access.

Examples:

- Guests
- Friends
- Contractors
- Visitors
- Event participants
- Temporary family access
- External collaborators

A temporary user must have an explicit expiration period.

Example:

```text
Temporary User

Username: guest-2026-001
Valid from: 24 Sep 2026
Valid until: 30 Sep 2026
```

At expiration:

```text
TEMPORARY_USER
        ↓
Expiration reached
        ↓
ACCESS REVOKED
```

The user must not continue accessing files after expiration.

---

# 10.8 Family members can create temporary users

A permanent family user should be allowed to create temporary users **if the main administrator grants that permission**.

This is important.

Example:

```text
Main Family Admin
       │
       ├── Permanent User A
       │       │
       │       ├── Temporary User A1
       │       └── Temporary User A2
       │
       ├── Permanent User B
       │       │
       │       └── Temporary User B1
       │
       └── Permanent User C
```

Every temporary user must have an identifiable creator.

Example:

```text
Temporary User:
guest-a1

Created by:
Permanent User A

Created:
24 Sep 2026

Expires:
30 Sep 2026
```

The system must record the creator in the audit trail.

---

# 10.9 Temporary-user ownership

A temporary user should be associated with its creating permanent user.

Required metadata:

```text
temporary_user_id
created_by_user_id
created_at
expires_at
status
```

The creator should normally be able to:

- View their temporary users.
- Edit permissions.
- Extend expiration if allowed.
- Revoke access.
- Reset temporary credentials.
- View activity of temporary users they created.

The main family administrator should have visibility/control over all temporary users on the NAS.

---

# 10.10 Temporary-user permissions

Temporary-user creation must provide a granular permission interface.

Example UI:

```text
Create Temporary User

Name:
[ Guest Rahul                 ]

Email:
[ rahul@example.com           ]

Phone:
[ +91 XXXXX XXXXX             ]

Access duration:

Start:
[ 24 Sep 2026 ]

End:
[ 30 Sep 2026 ]

Permissions:

☑ View
☑ Download
☐ Upload
☐ Edit
☐ Rename
☐ Move
☐ Copy
☐ Delete
☐ Share
☐ Create folders
☐ Favorite
☐ Access Trash

Folders:

☑ Family/Trip-2026
☑ Family/Photos
☐ Private
☐ Admin
```

The actual permission set may be expanded as the application evolves.

---

# 10.11 Permission definitions

At minimum support:

### VIEW

User can:

- Browse allowed files/folders.
- Preview allowed media.
- Stream allowed videos.

### DOWNLOAD

User can download allowed files.

### UPLOAD

User can upload new files into permitted locations.

### EDIT

"Edit" must mean an explicitly supported content operation.

Do not grant arbitrary filesystem modification simply because the UI says "Edit".

### RENAME

User can rename permitted files/folders.

### MOVE

User can move permitted items within allowed locations.

### COPY

User can copy permitted items.

### DELETE

User can move permitted items to trash or delete according to policy.

### SHARE

User can create additional shares only if this permission is granted.

### CREATE_FOLDER

User can create folders in permitted locations.

### FAVORITE

User can mark items as favorites.

### TRASH_ACCESS

User can view/manage trash where permitted.

---

# 10.12 Permission inheritance

Permissions should normally inherit from the selected shared folder.

Example:

```text
Shared Vacation Folder
        │
        ├── Photos
        ├── Videos
        └── Documents
```

A user granted:

```text
VIEW + DOWNLOAD
```

to the Vacation folder receives those permissions for its contents unless an explicit exception is supported.

The application must avoid confusing permission combinations.

---

# 10.13 Permission conflict handling

If a user has:

```text
VIEW
```

but not:

```text
DOWNLOAD
```

then:

```text
Preview      = ALLOWED
Download     = DENIED
```

If:

```text
DOWNLOAD
```

but not:

```text
VIEW
```

the UI should handle this intentionally rather than creating contradictory behavior.

The server must enforce the final effective permission.

Client-side hiding of buttons is not sufficient.

---

# 10.14 Temporary-user credential delivery

Temporary users may receive their credentials through:

- Email
- SMS
- Both email and SMS

The creator can select the delivery method where supported.

Example:

```text
Temporary access created.

Username:
guest-abc123

Temporary password:
********

Expires:
30 Sep 2026, 23:59

[Send by Email]
[Send by SMS]
[Send by Email + SMS]
```

Credentials should never be placed in audit logs.

---

# 10.15 Temporary-user password

For temporary users, the system may generate a random temporary password.

The password can be sent to the verified email/phone channel.

The system should preferably enforce:

```text
Temporary password
        ↓
First login
        ↓
Optional password change
```

Whether temporary users must change the password should be configurable by security policy.

The system must never store the temporary password in plaintext.

---

# 10.16 Temporary share link

A temporary user may also receive a web link.

Example:

```text
https://cloud.example.com/access/<secure-random-token>
```

The link must not contain:

- Password
- Filesystem path
- Database ID that exposes sensitive information
- Predictable sequential identifiers

The link token must be cryptographically random.

The link should be associated with:

```text
Share ID
Created by
Target folder/file
Permissions
Start time
Expiration time
Recipient
Status
```

---

# 10.17 Link + credentials

Where the product supports both:

```text
Web link
+
Username
+
Temporary password
```

the link should identify the correct access flow but should not itself bypass authentication unless explicitly configured as a secure passwordless share.

For the credential-based model:

```text
Open link
   ↓
Login page
   ↓
Username
   ↓
Temporary password / OTP
   ↓
Permission check
   ↓
Access granted
```

This allows access to be revoked centrally.

---

# 10.18 Temporary access expiration

Expiration must be enforced server-side.

Example:

```text
Expires:
30 Sep 2026 23:59:59

After expiration:
    Login denied
    Existing sessions invalidated according to policy
    Share links invalid
    API tokens invalid
    Downloads stopped for new requests
```

Do not rely only on the client device clock.

Use the NAS/server authoritative time.

---

# 10.19 Temporary-user extension

If permitted:

```text
Guest expires tomorrow.

[Extend access]

New expiry:
[05 Oct 2026]

[Confirm]
```

The extension must be audited.

Example audit:

```text
User:
Permanent User A

Action:
TEMPORARY_ACCESS_EXTENDED

Target:
Guest Rahul

Old expiry:
30 Sep 2026

New expiry:
05 Oct 2026
```

---

# 10.20 Permanent-user password reset

Permanent users must have two recovery paths.

### Path A — Admin reset

Main family administrator:

```text
Users
  ↓
Select user
  ↓
Reset password
  ↓
Confirm
  ↓
Send password-reset/activation process
```

The admin should not see the user's existing password.

### Path B — Email OTP recovery

User:

```text
Forgot password
       ↓
Enter username/email
       ↓
OTP sent to verified email
       ↓
Enter OTP
       ↓
Create new password
       ↓
Login
```

The same basic model may be extended to phone verification where supported.

---

# 10.21 OTP authentication

Email OTP must be supported.

Example:

```text
Enter email:
person@example.com

[Send OTP]
```

Then:

```text
OTP sent to:
p***@example.com

Enter 6-digit code:
[______]

[Verify]
```

OTP requirements:

- Short expiration.
- Single use.
- Attempt limit.
- Rate limiting.
- Replay protection.
- Secure random generation.
- Never store plaintext OTP longer than necessary.
- Never log OTP values.

---

# 10.22 Phone verification

Phone numbers should be verified through OTP when phone-based authentication/recovery is enabled.

Example:

```text
Phone:
+91 XXXXX XXXXX

[Send OTP]
```

The phone number must not be displayed fully in normal UI.

Use masking:

```text
+91 ******1234
```

---

# 10.23 Credential notification

For permanent users:

```text
Email:
Account created.

Username:
person@example.com

Please verify your email and create your password.
```

For temporary users:

```text
Email/SMS:

NAS temporary access

Username:
guest-abc123

Temporary password:
********

Access expires:
30 Sep 2026
```

Do not expose sensitive credentials in audit logs.

Avoid putting passwords into URLs.

---

# 10.24 Main family admin password recovery

The primary administrator must have a secure recovery mechanism.

At minimum:

```text
Admin login
    ↓
Forgot password
    ↓
Verified email OTP
    ↓
Create new password
```

A future version may support:

- Recovery codes
- Trusted recovery device
- Hardware security key
- Secondary verified phone
- Offline recovery procedure

Recovery mechanisms must not create a privilege-escalation vulnerability.

---

# 10.25 Account status

Accounts should have states:

```text
PENDING
ACTIVE
PASSWORD_SETUP_REQUIRED
DISABLED
LOCKED
EXPIRED
DELETED
```

Temporary users additionally have:

```text
TEMPORARY_ACTIVE
TEMPORARY_EXPIRED
TEMPORARY_REVOKED
```

---

# 10.26 Login audit

Every authentication attempt should be audited appropriately.

Examples:

```text
LOGIN_SUCCESS
LOGIN_FAILED
OTP_REQUESTED
OTP_VERIFIED
OTP_FAILED
PASSWORD_CHANGED
PASSWORD_RESET_REQUESTED
PASSWORD_RESET_COMPLETED
ACCOUNT_LOCKED
ACCOUNT_DISABLED
SESSION_REVOKED
```

Do not record passwords or OTP values.

---

# 10.27 User activity audit

Every significant file operation must identify the actual user.

Example:

```text
2026-09-24 21:14
User: Rahul
Account: guest-abc123
Created by: Vijay
Action: FILE_DOWNLOAD
File: Family/Vacation/video.mp4
Result: SUCCESS
```

For a permanent user:

```text
User: Mother
Account: mother@example.com
Action: FILE_DELETE
File: Family/Photos/photo.jpg
Result: SUCCESS
```

This makes accountability possible.

---

# 10.28 Temporary-user audit hierarchy

The audit system must preserve the relationship:

```text
Main Family Admin
        │
        ├── Permanent User A
        │       │
        │       ├── Temporary User A1
        │       └── Temporary User A2
        │
        └── Permanent User B
                │
                └── Temporary User B1
```

For each temporary account, the system must be able to answer:

1. Who created it?
2. When was it created?
3. Who modified it?
4. What permissions were granted?
5. Which files/folders could it access?
6. When did access expire?
7. Was it revoked early?
8. What actions did the temporary user perform?
9. Which NAS/device was accessed?
10. Which authentication method was used?

---

# 10.29 User-management UI

Main admin should have:

```text
Users
──────────────────────────────────────

Name          Type          Status
──────────────────────────────────────
Vijay         Admin         Active
Mother        Permanent     Active
Father        Permanent     Active
Rahul         Temporary     Active
Guest 2       Temporary     Expired
```

Actions:

```text
[View]
[Edit]
[Permissions]
[Reset Password]
[Disable]
[Revoke]
[Audit]
```

---

# 10.30 Permanent user detail page

Show:

```text
User
────────────────────────

Name:
Mother

Username:
mother@example.com

Email:
m***@example.com

Phone:
+91 ******1234

Type:
Permanent

Status:
Active

Created:
24 Sep 2026

Last login:
Today 8:21 PM

Temporary users created:
3

Storage:
450 GB / 1 TB
```

---

# 10.31 Temporary user detail page

Show:

```text
Temporary User
────────────────────────

Name:
Rahul

Username:
guest-abc123

Created by:
Mother

Created:
24 Sep 2026

Expires:
30 Sep 2026

Status:
Active

Permissions:
✓ View
✓ Download
✗ Upload
✗ Edit
✗ Delete

Accessible folders:
Family/Vacation

Last activity:
Today 9:12 PM
```

---

# 10.32 User quotas

Optional but recommended:

```text
Storage quota:
100 GB

Used:
32 GB

Remaining:
68 GB
```

Quota enforcement must occur server-side.

Temporary users may optionally have separate quotas.

---

# 10.33 Security rules for user creation

A permanent family user must not automatically receive administrator privileges.

Permissions should be separate from account type.

For example:

```text
Account type:
PERMANENT_FAMILY_USER

Can create temporary users:
YES

Can manage other permanent users:
NO

Can reset passwords:
NO

Can view audit:
LIMITED
```

The main admin decides which capabilities are delegated.

---

# 10.34 Delegated temporary-user creation

The admin should be able to configure:

```text
Family Member Permissions

☑ Can create temporary users
☑ Can manage own temporary users
☐ Can manage other family members
☐ Can reset permanent-user passwords
☐ Can view all audit logs
☑ Can create shares
```

This avoids making every permanent family user an administrator.

---

# 10.35 Temporary-user security boundary

A temporary user created by Permanent User A must not automatically receive access to:

- Permanent User B's private files.
- Permanent User B's temporary users.
- Administrator settings.
- Other users' audit logs.
- Device configuration.
- PostgreSQL.
- Filesystem paths.
- Other users' credentials.

The temporary user's permissions must be limited to the explicitly selected resources.

---

# 10.36 Testing — User Accounts

- [ ] Every user receives a unique user ID.
- [ ] Usernames cannot be duplicated.
- [ ] Two family members cannot share the same account.
- [ ] Permanent user creation works.
- [ ] Permanent user email verification works.
- [ ] Permanent user phone verification works.
- [ ] Permanent user starts in password-setup state.
- [ ] Permanent user can create their own password.
- [ ] Permanent user can log in after password setup.
- [ ] Wrong password is rejected.
- [ ] Disabled user cannot log in.
- [ ] Temporary user creation works.
- [ ] Permanent family user can create a temporary user when permitted.
- [ ] Permanent family user cannot create temporary users when permission is denied.
- [ ] Temporary user has a creator relationship.
- [ ] Temporary user receives configured permissions.
- [ ] Temporary user cannot exceed permissions.
- [ ] Temporary user expires automatically.
- [ ] Expired temporary user cannot log in.
- [ ] Revoked temporary user cannot log in.
- [ ] Temporary user's sessions are handled correctly after revocation.
- [ ] Temporary share links expire.
- [ ] Temporary share links can be revoked.
- [ ] Temporary password is never stored in plaintext.
- [ ] Temporary password is never logged.
- [ ] Permanent password is never sent as plaintext by email/SMS.
- [ ] Permanent password reset works.
- [ ] Admin password reset does not reveal old password.
- [ ] Email OTP login/recovery works.
- [ ] Invalid OTP is rejected.
- [ ] Expired OTP is rejected.
- [ ] OTP cannot be reused.
- [ ] OTP brute-force attempts are rate-limited.
- [ ] Phone OTP works where enabled.
- [ ] Email address is verified before using it for recovery.
- [ ] Phone number is verified before using it for recovery.
- [ ] User audit records identify the correct user.
- [ ] Temporary-user audit identifies the creator.
- [ ] File activity identifies the user who performed it.
- [ ] Admin can view appropriate audit records.
- [ ] Non-admin cannot access restricted audit records.
- [ ] Permanent users cannot access other permanent users' private data.
- [ ] Temporary users cannot access unassigned folders.
- [ ] A permanent user cannot escalate their own permissions through API manipulation.
- [ ] User deletion/disable behavior preserves required audit history.
- [ ] Username/email/phone uniqueness rules work.
- [ ] Password policy is enforced.
- [ ] Session revocation works after password reset where required.
