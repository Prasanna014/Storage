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
exports.BackupProgressService = void 0;
const common_1 = require("@nestjs/common");
const fs_1 = require("fs");
const path_1 = require("path");
const durable_fs_1 = require("./durable-fs");
let BackupProgressService = class BackupProgressService {
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    runsPath = (0, path_1.join)(this.systemRoot, 'backup-progress.json');
    constructor() {
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.runsPath))
            (0, durable_fs_1.durableWriteJson)(this.runsPath, [], 0o600);
    }
    startRun(user, input) {
        if (input.totalFiles < 0 || input.totalBytes < 0) {
            throw new common_1.BadRequestException('Invalid backup totals');
        }
        const now = new Date().toISOString();
        const run = {
            id: crypto.randomUUID(),
            userId: user.id,
            deviceName: input.deviceName.trim().slice(0, 100) || 'Device',
            targetFolder: input.targetFolder?.trim().slice(0, 120) || 'Mobile Backup',
            status: 'in_progress',
            totalFiles: input.totalFiles,
            completedFiles: 0,
            skippedDuplicates: 0,
            failedFiles: 0,
            totalBytes: input.totalBytes,
            uploadedBytes: 0,
            currentFileName: null,
            currentFilePercent: 0,
            speedBytesPerSec: 0,
            etaSeconds: null,
            failedItems: [],
            startedAt: now,
            updatedAt: now,
            finishedAt: null,
        };
        const runs = [run, ...this.readRuns()].slice(0, 100);
        (0, durable_fs_1.durableWriteJson)(this.runsPath, runs, 0o600);
        return run;
    }
    updateRun(user, runId, patch) {
        const runs = this.readRuns();
        const run = runs.find((item) => item.id === runId);
        if (!run)
            throw new common_1.NotFoundException('Backup progress run not found');
        if (run.userId !== user.id)
            throw new common_1.ForbiddenException('You cannot update another user backup run');
        const now = new Date().toISOString();
        if (patch.status !== undefined)
            run.status = patch.status;
        if (patch.completedFiles !== undefined)
            run.completedFiles = Math.max(0, patch.completedFiles);
        if (patch.skippedDuplicates !== undefined)
            run.skippedDuplicates = Math.max(0, patch.skippedDuplicates);
        if (patch.failedFiles !== undefined)
            run.failedFiles = Math.max(0, patch.failedFiles);
        if (patch.uploadedBytes !== undefined)
            run.uploadedBytes = Math.max(0, patch.uploadedBytes);
        if (patch.currentFileName !== undefined)
            run.currentFileName = patch.currentFileName;
        if (patch.currentFilePercent !== undefined)
            run.currentFilePercent = Math.min(100, Math.max(0, patch.currentFilePercent));
        if (patch.speedBytesPerSec !== undefined)
            run.speedBytesPerSec = Math.max(0, patch.speedBytesPerSec);
        if (patch.etaSeconds !== undefined)
            run.etaSeconds = patch.etaSeconds;
        if (patch.failedItems !== undefined)
            run.failedItems = patch.failedItems.slice(0, 50);
        run.updatedAt = now;
        if (['completed', 'completed_with_errors', 'cancelled', 'failed'].includes(run.status) && !run.finishedAt) {
            run.finishedAt = now;
            run.currentFileName = null;
            run.etaSeconds = 0;
        }
        (0, durable_fs_1.durableWriteJson)(this.runsPath, runs, 0o600);
        return run;
    }
    listRuns(user) {
        return this.readRuns()
            .filter((item) => item.userId === user.id)
            .slice(0, 25);
    }
    activeRun(user) {
        return this.readRuns().find((item) => item.userId === user.id && (item.status === 'in_progress' || item.status === 'paused')) ?? null;
    }
    readRuns() {
        if (!(0, fs_1.existsSync)(this.runsPath))
            return [];
        try {
            const parsed = JSON.parse((0, fs_1.readFileSync)(this.runsPath, 'utf8'));
            return Array.isArray(parsed) ? parsed : [];
        }
        catch {
            return [];
        }
    }
};
exports.BackupProgressService = BackupProgressService;
exports.BackupProgressService = BackupProgressService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], BackupProgressService);
//# sourceMappingURL=backup-progress.service.js.map