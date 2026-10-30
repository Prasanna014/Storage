# Docker Deployment Validation

## Current Status: PARTIAL

[infrastructure/docker/docker-compose.yml](../infrastructure/docker/docker-compose.yml) defines PostgreSQL and the combined backend/static-web service with persistent data and backup mounts. Workers, a reverse proxy, and a remote gateway are not included yet.

The Compose topology now includes PostgreSQL and the API/static web service. It still does not include workers, indexers, a remote gateway, or TLS termination.

Create `.env` beside the Compose file with strong secrets, mount the external disk, then run:

```bash
cd /opt/mynas/infrastructure/docker
docker compose up -d --build
docker compose ps
```

The web/API endpoint is `http://<pi-ip>:3000`. The Compose API uses `/mnt/mynas-data` for customer content and `/mnt/mynas-backups` for full-content backup snapshots. Both host paths must already exist and be mounted; Compose is configured not to create missing bind-source paths. The API container refuses startup if the data bind is not a mount. Never use the host root as a volume.

The container runs as UID/GID 1000 by default. Before starting it, make the mounted roots writable by that UID/GID, or set `MYNAS_UID` and `MYNAS_GID` in `.env`; Compose applies those values to the API container. Keep the database password, initial administrator credentials, and secret keys unique and private. Set `MYNAS_PUBLIC_URL` to the canonical HTTPS origin when using Tailscale Serve so generated file-share URLs use HTTPS.

## Required Future Compose Topology

- `postgres`: named database volume, localhost-only or internal network.
- `api`: Node API image with explicit customer data volume mount at `/mnt/mynas-data`.
- `worker`: separate resource-limited job processor.
- `proxy`: TLS termination/static files/routing.
- `gateway-client`: outbound remote tunnel only after secure gateway is implemented.
- `backups`: explicit host/disk path, never host `/`.

Required volume categories: PostgreSQL data, customer HDD mount, system backup path, cache/tmp path, and readonly web assets. Do not mount the host root filesystem.