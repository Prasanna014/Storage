import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';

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
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() passwordSetupRequired?: boolean;
  @IsOptional() @ValidateNested() @Type(() => UserPermissionsDto) permissions?: UserPermissionsDto;
}

class CreateDelegatedTempUserDto {
  @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/) username!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) displayName?: string;
  @IsOptional() @IsString() @MaxLength(160) email?: string;
  @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @IsString() @MinLength(12) @MaxLength(512) password!: string;
  @IsISO8601() expiresAt!: string;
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
  @IsISO8601() expiresAt!: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('users')
export class UsersController {
  constructor(private readonly authService: AuthService, private readonly familyStorage: FamilyStorageService) {}

  @Get()
  @Roles(Role.ADMIN)
  list() { return this.authService.listUsers(); }

  @Get('managed')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  listManaged(@Req() request: AuthenticatedRequest) {
    return this.authService.listManagedUsers(this.user(request));
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() body: CreateUserDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.authService.createUser(body, actor.id, request.ip ?? 'unknown', actor.username).then((user) => {
      this.familyStorage.provisionUser(user);
      return user;
    });
  }

  @Post('temporary')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  createTemporary(@Body() body: CreateDelegatedTempUserDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.authService.createDelegatedTempUser(actor, body, request.ip ?? 'unknown').then((user) => {
      this.familyStorage.provisionUser(user);
      return user;
    });
  }

  @Post(':id/extend')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  extendTemporary(@Param('id') id: string, @Body() body: ExtendTempUserDto, @Req() request: AuthenticatedRequest) {
    return this.authService.extendTemporaryUser(this.user(request), id, body.expiresAt, request.ip ?? 'unknown');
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

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
