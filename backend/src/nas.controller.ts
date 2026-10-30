import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, Res, StreamableFile, UnauthorizedException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { Public, Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { Role } from './auth.types';
import { AuthenticatedUser } from './auth.types';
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
}

class UpdateRemoteAccessDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  endpoint?: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller()
@Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
export class NasController {
  constructor(private readonly nasService: NasService, private readonly authService: AuthService) {}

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
    return this.nasService.createBackupJob(this.user(request), body.name, body.retentionCount);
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
  thumbnail(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return new StreamableFile(this.nasService.thumbnail(this.user(request), id), { type: 'image/jpeg' });
  }

  @Post('folders')
  createFolder(@Req() request: AuthenticatedRequest, @Body() body: CreateFolderDto) {
    return this.nasService.createFolder(this.user(request), body.name, body.parentId);
  }

  @Get('folders')
  rootFolderChildren(@Req() request: AuthenticatedRequest, @Query('parentId') parentId?: string) {
    return this.nasService.listFolderChildren(this.user(request), parentId);
  }

  @Get('folders/:id/children')
  folderChildren(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.nasService.listFolderChildren(this.user(request), id);
  }

  @Post('folders/:id/permissions')
  grantFolderPermission(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: FolderPermissionDto) {
    return this.nasService.grantFolderPermission(this.user(request), id, body.recipientUserId, body.canDownload ?? false, body.canUpload ?? false, body.expiresAt);
  }

  @Delete('folders/:id/permissions/:userId')
  revokeFolderPermission(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Param('userId') userId: string) {
    this.nasService.revokeFolderPermission(this.user(request), id, userId);
  }

  @Patch('files/:id')
  renameFile(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: NameDto) {
    return this.nasService.renameFile(this.user(request), id, body.name);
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

  @Get('files/:id/stream')
  mediaStream(@Req() request: AuthenticatedRequest, @Res() response: Response, @Param('id') id: string) {
    const media = this.nasService.mediaStream(this.user(request), id, request.headers.range);
    response.status(media.partial ? 206 : 200);
    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Content-Length', media.end - media.start + 1);
    if (media.partial) response.setHeader('Content-Range', `bytes ${media.start}-${media.end}/${media.total}`);
    response.setHeader('Content-Type', media.file.type === 'audio' ? 'audio/mpeg' : 'video/mp4');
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

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}