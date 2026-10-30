# Database Deployment Gap

Feature: Runtime PostgreSQL persistence and automatic schema deployment.

Reason: Current Nest services store users, metadata, shares, uploads, backups, and audit data as JSON; Prisma schema is not used and migrations are absent.

Required Files: `backend/src/database/prisma.service.ts`, repositories, `backend/prisma/migrations/*`, `backend/prisma/seed.ts`, migration runner.

Required Scripts: `scripts/migrate-database.sh`, `scripts/backup-database.sh`, `scripts/restore-database.sh`.

Required Folders: `/var/lib/mynas/postgres-backups`, `/opt/mynas/migrations`.

Required Database Changes: Apply initial schema; add ACL, device, job, media, backup verification, quota, contact verification, and recovery tables/indexes.

Required APIs: No public replacement initially; internal repositories must replace JSON persistence transactionally.

Required Testing: Empty database initialization, migration upgrade, backup/restore, concurrent metadata operations, corruption recovery.

Priority: CRITICAL.