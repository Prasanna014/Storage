"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NasService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const child_process_1 = require("child_process");
const promises_1 = require("stream/promises");
const stream_1 = require("stream");
const auth_types_1 = require("./auth.types");
const contacts_service_1 = require("./contacts.service");
const durable_fs_1 = require("./durable-fs");
const family_storage_service_1 = require("./family-storage.service");
const auth_service_1 = require("./auth.service");
const recovery_service_1 = require("./recovery.service");
const user_vault_service_1 = require("./user-vault.service");
const offline_vault_html_1 = require("./offline-vault-html");
const family_album_service_1 = require("./family-album.service");
const zip_builder_1 = require("./zip-builder");
let NasService = class NasService {
    familyStorage;
    authService;
    recoveryService;
    userVault;
    familyAlbum;
    contactsService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    startedAt = Date.now();
    backupSchedulerTimer;
    filesRoot = (0, path_1.join)(this.root, 'files');
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    trashRoot = (0, path_1.join)(this.systemRoot, 'trash');
    indexPath = (0, path_1.join)(this.root, '.mynas-index.json');
    trashIndexPath = (0, path_1.join)(this.root, '.mynas-trash.json');
    favoritesPath = (0, path_1.join)(this.root, '.mynas-favorites.json');
    sharesPath = (0, path_1.join)(this.systemRoot, 'shares.json');
    familySharesPath = (0, path_1.join)(this.systemRoot, 'family-shares.json');
    folderPermissionsPath = (0, path_1.join)(this.systemRoot, 'folder-permissions.json');
    storageManifestPath = (0, path_1.join)(this.systemRoot, 'storage.json');
    mediaJobsPath = (0, path_1.join)(this.systemRoot, 'media-jobs.json');
    thumbnailsRoot = (0, path_1.join)(this.systemRoot, 'thumbnails');
    transcodesRoot = (0, path_1.join)(this.systemRoot, 'transcodes');
    versionsRoot = (0, path_1.join)(this.systemRoot, 'versions');
    versionsPath = (0, path_1.join)(this.systemRoot, 'file-versions.json');
    uploadsRoot = (0, path_1.join)(this.systemRoot, 'uploads');
    uploadSessionsPath = (0, path_1.join)(this.uploadsRoot, 'sessions.json');
    quarantineRoot = (0, path_1.join)(this.systemRoot, 'quarantine');
    quarantineIndexPath = (0, path_1.join)(this.quarantineRoot, 'items.json');
    backupJobsPath = (0, path_1.join)(this.systemRoot, 'backup-jobs.json');
    devicePath = (0, path_1.join)(this.systemRoot, 'device.json');
    enrollmentPrivateKeyPath = (0, path_1.join)(this.systemRoot, 'tunnel-enrollment.key');
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    activeUploadWrites = new Set();
    maxUploadBytes = this.readMaxUploadBytes();
    constructor(familyStorage, authService, recoveryService, userVault, familyAlbum, contactsService) {
        this.familyStorage = familyStorage;
        this.authService = authService;
        this.recoveryService = recoveryService;
        this.userVault = userVault;
        this.familyAlbum = familyAlbum;
        this.contactsService = contactsService;
        try {
            this.initializeMountedStorage();
        }
        catch {
        }
    }
    initializeMountedStorage() {
        this.assertDataRootMounted();
        (0, fs_1.mkdirSync)(this.filesRoot, { recursive: true });
        (0, fs_1.mkdirSync)(this.trashRoot, { recursive: true, mode: 0o700 });
        (0, fs_1.mkdirSync)(this.thumbnailsRoot, { recursive: true, mode: 0o700 });
        (0, fs_1.mkdirSync)(this.transcodesRoot, { recursive: true, mode: 0o700 });
        (0, fs_1.mkdirSync)(this.versionsRoot, { recursive: true, mode: 0o700 });
        (0, fs_1.mkdirSync)(this.uploadsRoot, { recursive: true, mode: 0o700 });
        (0, fs_1.mkdirSync)(this.quarantineRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.indexPath))
            (0, fs_1.writeFileSync)(this.indexPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.trashIndexPath))
            (0, fs_1.writeFileSync)(this.trashIndexPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.favoritesPath))
            (0, fs_1.writeFileSync)(this.favoritesPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.sharesPath))
            (0, fs_1.writeFileSync)(this.sharesPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.familySharesPath))
            (0, fs_1.writeFileSync)(this.familySharesPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.folderPermissionsPath))
            (0, fs_1.writeFileSync)(this.folderPermissionsPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.mediaJobsPath))
            (0, fs_1.writeFileSync)(this.mediaJobsPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.versionsPath))
            (0, fs_1.writeFileSync)(this.versionsPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.uploadSessionsPath))
            (0, fs_1.writeFileSync)(this.uploadSessionsPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.quarantineIndexPath))
            (0, fs_1.writeFileSync)(this.quarantineIndexPath, '[]\n', { mode: 0o600 });
        if (!(0, fs_1.existsSync)(this.backupJobsPath))
            (0, fs_1.writeFileSync)(this.backupJobsPath, '[]\n', { mode: 0o600 });
        this.ensureDeviceRegistration();
        this.refreshStorageManifest();
        this.refreshOfflinePortableCatalog();
    }
    onModuleInit() {
        this.backupSchedulerTimer = setInterval(() => {
            void this.runDueScheduledBackups();
        }, 15 * 60_000);
        this.backupSchedulerTimer.unref();
    }
    onModuleDestroy() {
        if (this.backupSchedulerTimer)
            clearInterval(this.backupSchedulerTimer);
    }
    async runDueScheduledBackups() {
        if (!process.env.MYNAS_BACKUP_ROOT?.trim())
            return;
        const now = Date.now();
        for (const job of this.readBackupJobs()) {
            if (!job.scheduleIntervalHours || job.scheduleIntervalHours < 1)
                continue;
            const lastMs = job.lastRunAt ? new Date(job.lastRunAt).getTime() : 0;
            if (now - lastMs >= job.scheduleIntervalHours * 3600_000) {
                try {
                    await this.runBackupJob({ id: 'scheduler', username: 'scheduler', displayName: 'Backup Scheduler', role: auth_types_1.Role.ADMIN }, job.id);
                }
                catch {
                }
            }
        }
    }
    health() {
        let storageState = 'connected';
        try {
            this.assertDataRootMounted();
            (0, fs_1.statfsSync)(this.root);
        }
        catch {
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
        const disk = (0, fs_1.statSync)(this.root);
        const filesystem = (0, fs_1.statfsSync)(this.root);
        const usedBytes = this.readFiles().reduce((total, file) => total + file.size, 0);
        const totalBytes = filesystem.blocks * filesystem.bsize;
        const availableBytes = filesystem.bavail * filesystem.bsize;
        return { totalBytes, usedBytes, availableBytes, volume: 'MyNAS Data', status: disk.isDirectory() ? 'healthy' : 'unavailable' };
    }
    deviceStatus(user) {
        const device = this.readDeviceRecord();
        const status = this.remoteAccessStatus(device);
        this.audit('device.status_viewed', user.id, device.deviceId, status);
        return this.publicDeviceStatus(device, status);
    }
    updateRemoteAccess(user, enabled, endpoint) {
        const device = this.readDeviceRecord();
        const normalizedEndpoint = endpoint === undefined ? device.remoteAccess.endpoint : this.validTunnelEndpoint(endpoint);
        if (enabled && !normalizedEndpoint)
            throw new common_1.BadRequestException('An HTTPS or WSS tunnel endpoint is required when remote access is enabled');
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
    storageHealth(user) {
        const checkedAt = new Date().toISOString();
        try {
            const rootStats = (0, fs_1.statSync)(this.root);
            if (!rootStats.isDirectory())
                return this.unknownStorageHealth(user, checkedAt);
            const filesystem = (0, fs_1.statfsSync)(this.root);
            const totalBytes = filesystem.blocks * filesystem.bsize;
            const availableBytes = filesystem.bavail * filesystem.bsize;
            const usedBytes = Math.max(0, totalBytes - filesystem.bfree * filesystem.bsize);
            let readOnly = false;
            try {
                (0, fs_1.accessSync)(this.root, fs_1.constants.W_OK);
            }
            catch {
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
        }
        catch {
            return this.unknownStorageHealth(user, checkedAt);
        }
    }
    recoveryManifest(user) {
        const manifest = this.refreshStorageManifest();
        this.audit('storage.manifest_viewed', user.id, manifest.storageId, manifest.rootBasename);
        return manifest;
    }
    reconcileStorage(user) {
        const indexedIds = new Set(this.readFiles().map((file) => file.id));
        const missingIndexedContent = this.readFiles().filter((file) => !(0, fs_1.existsSync)(this.contentPath(file))).map((file) => file.id);
        const unindexedContent = [];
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
    listFiles(user, query, type) {
        const term = query?.toLocaleLowerCase().trim();
        this.audit('file.listed', user.id, '*', term || 'all');
        return this.readFiles().filter((file) => this.canRead(user, file) && (!term || file.name.toLowerCase().includes(term)) && (!type || file.type === type));
    }
    listOwnedFolders(user) {
        const ownedFolders = this.readFiles().filter((file) => file.isFolder && file.ownerId === user.id);
        const byId = new Map(ownedFolders.map((folder) => [folder.id, folder]));
        const buildDisplayPath = (folder) => {
            const segments = [folder.name];
            let cursor = folder.parentId;
            const seen = new Set([folder.id]);
            while (cursor && !seen.has(cursor)) {
                seen.add(cursor);
                const parent = byId.get(cursor);
                if (!parent)
                    break;
                segments.unshift(parent.name);
                cursor = parent.parentId;
            }
            return segments.join(' / ');
        };
        this.audit('folder.owned_listed', user.id, '*', String(ownedFolders.length));
        return ownedFolders
            .map((folder) => ({ ...folder, displayPath: buildDisplayPath(folder) }))
            .sort((a, b) => a.displayPath.localeCompare(b.displayPath, undefined, { sensitivity: 'base' }));
    }
    assertOwnsFolders(user, folderIds) {
        if (!folderIds?.length)
            return;
        const allFiles = this.readFiles();
        for (const folderId of folderIds) {
            const folder = allFiles.find((item) => item.id === folderId && item.isFolder);
            if (!folder)
                throw new common_1.NotFoundException('Selected folder not found');
            if (folder.ownerId !== user.id) {
                this.audit('folder.share_denied', user.id, folderId, folder.name);
                throw new common_1.ForbiddenException('You can only share your own private folders');
            }
        }
    }
    listFolderChildren(user, parentId) {
        const allFiles = this.readFiles();
        if (parentId) {
            const parent = allFiles.find((file) => file.id === parentId && file.isFolder);
            if (!parent || !this.canRead(user, parent, 'VIEW'))
                throw new common_1.NotFoundException('Folder not found');
            return allFiles.filter((file) => file.parentId === parentId && this.canRead(user, file));
        }
        const foldersById = new Map(allFiles.filter((file) => file.isFolder).map((folder) => [folder.id, folder]));
        return allFiles.filter((file) => {
            if (!this.canRead(user, file))
                return false;
            if (!file.parentId)
                return true;
            const parent = foldersById.get(file.parentId);
            return !parent || !this.canRead(user, parent, 'VIEW');
        });
    }
    addFile(user, name, content, mimeType, type, parentId) {
        const safeName = this.safeName(name);
        this.assertUploadParent(user, parentId);
        this.assertNameAvailable(user.id, safeName, undefined, parentId);
        this.assertDiskSpaceAvailable(content.length);
        this.familyStorage.assertCanStore(user.id, content.length);
        const uploadId = crypto.randomUUID();
        this.familyStorage.reserve(user.id, uploadId, content.length);
        try {
            (0, fs_1.writeFileSync)(this.uploadPath(uploadId), content, { mode: 0o600, flag: 'wx' });
            return this.activateScannedUpload(user, {
                id: uploadId, name: safeName, expectedSize: content.length, receivedSize: content.length, mimeType,
                owner: user.displayName, ownerId: user.id, parentId, createdAt: new Date().toISOString(), expiresAt: new Date().toISOString(),
            }, 'multipart', type);
        }
        catch (error) {
            this.familyStorage.release(uploadId);
            (0, fs_1.rmSync)(this.uploadPath(uploadId), { force: true });
            throw error;
        }
    }
    createUpload(user, name, expectedSize, mimeType, parentId) {
        this.cleanupExpiredUploads();
        const safeName = this.safeName(name);
        if (!Number.isSafeInteger(expectedSize) || expectedSize < 1 || expectedSize > this.maxUploadBytes)
            throw new common_1.BadRequestException(`Upload size must be between 1 and ${this.maxUploadBytes} bytes`);
        this.assertUploadParent(user, parentId);
        this.assertNameAvailable(user.id, safeName, undefined, parentId);
        this.assertDiskSpaceAvailable(expectedSize);
        if (this.readUploadSessions().some((session) => session.ownerId === user.id && session.name.toLocaleLowerCase() === safeName.toLocaleLowerCase()))
            throw new common_1.ConflictException('An upload with that name is already in progress');
        const session = {
            id: crypto.randomUUID(), ownerId: user.id, owner: user.displayName, name: safeName, parentId, expectedSize, receivedSize: 0,
            mimeType: this.safeMimeType(mimeType), createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };
        this.familyStorage.reserve(user.id, session.id, expectedSize);
        this.writeUploadSessions([session, ...this.readUploadSessions()]);
        this.audit('upload.created', user.id, session.id, safeName);
        return this.publicUploadSession(session);
    }
    uploadStatus(user, id) {
        return this.publicUploadSession(this.findUploadSession(user, id));
    }
    async uploadChunk(user, id, source, contentRange, offset) {
        const session = this.findUploadSession(user, id);
        if (this.activeUploadWrites.has(id))
            throw new common_1.ConflictException('Another chunk is being written');
        const start = this.parseChunkOffset(contentRange, offset, session);
        if (start !== session.receivedSize)
            throw new common_1.ConflictException(`Expected offset ${session.receivedSize}`);
        const expectedChunkSize = this.parseExpectedChunkSize(contentRange, session, start);
        const temporaryPath = this.uploadPath(session.id);
        let received = 0;
        const limiter = new stream_1.Transform({ transform(chunk, _encoding, callback) {
                received += chunk.length;
                if (received > expectedChunkSize || session.receivedSize + received > session.expectedSize)
                    return callback(new Error('Chunk exceeds the declared upload size'));
                callback(null, chunk);
            } });
        this.activeUploadWrites.add(id);
        try {
            await (0, promises_1.pipeline)(source, limiter, (0, fs_1.createWriteStream)(temporaryPath, { flags: 'a', mode: 0o600 }));
            if (received !== expectedChunkSize)
                throw new common_1.BadRequestException('Chunk length does not match the declared range');
            session.receivedSize += received;
            (0, durable_fs_1.fsyncPath)(temporaryPath);
            this.writeUploadSessions(this.readUploadSessions().map((item) => item.id === id ? session : item));
            this.audit('upload.chunk_received', user.id, id, `${session.receivedSize}/${session.expectedSize}`);
            return this.publicUploadSession(session);
        }
        catch (error) {
            if ((0, fs_1.existsSync)(temporaryPath))
                (0, fs_1.truncateSync)(temporaryPath, session.receivedSize);
            if (error instanceof common_1.BadRequestException)
                throw error;
            throw new common_1.BadRequestException(error instanceof Error ? error.message : 'Upload chunk failed');
        }
        finally {
            this.activeUploadWrites.delete(id);
        }
    }
    finalizeUpload(user, id) {
        const session = this.findUploadSession(user, id);
        if (this.activeUploadWrites.has(id))
            throw new common_1.ConflictException('A chunk is still being written');
        if (session.receivedSize !== session.expectedSize)
            throw new common_1.ConflictException('Upload is incomplete');
        this.assertNameAvailable(session.ownerId, session.name, undefined, session.parentId);
        const temporaryPath = this.uploadPath(session.id);
        if (!(0, fs_1.existsSync)(temporaryPath) || (0, fs_1.statSync)(temporaryPath).size !== session.expectedSize)
            throw new common_1.ConflictException('Upload content does not match the recorded size');
        return this.activateScannedUpload(user, session, 'resumable');
    }
    createBackupJob(user, name, retentionCount = 7, scheduleIntervalHours, incremental = true) {
        const safeName = this.safeName(name);
        if (!Number.isSafeInteger(retentionCount) || retentionCount < 1 || retentionCount > 100)
            throw new common_1.BadRequestException('Retention count must be between 1 and 100');
        if (scheduleIntervalHours !== undefined && (!Number.isSafeInteger(scheduleIntervalHours) || scheduleIntervalHours < 1 || scheduleIntervalHours > 720)) {
            throw new common_1.BadRequestException('Schedule interval must be between 1 and 720 hours');
        }
        const job = {
            id: crypto.randomUUID(),
            name: safeName,
            retentionCount,
            ...(scheduleIntervalHours ? { scheduleIntervalHours } : {}),
            incremental,
            createdAt: new Date().toISOString(),
            createdBy: user.id,
        };
        this.writeBackupJobs([job, ...this.readBackupJobs()]);
        this.audit('backup.job_created', user.id, job.id, `${job.name};schedule=${scheduleIntervalHours ?? 'manual'};incremental=${incremental}`);
        return job;
    }
    listBackupJobs(user) {
        this.audit('backup.jobs_listed', user.id, '*', 'all');
        return this.readBackupJobs();
    }
    async runBackupJob(user, id) {
        const job = this.readBackupJobs().find((item) => item.id === id);
        if (!job)
            throw new common_1.NotFoundException('Backup job not found');
        const jobRoot = (0, path_1.join)(this.backupRoot(), job.id);
        (0, fs_1.mkdirSync)(jobRoot, { recursive: true, mode: 0o700 });
        const snapshotId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}`;
        const temporaryRoot = (0, path_1.join)(jobRoot, `.${snapshotId}.tmp`);
        const snapshotRoot = (0, path_1.join)(jobRoot, snapshotId);
        let prevSnapshotRoot;
        let prevChecksums;
        if (job.incremental !== false && job.lastSnapshotId) {
            const candidateRoot = (0, path_1.join)(jobRoot, job.lastSnapshotId);
            const candidateManifest = (0, path_1.join)(candidateRoot, 'backup-manifest.json');
            if ((0, fs_1.existsSync)(candidateManifest)) {
                try {
                    const parsed = JSON.parse((0, fs_1.readFileSync)(candidateManifest, 'utf8'));
                    if (parsed.checksums) {
                        prevSnapshotRoot = candidateRoot;
                        prevChecksums = parsed.checksums;
                    }
                }
                catch {
                }
            }
        }
        try {
            (0, fs_1.mkdirSync)(temporaryRoot, { recursive: true, mode: 0o700 });
            const checksums = {};
            const stats = { copied: 0, reused: 0 };
            await this.copyDataTree(this.root, (0, path_1.join)(temporaryRoot, 'customer-data'), checksums, '', prevSnapshotRoot, prevChecksums, stats);
            (0, durable_fs_1.durableWriteJson)((0, path_1.join)(temporaryRoot, 'backup-manifest.json'), {
                schemaVersion: 3,
                snapshotId,
                createdAt: new Date().toISOString(),
                jobId: job.id,
                incremental: Boolean(prevSnapshotRoot),
                reusedUnchangedFiles: stats.reused,
                copiedFiles: stats.copied,
                includesCustomerContent: true,
                checksums,
            }, 0o600);
            await this.renameWithRetry(temporaryRoot, snapshotRoot);
            const snapshots = (0, fs_1.readdirSync)(jobRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort().reverse();
            for (const expired of snapshots.slice(job.retentionCount))
                (0, fs_1.rmSync)((0, path_1.join)(jobRoot, expired), { recursive: true, force: true });
            Object.assign(job, {
                lastRunAt: new Date().toISOString(),
                lastResult: 'completed',
                lastSnapshotId: snapshotId,
                lastIncrementalReused: stats.reused,
                lastError: undefined,
            });
            this.writeBackupJobs(this.readBackupJobs().map((item) => item.id === id ? job : item));
            this.audit('backup.completed', user.id, job.id, `${snapshotId};reused=${stats.reused};copied=${stats.copied}`);
            return { ...job, snapshotPath: (0, path_1.join)(job.id, snapshotId), reusedUnchangedFiles: stats.reused, copiedFiles: stats.copied };
        }
        catch (error) {
            (0, fs_1.rmSync)(temporaryRoot, { recursive: true, force: true });
            Object.assign(job, { lastRunAt: new Date().toISOString(), lastResult: 'failed', lastError: error instanceof Error ? error.message.slice(0, 240) : 'Backup failed' });
            this.writeBackupJobs(this.readBackupJobs().map((item) => item.id === id ? job : item));
            this.audit('backup.failed', user.id, job.id, job.lastError ?? 'unknown');
            throw new common_1.ServiceUnavailableException('Backup failed');
        }
    }
    async verifyBackupJob(user, id, snapshotId) {
        const job = this.readBackupJobs().find((item) => item.id === id);
        if (!job)
            throw new common_1.NotFoundException('Backup job not found');
        const snapshotRoot = (0, path_1.join)(this.backupRoot(), job.id, snapshotId);
        const manifestPath = (0, path_1.join)(snapshotRoot, 'backup-manifest.json');
        if (!(0, fs_1.existsSync)(manifestPath))
            throw new common_1.NotFoundException('Backup snapshot not found');
        const manifest = JSON.parse((0, fs_1.readFileSync)(manifestPath, 'utf8'));
        const failures = [];
        for (const [name, checksum] of Object.entries(manifest.checksums ?? {})) {
            const target = (0, path_1.resolve)(snapshotRoot, name);
            if (!target.startsWith(`${snapshotRoot}${process.platform === 'win32' ? '\\' : '/'}`) || !(0, fs_1.existsSync)(target) || await this.hashFile(target) !== checksum)
                failures.push(name);
        }
        this.audit('backup.verified', user.id, job.id, failures.length ? `failed=${failures.join(',')}` : 'success');
        return { jobId: id, snapshotId, verified: failures.length === 0, failures };
    }
    listQuarantinedItems(user) {
        this.audit('quarantine.listed', user.id, '*', 'all');
        return this.readQuarantinedItems();
    }
    cancelUpload(user, id) {
        const session = this.findUploadSession(user, id);
        if (this.activeUploadWrites.has(id))
            throw new common_1.ConflictException('A chunk is still being written');
        (0, fs_1.rmSync)(this.uploadPath(session.id), { force: true });
        this.writeUploadSessions(this.readUploadSessions().filter((item) => item.id !== session.id));
        this.familyStorage.release(session.id);
        this.audit('upload.cancelled', user.id, id, session.name);
    }
    mediaStatus(user, id) {
        const file = this.findReadableFile(user, id, 'VIEW');
        const job = this.readMediaJobs().find((item) => item.fileId === file.id);
        const transcodeReady = (0, fs_1.existsSync)(this.transcodePath(file.id));
        const hasThumbnail = (0, fs_1.existsSync)((0, path_1.join)(this.thumbnailsRoot, `${file.id}.jpg`));
        if (!job) {
            return { fileId: file.id, category: file.type, state: 'completed', outcome: 'unsupported', hasThumbnail, transcodeReady, updatedAt: file.modifiedAt };
        }
        return {
            fileId: job.fileId,
            category: job.category,
            mimeType: job.mimeType,
            state: job.state,
            outcome: job.outcome,
            hasThumbnail,
            transcodeReady,
            error: job.error,
            updatedAt: job.updatedAt,
        };
    }
    thumbnail(user, id) {
        const file = this.findReadableFile(user, id, 'VIEW');
        const thumbnailPath = (0, path_1.join)(this.thumbnailsRoot, `${file.id}.jpg`);
        if ((0, fs_1.existsSync)(thumbnailPath)) {
            return { stream: (0, fs_1.createReadStream)(thumbnailPath), mimeType: 'image/jpeg', immutable: true };
        }
        if (file.type === 'image') {
            const contentPath = this.contentPath(file);
            if ((0, fs_1.existsSync)(contentPath)) {
                const stream = file.encrypted && this.userVault
                    ? this.userVault.createDecryptedReadStream(file.ownerId, contentPath)
                    : (0, fs_1.createReadStream)(contentPath);
                return { stream, mimeType: this.guessContentType(file.name, file.type), immutable: false };
            }
        }
        throw new common_1.NotFoundException('Thumbnail not available');
    }
    createFolder(user, name, parentId) {
        const safeName = this.safeName(name);
        const allFiles = this.readFiles();
        const parent = parentId ? allFiles.find((file) => file.id === parentId && file.isFolder) : undefined;
        if (parentId && (!parent || !this.canWriteToFolder(user, parent)))
            throw new common_1.ForbiddenException('You cannot create folders here');
        const ownerId = parent && parent.ownerId !== user.id && user.role !== auth_types_1.Role.ADMIN ? parent.ownerId : user.id;
        this.assertNameAvailable(ownerId, safeName, undefined, parentId);
        const folderId = crypto.randomUUID();
        const relativePath = this.buildReadableRelativePath(allFiles, ownerId, safeName, parentId, user.username);
        const folder = {
            id: folderId,
            name: safeName,
            size: 0,
            type: 'other',
            modifiedAt: new Date().toISOString(),
            owner: parent?.owner ?? user.displayName,
            ownerId,
            parentId,
            relativePath,
            shared: false,
            isFolder: true,
        };
        (0, fs_1.mkdirSync)(this.contentPath(folder), { recursive: true, mode: 0o700 });
        this.writeFiles([folder, ...allFiles]);
        this.audit('folder.created', user.id, folder.id, folder.name);
        this.syncRecoveryMirrors(user.id);
        return folder;
    }
    grantFolderPermission(user, folderId, recipientUserId, canDownload, canUpload, expiresAt, canRename = false, canDelete = false) {
        const folder = this.findActiveFile(user, folderId);
        if (!folder.isFolder)
            throw new common_1.BadRequestException('Only folders can be shared with family members');
        if (recipientUserId === user.id)
            throw new common_1.BadRequestException('You already own this folder');
        const recipient = this.authService.getUser(recipientUserId);
        if (!recipient.enabled || (recipient.expiresAt && new Date(recipient.expiresAt).getTime() <= Date.now()))
            throw new common_1.BadRequestException('Recipient account is unavailable');
        const expiry = expiresAt ? new Date(expiresAt) : undefined;
        if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now()))
            throw new common_1.BadRequestException('Permission expiry must be in the future');
        const permissions = this.readFolderPermissions().filter((permission) => !(permission.folderId === folderId && permission.userId === recipientUserId));
        const permission = {
            folderId,
            userId: recipientUserId,
            canView: true,
            canDownload,
            canUpload,
            canRename,
            canDelete,
            createdAt: new Date().toISOString(),
            ...(expiry ? { expiresAt: expiry.toISOString() } : {}),
        };
        this.writeFolderPermissions([permission, ...permissions]);
        this.audit('folder.permission_granted', user.id, folderId, `recipient=${recipientUserId};download=${canDownload};upload=${canUpload};rename=${canRename};delete=${canDelete}`);
        this.syncRecoveryMirrors(user.id);
        return permission;
    }
    listFolderPermissions(user, folderId) {
        const folder = this.findActiveFile(user, folderId);
        if (!folder.isFolder)
            throw new common_1.BadRequestException('Only folders have family permissions');
        return this.readFolderPermissions().filter((permission) => permission.folderId === folderId);
    }
    revokeFolderPermission(user, folderId, recipientUserId) {
        const folder = this.findActiveFile(user, folderId);
        if (!folder.isFolder)
            throw new common_1.BadRequestException('Only folders have family permissions');
        const permissions = this.readFolderPermissions();
        if (!permissions.some((permission) => permission.folderId === folderId && permission.userId === recipientUserId))
            throw new common_1.NotFoundException('Folder permission not found');
        this.writeFolderPermissions(permissions.filter((permission) => permission.folderId !== folderId || permission.userId !== recipientUserId));
        this.audit('folder.permission_revoked', user.id, folderId, `recipient=${recipientUserId}`);
    }
    renameFile(user, id, name) {
        const file = this.findModifiableFile(user, id, 'rename');
        const safeName = this.safeName(name);
        const allFiles = this.readFiles();
        if (file.name !== safeName)
            this.assertNameAvailable(file.ownerId, safeName, id, file.parentId);
        const oldRelative = file.relativePath ?? file.id;
        const oldDiskPath = this.contentPath(file);
        const baseNewRelative = this.buildReadableRelativePath(allFiles, file.ownerId, safeName, file.parentId, user.username);
        const newRelative = file.encrypted && !file.isFolder ? `${baseNewRelative}${user_vault_service_1.VAULT_FILE_SUFFIX}` : baseNewRelative;
        const newDiskPath = this.resolveStoragePath(newRelative);
        if (oldDiskPath !== newDiskPath && (0, fs_1.existsSync)(oldDiskPath)) {
            (0, fs_1.mkdirSync)((0, path_1.dirname)(newDiskPath), { recursive: true, mode: 0o700 });
            (0, fs_1.renameSync)(oldDiskPath, newDiskPath);
        }
        file.name = safeName;
        file.relativePath = newRelative;
        file.modifiedAt = new Date().toISOString();
        const updated = allFiles.map((item) => {
            if (item.id === id)
                return file;
            if (file.isFolder && item.relativePath && item.relativePath.startsWith(`${oldRelative}/`)) {
                return { ...item, relativePath: `${newRelative}${item.relativePath.slice(oldRelative.length)}` };
            }
            return item;
        });
        this.writeFiles(updated);
        this.audit(file.isFolder ? 'folder.renamed' : 'file.renamed', user.id, id, safeName);
        this.syncRecoveryMirrors(user.id);
        return file;
    }
    moveFile(user, id, targetParentId) {
        const file = this.findActiveFile(user, id);
        const normalizedTarget = targetParentId || undefined;
        if (normalizedTarget === file.id)
            throw new common_1.BadRequestException('Cannot move a folder into itself');
        const allFiles = this.readFiles();
        if (normalizedTarget) {
            const targetFolder = allFiles.find((item) => item.id === normalizedTarget && item.isFolder);
            if (!targetFolder || !this.canWriteToFolder(user, targetFolder)) {
                throw new common_1.ForbiddenException('You cannot move items into the target folder');
            }
            if (file.isFolder) {
                let cursor = targetFolder.parentId;
                while (cursor) {
                    if (cursor === file.id)
                        throw new common_1.BadRequestException('Cannot move a folder into one of its subfolders');
                    cursor = allFiles.find((item) => item.id === cursor)?.parentId;
                }
            }
        }
        this.assertNameAvailable(file.ownerId, file.name, file.id, normalizedTarget);
        const oldRelative = file.relativePath ?? file.id;
        const oldDiskPath = this.contentPath(file);
        const baseNewRelative = this.buildReadableRelativePath(allFiles, file.ownerId, file.name, normalizedTarget, user.username);
        const newRelative = file.encrypted && !file.isFolder ? `${baseNewRelative}${user_vault_service_1.VAULT_FILE_SUFFIX}` : baseNewRelative;
        const newDiskPath = this.resolveStoragePath(newRelative);
        if (oldDiskPath !== newDiskPath && (0, fs_1.existsSync)(oldDiskPath)) {
            (0, fs_1.mkdirSync)((0, path_1.dirname)(newDiskPath), { recursive: true, mode: 0o700 });
            (0, fs_1.renameSync)(oldDiskPath, newDiskPath);
        }
        file.parentId = normalizedTarget;
        file.relativePath = newRelative;
        file.modifiedAt = new Date().toISOString();
        const updated = allFiles.map((item) => {
            if (item.id === id)
                return file;
            if (file.isFolder && item.relativePath && item.relativePath.startsWith(`${oldRelative}/`)) {
                return { ...item, relativePath: `${newRelative}${item.relativePath.slice(oldRelative.length)}` };
            }
            return item;
        });
        this.writeFiles(updated);
        this.audit(file.isFolder ? 'folder.moved' : 'file.moved', user.id, id, normalizedTarget ?? 'root');
        this.syncRecoveryMirrors(user.id);
        return file;
    }
    copyFile(user, id, targetParentId, newName) {
        const source = this.findReadableFile(user, id, 'DOWNLOAD');
        if (source.isFolder)
            throw new common_1.BadRequestException('Copying folders is not supported yet; copy individual files');
        const normalizedTarget = targetParentId || undefined;
        this.assertUploadParent(user, normalizedTarget);
        const baseName = newName?.trim() ? this.safeName(newName) : this.safeName(`Copy of ${source.name}`);
        this.assertNameAvailable(user.id, baseName, undefined, normalizedTarget);
        this.familyStorage.assertCanStore(user.id, source.size);
        const sourcePath = this.contentPath(source);
        if (!(0, fs_1.existsSync)(sourcePath))
            throw new common_1.NotFoundException('File content not found');
        const allFiles = this.readFiles();
        const copyId = crypto.randomUUID();
        const shouldEncryptTarget = Boolean(this.userVault?.isVaultEnabled(user.id));
        const baseRelative = this.buildReadableRelativePath(allFiles, user.id, baseName, normalizedTarget, user.username);
        const relativePath = shouldEncryptTarget ? `${baseRelative}${user_vault_service_1.VAULT_FILE_SUFFIX}` : baseRelative;
        const copyRecord = {
            id: copyId,
            name: baseName,
            type: source.type,
            size: source.size,
            sha256: source.sha256,
            source: source.source ?? 'web',
            modifiedAt: new Date().toISOString(),
            owner: user.displayName,
            ownerId: user.id,
            parentId: normalizedTarget,
            relativePath,
            shared: false,
            ...(shouldEncryptTarget ? { encrypted: true } : {}),
        };
        const destinationPath = this.contentPath(copyRecord);
        if (!source.encrypted && !shouldEncryptTarget) {
            (0, durable_fs_1.durableCopyFile)(sourcePath, destinationPath);
            if (!copyRecord.sha256)
                copyRecord.sha256 = this.hashFileSync(destinationPath);
        }
        else if (!source.encrypted && shouldEncryptTarget && this.userVault) {
            if (!copyRecord.sha256)
                copyRecord.sha256 = this.hashFileSync(sourcePath);
            this.userVault.encryptFileSync(user.id, sourcePath, destinationPath);
        }
        else if (source.encrypted && this.userVault) {
            const tempPlain = (0, path_1.join)(this.uploadsRoot, `copy-${copyId}.tmp`);
            try {
                const dec = this.userVault.decryptFileToPathSync(source.ownerId, sourcePath, tempPlain);
                if (!copyRecord.sha256)
                    copyRecord.sha256 = dec.sha256;
                if (shouldEncryptTarget) {
                    this.userVault.encryptFileSync(user.id, tempPlain, destinationPath);
                }
                else {
                    (0, durable_fs_1.durableCommitFile)(tempPlain, destinationPath);
                }
            }
            finally {
                (0, fs_1.rmSync)(tempPlain, { force: true });
            }
        }
        this.writeFiles([copyRecord, ...allFiles]);
        this.createMediaJob(copyRecord);
        this.audit('file.copied', user.id, copyRecord.id, copyRecord.name);
        this.syncRecoveryMirrors(user.id);
        return copyRecord;
    }
    checkExistingFiles(user, items, parentId) {
        const owned = this.readFiles().filter((f) => !f.isFolder && f.ownerId === user.id);
        const bySha = new Set(owned.map((f) => f.sha256).filter(Boolean));
        const byNameSize = new Set(owned
            .filter((f) => (!parentId || f.parentId === parentId))
            .map((f) => `${f.name.toLowerCase()}|${f.size}`));
        const results = items.map((item) => {
            const safe = (0, durable_fs_1.sanitizePortableName)((0, path_1.basename)(item.name));
            const matchedBySha = Boolean(item.sha256 && bySha.has(item.sha256.toLowerCase()));
            const matchedByNameSize = Boolean(safe && byNameSize.has(`${safe.toLowerCase()}|${item.size}`));
            return {
                name: item.name,
                exists: matchedBySha || matchedByNameSize,
                matchReason: matchedBySha ? 'sha256' : matchedByNameSize ? 'name+size' : null,
            };
        });
        return { results, existingCount: results.filter((r) => r.exists).length };
    }
    verifyBackups(user, items) {
        const allFiles = this.readFiles();
        let indexMutated = false;
        const ownedFiles = allFiles.filter((file) => !file.isFolder && file.ownerId === user.id);
        const bySha = new Map();
        for (const file of ownedFiles) {
            const diskPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(diskPath))
                continue;
            if (!file.sha256) {
                file.sha256 = this.hashFileSync(diskPath);
                indexMutated = true;
            }
            if (!bySha.has(file.sha256))
                bySha.set(file.sha256, file);
        }
        if (indexMutated)
            this.writeFiles(allFiles);
        const verified = [];
        const unverified = [];
        for (const item of items) {
            const normalizedSha = item.sha256.trim().toLowerCase();
            const match = bySha.get(normalizedSha);
            if (!match) {
                unverified.push({ assetId: item.assetId, fileName: item.fileName, sha256: normalizedSha, reason: 'Checksum not found on Home NAS' });
                continue;
            }
            const diskPath = this.contentPath(match);
            if (!(0, fs_1.existsSync)(diskPath) || (item.size !== undefined && (0, fs_1.statSync)(diskPath).size !== item.size)) {
                unverified.push({ assetId: item.assetId, fileName: item.fileName, sha256: normalizedSha, reason: 'File size mismatch on disk' });
                continue;
            }
            verified.push({
                assetId: item.assetId,
                fileName: item.fileName,
                sha256: normalizedSha,
                nasFileId: match.id,
                nasPath: match.relativePath ?? match.name,
                size: match.size,
            });
        }
        const totalReclaimableBytes = verified.reduce((sum, item) => sum + item.size, 0);
        this.audit('backup.phone_verified', user.id, '*', `verified=${verified.length};unverified=${unverified.length};bytes=${totalReclaimableBytes}`);
        return { verified, unverified, totalReclaimableBytes };
    }
    backupCleanupSuggestions(user) {
        const allFiles = this.readFiles();
        let indexMutated = false;
        const ownedFiles = allFiles.filter((file) => !file.isFolder && file.ownerId === user.id);
        const foldersById = new Map(allFiles.filter((file) => file.isFolder && file.ownerId === user.id).map((folder) => [folder.id, folder]));
        const bySha = new Map();
        const mobileBackedUpFiles = [];
        for (const file of ownedFiles) {
            const diskPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(diskPath))
                continue;
            if (!file.sha256) {
                file.sha256 = this.hashFileSync(diskPath);
                indexMutated = true;
            }
            const group = bySha.get(file.sha256) ?? [];
            group.push(file);
            bySha.set(file.sha256, group);
            const parentFolderName = file.parentId ? foldersById.get(file.parentId)?.name.toLowerCase() : '';
            const isMobileMedia = file.source === 'mobile-backup'
                || parentFolderName === 'mobile backup'
                || ['image', 'video'].includes(file.type);
            if (isMobileMedia) {
                mobileBackedUpFiles.push({
                    id: file.id,
                    name: file.name,
                    type: file.type,
                    size: file.size,
                    sha256: file.sha256,
                    relativePath: file.relativePath ?? file.name,
                    modifiedAt: file.modifiedAt,
                });
            }
        }
        if (indexMutated)
            this.writeFiles(allFiles);
        const duplicateGroups = [];
        for (const [sha256, group] of bySha.entries()) {
            if (group.length < 2)
                continue;
            const sorted = [...group].sort((a, b) => a.modifiedAt.localeCompare(b.modifiedAt));
            const [keep, ...duplicates] = sorted;
            duplicateGroups.push({
                sha256,
                keep: { id: keep.id, name: keep.name, size: keep.size, relativePath: keep.relativePath ?? keep.name },
                duplicates: duplicates.map((d) => ({ id: d.id, name: d.name, size: d.size, relativePath: d.relativePath ?? d.name })),
                reclaimableBytes: duplicates.reduce((sum, d) => sum + d.size, 0),
            });
        }
        const trashedOwned = this.readTrash().filter((item) => item.file.ownerId === user.id);
        const duplicateFileCount = duplicateGroups.reduce((sum, g) => sum + g.duplicates.length, 0);
        const duplicateReclaimableBytes = duplicateGroups.reduce((sum, g) => sum + g.reclaimableBytes, 0);
        const trashReclaimableBytes = trashedOwned.reduce((sum, t) => sum + (t.file.size || 0), 0);
        const totalVerifiedBackedUpBytes = mobileBackedUpFiles.reduce((sum, f) => sum + f.size, 0);
        return {
            generatedAt: new Date().toISOString(),
            verifiedBackedUpCount: mobileBackedUpFiles.length,
            totalVerifiedBackedUpBytes,
            duplicateGroups,
            duplicateFileCount,
            duplicateReclaimableBytes,
            trashCount: trashedOwned.length,
            trashReclaimableBytes,
            totalReclaimableOnNasBytes: duplicateReclaimableBytes + trashReclaimableBytes,
            mobileBackedUpFiles: mobileBackedUpFiles.slice(0, 50),
        };
    }
    cleanupDuplicates(user) {
        const suggestions = this.backupCleanupSuggestions(user);
        let movedToTrashCount = 0;
        let reclaimedBytes = 0;
        for (const group of suggestions.duplicateGroups) {
            for (const dup of group.duplicates) {
                this.trashFile(user, dup.id);
                movedToTrashCount += 1;
                reclaimedBytes += dup.size;
            }
        }
        this.audit('files.duplicates_cleaned', user.id, '*', `count=${movedToTrashCount};bytes=${reclaimedBytes}`);
        this.syncRecoveryMirrors(user.id);
        return { movedToTrashCount, reclaimedBytes };
    }
    emptyTrash(user) {
        const trashed = this.listTrash(user);
        let deletedCount = 0;
        let reclaimedBytes = 0;
        for (const entry of trashed) {
            this.permanentlyDeleteTrash(user, entry.file.id);
            deletedCount += 1;
            reclaimedBytes += entry.file.size || 0;
        }
        this.audit('trash.emptied', user.id, '*', `count=${deletedCount};bytes=${reclaimedBytes}`);
        this.syncRecoveryMirrors(user.id);
        return { deletedCount, reclaimedBytes };
    }
    storagePortability(user) {
        const allFiles = this.readFiles();
        const visibleFiles = user.role === auth_types_1.Role.ADMIN
            ? allFiles.filter((f) => !f.isFolder)
            : allFiles.filter((f) => !f.isFolder && f.ownerId === user.id);
        const uuidLike = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/i;
        const legacyUuidCount = visibleFiles.filter((f) => !f.relativePath || uuidLike.test(f.relativePath)).length;
        const readableCount = visibleFiles.length - legacyUuidCount;
        const checksummedCount = visibleFiles.filter((f) => Boolean(f.sha256)).length;
        const encryptedCount = visibleFiles.filter((f) => Boolean(f.encrypted)).length;
        const fsInfo = this.detectFilesystemPortability();
        const readmePath = (0, path_1.join)(this.root, 'README_HOW_TO_ACCESS_YOUR_FILES.txt');
        const catalogPath = (0, path_1.join)(this.root, 'OPEN_MY_FILES_OFFLINE.html');
        return {
            checkedAt: new Date().toISOString(),
            singleDriveRoot: (0, path_1.basename)(this.root),
            filesFolderName: 'files',
            filesystem: fsInfo,
            durableFsyncEnabled: true,
            atomicMetadataEnabled: true,
            portableFilenamesEnforced: true,
            counts: {
                totalFiles: visibleFiles.length,
                humanReadableFiles: readableCount,
                legacyUuidFiles: legacyUuidCount,
                sha256ProtectedFiles: checksummedCount,
                encryptedFiles: encryptedCount,
            },
            offlineArtifacts: {
                readmeReady: (0, fs_1.existsSync)(readmePath),
                offlineCatalogReady: (0, fs_1.existsSync)(catalogPath),
            },
            recommendation: !fsInfo.windowsReadable
                ? 'This drive is formatted as Linux-only ext4. To unplug and read directly on Windows & Mac without drivers, format a fresh external HDD as exFAT (Windows + Mac + Pi) or NTFS (Windows + Pi) using scripts/mount-portable-drive.sh.'
                : !fsInfo.journaled
                    ? 'exFAT is natively readable on Windows, Mac, and Raspberry Pi! Always use Safely Eject HDD (or wait 2 seconds after upload completes) before pulling the USB cable.'
                    : 'Drive filesystem is journaled and natively readable when plugged directly into a computer!',
        };
    }
    verifyDiskIntegrity(user) {
        const allFiles = this.readFiles();
        const scope = user.role === auth_types_1.Role.ADMIN
            ? allFiles.filter((f) => !f.isFolder)
            : allFiles.filter((f) => !f.isFolder && f.ownerId === user.id);
        let indexUpdated = false;
        let verifiedCount = 0;
        const corrupted = [];
        const missing = [];
        for (const file of scope) {
            const diskPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(diskPath)) {
                missing.push({ id: file.id, name: file.name, relativePath: file.relativePath ?? file.name });
                continue;
            }
            let actualSha;
            if (file.encrypted && this.userVault) {
                const check = this.userVault.verifyEncryptedFileAndHash(file.ownerId, diskPath);
                if (!check.ok || !check.sha256) {
                    corrupted.push({
                        id: file.id,
                        name: file.name,
                        relativePath: file.relativePath ?? file.name,
                        expectedSha256: file.sha256 ?? 'authenticated-vault',
                        actualSha256: check.error ?? 'gcm-auth-failed',
                    });
                    continue;
                }
                actualSha = check.sha256;
            }
            else {
                actualSha = this.hashFileSync(diskPath);
            }
            if (!file.sha256) {
                file.sha256 = actualSha;
                indexUpdated = true;
                verifiedCount += 1;
            }
            else if (file.sha256 !== actualSha) {
                corrupted.push({
                    id: file.id,
                    name: file.name,
                    relativePath: file.relativePath ?? file.name,
                    expectedSha256: file.sha256,
                    actualSha256: actualSha,
                });
            }
            else {
                verifiedCount += 1;
            }
        }
        if (indexUpdated)
            this.writeFiles(allFiles);
        this.refreshOfflinePortableCatalog();
        const healthy = corrupted.length === 0 && missing.length === 0;
        this.audit('storage.integrity_verified', user.id, '*', `healthy=${healthy};verified=${verifiedCount};corrupted=${corrupted.length};missing=${missing.length}`);
        return {
            checkedAt: new Date().toISOString(),
            healthy,
            checkedFiles: scope.length,
            verifiedCount,
            corrupted,
            missing,
        };
    }
    migrateToPortableReadablePaths(user) {
        const allFiles = this.readFiles();
        const uuidLike = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/i;
        let migratedCount = 0;
        for (const file of allFiles) {
            if (file.isFolder)
                continue;
            if (file.relativePath && !uuidLike.test(file.relativePath))
                continue;
            const oldPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(oldPath))
                continue;
            const newRelative = this.buildReadableRelativePath(allFiles, file.ownerId, file.name, file.parentId);
            const newPath = this.resolveStoragePath(newRelative);
            if (oldPath !== newPath && !(0, fs_1.existsSync)(newPath)) {
                (0, durable_fs_1.durableCommitFile)(oldPath, newPath);
                file.relativePath = newRelative;
                if (!file.sha256)
                    file.sha256 = this.hashFileSync(newPath);
                migratedCount += 1;
            }
        }
        if (migratedCount > 0) {
            this.writeFiles(allFiles);
            this.syncRecoveryMirrors(user.id);
        }
        this.refreshOfflinePortableCatalog();
        this.audit('storage.migrated_readable', user.id, '*', `migrated=${migratedCount}`);
        return { migratedCount, portability: this.storagePortability(user) };
    }
    userVaultFileCounts(userId) {
        const owned = this.readFiles().filter((f) => !f.isFolder && f.ownerId === userId);
        const encryptedFileCount = owned.filter((f) => Boolean(f.encrypted)).length;
        return {
            totalOwnedFiles: owned.length,
            encryptedFileCount,
            unencryptedFileCount: owned.length - encryptedFileCount,
        };
    }
    encryptExistingUserFiles(user) {
        if (!this.userVault)
            throw new common_1.ServiceUnavailableException('Personal folder vault is unavailable');
        const allFiles = this.readFiles();
        let encryptedCount = 0;
        for (const file of allFiles) {
            if (file.isFolder || file.ownerId !== user.id || file.encrypted)
                continue;
            const oldPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(oldPath))
                continue;
            if (!file.sha256)
                file.sha256 = this.hashFileSync(oldPath);
            const baseRel = this.buildReadableRelativePath(allFiles, file.ownerId, file.name, file.parentId, user.username);
            const newRel = `${baseRel}${user_vault_service_1.VAULT_FILE_SUFFIX}`;
            const newPath = this.resolveStoragePath(newRel);
            this.userVault.encryptFileSync(user.id, oldPath, newPath);
            if (oldPath !== newPath)
                (0, fs_1.rmSync)(oldPath, { force: true });
            file.relativePath = newRel;
            file.encrypted = true;
            encryptedCount += 1;
        }
        if (encryptedCount > 0) {
            this.writeFiles(allFiles);
            this.syncRecoveryMirrors(user.id);
        }
        this.refreshOfflinePortableCatalog();
        this.audit('vault.existing_encrypted', user.id, '*', `count=${encryptedCount}`);
        return { encryptedCount };
    }
    decryptExistingUserFiles(user) {
        if (!this.userVault)
            throw new common_1.ServiceUnavailableException('Personal folder vault is unavailable');
        const allFiles = this.readFiles();
        let decryptedCount = 0;
        for (const file of allFiles) {
            if (file.isFolder || file.ownerId !== user.id || !file.encrypted)
                continue;
            const oldPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(oldPath))
                continue;
            const newRel = this.buildReadableRelativePath(allFiles, file.ownerId, file.name, file.parentId, user.username);
            const newPath = this.resolveStoragePath(newRel);
            const res = this.userVault.decryptFileToPathSync(user.id, oldPath, newPath);
            if (oldPath !== newPath)
                (0, fs_1.rmSync)(oldPath, { force: true });
            file.relativePath = newRel;
            file.encrypted = false;
            if (!file.sha256)
                file.sha256 = res.sha256;
            decryptedCount += 1;
        }
        if (decryptedCount > 0) {
            this.writeFiles(allFiles);
            this.syncRecoveryMirrors(user.id);
        }
        this.refreshOfflinePortableCatalog();
        this.audit('vault.existing_decrypted', user.id, '*', `count=${decryptedCount}`);
        return { decryptedCount };
    }
    refreshOfflinePortableCatalog() {
        try {
            const files = this.readFiles().filter((f) => !f.isFolder);
            const encryptedCount = files.filter((f) => f.encrypted).length;
            const nowIso = new Date().toISOString();
            const readme = [
                '==============================================================',
                '  MyNAS — YOUR PRIVATE CLOUD (DIRECT COMPUTER ACCESS GUIDE)',
                '==============================================================',
                '',
                'Your files are stored inside per-user folders under "files":',
                '',
                '  files/<username>/<Folder>/<filename>',
                '',
                'PER-USER PASSWORD-PROTECTED FOLDERS (.mynasvault):',
                '  When Personal Folder Vault is enabled for a user, their files',
                '  are individually encrypted with AES-256-GCM using THAT user\'s',
                '  personal password (wrapped in files/<username>/MYNAS_VAULT_KEY.json).',
                '  Other family members cannot open your private folder on a laptop!',
                '',
                'HOW TO OPEN YOUR FILES ON ANY WINDOWS, MAC, OR LINUX LAPTOP:',
                '1. Double-click "OPEN_MY_FILES_OFFLINE.html" in any web browser',
                '   (100% offline — no internet, no Raspberry Pi, no app install!).',
                '2. Click "Select My Personal Folder" -> choose files/<your-username>',
                '   -> enter YOUR personal password -> preview or save decrypted files.',
                '3. Standard (unencrypted) files can also be opened directly in',
                '   File Explorer / Finder inside the "files" folder.',
                '4. Do NOT delete ".nas-system" or "MYNAS_VAULT_KEY.json" — they',
                '   preserve your recovery metadata and personal vault key.',
                '5. Always use "Safely Remove Hardware / Eject" before unplugging.',
                '',
                `Last catalog sync: ${nowIso}`,
                `Total indexed files: ${files.length} (${encryptedCount} password-encrypted)`,
                '',
            ].join('\n');
            const html = (0, offline_vault_html_1.buildOfflineVaultHtml)(files.map((f) => ({
                name: f.name,
                owner: f.owner,
                relativePath: f.relativePath ?? f.id,
                size: f.size,
                modifiedAt: f.modifiedAt,
                sha256: f.sha256,
                encrypted: Boolean(f.encrypted),
            })), nowIso);
            (0, durable_fs_1.durableWriteText)((0, path_1.join)(this.root, 'README_HOW_TO_ACCESS_YOUR_FILES.txt'), readme, 0o644);
            (0, durable_fs_1.durableWriteText)((0, path_1.join)(this.root, 'OPEN_MY_FILES_OFFLINE.html'), html, 0o644);
        }
        catch {
        }
    }
    detectFilesystemPortability() {
        if (process.platform === 'win32') {
            return { type: 'ntfs', windowsReadable: true, macReadable: true, linuxReadable: true, journaled: true };
        }
        if (process.platform === 'linux') {
            const res = (0, child_process_1.spawnSync)('findmnt', ['-n', '-o', 'FSTYPE', '--target', this.root], { encoding: 'utf8', timeout: 3_000, windowsHide: true });
            const fsType = (res.stdout || '').trim().toLowerCase() || 'unknown';
            if (fsType === 'exfat') {
                return { type: 'exfat', windowsReadable: true, macReadable: true, linuxReadable: true, journaled: false };
            }
            if (fsType === 'ntfs' || fsType === 'ntfs3' || fsType === 'fuseblk') {
                return { type: fsType, windowsReadable: true, macReadable: true, linuxReadable: true, journaled: true };
            }
            if (fsType === 'vfat' || fsType === 'fat32') {
                return { type: fsType, windowsReadable: true, macReadable: true, linuxReadable: true, journaled: false };
            }
            return { type: fsType, windowsReadable: false, macReadable: false, linuxReadable: true, journaled: fsType === 'ext4' || fsType === 'btrfs' || fsType === 'xfs' };
        }
        return { type: process.platform, windowsReadable: true, macReadable: true, linuxReadable: true, journaled: true };
    }
    listUserShares(user) {
        const filesById = new Map(this.readFiles().map((file) => [file.id, file]));
        return this.readShares()
            .filter((share) => share.ownerId === user.id)
            .map((share) => {
            const file = filesById.get(share.fileId);
            return {
                ...this.publicManagementShare(share),
                fileName: file?.name ?? '(Deleted file)',
                fileType: file?.type ?? 'other',
                active: this.isShareActive(share) && Boolean(file),
            };
        });
    }
    previewFile(user, id) {
        const file = this.findReadableFile(user, id, 'VIEW');
        if (file.isFolder)
            throw new common_1.BadRequestException('Folders cannot be previewed');
        const contentPath = this.contentPath(file);
        if (!(0, fs_1.existsSync)(contentPath))
            throw new common_1.NotFoundException('File content not found');
        const mimeType = this.guessContentType(file.name, file.type);
        this.audit('file.previewed', user.id, id, file.name);
        const stream = file.encrypted && this.userVault
            ? this.userVault.createDecryptedReadStream(file.ownerId, contentPath)
            : (0, fs_1.createReadStream)(contentPath);
        return { file, mimeType, stream };
    }
    snapshotFile(user, id) {
        const file = this.findActiveFile(user, id);
        if (file.isFolder)
            throw new common_1.BadRequestException('Folders do not have file versions');
        const source = this.contentPath(file);
        if (!(0, fs_1.existsSync)(source))
            throw new common_1.NotFoundException('File content not found');
        const version = { id: crypto.randomUUID(), fileId: file.id, ownerId: file.ownerId, name: file.name, size: file.size, createdAt: new Date().toISOString(), createdBy: user.id };
        const destination = this.versionPath(version);
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destination), { recursive: true, mode: 0o700 });
        (0, fs_1.copyFileSync)(source, destination, fs_1.constants.COPYFILE_EXCL);
        const versions = [version, ...this.readVersions()];
        const fileVersions = versions.filter((item) => item.fileId === file.id).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
        for (const expired of fileVersions.slice(this.versionLimit())) {
            (0, fs_1.rmSync)(this.versionPath(expired), { force: true });
        }
        this.writeVersions(versions.filter((item) => !fileVersions.slice(this.versionLimit()).some((expired) => expired.id === item.id)));
        this.audit('file.version_created', user.id, file.id, version.id);
        return version;
    }
    listFileVersions(user, id) {
        this.findActiveFile(user, id);
        return this.readVersions().filter((version) => version.fileId === id).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    }
    restoreFileVersion(user, id, versionId) {
        const file = this.findActiveFile(user, id);
        const version = this.readVersions().find((item) => item.id === versionId && item.fileId === file.id);
        if (!version)
            throw new common_1.NotFoundException('File version not found');
        const source = this.versionPath(version);
        if (!(0, fs_1.existsSync)(source))
            throw new common_1.NotFoundException('Version content not found');
        const destination = this.contentPath(file);
        this.snapshotFile(user, file.id);
        (0, fs_1.copyFileSync)(source, destination);
        file.size = version.size;
        file.modifiedAt = new Date().toISOString();
        this.writeFiles(this.readFiles().map((item) => item.id === file.id ? file : item));
        this.audit('file.version_restored', user.id, file.id, version.id);
        return file;
    }
    createFileShare(user, id, permission, expiresAt) {
        const file = this.findShareableFile(user, id);
        const expiry = expiresAt ? new Date(expiresAt) : undefined;
        if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) {
            throw new common_1.BadRequestException('Share expiry must be in the future');
        }
        const token = (0, crypto_1.randomBytes)(32).toString('base64url');
        const share = {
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
    listFileShares(user, id) {
        this.findShareableFile(user, id);
        return this.readShares().filter((share) => share.fileId === id).map((share) => this.publicManagementShare(share));
    }
    revokeFileShare(user, fileId, shareId) {
        const file = this.findShareableFile(user, fileId);
        const shares = this.readShares();
        const share = shares.find((item) => item.id === shareId && item.fileId === file.id);
        if (!share)
            throw new common_1.NotFoundException('Share not found');
        if (!share.revokedAt)
            share.revokedAt = new Date().toISOString();
        this.writeShares(shares);
        file.shared = shares.some((item) => item.fileId === file.id && this.isShareActive(item));
        this.writeFiles(this.readFiles().map((item) => item.id === file.id ? file : item));
        this.audit('share.revoked', user.id, file.id, file.name);
        return this.publicManagementShare(share);
    }
    createFamilyShare(user, fileId, recipientUserId, permission, expiresAt) {
        const file = this.findShareableFile(user, fileId);
        if (recipientUserId === user.id)
            throw new common_1.BadRequestException('You already own this item');
        const recipient = this.authService.getUser(recipientUserId);
        if (!recipient.enabled || (recipient.expiresAt && new Date(recipient.expiresAt).getTime() <= Date.now()))
            throw new common_1.BadRequestException('Recipient account is unavailable');
        const expiry = expiresAt ? new Date(expiresAt) : undefined;
        if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now()))
            throw new common_1.BadRequestException('Share expiry must be in the future');
        const shares = this.readFamilyShares().filter((share) => !(share.fileId === fileId && share.recipientUserId === recipientUserId && this.isFamilyShareActive(share)));
        const share = { id: crypto.randomUUID(), fileId, ownerId: user.id, recipientUserId, permission, createdAt: new Date().toISOString(), ...(expiry ? { expiresAt: expiry.toISOString() } : {}) };
        this.writeFamilyShares([share, ...shares]);
        this.audit('family_share.created', user.id, file.id, `recipient=${recipientUserId};permission=${permission}`);
        return share;
    }
    listFamilyShares(user, fileId) {
        this.findShareableFile(user, fileId);
        return this.readFamilyShares().filter((share) => share.fileId === fileId);
    }
    revokeFamilyShare(user, fileId, shareId) {
        this.findShareableFile(user, fileId);
        const shares = this.readFamilyShares();
        const share = shares.find((item) => item.id === shareId && item.fileId === fileId);
        if (!share)
            throw new common_1.NotFoundException('Family share not found');
        if (!share.revokedAt)
            share.revokedAt = new Date().toISOString();
        this.writeFamilyShares(shares);
        this.audit('family_share.revoked', user.id, fileId, `share=${shareId}`);
        return share;
    }
    receivedFamilyShares(user) {
        const allFiles = this.readFiles();
        const activeFileIds = new Set(this.readFamilyShares().filter((share) => share.recipientUserId === user.id && this.isFamilyShareActive(share)).map((share) => share.fileId));
        const activeFolderIds = new Set(this.readFolderPermissions().filter((perm) => perm.userId === user.id && this.isFolderPermissionActive(perm)).map((perm) => perm.folderId));
        return allFiles.filter((file) => activeFileIds.has(file.id) || (file.isFolder && activeFolderIds.has(file.id)));
    }
    listSharedItemsForRecipient(recipientUserId) {
        const allFiles = this.readFiles();
        const filesById = new Map(allFiles.map((file) => [file.id, file]));
        const items = [];
        const folderDisplayPath = (folder) => {
            const segments = [folder.name];
            let cursor = folder.parentId;
            const seen = new Set([folder.id]);
            while (cursor && !seen.has(cursor)) {
                seen.add(cursor);
                const parent = filesById.get(cursor);
                if (!parent || !parent.isFolder)
                    break;
                segments.unshift(parent.name);
                cursor = parent.parentId;
            }
            return segments.join(' / ');
        };
        for (const perm of this.readFolderPermissions()) {
            if (perm.userId !== recipientUserId || !this.isFolderPermissionActive(perm))
                continue;
            const folder = filesById.get(perm.folderId);
            if (!folder)
                continue;
            const flags = ['View', perm.canDownload && 'Download', perm.canUpload && 'Upload'].filter(Boolean).join('/');
            items.push({ id: folder.id, name: folder.name, displayPath: folderDisplayPath(folder), isFolder: true, permission: flags, expiresAt: perm.expiresAt });
        }
        for (const share of this.readFamilyShares()) {
            if (share.recipientUserId !== recipientUserId || !this.isFamilyShareActive(share))
                continue;
            const file = filesById.get(share.fileId);
            if (!file)
                continue;
            items.push({ id: file.id, name: file.name, displayPath: file.name, isFolder: false, permission: share.permission, expiresAt: share.expiresAt });
        }
        return items;
    }
    publicShareMetadata(token) {
        const { file, share } = this.resolvePublicShare(token);
        this.audit('share.metadata_accessed', 'public', file.id, file.name);
        return { name: file.name, type: file.type, size: file.size, modifiedAt: file.modifiedAt, permission: share.permission, expiresAt: share.expiresAt };
    }
    publicShareDownload(token) {
        const { file, share } = this.resolvePublicShare(token);
        if (share.permission !== 'DOWNLOAD')
            this.throwPublicShareUnavailable();
        const contentPath = this.contentPath(file);
        if (!(0, fs_1.existsSync)(contentPath))
            this.throwPublicShareUnavailable();
        this.audit('share.downloaded', 'public', file.id, file.name);
        const stream = file.encrypted && this.userVault
            ? this.userVault.createDecryptedReadStream(file.ownerId, contentPath)
            : (0, fs_1.createReadStream)(contentPath);
        return { file, stream };
    }
    download(user, id) {
        const file = this.findReadableFile(user, id, 'DOWNLOAD');
        if (file.isFolder)
            throw new common_1.BadRequestException('Folders cannot be downloaded');
        const contentPath = this.contentPath(file);
        if (!file || !contentPath || !(0, fs_1.existsSync)(contentPath))
            throw new common_1.NotFoundException('File not found');
        this.audit('file.downloaded', user.id, id, file.name);
        const stream = file.encrypted && this.userVault
            ? this.userVault.createDecryptedReadStream(file.ownerId, contentPath)
            : (0, fs_1.createReadStream)(contentPath);
        return { file, stream };
    }
    mediaStream(user, id, range, quality = 'auto') {
        const file = this.findReadableFile(user, id, 'VIEW');
        if (!['video', 'audio'].includes(file.type))
            throw new common_1.BadRequestException('Only video and audio files can be streamed');
        const transcodeFile = this.transcodePath(file.id);
        const transcodeAvailable = file.type === 'video' && (0, fs_1.existsSync)(transcodeFile);
        const useTranscode = transcodeAvailable && quality !== 'original';
        const contentPath = useTranscode ? transcodeFile : this.contentPath(file);
        if (!(0, fs_1.existsSync)(contentPath))
            throw new common_1.NotFoundException('Media content not found');
        const streamEncrypted = Boolean(file.encrypted && !useTranscode && this.userVault);
        const total = streamEncrypted
            ? this.userVault.readPlaintextSize(contentPath)
            : (0, fs_1.statSync)(contentPath).size;
        let start = 0;
        let end = total - 1;
        if (range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (!match)
                throw new common_1.BadRequestException('Invalid byte range');
            if (match[1])
                start = Number(match[1]);
            if (match[2])
                end = Number(match[2]);
            else
                end = Math.min(start + 1024 * 1024 - 1, total - 1);
            if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= total)
                throw new common_1.BadRequestException('Requested byte range is invalid');
            end = Math.min(end, total - 1);
        }
        this.audit('media.streamed', user.id, id, `${start}-${end}/${total};quality=${useTranscode ? '720p' : 'original'}`);
        const stream = streamEncrypted
            ? this.userVault.createDecryptedReadStream(file.ownerId, contentPath, start, end)
            : (0, fs_1.createReadStream)(contentPath, { start, end });
        return {
            file,
            mimeType: useTranscode ? 'video/mp4' : this.guessContentType(file.name, file.type),
            stream,
            total,
            start,
            end,
            partial: Boolean(range),
            activeQuality: useTranscode ? '720p' : 'original',
            transcodeAvailable,
        };
    }
    trashFile(user, id) {
        const file = this.findModifiableFile(user, id, 'delete');
        const source = this.contentPath(file);
        const destination = this.trashContentPath(file);
        if (!(0, fs_1.existsSync)(source))
            throw new common_1.NotFoundException(file.isFolder ? 'Folder content not found' : 'File content not found');
        if ((0, fs_1.existsSync)(destination))
            throw new common_1.ConflictException('Trash already contains this file');
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destination), { recursive: true, mode: 0o700 });
        (0, fs_1.renameSync)(source, destination);
        this.writeFiles(this.readFiles().filter((item) => item.id !== id));
        this.writeTrash([{ file, trashedAt: new Date().toISOString(), trashedBy: user.id }, ...this.readTrash()]);
        this.removeFavoriteForFile(id);
        this.audit(file.isFolder ? 'folder.trashed' : 'file.trashed', user.id, id, file.name);
        return { id, trashedAt: new Date().toISOString() };
    }
    listTrash(user) {
        this.audit('trash.listed', user.id, '*', 'all');
        return this.readTrash().filter((item) => this.canAccess(user, item.file));
    }
    restoreTrash(user, id) {
        const trashed = this.findTrashedFile(user, id);
        const allFiles = this.readFiles();
        const parentStillExists = trashed.file.parentId && allFiles.some((item) => item.id === trashed.file.parentId && item.isFolder);
        const restoredParentId = parentStillExists ? trashed.file.parentId : undefined;
        this.assertNameAvailable(trashed.file.ownerId, trashed.file.name, undefined, restoredParentId);
        const source = this.trashContentPath(trashed.file);
        trashed.file.parentId = restoredParentId;
        const baseRestoredRel = this.buildReadableRelativePath(allFiles, trashed.file.ownerId, trashed.file.name, restoredParentId, user.username);
        trashed.file.relativePath = trashed.file.encrypted && !trashed.file.isFolder ? `${baseRestoredRel}${user_vault_service_1.VAULT_FILE_SUFFIX}` : baseRestoredRel;
        const destination = this.contentPath(trashed.file);
        if (!(0, fs_1.existsSync)(source))
            throw new common_1.NotFoundException(trashed.file.isFolder ? 'Trashed folder content not found' : 'Trashed file content not found');
        if ((0, fs_1.existsSync)(destination))
            throw new common_1.ConflictException('A file with this path already exists');
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destination), { recursive: true, mode: 0o700 });
        (0, fs_1.renameSync)(source, destination);
        trashed.file.modifiedAt = new Date().toISOString();
        this.writeFiles([trashed.file, ...allFiles]);
        this.writeTrash(this.readTrash().filter((item) => item.file.id !== id));
        this.audit(trashed.file.isFolder ? 'folder.restored' : 'file.restored', user.id, id, trashed.file.name);
        this.syncRecoveryMirrors(user.id);
        return trashed.file;
    }
    permanentlyDeleteTrash(user, id) {
        const trashed = this.findTrashedFile(user, id);
        const contentPath = this.trashContentPath(trashed.file);
        if ((0, fs_1.existsSync)(contentPath))
            (0, fs_1.rmSync)(contentPath, { recursive: true, force: true });
        this.writeTrash(this.readTrash().filter((item) => item.file.id !== id));
        this.removeFavoriteForFile(id);
        const versions = this.readVersions().filter((version) => version.fileId !== id);
        this.readVersions().filter((version) => version.fileId === id).forEach((version) => (0, fs_1.rmSync)(this.versionPath(version), { force: true }));
        this.writeVersions(versions);
        this.audit(trashed.file.isFolder ? 'folder.permanently_deleted' : 'file.permanently_deleted', user.id, id, trashed.file.name);
    }
    listFavorites(user) {
        this.audit('favorites.listed', user.id, '*', 'all');
        const favoriteIds = new Set(this.readFavorites().filter((favorite) => favorite.userId === user.id).map((favorite) => favorite.fileId));
        return this.readFiles().filter((file) => favoriteIds.has(file.id) && this.canAccess(user, file));
    }
    addFavorite(user, id) {
        const file = this.findActiveFile(user, id);
        if (!this.readFavorites().some((favorite) => favorite.userId === user.id && favorite.fileId === id)) {
            this.writeFavorites([...this.readFavorites(), { userId: user.id, fileId: id, createdAt: new Date().toISOString() }]);
        }
        this.audit('file.favorited', user.id, id, file.name);
        return file;
    }
    removeFavorite(user, id) {
        const file = this.findActiveFile(user, id);
        this.writeFavorites(this.readFavorites().filter((favorite) => favorite.userId !== user.id || favorite.fileId !== id));
        this.audit('file.unfavorited', user.id, id, file.name);
    }
    auditEvents() {
        if (!(0, fs_1.existsSync)(this.auditPath))
            return [];
        return (0, fs_1.readFileSync)(this.auditPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    }
    readFiles() {
        return JSON.parse((0, fs_1.readFileSync)(this.indexPath, 'utf8'));
    }
    ensureDeviceRegistration() {
        if ((0, fs_1.existsSync)(this.devicePath)) {
            if (!(0, fs_1.existsSync)(this.enrollmentPrivateKeyPath))
                throw new Error('Device enrollment credential is missing');
            return;
        }
        const now = new Date().toISOString();
        const enrollment = (0, crypto_1.generateKeyPairSync)('x25519');
        const device = {
            schemaVersion: 1,
            deviceId: (0, crypto_1.randomBytes)(16).toString('hex'),
            createdAt: now,
            updatedAt: now,
            enrollment: {
                requestId: (0, crypto_1.randomBytes)(32).toString('base64url'),
                publicKey: enrollment.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
                createdAt: now,
            },
            remoteAccess: { enabled: false },
        };
        (0, fs_1.writeFileSync)(this.enrollmentPrivateKeyPath, enrollment.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), { mode: 0o600, flag: 'wx' });
        this.writeDeviceRecord(device);
    }
    readDeviceRecord() {
        return JSON.parse((0, fs_1.readFileSync)(this.devicePath, 'utf8'));
    }
    writeDeviceRecord(device) {
        (0, fs_1.writeFileSync)(this.devicePath, `${JSON.stringify(device, null, 2)}\n`, { mode: 0o600 });
    }
    publicDeviceStatus(device, status) {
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
    remoteAccessStatus(device) {
        if (!device.remoteAccess.endpoint)
            return 'not configured';
        return device.remoteAccess.enabled ? 'disconnected' : 'configured';
    }
    validTunnelEndpoint(endpoint) {
        let url;
        try {
            url = new URL(endpoint);
        }
        catch {
            throw new common_1.BadRequestException('Tunnel endpoint must be an HTTPS or WSS URL');
        }
        if (!['https:', 'wss:'].includes(url.protocol) || !url.hostname || url.username || url.password || url.hash) {
            throw new common_1.BadRequestException('Tunnel endpoint must be an HTTPS or WSS URL without credentials or a fragment');
        }
        return url.toString();
    }
    refreshStorageManifest() {
        const now = new Date().toISOString();
        let existing;
        if ((0, fs_1.existsSync)(this.storageManifestPath)) {
            try {
                existing = JSON.parse((0, fs_1.readFileSync)(this.storageManifestPath, 'utf8'));
            }
            catch {
            }
        }
        let device = null;
        try {
            device = String((0, fs_1.statSync)(this.root).dev);
        }
        catch {
        }
        const manifest = {
            schemaVersion: 1,
            storageId: existing?.storageId ?? crypto.randomUUID(),
            rootBasename: (0, path_1.basename)(this.root),
            filesystem: { device, uuid: null },
            registeredAt: existing?.registeredAt ?? now,
            lastSeenAt: now,
        };
        (0, fs_1.writeFileSync)(this.storageManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
        return manifest;
    }
    unknownStorageHealth(user, checkedAt) {
        this.audit('storage.health_checked', user.id, '*', 'unknown');
        return { state: 'unknown', checkedAt, filesystem: { device: null, uuid: null }, capacity: null };
    }
    writeFiles(files) {
        this.assertDataRootMounted();
        (0, durable_fs_1.durableWriteJson)(this.indexPath, files, 0o600);
        this.refreshOfflinePortableCatalog();
    }
    readTrash() {
        return JSON.parse((0, fs_1.readFileSync)(this.trashIndexPath, 'utf8'));
    }
    writeTrash(files) {
        this.assertDataRootMounted();
        (0, durable_fs_1.durableWriteJson)(this.trashIndexPath, files, 0o600);
    }
    readFavorites() {
        return JSON.parse((0, fs_1.readFileSync)(this.favoritesPath, 'utf8'));
    }
    writeFavorites(favorites) {
        this.assertDataRootMounted();
        (0, durable_fs_1.durableWriteJson)(this.favoritesPath, favorites, 0o600);
    }
    readShares() {
        return JSON.parse((0, fs_1.readFileSync)(this.sharesPath, 'utf8'));
    }
    writeShares(shares) {
        (0, durable_fs_1.durableWriteJson)(this.sharesPath, shares, 0o600);
    }
    readFamilyShares() {
        return JSON.parse((0, fs_1.readFileSync)(this.familySharesPath, 'utf8'));
    }
    writeFamilyShares(shares) {
        (0, durable_fs_1.durableWriteJson)(this.familySharesPath, shares, 0o600);
    }
    readVersions() {
        return JSON.parse((0, fs_1.readFileSync)(this.versionsPath, 'utf8'));
    }
    writeVersions(versions) {
        (0, durable_fs_1.durableWriteJson)(this.versionsPath, versions, 0o600);
    }
    versionLimit() {
        const configured = Number(process.env.MYNAS_FILE_VERSION_LIMIT ?? 10);
        return Number.isSafeInteger(configured) && configured > 0 ? configured : 10;
    }
    versionPath(version) {
        return (0, path_1.join)(this.versionsRoot, version.fileId, `${version.id}.bin`);
    }
    readFolderPermissions() {
        return JSON.parse((0, fs_1.readFileSync)(this.folderPermissionsPath, 'utf8'));
    }
    writeFolderPermissions(permissions) {
        (0, durable_fs_1.durableWriteJson)(this.folderPermissionsPath, permissions, 0o600);
    }
    readMediaJobs() {
        return JSON.parse((0, fs_1.readFileSync)(this.mediaJobsPath, 'utf8'));
    }
    writeMediaJobs(jobs) {
        (0, durable_fs_1.durableWriteJson)(this.mediaJobsPath, jobs, 0o600);
    }
    readUploadSessions() {
        return JSON.parse((0, fs_1.readFileSync)(this.uploadSessionsPath, 'utf8'));
    }
    writeUploadSessions(sessions) {
        (0, durable_fs_1.durableWriteJson)(this.uploadSessionsPath, sessions, 0o600);
    }
    activateScannedUpload(user, session, source, type) {
        const temporaryPath = this.uploadPath(session.id);
        const scan = this.scanUpload(temporaryPath);
        if (scan === 'unavailable') {
            this.audit('scan.unavailable', user.id, session.id, session.name);
            throw new common_1.ServiceUnavailableException('Scanner is unavailable; upload remains staged for recovery');
        }
        if (scan === 'failed') {
            this.audit('scan.failed', user.id, session.id, session.name);
            throw new common_1.ServiceUnavailableException('Scanner failed; upload remains staged for recovery');
        }
        if (scan === 'rejected') {
            const item = { id: session.id, name: session.name, ownerId: session.ownerId, owner: session.owner, size: session.expectedSize, source, scannerStatus: 'rejected', quarantinedAt: new Date().toISOString() };
            (0, fs_1.renameSync)(temporaryPath, this.quarantinePath(item.id));
            this.writeQuarantinedItems([item, ...this.readQuarantinedItems()]);
            if (source === 'resumable')
                this.writeUploadSessions(this.readUploadSessions().filter((entry) => entry.id !== session.id));
            this.familyStorage.release(session.id);
            this.audit('upload.quarantined', user.id, item.id, item.name);
            throw new common_1.ForbiddenException('Upload was quarantined by the malware scanner');
        }
        const fileId = crypto.randomUUID();
        const allFiles = this.readFiles();
        const shouldEncrypt = Boolean(this.userVault?.isVaultEnabled(session.ownerId));
        const baseRelative = this.buildReadableRelativePath(allFiles, session.ownerId, session.name, session.parentId, user.username);
        const relativePath = shouldEncrypt ? `${baseRelative}${user_vault_service_1.VAULT_FILE_SUFFIX}` : baseRelative;
        const sha256 = this.hashFileSync(temporaryPath);
        const parentFolder = session.parentId ? allFiles.find((f) => f.id === session.parentId && f.isFolder) : undefined;
        const uploadSource = parentFolder?.name.toLowerCase() === 'mobile backup' ? 'mobile-backup' : 'web';
        const file = {
            id: fileId,
            name: session.name,
            size: session.expectedSize,
            sha256,
            source: uploadSource,
            type: type ?? this.detectType(session.name, session.mimeType),
            modifiedAt: new Date().toISOString(),
            owner: session.owner,
            ownerId: session.ownerId,
            parentId: session.parentId,
            relativePath,
            shared: false,
            ...(shouldEncrypt ? { encrypted: true } : {}),
        };
        const destination = this.contentPath(file);
        if (shouldEncrypt && this.userVault) {
            this.userVault.encryptFileSync(session.ownerId, temporaryPath, destination);
            try {
                this.writeFiles([file, ...allFiles]);
                (0, fs_1.rmSync)(temporaryPath, { force: true });
            }
            catch (error) {
                (0, fs_1.rmSync)(destination, { force: true });
                throw error;
            }
        }
        else {
            (0, durable_fs_1.durableCommitFile)(temporaryPath, destination);
            try {
                this.writeFiles([file, ...allFiles]);
            }
            catch (error) {
                (0, fs_1.renameSync)(destination, temporaryPath);
                throw error;
            }
        }
        if (source === 'resumable')
            this.writeUploadSessions(this.readUploadSessions().filter((entry) => entry.id !== session.id));
        this.familyStorage.release(session.id);
        this.createMediaJob(file, session.mimeType);
        this.audit('file.uploaded', user.id, file.id, file.name);
        this.syncRecoveryMirrors(user.id);
        return file;
    }
    scanUpload(temporaryPath) {
        const command = process.env.MYNAS_SCAN_COMMAND?.trim();
        if (!command)
            return 'clean';
        if (/\s/.test(command))
            return 'unavailable';
        const result = (0, child_process_1.spawnSync)(command, [temporaryPath], { shell: false, stdio: 'ignore', timeout: 60_000 });
        if (result.error?.code === 'ENOENT')
            return 'unavailable';
        if (result.error || result.signal || result.status === null)
            return 'failed';
        return result.status === 0 ? 'clean' : 'rejected';
    }
    readQuarantinedItems() {
        return JSON.parse((0, fs_1.readFileSync)(this.quarantineIndexPath, 'utf8'));
    }
    writeQuarantinedItems(items) {
        (0, durable_fs_1.durableWriteJson)(this.quarantineIndexPath, items, 0o600);
    }
    assertDiskSpaceAvailable(requiredBytes) {
        try {
            const fsStat = (0, fs_1.statfsSync)(this.root);
            const totalBytes = fsStat.blocks * fsStat.bsize;
            const availableBytes = fsStat.bavail * fsStat.bsize;
            const configuredMin = Number(process.env.MYNAS_MIN_FREE_BYTES);
            const safetyReserve = Number.isSafeInteger(configuredMin) && configuredMin >= 0
                ? configuredMin
                : Math.min(256 * 1024 * 1024, Math.floor(totalBytes * 0.02));
            if (availableBytes - requiredBytes < safetyReserve) {
                this.audit('storage.disk_full_blocked', 'system', '*', `avail=${availableBytes};req=${requiredBytes};reserve=${safetyReserve}`);
                throw new common_1.HttpException('Storage drive is nearly full. Free up space or empty Trash before uploading more files.', 507);
            }
        }
        catch (error) {
            if (error instanceof common_1.HttpException)
                throw error;
        }
    }
    quarantinePath(id) {
        return (0, path_1.join)(this.quarantineRoot, `${id}.bin`);
    }
    contentPath(file) {
        this.assertDataRootMounted();
        return this.resolveStoragePath(file.relativePath ?? file.id);
    }
    resolveStoragePath(relative) {
        const path = (0, path_1.resolve)(this.filesRoot, relative);
        const prefix = `${this.filesRoot}${process.platform === 'win32' ? '\\' : '/'}`;
        if (!path.startsWith(prefix))
            throw new common_1.ForbiddenException('Invalid storage path');
        return path;
    }
    buildReadableRelativePath(allFiles, ownerId, name, parentId, fallbackUsername) {
        const safeItemName = this.safeName(name);
        if (parentId) {
            const parent = allFiles.find((item) => item.id === parentId && item.isFolder);
            if (parent?.relativePath && !parent.relativePath.includes('..')) {
                return `${parent.relativePath}/${safeItemName}`;
            }
        }
        const ownerFolder = this.resolveOwnerFolderName(ownerId, fallbackUsername);
        const segments = [];
        let cursor = parentId;
        const seen = new Set();
        while (cursor && !seen.has(cursor)) {
            seen.add(cursor);
            const folder = allFiles.find((item) => item.id === cursor && item.isFolder);
            if (!folder)
                break;
            segments.unshift(this.safeName(folder.name));
            cursor = folder.parentId;
        }
        return [ownerFolder, ...segments, safeItemName].join('/');
    }
    resolveOwnerFolderName(ownerId, fallbackUsername) {
        let username = fallbackUsername;
        try {
            if (typeof this.authService?.getUser === 'function') {
                username = this.authService.getUser(ownerId).username;
            }
        }
        catch {
        }
        const raw = (username || ownerId).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
        return raw || ownerId;
    }
    hashFileSync(filePath) {
        return (0, crypto_1.createHash)('sha256').update((0, fs_1.readFileSync)(filePath)).digest('hex');
    }
    transcodePath(fileId) {
        return (0, path_1.join)(this.transcodesRoot, `${fileId}-720p.mp4`);
    }
    trashContentPath(file) {
        return (0, path_1.join)(this.trashRoot, file.ownerId, file.id);
    }
    readBackupJobs() {
        return JSON.parse((0, fs_1.readFileSync)(this.backupJobsPath, 'utf8'));
    }
    writeBackupJobs(jobs) {
        (0, durable_fs_1.durableWriteJson)(this.backupJobsPath, jobs, 0o600);
    }
    backupRoot() {
        const configured = process.env.MYNAS_BACKUP_ROOT?.trim();
        if (!configured)
            throw new common_1.BadRequestException('MYNAS_BACKUP_ROOT is not configured');
        const backupRoot = (0, path_1.resolve)(configured);
        const insideDataRoot = backupRoot === this.root || backupRoot.startsWith(`${this.root}\\`) || backupRoot.startsWith(`${this.root}/`);
        if (insideDataRoot)
            throw new common_1.BadRequestException('MYNAS_BACKUP_ROOT must be outside MYNAS_DATA_ROOT');
        if (process.env.MYNAS_REQUIRE_MOUNTED_STORAGE === 'true') {
            if (process.platform !== 'linux')
                throw new common_1.ServiceUnavailableException('Mounted backup storage enforcement is available only on Linux appliances');
            const result = (0, child_process_1.spawnSync)('mountpoint', ['--quiet', backupRoot], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
            if (result.error || result.status !== 0)
                throw new common_1.ServiceUnavailableException('Backup destination must be a separately mounted filesystem');
        }
        return backupRoot;
    }
    async renameWithRetry(source, target) {
        for (let attempt = 0; attempt < 6; attempt += 1) {
            try {
                (0, fs_1.renameSync)(source, target);
                return;
            }
            catch (error) {
                const code = error?.code;
                if (attempt === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(code ?? ''))
                    throw error;
                await new Promise((resolveWait) => setTimeout(resolveWait, 60 * (attempt + 1)));
            }
        }
    }
    async copyDataTree(sourceRoot, targetRoot, checksums, relativeRoot = '', prevSnapshotRoot, prevChecksums, stats = { copied: 0, reused: 0 }) {
        (0, fs_1.mkdirSync)(targetRoot, { recursive: true, mode: 0o700 });
        for (const entry of (0, fs_1.readdirSync)(sourceRoot, { withFileTypes: true })) {
            const source = (0, path_1.join)(sourceRoot, entry.name);
            const relative = [relativeRoot, entry.name].filter(Boolean).join('/');
            const target = (0, path_1.join)(targetRoot, entry.name);
            if (entry.isDirectory()) {
                await this.copyDataTree(source, target, checksums, relative, prevSnapshotRoot, prevChecksums, stats);
            }
            else if (entry.isFile()) {
                const manifestKey = `customer-data/${relative}`;
                let linked = false;
                if (prevSnapshotRoot && prevChecksums?.[manifestKey]) {
                    const prevFile = (0, path_1.join)(prevSnapshotRoot, manifestKey);
                    if ((0, fs_1.existsSync)(prevFile)) {
                        try {
                            const srcStat = (0, fs_1.statSync)(source);
                            const prevStat = (0, fs_1.statSync)(prevFile);
                            if (srcStat.size === prevStat.size) {
                                const currentSha = await this.hashFile(source);
                                if (currentSha === prevChecksums[manifestKey]) {
                                    (0, fs_1.linkSync)(prevFile, target);
                                    checksums[manifestKey] = currentSha;
                                    stats.reused += 1;
                                    linked = true;
                                }
                            }
                        }
                        catch {
                            linked = false;
                        }
                    }
                }
                if (!linked) {
                    checksums[manifestKey] = await this.copyAndHash(source, target);
                    stats.copied += 1;
                }
            }
            else if (entry.isSymbolicLink()) {
                throw new common_1.BadRequestException(`Backup refused symbolic link: ${relative}`);
            }
        }
    }
    async copyAndHash(source, target) {
        (0, fs_1.mkdirSync)((0, path_1.dirname)(target), { recursive: true, mode: 0o700 });
        const hash = (0, crypto_1.createHash)('sha256');
        const hashingStream = new stream_1.Transform({ transform(chunk, _encoding, callback) { hash.update(chunk); callback(null, chunk); } });
        await (0, promises_1.pipeline)((0, fs_1.createReadStream)(source), hashingStream, (0, fs_1.createWriteStream)(target, { flags: 'wx', mode: 0o600 }));
        return hash.digest('hex');
    }
    async hashFile(path) {
        const hash = (0, crypto_1.createHash)('sha256');
        for await (const chunk of (0, fs_1.createReadStream)(path))
            hash.update(chunk);
        return hash.digest('hex');
    }
    cleanupExpiredUploads() {
        const now = Date.now();
        const active = this.readUploadSessions().filter((session) => {
            const expired = new Date(session.expiresAt).getTime() <= now;
            if (expired && !this.activeUploadWrites.has(session.id)) {
                (0, fs_1.rmSync)(this.uploadPath(session.id), { force: true });
                this.familyStorage.release(session.id);
            }
            return !expired || this.activeUploadWrites.has(session.id);
        });
        this.writeUploadSessions(active);
    }
    findUploadSession(user, id) {
        this.cleanupExpiredUploads();
        if (!/^[0-9a-f-]{36}$/i.test(id))
            throw new common_1.NotFoundException('Upload not found');
        const session = this.readUploadSessions().find((item) => item.id === id);
        if (!session)
            throw new common_1.NotFoundException('Upload not found');
        if (session.ownerId !== user.id)
            throw new common_1.ForbiddenException('You do not have access to this upload');
        return session;
    }
    assertUploadParent(user, parentId) {
        if (!parentId)
            return;
        const parent = this.readFiles().find((file) => file.id === parentId && file.isFolder);
        if (!parent || !this.canWriteToFolder(user, parent))
            throw new common_1.ForbiddenException('You cannot upload to this folder');
    }
    publicUploadSession(session) {
        return { id: session.id, name: session.name, expectedSize: session.expectedSize, receivedSize: session.receivedSize, mimeType: session.mimeType, createdAt: session.createdAt, expiresAt: session.expiresAt };
    }
    uploadPath(id) {
        this.assertDataRootMounted();
        return (0, path_1.join)(this.uploadsRoot, `${id}.part`);
    }
    parseChunkOffset(contentRange, offset, session) {
        if (contentRange) {
            const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange);
            if (!match || Number(match[3]) !== session.expectedSize || Number(match[2]) < Number(match[1]))
                throw new common_1.BadRequestException('Content-Range must match the expected upload size');
            return Number(match[1]);
        }
        if (offset === undefined || !/^\d+$/.test(offset))
            throw new common_1.BadRequestException('Content-Range or a numeric offset is required');
        return Number(offset);
    }
    parseExpectedChunkSize(contentRange, session, offset) {
        if (!Number.isSafeInteger(offset) || offset < 0 || offset >= session.expectedSize)
            throw new common_1.BadRequestException('Chunk offset is outside the upload');
        if (!contentRange)
            return session.expectedSize - offset;
        const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(contentRange);
        return Number(match[2]) - Number(match[1]) + 1;
    }
    readMaxUploadBytes() {
        const configured = Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024 * 1024);
        return Number.isSafeInteger(configured) && configured > 0 ? configured : 5 * 1024 * 1024 * 1024;
    }
    assertDataRootMounted() {
        if (process.env.MYNAS_REQUIRE_MOUNTED_STORAGE !== 'true')
            return;
        if (process.platform !== 'linux')
            throw new common_1.ServiceUnavailableException('Mounted storage enforcement is available only on Linux appliances');
        const result = (0, child_process_1.spawnSync)('mountpoint', ['--quiet', this.root], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
        if (result.error || result.status !== 0) {
            throw new common_1.ServiceUnavailableException('Configured MyNAS data root is not a mounted filesystem; refusing to store customer files on system storage');
        }
    }
    createMediaJob(file, mimeType) {
        const now = new Date().toISOString();
        const job = { fileId: file.id, category: file.type, mimeType: this.safeMimeType(mimeType), state: 'pending', createdAt: now, updatedAt: now };
        this.writeMediaJobs([job, ...this.readMediaJobs()]);
        queueMicrotask(() => void this.processMediaJob(file.id));
    }
    async processMediaJob(fileId) {
        const job = this.readMediaJobs().find((item) => item.fileId === fileId);
        if (!job || job.state !== 'pending')
            return;
        this.updateMediaJob(fileId, { state: 'processing', error: undefined });
        const file = this.readFiles().find((item) => item.id === fileId);
        if (!file) {
            this.updateMediaJob(fileId, { state: 'failed', error: 'File not found' });
            return;
        }
        if (job.category === 'image' && this.isThumbnailSupported(job.mimeType, fileId)) {
            try {
                const sharp = require('sharp');
                const diskPath = this.contentPath(file);
                const source = file.encrypted && this.userVault
                    ? this.userVault.readDecryptedBuffer(file.ownerId, diskPath)
                    : (0, fs_1.readFileSync)(diskPath);
                const temporaryPath = (0, path_1.join)(this.thumbnailsRoot, `${fileId}.${crypto.randomUUID()}.tmp`);
                const thumbnailPath = (0, path_1.join)(this.thumbnailsRoot, `${fileId}.jpg`);
                await sharp(source).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(temporaryPath);
                (0, fs_1.renameSync)(temporaryPath, thumbnailPath);
                this.updateMediaJob(fileId, { state: 'completed', outcome: 'thumbnail-generated', hasThumbnail: true });
            }
            catch (error) {
                this.updateMediaJob(fileId, { state: 'failed', error: error instanceof Error ? error.message.slice(0, 240) : 'Thumbnail processing failed' });
            }
            return;
        }
        if (job.category === 'video') {
            await this.processVideoMediaJob(file);
            return;
        }
        this.updateMediaJob(fileId, { state: 'completed', outcome: 'unsupported' });
    }
    async processVideoMediaJob(file) {
        const ffmpegBin = process.env.MYNAS_FFMPEG_PATH?.trim() || 'ffmpeg';
        const check = (0, child_process_1.spawnSync)(ffmpegBin, ['-version'], { stdio: 'ignore', timeout: 3_000, windowsHide: true });
        if (check.error || check.status !== 0) {
            this.updateMediaJob(file.id, { state: 'completed', outcome: 'ffmpeg-unavailable', hasThumbnail: false, transcodeReady: false });
            return;
        }
        const rawSourcePath = this.contentPath(file);
        if (!(0, fs_1.existsSync)(rawSourcePath)) {
            this.updateMediaJob(file.id, { state: 'failed', error: 'Source video missing' });
            return;
        }
        let tempPlainVideo;
        let sourcePath = rawSourcePath;
        if (file.encrypted && this.userVault) {
            tempPlainVideo = (0, path_1.join)(this.uploadsRoot, `ffmpeg-${file.id}-${crypto.randomUUID()}${(0, path_1.extname)(file.name) || '.mp4'}`);
            try {
                this.userVault.decryptFileToPathSync(file.ownerId, rawSourcePath, tempPlainVideo);
                sourcePath = tempPlainVideo;
            }
            catch (err) {
                (0, fs_1.rmSync)(tempPlainVideo, { force: true });
                this.updateMediaJob(file.id, { state: 'failed', error: err instanceof Error ? err.message.slice(0, 240) : 'Video vault decrypt failed' });
                return;
            }
        }
        try {
            let hasThumbnail = false;
            const thumbTmp = (0, path_1.join)(this.thumbnailsRoot, `${file.id}.${crypto.randomUUID()}.tmp.jpg`);
            const thumbFinal = (0, path_1.join)(this.thumbnailsRoot, `${file.id}.jpg`);
            const thumbOk = await this.runFfmpeg(ffmpegBin, ['-y', '-ss', '00:00:01', '-i', sourcePath, '-vframes', '1', '-vf', 'scale=512:-2', thumbTmp]);
            if (thumbOk && (0, fs_1.existsSync)(thumbTmp)) {
                (0, fs_1.renameSync)(thumbTmp, thumbFinal);
                hasThumbnail = true;
            }
            else {
                (0, fs_1.rmSync)(thumbTmp, { force: true });
            }
            const proxyTmp = (0, path_1.join)(this.transcodesRoot, `${file.id}.${crypto.randomUUID()}.tmp.mp4`);
            const proxyFinal = this.transcodePath(file.id);
            const transcodeOk = await this.runFfmpeg(ffmpegBin, [
                '-y', '-i', sourcePath,
                '-vf', "scale='min(1280,iw)':-2",
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-maxrate', '2500k', '-bufsize', '5000k',
                '-c:a', 'aac', '-b:a', '128k',
                '-movflags', '+faststart',
                proxyTmp,
            ]);
            if (transcodeOk && (0, fs_1.existsSync)(proxyTmp)) {
                (0, fs_1.renameSync)(proxyTmp, proxyFinal);
                this.updateMediaJob(file.id, { state: 'completed', outcome: 'video-transcoded', hasThumbnail, transcodeReady: true });
            }
            else {
                (0, fs_1.rmSync)(proxyTmp, { force: true });
                this.updateMediaJob(file.id, { state: 'completed', outcome: hasThumbnail ? 'thumbnail-generated' : 'unsupported', hasThumbnail, transcodeReady: false });
            }
        }
        finally {
            if (tempPlainVideo)
                (0, fs_1.rmSync)(tempPlainVideo, { force: true });
        }
    }
    runFfmpeg(bin, args) {
        return new Promise((resolveDone) => {
            const child = (0, child_process_1.spawn)(bin, args, { stdio: 'ignore', windowsHide: true });
            const timer = setTimeout(() => { child.kill(); resolveDone(false); }, 10 * 60 * 1000);
            timer.unref();
            child.on('error', () => { clearTimeout(timer); resolveDone(false); });
            child.on('close', (code) => { clearTimeout(timer); resolveDone(code === 0); });
        });
    }
    updateMediaJob(fileId, update) {
        const jobs = this.readMediaJobs();
        const job = jobs.find((item) => item.fileId === fileId);
        if (!job)
            return;
        Object.assign(job, update, { updatedAt: new Date().toISOString() });
        this.writeMediaJobs(jobs);
    }
    findModifiableFile(user, id, action) {
        const file = this.readFiles().find((item) => item.id === id);
        if (!file)
            throw new common_1.NotFoundException('File not found');
        if (this.canAccess(user, file))
            return file;
        const perm = this.effectiveFolderPermission(user.id, file);
        if ((action === 'rename' && perm?.canRename) || (action === 'delete' && perm?.canDelete)) {
            return file;
        }
        this.audit('file.access_denied', user.id, file.id, file.name);
        throw new common_1.ForbiddenException('You do not have permission to modify this file');
    }
    guessContentType(name, type) {
        const ext = (0, path_1.extname)(name).toLowerCase();
        const map = {
            '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
            '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
            '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.ogg': 'audio/ogg',
            '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
            '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.log': 'text/plain; charset=utf-8',
        };
        if (map[ext])
            return map[ext];
        if (type === 'video')
            return 'video/mp4';
        if (type === 'audio')
            return 'audio/mpeg';
        if (type === 'image')
            return 'image/jpeg';
        return 'application/octet-stream';
    }
    syncRecoveryMirrors(actorId) {
        try {
            this.recoveryService?.syncMetadataMirrors(actorId);
        }
        catch {
        }
    }
    findActiveFile(user, id) {
        const file = this.readFiles().find((item) => item.id === id);
        if (!file)
            throw new common_1.NotFoundException('File not found');
        this.assertOwnerOrAdmin(user, file);
        return file;
    }
    assertOwnsFileForFamilyAlbum(user, fileId) {
        const file = this.findActiveFile(user, fileId);
        if (file.isFolder)
            throw new common_1.BadRequestException('Only photos, videos, or files can be added to the Family Shared Album');
        return file;
    }
    listFamilyAlbumItems(user) {
        if (user.role !== auth_types_1.Role.ADMIN && user.role !== auth_types_1.Role.FAMILY_USER) {
            throw new common_1.ForbiddenException('Only permanent family members can view the Family Shared Album');
        }
        const entries = this.familyAlbum?.listEntries() ?? [];
        const byId = new Map(this.readFiles().map((f) => [f.id, f]));
        const items = [];
        for (const entry of entries) {
            const file = byId.get(entry.fileId);
            if (!file || file.isFolder)
                continue;
            items.push({
                ...file,
                ...(entry.caption ? { albumCaption: entry.caption } : {}),
                sharedByName: entry.ownerName,
                addedToAlbumAt: entry.addedAt,
            });
        }
        return items;
    }
    buildFilesZip(user, fileIds) {
        const uniqueIds = [...new Set(fileIds)].slice(0, 100);
        if (!uniqueIds.length)
            throw new common_1.BadRequestException('Select at least one file to download');
        const maxTotalBytes = 150 * 1024 * 1024;
        let totalBytes = 0;
        const entries = [];
        for (const id of uniqueIds) {
            const file = this.findReadableFile(user, id, 'DOWNLOAD');
            if (file.isFolder)
                continue;
            const diskPath = this.contentPath(file);
            if (!(0, fs_1.existsSync)(diskPath))
                continue;
            totalBytes += file.size || 0;
            if (totalBytes > maxTotalBytes) {
                throw new common_1.BadRequestException('Batch ZIP download is limited to 150 MB at once; select fewer files or download large videos individually');
            }
            const data = file.encrypted && this.userVault
                ? this.userVault.readDecryptedBuffer(file.ownerId, diskPath)
                : (0, fs_1.readFileSync)(diskPath);
            entries.push({ name: file.name, data, modifiedAt: new Date(file.modifiedAt) });
        }
        if (!entries.length)
            throw new common_1.NotFoundException('No downloadable files found in selection');
        this.audit('file.zip_downloaded', user.id, '*', `count=${entries.length};bytes=${totalBytes}`);
        return {
            filename: `MyNAS-Files-${new Date().toISOString().slice(0, 10)}.zip`,
            buffer: (0, zip_builder_1.buildZipBuffer)(entries),
            count: entries.length,
        };
    }
    buildFolderZip(user, folderId) {
        const allFiles = this.readFiles();
        const folder = allFiles.find((f) => f.id === folderId && f.isFolder);
        if (!folder || !this.canRead(user, folder, 'DOWNLOAD')) {
            throw new common_1.ForbiddenException('You do not have download access to this folder');
        }
        const maxTotalBytes = 150 * 1024 * 1024;
        let totalBytes = 0;
        const entries = [];
        const walk = (parentId, prefix) => {
            for (const item of allFiles.filter((f) => f.parentId === parentId && this.canRead(user, f, 'DOWNLOAD'))) {
                if (item.isFolder) {
                    walk(item.id, prefix ? `${prefix}/${item.name}` : item.name);
                }
                else {
                    const diskPath = this.contentPath(item);
                    if (!(0, fs_1.existsSync)(diskPath))
                        continue;
                    totalBytes += item.size || 0;
                    if (totalBytes > maxTotalBytes) {
                        throw new common_1.BadRequestException('Folder ZIP download exceeds 150 MB; download large files individually');
                    }
                    const data = item.encrypted && this.userVault
                        ? this.userVault.readDecryptedBuffer(item.ownerId, diskPath)
                        : (0, fs_1.readFileSync)(diskPath);
                    entries.push({
                        name: prefix ? `${prefix}/${item.name}` : item.name,
                        data,
                        modifiedAt: new Date(item.modifiedAt),
                    });
                }
            }
        };
        walk(folder.id, '');
        if (!entries.length)
            throw new common_1.BadRequestException('This folder has no downloadable files yet');
        this.audit('folder.zip_downloaded', user.id, folder.id, `count=${entries.length};bytes=${totalBytes}`);
        const safeZipName = (0, durable_fs_1.sanitizePortableName)(folder.name) || 'MyNAS-Folder';
        return {
            filename: `${safeZipName}.zip`,
            buffer: (0, zip_builder_1.buildZipBuffer)(entries),
            count: entries.length,
        };
    }
    buildUserDataExportZip(user) {
        const allFiles = this.readFiles();
        const ownedFiles = allFiles.filter((f) => !f.isFolder && f.ownerId === user.id);
        const foldersById = new Map(allFiles.filter((f) => f.isFolder && f.ownerId === user.id).map((f) => [f.id, f]));
        const maxTotalBytes = 200 * 1024 * 1024;
        let totalBytes = 0;
        const entries = [];
        const manifestItems = [];
        const folderPathOf = (parentId) => {
            const segs = [];
            let cur = parentId;
            const seen = new Set();
            while (cur && !seen.has(cur)) {
                seen.add(cur);
                const f = foldersById.get(cur);
                if (!f)
                    break;
                segs.unshift(f.name);
                cur = f.parentId;
            }
            return segs.join('/');
        };
        for (const file of ownedFiles) {
            const diskPath = this.contentPath(file);
            const dirPrefix = folderPathOf(file.parentId);
            const archivePath = dirPrefix ? `files/${dirPrefix}/${file.name}` : `files/${file.name}`;
            let included = false;
            if ((0, fs_1.existsSync)(diskPath) && totalBytes + (file.size || 0) <= maxTotalBytes) {
                const data = file.encrypted && this.userVault
                    ? this.userVault.readDecryptedBuffer(file.ownerId, diskPath)
                    : (0, fs_1.readFileSync)(diskPath);
                entries.push({ name: archivePath, data, modifiedAt: new Date(file.modifiedAt) });
                totalBytes += data.length;
                included = true;
            }
            manifestItems.push({
                id: file.id,
                name: file.name,
                path: archivePath,
                size: file.size,
                sha256: file.sha256,
                modifiedAt: file.modifiedAt,
                includedInZip: included,
            });
        }
        let contactsIncluded = 0;
        if (this.contactsService && user.role !== auth_types_1.Role.TEMPORARY_USER) {
            try {
                const exported = this.contactsService.exportVcf(user);
                entries.push({ name: `contacts/${exported.filename}`, data: Buffer.from(exported.vcf, 'utf8') });
                contactsIncluded = exported.count;
            }
            catch {
            }
        }
        const manifest = {
            product: 'MyNAS Private Cloud — Vendor-Free Personal Data Takeout',
            exportedAt: new Date().toISOString(),
            owner: { id: user.id, username: user.username, displayName: user.displayName, role: user.role },
            totalOwnedFiles: ownedFiles.length,
            includedInZipFiles: manifestItems.filter((i) => i.includedInZip).length,
            contactsIncluded,
            note: 'For libraries above 200 MB, unplug your MyNAS HDD and open OPEN_MY_FILES_OFFLINE.html on any Windows/Mac/Linux computer for full-speed direct access.',
            items: manifestItems,
        };
        entries.unshift({ name: 'MYNAS_EXPORT_MANIFEST.json', data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') });
        this.audit('user.data_exported', user.id, '*', `files=${manifest.includedInZipFiles}/${ownedFiles.length};contacts=${contactsIncluded}`);
        return {
            filename: `MyNAS-Export-${user.username}-${new Date().toISOString().slice(0, 10)}.zip`,
            buffer: (0, zip_builder_1.buildZipBuffer)(entries),
            fileCount: manifest.includedInZipFiles,
        };
    }
    findReadableFile(user, id, requiredPermission) {
        const file = this.readFiles().find((item) => item.id === id);
        if (!file)
            throw new common_1.NotFoundException('File not found');
        const readable = this.canRead(user, file, requiredPermission)
            || Boolean(this.familyAlbum?.canReadViaFamilyAlbum(user, file.id));
        if (!readable) {
            this.audit('file.access_denied', user.id, file.id, file.name);
            throw new common_1.ForbiddenException('You do not have access to this file');
        }
        return file;
    }
    findTrashedFile(user, id) {
        const trashed = this.readTrash().find((item) => item.file.id === id);
        if (!trashed)
            throw new common_1.NotFoundException('Trashed file not found');
        this.assertOwnerOrAdmin(user, trashed.file);
        return trashed;
    }
    findShareableFile(user, id) {
        const file = this.findActiveFile(user, id);
        if (file.isFolder)
            throw new common_1.BadRequestException('Shared folders are not supported');
        return file;
    }
    resolvePublicShare(token) {
        if (!/^[A-Za-z0-9_-]{43}$/.test(token))
            this.throwPublicShareUnavailable();
        const share = this.readShares().find((item) => item.tokenHash === this.hashToken(token));
        if (!share || !this.isShareActive(share))
            this.throwPublicShareUnavailable();
        const file = this.readFiles().find((item) => item.id === share.fileId);
        if (!file || file.isFolder)
            this.throwPublicShareUnavailable();
        return { file, share };
    }
    isShareActive(share) {
        return !share.revokedAt && (!share.expiresAt || new Date(share.expiresAt).getTime() > Date.now());
    }
    publicManagementShare(share) {
        const { tokenHash: _tokenHash, ...safeShare } = share;
        return safeShare;
    }
    hashToken(token) {
        return (0, crypto_1.createHash)('sha256').update(token, 'utf8').digest('hex');
    }
    throwPublicShareUnavailable() {
        throw new common_1.NotFoundException('Share is unavailable');
    }
    assertOwnerOrAdmin(user, file) {
        if (!this.canAccess(user, file)) {
            this.audit('file.access_denied', user.id, file.id, file.name);
            throw new common_1.ForbiddenException('You do not have access to this file');
        }
    }
    canAccess(user, file) {
        return file.ownerId === user.id;
    }
    canRead(user, file, requiredPermission = 'VIEW') {
        if (this.canAccess(user, file))
            return true;
        const folderPermission = this.effectiveFolderPermission(user.id, file);
        if (folderPermission && (requiredPermission === 'VIEW' || folderPermission.canDownload))
            return true;
        return this.readFamilyShares().some((share) => share.fileId === file.id && share.recipientUserId === user.id && this.isFamilyShareActive(share)
            && (requiredPermission === 'VIEW' || share.permission === 'DOWNLOAD'));
    }
    canWriteToFolder(user, folder) {
        if (this.canAccess(user, folder))
            return true;
        return this.effectiveFolderPermission(user.id, folder)?.canUpload === true;
    }
    effectiveFolderPermission(userId, file) {
        const folders = new Map(this.readFiles().filter((item) => item.isFolder).map((folder) => [folder.id, folder]));
        let folderId = file.isFolder ? file.id : file.parentId;
        while (folderId) {
            const permission = this.readFolderPermissions().find((item) => item.folderId === folderId && item.userId === userId && this.isFolderPermissionActive(item));
            if (permission)
                return permission;
            folderId = folders.get(folderId)?.parentId;
        }
        return undefined;
    }
    isFolderPermissionActive(permission) {
        return !permission.expiresAt || new Date(permission.expiresAt).getTime() > Date.now();
    }
    isFamilyShareActive(share) {
        return !share.revokedAt && (!share.expiresAt || new Date(share.expiresAt).getTime() > Date.now());
    }
    assertNameAvailable(ownerId, name, ignoredId, parentId) {
        if (this.readFiles().some((file) => file.ownerId === ownerId && file.parentId === parentId && file.name.toLocaleLowerCase() === name.toLocaleLowerCase() && file.id !== ignoredId)) {
            throw new common_1.ConflictException('A file or folder with that name already exists');
        }
    }
    removeFavoriteForFile(fileId) {
        this.writeFavorites(this.readFavorites().filter((favorite) => favorite.fileId !== fileId));
    }
    audit(event, userId, fileId, name) {
        (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId, fileId, name, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
    }
    safeName(name) {
        if (name.includes('/') || name.includes('\\'))
            throw new common_1.BadRequestException('File names cannot contain paths');
        const safeName = (0, durable_fs_1.sanitizePortableName)((0, path_1.basename)(name));
        if (!safeName)
            throw new common_1.BadRequestException('Invalid file name');
        return safeName;
    }
    detectType(name, mimeType) {
        const mime = this.safeMimeType(mimeType);
        if (mime?.startsWith('image/'))
            return 'image';
        if (mime?.startsWith('video/'))
            return 'video';
        if (mime?.startsWith('audio/'))
            return 'audio';
        if (mime === 'application/pdf' || mime?.startsWith('text/') || mime?.includes('word') || mime?.includes('spreadsheet') || mime?.includes('presentation'))
            return 'document';
        const extension = (0, path_1.extname)(name).toLowerCase();
        if (['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic'].includes(extension))
            return 'image';
        if (['.mp4', '.mov', '.mkv', '.webm'].includes(extension))
            return 'video';
        if (['.pdf', '.doc', '.docx', '.txt', '.xls', '.xlsx'].includes(extension))
            return 'document';
        if (['.mp3', '.m4a', '.wav', '.flac'].includes(extension))
            return 'audio';
        if (['.zip', '.tar', '.gz', '.7z'].includes(extension))
            return 'archive';
        return 'other';
    }
    safeMimeType(mimeType) {
        return mimeType && /^[a-z]+\/[a-z0-9.+-]+$/i.test(mimeType) ? mimeType.toLowerCase() : undefined;
    }
    isThumbnailSupported(mimeType, fileId) {
        const extension = (0, path_1.extname)(this.readFiles().find((file) => file.id === fileId)?.name ?? '').toLowerCase();
        return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.tif', '.tiff'].includes(extension)
            && (!mimeType || ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/tiff'].includes(mimeType));
    }
};
exports.NasService = NasService;
exports.NasService = NasService = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __param(3, (0, common_1.Optional)()),
    __param(4, (0, common_1.Optional)()),
    __param(5, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [family_storage_service_1.FamilyStorageService,
        auth_service_1.AuthService,
        recovery_service_1.RecoveryService,
        user_vault_service_1.UserVaultService,
        family_album_service_1.FamilyAlbumService,
        contacts_service_1.ContactsService])
], NasService);
//# sourceMappingURL=nas.service.js.map