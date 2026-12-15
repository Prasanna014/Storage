import { Body, Controller, Delete, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { DriveLockService } from './drive-lock.service';

class ConfigureDriveLockDto {
  @IsOptional() @IsString() @MaxLength(80) driveLabel?: string;
  @IsString() @MinLength(6) @MaxLength(256) password!: string;
  @IsOptional() @IsBoolean() savePassword?: boolean;
  @IsOptional() @IsBoolean() autoUnlockOnBoot?: boolean;
}

class UnlockDriveDto {
  @IsOptional() @IsString() @MaxLength(256) password?: string;
  @IsOptional() @IsBoolean() useSaved?: boolean;
  @IsOptional() @IsBoolean() savePassword?: boolean;
  @IsOptional() @IsBoolean() autoUnlockOnBoot?: boolean;
}

class ResetDrivePasswordDto {
  @IsOptional() @IsString() @MaxLength(256) currentDrivePassword?: string;
  @IsOptional() @IsString() @MaxLength(512) adminAccountPassword?: string;
  @IsString() @MinLength(6) @MaxLength(256) newPassword!: string;
  @IsOptional() @IsBoolean() savePassword?: boolean;
  @IsOptional() @IsBoolean() autoUnlockOnBoot?: boolean;
}

class DisableDriveLockDto {
  @IsOptional() @IsString() @MaxLength(256) currentDrivePassword?: string;
  @IsOptional() @IsString() @MaxLength(512) adminAccountPassword?: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('drive-lock')
export class DriveLockController {
  constructor(private readonly driveLock: DriveLockService) {}

  @Get('status')
  @Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
  status() {
    return this.driveLock.status();
  }

  @Post('configure')
  @Roles(Role.ADMIN)
  configure(@Body() body: ConfigureDriveLockDto, @Req() request: AuthenticatedRequest) {
    return this.driveLock.configure(this.user(request), body);
  }

  @Post('unlock')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  unlock(@Body() body: UnlockDriveDto, @Req() request: AuthenticatedRequest) {
    return this.driveLock.unlock(this.user(request), body);
  }

  @Post('lock')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  lock(@Req() request: AuthenticatedRequest) {
    return this.driveLock.lockNow(this.user(request));
  }

  @Delete('saved-password')
  @Roles(Role.ADMIN)
  forgetSaved(@Req() request: AuthenticatedRequest) {
    return this.driveLock.forgetSavedPassword(this.user(request));
  }

  @Post('reset-password')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  resetPassword(@Body() body: ResetDrivePasswordDto, @Req() request: AuthenticatedRequest) {
    return this.driveLock.resetPassword(this.user(request), body);
  }

  @Post('disable')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  disable(@Body() body: DisableDriveLockDto, @Req() request: AuthenticatedRequest) {
    return this.driveLock.disable(this.user(request), body);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
