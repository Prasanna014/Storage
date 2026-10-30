# MyNAS Raspberry Pi Deployment Package

This directory is an evidence-based deployment package for the current repository. It does not claim that missing platform components are implemented.

## Current Verdict: LAN Prototype With Private Tailscale Access

Today, an operator can manually prepare a Raspberry Pi OS 64-bit device, mount an external ext4 data disk (and a separate backup disk for full backups), install Node.js 22 and build tools, configure environment variables, build the NestJS service, start the local web/API server, and access it from a laptop or mobile browser on the LAN. Private remote browser access is available through Tailscale Serve HTTPS for approved tailnet devices, without router port forwarding.

The complete appliance described in the requirements cannot be deployed today. PostgreSQL is not used for application runtime metadata, disk mounting remains manual, independent worker/indexer services are absent, the MyNAS public account-based gateway is absent, and no native mobile app exists. Tailscale is a private-network dependency, not a MyNAS-operated remote gateway.

## Deployment Documents

- [Raspberry Pi From-Scratch Installation](RASPBERRY_PI_FROM_SCRATCH.md)
- [Remote Access and UI Testing](REMOTE_ACCESS_AND_UI_TESTING.md)
- [Installation Guide](INSTALLATION_GUIDE.md)
- [Database Deployment](DATABASE_DEPLOYMENT.md)
- [Network Access](NETWORK_ACCESS.md)
- [Local Network Test Guide](LOCAL_NETWORK_TESTING.md)
- [Folder Structure](FOLDER_STRUCTURE.md)
- [Systemd Services](SYSTEMD_SERVICES.md)
- [Docker Deployment](DOCKER_DEPLOYMENT.md)
- [Raspberry Pi Readiness](RASPBERRY_PI_READINESS.md)
- [Missing Deployment Roadmap](../Missing_RaspberryPi_Deployment/README.md)

## Evidence

- API/web port and `/api` prefix: [backend/src/main.ts](../backend/src/main.ts)
- Runtime persistence: [backend/src/auth.service.ts](../backend/src/auth.service.ts) and [backend/src/nas.service.ts](../backend/src/nas.service.ts)
- Existing Pi installer: [scripts/install-raspberry-pi.sh](../scripts/install-raspberry-pi.sh)
- Container image and Compose deployment: [backend/Dockerfile](../backend/Dockerfile) and [infrastructure/docker/docker-compose.yml](../infrastructure/docker/docker-compose.yml)
- Existing systemd unit: [infrastructure/systemd/mynas.service](../infrastructure/systemd/mynas.service)
- PostgreSQL schema and committed migrations: [backend/prisma/schema.prisma](../backend/prisma/schema.prisma)

Do not expose the current service to the Internet or add router port forwarding.