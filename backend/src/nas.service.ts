import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, generateKeyPairSync, randomBytes } from 'crypto';
import { accessSync, constants, copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statfsSync, statSync, truncateSync, writeFileSync } from 'fs';
import { basename, dirname, extname, join, resolve } from 'path';
import { spawnSync } from 'child_process';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
import { AuthService } from './auth.service';

export interface NasFile {
  id: string;
  name: string;
  type: 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';
  size: number;
  modifiedAt: string;
  owner: string;
  ownerId: string;
  parentId?: string;
  relativePath?: string;
  shared: boolean;
  isFolder?: boolean;
}

export interface TrashedFile {
  file: NasFile;
  trashedAt: string;
  trashedBy: string;
}

export type MediaJobState = 'pending' | 'processing' | 'completed' | 'failed';

export interface MediaJob {
  fileId: string;
  category: NasFile['type'];
  mimeType?: string;
  state: MediaJobState;
  outcome?: 'thumbnail-generated' | 'unsupported';
  error?: string;
  createdAt: string;
  updatedAt: string;
}

interface Favorite {
  fileId: string;
  userId: string;
  createdAt: string;
}

type SharePermission = 'VIEW' | 'DOWNLOAD';

interface FileShare {
  id: string;
  fileId: string;
  ownerId: string;
  tokenHash: string;
  permission: SharePermission;
  createdAt: string;
  expiresAt?: string;
  revokedAt?: string;
}

export interface FamilyShare {
  id: string;
  fileId: string;
  ownerId: string;
  recipientUserId: string;
  permission: SharePermission;
  createdAt: string;
  expiresAt?: string;
  revokedAt?: string;
}

export interface FolderPermission {
  folderId: string;
  userId: string;
  canView: boolean;
  canDownload: boolean;
  canUpload: boolean;
  expiresAt?: string;
  createdAt: string;
}

export interface FileVersion {
  id: string;
  fileId: string;
  ownerId: string;
  name: string;
  size: number;
  createdAt: string;
  createdBy: string;
}

interface UploadSession {
  id: string;
  ownerId: string;
  parentId?: string;
  owner: string;
  name: string;
  expectedSize: number;
  receivedSize: number;
  mimeType?: string;
  createdAt: string;
  expiresAt: string;
}

export interface QuarantinedItem {
  id: string;
  name: string;
  ownerId: string;
  owner: string;
  size: number;
  source: 'multipart' | 'resumable';
  scannerStatus: 'rejected';
  quarantinedAt: string;
}

export interface BackupJob {
  id: string;
  name: string;
  retentionCount: number;
  createdAt: string;
  createdBy: string;
  lastRunAt?: string;
  lastResult?: 'completed' | 'failed';
  lastSnapshotId?: string;
  lastError?: string;
}

export interface StorageManifest {
  schemaVersion: 1;
  storageId: string;
  rootBasename: string;
  filesystem: {
    device: string | null;
    uuid: null;
  };
  registeredAt: string;
  lastSeenAt: string;
}

interface DeviceRecord {
  schemaVersion: 1;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
  enrollment: {
    requestId: string;
    publicKey: string;
    createdAt: string;
  };
  remoteAccess: {
    enabled: boolean;
    endpoint?: string;
    configuredAt?: string;
  };
}

type RemoteAccessStatus = 'not configured' | 'disconnected' | 'configured';

@Injectable()
export class NasService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly startedAt = Date.now();
  private readonly filesRoot = join(this.root, 'files');
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly trashRoot = join(this.systemRoot, 'trash');
  private readonly indexPath = join(this.root, '.mynas-index.json');
  private readonly trashIndexPath = join(this.root, '.mynas-trash.json');
  private readonly favoritesPath = join(this.root, '.mynas-favorites.json');
  private readonly sharesPath = join(this.systemRoot, 'shares.json');
  private readonly familySharesPath = join(this.systemRoot, 'family-shares.json');
  private readonly folderPermissionsPath = join(this.systemRoot, 'folder-permissions.json');
  private readonly storageManifestPath = join(this.systemRoot, 'storage.json');
  private readonly mediaJobsPath = join(this.systemRoot, 'media-jobs.json');
  private readonly thumbnailsRoot = join(this.systemRoot, 'thumbnails');
  private readonly versionsRoot = join(this.systemRoot, 'versions');
  private readonly versionsPath = join(this.systemRoot, 'file-versions.json');
  private readonly uploadsRoot = join(this.systemRoot, 'uploads');
  private readonly uploadSessionsPath = join(this.uploadsRoot, 'sessions.json');
  private readonly quarantineRoot = join(this.systemRoot, 'quarantine');
  private readonly quarantineIndexPath = join(this.quarantineRoot, 'items.json');
  private readonly backupJobsPath = join(this.systemRoot, 'backup-jobs.json');
  private readonly devicePath = join(this.systemRoot, 'device.json');
  private readonly enrollmentPrivateKeyPath = join(this.systemRoot, 'tunnel-enrollment.key');
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');
  private readonly activeUploadWrites = new Set<string>();
  private readonly maxUploadBytes = this.readMaxUploadBytes();

  constructor(private readonly familyStorage: FamilyStorageService, private readonly authService: AuthService) {
    this.assertDataRootMounted();
    mkdirSync(this.filesRoot, { recursive: true });
    mkdirSync(this.trashRoot, { recursive: true, mode: 0o700 });
    mkdirSync(this.thumbnailsRoot, { recursive: true, mode: 0o700 });
    mkdirSync(this.versionsRoot, { recursive: true, mode: 0o700 });
    mkdirSync(this.uploadsRoot, { recursive: true, mode: 0o700 });
    mkdirSync(this.quarantineRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.indexPath)) writeFileSync(this.indexPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.trashIndexPath)) writeFileSync(this.trashIndexPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.favoritesPath)) writeFileSync(this.favoritesPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.sharesPath)) writeFileSync(this.sharesPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.familySharesPath)) writeFileSync(this.familySharesPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.folderPermissionsPath)) writeFileSync(this.folderPermissionsPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.mediaJobsPath)) writeFileSync(this.mediaJobsPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.versionsPath)) writeFileSync(this.versionsPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.uploadSessionsPath)) writeFileSync(this.uploadSessionsPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.quarantineIndexPath)) writeFileSync(this.quarantineIndexPath, '[]\n', { mode: 0o600 });
    if (!existsSync(this.backupJobsPath)) writeFileSync(this.backupJobsPath, '[]\n', { mode: 0o600 });
    this.ensureDeviceRegistration();
    this.refreshStorageManifest();
  }

  health() {
    let storageState: 'connected' | 'disconnected' = 'connected';
    try {
      this.assertDataRootMounted();
      statfsSync(this.root);
    } catch {
      storageState = 'disconnected';
    }
    return {
      deviceName: process.env.MYNAS_DEVICE_NAME ?? 'MyNAS Home',
      status: storageState === 'connected' ? 'online' : 'degraded',
      storageState,
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      temperatureC: null,
      lastBackup: null,
    };
  }

  storage() {
    const disk = statSync(this.root);
    const filesystem = statfsSync(this.root);
    const usedBytes = this.readFiles().reduce((total, file) => total + file.size, 0);
    const totalBytes = filesystem.blocks * filesystem.bsize;
    const availableBytes = filesystem.bavail * filesystem.bsize;
    return { totalBytes, usedBytes, availableBytes, volume: 'MyNAS Data', status: disk.isDirectory() ? 'healthy' : 'unavailable' };
  }

  deviceStatus(user: AuthenticatedUser) {
    const device = this.readDeviceRecord();
    const status = this.remoteAccessStatus(device);
    this.audit('device.status_viewed', user.id, device.deviceId, status);
    return this.publicDeviceStatus(device, status);
  }

  updateRemoteAccess(user: AuthenticatedUser, enabled: boolean, endpoint?: string) {
    const device = this.readDeviceRecord();
    const normalizedEndpoint = endpoint === undefined ? device.remoteAccess.endpoint : this.validTunnelEndpoint(endpoint);
    if (enabled && !normalizedEndpoint) throw new BadRequestException('An HTTPS or WSS tunnel endpoint is required when remote access is enabled');
    const now = new Date().toISOString();
    device.remoteAccess = {
      enabled,
      ...(normalizedEndpoint ? { endpoint: normalizedEndpoint } : {}),
      configuredAt: now,
    };
    device.updatedAt = now;
    this.writeDeviceRecord(device);
    this.audit('device.remote_access_updated', user.id, device.deviceId, `enabled=${enabled};endpoint=${normalizedEndpoint ? new URL(normalizedEndpoint).origin : 'none'}`);
    return this.publicDeviceStatus(device, this.remoteAccessStatus(device));
  }

  storageHealth(user: AuthenticatedUser) {
    const checkedAt = new Date().toISOString();
    try {
      const rootStats = statSync(this.root);
      if (!rootStats.isDirectory()) return this.unknownStorageHealth(user, checkedAt);
      const filesystem = statfsSync(this.root);
      const totalBytes = filesystem.blocks * filesystem.bsize;
      const availableBytes = filesystem.bavail * filesystem.bsize;
      const usedBytes = Math.max(0, totalBytes - filesystem.bfree * filesystem.bsize);
      let readOnly = false;
      try {
        accessSync(this.root, constants.W_OK);
      } catch {
        readOnly = true;
      }
      const state = readOnly
        ? 'read-only'
        : availableBytes <= 0
          ? 'full'
          : totalBytes > 0 && availableBytes / totalBytes <= 0.1
            ? 'low-space'
            : 'connected';
      const manifest = this.refreshStorageManifest();
      this.audit('storage.health_checked', user.id, manifest.storageId, state);
      return {
        state,
        checkedAt,
        storageId: manifest.storageId,
        rootBasename: manifest.rootBasename,
        filesystem: manifest.filesystem,
        capacity: { totalBytes, usedBytes, availableBytes, freePercent: totalBytes ? Math.floor((availableBytes / totalBytes) * 100) : null },
      };
    } catch {
      return this.unknownStorageHealth(user, checkedAt);
    }
  }

  recoveryManifest(user: AuthenticatedUser) {
    const manifest = this.refreshStorageManifest();
    this.audit('storage.manifest_viewed', user.id, manifest.storageId, manifest.rootBasename);
    return manifest;
  }

  reconcileStorage(user: AuthenticatedUser) {
    const indexedIds = new Set(this.readFiles().map((file) => file.id));
    const missingIndexedContent = this.readFiles().filter((file) => !existsSync(this.contentPath(file))).map((file) => file.id);
    const unindexedContent: string[] = [];
    const diskContentCount = indexedIds.size - missingIndexedContent.length;
    this.audit('storage.reconciled', user.id, '*', `missing=${missingIndexedContent.length};unindexed=${unindexedContent.length}`);
    return {
      checkedAt: new Date().toISOString(),
      indexedCount: indexedIds.size,
      diskContentCount,
      missingIndexedContent,
      unindexedContent,
    };
  }

  listFiles(user: AuthenticatedUser, query?: string, type?: NasFile['type']) {
    const term = query?.toLocaleLowerCase().trim();
    this.audit('file.listed', user.id, '*', term || 'all');
    return this.readFiles().filter((file) => this.canRead(user, file) && (!term || file.name.toLowerCase().includes(term)) && (!type || file.type === type));
  }

  listFolderChildren(user: AuthenticatedUser, parentId?: string) {
    if (parentId) {
      const parent = this.readFiles().find((file) => file.id === parentId && file.isFolder);
      if (!parent || !this.canRead(user, parent, 'VIEW')) throw new NotFoundException('Folder not found');
    }
    return this.readFiles().filter((file) => file.parentId === parentId && this.canRead(user, file));
  }

  addFile(user: AuthenticatedUser, name: string, content: Buffer, mimeType?: string, type?: NasFile['type'], parentId?: string) {
    const safeName = this.safeName(name);
    this.assertUploadParent(user, parentId);
    this.assertNameAvailable(user.id, safeName, undefined, parentId);
    this.familyStorage.assertCanStore(user.id, content.length);
    const uploadId = crypto.randomUUID();
    this.familyStorage.reserve(user.id, uploadId, content.length);
    try {
      writeFileSync(this.uploadPath(uploadId), content, { mode: 0o600, flag: 'wx' });
      return this.activateScannedUpload(user, {
        id: uploadId, name: safeName, expectedSize: content.length, receivedSize: content.length, mimeType,
        owner: user.displayName, ownerId: user.id, parentId, createdAt: new Date().toISOString(), expiresAt: new Date().toISOString(),
      }, 'multipart', type);
    } catch (error) {
      this.familyStorage.release(uploadId);
      rmSync(this.uploadPath(uploadId), { force: true });
      throw error;
    }
  }

  createUpload(user: AuthenticatedUser, name: string, expectedSize: number, mimeType?: string, parentId?: string) {
    this.cleanupExpiredUploads();
    const safeName = this.safeName(name);
    if (!Number.isSafeInteger(expectedSize) || expectedSize < 1 || expectedSize > this.maxUploadBytes) throw new BadRequestException(`Upload size must be between 1 and ${this.maxUploadBytes} bytes`);
    this.assertUploadParent(user, parentId);
    this.assertNameAvailable(user.id, safeName, undefined, parentId);
    if (this.readUploadSessions().some((session) => session.ownerId === user.id && session.name.toLocaleLowerCase() === safeName.toLocaleLowerCase())) throw new ConflictException('An upload with that name is already in progress');
    const session: UploadSession = {
      id: crypto.randomUUID(), ownerId: user.id, owner: user.displayName, name: safeName, parentId, expectedSize, receivedSize: 0,
      mimeType: this.safeMimeType(mimeType), createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
    this.familyStorage.reserve(user.id, session.id, expectedSize);
    this.writeUploadSessions([session, ...this.readUploadSessions()]);
    this.audit('upload.created', user.id, session.id, safeName);
    return this.publicUploadSession(session);
  }

  uploadStatus(user: AuthenticatedUser, id: string) {
    return this.publicUploadSession(this.findUploadSession(user, id));
  }

  async uploadChunk(user: AuthenticatedUser, id: string, source: NodeJS.ReadableStream, contentRange?: string, offset?: string) {
    const session = this.findUploadSession(user, id);
    if (this.activeUploadWrites.has(id)) throw new ConflictException('Another chunk is being written');
    const start = this.parseChunkOffset(contentRange, offset, session);
    if (start !== session.receivedSize) throw new ConflictException(`Expected offset ${session.receivedSize}`);
    const expectedChunkSize = this.parseExpectedChunkSize(contentRange, session, start);
    const temporaryPath = this.uploadPath(session.id);
    let received = 0;
    const limiter = new Transform({ transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > expectedChunkSize || session.receivedSize + received > session.expectedSize) return callback(new Error('Chunk exceeds the declared upload size'));
      callback(null, chunk);
    } });
    this.activeUploadWrites.add(id);
    try {
      await pipeline(source, limiter, createWriteStream(temporaryPath, { flags: 'a', mode: 0o600 }));
      if (received !== expectedChunkSize) throw new BadRequestException('Chunk length does not match the declared range');
      session.receivedSize += received;
      this.writeUploadSessions(this.readUploadSessions().map((item) => item.id === id ? session : item));
      this.audit('upload.chunk_received', user.id, id, `${session.receivedSize}/${session.expectedSize}`);
      return this.publicUploadSession(session);
    } catch (error) {
      if (existsSync(temporaryPath)) truncateSync(temporaryPath, session.receivedSize);
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException(error instanceof Error ? error.message : 'Upload chunk failed');
    } finally {
      this.activeUploadWrites.delete(id);
    }
  }

  finalizeUpload(user: AuthenticatedUser, id: string) {
    const session = this.findUploadSession(user, id);
    if (this.activeUploadWrites.has(id)) throw new ConflictException('A chunk is still being written');
    if (session.receivedSize !== session.expectedSize) throw new ConflictException('Upload is incomplete');
    this.assertNameAvailable(session.ownerId, session.name, undefined, session.parentId);
    const temporaryPath = this.uploadPath(session.id);
    if (!existsSync(temporaryPath) || statSync(temporaryPath).size !== session.expectedSize) throw new ConflictException('Upload content does not match the recorded size');
    return this.activateScannedUpload(user, session, 'resumable');
  }

  createBackupJob(user: AuthenticatedUser, name: string, retentionCount = 7) {
    const safeName = this.safeName(name);
    if (!Number.isSafeInteger(retentionCount) || retentionCount < 1 || retentionCount > 100) throw new BadRequestException('Retention count must be between 1 and 100');
    const job: BackupJob = { id: crypto.randomUUID(), name: safeName, retentionCount, createdAt: new Date().toISOString(), createdBy: user.id };
    this.writeBackupJobs([job, ...this.readBackupJobs()]);
    this.audit('backup.job_created', user.id, job.id, job.name);
    return job;
  }

  listBackupJobs(user: AuthenticatedUser) {
    this.audit('backup.jobs_listed', user.id, '*', 'all');
    return this.readBackupJobs();
  }

  async runBackupJob(user: AuthenticatedUser, id: string) {
    const job = this.readBackupJobs().find((item) => item.id === id);
    if (!job) throw new NotFoundException('Backup job not found');
    const jobRoot = join(this.backupRoot(), job.id);
    mkdirSync(jobRoot, { recursive: true, mode: 0o700 });
    const snapshotId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}`;
    const temporaryRoot = join(jobRoot, `.${snapshotId}.tmp`);
    const snapshotRoot = join(jobRoot, snapshotId);
    try {
      mkdirSync(temporaryRoot, { recursive: true, mode: 0o700 });
      const checksums: Record<string, string> = {};
      await this.copyDataTree(this.root, join(temporaryRoot, 'customer-data'), checksums);
      writeFileSync(join(temporaryRoot, 'backup-manifest.json'), `${JSON.stringify({ schemaVersion: 3, snapshotId, createdAt: new Date().toISOString(), jobId: job.id, includesCustomerContent: true, checksums }, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporaryRoot, snapshotRoot);
      const snapshots = readdirSync(jobRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort().reverse();
      for (const expired of snapshots.slice(job.retentionCount)) rmSync(join(jobRoot, expired), { recursive: true, force: true });
      Object.assign(job, { lastRunAt: new Date().toISOString(), lastResult: 'completed', lastSnapshotId: snapshotId, lastError: undefined });
      this.writeBackupJobs(this.readBackupJobs().map((item) => item.id === id ? job : item));
      this.audit('backup.completed', user.id, job.id, snapshotId);
      return { ...job, snapshotPath: join(job.id, snapshotId) };
    } catch (error) {
      rmSync(temporaryRoot, { recursive: true, force: true });
      Object.assign(job, { lastRunAt: new Date().toISOString(), lastResult: 'failed', lastError: error instanceof Error ? error.message.slice(0, 240) : 'Backup failed' });
      this.writeBackupJobs(this.readBackupJobs().map((item) => item.id === id ? job : item));
      this.audit('backup.failed', user.id, job.id, job.lastError ?? 'unknown');
      throw new ServiceUnavailableException('Backup failed');
    }
  }

  async verifyBackupJob(user: AuthenticatedUser, id: string, snapshotId: string) {
    const job = this.readBackupJobs().find((item) => item.id === id);
    if (!job) throw new NotFoundException('Backup job not found');
    const snapshotRoot = join(this.backupRoot(), job.id, snapshotId);
    const manifestPath = join(snapshotRoot, 'backup-manifest.json');
    if (!existsSync(manifestPath)) throw new NotFoundException('Backup snapshot not found');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { checksums?: Record<string, string> };
    const failures: string[] = [];
    for (const [name, checksum] of Object.entries(manifest.checksums ?? {})) {
      const target = resolve(snapshotRoot, name);
      if (!target.startsWith(`${snapshotRoot}${process.platform === 'win32' ? '\\' : '/'}`) || !existsSync(target) || await this.hashFile(target) !== checksum) failures.push(name);
    }
    this.audit('backup.verified', user.id, job.id, failures.length ? `failed=${failures.join(',')}` : 'success');
    return { jobId: id, snapshotId, verified: failures.length === 0, failures };
  }

  listQuarantinedItems(user: AuthenticatedUser) {
    this.audit('quarantine.listed', user.id, '*', 'all');
    return this.readQuarantinedItems();
  }

  cancelUpload(user: AuthenticatedUser, id: string) {
    const session = this.findUploadSession(user, id);
    if (this.activeUploadWrites.has(id)) throw new ConflictException('A chunk is still being written');
    rmSync(this.uploadPath(session.id), { force: true });
    this.writeUploadSessions(this.readUploadSessions().filter((item) => item.id !== session.id));
    this.familyStorage.release(session.id);
    this.audit('upload.cancelled', user.id, id, session.name);
  }

  mediaStatus(user: AuthenticatedUser, id: string) {
    const file = this.findReadableFile(user, id, 'VIEW');
    const job = this.readMediaJobs().find((item) => item.fileId === file.id);
    if (!job) throw new NotFoundException('Media status not found');
    return { fileId: job.fileId, category: job.category, mimeType: job.mimeType, state: job.state, outcome: job.outcome, error: job.error, updatedAt: job.updatedAt };
  }

  thumbnail(user: AuthenticatedUser, id: string) {
    const file = this.findReadableFile(user, id, 'VIEW');
    const job = this.readMediaJobs().find((item) => item.fileId === file.id);
    const thumbnailPath = join(this.thumbnailsRoot, `${file.id}.jpg`);
    if (!job || job.state !== 'completed' || job.outcome !== 'thumbnail-generated' || !existsSync(thumbnailPath)) {
      throw new NotFoundException('Thumbnail not available');
    }
    return createReadStream(thumbnailPath);
  }

  createFolder(user: AuthenticatedUser, name: string, parentId?: string) {
    const safeName = this.safeName(name);
    const parent = parentId ? this.readFiles().find((file) => file.id === parentId && file.isFolder) : undefined;
    if (parentId && (!parent || !this.canWriteToFolder(user, parent))) throw new ForbiddenException('You cannot create folders here');
    const ownerId = parent && parent.ownerId !== user.id && user.role !== Role.ADMIN ? parent.ownerId : user.id;
    this.assertNameAvailable(ownerId, safeName, undefined, parentId);
    const folderId = crypto.randomUUID();
    const folder: NasFile = { id: folderId, name: safeName, size: 0, type: 'other', modifiedAt: new Date().toISOString(), owner: parent?.owner ?? user.displayName, ownerId, parentId, relativePath: `${ownerId}/${folderId}`, shared: false, isFolder: true };
    mkdirSync(this.contentPath(folder), { recursive: true, mode: 0o700 });
    this.writeFiles([folder, ...this.readFiles()]);
    this.audit('folder.created', user.id, folder.id, folder.name);
    return folder;
  }

  grantFolderPermission(user: AuthenticatedUser, folderId: string, recipientUserId: string, canDownload: boolean, canUpload: boolean, expiresAt?: string) {
    const folder = this.findActiveFile(user, folderId);
    if (!folder.isFolder) throw new BadRequestException('Only folders can be shared with family members');
    if (recipientUserId === user.id) throw new BadRequestException('You already own this folder');
    const recipient = this.authService.getUser(recipientUserId);
    if (!recipient.enabled || (recipient.expiresAt && new Date(recipient.expiresAt).getTime() <= Date.now())) throw new BadRequestException('Recipient account is unavailable');
    const expiry = expiresAt ? new Date(expiresAt) : undefined;
    if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) throw new BadRequestException('Permission expiry must be in the future');
    const permissions = this.readFolderPermissions().filter((permission) => !(permission.folderId === folderId && permission.userId === recipientUserId));
    const permission: FolderPermission = { folderId, userId: recipientUserId, canView: true, canDownload, canUpload, createdAt: new Date().toISOString(), ...(expiry ? { expiresAt: expiry.toISOString() } : {}) };
    this.writeFolderPermissions([permission, ...permissions]);
    this.audit('folder.permission_granted', user.id, folderId, `recipient=${recipientUserId};download=${canDownload};upload=${canUpload}`);
    return permission;
  }

  revokeFolderPermission(user: AuthenticatedUser, folderId: string, recipientUserId: string) {
    const folder = this.findActiveFile(user, folderId);
    if (!folder.isFolder) throw new BadRequestException('Only folders have family permissions');
    const permissions = this.readFolderPermissions();
    if (!permissions.some((permission) => permission.folderId === folderId && permission.userId === recipientUserId)) throw new NotFoundException('Folder permission not found');
    this.writeFolderPermissions(permissions.filter((permission) => permission.folderId !== folderId || permission.userId !== recipientUserId));
    this.audit('folder.permission_revoked', user.id, folderId, `recipient=${recipientUserId}`);
  }

  renameFile(user: AuthenticatedUser, id: string, name: string) {
    const file = this.findActiveFile(user, id);
    const safeName = this.safeName(name);
    if (file.name !== safeName) this.assertNameAvailable(file.ownerId, safeName, id);
    file.name = safeName;
    file.modifiedAt = new Date().toISOString();
    this.writeFiles(this.readFiles().map((item) => item.id === id ? file : item));
    this.audit(file.isFolder ? 'folder.renamed' : 'file.renamed', user.id, id, safeName);
    return file;
  }

  snapshotFile(user: AuthenticatedUser, id: string) {
    const file = this.findActiveFile(user, id);
    if (file.isFolder) throw new BadRequestException('Folders do not have file versions');
    const source = this.contentPath(file);
    if (!existsSync(source)) throw new NotFoundException('File content not found');
    const version: FileVersion = { id: crypto.randomUUID(), fileId: file.id, ownerId: file.ownerId, name: file.name, size: file.size, createdAt: new Date().toISOString(), createdBy: user.id };
    const destination = this.versionPath(version);
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
    copyFileSync(source, destination, constants.COPYFILE_EXCL);
    const versions = [version, ...this.readVersions()];
    const fileVersions = versions.filter((item) => item.fileId === file.id).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    for (const expired of fileVersions.slice(this.versionLimit())) {
      rmSync(this.versionPath(expired), { force: true });
    }
    this.writeVersions(versions.filter((item) => !fileVersions.slice(this.versionLimit()).some((expired) => expired.id === item.id)));
    this.audit('file.version_created', user.id, file.id, version.id);
    return version;
  }

  listFileVersions(user: AuthenticatedUser, id: string) {
    this.findActiveFile(user, id);
    return this.readVersions().filter((version) => version.fileId === id).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  restoreFileVersion(user: AuthenticatedUser, id: string, versionId: string) {
    const file = this.findActiveFile(user, id);
    const version = this.readVersions().find((item) => item.id === versionId && item.fileId === file.id);
    if (!version) throw new NotFoundException('File version not found');
    const source = this.versionPath(version);
    if (!existsSync(source)) throw new NotFoundException('Version content not found');
    const destination = this.contentPath(file);
    this.snapshotFile(user, file.id);
    copyFileSync(source, destination);
    file.size = version.size;
    file.modifiedAt = new Date().toISOString();
    this.writeFiles(this.readFiles().map((item) => item.id === file.id ? file : item));
    this.audit('file.version_restored', user.id, file.id, version.id);
    return file;
  }

  createFileShare(user: AuthenticatedUser, id: string, permission: SharePermission, expiresAt?: string) {
    const file = this.findShareableFile(user, id);
    const expiry = expiresAt ? new Date(expiresAt) : undefined;
    if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) {
      throw new BadRequestException('Share expiry must be in the future');
    }
    const token = randomBytes(32).toString('base64url');
    const share: FileShare = {
      id: crypto.randomUUID(),
      fileId: file.id,
      ownerId: file.ownerId,
      tokenHash: this.hashToken(token),
      permission,
      createdAt: new Date().toISOString(),
      ...(expiry ? { expiresAt: expiry.toISOString() } : {}),
    };
    file.shared = true;
    this.writeFiles(this.readFiles().map((item) => item.id === id ? file : item));
    this.writeShares([share, ...this.readShares()]);
    this.audit('share.created', user.id, id, file.name);
    return { token, id: share.id, permission: share.permission, createdAt: share.createdAt, expiresAt: share.expiresAt };
  }

  listFileShares(user: AuthenticatedUser, id: string) {
    this.findShareableFile(user, id);
    return this.readShares().filter((share) => share.fileId === id).map((share) => this.publicManagementShare(share));
  }

  revokeFileShare(user: AuthenticatedUser, fileId: string, shareId: string) {
    const file = this.findShareableFile(user, fileId);
    const shares = this.readShares();
    const share = shares.find((item) => item.id === shareId && item.fileId === file.id);
    if (!share) throw new NotFoundException('Share not found');
    if (!share.revokedAt) share.revokedAt = new Date().toISOString();
    this.writeShares(shares);
    file.shared = shares.some((item) => item.fileId === file.id && this.isShareActive(item));
    this.writeFiles(this.readFiles().map((item) => item.id === file.id ? file : item));
    this.audit('share.revoked', user.id, file.id, file.name);
    return this.publicManagementShare(share);
  }

  createFamilyShare(user: AuthenticatedUser, fileId: string, recipientUserId: string, permission: SharePermission, expiresAt?: string) {
    const file = this.findShareableFile(user, fileId);
    if (recipientUserId === user.id) throw new BadRequestException('You already own this item');
    const recipient = this.authService.getUser(recipientUserId);
    if (!recipient.enabled || (recipient.expiresAt && new Date(recipient.expiresAt).getTime() <= Date.now())) throw new BadRequestException('Recipient account is unavailable');
    const expiry = expiresAt ? new Date(expiresAt) : undefined;
    if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) throw new BadRequestException('Share expiry must be in the future');
    const shares = this.readFamilyShares().filter((share) => !(share.fileId === fileId && share.recipientUserId === recipientUserId && this.isFamilyShareActive(share)));
    const share: FamilyShare = { id: crypto.randomUUID(), fileId, ownerId: user.id, recipientUserId, permission, createdAt: new Date().toISOString(), ...(expiry ? { expiresAt: expiry.toISOString() } : {}) };
    this.writeFamilyShares([share, ...shares]);
    this.audit('family_share.created', user.id, file.id, `recipient=${recipientUserId};permission=${permission}`);
    return share;
  }

  listFamilyShares(user: AuthenticatedUser, fileId: string) {
    this.findShareableFile(user, fileId);
    return this.readFamilyShares().filter((share) => share.fileId === fileId);
  }

  revokeFamilyShare(user: AuthenticatedUser, fileId: string, shareId: string) {
    this.findShareableFile(user, fileId);
    const shares = this.readFamilyShares();
    const share = shares.find((item) => item.id === shareId && item.fileId === fileId);
    if (!share) throw new NotFoundException('Family share not found');
    if (!share.revokedAt) share.revokedAt = new Date().toISOString();
    this.writeFamilyShares(shares);
    this.audit('family_share.revoked', user.id, fileId, `share=${shareId}`);
    return share;
  }

  receivedFamilyShares(user: AuthenticatedUser) {
    const activeIds = new Set(this.readFamilyShares().filter((share) => share.recipientUserId === user.id && this.isFamilyShareActive(share)).map((share) => share.fileId));
    return this.readFiles().filter((file) => activeIds.has(file.id));
  }

  publicShareMetadata(token: string) {
    const { file, share } = this.resolvePublicShare(token);
    this.audit('share.metadata_accessed', 'public', file.id, file.name);
    return { name: file.name, type: file.type, size: file.size, modifiedAt: file.modifiedAt, permission: share.permission, expiresAt: share.expiresAt };
  }

  publicShareDownload(token: string) {
    const { file, share } = this.resolvePublicShare(token);
    if (share.permission !== 'DOWNLOAD') this.throwPublicShareUnavailable();
    const contentPath = this.contentPath(file);
    if (!existsSync(contentPath)) this.throwPublicShareUnavailable();
    this.audit('share.downloaded', 'public', file.id, file.name);
    return { file, stream: createReadStream(contentPath) };
  }

  download(user: AuthenticatedUser, id: string) {
    const file = this.findReadableFile(user, id, 'DOWNLOAD');
    if (file.isFolder) throw new BadRequestException('Folders cannot be downloaded');
    const contentPath = this.contentPath(file);
    if (!file || !contentPath || !existsSync(contentPath)) throw new NotFoundException('File not found');
    this.audit('file.downloaded', user.id, id, file.name);
    return { file, stream: createReadStream(contentPath) };
  }

  mediaStream(user: AuthenticatedUser, id: string, range?: string) {
    const file = this.findReadableFile(user, id, 'VIEW');
    if (!['video', 'audio'].includes(file.type)) throw new BadRequestException('Only video and audio files can be streamed');
    const contentPath = this.contentPath(file);
    if (!existsSync(contentPath)) throw new NotFoundException('Media content not found');
    const total = statSync(contentPath).size;
    let start = 0;
    let end = total - 1;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) throw new BadRequestException('Invalid byte range');
      if (match[1]) start = Number(match[1]);
      if (match[2]) end = Number(match[2]);
      else end = Math.min(start + 1024 * 1024 - 1, total - 1);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= total) throw new BadRequestException('Requested byte range is invalid');
      end = Math.min(end, total - 1);
    }
    this.audit('media.streamed', user.id, id, `${start}-${end}/${total}`);
    return { file, stream: createReadStream(contentPath, { start, end }), total, start, end, partial: Boolean(range) };
  }

  trashFile(user: AuthenticatedUser, id: string) {
    const file = this.findActiveFile(user, id);
    const source = this.contentPath(file);
    const destination = this.trashContentPath(file);
    if (!existsSync(source)) throw new NotFoundException(file.isFolder ? 'Folder content not found' : 'File content not found');
    if (existsSync(destination)) throw new ConflictException('Trash already contains this file');
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
    renameSync(source, destination);
    this.writeFiles(this.readFiles().filter((item) => item.id !== id));
    this.writeTrash([{ file, trashedAt: new Date().toISOString(), trashedBy: user.id }, ...this.readTrash()]);
    this.removeFavoriteForFile(id);
    this.audit(file.isFolder ? 'folder.trashed' : 'file.trashed', user.id, id, file.name);
    return { id, trashedAt: new Date().toISOString() };
  }

  listTrash(user: AuthenticatedUser) {
    this.audit('trash.listed', user.id, '*', 'all');
    return this.readTrash().filter((item) => this.canAccess(user, item.file));
  }

  restoreTrash(user: AuthenticatedUser, id: string) {
    const trashed = this.findTrashedFile(user, id);
    this.assertNameAvailable(trashed.file.ownerId, trashed.file.name);
    const source = this.trashContentPath(trashed.file);
    const destination = this.contentPath(trashed.file);
    if (!existsSync(source)) throw new NotFoundException(trashed.file.isFolder ? 'Trashed folder content not found' : 'Trashed file content not found');
    if (existsSync(destination)) throw new ConflictException('A file with this identifier already exists');
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
    renameSync(source, destination);
    trashed.file.modifiedAt = new Date().toISOString();
    this.writeFiles([trashed.file, ...this.readFiles()]);
    this.writeTrash(this.readTrash().filter((item) => item.file.id !== id));
    this.audit(trashed.file.isFolder ? 'folder.restored' : 'file.restored', user.id, id, trashed.file.name);
    return trashed.file;
  }

  permanentlyDeleteTrash(user: AuthenticatedUser, id: string) {
    const trashed = this.findTrashedFile(user, id);
    const contentPath = this.trashContentPath(trashed.file);
    if (existsSync(contentPath)) rmSync(contentPath, { recursive: true, force: true });
    this.writeTrash(this.readTrash().filter((item) => item.file.id !== id));
    this.removeFavoriteForFile(id);
    const versions = this.readVersions().filter((version) => version.fileId !== id);
    this.readVersions().filter((version) => version.fileId === id).forEach((version) => rmSync(this.versionPath(version), { force: true }));
    this.writeVersions(versions);
    this.audit(trashed.file.isFolder ? 'folder.permanently_deleted' : 'file.permanently_deleted', user.id, id, trashed.file.name);
  }

  listFavorites(user: AuthenticatedUser) {
    this.audit('favorites.listed', user.id, '*', 'all');
    const favoriteIds = new Set(this.readFavorites().filter((favorite) => favorite.userId === user.id).map((favorite) => favorite.fileId));
    return this.readFiles().filter((file) => favoriteIds.has(file.id) && this.canAccess(user, file));
  }

  addFavorite(user: AuthenticatedUser, id: string) {
    const file = this.findActiveFile(user, id);
    if (!this.readFavorites().some((favorite) => favorite.userId === user.id && favorite.fileId === id)) {
      this.writeFavorites([...this.readFavorites(), { userId: user.id, fileId: id, createdAt: new Date().toISOString() }]);
    }
    this.audit('file.favorited', user.id, id, file.name);
    return file;
  }

  removeFavorite(user: AuthenticatedUser, id: string) {
    const file = this.findActiveFile(user, id);
    this.writeFavorites(this.readFavorites().filter((favorite) => favorite.userId !== user.id || favorite.fileId !== id));
    this.audit('file.unfavorited', user.id, id, file.name);
  }

  auditEvents() {
    if (!existsSync(this.auditPath)) return [];
    return readFileSync(this.auditPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  }

  private readFiles(): NasFile[] {
    return JSON.parse(readFileSync(this.indexPath, 'utf8')) as NasFile[];
  }

  private ensureDeviceRegistration() {
    if (existsSync(this.devicePath)) {
      if (!existsSync(this.enrollmentPrivateKeyPath)) throw new Error('Device enrollment credential is missing');
      return;
    }
    const now = new Date().toISOString();
    const enrollment = generateKeyPairSync('x25519');
    const device: DeviceRecord = {
      schemaVersion: 1,
      deviceId: randomBytes(16).toString('hex'),
      createdAt: now,
      updatedAt: now,
      enrollment: {
        requestId: randomBytes(32).toString('base64url'),
        publicKey: enrollment.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
        createdAt: now,
      },
      remoteAccess: { enabled: false },
    };
    writeFileSync(this.enrollmentPrivateKeyPath, enrollment.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), { mode: 0o600, flag: 'wx' });
    this.writeDeviceRecord(device);
  }

  private readDeviceRecord(): DeviceRecord {
    return JSON.parse(readFileSync(this.devicePath, 'utf8')) as DeviceRecord;
  }

  private writeDeviceRecord(device: DeviceRecord) {
    writeFileSync(this.devicePath, `${JSON.stringify(device, null, 2)}\n`, { mode: 0o600 });
  }

  private publicDeviceStatus(device: DeviceRecord, status: RemoteAccessStatus) {
    return {
      deviceId: device.deviceId,
      createdAt: device.createdAt,
      enrollment: { ...device.enrollment },
      remoteAccess: {
        enabled: device.remoteAccess.enabled,
        endpoint: device.remoteAccess.endpoint,
        status,
        remoteAccessAvailable: false,
      },
    };
  }

  private remoteAccessStatus(device: DeviceRecord): RemoteAccessStatus {
    if (!device.remoteAccess.endpoint) return 'not configured';
    return device.remoteAccess.enabled ? 'disconnected' : 'configured';
  }

  private validTunnelEndpoint(endpoint: string) {
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      throw new BadRequestException('Tunnel endpoint must be an HTTPS or WSS URL');
    }
    if (!['https:', 'wss:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.hash) {
      throw new BadRequestException('Tunnel endpoint must be an HTTPS or WSS URL without credentials or a fragment');
    }
    return url.toString();
  }

  private refreshStorageManifest(): StorageManifest {
    const now = new Date().toISOString();
    let existing: StorageManifest | undefined;
    if (existsSync(this.storageManifestPath)) {
      try {
        existing = JSON.parse(readFileSync(this.storageManifestPath, 'utf8')) as StorageManifest;
      } catch {
        // The manifest contains only locally derivable metadata and can be recreated safely.
      }
    }
    let device: string | null = null;
    try {
      device = String(statSync(this.root).dev);
    } catch {
      // Device identity is best-effort because platform APIs differ.
    }
    const manifest: StorageManifest = {
      schemaVersion: 1,
      storageId: existing?.storageId ?? crypto.randomUUID(),
      rootBasename: basename(this.root),
      filesystem: { device, uuid: null },
      registeredAt: existing?.registeredAt ?? now,
      lastSeenAt: now,
    };
    writeFileSync(this.storageManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
    return manifest;
  }

  private unknownStorageHealth(user: AuthenticatedUser, checkedAt: string) {
    this.audit('storage.health_checked', user.id, '*', 'unknown');
    return { state: 'unknown', checkedAt, filesystem: { device: null, uuid: null }, capacity: null };
  }

  private writeFiles(files: NasFile[]) {
    this.assertDataRootMounted();
    writeFileSync(this.indexPath, `${JSON.stringify(files, null, 2)}\n`, { mode: 0o600 });
  }

  private readTrash(): TrashedFile[] {
    return JSON.parse(readFileSync(this.trashIndexPath, 'utf8')) as TrashedFile[];
  }

  private writeTrash(files: TrashedFile[]) {
    this.assertDataRootMounted();
    writeFileSync(this.trashIndexPath, `${JSON.stringify(files, null, 2)}\n`, { mode: 0o600 });
  }

  private readFavorites(): Favorite[] {
    return JSON.parse(readFileSync(this.favoritesPath, 'utf8')) as Favorite[];
  }

  private writeFavorites(favorites: Favorite[]) {
    this.assertDataRootMounted();
    writeFileSync(this.favoritesPath, `${JSON.stringify(favorites, null, 2)}\n`, { mode: 0o600 });
  }

  private readShares(): FileShare[] {
    return JSON.parse(readFileSync(this.sharesPath, 'utf8')) as FileShare[];
  }

  private writeShares(shares: FileShare[]) {
    writeFileSync(this.sharesPath, `${JSON.stringify(shares, null, 2)}\n`, { mode: 0o600 });
  }

  private readFamilyShares(): FamilyShare[] {
    return JSON.parse(readFileSync(this.familySharesPath, 'utf8')) as FamilyShare[];
  }

  private writeFamilyShares(shares: FamilyShare[]) {
    writeFileSync(this.familySharesPath, `${JSON.stringify(shares, null, 2)}\n`, { mode: 0o600 });
  }

  private readVersions(): FileVersion[] {
    return JSON.parse(readFileSync(this.versionsPath, 'utf8')) as FileVersion[];
  }

  private writeVersions(versions: FileVersion[]) {
    writeFileSync(this.versionsPath, `${JSON.stringify(versions, null, 2)}\n`, { mode: 0o600 });
  }

  private versionLimit() {
    const configured = Number(process.env.MYNAS_FILE_VERSION_LIMIT ?? 10);
    return Number.isSafeInteger(configured) && configured > 0 ? configured : 10;
  }

  private versionPath(version: FileVersion) {
    return join(this.versionsRoot, version.fileId, `${version.id}.bin`);
  }

  private readFolderPermissions(): FolderPermission[] {
    return JSON.parse(readFileSync(this.folderPermissionsPath, 'utf8')) as FolderPermission[];
  }

  private writeFolderPermissions(permissions: FolderPermission[]) {
    writeFileSync(this.folderPermissionsPath, `${JSON.stringify(permissions, null, 2)}\n`, { mode: 0o600 });
  }

  private readMediaJobs(): MediaJob[] {
    return JSON.parse(readFileSync(this.mediaJobsPath, 'utf8')) as MediaJob[];
  }

  private writeMediaJobs(jobs: MediaJob[]) {
    writeFileSync(this.mediaJobsPath, `${JSON.stringify(jobs, null, 2)}\n`, { mode: 0o600 });
  }

  private readUploadSessions(): UploadSession[] {
    return JSON.parse(readFileSync(this.uploadSessionsPath, 'utf8')) as UploadSession[];
  }

  private writeUploadSessions(sessions: UploadSession[]) {
    writeFileSync(this.uploadSessionsPath, `${JSON.stringify(sessions, null, 2)}\n`, { mode: 0o600 });
  }

  private activateScannedUpload(user: AuthenticatedUser, session: UploadSession, source: QuarantinedItem['source'], type?: NasFile['type']) {
    const temporaryPath = this.uploadPath(session.id);
    const scan = this.scanUpload(temporaryPath);
    if (scan === 'unavailable') {
      this.audit('scan.unavailable', user.id, session.id, session.name);
      throw new ServiceUnavailableException('Scanner is unavailable; upload remains staged for recovery');
    }
    if (scan === 'failed') {
      this.audit('scan.failed', user.id, session.id, session.name);
      throw new ServiceUnavailableException('Scanner failed; upload remains staged for recovery');
    }
    if (scan === 'rejected') {
      const item: QuarantinedItem = { id: session.id, name: session.name, ownerId: session.ownerId, owner: session.owner, size: session.expectedSize, source, scannerStatus: 'rejected', quarantinedAt: new Date().toISOString() };
      renameSync(temporaryPath, this.quarantinePath(item.id));
      this.writeQuarantinedItems([item, ...this.readQuarantinedItems()]);
      if (source === 'resumable') this.writeUploadSessions(this.readUploadSessions().filter((entry) => entry.id !== session.id));
      this.familyStorage.release(session.id);
      this.audit('upload.quarantined', user.id, item.id, item.name);
      throw new ForbiddenException('Upload was quarantined by the malware scanner');
    }
    const fileId = crypto.randomUUID();
    const file: NasFile = { id: fileId, name: session.name, size: session.expectedSize, type: type ?? this.detectType(session.name, session.mimeType), modifiedAt: new Date().toISOString(), owner: session.owner, ownerId: session.ownerId, parentId: session.parentId, relativePath: `${session.ownerId}/${fileId}`, shared: false };
    const destination = this.contentPath(file);
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
    renameSync(temporaryPath, destination);
    try {
      this.writeFiles([file, ...this.readFiles()]);
    } catch (error) {
      renameSync(destination, temporaryPath);
      throw error;
    }
    if (source === 'resumable') this.writeUploadSessions(this.readUploadSessions().filter((entry) => entry.id !== session.id));
    this.familyStorage.release(session.id);
    this.createMediaJob(file, session.mimeType);
    this.audit('file.uploaded', user.id, file.id, file.name);
    return file;
  }

  private scanUpload(temporaryPath: string): 'clean' | 'rejected' | 'unavailable' | 'failed' {
    const command = process.env.MYNAS_SCAN_COMMAND?.trim();
    if (!command) return 'clean';
    if (/\s/.test(command)) return 'unavailable';
    const result = spawnSync(command, [temporaryPath], { shell: false, stdio: 'ignore', timeout: 60_000 });
    if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return 'unavailable';
    if (result.error || result.signal || result.status === null) return 'failed';
    return result.status === 0 ? 'clean' : 'rejected';
  }

  private readQuarantinedItems(): QuarantinedItem[] {
    return JSON.parse(readFileSync(this.quarantineIndexPath, 'utf8')) as QuarantinedItem[];
  }

  private writeQuarantinedItems(items: QuarantinedItem[]) {
    writeFileSync(this.quarantineIndexPath, `${JSON.stringify(items, null, 2)}\n`, { mode: 0o600 });
  }

  private quarantinePath(id: string) {
    return join(this.quarantineRoot, `${id}.bin`);
  }

  private contentPath(file: NasFile) {
    this.assertDataRootMounted();
    const relative = file.relativePath ?? file.id;
    const path = resolve(this.filesRoot, relative);
    const prefix = `${this.filesRoot}${process.platform === 'win32' ? '\\' : '/'}`;
    if (!path.startsWith(prefix)) throw new ForbiddenException('Invalid storage path');
    return path;
  }

  private trashContentPath(file: NasFile) {
    return join(this.trashRoot, file.ownerId, file.id);
  }

  private readBackupJobs(): BackupJob[] {
    return JSON.parse(readFileSync(this.backupJobsPath, 'utf8')) as BackupJob[];
  }

  private writeBackupJobs(jobs: BackupJob[]) {
    writeFileSync(this.backupJobsPath, `${JSON.stringify(jobs, null, 2)}\n`, { mode: 0o600 });
  }

  private backupRoot() {
    const configured = process.env.MYNAS_BACKUP_ROOT?.trim();
    if (!configured) throw new BadRequestException('MYNAS_BACKUP_ROOT is not configured');
    const backupRoot = resolve(configured);
    const insideDataRoot = backupRoot === this.root || backupRoot.startsWith(`${this.root}\\`) || backupRoot.startsWith(`${this.root}/`);
    if (insideDataRoot) throw new BadRequestException('MYNAS_BACKUP_ROOT must be outside MYNAS_DATA_ROOT');
    if (process.env.MYNAS_REQUIRE_MOUNTED_STORAGE === 'true') {
      if (process.platform !== 'linux') throw new ServiceUnavailableException('Mounted backup storage enforcement is available only on Linux appliances');
      const result = spawnSync('mountpoint', ['--quiet', backupRoot], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
      if (result.error || result.status !== 0) throw new ServiceUnavailableException('Backup destination must be a separately mounted filesystem');
    }
    return backupRoot;
  }

  private async copyDataTree(sourceRoot: string, targetRoot: string, checksums: Record<string, string>, relativeRoot = '') {
    mkdirSync(targetRoot, { recursive: true, mode: 0o700 });
    for (const entry of readdirSync(sourceRoot, { withFileTypes: true })) {
      const source = join(sourceRoot, entry.name);
      const relative = [relativeRoot, entry.name].filter(Boolean).join('/');
      const target = join(targetRoot, entry.name);
      if (entry.isDirectory()) {
        await this.copyDataTree(source, target, checksums, relative);
      } else if (entry.isFile()) {
        checksums[`customer-data/${relative}`] = await this.copyAndHash(source, target);
      } else if (entry.isSymbolicLink()) {
        throw new BadRequestException(`Backup refused symbolic link: ${relative}`);
      }
    }
  }

  private async copyAndHash(source: string, target: string) {
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    const hash = createHash('sha256');
    const hashingStream = new Transform({ transform(chunk: Buffer, _encoding, callback) { hash.update(chunk); callback(null, chunk); } });
    await pipeline(createReadStream(source), hashingStream, createWriteStream(target, { flags: 'wx', mode: 0o600 }));
    return hash.digest('hex');
  }

  private async hashFile(path: string) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
    return hash.digest('hex');
  }

  private cleanupExpiredUploads() {
    const now = Date.now();
    const active = this.readUploadSessions().filter((session) => {
      const expired = new Date(session.expiresAt).getTime() <= now;
      if (expired && !this.activeUploadWrites.has(session.id)) {
        rmSync(this.uploadPath(session.id), { force: true });
        this.familyStorage.release(session.id);
      }
      return !expired || this.activeUploadWrites.has(session.id);
    });
    this.writeUploadSessions(active);
  }

  private findUploadSession(user: AuthenticatedUser, id: string) {
    this.cleanupExpiredUploads();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Upload not found');
    const session = this.readUploadSessions().find((item) => item.id === id);
    if (!session) throw new NotFoundException('Upload not found');
    if (session.ownerId !== user.id) throw new ForbiddenException('You do not have access to this upload');
    return session;
  }

  private assertUploadParent(user: AuthenticatedUser, parentId?: string) {
    if (!parentId) return;
    const parent = this.readFiles().find((file) => file.id === parentId && file.isFolder);
    if (!parent || !this.canWriteToFolder(user, parent)) throw new ForbiddenException('You cannot upload to this folder');
  }

  private publicUploadSession(session: UploadSession) {
    return { id: session.id, name: session.name, expectedSize: session.expectedSize, receivedSize: session.receivedSize, mimeType: session.mimeType, createdAt: session.createdAt, expiresAt: session.expiresAt };
  }

  private uploadPath(id: string) {
    this.assertDataRootMounted();
    return join(this.uploadsRoot, `${id}.part`);
  }

  private parseChunkOffset(contentRange: string | undefined, offset: string | undefined, session: UploadSession) {
    if (contentRange) {
      const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange);
      if (!match || Number(match[3]) !== session.expectedSize || Number(match[2]) < Number(match[1])) throw new BadRequestException('Content-Range must match the expected upload size');
      return Number(match[1]);
    }
    if (offset === undefined || !/^\d+$/.test(offset)) throw new BadRequestException('Content-Range or a numeric offset is required');
    return Number(offset);
  }

  private parseExpectedChunkSize(contentRange: string | undefined, session: UploadSession, offset: number) {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset >= session.expectedSize) throw new BadRequestException('Chunk offset is outside the upload');
    if (!contentRange) return session.expectedSize - offset;
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange)!;
    return Number(match[2]) - Number(match[1]) + 1;
  }

  private readMaxUploadBytes() {
    const configured = Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024 * 1024);
    return Number.isSafeInteger(configured) && configured > 0 ? configured : 5 * 1024 * 1024 * 1024;
  }

  private assertDataRootMounted() {
    if (process.env.MYNAS_REQUIRE_MOUNTED_STORAGE !== 'true') return;
    if (process.platform !== 'linux') throw new ServiceUnavailableException('Mounted storage enforcement is available only on Linux appliances');
    const result = spawnSync('mountpoint', ['--quiet', this.root], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
    if (result.error || result.status !== 0) {
      throw new ServiceUnavailableException('Configured MyNAS data root is not a mounted filesystem; refusing to store customer files on system storage');
    }
  }

  private createMediaJob(file: NasFile, mimeType?: string) {
    const now = new Date().toISOString();
    const job: MediaJob = { fileId: file.id, category: file.type, mimeType: this.safeMimeType(mimeType), state: 'pending', createdAt: now, updatedAt: now };
    this.writeMediaJobs([job, ...this.readMediaJobs()]);
    queueMicrotask(() => void this.processMediaJob(file.id));
  }

  private async processMediaJob(fileId: string) {
    const job = this.readMediaJobs().find((item) => item.fileId === fileId);
    if (!job || job.state !== 'pending') return;
    this.updateMediaJob(fileId, { state: 'processing', error: undefined });
    if (job.category !== 'image' || !this.isThumbnailSupported(job.mimeType, fileId)) {
      this.updateMediaJob(fileId, { state: 'completed', outcome: 'unsupported' });
      return;
    }
    try {
      // Load Sharp only when a supported image is processed so uploads remain usable without it.
      const sharp = require('sharp') as typeof import('sharp');
      const file = this.readFiles().find((item) => item.id === fileId);
      if (!file) throw new NotFoundException('File not found');
      const source = readFileSync(this.contentPath(file));
      const temporaryPath = join(this.thumbnailsRoot, `${fileId}.${crypto.randomUUID()}.tmp`);
      const thumbnailPath = join(this.thumbnailsRoot, `${fileId}.jpg`);
      await sharp(source).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(temporaryPath);
      renameSync(temporaryPath, thumbnailPath);
      this.updateMediaJob(fileId, { state: 'completed', outcome: 'thumbnail-generated' });
    } catch (error) {
      this.updateMediaJob(fileId, { state: 'failed', error: error instanceof Error ? error.message.slice(0, 240) : 'Thumbnail processing failed' });
    }
  }

  private updateMediaJob(fileId: string, update: Partial<MediaJob>) {
    const jobs = this.readMediaJobs();
    const job = jobs.find((item) => item.fileId === fileId);
    if (!job) return;
    Object.assign(job, update, { updatedAt: new Date().toISOString() });
    this.writeMediaJobs(jobs);
  }

  private findActiveFile(user: AuthenticatedUser, id: string) {
    const file = this.readFiles().find((item) => item.id === id);
    if (!file) throw new NotFoundException('File not found');
    this.assertOwnerOrAdmin(user, file);
    return file;
  }

  private findReadableFile(user: AuthenticatedUser, id: string, requiredPermission: SharePermission) {
    const file = this.readFiles().find((item) => item.id === id);
    if (!file) throw new NotFoundException('File not found');
    if (!this.canRead(user, file, requiredPermission)) {
      this.audit('file.access_denied', user.id, file.id, file.name);
      throw new ForbiddenException('You do not have access to this file');
    }
    return file;
  }

  private findTrashedFile(user: AuthenticatedUser, id: string) {
    const trashed = this.readTrash().find((item) => item.file.id === id);
    if (!trashed) throw new NotFoundException('Trashed file not found');
    this.assertOwnerOrAdmin(user, trashed.file);
    return trashed;
  }

  private findShareableFile(user: AuthenticatedUser, id: string) {
    const file = this.findActiveFile(user, id);
    if (file.isFolder) throw new BadRequestException('Shared folders are not supported');
    return file;
  }

  private resolvePublicShare(token: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) this.throwPublicShareUnavailable();
    const share = this.readShares().find((item) => item.tokenHash === this.hashToken(token));
    if (!share || !this.isShareActive(share)) this.throwPublicShareUnavailable();
    const file = this.readFiles().find((item) => item.id === share.fileId);
    if (!file || file.isFolder) this.throwPublicShareUnavailable();
    return { file, share };
  }

  private isShareActive(share: FileShare) {
    return !share.revokedAt && (!share.expiresAt || new Date(share.expiresAt).getTime() > Date.now());
  }

  private publicManagementShare(share: FileShare) {
    const { tokenHash: _tokenHash, ...safeShare } = share;
    return safeShare;
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  private throwPublicShareUnavailable(): never {
    throw new NotFoundException('Share is unavailable');
  }

  private assertOwnerOrAdmin(user: AuthenticatedUser, file: NasFile) {
    if (!this.canAccess(user, file)) {
      this.audit('file.access_denied', user.id, file.id, file.name);
      throw new ForbiddenException('You do not have access to this file');
    }
  }

  private canAccess(user: AuthenticatedUser, file: NasFile) {
    return file.ownerId === user.id;
  }

  private canRead(user: AuthenticatedUser, file: NasFile, requiredPermission: SharePermission = 'VIEW') {
    if (this.canAccess(user, file)) return true;
    const folderPermission = this.effectiveFolderPermission(user.id, file);
    if (folderPermission && (requiredPermission === 'VIEW' || folderPermission.canDownload)) return true;
    return this.readFamilyShares().some((share) => share.fileId === file.id && share.recipientUserId === user.id && this.isFamilyShareActive(share)
      && (requiredPermission === 'VIEW' || share.permission === 'DOWNLOAD'));
  }

  private canWriteToFolder(user: AuthenticatedUser, folder: NasFile) {
    if (this.canAccess(user, folder)) return true;
    return this.effectiveFolderPermission(user.id, folder)?.canUpload === true;
  }

  private effectiveFolderPermission(userId: string, file: NasFile) {
    const folders = new Map(this.readFiles().filter((item) => item.isFolder).map((folder) => [folder.id, folder]));
    let folderId = file.isFolder ? file.id : file.parentId;
    while (folderId) {
      const permission = this.readFolderPermissions().find((item) => item.folderId === folderId && item.userId === userId && this.isFolderPermissionActive(item));
      if (permission) return permission;
      folderId = folders.get(folderId)?.parentId;
    }
    return undefined;
  }

  private isFolderPermissionActive(permission: FolderPermission) {
    return !permission.expiresAt || new Date(permission.expiresAt).getTime() > Date.now();
  }

  private isFamilyShareActive(share: FamilyShare) {
    return !share.revokedAt && (!share.expiresAt || new Date(share.expiresAt).getTime() > Date.now());
  }

  private assertNameAvailable(ownerId: string, name: string, ignoredId?: string, parentId?: string) {
    if (this.readFiles().some((file) => file.ownerId === ownerId && file.parentId === parentId && file.name.toLocaleLowerCase() === name.toLocaleLowerCase() && file.id !== ignoredId)) {
      throw new ConflictException('A file or folder with that name already exists');
    }
  }

  private removeFavoriteForFile(fileId: string) {
    this.writeFavorites(this.readFavorites().filter((favorite) => favorite.fileId !== fileId));
  }

  private audit(event: string, userId: string, fileId: string, name: string) {
    writeFileSync(this.auditPath, `${JSON.stringify({ event, userId, fileId, name, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
  }

  private safeName(name: string) {
    if (name.includes('/') || name.includes('\\')) throw new BadRequestException('File names cannot contain paths');
    const safeName = basename(name).replace(/[\x00-\x1f<>:"|?*]/g, '_').trim();
    if (!safeName || safeName === '.' || safeName === '..') throw new BadRequestException('Invalid file name');
    return safeName.slice(0, 180);
  }

  private detectType(name: string, mimeType?: string): NasFile['type'] {
    const mime = this.safeMimeType(mimeType);
    if (mime?.startsWith('image/')) return 'image';
    if (mime?.startsWith('video/')) return 'video';
    if (mime?.startsWith('audio/')) return 'audio';
    if (mime === 'application/pdf' || mime?.startsWith('text/') || mime?.includes('word') || mime?.includes('spreadsheet') || mime?.includes('presentation')) return 'document';
    const extension = extname(name).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic'].includes(extension)) return 'image';
    if (['.mp4', '.mov', '.mkv', '.webm'].includes(extension)) return 'video';
    if (['.pdf', '.doc', '.docx', '.txt', '.xls', '.xlsx'].includes(extension)) return 'document';
    if (['.mp3', '.m4a', '.wav', '.flac'].includes(extension)) return 'audio';
    if (['.zip', '.tar', '.gz', '.7z'].includes(extension)) return 'archive';
    return 'other';
  }

  private safeMimeType(mimeType?: string) {
    return mimeType && /^[a-z]+\/[a-z0-9.+-]+$/i.test(mimeType) ? mimeType.toLowerCase() : undefined;
  }

  private isThumbnailSupported(mimeType: string | undefined, fileId: string) {
    const extension = extname(this.readFiles().find((file) => file.id === fileId)?.name ?? '').toLowerCase();
    return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.tif', '.tiff'].includes(extension)
      && (!mimeType || ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/tiff'].includes(mimeType));
  }
}