# Folder Structure Validation

## Current Runtime Folders

The API auto-creates the following beneath `MYNAS_DATA_ROOT`:

```text
files/
.nas-system/
  trash/
  thumbnails/
  uploads/
  quarantine/
  storage.json
  device.json
```

It also creates JSON indexes for files, shares, favorites, users, uploads, audit entries, and backups. This is current prototype behavior, not the required PostgreSQL architecture.

## Recommended Pi Layout

```text
/opt/mynas/
  app/                 # repository/app binaries
  config/              # non-secret application configuration
  logs/                # structured service logs
  cache/               # regenerable media cache
  tmp/                 # temporary processing
  backups/             # metadata/config backups
/var/lib/mynas/        # system-owned application state
/mnt/mynas-data/       # customer HDD/SSD mount
  files/
  .nas-system/
```

## Creation Script

Use the following on the Pi after the external disk is confirmed and mounted:

```bash
sudo install -d -m 0750 /opt/mynas/{app,config,logs,cache,tmp,backups}
sudo install -d -m 0750 /var/lib/mynas
sudo install -d -o mynas -g mynas -m 0750 /mnt/mynas-data/{files,.nas-system}
```

The executable version is [deployment/scripts/create-runtime-folders.sh](scripts/create-runtime-folders.sh). It deliberately refuses to create customer data folders if the configured mount root does not already exist; it cannot validate that the directory is the intended external disk because that storage-manager functionality is missing.

Missing auto-creation: `/opt/mynas/logs`, cache, temp, application data, and explicit backup root creation are not implemented by current installer/runtime.