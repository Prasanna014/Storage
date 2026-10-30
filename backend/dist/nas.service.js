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
const family_storage_service_1 = require("./family-storage.service");
const auth_service_1 = require("./auth.service");
let NasService = class NasService {
    familyStorage;
    authService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    startedAt = Date.now();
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
    constructor(familyStorage, authService) {
        this.familyStorage = familyStorage;
        this.authService = authService;
        this.assertDataRootMounted();
        (0, fs_1.mkdirSync)(this.filesRoot, { recursive: true });
        (0, fs_1.mkdirSync)(this.trashRoot, { recursive: true, mode: 0o700 });
        (0, fs_1.mkdirSync)(this.thumbnailsRoot, { recursive: true, mode: 0o700 });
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
    listFolderChildren(user, parentId) {
        if (parentId) {
            const parent = this.readFiles().find((file) => file.id === parentId && file.isFolder);
            if (!parent || !this.canRead(user, parent, 'VIEW'))
                throw new common_1.NotFoundException('Folder not found');
        }
        return this.readFiles().filter((file) => file.parentId === parentId && this.canRead(user, file));
    }
    addFile(user, name, content, mimeType, type, parentId) {
        const safeName = this.safeName(name);
        this.assertUploadParent(user, parentId);
        this.assertNameAvailable(user.id, safeName, undefined, parentId);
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
    createBackupJob(user, name, retentionCount = 7) {
        const safeName = this.safeName(name);
        if (!Number.isSafeInteger(retentionCount) || retentionCount < 1 || retentionCount > 100)
            throw new common_1.BadRequestException('Retention count must be between 1 and 100');
        const job = { id: crypto.randomUUID(), name: safeName, retentionCount, createdAt: new Date().toISOString(), createdBy: user.id };
        this.writeBackupJobs([job, ...this.readBackupJobs()]);
        this.audit('backup.job_created', user.id, job.id, job.name);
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
        try {
            (0, fs_1.mkdirSync)(temporaryRoot, { recursive: true, mode: 0o700 });
            const checksums = {};
            await this.copyDataTree(this.root, (0, path_1.join)(temporaryRoot, 'customer-data'), checksums);
            (0, fs_1.writeFileSync)((0, path_1.join)(temporaryRoot, 'backup-manifest.json'), `${JSON.stringify({ schemaVersion: 3, snapshotId, createdAt: new Date().toISOString(), jobId: job.id, includesCustomerContent: true, checksums }, null, 2)}\n`, { mode: 0o600 });
            (0, fs_1.renameSync)(temporaryRoot, snapshotRoot);
            const snapshots = (0, fs_1.readdirSync)(jobRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map((entry) => entry.name).sort().reverse();
            for (const expired of snapshots.slice(job.retentionCount))
                (0, fs_1.rmSync)((0, path_1.join)(jobRoot, expired), { recursive: true, force: true });
            Object.assign(job, { lastRunAt: new Date().toISOString(), lastResult: 'completed', lastSnapshotId: snapshotId, lastError: undefined });
            this.writeBackupJobs(this.readBackupJobs().map((item) => item.id === id ? job : item));
            this.audit('backup.completed', user.id, job.id, snapshotId);
            return { ...job, snapshotPath: (0, path_1.join)(job.id, snapshotId) };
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
        if (!job)
            throw new common_1.NotFoundException('Media status not found');
        return { fileId: job.fileId, category: job.category, mimeType: job.mimeType, state: job.state, outcome: job.outcome, error: job.error, updatedAt: job.updatedAt };
    }
    thumbnail(user, id) {
        const file = this.findReadableFile(user, id, 'VIEW');
        const job = this.readMediaJobs().find((item) => item.fileId === file.id);
        const thumbnailPath = (0, path_1.join)(this.thumbnailsRoot, `${file.id}.jpg`);
        if (!job || job.state !== 'completed' || job.outcome !== 'thumbnail-generated' || !(0, fs_1.existsSync)(thumbnailPath)) {
            throw new common_1.NotFoundException('Thumbnail not available');
        }
        return (0, fs_1.createReadStream)(thumbnailPath);
    }
    createFolder(user, name, parentId) {
        const safeName = this.safeName(name);
        const parent = parentId ? this.readFiles().find((file) => file.id === parentId && file.isFolder) : undefined;
        if (parentId && (!parent || !this.canWriteToFolder(user, parent)))
            throw new common_1.ForbiddenException('You cannot create folders here');
        const ownerId = parent && parent.ownerId !== user.id && user.role !== auth_types_1.Role.ADMIN ? parent.ownerId : user.id;
        this.assertNameAvailable(ownerId, safeName, undefined, parentId);
        const folderId = crypto.randomUUID();
        const folder = { id: folderId, name: safeName, size: 0, type: 'other', modifiedAt: new Date().toISOString(), owner: parent?.owner ?? user.displayName, ownerId, parentId, relativePath: `${ownerId}/${folderId}`, shared: false, isFolder: true };
        (0, fs_1.mkdirSync)(this.contentPath(folder), { recursive: true, mode: 0o700 });
        this.writeFiles([folder, ...this.readFiles()]);
        this.audit('folder.created', user.id, folder.id, folder.name);
        return folder;
    }
    grantFolderPermission(user, folderId, recipientUserId, canDownload, canUpload, expiresAt) {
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
        const permission = { folderId, userId: recipientUserId, canView: true, canDownload, canUpload, createdAt: new Date().toISOString(), ...(expiry ? { expiresAt: expiry.toISOString() } : {}) };
        this.writeFolderPermissions([permission, ...permissions]);
        this.audit('folder.permission_granted', user.id, folderId, `recipient=${recipientUserId};download=${canDownload};upload=${canUpload}`);
        return permission;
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
        const file = this.findActiveFile(user, id);
        const safeName = this.safeName(name);
        if (file.name !== safeName)
            this.assertNameAvailable(file.ownerId, safeName, id);
        file.name = safeName;
        file.modifiedAt = new Date().toISOString();
        this.writeFiles(this.readFiles().map((item) => item.id === id ? file : item));
        this.audit(file.isFolder ? 'folder.renamed' : 'file.renamed', user.id, id, safeName);
        return file;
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
        const activeIds = new Set(this.readFamilyShares().filter((share) => share.recipientUserId === user.id && this.isFamilyShareActive(share)).map((share) => share.fileId));
        return this.readFiles().filter((file) => activeIds.has(file.id));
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
        return { file, stream: (0, fs_1.createReadStream)(contentPath) };
    }
    download(user, id) {
        const file = this.findReadableFile(user, id, 'DOWNLOAD');
        if (file.isFolder)
            throw new common_1.BadRequestException('Folders cannot be downloaded');
        const contentPath = this.contentPath(file);
        if (!file || !contentPath || !(0, fs_1.existsSync)(contentPath))
            throw new common_1.NotFoundException('File not found');
        this.audit('file.downloaded', user.id, id, file.name);
        return { file, stream: (0, fs_1.createReadStream)(contentPath) };
    }
    mediaStream(user, id, range) {
        const file = this.findReadableFile(user, id, 'VIEW');
        if (!['video', 'audio'].includes(file.type))
            throw new common_1.BadRequestException('Only video and audio files can be streamed');
        const contentPath = this.contentPath(file);
        if (!(0, fs_1.existsSync)(contentPath))
            throw new common_1.NotFoundException('Media content not found');
        const total = (0, fs_1.statSync)(contentPath).size;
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
        this.audit('media.streamed', user.id, id, `${start}-${end}/${total}`);
        return { file, stream: (0, fs_1.createReadStream)(contentPath, { start, end }), total, start, end, partial: Boolean(range) };
    }
    trashFile(user, id) {
        const file = this.findActiveFile(user, id);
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
        this.assertNameAvailable(trashed.file.ownerId, trashed.file.name);
        const source = this.trashContentPath(trashed.file);
        const destination = this.contentPath(trashed.file);
        if (!(0, fs_1.existsSync)(source))
            throw new common_1.NotFoundException(trashed.file.isFolder ? 'Trashed folder content not found' : 'Trashed file content not found');
        if ((0, fs_1.existsSync)(destination))
            throw new common_1.ConflictException('A file with this identifier already exists');
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destination), { recursive: true, mode: 0o700 });
        (0, fs_1.renameSync)(source, destination);
        trashed.file.modifiedAt = new Date().toISOString();
        this.writeFiles([trashed.file, ...this.readFiles()]);
        this.writeTrash(this.readTrash().filter((item) => item.file.id !== id));
        this.audit(trashed.file.isFolder ? 'folder.restored' : 'file.restored', user.id, id, trashed.file.name);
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
        (0, fs_1.writeFileSync)(this.indexPath, `${JSON.stringify(files, null, 2)}\n`, { mode: 0o600 });
    }
    readTrash() {
        return JSON.parse((0, fs_1.readFileSync)(this.trashIndexPath, 'utf8'));
    }
    writeTrash(files) {
        this.assertDataRootMounted();
        (0, fs_1.writeFileSync)(this.trashIndexPath, `${JSON.stringify(files, null, 2)}\n`, { mode: 0o600 });
    }
    readFavorites() {
        return JSON.parse((0, fs_1.readFileSync)(this.favoritesPath, 'utf8'));
    }
    writeFavorites(favorites) {
        this.assertDataRootMounted();
        (0, fs_1.writeFileSync)(this.favoritesPath, `${JSON.stringify(favorites, null, 2)}\n`, { mode: 0o600 });
    }
    readShares() {
        return JSON.parse((0, fs_1.readFileSync)(this.sharesPath, 'utf8'));
    }
    writeShares(shares) {
        (0, fs_1.writeFileSync)(this.sharesPath, `${JSON.stringify(shares, null, 2)}\n`, { mode: 0o600 });
    }
    readFamilyShares() {
        return JSON.parse((0, fs_1.readFileSync)(this.familySharesPath, 'utf8'));
    }
    writeFamilyShares(shares) {
        (0, fs_1.writeFileSync)(this.familySharesPath, `${JSON.stringify(shares, null, 2)}\n`, { mode: 0o600 });
    }
    readVersions() {
        return JSON.parse((0, fs_1.readFileSync)(this.versionsPath, 'utf8'));
    }
    writeVersions(versions) {
        (0, fs_1.writeFileSync)(this.versionsPath, `${JSON.stringify(versions, null, 2)}\n`, { mode: 0o600 });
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
        (0, fs_1.writeFileSync)(this.folderPermissionsPath, `${JSON.stringify(permissions, null, 2)}\n`, { mode: 0o600 });
    }
    readMediaJobs() {
        return JSON.parse((0, fs_1.readFileSync)(this.mediaJobsPath, 'utf8'));
    }
    writeMediaJobs(jobs) {
        (0, fs_1.writeFileSync)(this.mediaJobsPath, `${JSON.stringify(jobs, null, 2)}\n`, { mode: 0o600 });
    }
    readUploadSessions() {
        return JSON.parse((0, fs_1.readFileSync)(this.uploadSessionsPath, 'utf8'));
    }
    writeUploadSessions(sessions) {
        (0, fs_1.writeFileSync)(this.uploadSessionsPath, `${JSON.stringify(sessions, null, 2)}\n`, { mode: 0o600 });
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
        const file = { id: fileId, name: session.name, size: session.expectedSize, type: type ?? this.detectType(session.name, session.mimeType), modifiedAt: new Date().toISOString(), owner: session.owner, ownerId: session.ownerId, parentId: session.parentId, relativePath: `${session.ownerId}/${fileId}`, shared: false };
        const destination = this.contentPath(file);
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destination), { recursive: true, mode: 0o700 });
        (0, fs_1.renameSync)(temporaryPath, destination);
        try {
            this.writeFiles([file, ...this.readFiles()]);
        }
        catch (error) {
            (0, fs_1.renameSync)(destination, temporaryPath);
            throw error;
        }
        if (source === 'resumable')
            this.writeUploadSessions(this.readUploadSessions().filter((entry) => entry.id !== session.id));
        this.familyStorage.release(session.id);
        this.createMediaJob(file, session.mimeType);
        this.audit('file.uploaded', user.id, file.id, file.name);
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
        (0, fs_1.writeFileSync)(this.quarantineIndexPath, `${JSON.stringify(items, null, 2)}\n`, { mode: 0o600 });
    }
    quarantinePath(id) {
        return (0, path_1.join)(this.quarantineRoot, `${id}.bin`);
    }
    contentPath(file) {
        this.assertDataRootMounted();
        const relative = file.relativePath ?? file.id;
        const path = (0, path_1.resolve)(this.filesRoot, relative);
        const prefix = `${this.filesRoot}${process.platform === 'win32' ? '\\' : '/'}`;
        if (!path.startsWith(prefix))
            throw new common_1.ForbiddenException('Invalid storage path');
        return path;
    }
    trashContentPath(file) {
        return (0, path_1.join)(this.trashRoot, file.ownerId, file.id);
    }
    readBackupJobs() {
        return JSON.parse((0, fs_1.readFileSync)(this.backupJobsPath, 'utf8'));
    }
    writeBackupJobs(jobs) {
        (0, fs_1.writeFileSync)(this.backupJobsPath, `${JSON.stringify(jobs, null, 2)}\n`, { mode: 0o600 });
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
    async copyDataTree(sourceRoot, targetRoot, checksums, relativeRoot = '') {
        (0, fs_1.mkdirSync)(targetRoot, { recursive: true, mode: 0o700 });
        for (const entry of (0, fs_1.readdirSync)(sourceRoot, { withFileTypes: true })) {
            const source = (0, path_1.join)(sourceRoot, entry.name);
            const relative = [relativeRoot, entry.name].filter(Boolean).join('/');
            const target = (0, path_1.join)(targetRoot, entry.name);
            if (entry.isDirectory()) {
                await this.copyDataTree(source, target, checksums, relative);
            }
            else if (entry.isFile()) {
                checksums[`customer-data/${relative}`] = await this.copyAndHash(source, target);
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
        if (user.role !== auth_types_1.Role.ADMIN && session.ownerId !== user.id)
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
        if (job.category !== 'image' || !this.isThumbnailSupported(job.mimeType, fileId)) {
            this.updateMediaJob(fileId, { state: 'completed', outcome: 'unsupported' });
            return;
        }
        try {
            const sharp = require('sharp');
            const file = this.readFiles().find((item) => item.id === fileId);
            if (!file)
                throw new common_1.NotFoundException('File not found');
            const source = (0, fs_1.readFileSync)(this.contentPath(file));
            const temporaryPath = (0, path_1.join)(this.thumbnailsRoot, `${fileId}.${crypto.randomUUID()}.tmp`);
            const thumbnailPath = (0, path_1.join)(this.thumbnailsRoot, `${fileId}.jpg`);
            await sharp(source).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toFile(temporaryPath);
            (0, fs_1.renameSync)(temporaryPath, thumbnailPath);
            this.updateMediaJob(fileId, { state: 'completed', outcome: 'thumbnail-generated' });
        }
        catch (error) {
            this.updateMediaJob(fileId, { state: 'failed', error: error instanceof Error ? error.message.slice(0, 240) : 'Thumbnail processing failed' });
        }
    }
    updateMediaJob(fileId, update) {
        const jobs = this.readMediaJobs();
        const job = jobs.find((item) => item.fileId === fileId);
        if (!job)
            return;
        Object.assign(job, update, { updatedAt: new Date().toISOString() });
        this.writeMediaJobs(jobs);
    }
    findActiveFile(user, id) {
        const file = this.readFiles().find((item) => item.id === id);
        if (!file)
            throw new common_1.NotFoundException('File not found');
        this.assertOwnerOrAdmin(user, file);
        return file;
    }
    findReadableFile(user, id, requiredPermission) {
        const file = this.readFiles().find((item) => item.id === id);
        if (!file)
            throw new common_1.NotFoundException('File not found');
        if (!this.canRead(user, file, requiredPermission)) {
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
        return user.role === auth_types_1.Role.ADMIN || file.ownerId === user.id;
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
        const safeName = (0, path_1.basename)(name).replace(/[\x00-\x1f<>:"|?*]/g, '_').trim();
        if (!safeName || safeName === '.' || safeName === '..')
            throw new common_1.BadRequestException('Invalid file name');
        return safeName.slice(0, 180);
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
    __metadata("design:paramtypes", [family_storage_service_1.FamilyStorageService, auth_service_1.AuthService])
], NasService);
//# sourceMappingURL=nas.service.js.map