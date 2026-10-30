# Storage Deployment Gap

Feature: Safe Raspberry Pi disk discovery, registration, mount management, and reconnection.

Reason: Current service accepts a configured path but cannot identify a real HDD/SSD, validate filesystem UUID, or react to disconnect/reconnect events.

Required Files: `backend/src/storage/device-discovery.service.ts`, `mount-manager.service.ts`, `storage-health.service.ts`, udev integration.

Required Scripts: `scripts/register-storage.sh`, `scripts/validate-storage.sh`.

Required Folders: Configurable mount root such as `/mnt/mynas-data`; system state under `/var/lib/mynas`.

Required Database Changes: Registered device UUID, filesystem type, mount history, health state, last seen, capacity telemetry.

Required APIs: `GET /api/setup/disks`, `POST /api/setup/storage/register`, `GET /api/storage/devices`, storage event stream.

Required Testing: Existing data preservation, wrong disk rejection, unsupported filesystem, read-only/full disk, disconnect/reconnect, symlink escape.

Priority: CRITICAL.