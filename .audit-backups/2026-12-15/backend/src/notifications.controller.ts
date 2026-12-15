import { Controller, Get } from '@nestjs/common';
import { Roles } from './auth.decorators';
import { Role } from './auth.types';
import { NotificationsService } from './notifications.service';

@Controller()
@Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications')
  list() { return this.notifications.notifications(); }

  @Get('security/summary')
  @Roles(Role.ADMIN)
  securitySummary() { return this.notifications.securitySummary(); }
}