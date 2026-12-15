import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { StorageSecurityService } from './storage-security.service';

class StorageCredentialDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password!: string;

  @IsOptional()
  @IsBoolean()
  trustedForAutoUnlock?: boolean;
}

class UnlockStorageDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password?: string;

  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('storage/devices')
@Roles(Role.ADMIN)
export class StorageSecurityController {
  constructor(private readonly storageSecurity: StorageSecurityService) {}

  @Get()
  listDevices() {
    return this.storageSecurity.listDevices();
  }

  @Get(':id')
  device(@Param('id') id: string) {
    return this.storageSecurity.device(id);
  }

  @Post(':id/credentials')
  storeCredential(@Param('id') id: string, @Body() body: StorageCredentialDto, @Req() request: AuthenticatedRequest) {
    return this.storageSecurity.storeCredential(this.user(request), id, body.password, body.trustedForAutoUnlock ?? false);
  }

  @Delete(':id/credentials')
  @HttpCode(204)
  removeCredential(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    this.storageSecurity.removeCredential(this.user(request), id);
  }

  @Post(':id/unlock')
  unlock(@Param('id') id: string, @Body() body: UnlockStorageDto, @Req() request: AuthenticatedRequest) {
    return this.storageSecurity.unlock(this.user(request), id, body.password, body.remember ?? false);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}