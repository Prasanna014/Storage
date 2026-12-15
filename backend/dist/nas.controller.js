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
exports.NasController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const platform_express_1 = require("@nestjs/platform-express");
const jwt_1 = require("@nestjs/jwt");
const auth_decorators_1 = require("./auth.decorators");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const nas_service_1 = require("./nas.service");
class NameDto {
    name;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(180),
    __metadata("design:type", String)
], NameDto.prototype, "name", void 0);
class CreateFolderDto extends NameDto {
    parentId;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], CreateFolderDto.prototype, "parentId", void 0);
class MoveFileDto {
    targetParentId;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", Object)
], MoveFileDto.prototype, "targetParentId", void 0);
class CopyFileDto {
    targetParentId;
    name;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", Object)
], CopyFileDto.prototype, "targetParentId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(180),
    __metadata("design:type", String)
], CopyFileDto.prototype, "name", void 0);
class FolderPermissionDto {
    recipientUserId;
    canDownload;
    canUpload;
    canRename;
    canDelete;
    expiresAt;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], FolderPermissionDto.prototype, "recipientUserId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], FolderPermissionDto.prototype, "canDownload", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], FolderPermissionDto.prototype, "canUpload", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], FolderPermissionDto.prototype, "canRename", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], FolderPermissionDto.prototype, "canDelete", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], FolderPermissionDto.prototype, "expiresAt", void 0);
class CreateShareDto {
    expiresAt;
    permission;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], CreateShareDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['VIEW', 'DOWNLOAD']),
    __metadata("design:type", String)
], CreateShareDto.prototype, "permission", void 0);
class CreateFamilyShareDto extends CreateShareDto {
    recipientUserId;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], CreateFamilyShareDto.prototype, "recipientUserId", void 0);
class CreateUploadDto {
    name;
    expectedSize;
    mimeType;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(180),
    __metadata("design:type", String)
], CreateUploadDto.prototype, "name", void 0);
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateUploadDto.prototype, "expectedSize", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], CreateUploadDto.prototype, "mimeType", void 0);
class CreateBackupJobDto {
    name;
    retentionCount;
    scheduleIntervalHours;
    incremental;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(180),
    __metadata("design:type", String)
], CreateBackupJobDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateBackupJobDto.prototype, "retentionCount", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateBackupJobDto.prototype, "scheduleIntervalHours", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateBackupJobDto.prototype, "incremental", void 0);
class UpdateRemoteAccessDto {
    enabled;
    endpoint;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateRemoteAccessDto.prototype, "enabled", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2048),
    __metadata("design:type", String)
], UpdateRemoteAccessDto.prototype, "endpoint", void 0);
class VerifyBackupItemDto {
    assetId;
    fileName;
    sha256;
    size;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], VerifyBackupItemDto.prototype, "assetId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(240),
    __metadata("design:type", String)
], VerifyBackupItemDto.prototype, "fileName", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(64),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], VerifyBackupItemDto.prototype, "sha256", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], VerifyBackupItemDto.prototype, "size", void 0);
class VerifyBackupsDto {
    items;
}
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => VerifyBackupItemDto),
    __metadata("design:type", Array)
], VerifyBackupsDto.prototype, "items", void 0);
class CheckExistingItemDto {
    name;
    size;
    sha256;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(240),
    __metadata("design:type", String)
], CheckExistingItemDto.prototype, "name", void 0);
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CheckExistingItemDto.prototype, "size", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], CheckExistingItemDto.prototype, "sha256", void 0);
class CheckExistingDto {
    parentId;
    items;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], CheckExistingDto.prototype, "parentId", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(1000),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CheckExistingItemDto),
    __metadata("design:type", Array)
], CheckExistingDto.prototype, "items", void 0);
class DownloadZipDto {
    fileIds;
}
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], DownloadZipDto.prototype, "fileIds", void 0);
let NasController = class NasController {
    nasService;
    authService;
    jwtService;
    constructor(nasService, authService, jwtService) {
        this.nasService = nasService;
        this.authService = authService;
        this.jwtService = jwtService;
    }
    health() {
        return this.nasService.health();
    }
    storage() {
        return this.nasService.storage();
    }
    deviceStatus(request) {
        return this.nasService.deviceStatus(this.user(request));
    }
    updateRemoteAccess(request, body) {
        return this.nasService.updateRemoteAccess(this.user(request), body.enabled, body.endpoint);
    }
    storageHealth(request) {
        return this.nasService.storageHealth(this.user(request));
    }
    storagePortability(request) {
        return this.nasService.storagePortability(this.user(request));
    }
    verifyDiskIntegrity(request) {
        return this.nasService.verifyDiskIntegrity(this.user(request));
    }
    migrateReadable(request) {
        return this.nasService.migrateToPortableReadablePaths(this.user(request));
    }
    refreshOfflineCatalog(request) {
        this.nasService.refreshOfflinePortableCatalog();
        return this.nasService.storagePortability(this.user(request));
    }
    recoveryManifest(request) {
        return this.nasService.recoveryManifest(this.user(request));
    }
    reconcileStorage(request) {
        return this.nasService.reconcileStorage(this.user(request));
    }
    createBackupJob(request, body) {
        return this.nasService.createBackupJob(this.user(request), body.name, body.retentionCount, body.scheduleIntervalHours, body.incremental ?? true);
    }
    backupJobs(request) {
        return this.nasService.listBackupJobs(this.user(request));
    }
    runBackupJob(request, id) {
        return this.nasService.runBackupJob(this.user(request), id);
    }
    verifyBackup(request, id, snapshotId) {
        return this.nasService.verifyBackupJob(this.user(request), id, snapshotId);
    }
    quarantinedItems(request) {
        return this.nasService.listQuarantinedItems(this.user(request));
    }
    files(request, query, type) {
        return this.nasService.listFiles(this.user(request), query, type);
    }
    checkExisting(request, body) {
        return this.nasService.checkExistingFiles(this.user(request), body.items, body.parentId);
    }
    verifyBackups(request, body) {
        return this.nasService.verifyBackups(this.user(request), body.items);
    }
    backupCleanupSuggestions(request) {
        return this.nasService.backupCleanupSuggestions(this.user(request));
    }
    cleanupDuplicates(request) {
        return this.nasService.cleanupDuplicates(this.user(request));
    }
    downloadFilesZip(request, body, response) {
        const out = this.nasService.buildFilesZip(this.user(request), body.fileIds);
        response.setHeader('Content-Type', 'application/zip');
        response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
        response.send(out.buffer);
    }
    exportMyData(request, response) {
        const out = this.nasService.buildUserDataExportZip(this.user(request));
        response.setHeader('Content-Type', 'application/zip');
        response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
        response.send(out.buffer);
    }
    listUserShares(request) {
        return this.nasService.listUserShares(this.user(request));
    }
    receivedFamilyShares(request) {
        return this.nasService.receivedFamilyShares(this.user(request));
    }
    familyMembers() {
        return this.authService.listActiveFamilyMembers();
    }
    uploadFile(request, parentId, file) {
        if (!file)
            throw new common_1.BadRequestException('A file is required');
        return this.nasService.addFile(this.user(request), file.originalname, file.buffer, file.mimetype, undefined, parentId);
    }
    createUpload(request, body, parentId) {
        return this.nasService.createUpload(this.user(request), body.name, body.expectedSize, body.mimeType, parentId);
    }
    uploadStatus(request, id) {
        return this.nasService.uploadStatus(this.user(request), id);
    }
    uploadChunk(request, id, contentRange, offset) {
        return this.nasService.uploadChunk(this.user(request), id, request, contentRange, offset);
    }
    finalizeUpload(request, id) {
        return this.nasService.finalizeUpload(this.user(request), id);
    }
    cancelUpload(request, id) {
        this.nasService.cancelUpload(this.user(request), id);
    }
    mediaStatus(request, id) {
        return this.nasService.mediaStatus(this.user(request), id);
    }
    thumbnail(request, id, response) {
        const thumb = this.nasService.thumbnail(this.user(request), id);
        response.setHeader('Cache-Control', thumb.immutable ? 'private, max-age=86400, immutable' : 'private, max-age=60');
        return new common_1.StreamableFile(thumb.stream, { type: thumb.mimeType });
    }
    async createStreamTicket(request, id) {
        const actor = this.user(request);
        this.nasService.previewFile(actor, id).stream.destroy();
        const media = this.nasService.mediaStatus(actor, id);
        const issued = await this.authService.issueStreamTicket(actor, id);
        return {
            ...issued,
            transcodeReady: Boolean(media.transcodeReady),
            streamUrl: `/api/files/${id}/stream?ticket=${encodeURIComponent(issued.ticket)}`,
            stream720pUrl: `/api/files/${id}/stream?quality=720p&ticket=${encodeURIComponent(issued.ticket)}`,
            streamOriginalUrl: `/api/files/${id}/stream?quality=original&ticket=${encodeURIComponent(issued.ticket)}`,
            previewUrl: `/api/files/${id}/preview?ticket=${encodeURIComponent(issued.ticket)}`,
        };
    }
    createFolder(request, body) {
        return this.nasService.createFolder(this.user(request), body.name, body.parentId);
    }
    rootFolderChildren(request, parentId) {
        return this.nasService.listFolderChildren(this.user(request), parentId);
    }
    ownedFolders(request) {
        return this.nasService.listOwnedFolders(this.user(request));
    }
    folderChildren(request, id) {
        return this.nasService.listFolderChildren(this.user(request), id);
    }
    downloadFolderZip(request, id, response) {
        const out = this.nasService.buildFolderZip(this.user(request), id);
        response.setHeader('Content-Type', 'application/zip');
        response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
        response.send(out.buffer);
    }
    listFolderPermissions(request, id) {
        return this.nasService.listFolderPermissions(this.user(request), id);
    }
    grantFolderPermission(request, id, body) {
        return this.nasService.grantFolderPermission(this.user(request), id, body.recipientUserId, body.canDownload ?? false, body.canUpload ?? false, body.expiresAt, body.canRename ?? false, body.canDelete ?? false);
    }
    revokeFolderPermission(request, id, userId) {
        this.nasService.revokeFolderPermission(this.user(request), id, userId);
    }
    renameFile(request, id, body) {
        return this.nasService.renameFile(this.user(request), id, body.name);
    }
    moveFile(request, id, body) {
        return this.nasService.moveFile(this.user(request), id, body.targetParentId);
    }
    copyFile(request, id, body) {
        return this.nasService.copyFile(this.user(request), id, body.targetParentId, body.name);
    }
    fileVersions(request, id) {
        return this.nasService.listFileVersions(this.user(request), id);
    }
    createFileVersion(request, id) {
        return this.nasService.snapshotFile(this.user(request), id);
    }
    restoreFileVersion(request, id, versionId) {
        return this.nasService.restoreFileVersion(this.user(request), id, versionId);
    }
    createFileShare(request, id, body) {
        const share = this.nasService.createFileShare(this.user(request), id, body.permission ?? 'DOWNLOAD', body.expiresAt);
        const configuredBaseUrl = process.env.MYNAS_PUBLIC_URL?.trim();
        const baseUrl = configuredBaseUrl
            ? new URL(configuredBaseUrl).origin
            : `${request.protocol === 'https' ? 'https' : 'http'}://${request.get('host')}`;
        return { ...share, shareUrl: `${baseUrl}/api/public/shares/${share.token}` };
    }
    listFileShares(request, id) {
        return this.nasService.listFileShares(this.user(request), id);
    }
    revokeFileShare(request, id, shareId) {
        return this.nasService.revokeFileShare(this.user(request), id, shareId);
    }
    createFamilyShare(request, id, body) {
        return this.nasService.createFamilyShare(this.user(request), id, body.recipientUserId, body.permission ?? 'VIEW', body.expiresAt);
    }
    listFamilyShares(request, id) {
        return this.nasService.listFamilyShares(this.user(request), id);
    }
    revokeFamilyShare(request, id, shareId) {
        return this.nasService.revokeFamilyShare(this.user(request), id, shareId);
    }
    downloadFile(request, id) {
        const { file, stream } = this.nasService.download(this.user(request), id);
        return new common_1.StreamableFile(stream, { type: 'application/octet-stream', disposition: `attachment; filename="${file.name.replace(/"/g, '')}"` });
    }
    async previewFile(request, response, id, ticket) {
        const actor = await this.resolveMediaUser(request, id, ticket);
        const { file, mimeType, stream } = this.nasService.previewFile(actor, id);
        const lowerName = file.name.toLowerCase();
        const isActiveMarkup = mimeType.includes('svg') || mimeType.includes('html') || lowerName.endsWith('.svg') || lowerName.endsWith('.html') || lowerName.endsWith('.htm');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        if (isActiveMarkup) {
            response.setHeader('Content-Type', 'text/plain; charset=utf-8');
            response.setHeader('Content-Disposition', `attachment; filename="${file.name.replace(/"/g, '')}"`);
            response.setHeader('Content-Security-Policy', 'sandbox');
        }
        else {
            response.setHeader('Content-Type', mimeType);
            response.setHeader('Content-Disposition', `inline; filename="${file.name.replace(/"/g, '')}"`);
        }
        stream.pipe(response);
    }
    async mediaStream(request, response, id, ticket, quality) {
        const actor = await this.resolveMediaUser(request, id, ticket);
        const selectedQuality = quality === 'original' || quality === '720p' ? quality : 'auto';
        const media = this.nasService.mediaStream(actor, id, request.headers.range, selectedQuality);
        response.status(media.partial ? 206 : 200);
        response.setHeader('Accept-Ranges', 'bytes');
        response.setHeader('Content-Length', media.end - media.start + 1);
        response.setHeader('X-MyNAS-Stream-Quality', media.activeQuality);
        if (media.partial)
            response.setHeader('Content-Range', `bytes ${media.start}-${media.end}/${media.total}`);
        response.setHeader('Content-Type', media.mimeType);
        media.stream.pipe(response);
    }
    trashFile(request, id) {
        return this.nasService.trashFile(this.user(request), id);
    }
    trash(request) {
        return this.nasService.listTrash(this.user(request));
    }
    restoreTrash(request, id) {
        return this.nasService.restoreTrash(this.user(request), id);
    }
    permanentlyDeleteTrash(request, id) {
        this.nasService.permanentlyDeleteTrash(this.user(request), id);
    }
    emptyTrash(request) {
        return this.nasService.emptyTrash(this.user(request));
    }
    favorites(request) {
        return this.nasService.listFavorites(this.user(request));
    }
    addFavorite(request, id) {
        return this.nasService.addFavorite(this.user(request), id);
    }
    removeFavorite(request, id) {
        this.nasService.removeFavorite(this.user(request), id);
    }
    publicShareMetadata(token) {
        return this.nasService.publicShareMetadata(token);
    }
    publicShareDownload(token) {
        const { file, stream } = this.nasService.publicShareDownload(token);
        return new common_1.StreamableFile(stream, { type: 'application/octet-stream', disposition: `attachment; filename="${file.name.replace(/"/g, '')}"` });
    }
    audit() {
        return [...this.nasService.auditEvents(), ...this.authService.auditEvents()]
            .sort((left, right) => String(right.at).localeCompare(String(left.at)));
    }
    async resolveMediaUser(request, fileId, ticket) {
        if (ticket) {
            return this.authService.verifyStreamTicket(ticket, fileId);
        }
        const authorization = request.headers.authorization;
        if (authorization?.startsWith('Bearer ')) {
            try {
                const payload = await this.jwtService.verifyAsync(authorization.slice(7));
                return await this.authService.authenticate(payload);
            }
            catch {
                throw new common_1.UnauthorizedException('Invalid or expired access token');
            }
        }
        throw new common_1.UnauthorizedException('Authentication or stream ticket is required');
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.NasController = NasController;
__decorate([
    (0, common_1.Get)('health'),
    (0, auth_decorators_1.Public)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], NasController.prototype, "health", null);
__decorate([
    (0, common_1.Get)('storage'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], NasController.prototype, "storage", null);
__decorate([
    (0, common_1.Get)('device'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "deviceStatus", null);
__decorate([
    (0, common_1.Patch)('device/remote-access'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, UpdateRemoteAccessDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "updateRemoteAccess", null);
__decorate([
    (0, common_1.Get)('storage/health'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "storageHealth", null);
__decorate([
    (0, common_1.Get)('storage/portability'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "storagePortability", null);
__decorate([
    (0, common_1.Post)('storage/verify-integrity'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "verifyDiskIntegrity", null);
__decorate([
    (0, common_1.Post)('storage/migrate-readable'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "migrateReadable", null);
__decorate([
    (0, common_1.Post)('storage/refresh-offline-catalog'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "refreshOfflineCatalog", null);
__decorate([
    (0, common_1.Get)('recovery/manifest'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "recoveryManifest", null);
__decorate([
    (0, common_1.Post)('recovery/reconcile'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "reconcileStorage", null);
__decorate([
    (0, common_1.Post)('backups/jobs'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, CreateBackupJobDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "createBackupJob", null);
__decorate([
    (0, common_1.Get)('backups/jobs'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "backupJobs", null);
__decorate([
    (0, common_1.Post)('backups/jobs/:id/run'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "runBackupJob", null);
__decorate([
    (0, common_1.Post)('backups/jobs/:id/verify/:snapshotId'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Param)('snapshotId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "verifyBackup", null);
__decorate([
    (0, common_1.Get)('quarantine'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "quarantinedItems", null);
__decorate([
    (0, common_1.Get)('files'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('q')),
    __param(2, (0, common_1.Query)('type')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "files", null);
__decorate([
    (0, common_1.Post)('files/check-existing'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, CheckExistingDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "checkExisting", null);
__decorate([
    (0, common_1.Post)('files/verify-backups'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, VerifyBackupsDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "verifyBackups", null);
__decorate([
    (0, common_1.Get)('files/backup-cleanup-suggestions'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "backupCleanupSuggestions", null);
__decorate([
    (0, common_1.Post)('files/cleanup-duplicates'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "cleanupDuplicates", null);
__decorate([
    (0, common_1.Post)('files/download-zip'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, DownloadZipDto, Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "downloadFilesZip", null);
__decorate([
    (0, common_1.Get)('export/my-data'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "exportMyData", null);
__decorate([
    (0, common_1.Get)('shares'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "listUserShares", null);
__decorate([
    (0, common_1.Get)('family-shares/received'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "receivedFamilyShares", null);
__decorate([
    (0, common_1.Get)('family/members'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], NasController.prototype, "familyMembers", null);
__decorate([
    (0, common_1.Post)('files/upload'),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', { limits: { fileSize: 5 * 1024 * 1024 * 1024 } })),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('parentId')),
    __param(2, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "uploadFile", null);
__decorate([
    (0, common_1.Post)('uploads'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Query)('parentId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, CreateUploadDto, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "createUpload", null);
__decorate([
    (0, common_1.Get)('uploads/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "uploadStatus", null);
__decorate([
    (0, common_1.Patch)('uploads/:id/chunks'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Headers)('content-range')),
    __param(3, (0, common_1.Query)('offset')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "uploadChunk", null);
__decorate([
    (0, common_1.Post)('uploads/:id/finalize'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "finalizeUpload", null);
__decorate([
    (0, common_1.Delete)('uploads/:id'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "cancelUpload", null);
__decorate([
    (0, common_1.Get)('files/:id/media'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "mediaStatus", null);
__decorate([
    (0, common_1.Get)('files/:id/thumbnail'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "thumbnail", null);
__decorate([
    (0, common_1.Post)('files/:id/stream-ticket'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], NasController.prototype, "createStreamTicket", null);
__decorate([
    (0, common_1.Post)('folders'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, CreateFolderDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "createFolder", null);
__decorate([
    (0, common_1.Get)('folders'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('parentId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "rootFolderChildren", null);
__decorate([
    (0, common_1.Get)('folders/mine'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "ownedFolders", null);
__decorate([
    (0, common_1.Get)('folders/:id/children'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "folderChildren", null);
__decorate([
    (0, common_1.Get)('folders/:id/download-zip'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "downloadFolderZip", null);
__decorate([
    (0, common_1.Get)('folders/:id/permissions'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "listFolderPermissions", null);
__decorate([
    (0, common_1.Post)('folders/:id/permissions'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, FolderPermissionDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "grantFolderPermission", null);
__decorate([
    (0, common_1.Delete)('folders/:id/permissions/:userId'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Param)('userId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "revokeFolderPermission", null);
__decorate([
    (0, common_1.Patch)('files/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, NameDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "renameFile", null);
__decorate([
    (0, common_1.Post)('files/:id/move'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, MoveFileDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "moveFile", null);
__decorate([
    (0, common_1.Post)('files/:id/copy'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, CopyFileDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "copyFile", null);
__decorate([
    (0, common_1.Get)('files/:id/versions'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "fileVersions", null);
__decorate([
    (0, common_1.Post)('files/:id/versions'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "createFileVersion", null);
__decorate([
    (0, common_1.Post)('files/:id/versions/:versionId/restore'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Param)('versionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "restoreFileVersion", null);
__decorate([
    (0, common_1.Post)('files/:id/shares'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, CreateShareDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "createFileShare", null);
__decorate([
    (0, common_1.Get)('files/:id/shares'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "listFileShares", null);
__decorate([
    (0, common_1.Delete)('files/:id/shares/:shareId'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Param)('shareId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "revokeFileShare", null);
__decorate([
    (0, common_1.Post)('files/:id/family-shares'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, CreateFamilyShareDto]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "createFamilyShare", null);
__decorate([
    (0, common_1.Get)('files/:id/family-shares'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "listFamilyShares", null);
__decorate([
    (0, common_1.Delete)('files/:id/family-shares/:shareId'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Param)('shareId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "revokeFamilyShare", null);
__decorate([
    (0, common_1.Get)('files/:id/download'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "downloadFile", null);
__decorate([
    (0, common_1.Get)('files/:id/preview'),
    (0, auth_decorators_1.Public)(),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Param)('id')),
    __param(3, (0, common_1.Query)('ticket')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, String, String]),
    __metadata("design:returntype", Promise)
], NasController.prototype, "previewFile", null);
__decorate([
    (0, common_1.Get)('files/:id/stream'),
    (0, auth_decorators_1.Public)(),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Param)('id')),
    __param(3, (0, common_1.Query)('ticket')),
    __param(4, (0, common_1.Query)('quality')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, String, String, String]),
    __metadata("design:returntype", Promise)
], NasController.prototype, "mediaStream", null);
__decorate([
    (0, common_1.Delete)('files/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "trashFile", null);
__decorate([
    (0, common_1.Get)('trash'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "trash", null);
__decorate([
    (0, common_1.Post)('trash/:id/restore'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "restoreTrash", null);
__decorate([
    (0, common_1.Delete)('trash/:id'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "permanentlyDeleteTrash", null);
__decorate([
    (0, common_1.Delete)('trash'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "emptyTrash", null);
__decorate([
    (0, common_1.Get)('favorites'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "favorites", null);
__decorate([
    (0, common_1.Post)('files/:id/favorite'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "addFavorite", null);
__decorate([
    (0, common_1.Delete)('files/:id/favorite'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "removeFavorite", null);
__decorate([
    (0, common_1.Get)('public/shares/:token'),
    (0, auth_decorators_1.Public)(),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "publicShareMetadata", null);
__decorate([
    (0, common_1.Get)('public/shares/:token/download'),
    (0, auth_decorators_1.Public)(),
    __param(0, (0, common_1.Param)('token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "publicShareDownload", null);
__decorate([
    (0, common_1.Get)('audit'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], NasController.prototype, "audit", null);
exports.NasController = NasController = __decorate([
    (0, common_1.Controller)(),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER, auth_types_1.Role.TEMPORARY_USER),
    __metadata("design:paramtypes", [nas_service_1.NasService,
        auth_service_1.AuthService,
        jwt_1.JwtService])
], NasController);
//# sourceMappingURL=nas.controller.js.map