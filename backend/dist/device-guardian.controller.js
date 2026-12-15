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
exports.DeviceGuardianController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const device_guardian_service_1 = require("./device-guardian.service");
class PairingRegisterDto {
    challengeId;
    deviceName;
    deviceType;
    publicKeyPem;
    signatureBase64;
    username;
    password;
    mfaCode;
    setupPassword;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "challengeId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "deviceName", void 0);
__decorate([
    (0, class_validator_1.IsIn)(['ios', 'android', 'web', 'desktop', 'other']),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "deviceType", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(40),
    (0, class_validator_1.MaxLength)(1024),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "publicKeyPem", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(32),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "signatureBase64", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "username", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "mfaCode", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(256),
    __metadata("design:type", String)
], PairingRegisterDto.prototype, "setupPassword", void 0);
class AuthChallengeDto {
    deviceId;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], AuthChallengeDto.prototype, "deviceId", void 0);
class AuthTokenDto {
    deviceId;
    challengeId;
    signatureBase64;
    mfaCode;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], AuthTokenDto.prototype, "deviceId", void 0);
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], AuthTokenDto.prototype, "challengeId", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(32),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], AuthTokenDto.prototype, "signatureBase64", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], AuthTokenDto.prototype, "mfaCode", void 0);
class DevicePermissionsDto {
    canAccessFiles;
    canUpload;
    canShare;
    canAdmin;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], DevicePermissionsDto.prototype, "canAccessFiles", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], DevicePermissionsDto.prototype, "canUpload", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], DevicePermissionsDto.prototype, "canShare", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], DevicePermissionsDto.prototype, "canAdmin", void 0);
class ApproveDeviceDto {
    permissions;
    expiresAt;
    durationHours;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => DevicePermissionsDto),
    __metadata("design:type", DevicePermissionsDto)
], ApproveDeviceDto.prototype, "permissions", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", Object)
], ApproveDeviceDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(8760),
    __metadata("design:type", Number)
], ApproveDeviceDto.prototype, "durationHours", void 0);
class UpdateDeviceDto {
    deviceName;
    permissions;
    expiresAt;
    durationHours;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], UpdateDeviceDto.prototype, "deviceName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => DevicePermissionsDto),
    __metadata("design:type", DevicePermissionsDto)
], UpdateDeviceDto.prototype, "permissions", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", Object)
], UpdateDeviceDto.prototype, "expiresAt", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(8760),
    __metadata("design:type", Number)
], UpdateDeviceDto.prototype, "durationHours", void 0);
class AppLockDto {
    locked;
    reason;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AppLockDto.prototype, "locked", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(180),
    __metadata("design:type", String)
], AppLockDto.prototype, "reason", void 0);
class ClearGuardianNotificationsDto {
    mode;
}
__decorate([
    (0, class_validator_1.IsIn)(['read', 'all']),
    __metadata("design:type", String)
], ClearGuardianNotificationsDto.prototype, "mode", void 0);
let DeviceGuardianController = class DeviceGuardianController {
    guardian;
    constructor(guardian) {
        this.guardian = guardian;
    }
    pairingChallenge(request) {
        return this.guardian.createPairingChallenge(request.ip ?? 'unknown');
    }
    registerDevice(body, request) {
        return this.guardian.registerDeviceWithChallenge(body, request.ip ?? 'unknown', request.get('user-agent') ?? 'MyNAS Companion');
    }
    authChallenge(body, request) {
        return this.guardian.createAuthChallenge(body.deviceId, request.ip ?? 'unknown');
    }
    authToken(body, request) {
        return this.guardian.authenticateDeviceWithChallenge(body, request.ip ?? 'unknown', request.get('user-agent') ?? 'Approved Device');
    }
    overview(request) {
        return this.guardian.overview(this.actor(request));
    }
    devices(request) {
        return this.guardian.listDevices(this.actor(request));
    }
    approve(id, body, request) {
        return this.guardian.approveDevice(this.actor(request), id, body, request.ip ?? 'unknown');
    }
    reject(id, request) {
        return this.guardian.rejectDevice(this.actor(request), id, request.ip ?? 'unknown');
    }
    revoke(id, request) {
        return this.guardian.revokeDevice(this.actor(request), id, request.ip ?? 'unknown');
    }
    update(id, body, request) {
        return this.guardian.updateDevice(this.actor(request), id, body, request.ip ?? 'unknown');
    }
    terminateSessions(id, request) {
        return this.guardian.terminateDeviceSessions(this.actor(request), id, request.ip ?? 'unknown');
    }
    network() {
        return this.guardian.inspectNetworkSecurity();
    }
    storage() {
        return this.guardian.inspectStorageSecurity();
    }
    events(limit) {
        return {
            chain: this.guardian.verifyGuardianEventChain(),
            events: this.guardian.listEvents(limit ? Number(limit) : 100),
        };
    }
    notifications(limit) {
        return this.guardian.listNotifications(limit ? Number(limit) : 100);
    }
    ackNotification(id, request) {
        return this.guardian.acknowledgeNotification(this.actor(request), id);
    }
    ackAll() {
        return this.guardian.acknowledgeAllNotifications();
    }
    clearNotifications(body) {
        return this.guardian.clearNotifications(body.mode);
    }
    removeNotification(id) {
        return this.guardian.removeNotification(id);
    }
    appLock(body, request) {
        return this.guardian.setAppLock(this.actor(request), body.locked, body.reason, request.ip ?? 'unknown');
    }
    exportLogs(request, response) {
        const bundle = this.guardian.exportSanitizedLogs(this.actor(request));
        const dateStamp = new Date().toISOString().slice(0, 10);
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Content-Disposition', `attachment; filename="mynas-security-logs-${dateStamp}.json"`);
        response.send(JSON.stringify(bundle, null, 2));
    }
    actor(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.DeviceGuardianController = DeviceGuardianController;
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('pairing/challenge'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "pairingChallenge", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('pairing/register'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [PairingRegisterDto, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "registerDevice", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('auth/challenge'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [AuthChallengeDto, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "authChallenge", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('auth/token'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [AuthTokenDto, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "authToken", null);
__decorate([
    (0, common_1.Get)('overview'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "overview", null);
__decorate([
    (0, common_1.Get)('devices'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "devices", null);
__decorate([
    (0, common_1.Post)('devices/:id/approve'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, ApproveDeviceDto, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "approve", null);
__decorate([
    (0, common_1.Post)('devices/:id/reject'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "reject", null);
__decorate([
    (0, common_1.Post)('devices/:id/revoke'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "revoke", null);
__decorate([
    (0, common_1.Patch)('devices/:id'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, UpdateDeviceDto, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "update", null);
__decorate([
    (0, common_1.Post)('devices/:id/terminate-sessions'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "terminateSessions", null);
__decorate([
    (0, common_1.Get)('network'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "network", null);
__decorate([
    (0, common_1.Get)('storage'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "storage", null);
__decorate([
    (0, common_1.Get)('events'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "events", null);
__decorate([
    (0, common_1.Get)('notifications'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "notifications", null);
__decorate([
    (0, common_1.Post)('notifications/:id/ack'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "ackNotification", null);
__decorate([
    (0, common_1.Post)('notifications/ack-all'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "ackAll", null);
__decorate([
    (0, common_1.Post)('notifications/clear'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ClearGuardianNotificationsDto]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "clearNotifications", null);
__decorate([
    (0, common_1.Delete)('notifications/:id'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "removeNotification", null);
__decorate([
    (0, common_1.Post)('app-lock'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [AppLockDto, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "appLock", null);
__decorate([
    (0, common_1.Get)('export-logs'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], DeviceGuardianController.prototype, "exportLogs", null);
exports.DeviceGuardianController = DeviceGuardianController = __decorate([
    (0, common_1.Controller)('guardian'),
    __metadata("design:paramtypes", [device_guardian_service_1.DeviceGuardianService])
], DeviceGuardianController);
//# sourceMappingURL=device-guardian.controller.js.map