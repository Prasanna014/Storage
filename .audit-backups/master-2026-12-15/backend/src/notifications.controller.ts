import { Controller, Get, Req, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { NotificationsService } from './notifications.service';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller()
@Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications')
  list(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.notifications.notificationsForUser(request.user);
  }

  @Get('security/summary')
  @Roles(Role.ADMIN)
  securitySummary() {
    return this.notifications.securitySummary();
  }
}
