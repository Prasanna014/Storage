import { Body, Controller, Get, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { BackupProgressService, BackupRunStatus } from './backup-progress.service';
import { ContactsService } from './contacts.service';
import { NasService } from './nas.service';

class StartBackupRunDto {
  @IsString()
  @MaxLength(100)
  deviceName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  targetFolder?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  totalFiles!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  totalBytes!: number;
}

class FailedBackupItemDto {
  @IsString()
  @MaxLength(240)
  name!: string;

  @IsString()
  @MaxLength(300)
  error!: string;
}

class UpdateBackupRunDto {
  @IsOptional()
  @IsIn(['in_progress', 'paused', 'completed', 'completed_with_errors', 'cancelled', 'failed'])
  status?: BackupRunStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  completedFiles?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skippedDuplicates?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  failedFiles?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  uploadedBytes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  currentFileName?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  currentFilePercent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  speedBytesPerSec?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  etaSeconds?: number | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FailedBackupItemDto)
  failedItems?: FailedBackupItemDto[];
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('backup-progress')
@Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
export class BackupProgressController {
  constructor(
    private readonly backupProgress: BackupProgressService,
    private readonly nasService: NasService,
    private readonly contactsService: ContactsService,
  ) {}

  @Post('runs')
  start(@Req() request: AuthenticatedRequest, @Body() body: StartBackupRunDto) {
    return this.backupProgress.startRun(this.user(request), body);
  }

  @Patch('runs/:id')
  update(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: UpdateBackupRunDto) {
    return this.backupProgress.updateRun(this.user(request), id, body);
  }

  @Get('runs')
  list(@Req() request: AuthenticatedRequest) {
    return this.backupProgress.listRuns(this.user(request));
  }

  @Get('active')
  active(@Req() request: AuthenticatedRequest) {
    return { activeRun: this.backupProgress.activeRun(this.user(request)) };
  }

  @Get('readiness')
  readiness(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const runs = this.backupProgress.listRuns(actor);
    const latestRun = runs[0] ?? null;
    const cleanup = this.nasService.backupCleanupSuggestions(actor);
    const contacts = actor.role === Role.TEMPORARY_USER
      ? { totalContacts: 0, lastBackedUpAt: null, deviceName: null, snapshotCount: 0, readyForNewPhone: false }
      : this.contactsService.summary(actor);
    const allOwned = this.nasService.listFiles(actor).filter((f) => !f.isFolder && f.ownerId === actor.id);
    const totalBytes = allOwned.reduce((acc, f) => acc + (f.size || 0), 0);
    const latestBackupAt = latestRun?.finishedAt || latestRun?.updatedAt || allOwned[0]?.modifiedAt || null;
    const hoursSinceLastBackup = latestBackupAt ? Math.round((Date.now() - new Date(latestBackupAt).getTime()) / 3600_000) : null;
    const staleWarning = hoursSinceLastBackup !== null && hoursSinceLastBackup >= 48;

    // Estimated comparable Google One / iCloud+ monthly rent saved (customers pay ₹0/mo to MyNAS!)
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

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
