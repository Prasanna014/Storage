import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { BackupProgressService, BackupRunStatus } from './backup-progress.service';
declare class StartBackupRunDto {
    deviceName: string;
    targetFolder?: string;
    totalFiles: number;
    totalBytes: number;
}
declare class FailedBackupItemDto {
    name: string;
    error: string;
}
declare class UpdateBackupRunDto {
    status?: BackupRunStatus;
    completedFiles?: number;
    skippedDuplicates?: number;
    failedFiles?: number;
    uploadedBytes?: number;
    currentFileName?: string | null;
    currentFilePercent?: number;
    speedBytesPerSec?: number;
    etaSeconds?: number | null;
    failedItems?: FailedBackupItemDto[];
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class BackupProgressController {
    private readonly backupProgress;
    constructor(backupProgress: BackupProgressService);
    start(request: AuthenticatedRequest, body: StartBackupRunDto): import("./backup-progress.service").BackupProgressRun;
    update(request: AuthenticatedRequest, id: string, body: UpdateBackupRunDto): import("./backup-progress.service").BackupProgressRun;
    list(request: AuthenticatedRequest): import("./backup-progress.service").BackupProgressRun[];
    active(request: AuthenticatedRequest): {
        activeRun: import("./backup-progress.service").BackupProgressRun | null;
    };
    private user;
}
export {};
