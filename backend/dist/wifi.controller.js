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
exports.WifiController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const onboarding_service_1 = require("./onboarding.service");
const wifi_service_1 = require("./wifi.service");
class SetupScanWifiDto {
    claimCode;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], SetupScanWifiDto.prototype, "claimCode", void 0);
class SetupConnectWifiDto {
    claimCode;
    ssid;
    password;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], SetupConnectWifiDto.prototype, "claimCode", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], SetupConnectWifiDto.prototype, "ssid", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(63),
    __metadata("design:type", String)
], SetupConnectWifiDto.prototype, "password", void 0);
class AdminConnectWifiDto {
    ssid;
    password;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], AdminConnectWifiDto.prototype, "ssid", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(63),
    __metadata("design:type", String)
], AdminConnectWifiDto.prototype, "password", void 0);
let WifiController = class WifiController {
    wifiService;
    onboarding;
    constructor(wifiService, onboarding) {
        this.wifiService = wifiService;
        this.onboarding = onboarding;
    }
    setupInfo() {
        return this.wifiService.setupInfo();
    }
    setupScan(body) {
        this.onboarding.assertValidSetupClaimCode(body.claimCode);
        return this.wifiService.scanNetworks();
    }
    setupConnect(body) {
        this.onboarding.assertValidSetupClaimCode(body.claimCode);
        return this.wifiService.connectToWifi('factory-setup', body.ssid, body.password);
    }
    status() {
        return this.wifiService.status();
    }
    scan() {
        return this.wifiService.scanNetworks();
    }
    saved() {
        return this.wifiService.listSavedProfiles();
    }
    connect(body, request) {
        const actor = this.user(request);
        return this.wifiService.connectToWifi(actor.id, body.ssid, body.password);
    }
    forget(name, request) {
        const actor = this.user(request);
        return this.wifiService.forgetSavedProfile(actor.id, name);
    }
    startHotspot(request) {
        const actor = this.user(request);
        return this.wifiService.startSetupHotspot(actor.id);
    }
    stopHotspot(request) {
        const actor = this.user(request);
        return this.wifiService.stopSetupHotspot(actor.id);
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.WifiController = WifiController;
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Get)('setup/info'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "setupInfo", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('setup/scan'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SetupScanWifiDto]),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "setupScan", null);
__decorate([
    (0, auth_decorators_1.Public)(),
    (0, common_1.Post)('setup/connect'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SetupConnectWifiDto]),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "setupConnect", null);
__decorate([
    (0, common_1.Get)('status'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "status", null);
__decorate([
    (0, common_1.Get)('scan'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "scan", null);
__decorate([
    (0, common_1.Get)('saved'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "saved", null);
__decorate([
    (0, common_1.Post)('connect'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [AdminConnectWifiDto, Object]),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "connect", null);
__decorate([
    (0, common_1.Delete)('saved/:name'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('name')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "forget", null);
__decorate([
    (0, common_1.Post)('hotspot/start'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "startHotspot", null);
__decorate([
    (0, common_1.Post)('hotspot/stop'),
    (0, common_1.HttpCode)(200),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], WifiController.prototype, "stopHotspot", null);
exports.WifiController = WifiController = __decorate([
    (0, common_1.Controller)('wifi'),
    __metadata("design:paramtypes", [wifi_service_1.WifiService,
        onboarding_service_1.OnboardingService])
], WifiController);
//# sourceMappingURL=wifi.controller.js.map