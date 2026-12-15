import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { Request, Response } from 'express';
import { Public, Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { DeviceGuardianService, GuardianDeviceType } from './device-guardian.service';

class PairingRegisterDto {
  @IsUUID('4')
  challengeId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  deviceName!: string;

  @IsIn(['ios', 'android', 'web', 'desktop', 'other'])
  deviceType!: GuardianDeviceType;

  @IsString()
  @MinLength(40)
  @MaxLength(1024)
  publicKeyPem!: string;

  @IsString()
  @MinLength(32)
  @MaxLength(512)
  signatureBase64!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  mfaCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  setupPassword?: string;
}

class AuthChallengeDto {
  @IsUUID('4')
  deviceId!: string;
}

class AuthTokenDto {
  @IsUUID('4')
  deviceId!: string;

  @IsUUID('4')
  challengeId!: string;

  @IsString()
  @MinLength(32)
  @MaxLength(512)
  signatureBase64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  mfaCode?: string;
}

class DevicePermissionsDto {
  @IsOptional() @IsBoolean() canAccessFiles?: boolean;
  @IsOptional() @IsBoolean() canUpload?: boolean;
  @IsOptional() @IsBoolean() canShare?: boolean;
  @IsOptional() @IsBoolean() canAdmin?: boolean;
}

class ApproveDeviceDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DevicePermissionsDto)
  permissions?: DevicePermissionsDto;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expiresAt?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(8760)
  durationHours?: number;
}

class UpdateDeviceDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  deviceName?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DevicePermissionsDto)
  permissions?: DevicePermissionsDto;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expiresAt?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(8760)
  durationHours?: number;
}

class AppLockDto {
  @IsBoolean()
  locked!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  reason?: string;
}

class ClearGuardianNotificationsDto {
  @IsIn(['read', 'all'])
  mode!: 'read' | 'all';
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('guardian')
export class DeviceGuardianController {
  constructor(private readonly guardian: DeviceGuardianService) {}

  // ---- Public cryptographic enrollment & challenge-response endpoints ----

  @Public()
  @Post('pairing/challenge')
  @HttpCode(200)
  pairingChallenge(@Req() request: Request) {
    return this.guardian.createPairingChallenge(request.ip ?? 'unknown');
  }

  @Public()
  @Post('pairing/register')
  @HttpCode(200)
  registerDevice(@Body() body: PairingRegisterDto, @Req() request: Request) {
    return this.guardian.registerDeviceWithChallenge(
      body,
      request.ip ?? 'unknown',
      request.get('user-agent') ?? 'MyNAS Companion',
    );
  }

  @Public()
  @Post('auth/challenge')
  @HttpCode(200)
  authChallenge(@Body() body: AuthChallengeDto, @Req() request: Request) {
    return this.guardian.createAuthChallenge(body.deviceId, request.ip ?? 'unknown');
  }

  @Public()
  @Post('auth/token')
  @HttpCode(200)
  authToken(@Body() body: AuthTokenDto, @Req() request: Request) {
    return this.guardian.authenticateDeviceWithChallenge(
      body,
      request.ip ?? 'unknown',
      request.get('user-agent') ?? 'Approved Device',
    );
  }

  // ---- Owner Security Dashboard endpoints ----

  @Get('overview')
  @Roles(Role.ADMIN)
  overview(@Req() request: AuthenticatedRequest) {
    return this.guardian.overview(this.actor(request));
  }

  @Get('devices')
  @Roles(Role.ADMIN)
  devices(@Req() request: AuthenticatedRequest) {
    return this.guardian.listDevices(this.actor(request));
  }

  @Post('devices/:id/approve')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  approve(@Param('id') id: string, @Body() body: ApproveDeviceDto, @Req() request: AuthenticatedRequest) {
    return this.guardian.approveDevice(this.actor(request), id, body, request.ip ?? 'unknown');
  }

  @Post('devices/:id/reject')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  reject(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.guardian.rejectDevice(this.actor(request), id, request.ip ?? 'unknown');
  }

  @Post('devices/:id/revoke')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  revoke(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.guardian.revokeDevice(this.actor(request), id, request.ip ?? 'unknown');
  }

  @Patch('devices/:id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() body: UpdateDeviceDto, @Req() request: AuthenticatedRequest) {
    return this.guardian.updateDevice(this.actor(request), id, body, request.ip ?? 'unknown');
  }

  @Post('devices/:id/terminate-sessions')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  terminateSessions(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.guardian.terminateDeviceSessions(this.actor(request), id, request.ip ?? 'unknown');
  }

  @Get('network')
  @Roles(Role.ADMIN)
  network() {
    return this.guardian.inspectNetworkSecurity();
  }

  @Get('storage')
  @Roles(Role.ADMIN)
  storage() {
    return this.guardian.inspectStorageSecurity();
  }

  @Get('events')
  @Roles(Role.ADMIN)
  events(@Query('limit') limit?: string) {
    return {
      chain: this.guardian.verifyGuardianEventChain(),
      events: this.guardian.listEvents(limit ? Number(limit) : 100),
    };
  }

  @Get('notifications')
  @Roles(Role.ADMIN)
  notifications(@Query('limit') limit?: string) {
    return this.guardian.listNotifications(limit ? Number(limit) : 100);
  }

  @Post('notifications/:id/ack')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  ackNotification(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.guardian.acknowledgeNotification(this.actor(request), id);
  }

  @Post('notifications/ack-all')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  ackAll() {
    return this.guardian.acknowledgeAllNotifications();
  }

  @Post('notifications/clear')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  clearNotifications(@Body() body: ClearGuardianNotificationsDto) {
    return this.guardian.clearNotifications(body.mode);
  }

  @Delete('notifications/:id')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  removeNotification(@Param('id') id: string) {
    return this.guardian.removeNotification(id);
  }

  @Post('app-lock')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  appLock(@Body() body: AppLockDto, @Req() request: AuthenticatedRequest) {
    return this.guardian.setAppLock(this.actor(request), body.locked, body.reason, request.ip ?? 'unknown');
  }

  @Get('export-logs')
  @Roles(Role.ADMIN)
  exportLogs(@Req() request: AuthenticatedRequest, @Res() response: Response) {
    const bundle = this.guardian.exportSanitizedLogs(this.actor(request));
    const dateStamp = new Date().toISOString().slice(0, 10);
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="mynas-security-logs-${dateStamp}.json"`);
    response.send(JSON.stringify(bundle, null, 2));
  }

  private actor(request: AuthenticatedRequest): AuthenticatedUser {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
