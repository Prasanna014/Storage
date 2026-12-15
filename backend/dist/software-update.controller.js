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
exports.SoftwareUpdateController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const software_update_service_1 = require("./software-update.service");
class ManifestDto {
    version;
    minCompatibleVersion;
    supportedArchitectures;
    supportedPlatforms;
    packageSha256;
    releaseNotes;
    publishedAt;
    signatureBase64;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], ManifestDto.prototype, "version", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], ManifestDto.prototype, "minCompatibleVersion", void 0);
__decorate([
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], ManifestDto.prototype, "supportedArchitectures", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], ManifestDto.prototype, "supportedPlatforms", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(64),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], ManifestDto.prototype, "packageSha256", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], ManifestDto.prototype, "releaseNotes", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(10),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], ManifestDto.prototype, "publishedAt", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(32),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], ManifestDto.prototype, "signatureBase64", void 0);
class VerifyUpdateDto {
    manifest;
    packageContentBase64;
}
__decorate([
    (0, class_validator_1.IsObject)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => ManifestDto),
    __metadata("design:type", ManifestDto)
], VerifyUpdateDto.prototype, "manifest", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    __metadata("design:type", String)
], VerifyUpdateDto.prototype, "packageContentBase64", void 0);
class ApplyUpdateDto {
    ownerApproved;
    simulateHealthCheckFailure;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApplyUpdateDto.prototype, "ownerApproved", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApplyUpdateDto.prototype, "simulateHealthCheckFailure", void 0);
class UpdatePolicyDto {
    requireOwnerApproval;
}
__decorate([
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpdatePolicyDto.prototype, "requireOwnerApproval", void 0);
let SoftwareUpdateController = class SoftwareUpdateController {
    updates;
    constructor(updates) {
        this.updates = updates;
    }
    status() {
        return this.updates.status();
    }
    policy(body, request) {
        return this.updates.setRequireOwnerApproval(this.actor(request), body.requireOwnerApproval, request.ip ?? 'unknown');
    }
    verify(body, request) {
        return this.updates.verifyAndStageUpdate(this.actor(request), body, request.ip ?? 'unknown');
    }
    apply(id, body, request) {
        return this.updates.applyStagedUpdate(this.actor(request), id, body, request.ip ?? 'unknown');
    }
    rollback(id, request) {
        return this.updates.rollbackUpdate(this.actor(request), id, request.ip ?? 'unknown');
    }
    actor(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.SoftwareUpdateController = SoftwareUpdateController;
__decorate([
    (0, common_1.Get)('status'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SoftwareUpdateController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('policy'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UpdatePolicyDto, Object]),
    __metadata("design:returntype", void 0)
], SoftwareUpdateController.prototype, "policy", null);
__decorate([
    (0, common_1.Post)('verify'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [VerifyUpdateDto, Object]),
    __metadata("design:returntype", void 0)
], SoftwareUpdateController.prototype, "verify", null);
__decorate([
    (0, common_1.Post)(':id/apply'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, ApplyUpdateDto, Object]),
    __metadata("design:returntype", void 0)
], SoftwareUpdateController.prototype, "apply", null);
__decorate([
    (0, common_1.Post)(':id/rollback'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], SoftwareUpdateController.prototype, "rollback", null);
exports.SoftwareUpdateController = SoftwareUpdateController = __decorate([
    (0, common_1.Controller)('updates'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:paramtypes", [software_update_service_1.SoftwareUpdateService])
], SoftwareUpdateController);
//# sourceMappingURL=software-update.controller.js.map