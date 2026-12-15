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
exports.DriveLockGuard = void 0;
const common_1 = require("@nestjs/common");
const drive_lock_service_1 = require("./drive-lock.service");
const PROTECTED_DATA_PREFIXES = [
    '/api/files',
    '/api/folders',
    '/api/uploads',
    '/api/trash',
    '/api/favorites',
    '/api/shares',
    '/api/family-shares',
    '/api/public/shares',
    '/api/contacts',
    '/api/family-album',
    '/api/export',
];
let DriveLockGuard = class DriveLockGuard {
    driveLock;
    constructor(driveLock) {
        this.driveLock = driveLock;
    }
    canActivate(context) {
        if (!this.driveLock.isLocked())
            return true;
        const request = context.switchToHttp().getRequest();
        const path = request.path || '';
        if (PROTECTED_DATA_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
            const status = this.driveLock.status();
            throw new common_1.HttpException({
                statusCode: 423,
                code: 'DRIVE_LOCKED',
                message: `${status.driveLabel} is locked. Only the Family Admin needs to unlock it once — all family members will then get automatic access.`,
                driveLabel: status.driveLabel,
                hasSavedPassword: status.hasSavedPassword,
                adminUnlockOnly: true,
            }, 423);
        }
        return true;
    }
};
exports.DriveLockGuard = DriveLockGuard;
exports.DriveLockGuard = DriveLockGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [drive_lock_service_1.DriveLockService])
], DriveLockGuard);
//# sourceMappingURL=drive-lock.guard.js.map