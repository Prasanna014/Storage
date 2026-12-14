import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
import { NasService } from './nas.service';

class UserPermissionsDto {
  @IsOptional() @IsBoolean() canCreateTempUsers?: boolean;
  @IsOptional() @IsBoolean() canManageOwnTempUsers?: boolean;
  @IsOptional() @IsBoolean() canCreateShares?: boolean;
}

class CreateUserDto {
  @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/) username!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) displayName?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsString() @MinLength(12) @MaxLength(512) password!: string;
  @IsEnum(Role) role!: Role;
  @IsOptional() @IsISO8601() expiresAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(720) durationHours?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) quotaBytes?: number;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() passwordSetupRequired?: boolean;
  @IsOptional() @ValidateNested() @Type(() => UserPermissionsDto) permissions?: UserPermissionsDto;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) sharedFolderIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) sharedFileIds?: string[];
  @IsOptional() @IsIn(['VIEW', 'DOWNLOAD']) sharePermission?: 'VIEW' | 'DOWNLOAD';
  @IsOptional() @IsBoolean() allowUpload?: boolean;
  @IsOptional() @IsBoolean() folderEncryptionEnabled?: boolean;
}

class CreateDelegatedTempUserDto {
  @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/) username!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) displayName?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsString() @MinLength(12) @MaxLength(512) password!: string;
  @IsOptional() @IsISO8601() expiresAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(168) durationHours?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) sharedFolderIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) sharedFileIds?: string[];
  @IsOptional() @IsIn(['VIEW', 'DOWNLOAD']) sharePermission?: 'VIEW' | 'DOWNLOAD';
  @IsOptional() @IsBoolean() allowUpload?: boolean;
  @IsOptional() @IsBoolean() folderEncryptionEnabled?: boolean;
}

class UpdateUserDto {
  @IsOptional() @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/) username?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) displayName?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsOptional() @IsString() @MinLength(12) @MaxLength(512) password?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsISO8601() expiresAt?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @ValidateNested() @Type(() => UserPermissionsDto) permissions?: UserPermissionsDto;
}

class ResetPasswordDto {
  @IsString() @MinLength(12) @MaxLength(512) temporaryPassword!: string;
}

class ExtendTempUserDto {
  @IsOptional() @IsISO8601() expiresAt?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(720) durationHours?: number;
}

class PromoteAdminDto {
  @IsOptional() @IsBoolean() transferOwnership?: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('users')
export class UsersController {
  constructor(
    private readonly authService: AuthService,
    private readonly familyStorage: FamilyStorageService,
    private readonly nasService: NasService,
  ) {}

  @Get()
  @Roles(Role.ADMIN)
  list() {
    return this.authService.listUsers().map((u) => ({
      ...u,
      sharedItems: u.role === Role.TEMPORARY_USER ? this.nasService.listSharedItemsForRecipient(u.id) : [],
    }));
  }

  @Get('managed')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  listManaged(@Req() request: AuthenticatedRequest) {
    return this.authService.listManagedUsers(this.user(request)).map((u) => ({
      ...u,
      sharedItems: u.role === Role.TEMPORARY_USER ? this.nasService.listSharedItemsForRecipient(u.id) : [],
    }));
  }

  @Post()
  @Roles(Role.ADMIN)
  async create(@Body() body: CreateUserDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    if (body.quotaBytes !== undefined) {
      this.familyStorage.assertQuotaAvailableForNewUser(body.quotaBytes);
    }
    const expiresAt = body.role === Role.TEMPORARY_USER
      ? this.resolveTempExpiry(body.expiresAt, body.durationHours)
      : undefined;
    if (body.role !== Role.TEMPORARY_USER && (body.expiresAt || body.durationHours)) {
      throw new BadRequestException('Permanent users and administrators cannot have an expiry timeline');
    }
    if (body.role === Role.TEMPORARY_USER) {
      this.nasService.assertOwnsFolders(actor, body.sharedFolderIds);
    }

    const created = await this.authService.createUser(
      { ...body, expiresAt },
      actor.id,
      request.ip ?? 'unknown',
      actor.username,
    );
    this.familyStorage.provisionUser(created);
    if (body.quotaBytes !== undefined) {
      this.familyStorage.setQuota(actor.id, created.id, body.quotaBytes);
    }
    if (created.role === Role.TEMPORARY_USER && expiresAt) {
      this.applyTemporaryShares(actor, created.id, expiresAt, body);
    }
    return {
      ...created,
      usage: this.familyStorage.usage(created.id),
      sharedItems: created.role === Role.TEMPORARY_USER ? this.nasService.listSharedItemsForRecipient(created.id) : [],
    };
  }

  @Post('temporary')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  async createTemporary(@Body() body: CreateDelegatedTempUserDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const expiresAt = this.resolveTempExpiry(body.expiresAt, body.durationHours);
    this.nasService.assertOwnsFolders(actor, body.sharedFolderIds);
    const created = await this.authService.createDelegatedTempUser(
      actor,
      { ...body, expiresAt },
      request.ip ?? 'unknown',
    );
    this.familyStorage.provisionUser(created);
    this.applyTemporaryShares(actor, created.id, expiresAt, body);
    return {
      ...created,
      sharedItems: this.nasService.listSharedItemsForRecipient(created.id),
    };
  }

  @Post(':id/make-admin')
  @Roles(Role.ADMIN)
  async promoteToAdmin(@Param('id') id: string, @Body() body: PromoteAdminDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const target = this.authService.getUser(id);
    if (target.role === Role.TEMPORARY_USER) {
      throw new BadRequestException('Temporary users cannot be promoted to administrator');
    }
    const promoted = await this.authService.updateUser(id, { role: Role.ADMIN }, actor.id, request.ip ?? 'unknown');
    if (body.transferOwnership && actor.id !== id) {
      await this.authService.updateUser(actor.id, { role: Role.FAMILY_USER }, actor.id, request.ip ?? 'unknown');
    }
    return promoted;
  }

  @Post(':id/extend')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  extendTemporary(@Param('id') id: string, @Body() body: ExtendTempUserDto, @Req() request: AuthenticatedRequest) {
    const expiresAt = this.resolveTempExpiry(body.expiresAt, body.durationHours);
    return this.authService.extendTemporaryUser(this.user(request), id, expiresAt, request.ip ?? 'unknown');
  }

  @Post(':id/revoke')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  revokeTemporary(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.authService.revokeTemporaryUser(this.user(request), id, request.ip ?? 'unknown');
  }

  @Patch(':id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() body: UpdateUserDto, @Req() request: AuthenticatedRequest) {
    return this.authService.updateUser(id, body, this.user(request).id, request.ip ?? 'unknown');
  }

  @Post(':id/disable')
  @Roles(Role.ADMIN)
  disable(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.authService.disableUser(id, this.user(request).id, request.ip ?? 'unknown');
  }

  @Post(':id/enable')
  @Roles(Role.ADMIN)
  enable(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.authService.enableUser(id, this.user(request).id, request.ip ?? 'unknown');
  }

  @Post(':id/reset-password')
  @Roles(Role.ADMIN)
  resetPassword(@Param('id') id: string, @Body() body: ResetPasswordDto, @Req() request: AuthenticatedRequest) {
    return this.authService.resetUserPassword(id, body.temporaryPassword, this.user(request).id, request.ip ?? 'unknown');
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    this.authService.deleteUser(id, this.user(request).id, request.ip ?? 'unknown');
  }

  private resolveTempExpiry(expiresAt?: string, durationHours?: number): string {
    if (durationHours !== undefined) {
      return new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();
    }
    if (expiresAt) return expiresAt;
    throw new BadRequestException('Select a duration (24h–7 days) or expiry date for temporary users');
  }

  private applyTemporaryShares(
    actor: AuthenticatedUser,
    recipientId: string,
    expiresAt: string,
    body: { sharedFolderIds?: string[]; sharedFileIds?: string[]; sharePermission?: 'VIEW' | 'DOWNLOAD'; allowUpload?: boolean },
  ) {
    const canDownload = (body.sharePermission ?? 'DOWNLOAD') === 'DOWNLOAD';
    const canUpload = Boolean(body.allowUpload);
    for (const folderId of body.sharedFolderIds ?? []) {
      try {
        this.nasService.grantFolderPermission(actor, folderId, recipientId, canDownload, canUpload, expiresAt);
      } catch {
        // Ignore non-owned folder IDs safely
      }
    }
    for (const fileId of body.sharedFileIds ?? []) {
      try {
        this.nasService.createFamilyShare(actor, fileId, recipientId, body.sharePermission ?? 'DOWNLOAD', expiresAt);
      } catch {
        // Ignore non-owned file IDs safely
      }
    }
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
