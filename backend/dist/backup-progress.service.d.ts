import { AuthenticatedUser } from './auth.types';
export type BackupRunStatus = 'in_progress' | 'paused' | 'completed' | 'completed_with_errors' | 'cancelled' | 'failed';
export interface FailedBackupItem {
    name: string;
    error: string;
}
export interface BackupProgressRun {
    id: string;
    userId: string;
    deviceName: string;
    targetFolder: string;
    status: BackupRunStatus;
    totalFiles: number;
    completedFiles: number;
    skippedDuplicates: number;
    failedFiles: number;
    totalBytes: number;
    uploadedBytes: number;
    currentFileName: string | null;
    currentFilePercent: number;
    speedBytesPerSec: number;
    etaSeconds: number | null;
    failedItems: FailedBackupItem[];
    startedAt: string;
    updatedAt: string;
    finishedAt: string | null;
}
export declare class BackupProgressService {
    private readonly root;
    private readonly systemRoot;
    private readonly runsPath;
    constructor();
    startRun(user: AuthenticatedUser, input: {
        deviceName: string;
        targetFolder?: string;
        totalFiles: number;
        totalBytes: number;
    }): BackupProgressRun;
    updateRun(user: AuthenticatedUser, runId: string, patch: Partial<Pick<BackupProgressRun, 'status' | 'completedFiles' | 'skippedDuplicates' | 'failedFiles' | 'uploadedBytes' | 'currentFileName' | 'currentFilePercent' | 'speedBytesPerSec' | 'etaSeconds' | 'failedItems'>>): BackupProgressRun;
    listRuns(user: AuthenticatedUser): BackupProgressRun[];
    activeRun(user: AuthenticatedUser): BackupProgressRun | null;
    private readRuns;
}
