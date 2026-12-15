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
Object.defineProperty(exports, "__esModule", { value: true });
exports.FamilyAlbumService = void 0;
const common_1 = require("@nestjs/common");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_types_1 = require("./auth.types");
const durable_fs_1 = require("./durable-fs");
let FamilyAlbumService = class FamilyAlbumService {
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    albumPath = (0, path_1.join)(this.systemRoot, 'family-album.json');
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    constructor() {
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.albumPath)) {
            (0, durable_fs_1.durableWriteJson)(this.albumPath, [], 0o600);
        }
    }
    listEntries() {
        if (!(0, fs_1.existsSync)(this.albumPath))
            return [];
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.albumPath, 'utf8'));
        }
        catch {
            return [];
        }
    }
    isInFamilyAlbum(fileId) {
        return this.listEntries().some((e) => e.fileId === fileId);
    }
    canReadViaFamilyAlbum(user, fileId) {
        if (user.role !== auth_types_1.Role.ADMIN && user.role !== auth_types_1.Role.FAMILY_USER)
            return false;
        return this.isInFamilyAlbum(fileId);
    }
    addEntry(user, fileId, caption) {
        if (user.role !== auth_types_1.Role.ADMIN && user.role !== auth_types_1.Role.FAMILY_USER) {
            throw new common_1.ForbiddenException('Only permanent family members can add items to the Family Shared Album');
        }
        const entries = this.listEntries();
        const existing = entries.find((e) => e.fileId === fileId);
        const cleanCaption = caption?.trim().slice(0, 200) || undefined;
        if (existing) {
            if (existing.ownerId !== user.id)
                throw new common_1.BadRequestException('This item is already in the Family Album');
            existing.caption = cleanCaption ?? existing.caption;
            (0, durable_fs_1.durableWriteJson)(this.albumPath, entries, 0o600);
            return existing;
        }
        const entry = {
            fileId,
            ownerId: user.id,
            ownerName: user.displayName,
            ...(cleanCaption ? { caption: cleanCaption } : {}),
            addedAt: new Date().toISOString(),
        };
        (0, durable_fs_1.durableWriteJson)(this.albumPath, [entry, ...entries], 0o600);
        this.audit('family_album.added', user.id, fileId, cleanCaption || 'shared');
        return entry;
    }
    removeEntry(user, fileId) {
        const entries = this.listEntries();
        const target = entries.find((e) => e.fileId === fileId);
        if (!target)
            throw new common_1.NotFoundException('Item is not in the Family Album');
        if (target.ownerId !== user.id && user.role !== auth_types_1.Role.ADMIN) {
            throw new common_1.ForbiddenException('Only the owner or Family Admin can remove this item from the Family Album');
        }
        (0, durable_fs_1.durableWriteJson)(this.albumPath, entries.filter((e) => e.fileId !== fileId), 0o600);
        this.audit('family_album.removed', user.id, fileId, 'removed');
    }
    audit(event, userId, fileId, detail) {
        try {
            (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId, fileId, name: detail, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
};
exports.FamilyAlbumService = FamilyAlbumService;
exports.FamilyAlbumService = FamilyAlbumService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], FamilyAlbumService);
//# sourceMappingURL=family-album.service.js.map