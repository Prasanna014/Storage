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
exports.RecoveryController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const recovery_service_1 = require("./recovery.service");
class RebuildMirrorDto {
    source;
    preview;
    confirmOverwriteNewer;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['hdd', 'pi-local']),
    __metadata("design:type", String)
], RebuildMirrorDto.prototype, "source", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], RebuildMirrorDto.prototype, "preview", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], RebuildMirrorDto.prototype, "confirmOverwriteNewer", void 0);
let RecoveryController = class RecoveryController {
    recoveryService;
    constructor(recoveryService) {
        this.recoveryService = recoveryService;
    }
    status() {
        return this.recoveryService.status();
    }
    sync(request) {
        return this.recoveryService.syncMetadataMirrors(this.user(request).id);
    }
    verify(request) {
        return this.recoveryService.verify(this.user(request));
    }
    rebuild(request, body) {
        if (body.preview) {
            return this.recoveryService.previewRebuild(body.source ?? 'hdd');
        }
        return this.recoveryService.rebuildFromMirror(this.user(request).id, body.source ?? 'hdd', {
            confirmOverwriteNewer: body.confirmOverwriteNewer,
        });
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.RecoveryController = RecoveryController;
__decorate([
    (0, common_1.Get)('status'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], RecoveryController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('sync'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], RecoveryController.prototype, "sync", null);
__decorate([
    (0, common_1.Post)('verify'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], RecoveryController.prototype, "verify", null);
__decorate([
    (0, common_1.Post)('rebuild'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, RebuildMirrorDto]),
    __metadata("design:returntype", void 0)
], RecoveryController.prototype, "rebuild", null);
exports.RecoveryController = RecoveryController = __decorate([
    (0, common_1.Controller)('recovery'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:paramtypes", [recovery_service_1.RecoveryService])
], RecoveryController);
//# sourceMappingURL=recovery.controller.js.map