import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, Res, StreamableFile, UnauthorizedException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { Request, Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { Public, Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { NasFile, NasService } from './nas.service';

class NameDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  name!: string;
}

class CreateFolderDto extends NameDto {
  @IsOptional()
  @IsUUID('4')
  parentId?: string;
}

class MoveFileDto {
  @IsOptional()
  @IsUUID('4')
  targetParentId?: string | null;
}

class CopyFileDto {
  @IsOptional()
  @IsUUID('4')
  targetParentId?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  name?: string;
}

class FolderPermissionDto {
  @IsUUID('4')
  recipientUserId!: string;

  @IsOptional()
  @IsBoolean()
  canDownload?: boolean;

  @IsOptional()
  @IsBoolean()
  canUpload?: boolean;

  @IsOptional()
  @IsBoolean()
  canRename?: boolean;

  @IsOptional()
  @IsBoolean()
  canDelete?: boolean;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}

class CreateShareDto {
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @IsOptional()
  @IsIn(['VIEW', 'DOWNLOAD'])
  permission?: 'VIEW' | 'DOWNLOAD';
}

class CreateFamilyShareDto extends CreateShareDto {
  @IsUUID('4')
  recipientUserId!: string;
}

class CreateUploadDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedSize!: number;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  mimeType?: string;
}

class CreateBackupJobDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  retentionCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  scheduleIntervalHours?: number;

  @IsOptional()
  @IsBoolean()
  incremental?: boolean;
}

class UpdateRemoteAccessDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  endpoint?: string;
}

class VerifyBackupItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  assetId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(240)
  fileName!: string;

  @IsString()
  @MinLength(64)
  @MaxLength(64)
  sha256!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  size?: number;
}

class VerifyBackupsDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => VerifyBackupItemDto)
  items!: VerifyBackupItemDto[];
}

class CheckExistingItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(240)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  size!: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sha256?: string;
}

class CheckExistingDto {
  @IsOptional()
  @IsUUID('4')
  parentId?: string;

  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => CheckExistingItemDto)
  items!: CheckExistingItemDto[];
}

class DownloadZipDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  fileIds!: string[];
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller()
@Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
export class NasController {
  constructor(
    private readonly nasService: NasService,
    private readonly authService: AuthService,
    private readonly jwtService: JwtService,
  ) {}

  @Get('health')
  @Public()
  health() {
    return this.nasService.health();
  }

  @Get('storage')
  storage() {
    return this.nasService.storage();
  }

  @Get('device')
  @Roles(Role.ADMIN)
  deviceStatus(@Req() request: AuthenticatedRequest) {
    return this.nasService.deviceStatus(this.user(request));
  }

  @Patch('device/remote-access')
  @Roles(Role.ADMIN)
  updateRemoteAccess(@Req() request: AuthenticatedRequest, @Body() body: UpdateRemoteAccessDto) {
    return this.nasService.updateRemoteAccess(this.user(request), body.enabled, body.endpoint);
  }

  @Get('storage/health')
  storageHealth(@Req() request: AuthenticatedRequest) {
    return this.nasService.storageHealth(this.user(request));
  }

  @Get('storage/portability')
  storagePortability(@Req() request: AuthenticatedRequest) {
    return this.nasService.storagePortability(this.user(request));
  }

  @Post('storage/verify-integrity')
  verifyDiskIntegrity(@Req() request: AuthenticatedRequest) {
    return this.nasService.verifyDiskIntegrity(this.user(request));
  }

  @Post('storage/migrate-readable')
  @Roles(Role.ADMIN)
  migrateReadable(@Req() request: AuthenticatedRequest) {
    return this.nasService.migrateToPortableReadablePaths(this.user(request));
  }

  @Post('storage/refresh-offline-catalog')
  refreshOfflineCatalog(@Req() request: AuthenticatedRequest) {
    this.nasService.refreshOfflinePortableCatalog();
    return this.nasService.storagePortability(this.user(request));
  }

  @Get('recovery/manifest')
  @Roles(Role.ADMIN)
  recoveryManifest(@Req() request: AuthenticatedRequest) {
    return this.nasService.recoveryManifest(this.user(request));
  }

  @Post('recovery/reconcile')
  @Roles(Role.ADMIN)
  reconcileStorage(@Req() request: AuthenticatedRequest) {
    return this.nasService.reconcileStorage(this.user(request));
  }

  @Post('backups/jobs')
  @Roles(Role.ADMIN)
  createBackupJob(@Req() request: AuthenticatedRequest, @Body() body: CreateBackupJobDto) {
    return this.nasService.createBackupJob(
      this.user(request),
      body.name,
      body.retentionCount,
      body.scheduleIntervalHours,
      body.incremental ?? true,
    );
  }

  @Get('backups/jobs')
  @Roles(Role.ADMIN)
  backupJobs(@Req() request: AuthenticatedRequest) {
    return this.nasService.listBackupJobs(this.user(request));
  }

  @Post('backups/jobs/:id/run')
  @Roles(Role.ADMIN)
  runBackupJob(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.runBackupJob(this.user(request), id);
  }

  @Post('backups/jobs/:id/verify/:snapshotId')
  @Roles(Role.ADMIN)
  verifyBackup(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('snapshotId') snapshotId: string) {
    return this.nasService.verifyBackupJob(this.user(request), id, snapshotId);
  }

  @Get('quarantine')
  @Roles(Role.ADMIN)
  quarantinedItems(@Req() request: AuthenticatedRequest) {
    return this.nasService.listQuarantinedItems(this.user(request));
  }

  @Get('files')
  files(@Req() request: AuthenticatedRequest, @Query('q') query?: string, @Query('type') type?: NasFile['type']) {
    return this.nasService.listFiles(this.user(request), query, type);
  }

  @Post('files/check-existing')
  checkExisting(@Req() request: AuthenticatedRequest, @Body() body: CheckExistingDto) {
    return this.nasService.checkExistingFiles(this.user(request), body.items, body.parentId);
  }

  @Post('files/verify-backups')
  verifyBackups(@Req() request: AuthenticatedRequest, @Body() body: VerifyBackupsDto) {
    return this.nasService.verifyBackups(this.user(request), body.items);
  }

  @Get('files/backup-cleanup-suggestions')
  backupCleanupSuggestions(@Req() request: AuthenticatedRequest) {
    return this.nasService.backupCleanupSuggestions(this.user(request));
  }

  @Post('files/cleanup-duplicates')
  cleanupDuplicates(@Req() request: AuthenticatedRequest) {
    return this.nasService.cleanupDuplicates(this.user(request));
  }

  @Post('files/download-zip')
  @HttpCode(200)
  downloadFilesZip(@Req() request: AuthenticatedRequest, @Body() body: DownloadZipDto, @Res() response: Response) {
    const out = this.nasService.buildFilesZip(this.user(request), body.fileIds);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    response.send(out.buffer);
  }

  @Get('export/my-data')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  exportMyData(@Req() request: AuthenticatedRequest, @Res() response: Response) {
    const out = this.nasService.buildUserDataExportZip(this.user(request));
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    response.send(out.buffer);
  }

  @Get('shares')
  listUserShares(@Req() request: AuthenticatedRequest) {
    return this.nasService.listUserShares(this.user(request));
  }

  @Get('family-shares/received')
  receivedFamilyShares(@Req() request: AuthenticatedRequest) {
    return this.nasService.receivedFamilyShares(this.user(request));
  }

  @Get('family/members')
  familyMembers() {
    return this.authService.listActiveFamilyMembers();
  }

  @Post('files/upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 * 1024 } }))
  uploadFile(@Req() request: AuthenticatedRequest, @Query('parentId') parentId?: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('A file is required');
    return this.nasService.addFile(this.user(request), file.originalname, file.buffer, file.mimetype, undefined, parentId);
  }

  @Post('uploads')
  createUpload(@Req() request: AuthenticatedRequest, @Body() body: CreateUploadDto, @Query('parentId') parentId?: string) {
    return this.nasService.createUpload(this.user(request), body.name, body.expectedSize, body.mimeType, parentId);
  }

  @Get('uploads/:id')
  uploadStatus(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.uploadStatus(this.user(request), id);
  }

  @Patch('uploads/:id/chunks')
  uploadChunk(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Headers('content-range') contentRange?: string, @Query('offset') offset?: string) {
    return this.nasService.uploadChunk(this.user(request), id, request, contentRange, offset);
  }

  @Post('uploads/:id/finalize')
  finalizeUpload(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.finalizeUpload(this.user(request), id);
  }

  @Delete('uploads/:id')
  @HttpCode(204)
  cancelUpload(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    this.nasService.cancelUpload(this.user(request), id);
  }

  @Get('files/:id/media')
  mediaStatus(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.mediaStatus(this.user(request), id);
  }

  @Get('files/:id/thumbnail')
  thumbnail(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Res({ passthrough: true }) response: Response) {
    const thumb = this.nasService.thumbnail(this.user(request), id);
    response.setHeader('Cache-Control', thumb.immutable ? 'private, max-age=86400, immutable' : 'private, max-age=60');
    return new StreamableFile(thumb.stream, { type: thumb.mimeType });
  }

  @Post('files/:id/stream-ticket')
  async createStreamTicket(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const actor = this.user(request);
    // Validate file readability before issuing a scoped stream ticket
    this.nasService.previewFile(actor, id).stream.destroy();
    const media = this.nasService.mediaStatus(actor, id);
    const issued = await this.authService.issueStreamTicket(actor, id);
    return {
      ...issued,
      transcodeReady: Boolean(media.transcodeReady),
      streamUrl: `/api/files/${id}/stream?ticket=${encodeURIComponent(issued.ticket)}`,
      stream720pUrl: `/api/files/${id}/stream?quality=720p&ticket=${encodeURIComponent(issued.ticket)}`,
      streamOriginalUrl: `/api/files/${id}/stream?quality=original&ticket=${encodeURIComponent(issued.ticket)}`,
      previewUrl: `/api/files/${id}/preview?ticket=${encodeURIComponent(issued.ticket)}`,
    };
  }

  @Post('folders')
  createFolder(@Req() request: AuthenticatedRequest, @Body() body: CreateFolderDto) {
    return this.nasService.createFolder(this.user(request), body.name, body.parentId);
  }

  @Get('folders')
  rootFolderChildren(@Req() request: AuthenticatedRequest, @Query('parentId') parentId?: string) {
    return this.nasService.listFolderChildren(this.user(request), parentId);
  }

  @Get('folders/mine')
  ownedFolders(@Req() request: AuthenticatedRequest) {
    return this.nasService.listOwnedFolders(this.user(request));
  }

  @Get('folders/:id/children')
  folderChildren(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.listFolderChildren(this.user(request), id);
  }

  @Get('folders/:id/download-zip')
  downloadFolderZip(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Res() response: Response) {
    const out = this.nasService.buildFolderZip(this.user(request), id);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    response.send(out.buffer);
  }

  @Get('folders/:id/permissions')
  listFolderPermissions(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.listFolderPermissions(this.user(request), id);
  }

  @Post('folders/:id/permissions')
  grantFolderPermission(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: FolderPermissionDto) {
    return this.nasService.grantFolderPermission(
      this.user(request),
      id,
      body.recipientUserId,
      body.canDownload ?? false,
      body.canUpload ?? false,
      body.expiresAt,
      body.canRename ?? false,
      body.canDelete ?? false,
    );
  }

  @Delete('folders/:id/permissions/:userId')
  revokeFolderPermission(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('userId') userId: string) {
    this.nasService.revokeFolderPermission(this.user(request), id, userId);
  }

  @Patch('files/:id')
  renameFile(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: NameDto) {
    return this.nasService.renameFile(this.user(request), id, body.name);
  }

  @Post('files/:id/move')
  moveFile(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: MoveFileDto) {
    return this.nasService.moveFile(this.user(request), id, body.targetParentId);
  }

  @Post('files/:id/copy')
  copyFile(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: CopyFileDto) {
    return this.nasService.copyFile(this.user(request), id, body.targetParentId, body.name);
  }

  @Get('files/:id/versions')
  fileVersions(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.listFileVersions(this.user(request), id);
  }

  @Post('files/:id/versions')
  createFileVersion(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.snapshotFile(this.user(request), id);
  }

  @Post('files/:id/versions/:versionId/restore')
  restoreFileVersion(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('versionId') versionId: string) {
    return this.nasService.restoreFileVersion(this.user(request), id, versionId);
  }

  @Post('files/:id/shares')
  createFileShare(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: CreateShareDto) {
    const share = this.nasService.createFileShare(this.user(request), id, body.permission ?? 'DOWNLOAD', body.expiresAt);
    const configuredBaseUrl = process.env.MYNAS_PUBLIC_URL?.trim();
    const baseUrl = configuredBaseUrl
      ? new URL(configuredBaseUrl).origin
      : `${request.protocol === 'https' ? 'https' : 'http'}://${request.get('host')}`;
    return { ...share, shareUrl: `${baseUrl}/api/public/shares/${share.token}` };
  }

  @Get('files/:id/shares')
  listFileShares(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.listFileShares(this.user(request), id);
  }

  @Delete('files/:id/shares/:shareId')
  revokeFileShare(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('shareId') shareId: string) {
    return this.nasService.revokeFileShare(this.user(request), id, shareId);
  }

  @Post('files/:id/family-shares')
  createFamilyShare(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: CreateFamilyShareDto) {
    return this.nasService.createFamilyShare(this.user(request), id, body.recipientUserId, body.permission ?? 'VIEW', body.expiresAt);
  }

  @Get('files/:id/family-shares')
  listFamilyShares(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.listFamilyShares(this.user(request), id);
  }

  @Delete('files/:id/family-shares/:shareId')
  revokeFamilyShare(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('shareId') shareId: string) {
    return this.nasService.revokeFamilyShare(this.user(request), id, shareId);
  }

  @Get('files/:id/download')
  downloadFile(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    const { file, stream } = this.nasService.download(this.user(request), id);
    return new StreamableFile(stream, { type: 'application/octet-stream', disposition: `attachment; filename="${file.name.replace(/"/g, '')}"` });
  }

  @Get('files/:id/preview')
  @Public()
  async previewFile(@Req() request: AuthenticatedRequest, @Res() response: Response, @Param('id') id: string, @Query('ticket') ticket?: string) {
    const actor = await this.resolveMediaUser(request, id, ticket);
    const { file, mimeType, stream } = this.nasService.previewFile(actor, id);
    // HIGH (V-04): Prevent stored XSS from inline SVG / HTML / XML active content on the MyNAS origin
    const lowerName = file.name.toLowerCase();
    const isActiveMarkup = mimeType.includes('svg') || mimeType.includes('html') || lowerName.endsWith('.svg') || lowerName.endsWith('.html') || lowerName.endsWith('.htm');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (isActiveMarkup) {
      response.setHeader('Content-Type', 'text/plain; charset=utf-8');
      response.setHeader('Content-Disposition', `attachment; filename="${file.name.replace(/"/g, '')}"`);
      response.setHeader('Content-Security-Policy', 'sandbox');
    } else {
      response.setHeader('Content-Type', mimeType);
      response.setHeader('Content-Disposition', `inline; filename="${file.name.replace(/"/g, '')}"`);
    }
    stream.pipe(response);
  }

  @Get('files/:id/stream')
  @Public()
  async mediaStream(
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
    @Param('id') id: string,
    @Query('ticket') ticket?: string,
    @Query('quality') quality?: 'auto' | '720p' | 'original',
  ) {
    const actor = await this.resolveMediaUser(request, id, ticket);
    const selectedQuality = quality === 'original' || quality === '720p' ? quality : 'auto';
    const media = this.nasService.mediaStream(actor, id, request.headers.range, selectedQuality);
    response.status(media.partial ? 206 : 200);
    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Content-Length', media.end - media.start + 1);
    response.setHeader('X-MyNAS-Stream-Quality', media.activeQuality);
    if (media.partial) response.setHeader('Content-Range', `bytes ${media.start}-${media.end}/${media.total}`);
    response.setHeader('Content-Type', media.mimeType);
    media.stream.pipe(response);
  }

  @Delete('files/:id')
  trashFile(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.trashFile(this.user(request), id);
  }

  @Get('trash')
  trash(@Req() request: AuthenticatedRequest) {
    return this.nasService.listTrash(this.user(request));
  }

  @Post('trash/:id/restore')
  restoreTrash(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.restoreTrash(this.user(request), id);
  }

  @Delete('trash/:id')
  @HttpCode(204)
  permanentlyDeleteTrash(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    this.nasService.permanentlyDeleteTrash(this.user(request), id);
  }

  @Delete('trash')
  emptyTrash(@Req() request: AuthenticatedRequest) {
    return this.nasService.emptyTrash(this.user(request));
  }

  @Get('favorites')
  favorites(@Req() request: AuthenticatedRequest) {
    return this.nasService.listFavorites(this.user(request));
  }

  @Post('files/:id/favorite')
  addFavorite(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.addFavorite(this.user(request), id);
  }

  @Delete('files/:id/favorite')
  @HttpCode(204)
  removeFavorite(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    this.nasService.removeFavorite(this.user(request), id);
  }

  @Get('public/shares/:token')
  @Public()
  publicShareMetadata(@Param('token') token: string) {
    return this.nasService.publicShareMetadata(token);
  }

  @Get('public/shares/:token/download')
  @Public()
  publicShareDownload(@Param('token') token: string) {
    const { file, stream } = this.nasService.publicShareDownload(token);
    return new StreamableFile(stream, { type: 'application/octet-stream', disposition: `attachment; filename="${file.name.replace(/"/g, '')}"` });
  }

  @Get('audit')
  @Roles(Role.ADMIN)
  audit() {
    return [...this.nasService.auditEvents(), ...this.authService.auditEvents()]
      .sort((left, right) => String(right.at).localeCompare(String(left.at)));
  }

  private async resolveMediaUser(request: AuthenticatedRequest, fileId: string, ticket?: string) {
    if (ticket) {
      return this.authService.verifyStreamTicket(ticket, fileId);
    }
    const authorization = request.headers.authorization;
    if (authorization?.startsWith('Bearer ')) {
      try {
        const payload = await this.jwtService.verifyAsync<{ sub: string; jti: string; exp: number; sv?: number }>(authorization.slice(7));
        return await this.authService.authenticate(payload);
      } catch {
        throw new UnauthorizedException('Invalid or expired access token');
      }
    }
    throw new UnauthorizedException('Authentication or stream ticket is required');
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
