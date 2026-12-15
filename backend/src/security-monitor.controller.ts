import { Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { SecurityMonitorService } from './security-monitor.service';

class UnblockIpDto {
  @IsString() @MinLength(3) @MaxLength(64) ipAddress!: string;
}

class ToggleAutoProtectDto {
  @IsBoolean() enabled!: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('security/agent')
@Roles(Role.ADMIN)
export class SecurityMonitorController {
  constructor(private readonly monitor: SecurityMonitorService) {}

  @Get('status')
  status() {
    return this.monitor.status();
  }

  @Get('verify-chain')
  verifyChain() {
    return this.monitor.verifyAuditChain();
  }

  @Post('scan')
  @HttpCode(200)
  scan() {
    return this.monitor.runSweep('manual');
  }

  @Post('unblock-ip')
  @HttpCode(200)
  unblockIp(@Body() body: UnblockIpDto, @Req() request: AuthenticatedRequest) {
    return this.monitor.manualUnblockIp(this.user(request).id, body.ipAddress.trim());
  }

  @Post('auto-protect')
  @HttpCode(200)
  toggleAutoProtect(@Body() body: ToggleAutoProtectDto, @Req() request: AuthenticatedRequest) {
    return this.monitor.setAutoProtect(this.user(request).id, body.enabled);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
