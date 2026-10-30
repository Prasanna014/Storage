# Systemd Service Validation

## Current Service

[infrastructure/systemd/mynas.service](../infrastructure/systemd/mynas.service) is a template. The Raspberry Pi installer renders it using the configured install, data, and backup paths. Do not copy the template directly because its `@...@` placeholders must be replaced.

Install and update it through the repository installer:

```bash
sudo env MYNAS_INSTALL_ROOT=/opt/mynas MYNAS_DATA_ROOT=/mnt/mynas-data bash scripts/install-raspberry-pi.sh
sudo systemctl status mynas.service
sudo journalctl -u mynas.service -f
```

Concrete example files are included in [deployment/systemd](systemd). `backend.service` is usable after environment configuration. `frontend.service` and `worker.service` are explicitly non-enableable placeholders because the current repository has no separate frontend or worker executable. `postgresql.service` is a package-managed dependency note, not a replacement for the Raspberry Pi OS PostgreSQL unit.

## Backend Service

The existing `mynas.service` is the backend service. There is no separate frontend service: Nest serves `frontend/web`.

## Frontend Service

Not required for current code. A future static-server/reverse-proxy service belongs in front of the backend for TLS; no such configuration exists.

## Worker Service Example: Do Not Enable Yet

```ini
[Unit]
Description=MyNAS worker (requires implementation)
After=network-online.target postgresql.service mynas.service

[Service]
User=mynas
Group=mynas
EnvironmentFile=/etc/mynas/mynas.env
WorkingDirectory=/opt/mynas/backend
ExecStart=/usr/bin/node /opt/mynas/backend/dist/worker.js
Restart=on-failure
```

No `dist/worker.js` exists. This example cannot be enabled until worker code exists.

## PostgreSQL Service

Raspberry Pi OS package installation provides `postgresql.service`:

```bash
sudo systemctl enable --now postgresql.service
sudo systemctl status postgresql.service
```

Current MyNAS systemd service does not depend on PostgreSQL because current runtime does not use it.