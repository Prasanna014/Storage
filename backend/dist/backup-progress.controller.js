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
exports.BackupProgressController = void 0;
const common_1 = require("@nestjs/common");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const backup_progress_service_1 = require("./backup-progress.service");
const contacts_service_1 = require("./contacts.service");
const nas_service_1 = require("./nas.service");
class StartBackupRunDto {
    deviceName;
    targetFolder;
    totalFiles;
    totalBytes;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], StartBackupRunDto.prototype, "deviceName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], StartBackupRunDto.prototype, "targetFolder", void 0);
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], StartBackupRunDto.prototype, "totalFiles", void 0);
__decorate([
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], StartBackupRunDto.prototype, "totalBytes", void 0);
class FailedBackupItemDto {
    name;
    error;
}
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(240),
    __metadata("design:type", String)
], FailedBackupItemDto.prototype, "name", void 0);
__decorate([
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], FailedBackupItemDto.prototype, "error", void 0);
class UpdateBackupRunDto {
    status;
    completedFiles;
    skippedDuplicates;
    failedFiles;
    uploadedBytes;
    currentFileName;
    currentFilePercent;
    speedBytesPerSec;
    etaSeconds;
    failedItems;
}
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['in_progress', 'paused', 'completed', 'completed_with_errors', 'cancelled', 'failed']),
    __metadata("design:type", String)
], UpdateBackupRunDto.prototype, "status", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateBackupRunDto.prototype, "completedFiles", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateBackupRunDto.prototype, "skippedDuplicates", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateBackupRunDto.prototype, "failedFiles", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateBackupRunDto.prototype, "uploadedBytes", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(240),
    __metadata("design:type", Object)
], UpdateBackupRunDto.prototype, "currentFileName", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], UpdateBackupRunDto.prototype, "currentFilePercent", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdateBackupRunDto.prototype, "speedBytesPerSec", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], UpdateBackupRunDto.prototype, "etaSeconds", void 0);
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => FailedBackupItemDto),
    __metadata("design:type", Array)
], UpdateBackupRunDto.prototype, "failedItems", void 0);
let BackupProgressController = class BackupProgressController {
    backupProgress;
    nasService;
    contactsService;
    constructor(backupProgress, nasService, contactsService) {
        this.backupProgress = backupProgress;
        this.nasService = nasService;
        this.contactsService = contactsService;
    }
    start(request, body) {
        return this.backupProgress.startRun(this.user(request), body);
    }
    update(request, id, body) {
        return this.backupProgress.updateRun(this.user(request), id, body);
    }
    list(request) {
        return this.backupProgress.listRuns(this.user(request));
    }
    active(request) {
        return { activeRun: this.backupProgress.activeRun(this.user(request)) };
    }
    readiness(request) {
        const actor = this.user(request);
        const runs = this.backupProgress.listRuns(actor);
        const latestRun = runs[0] ?? null;
        const cleanup = this.nasService.backupCleanupSuggestions(actor);
        const contacts = actor.role === auth_types_1.Role.TEMPORARY_USER
            ? { totalContacts: 0, lastBackedUpAt: null, deviceName: null, snapshotCount: 0, readyForNewPhone: false }
            : this.contactsService.summary(actor);
        const allOwned = this.nasService.listFiles(actor).filter((f) => !f.isFolder && f.ownerId === actor.id);
        const totalBytes = allOwned.reduce((acc, f) => acc + (f.size || 0), 0);
        const latestBackupAt = latestRun?.finishedAt || latestRun?.updatedAt || allOwned[0]?.modifiedAt || null;
        const hoursSinceLastBackup = latestBackupAt ? Math.round((Date.now() - new Date(latestBackupAt).getTime()) / 3600_000) : null;
        const staleWarning = hoursSinceLastBackup !== null && hoursSinceLastBackup >= 48;
        const gbUsed = totalBytes / 1e9;
        const estimatedMonthlySavingsInr = gbUsed > 200 ? 650 : gbUsed > 100 ? 210 : gbUsed > 15 ? 130 : 130;
        const mediaBackedUp = cleanup.verifiedBackedUpCount > 0;
        const contactsBackedUp = contacts.totalContacts > 0;
        const scorePercent = Math.min(100, (mediaBackedUp ? 55 : 0) + (contactsBackedUp ? 35 : 0) + (!staleWarning && mediaBackedUp ? 10 : 0));
        return {
            ready: mediaBackedUp && contactsBackedUp && !staleWarning,
            scorePercent,
            lastBackupAt: latestBackupAt,
            hoursSinceLastBackup,
            staleWarning,
            totalOwnedFiles: allOwned.length,
            totalOwnedBytes: totalBytes,
            verifiedBackedUpMedia: cleanup.verifiedBackedUpCount,
            verifiedBackedUpBytes: cleanup.totalVerifiedBackedUpBytes,
            duplicateCount: cleanup.duplicateFileCount,
            contactsCount: contacts.totalContacts,
            lastContactsBackupAt: contacts.lastBackedUpAt,
            contactsDeviceName: contacts.deviceName,
            zeroSubscriptionFee: true,
            estimatedMonthlySavingsInr,
            estimatedYearlySavingsInr: estimatedMonthlySavingsInr * 12,
        };
    }
    user(request) {
        if (!request.user)
            throw new common_1.UnauthorizedException('Session is invalid');
        return request.user;
    }
};
exports.BackupProgressController = BackupProgressController;
__decorate([
    (0, common_1.Post)('runs'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, StartBackupRunDto]),
    __metadata("design:returntype", void 0)
], BackupProgressController.prototype, "start", null);
__decorate([
    (0, common_1.Patch)('runs/:id'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, UpdateBackupRunDto]),
    __metadata("design:returntype", void 0)
], BackupProgressController.prototype, "update", null);
__decorate([
    (0, common_1.Get)('runs'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], BackupProgressController.prototype, "list", null);
__decorate([
    (0, common_1.Get)('active'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], BackupProgressController.prototype, "active", null);
__decorate([
    (0, common_1.Get)('readiness'),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], BackupProgressController.prototype, "readiness", null);
exports.BackupProgressController = BackupProgressController = __decorate([
    (0, common_1.Controller)('backup-progress'),
    (0, auth_decorators_1.Roles)(auth_types_1.Role.ADMIN, auth_types_1.Role.FAMILY_USER, auth_types_1.Role.TEMPORARY_USER),
    __metadata("design:paramtypes", [backup_progress_service_1.BackupProgressService,
        nas_service_1.NasService,
        contacts_service_1.ContactsService])
], BackupProgressController);
//# sourceMappingURL=backup-progress.controller.js.map