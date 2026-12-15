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
exports.FamilyAlbumController = void 0;
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const family_album_service_1 = require("./family-album.service");
const nas_service_1 = require("./nas.service");
class AddToFamilyAlbumDto {
    fileId;
    caption;
}
__decorate([
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], AddToFamilyAlbumDto.prototype, "fileId", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], AddToFamilyAlbumDto.prototype, "caption", void 0);
let FamilyAlbumController = class FamilyAlbumController {
    familyAlbum;
    nasService;
    constructor(familyAlbum, nasService) {
        this.familyAlbum = familyAlbum;
        this.nasService = nasService;
    }
    list(request) {
        return this.nasService.listFamilyAlbumItems(this.user(request));
    }
    add(request, body) {
        const actor = this.user(request);
        this.nasService.assertOwnsFileForFamilyAlbum(actor, body.fileId);
        return this.familyAlbum.addEntry(actor, body.fileId, body.caption);
    }
    remove(request, fileId) {
        this.familyAlbum.removeEntry(this.user(request), fileId);
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.FamilyAlbumController = FamilyAlbumController;
__decorate([
    (0, common_1.Get)(),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], FamilyAlbumController.prototype, "list", null);
__decorate([
    (0, common_1.Post)('add'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, AddToFamilyAlbumDto]),
    __metadata("design:returntype", void 0)
], FamilyAlbumController.prototype, "add", null);
__decorate([
    (0, common_1.Delete)(':fileId'),
    (0, common_1.HttpCode)(204),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('fileId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], FamilyAlbumController.prototype, "remove", null);
exports.FamilyAlbumController = FamilyAlbumController = __decorate([
    (0, common_1.Controller)('family-album'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER),
    __metadata("design:paramtypes", [family_album_service_1.FamilyAlbumService,
        nas_service_1.NasService])
], FamilyAlbumController);
//# sourceMappingURL=family-album.controller.js.map