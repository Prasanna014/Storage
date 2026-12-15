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
exports.AuthController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const device_guardian_service_1 = require("./device-guardian.service");
class LoginDto {
    username;
    password;
    mfaCode;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], LoginDto.prototype, "username", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], LoginDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], LoginDto.prototype, "mfaCode", void 0);
class RefreshTokenDto {
    refreshToken;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(24),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], RefreshTokenDto.prototype, "refreshToken", void 0);
class MfaEnableDto {
    code;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{6}$/),
    __metadata("design:type", String)
], MfaEnableDto.prototype, "code", void 0);
class MfaDisableDto {
    currentPassword;
    code;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], MfaDisableDto.prototype, "currentPassword", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(6),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], MfaDisableDto.prototype, "code", void 0);
class RecoveryCodePasswordResetDto {
    username;
    recoveryCode;
    newPassword;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], RecoveryCodePasswordResetDto.prototype, "username", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(8),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], RecoveryCodePasswordResetDto.prototype, "recoveryCode", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], RecoveryCodePasswordResetDto.prototype, "newPassword", void 0);
class OtpRequestDto {
    identifier;
    purpose;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], OtpRequestDto.prototype, "identifier", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['LOGIN', 'PASSWORD_RESET']),
    __metadata("design:type", String)
], OtpRequestDto.prototype, "purpose", void 0);
class OtpVerifyDto {
    challengeId;
    code;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], OtpVerifyDto.prototype, "challengeId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{6}$/),
    __metadata("design:type", String)
], OtpVerifyDto.prototype, "code", void 0);
class PasswordResetConfirmDto extends OtpVerifyDto {
    newPassword;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], PasswordResetConfirmDto.prototype, "newPassword", void 0);
class PasswordSetupDto {
    password;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], PasswordSetupDto.prototype, "password", void 0);
class PasswordChangeDto {
    currentPassword;
    newPassword;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], PasswordChangeDto.prototype, "currentPassword", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(12),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], PasswordChangeDto.prototype, "newPassword", void 0);
class ProfileUpdateDto {
    displayName;
    email;
    phone;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], ProfileUpdateDto.prototype, "displayName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], ProfileUpdateDto.prototype, "email", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], ProfileUpdateDto.prototype, "phone", void 0);
class DeviceTrustDto {
    trusted;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], DeviceTrustDto.prototype, "trusted", void 0);
let AuthController = class AuthController {
    authService;
    deviceGuardian;
    constructor(authService, deviceGuardian) {
        this.authService = authService;
        this.deviceGuardian = deviceGuardian;
    }
    login(credentials, request) {
        return this.authService.login(credentials.username, credentials.password, request.ip ?? 'unknown', request.get('user-agent') ?? 'Unknown Device', credentials.mfaCode);
    }
    refresh(body, request) {
        return this.authService.rotateRefreshToken(body.refreshToken, request.ip ?? 'unknown', request.get('user-agent') ?? 'Unknown Device', (deviceId, userId, ip) => this.deviceGuardian?.assertDeviceStillApprovedForRefresh(deviceId, userId, ip));
    }
    requestOtp(body, request) {
        return this.authService.requestOtp(body.identifier, body.purpose ?? 'LOGIN', request.ip ?? 'unknown');
    }
    verifyOtp(body, request) {
        return this.authService.verifyOtpLogin(body.challengeId, body.code, request.ip ?? 'unknown', request.get('user-agent') ?? 'Unknown Device');
    }
    requestPasswordReset(body, request) {
        return this.authService.requestOtp(body.identifier, 'PASSWORD_RESET', request.ip ?? 'unknown');
    }
    async confirmPasswordReset(body, request) {
        await this.authService.confirmPasswordResetWithOtp(body.challengeId, body.code, body.newPassword, request.ip ?? 'unknown');
    }
    resetWithRecoveryCode(body, request) {
        return this.authService.resetOwnerPasswordWithRecoveryCode(body.username, body.recoveryCode, body.newPassword, request.ip ?? 'unknown');
    }
    logout(request) {
        if (!request.user || !request.token)
            throw new common_1.UnauthorizedException('Session is invalid');
        this.authService.logout(request.token.jti, request.token.exp, request.user.id, request.ip ?? 'unknown');
    }
    me(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
    updateProfile(body, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.updateProfile(request.user.id, body, request.ip ?? 'unknown');
    }
    async completePasswordSetup(body, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        await this.authService.completePasswordSetup(request.user.id, body.password, request.ip ?? 'unknown');
    }
    async changePassword(body, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        await this.authService.changePassword(request.user.id, body.currentPassword, body.newPassword, request.ip ?? 'unknown');
    }
    mySessions(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.listActiveSessions(request.user, false).map((s) => ({
            ...s,
            current: s.jti === request.token?.jti,
        }));
    }
    allSessions(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.listActiveSessions(request.user, true).map((s) => ({
            ...s,
            current: s.jti === request.token?.jti,
        }));
    }
    terminateSession(jti, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.terminateSession(request.user, jti, request.ip ?? 'unknown');
    }
    devices(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.listDevices(request.user, request.user.role === auth_types_1.Role.ADMIN);
    }
    trustDevice(id, body, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.setDeviceTrust(request.user, id, body.trusted, request.ip ?? 'unknown');
    }
    removeDevice(id, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        this.authService.removeDevice(request.user, id, request.ip ?? 'unknown');
    }
    mfaStatus(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.getMfaStatus(request.user.id);
    }
    mfaSetup(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.setupMfa(request.user.id, request.ip ?? 'unknown');
    }
    mfaEnable(body, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.enableMfa(request.user.id, body.code, request.ip ?? 'unknown');
    }
    mfaDisable(body, request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.disableMfa(request.user.id, body.currentPassword, body.code, request.ip ?? 'unknown');
    }
    recoveryCodesStatus(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.getOwnerRecoveryCodesStatus(request.user.id);
    }
    generateRecoveryCodes(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.generateOwnerRecoveryCodes(request.user.id, request.ip ?? 'unknown', 'owner_manual_or_initial');
    }
    acknowledgeRecoveryCodes(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return this.authService.acknowledgeOwnerRecoveryCodes(request.user.id, request.ip ?? 'unknown');
    }
};
exports.AuthController = AuthController;
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('login'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [LoginDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "login", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('refresh'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [RefreshTokenDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "refresh", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('otp/request'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [OtpRequestDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "requestOtp", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('otp/verify'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [OtpVerifyDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "verifyOtp", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('password/reset-request'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [OtpRequestDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "requestPasswordReset", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('password/reset-confirm'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [PasswordResetConfirmDto, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "confirmPasswordReset", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('password/reset-recovery'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [RecoveryCodePasswordResetDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "resetWithRecoveryCode", null);
__decorate([
    (0, common_1.Post)('logout'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "logout", null);
__decorate([
    (0, common_1.Get)('me'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "me", null);
__decorate([
    (0, common_1.Patch)('profile'),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ProfileUpdateDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "updateProfile", null);
__decorate([
    (0, common_1.Post)('password/setup'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [PasswordSetupDto, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "completePasswordSetup", null);
__decorate([
    (0, common_1.Post)('password/change'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [PasswordChangeDto, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "changePassword", null);
__decorate([
    (0, common_1.Get)('sessions'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "mySessions", null);
__decorate([
    (0, common_1.Get)('sessions/all'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "allSessions", null);
__decorate([
    (0, common_1.Delete)('sessions/:jti'),
    __param(0, (0, common_1.Param)('jti')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "terminateSession", null);
__decorate([
    (0, common_1.Get)('devices'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "devices", null);
__decorate([
    (0, common_1.Post)('devices/:id/trust'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, DeviceTrustDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "trustDevice", null);
__decorate([
    (0, common_1.Delete)('devices/:id'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "removeDevice", null);
__decorate([
    (0, common_1.Get)('mfa/status'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "mfaStatus", null);
__decorate([
    (0, common_1.Post)('mfa/setup'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "mfaSetup", null);
__decorate([
    (0, common_1.Post)('mfa/enable'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [MfaEnableDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "mfaEnable", null);
__decorate([
    (0, common_1.Post)('mfa/disable'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [MfaDisableDto, Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "mfaDisable", null);
__decorate([
    (0, common_1.Get)('recovery-codes/status'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "recoveryCodesStatus", null);
__decorate([
    (0, common_1.Post)('recovery-codes/generate'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "generateRecoveryCodes", null);
__decorate([
    (0, common_1.Post)('recovery-codes/acknowledge'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "acknowledgeRecoveryCodes", null);
exports.AuthController = AuthController = __decorate([
    (0, common_1.Controller)('auth'),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        device_guardian_service_1.DeviceGuardianService])
], AuthController);
//# sourceMappingURL=auth.controller.js.map