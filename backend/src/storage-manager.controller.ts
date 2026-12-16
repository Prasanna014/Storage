import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Roles } from './auth.decorators';
import { Role } from './auth.types';
import { StorageManagerService } from './storage-manager.service';

class RegisterStorageDto {
  @IsString() mountPoint!: string;
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  expectedUuid!: string;
}

class RemountStorageDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  device?: string;

  @IsOptional()
  @IsBoolean()
  forceRemount?: boolean;
}

@Controller('storage/manager')
@Roles(Role.ADMIN)
export class StorageManagerController {
  constructor(private readonly storageManager: StorageManagerService) {}

  @Get('devices')
  devices() { return this.storageManager.discover(); }

  @Get('registrations')
  registrations() { return this.storageManager.registrations(); }

  @Post('register')
  register(@Body() body: RegisterStorageDto) { return this.storageManager.register(body.mountPoint, body.expectedUuid); }

  @Post('remount')
  @HttpCode(200)
  remount(@Body() body: RemountStorageDto = {}) {
    return this.storageManager.remountExternalDrive(body);
  }
}
