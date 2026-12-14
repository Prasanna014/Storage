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
exports.FamilyStorageService = void 0;
const common_1 = require("@nestjs/common");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const durable_fs_1 = require("./durable-fs");
let FamilyStorageService = class FamilyStorageService {
    authService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    filesRoot = (0, path_1.join)(this.root, 'files');
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    quotasPath = (0, path_1.join)(this.systemRoot, 'storage-quotas.json');
    reservationsPath = (0, path_1.join)(this.systemRoot, 'storage-reservations.json');
    indexPath = (0, path_1.join)(this.root, '.mynas-index.json');
    trashPath = (0, path_1.join)(this.root, '.mynas-trash.json');
    constructor(authService) {
        this.authService = authService;
        (0, fs_1.mkdirSync)(this.filesRoot, { recursive: true, mode: 0o750 });
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.quotasPath))
            this.writeJson(this.quotasPath, []);
        if (!(0, fs_1.existsSync)(this.reservationsPath))
            this.writeJson(this.reservationsPath, []);
    }
    provisionUser(user) {
        (0, fs_1.mkdirSync)(this.userRoot(user.id), { recursive: true, mode: 0o700 });
    }
    usage(userId) {
        this.cleanupReservations();
        const filesystem = (0, fs_1.statfsSync)(this.root);
        const driveTotalBytes = filesystem.blocks * filesystem.bsize;
        const activeBytes = this.readFiles().filter((file) => file.ownerId === userId).reduce((total, file) => total + file.size, 0);
        const trashBytes = this.readTrash().filter((item) => item.file.ownerId === userId).reduce((total, item) => total + item.file.size, 0);
        const reservedBytes = this.readReservations().filter((item) => item.userId === userId).reduce((total, item) => total + item.bytes, 0);
        const quota = this.readQuotas().find((item) => item.userId === userId)?.limitBytes ?? null;
        const usedBytes = activeBytes + trashBytes;
        const remainingBytes = quota === null ? null : Math.max(0, quota - usedBytes - reservedBytes);
        const usedPercent = quota === null ? null : quota === 0 ? 100 : Math.min(100, Math.round((usedBytes / quota) * 100));
        return { userId, quotaBytes: quota, usedBytes, reservedBytes, remainingBytes, usedPercent, driveTotalBytes };
    }
    familySummary() {
        const filesystem = (0, fs_1.statfsSync)(this.root);
        const totalBytes = filesystem.blocks * filesystem.bsize;
        const users = this.authService.listUsers();
        const userEntries = users.map((user) => ({ user: this.publicUser(user), usage: this.usage(user.id) }));
        const allocatedBytes = userEntries.reduce((sum, entry) => sum + (entry.usage.quotaBytes ?? 0), 0);
        const unallocatedBytes = Math.max(0, totalBytes - allocatedBytes);
        const totalUsedBytes = userEntries.reduce((sum, entry) => sum + entry.usage.usedBytes, 0);
        const allocatedMemberCount = userEntries.filter((entry) => entry.usage.quotaBytes !== null).length;
        return {
            totalBytes,
            allocatedBytes,
            unallocatedBytes,
            totalUsedBytes,
            allocatedMemberCount,
            users: userEntries,
        };
    }
    assertQuotaAvailableForNewUser(limitBytes) {
        if (!Number.isSafeInteger(limitBytes) || limitBytes < 0) {
            throw new common_1.BadRequestException('Quota must be a non-negative whole number of bytes');
        }
        const summary = this.familySummary();
        if (limitBytes > summary.unallocatedBytes) {
            throw new common_1.ConflictException('Requested quota exceeds remaining unallocated drive capacity');
        }
    }
    setQuota(actorId, userId, limitBytes) {
        if (!Number.isSafeInteger(limitBytes) || limitBytes < 0)
            throw new common_1.BadRequestException('Quota must be a non-negative whole number of bytes');
        this.requireUser(userId);
        const used = this.usage(userId).usedBytes;
        if (limitBytes < used)
            throw new common_1.ConflictException('Quota cannot be lower than current used storage');
        const quotas = this.readQuotas().filter((item) => item.userId !== userId);
        quotas.push({ userId, limitBytes, allocatedBy: actorId, updatedAt: new Date().toISOString() });
        this.assertAllocatedWithinStorage(quotas);
        this.writeJson(this.quotasPath, quotas);
        return this.usage(userId);
    }
    allocateEqual(actorId, userIds) {
        const users = (userIds?.length ? userIds.map((id) => this.requireUser(id)) : this.authService.listUsers().filter((user) => user.enabled && user.role !== auth_types_1.Role.TEMPORARY_USER));
        if (!users.length)
            throw new common_1.BadRequestException('Select at least one active permanent family member');
        const filesystem = (0, fs_1.statfsSync)(this.root);
        const perUserBytes = Math.floor((filesystem.blocks * filesystem.bsize) / users.length);
        const replacementQuotas = users.map((user) => ({ userId: user.id, limitBytes: perUserBytes, allocatedBy: actorId, updatedAt: new Date().toISOString() }));
        for (const quota of replacementQuotas)
            if (quota.limitBytes < this.usage(quota.userId).usedBytes)
                throw new common_1.ConflictException('Equal allocation would be lower than existing user storage');
        const selectedIds = new Set(users.map((user) => user.id));
        const quotas = [...this.readQuotas().filter((quota) => !selectedIds.has(quota.userId)), ...replacementQuotas];
        this.assertAllocatedWithinStorage(quotas);
        this.writeJson(this.quotasPath, quotas);
        return this.familySummary();
    }
    reserve(userId, reservationId, bytes) {
        if (!Number.isSafeInteger(bytes) || bytes < 1)
            throw new common_1.BadRequestException('Upload reservation is invalid');
        this.cleanupReservations();
        const current = this.usage(userId);
        if (current.quotaBytes !== null && current.usedBytes + current.reservedBytes + bytes > current.quotaBytes) {
            throw new common_1.ConflictException('Storage quota exceeded');
        }
        const reservations = this.readReservations().filter((item) => item.id !== reservationId);
        reservations.push({ id: reservationId, userId, bytes, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() });
        this.writeJson(this.reservationsPath, reservations);
    }
    release(reservationId) {
        this.writeJson(this.reservationsPath, this.readReservations().filter((item) => item.id !== reservationId));
    }
    assertCanStore(userId, bytes) {
        const current = this.usage(userId);
        if (current.quotaBytes !== null && current.usedBytes + current.reservedBytes + bytes > current.quotaBytes)
            throw new common_1.ConflictException('Storage quota exceeded');
    }
    userRoot(userId) {
        if (!/^[0-9a-f-]{36}$/i.test(userId))
            throw new common_1.BadRequestException('Invalid storage owner');
        return (0, path_1.join)(this.filesRoot, userId);
    }
    assertAllocatedWithinStorage(quotas) {
        const filesystem = (0, fs_1.statfsSync)(this.root);
        const totalAllocated = quotas.reduce((total, quota) => total + quota.limitBytes, 0);
        if (totalAllocated > filesystem.blocks * filesystem.bsize)
            throw new common_1.ConflictException('Combined user quotas exceed storage capacity');
    }
    requireUser(userId) {
        const user = this.authService.listUsers().find((item) => item.id === userId);
        if (!user)
            throw new common_1.BadRequestException('User not found');
        this.provisionUser(user);
        return user;
    }
    publicUser(user) {
        return { id: user.id, username: user.username, displayName: user.displayName, role: user.role, enabled: user.enabled, expiresAt: user.expiresAt };
    }
    cleanupReservations() {
        const now = Date.now();
        this.writeJson(this.reservationsPath, this.readReservations().filter((item) => new Date(item.expiresAt).getTime() > now));
    }
    readFiles() { return this.readJson(this.indexPath, []); }
    readTrash() { return this.readJson(this.trashPath, []); }
    readQuotas() { return this.readJson(this.quotasPath, []); }
    readReservations() { return this.readJson(this.reservationsPath, []); }
    readJson(path, fallback) { return (0, fs_1.existsSync)(path) ? JSON.parse((0, fs_1.readFileSync)(path, 'utf8')) : fallback; }
    writeJson(path, value) { (0, durable_fs_1.durableWriteJson)(path, value, 0o600); }
};
exports.FamilyStorageService = FamilyStorageService;
exports.FamilyStorageService = FamilyStorageService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [auth_service_1.AuthService])
], FamilyStorageService);
//# sourceMappingURL=family-storage.service.js.map