import { Controller, Get, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { HardwareHealthService } from './hardware-health.service';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('hardware')
export class HardwareHealthController {
  constructor(private readonly hardwareHealth: HardwareHealthService) {}

  @Get('health')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  health() {
    return this.hardwareHealth.health();
  }

  @Post('safe-shutdown')
  @Roles(Role.ADMIN)
  safeShutdown(@Req() request: AuthenticatedRequest) {
    return this.hardwareHealth.safePowerAction(this.user(request), 'shutdown');
  }

  @Post('safe-reboot')
  @Roles(Role.ADMIN)
  safeReboot(@Req() request: AuthenticatedRequest) {
    return this.hardwareHealth.safePowerAction(this.user(request), 'reboot');
  }

  @Post('safe-eject')
  @Roles(Role.ADMIN)
  safeEject(@Req() request: AuthenticatedRequest) {
    return this.hardwareHealth.safePowerAction(this.user(request), 'unmount');
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
