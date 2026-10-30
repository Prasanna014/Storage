# Missing Raspberry Pi Deployment Roadmap

This roadmap lists deployment requirements not proven by current repository evidence. Each category contains required files, scripts, folders, database/API changes, tests, dependencies, and priority.

| Category | Primary Blocker | Priority |
|---|---|---|
| [Database](Database/README.md) | PostgreSQL is schema-only and unused by runtime | CRITICAL |
| [Storage](Storage/README.md) | No safe disk discovery/mount/reconnect manager | CRITICAL |
| [Backend](Backend/README.md) | No worker/indexer/media service architecture | CRITICAL |
| [Frontend](Frontend/README.md) | No first-boot/storage setup and incomplete appliance states | HIGH |
| [Deployment](Deployment/README.md) | Installer cannot bootstrap a fresh Pi or safely update | CRITICAL |
| [Infrastructure](Infrastructure/README.md) | No TLS, mDNS, monitoring, or remote gateway | CRITICAL |
| [Testing](Testing/README.md) | Pi/storage/failure/security acceptance tests absent | CRITICAL |
| [Security](Security/README.md) | Remote TLS and production security controls incomplete | CRITICAL |