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
class FolderPermissionDto {
    recipientUserId;
    canDownload;
    canUpload;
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
let NasController = class NasController {
    nasService;
    authService;
    constructor(nasService, authService) {
        this.nasService = nasService;
        this.authService = authService;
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
    recoveryManifest(request) {
        return this.nasService.recoveryManifest(this.user(request));
    }
    reconcileStorage(request) {
        return this.nasService.reconcileStorage(this.user(request));
    }
    createBackupJob(request, body) {
        return this.nasService.createBackupJob(this.user(request), body.name, body.retentionCount);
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
    thumbnail(request, id) {
        return new common_1.StreamableFile(this.nasService.thumbnail(this.user(request), id), { type: 'image/jpeg' });
    }
    createFolder(request, body) {
        return this.nasService.createFolder(this.user(request), body.name, body.parentId);
    }
    rootFolderChildren(request, parentId) {
        return this.nasService.listFolderChildren(this.user(request), parentId);
    }
    folderChildren(request, id) {
        return this.nasService.listFolderChildren(this.user(request), id);
    }
    grantFolderPermission(request, id, body) {
        return this.nasService.grantFolderPermission(this.user(request), id, body.recipientUserId, body.canDownload ?? false, body.canUpload ?? false, body.expiresAt);
    }
    revokeFolderPermission(request, id, userId) {
        this.nasService.revokeFolderPermission(this.user(request), id, userId);
    }
    renameFile(request, id, body) {
        return this.nasService.renameFile(this.user(request), id, body.name);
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
    mediaStream(request, response, id) {
        const media = this.nasService.mediaStream(this.user(request), id, request.headers.range);
        response.status(media.partial ? 206 : 200);
        response.setHeader('Accept-Ranges', 'bytes');
        response.setHeader('Content-Length', media.end - media.start + 1);
        if (media.partial)
            response.setHeader('Content-Range', `bytes ${media.start}-${media.end}/${media.total}`);
        response.setHeader('Content-Type', media.file.type === 'audio' ? 'audio/mpeg' : 'video/mp4');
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
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "thumbnail", null);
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
    (0, common_1.Get)('folders/:id/children'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], NasController.prototype, "folderChildren", null);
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
    (0, common_1.Get)('files/:id/stream'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, String]),
    __metadata("design:returntype", void 0)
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
    __metadata("design:paramtypes", [nas_service_1.NasService, auth_service_1.AuthService])
], NasController);
//# sourceMappingURL=nas.controller.js.map