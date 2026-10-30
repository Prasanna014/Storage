# Database Deployment

## Current Database Status

The repository contains a declarative PostgreSQL Prisma schema, committed baseline/family migrations, a Prisma client service, and an administrator database-health endpoint. Authentication and NAS metadata remain in JSON compatibility mode until the repository migration is completed.

## Planned Database

| Item | Value |
|---|---|
| Database name | `mynas` |
| Application database user | `mynas_app` |
| Owner/migration user | `mynas_owner` |
| Server | `127.0.0.1:5432` |
| Schema | `public` |

## Current Creation Commands

Copy and change passwords before use:

```bash
sudo -u postgres psql -v ON_ERROR_STOP=1 -f /opt/mynas/deployment/database/00-create-role-and-db.sql
```

Startup validation:

```bash
sudo -u postgres psql -d mynas -c 'SELECT current_database(), current_user;'
sudo -u postgres psql -d mynas -c '\du'
```

## Migration Commands

Migrations are now committed and can initialize the planned schema. Runtime repositories are not fully migrated yet, so keep `MYNAS_DATABASE_REQUIRED=false` until that work is complete.

Future required sequence:

```bash
cd /opt/mynas/backend
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
node dist/database/seed.js
```

## Seed Commands

No seed script exists. The current initial administrator is created in JSON storage on first service startup from `MYNAS_INITIAL_ADMIN_USERNAME` and `MYNAS_INITIAL_ADMIN_PASSWORD`.

## Required Database Work

1. Replace JSON stores in authentication, NAS metadata, shares, uploads, favorites, backups, and audit logging.
2. Add a first-run database bootstrap/seed command.
3. Add backup, restore, integrity validation, and schema-upgrade tests.