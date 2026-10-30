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
exports.StorageSecurityController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const storage_security_service_1 = require("./storage-security.service");
class StorageCredentialDto {
    password;
    trustedForAutoUnlock;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(1024),
    __metadata("design:type", String)
], StorageCredentialDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StorageCredentialDto.prototype, "trustedForAutoUnlock", void 0);
class UnlockStorageDto {
    password;
    remember;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(1024),
    __metadata("design:type", String)
], UnlockStorageDto.prototype, "password", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UnlockStorageDto.prototype, "remember", void 0);
let StorageSecurityController = class StorageSecurityController {
    storageSecurity;
    constructor(storageSecurity) {
        this.storageSecurity = storageSecurity;
    }
    listDevices() {
        return this.storageSecurity.listDevices();
    }
    device(id) {
        return this.storageSecurity.device(id);
    }
    storeCredential(id, body, request) {
        return this.storageSecurity.storeCredential(this.user(request), id, body.password, body.trustedForAutoUnlock ?? false);
    }
    removeCredential(id, request) {
        this.storageSecurity.removeCredential(this.user(request), id);
    }
    unlock(id, body, request) {
        return this.storageSecurity.unlock(this.user(request), id, body.password, body.remember ?? false);
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.StorageSecurityController = StorageSecurityController;
__decorate([
    (0, common_1.Get)(),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], StorageSecurityController.prototype, "listDevices", null);
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], StorageSecurityController.prototype, "device", null);
__decorate([
    (0, common_1.Post)(':id/credentials'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, StorageCredentialDto, Object]),
    __metadata("design:returntype", void 0)
], StorageSecurityController.prototype, "storeCredential", null);
__decorate([
    (0, common_1.Delete)(':id/credentials'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", void 0)
], StorageSecurityController.prototype, "removeCredential", null);
__decorate([
    (0, common_1.Post)(':id/unlock'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, UnlockStorageDto, Object]),
    __metadata("design:returntype", void 0)
], StorageSecurityController.prototype, "unlock", null);
exports.StorageSecurityController = StorageSecurityController = __decorate([
    (0, common_1.Controller)('storage/devices'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:paramtypes", [storage_security_service_1.StorageSecurityService])
], StorageSecurityController);
//# sourceMappingURL=storage-security.controller.js.map