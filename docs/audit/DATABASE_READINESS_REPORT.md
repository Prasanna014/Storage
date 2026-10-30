# Database Readiness Report

## Verdict: MISSING

**Document sections:** 0.2-0.4, 24-26, 43, 47, 49, 54-56.

| Requirement | Status | Evidence Files | Explanation | Missing Work |
|---|---|---|---|---|
| PostgreSQL schema design | PLANNED_ONLY | `backend/prisma/schema.prisma` | Prisma schema declares users, sessions, storage, folders, files, shares, favorites, uploads, and audit logs. | Validate schema, generate client, use it at runtime. |
| Database creation | PARTIALLY_IMPLEMENTED | `infrastructure/docker/docker-compose.yml` | Compose can create development PostgreSQL service. | Pi installation database provisioning and secure credentials. |
| Migrations/upgrade path | MISSING | `database/migrations/` is empty | No Prisma migration files or deploy command integration. | Initial migration, migration deployment step, rollback/upgrade policy. |
| Runtime database persistence | MISSING | `backend/src/auth.service.ts`, `backend/src/nas.service.ts` | Runtime reads/writes JSON files under `MYNAS_DATA_ROOT`; Prisma is not injected or used. | Repository layer and transactional Prisma implementation. |
| Tables/indexes/constraints | PLANNED_ONLY | `backend/prisma/schema.prisma` | Several models and indexes exist declaratively. | Apply migrations, add permissions/quotas/device/media/download/recovery entities and required indexes. |
| Roles/permissions/seed data | MISSING | None | Only coarse application enum roles and bootstrap JSON administrator exist. | DB role/permission model, seed admin/setup workflow, least-privileged DB user. |
| Empty-instance initialization | MISSING | None | No command applies migrations and seeds an empty PostgreSQL instance. | `prisma migrate deploy` plus bootstrap/seeding service. |