import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { BackupProgressService, BackupRunStatus } from './backup-progress.service';
import { ContactsService } from './contacts.service';
import { NasService } from './nas.service';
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
    private readonly nasService;
    private readonly contactsService;
    constructor(backupProgress: BackupProgressService, nasService: NasService, contactsService: ContactsService);
    start(request: AuthenticatedRequest, body: StartBackupRunDto): import("./backup-progress.service").BackupProgressRun;
    update(request: AuthenticatedRequest, id: string, body: UpdateBackupRunDto): import("./backup-progress.service").BackupProgressRun;
    list(request: AuthenticatedRequest): import("./backup-progress.service").BackupProgressRun[];
    active(request: AuthenticatedRequest): {
        activeRun: import("./backup-progress.service").BackupProgressRun | null;
    };
    readiness(request: AuthenticatedRequest): {
        ready: boolean;
        scorePercent: number;
        lastBackupAt: string | null;
        hoursSinceLastBackup: number | null;
        staleWarning: boolean;
        totalOwnedFiles: number;
        totalOwnedBytes: number;
        verifiedBackedUpMedia: number;
        verifiedBackedUpBytes: number;
        duplicateCount: number;
        contactsCount: number;
        lastContactsBackupAt: string | null;
        contactsDeviceName: string | null;
        zeroSubscriptionFee: boolean;
        estimatedMonthlySavingsInr: number;
        estimatedYearlySavingsInr: number;
    };
    private user;
}
export {};
