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
exports.DriveLockController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const drive_lock_service_1 = require("./drive-lock.service");
class ConfigureDriveLockDto {
    driveLabel;
    password;
    savePassword;
    autoUnlockOnBoot;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], ConfigureDriveLockDto.prototype, "driveLabel", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(6),
    (0, class_validator_1.MaxLength)(256),
    __metadata("design:type", String)
], ConfigureDriveLockDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ConfigureDriveLockDto.prototype, "savePassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ConfigureDriveLockDto.prototype, "autoUnlockOnBoot", void 0);
class UnlockDriveDto {
    password;
    useSaved;
    savePassword;
    autoUnlockOnBoot;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(256),
    __metadata("design:type", String)
], UnlockDriveDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UnlockDriveDto.prototype, "useSaved", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UnlockDriveDto.prototype, "savePassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UnlockDriveDto.prototype, "autoUnlockOnBoot", void 0);
class ResetDrivePasswordDto {
    currentDrivePassword;
    adminAccountPassword;
    newPassword;
    savePassword;
    autoUnlockOnBoot;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(256),
    __metadata("design:type", String)
], ResetDrivePasswordDto.prototype, "currentDrivePassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ResetDrivePasswordDto.prototype, "adminAccountPassword", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(6),
    (0, class_validator_1.MaxLength)(256),
    __metadata("design:type", String)
], ResetDrivePasswordDto.prototype, "newPassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ResetDrivePasswordDto.prototype, "savePassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ResetDrivePasswordDto.prototype, "autoUnlockOnBoot", void 0);
class DisableDriveLockDto {
    currentDrivePassword;
    adminAccountPassword;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(256),
    __metadata("design:type", String)
], DisableDriveLockDto.prototype, "currentDrivePassword", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], DisableDriveLockDto.prototype, "adminAccountPassword", void 0);
let DriveLockController = class DriveLockController {
    driveLock;
    constructor(driveLock) {
        this.driveLock = driveLock;
    }
    status() {
        return this.driveLock.status();
    }
    configure(body, request) {
        return this.driveLock.configure(this.user(request), body);
    }
    unlock(body, request) {
        return this.driveLock.unlock(this.user(request), body);
    }
    lock(request) {
        return this.driveLock.lockNow(this.user(request));
    }
    forgetSaved(request) {
        return this.driveLock.forgetSavedPassword(this.user(request));
    }
    resetPassword(body, request) {
        return this.driveLock.resetPassword(this.user(request), body);
    }
    disable(body, request) {
        return this.driveLock.disable(this.user(request), body);
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.DriveLockController = DriveLockController;
__decorate([
    (0, common_1.Get)('status'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER, auth_types_1.Role.TEMPORARY_USER),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('configure'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ConfigureDriveLockDto, Object]),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "configure", null);
__decorate([
    (0, common_1.Post)('unlock'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UnlockDriveDto, Object]),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "unlock", null);
__decorate([
    (0, common_1.Post)('lock'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "lock", null);
__decorate([
    (0, common_1.Delete)('saved-password'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "forgetSaved", null);
__decorate([
    (0, common_1.Post)('reset-password'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ResetDrivePasswordDto, Object]),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "resetPassword", null);
__decorate([
    (0, common_1.Post)('disable'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [DisableDriveLockDto, Object]),
    __metadata("design:returntype", void 0)
], DriveLockController.prototype, "disable", null);
exports.DriveLockController = DriveLockController = __decorate([
    (0, common_1.Controller)('drive-lock'),
    __metadata("design:paramtypes", [drive_lock_service_1.DriveLockService])
], DriveLockController);
//# sourceMappingURL=drive-lock.controller.js.map