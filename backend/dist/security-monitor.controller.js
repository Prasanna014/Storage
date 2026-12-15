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
exports.SecurityMonitorController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const security_monitor_service_1 = require("./security-monitor.service");
class UnblockIpDto {
    ipAddress;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(3),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], UnblockIpDto.prototype, "ipAddress", void 0);
class ToggleAutoProtectDto {
    enabled;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ToggleAutoProtectDto.prototype, "enabled", void 0);
let SecurityMonitorController = class SecurityMonitorController {
    monitor;
    constructor(monitor) {
        this.monitor = monitor;
    }
    status() {
        return this.monitor.status();
    }
    verifyChain() {
        return this.monitor.verifyAuditChain();
    }
    scan() {
        return this.monitor.runSweep('manual');
    }
    unblockIp(body, request) {
        return this.monitor.manualUnblockIp(this.user(request).id, body.ipAddress.trim());
    }
    toggleAutoProtect(body, request) {
        return this.monitor.setAutoProtect(this.user(request).id, body.enabled);
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.SecurityMonitorController = SecurityMonitorController;
__decorate([
    (0, common_1.Get)('status'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SecurityMonitorController.prototype, "status", null);
__decorate([
    (0, common_1.Get)('verify-chain'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SecurityMonitorController.prototype, "verifyChain", null);
__decorate([
    (0, common_1.Post)('scan'),
    (0, common_1.HttpCode)(200),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SecurityMonitorController.prototype, "scan", null);
__decorate([
    (0, common_1.Post)('unblock-ip'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UnblockIpDto, Object]),
    __metadata("design:returntype", void 0)
], SecurityMonitorController.prototype, "unblockIp", null);
__decorate([
    (0, common_1.Post)('auto-protect'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ToggleAutoProtectDto, Object]),
    __metadata("design:returntype", void 0)
], SecurityMonitorController.prototype, "toggleAutoProtect", null);
exports.SecurityMonitorController = SecurityMonitorController = __decorate([
    (0, common_1.Controller)('security/agent'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:paramtypes", [security_monitor_service_1.SecurityMonitorService])
], SecurityMonitorController);
//# sourceMappingURL=security-monitor.controller.js.map