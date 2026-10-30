CREATE TYPE "Role" AS ENUM ('ADMIN', 'FAMILY_USER', 'TEMPORARY_USER');
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'DISABLED', 'EXPIRED');
CREATE TYPE "StorageState" AS ENUM ('CONNECTED', 'DISCONNECTED', 'MOUNTING', 'MOUNT_FAILED', 'READ_ONLY', 'LOW_SPACE', 'FULL', 'UNKNOWN');
CREATE TYPE "FileState" AS ENUM ('ACTIVE', 'TRASHED', 'QUARANTINED');
CREATE TYPE "SharePermission" AS ENUM ('VIEW', 'DOWNLOAD');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "email" TEXT,
  "displayName" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'FAMILY_USER',
  "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3),
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE TABLE "Session" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Session_tokenId_key" ON "Session"("tokenId");
CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId", "expiresAt");

CREATE TABLE "StorageDevice" (
  "id" TEXT NOT NULL,
  "filesystemUuid" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "mountPoint" TEXT NOT NULL,
  "filesystemType" TEXT NOT NULL,
  "totalBytes" BIGINT NOT NULL,
  "usedBytes" BIGINT NOT NULL DEFAULT 0,
  "state" "StorageState" NOT NULL DEFAULT 'UNKNOWN',
  "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StorageDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StorageDevice_filesystemUuid_key" ON "StorageDevice"("filesystemUuid");

CREATE TABLE "Folder" (
  "id" TEXT NOT NULL,
  "storageId" TEXT NOT NULL,
  "parentId" TEXT,
  "name" TEXT NOT NULL,
  "normalized" TEXT NOT NULL,
  "relativePath" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Folder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Folder_relativePath_key" ON "Folder"("relativePath");
CREATE UNIQUE INDEX "Folder_storageId_parentId_normalized_key" ON "Folder"("storageId", "parentId", "normalized");

CREATE TABLE "File" (
  "id" TEXT NOT NULL,
  "storageId" TEXT NOT NULL,
  "parentId" TEXT,
  "ownerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "normalized" TEXT NOT NULL,
  "relativePath" TEXT NOT NULL,
  "extension" TEXT,
  "mimeType" TEXT,
  "size" BIGINT NOT NULL,
  "checksum" TEXT,
  "state" "FileState" NOT NULL DEFAULT 'ACTIVE',
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "File_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "File_relativePath_key" ON "File"("relativePath");
CREATE UNIQUE INDEX "File_storageId_parentId_normalized_state_key" ON "File"("storageId", "parentId", "normalized", "state");
CREATE INDEX "File_ownerId_state_modifiedAt_idx" ON "File"("ownerId", "state", "modifiedAt");

CREATE TABLE "Share" (
  "id" TEXT NOT NULL,
  "fileId" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "permission" "SharePermission" NOT NULL DEFAULT 'DOWNLOAD',
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Share_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Share_tokenHash_key" ON "Share"("tokenHash");

CREATE TABLE "Favorite" (
  "userId" TEXT NOT NULL,
  "fileId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Favorite_pkey" PRIMARY KEY ("userId", "fileId")
);

CREATE TABLE "UploadSession" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "storageId" TEXT NOT NULL,
  "relativePath" TEXT NOT NULL,
  "expectedSize" BIGINT NOT NULL,
  "receivedSize" BIGINT NOT NULL DEFAULT 0,
  "checksum" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UploadSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "UploadSession_userId_expiresAt_idx" ON "UploadSession"("userId", "expiresAt");

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "result" TEXT NOT NULL,
  "ipAddress" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_storageId_fkey" FOREIGN KEY ("storageId") REFERENCES "StorageDevice"("id") ON DELETE RESTRICT;
ALTER TABLE "Folder" ADD CONSTRAINT "Folder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Folder"("id") ON DELETE RESTRICT;
ALTER TABLE "File" ADD CONSTRAINT "File_storageId_fkey" FOREIGN KEY ("storageId") REFERENCES "StorageDevice"("id") ON DELETE RESTRICT;
ALTER TABLE "File" ADD CONSTRAINT "File_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Folder"("id") ON DELETE SET NULL;
ALTER TABLE "File" ADD CONSTRAINT "File_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT;
ALTER TABLE "Share" ADD CONSTRAINT "Share_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "File"("id") ON DELETE CASCADE;
ALTER TABLE "Share" ADD CONSTRAINT "Share_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT;
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "File"("id") ON DELETE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL;