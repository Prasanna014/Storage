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
exports.UserVaultController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const nas_service_1 = require("./nas.service");
const user_vault_service_1 = require("./user-vault.service");
class EnableVaultDto {
    password;
    encryptExisting;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(6),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], EnableVaultDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], EnableVaultDto.prototype, "encryptExisting", void 0);
class ToggleVaultDto {
    enabled;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ToggleVaultDto.prototype, "enabled", void 0);
class ChangeVaultPasswordDto {
    currentVaultPassword;
    accountPassword;
    newVaultPassword;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ChangeVaultPasswordDto.prototype, "currentVaultPassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ChangeVaultPasswordDto.prototype, "accountPassword", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(6),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ChangeVaultPasswordDto.prototype, "newVaultPassword", void 0);
let UserVaultController = class UserVaultController {
    userVault;
    nasService;
    authService;
    constructor(userVault, nasService, authService) {
        this.userVault = userVault;
        this.nasService = nasService;
        this.authService = authService;
    }
    status(request) {
        const actor = this.user(request);
        const counts = this.nasService.userVaultFileCounts(actor.id);
        return {
            ...this.userVault.getPublicStatus(actor.id, actor.username),
            ...counts,
        };
    }
    enable(body, request) {
        const actor = this.user(request);
        this.userVault.enableVaultForUser(actor.id, actor.username, body.password);
        let migratedCount = 0;
        if (body.encryptExisting !== false) {
            migratedCount = this.nasService.encryptExistingUserFiles(actor).encryptedCount;
        }
        else {
            this.nasService.refreshOfflinePortableCatalog();
        }
        return {
            ...this.userVault.getPublicStatus(actor.id, actor.username),
            ...this.nasService.userVaultFileCounts(actor.id),
            migratedCount,
        };
    }
    toggle(body, request) {
        const actor = this.user(request);
        this.userVault.setVaultEnabledFlag(actor.id, body.enabled);
        return {
            ...this.userVault.getPublicStatus(actor.id, actor.username),
            ...this.nasService.userVaultFileCounts(actor.id),
        };
    }
    async changePassword(body, request) {
        const actor = this.user(request);
        if (!body.currentVaultPassword && body.accountPassword) {
            await this.authService.login(actor.username, body.accountPassword, request.ip ?? 'vault-change');
        }
        this.userVault.changeVaultPassword(actor.id, actor.username, body.newVaultPassword, body.currentVaultPassword);
        return {
            ...this.userVault.getPublicStatus(actor.id, actor.username),
            ...this.nasService.userVaultFileCounts(actor.id),
        };
    }
    encryptExisting(request) {
        const actor = this.user(request);
        const result = this.nasService.encryptExistingUserFiles(actor);
        return {
            ...result,
            status: {
                ...this.userVault.getPublicStatus(actor.id, actor.username),
                ...this.nasService.userVaultFileCounts(actor.id),
            },
        };
    }
    decryptExisting(request) {
        const actor = this.user(request);
        const result = this.nasService.decryptExistingUserFiles(actor);
        return {
            ...result,
            status: {
                ...this.userVault.getPublicStatus(actor.id, actor.username),
                ...this.nasService.userVaultFileCounts(actor.id),
            },
        };
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.UserVaultController = UserVaultController;
__decorate([
    (0, common_1.Get)('status'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('enable'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [EnableVaultDto, Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "enable", null);
__decorate([
    (0, common_1.Post)('toggle'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ToggleVaultDto, Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "toggle", null);
__decorate([
    (0, common_1.Post)('change-password'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ChangeVaultPasswordDto, Object]),
    __metadata("design:returntype", Promise)
], UserVaultController.prototype, "changePassword", null);
__decorate([
    (0, common_1.Post)('encrypt-existing'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "encryptExisting", null);
__decorate([
    (0, common_1.Post)('decrypt-existing'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "decryptExisting", null);
exports.UserVaultController = UserVaultController = __decorate([
    (0, common_1.Controller)('vault'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER, auth_types_1.Role.TEMPORARY_USER),
    __metadata("design:paramtypes", [user_vault_service_1.UserVaultService,
        nas_service_1.NasService,
        auth_service_1.AuthService])
], UserVaultController);
//# sourceMappingURL=user-vault.controller.js.map