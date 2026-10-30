import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';

class CreateUserDto {
  @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/) username!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) displayName?: string;
  @IsString() @MinLength(12) @MaxLength(512) password!: string;
  @IsEnum(Role) role!: Role;
  @IsOptional() @IsISO8601() expiresAt?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

class UpdateUserDto {
  @IsOptional() @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/) username?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) displayName?: string;
  @IsOptional() @IsString() @MinLength(12) @MaxLength(512) password?: string;
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsISO8601() expiresAt?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

class ResetPasswordDto {
  @IsString() @MinLength(12) @MaxLength(512) temporaryPassword!: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('users')
@Roles(Role.ADMIN)
export class UsersController {
  constructor(private readonly authService: AuthService, private readonly familyStorage: FamilyStorageService) {}

  @Get()
  list() { return this.authService.listUsers(); }

  @Post()
  create(@Body() body: CreateUserDto, @Req() request: AuthenticatedRequest) {
    return this.authService.createUser(body, this.user(request).id, request.ip ?? 'unknown').then((user) => {
      this.familyStorage.provisionUser(user);
      return user;
    });
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateUserDto, @Req() request: AuthenticatedRequest) {
    return this.authService.updateUser(id, body, this.user(request).id, request.ip ?? 'unknown');
  }

  @Post(':id/disable')
  disable(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.authService.disableUser(id, this.user(request).id, request.ip ?? 'unknown');
  }

  @Post(':id/enable')
  enable(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.authService.enableUser(id, this.user(request).id, request.ip ?? 'unknown');
  }

  @Post(':id/reset-password')
  resetPassword(@Param('id') id: string, @Body() body: ResetPasswordDto, @Req() request: AuthenticatedRequest) {
    return this.authService.resetUserPassword(id, body.temporaryPassword, this.user(request).id, request.ip ?? 'unknown');
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    this.authService.deleteUser(id, this.user(request).id, request.ip ?? 'unknown');
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}