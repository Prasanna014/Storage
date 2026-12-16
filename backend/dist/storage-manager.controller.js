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
exports.StorageManagerController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const storage_manager_service_1 = require("./storage-manager.service");
class RegisterStorageDto {
    mountPoint;
    expectedUuid;
}
__decorate([
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RegisterStorageDto.prototype, "mountPoint", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], RegisterStorageDto.prototype, "expectedUuid", void 0);
class RemountStorageDto {
    device;
    forceRemount;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], RemountStorageDto.prototype, "device", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], RemountStorageDto.prototype, "forceRemount", void 0);
let StorageManagerController = class StorageManagerController {
    storageManager;
    constructor(storageManager) {
        this.storageManager = storageManager;
    }
    devices() { return this.storageManager.discover(); }
    registrations() { return this.storageManager.registrations(); }
    register(body) { return this.storageManager.register(body.mountPoint, body.expectedUuid); }
    remount(body = {}) {
        return this.storageManager.remountExternalDrive(body);
    }
};
exports.StorageManagerController = StorageManagerController;
__decorate([
    (0, common_1.Get)('devices'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], StorageManagerController.prototype, "devices", null);
__decorate([
    (0, common_1.Get)('registrations'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], StorageManagerController.prototype, "registrations", null);
__decorate([
    (0, common_1.Post)('register'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [RegisterStorageDto]),
    __metadata("design:returntype", void 0)
], StorageManagerController.prototype, "register", null);
__decorate([
    (0, common_1.Post)('remount'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [RemountStorageDto]),
    __metadata("design:returntype", void 0)
], StorageManagerController.prototype, "remount", null);
exports.StorageManagerController = StorageManagerController = __decorate([
    (0, common_1.Controller)('storage/manager'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN),
    __metadata("design:paramtypes", [storage_manager_service_1.StorageManagerService])
], StorageManagerController);
//# sourceMappingURL=storage-manager.controller.js.map