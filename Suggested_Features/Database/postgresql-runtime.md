# PostgreSQL Runtime

Feature Name: Production metadata persistence and migrations.

Reason It Is Needed: Sections 0.2, 24-26, and 56 require PostgreSQL and database migrations; the current runtime persists JSON files.

Business Value: Safe concurrent operations, searchable metadata, recoverable upgrades, and reliable audit records.

Suggested Folder: `backend/src/database/` and `backend/prisma/migrations/`.

Suggested Files: `prisma.service.ts`, repositories, `seed.ts`, migration SQL, migration deployment service.

Suggested Database Changes: Apply the current schema, then add ACL, contact verification, device, job, media, backup, and quota models with constraints/indexes.

Suggested APIs: No external API change required initially; replace internal JSON persistence behind repositories.

Suggested Tests: empty initialization, schema migration, rollback procedure, transaction/concurrency, backup/restore.

Dependencies: PostgreSQL provisioning and Prisma engine availability.

Priority: CRITICAL.