-- Family storage, quota, private-root, ACL, and password setup extension.
-- Apply after the baseline Prisma schema migration has created "User", "StorageDevice", and "Folder".
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordSetupRequired" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "StorageQuota" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "storageId" TEXT NOT NULL REFERENCES "StorageDevice"("id") ON DELETE CASCADE,
  "limitBytes" BIGINT NOT NULL CHECK ("limitBytes" >= 0),
  "allocatedById" TEXT NOT NULL,
  "allocationMode" TEXT NOT NULL DEFAULT 'CUSTOM',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StorageQuota_userId_storageId_key" UNIQUE ("userId", "storageId")
);
CREATE INDEX IF NOT EXISTS "StorageQuota_storageId_limitBytes_idx" ON "StorageQuota"("storageId", "limitBytes");

CREATE TABLE IF NOT EXISTS "UserUsage" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "usedBytes" BIGINT NOT NULL DEFAULT 0 CHECK ("usedBytes" >= 0),
  "reservedBytes" BIGINT NOT NULL DEFAULT 0 CHECK ("reservedBytes" >= 0),
  "recalculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "UserStorage" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "storageId" TEXT NOT NULL REFERENCES "StorageDevice"("id") ON DELETE CASCADE,
  "relativeRoot" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserStorage_userId_storageId_key" UNIQUE ("userId", "storageId"),
  CONSTRAINT "UserStorage_storageId_relativeRoot_key" UNIQUE ("storageId", "relativeRoot")
);

CREATE TABLE IF NOT EXISTS "SharedFolder" (
  "id" TEXT PRIMARY KEY,
  "folderId" TEXT NOT NULL UNIQUE REFERENCES "Folder"("id") ON DELETE CASCADE,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS "FolderPermission" (
  "folderId" TEXT NOT NULL REFERENCES "Folder"("id") ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "canView" BOOLEAN NOT NULL DEFAULT true,
  "canDownload" BOOLEAN NOT NULL DEFAULT false,
  "canUpload" BOOLEAN NOT NULL DEFAULT false,
  "canRename" BOOLEAN NOT NULL DEFAULT false,
  "canMove" BOOLEAN NOT NULL DEFAULT false,
  "canCopy" BOOLEAN NOT NULL DEFAULT false,
  "canDelete" BOOLEAN NOT NULL DEFAULT false,
  "canShare" BOOLEAN NOT NULL DEFAULT false,
  "canCreateFolder" BOOLEAN NOT NULL DEFAULT false,
  "canFavorite" BOOLEAN NOT NULL DEFAULT true,
  "canAccessTrash" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3),
  PRIMARY KEY ("folderId", "userId")
);
CREATE INDEX IF NOT EXISTS "FolderPermission_userId_expiresAt_idx" ON "FolderPermission"("userId", "expiresAt");

CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" >= 0),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken"("userId", "expiresAt");