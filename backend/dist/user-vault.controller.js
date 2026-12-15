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
class IdsPinDto {
    pin;
    currentPin;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4,6}$/),
    __metadata("design:type", String)
], IdsPinDto.prototype, "pin", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4,6}$/),
    __metadata("design:type", String)
], IdsPinDto.prototype, "currentPin", void 0);
class ResetIdsPinDto {
    newPin;
    accountPassword;
    otpChallengeId;
    otpCode;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4,6}$/),
    __metadata("design:type", String)
], ResetIdsPinDto.prototype, "newPin", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ResetIdsPinDto.prototype, "accountPassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], ResetIdsPinDto.prototype, "otpChallengeId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{6}$/),
    __metadata("design:type", String)
], ResetIdsPinDto.prototype, "otpCode", void 0);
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
    recoveryInfo(request) {
        const actor = this.user(request);
        const pub = this.userVault.getPublicStatus(actor.id, actor.username);
        return {
            username: actor.username,
            vaultConfigured: pub.initialized,
            vaultEnabled: pub.enabled,
            encryptionType: 'Server-side per-user AES-256-GCM at-rest vault (NOT client-side end-to-end encryption)',
            visibleMetadataNote: 'Folder structure, file names, MIME types, sizes, and thumbnails remain visible to the local NAS service for gallery previews and search.',
            vendorKeyAccess: 'None — the company has zero master decryption key and cannot access your files or vault password.',
            offlineRecoveryInstructions: [
                '1. Connect the external HDD/SSD to any Windows, Mac, or Linux computer.',
                '2. Open OPEN_MY_FILES_OFFLINE.html in the root of your drive using any modern browser (works 100% offline).',
                '3. Select your personal folder and enter your personal Vault Password to decrypt .mynasenc files locally in the browser.',
                '4. Store a written copy of your Vault Password and Account Recovery Codes in a safe physical location separate from the NAS.',
            ],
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
            const ok = await this.authService.verifyUserPassword(actor.id, body.accountPassword, request.ip ?? 'vault-change', 'vault-password-change');
            if (!ok)
                throw new common_1.UnauthorizedException('Account password is incorrect');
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
    pinStatus(request) {
        return this.userVault.getIdsPinStatus(this.user(request).id);
    }
    setPin(body, request) {
        return this.userVault.setIdsPin(this.user(request).id, body.pin, body.currentPin);
    }
    verifyPin(body, request) {
        const valid = this.userVault.verifyIdsPin(this.user(request).id, body.pin);
        if (!valid)
            throw new common_1.UnauthorizedException('Incorrect Private IDs Vault PIN');
        return { unlocked: true };
    }
    requestPinResetOtp(request) {
        const actor = this.user(request);
        return this.authService.requestOtp(actor.username, 'PIN_RESET', request.ip ?? 'unknown');
    }
    async resetPin(body, request) {
        const actor = this.user(request);
        const ip = request.ip ?? 'unknown';
        let verified = false;
        if (body.accountPassword) {
            verified = await this.authService.verifyUserPassword(actor.id, body.accountPassword, ip, 'ids-pin-reset');
            if (!verified)
                throw new common_1.UnauthorizedException('Account password is incorrect');
        }
        else if (body.otpChallengeId && body.otpCode) {
            verified = this.authService.verifyPinResetOtp(actor.id, body.otpChallengeId, body.otpCode, ip);
        }
        else {
            throw new common_1.BadRequestException('Provide either your MyNAS account password or a 6-digit OTP to reset your Vault PIN');
        }
        if (!verified)
            throw new common_1.UnauthorizedException('Verification failed');
        return { ...this.userVault.setIdsPin(actor.id, body.newPin, undefined, true), reset: true };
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
    (0, common_1.Get)('recovery-info'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "recoveryInfo", null);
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
__decorate([
    (0, common_1.Get)('pin/status'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "pinStatus", null);
__decorate([
    (0, common_1.Post)('pin/set'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [IdsPinDto, Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "setPin", null);
__decorate([
    (0, common_1.Post)('pin/verify'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [IdsPinDto, Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "verifyPin", null);
__decorate([
    (0, common_1.Post)('pin/reset-otp'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], UserVaultController.prototype, "requestPinResetOtp", null);
__decorate([
    (0, common_1.Post)('pin/reset'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ResetIdsPinDto, Object]),
    __metadata("design:returntype", Promise)
], UserVaultController.prototype, "resetPin", null);
exports.UserVaultController = UserVaultController = __decorate([
    (0, common_1.Controller)('vault'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER, auth_types_1.Role.TEMPORARY_USER),
    __metadata("design:paramtypes", [user_vault_service_1.UserVaultService,
        nas_service_1.NasService,
        auth_service_1.AuthService])
], UserVaultController);
//# sourceMappingURL=user-vault.controller.js.map