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
exports.FamilyStorageController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const family_storage_service_1 = require("./family-storage.service");
class QuotaDto {
    limitBytes;
}
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], QuotaDto.prototype, "limitBytes", void 0);
class EqualAllocationDto {
    userIds;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayUnique)(),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], EqualAllocationDto.prototype, "userIds", void 0);
let FamilyStorageController = class FamilyStorageController {
    familyStorage;
    constructor(familyStorage) {
        this.familyStorage = familyStorage;
    }
    myUsage(request) {
        return this.familyStorage.usage(this.user(request).id);
    }
    summary() { return this.familyStorage.familySummary(); }
    allocateEqual(body, request) {
        return this.familyStorage.allocateEqual(this.user(request).id, body.userIds);
    }
    usage(id) { return this.familyStorage.usage(id); }
    setQuota(id, body, request) {
        return this.familyStorage.setQuota(this.user(request).id, id, body.limitBytes);
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.FamilyStorageController = FamilyStorageController;
__decorate([
    (0, common_1.Get)('me'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER, auth_types_1.Role.TEMPORARY_USER),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], FamilyStorageController.prototype, "myUsage", null);
__decorate([
    (0, common_1.Get)('summary'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], FamilyStorageController.prototype, "summary", null);
__decorate([
    (0, common_1.Post)('allocate-equal'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [EqualAllocationDto, Object]),
    __metadata("design:returntype", void 0)
], FamilyStorageController.prototype, "allocateEqual", null);
__decorate([
    (0, common_1.Get)('users/:id'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], FamilyStorageController.prototype, "usage", null);
__decorate([
    (0, common_1.Put)('users/:id/quota'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, QuotaDto, Object]),
    __metadata("design:returntype", void 0)
], FamilyStorageController.prototype, "setQuota", null);
exports.FamilyStorageController = FamilyStorageController = __decorate([
    (0, common_1.Controller)('family/storage'),
    __metadata("design:paramtypes", [family_storage_service_1.FamilyStorageService])
], FamilyStorageController);
//# sourceMappingURL=family-storage.controller.js.map