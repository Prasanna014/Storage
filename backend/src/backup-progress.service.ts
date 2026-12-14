import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthenticatedUser } from './auth.types';
import { durableWriteJson } from './durable-fs';

export type BackupRunStatus =
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'completed_with_errors'
  | 'cancelled'
  | 'failed';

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

@Injectable()
export class BackupProgressService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly runsPath = join(this.systemRoot, 'backup-progress.json');

  constructor() {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.runsPath)) durableWriteJson(this.runsPath, [], 0o600);
  }

  startRun(
    user: AuthenticatedUser,
    input: { deviceName: string; targetFolder?: string; totalFiles: number; totalBytes: number },
  ): BackupProgressRun {
    if (input.totalFiles < 0 || input.totalBytes < 0) {
      throw new BadRequestException('Invalid backup totals');
    }
    const now = new Date().toISOString();
    const run: BackupProgressRun = {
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
    durableWriteJson(this.runsPath, runs, 0o600);
    return run;
  }

  updateRun(
    user: AuthenticatedUser,
    runId: string,
    patch: Partial<Pick<
      BackupProgressRun,
      | 'status'
      | 'completedFiles'
      | 'skippedDuplicates'
      | 'failedFiles'
      | 'uploadedBytes'
      | 'currentFileName'
      | 'currentFilePercent'
      | 'speedBytesPerSec'
      | 'etaSeconds'
      | 'failedItems'
    >>,
  ): BackupProgressRun {
    const runs = this.readRuns();
    const run = runs.find((item) => item.id === runId);
    if (!run) throw new NotFoundException('Backup progress run not found');
    if (run.userId !== user.id) throw new ForbiddenException('You cannot update another user backup run');

    const now = new Date().toISOString();
    if (patch.status !== undefined) run.status = patch.status;
    if (patch.completedFiles !== undefined) run.completedFiles = Math.max(0, patch.completedFiles);
    if (patch.skippedDuplicates !== undefined) run.skippedDuplicates = Math.max(0, patch.skippedDuplicates);
    if (patch.failedFiles !== undefined) run.failedFiles = Math.max(0, patch.failedFiles);
    if (patch.uploadedBytes !== undefined) run.uploadedBytes = Math.max(0, patch.uploadedBytes);
    if (patch.currentFileName !== undefined) run.currentFileName = patch.currentFileName;
    if (patch.currentFilePercent !== undefined) run.currentFilePercent = Math.min(100, Math.max(0, patch.currentFilePercent));
    if (patch.speedBytesPerSec !== undefined) run.speedBytesPerSec = Math.max(0, patch.speedBytesPerSec);
    if (patch.etaSeconds !== undefined) run.etaSeconds = patch.etaSeconds;
    if (patch.failedItems !== undefined) run.failedItems = patch.failedItems.slice(0, 50);

    run.updatedAt = now;
    if (['completed', 'completed_with_errors', 'cancelled', 'failed'].includes(run.status) && !run.finishedAt) {
      run.finishedAt = now;
      run.currentFileName = null;
      run.etaSeconds = 0;
    }

    durableWriteJson(this.runsPath, runs, 0o600);
    return run;
  }

  listRuns(user: AuthenticatedUser): BackupProgressRun[] {
    return this.readRuns()
      .filter((item) => item.userId === user.id)
      .slice(0, 25);
  }

  activeRun(user: AuthenticatedUser): BackupProgressRun | null {
    return this.readRuns().find(
      (item) => item.userId === user.id && (item.status === 'in_progress' || item.status === 'paused'),
    ) ?? null;
  }

  private readRuns(): BackupProgressRun[] {
    if (!existsSync(this.runsPath)) return [];
    try {
      const parsed = JSON.parse(readFileSync(this.runsPath, 'utf8'));
      return Array.isArray(parsed) ? (parsed as BackupProgressRun[]) : [];
    } catch {
      return [];
    }
  }
}
