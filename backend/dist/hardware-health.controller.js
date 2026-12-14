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
exports.HardwareHealthController = void 0;
const common_1 = require("@nestjs/common");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const hardware_health_service_1 = require("./hardware-health.service");
let HardwareHealthController = class HardwareHealthController {
    hardwareHealth;
    constructor(hardwareHealth) {
        this.hardwareHealth = hardwareHealth;
    }
    health() {
        return this.hardwareHealth.health();
    }
    safeShutdown(request) {
        return this.hardwareHealth.safePowerAction(this.user(request), 'shutdown');
    }
    safeReboot(request) {
        return this.hardwareHealth.safePowerAction(this.user(request), 'reboot');
    }
    safeEject(request) {
        return this.hardwareHealth.safePowerAction(this.user(request), 'unmount');
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.HardwareHealthController = HardwareHealthController;
__decorate([
    (0, common_1.Get)('health'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], HardwareHealthController.prototype, "health", null);
__decorate([
    (0, common_1.Post)('safe-shutdown'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], HardwareHealthController.prototype, "safeShutdown", null);
__decorate([
    (0, common_1.Post)('safe-reboot'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], HardwareHealthController.prototype, "safeReboot", null);
__decorate([
    (0, common_1.Post)('safe-eject'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], HardwareHealthController.prototype, "safeEject", null);
exports.HardwareHealthController = HardwareHealthController = __decorate([
    (0, common_1.Controller)('hardware'),
    __metadata("design:paramtypes", [hardware_health_service_1.HardwareHealthService])
], HardwareHealthController);
//# sourceMappingURL=hardware-health.controller.js.map