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
exports.UsersController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const family_storage_service_1 = require("./family-storage.service");
const nas_service_1 = require("./nas.service");
class UserPermissionsDto {
    canCreateTempUsers;
    canManageOwnTempUsers;
    canCreateShares;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UserPermissionsDto.prototype, "canCreateTempUsers", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UserPermissionsDto.prototype, "canManageOwnTempUsers", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UserPermissionsDto.prototype, "canCreateShares", void 0);
class CreateUserDto {
    username;
    displayName;
    email;
    phone;
    password;
    role;
    expiresAt;
    durationHours;
    quotaBytes;
    enabled;
    passwordSetupRequired;
    permissions;
    sharedFolderIds;
    sharedFileIds;
    sharePermission;
    allowUpload;
    folderEncryptionEnabled;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/),
    __metadata("design:type", String)
], CreateUserDto.prototype, "username", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], CreateUserDto.prototype, "displayName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], CreateUserDto.prototype, "email", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], CreateUserDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], CreateUserDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsEnum)(auth_types_1.Role),
    __metadata("design:type", String)
], CreateUserDto.prototype, "role", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], CreateUserDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(720),
    __metadata("design:type", Number)
], CreateUserDto.prototype, "durationHours", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateUserDto.prototype, "quotaBytes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateUserDto.prototype, "enabled", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateUserDto.prototype, "passwordSetupRequired", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => UserPermissionsDto),
    __metadata("design:type", UserPermissionsDto)
], CreateUserDto.prototype, "permissions", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], CreateUserDto.prototype, "sharedFolderIds", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], CreateUserDto.prototype, "sharedFileIds", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['VIEW', 'DOWNLOAD']),
    __metadata("design:type", String)
], CreateUserDto.prototype, "sharePermission", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateUserDto.prototype, "allowUpload", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateUserDto.prototype, "folderEncryptionEnabled", void 0);
class CreateDelegatedTempUserDto {
    username;
    displayName;
    email;
    phone;
    password;
    expiresAt;
    durationHours;
    sharedFolderIds;
    sharedFileIds;
    sharePermission;
    allowUpload;
    folderEncryptionEnabled;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "username", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "displayName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "email", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(168),
    __metadata("design:type", Number)
], CreateDelegatedTempUserDto.prototype, "durationHours", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], CreateDelegatedTempUserDto.prototype, "sharedFolderIds", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], CreateDelegatedTempUserDto.prototype, "sharedFileIds", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['VIEW', 'DOWNLOAD']),
    __metadata("design:type", String)
], CreateDelegatedTempUserDto.prototype, "sharePermission", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateDelegatedTempUserDto.prototype, "allowUpload", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateDelegatedTempUserDto.prototype, "folderEncryptionEnabled", void 0);
class UpdateUserDto {
    username;
    displayName;
    email;
    phone;
    password;
    role;
    expiresAt;
    enabled;
    permissions;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "username", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "displayName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "email", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "phone", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(auth_types_1.Role),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "role", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], UpdateUserDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdateUserDto.prototype, "enabled", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => UserPermissionsDto),
    __metadata("design:type", UserPermissionsDto)
], UpdateUserDto.prototype, "permissions", void 0);
class ResetPasswordDto {
    temporaryPassword;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ResetPasswordDto.prototype, "temporaryPassword", void 0);
class ExtendTempUserDto {
    expiresAt;
    durationHours;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], ExtendTempUserDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(720),
    __metadata("design:type", Number)
], ExtendTempUserDto.prototype, "durationHours", void 0);
class PromoteAdminDto {
    transferOwnership;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PromoteAdminDto.prototype, "transferOwnership", void 0);
let UsersController = class UsersController {
    authService;
    familyStorage;
    nasService;
    constructor(authService, familyStorage, nasService) {
        this.authService = authService;
        this.familyStorage = familyStorage;
        this.nasService = nasService;
    }
    list() {
        return this.authService.listUsers().map((u) => ({
            ...u,
            sharedItems: u.role === auth_types_1.Role.TEMPORARY_USER ? this.nasService.listSharedItemsForRecipient(u.id) : [],
        }));
    }
    listManaged(request) {
        return this.authService.listManagedUsers(this.user(request)).map((u) => ({
            ...u,
            sharedItems: u.role === auth_types_1.Role.TEMPORARY_USER ? this.nasService.listSharedItemsForRecipient(u.id) : [],
        }));
    }
    async create(body, request) {
        const actor = this.user(request);
        if (body.quotaBytes !== undefined) {
            this.familyStorage.assertQuotaAvailableForNewUser(body.quotaBytes);
        }
        const expiresAt = body.role === auth_types_1.Role.TEMPORARY_USER
            ? this.resolveTempExpiry(body.expiresAt, body.durationHours)
            : undefined;
        if (body.role !== auth_types_1.Role.TEMPORARY_USER && (body.expiresAt || body.durationHours)) {
            throw new common_1.BadRequestException('Permanent users and administrators cannot have an expiry timeline');
        }
        if (body.role === auth_types_1.Role.TEMPORARY_USER) {
            this.nasService.assertOwnsFolders(actor, body.sharedFolderIds);
        }
        const created = await this.authService.createUser({ ...body, expiresAt }, actor.id, request.ip ?? 'unknown', actor.username);
        this.familyStorage.provisionUser(created);
        if (body.quotaBytes !== undefined) {
            this.familyStorage.setQuota(actor.id, created.id, body.quotaBytes);
        }
        if (created.role === auth_types_1.Role.TEMPORARY_USER && expiresAt) {
            this.applyTemporaryShares(actor, created.id, expiresAt, body);
        }
        return {
            ...created,
            usage: this.familyStorage.usage(created.id),
            sharedItems: created.role === auth_types_1.Role.TEMPORARY_USER ? this.nasService.listSharedItemsForRecipient(created.id) : [],
        };
    }
    async createTemporary(body, request) {
        const actor = this.user(request);
        const expiresAt = this.resolveTempExpiry(body.expiresAt, body.durationHours);
        this.nasService.assertOwnsFolders(actor, body.sharedFolderIds);
        const created = await this.authService.createDelegatedTempUser(actor, { ...body, expiresAt }, request.ip ?? 'unknown');
        this.familyStorage.provisionUser(created);
        this.applyTemporaryShares(actor, created.id, expiresAt, body);
        return {
            ...created,
            sharedItems: this.nasService.listSharedItemsForRecipient(created.id),
        };
    }
    async promoteToAdmin(id, body, request) {
        const actor = this.user(request);
        const target = this.authService.getUser(id);
        if (target.role === auth_types_1.Role.TEMPORARY_USER) {
            throw new common_1.BadRequestException('Temporary users cannot be promoted to administrator');
        }
        const promoted = await this.authService.updateUser(id, { role: auth_types_1.Role.ADMIN }, actor.id, request.ip ?? 'unknown');
        if (body.transferOwnership && actor.id !== id) {
            await this.authService.updateUser(actor.id, { role: auth_types_1.Role.FAMILY_USER }, actor.id, request.ip ?? 'unknown');
        }
        return promoted;
    }
    extendTemporary(id, body, request) {
        const expiresAt = this.resolveTempExpiry(body.expiresAt, body.durationHours);
        return this.authService.extendTemporaryUser(this.user(request), id, expiresAt, request.ip ?? 'unknown');
    }
    revokeTemporary(id, request) {
        return this.authService.revokeTemporaryUser(this.user(request), id, request.ip ?? 'unknown');
    }
    update(id, body, request) {
        return this.authService.updateUser(id, body, this.user(request).id, request.ip ?? 'unknown');
    }
    disable(id, request) {
        return this.authService.disableUser(id, this.user(request).id, request.ip ?? 'unknown');
    }
    enable(id, request) {
        return this.authService.enableUser(id, this.user(request).id, request.ip ?? 'unknown');
    }
    resetPassword(id, body, request) {
        return this.authService.resetUserPassword(id, body.temporaryPassword, this.user(request).id, request.ip ?? 'unknown');
    }
    remove(id, request) {
        this.authService.deleteUser(id, this.user(request).id, request.ip ?? 'unknown');
    }
    resolveTempExpiry(expiresAt, durationHours) {
        if (durationHours !== undefined) {
            return new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
        }
        if (expiresAt)
            return expiresAt;
        throw new common_1.BadRequestException('Select a duration (24h–7 days) or expiry date for temporary users');
    }
    applyTemporaryShares(actor, recipientId, expiresAt, body) {
        const canDownload = (body.sharePermission ?? 'DOWNLOAD') === 'DOWNLOAD';
        const canUpload = Boolean(body.allowUpload);
        for (const folderId of body.sharedFolderIds ?? []) {
            try {
                this.nasService.grantFolderPermission(actor, folderId, recipientId, canDownload, canUpload, expiresAt);
            }
            catch {
            }
        }
        for (const fileId of body.sharedFileIds ?? []) {
            try {
                this.nasService.createFamilyShare(actor, fileId, recipientId, body.sharePermission ?? 'DOWNLOAD', expiresAt);
            }
            catch {
            }
        }
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.UsersController = UsersController;
__decorate([
    (0, common_1.Get)(),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "list", null);
__decorate([
    (0, common_1.Get)('managed'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "listManaged", null);
__decorate([
    (0, common_1.Post)(),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [CreateUserDto, Object]),
    __metadata("design:returntype", Promise)
], UsersController.prototype, "create", null);
__decorate([
    (0, common_1.Post)('temporary'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [CreateDelegatedTempUserDto, Object]),
    __metadata("design:returntype", Promise)
], UsersController.prototype, "createTemporary", null);
__decorate([
    (0, common_1.Post)(':id/make-admin'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, PromoteAdminDto, Object]),
    __metadata("design:returntype", Promise)
], UsersController.prototype, "promoteToAdmin", null);
__decorate([
    (0, common_1.Post)(':id/extend'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, ExtendTempUserDto, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "extendTemporary", null);
__decorate([
    (0, common_1.Post)(':id/revoke'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "revokeTemporary", null);
__decorate([
    (0, common_1.Patch)(':id'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, UpdateUserDto, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "update", null);
__decorate([
    (0, common_1.Post)(':id/disable'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "disable", null);
__decorate([
    (0, common_1.Post)(':id/enable'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "enable", null);
__decorate([
    (0, common_1.Post)(':id/reset-password'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, ResetPasswordDto, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "resetPassword", null);
__decorate([
    (0, common_1.Delete)(':id'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], UsersController.prototype, "remove", null);
exports.UsersController = UsersController = __decorate([
    (0, common_1.Controller)('users'),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        family_storage_service_1.FamilyStorageService,
        nas_service_1.NasService])
], UsersController);
//# sourceMappingURL=users.controller.js.map