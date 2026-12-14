import { Body, Controller, Get, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { BackupProgressService, BackupRunStatus } from './backup-progress.service';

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
  constructor(private readonly backupProgress: BackupProgressService) {}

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

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
