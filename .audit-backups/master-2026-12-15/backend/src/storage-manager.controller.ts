import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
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
}