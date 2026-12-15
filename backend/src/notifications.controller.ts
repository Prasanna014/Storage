import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { NotificationsService } from './notifications.service';

class MarkReadDto {
  @IsOptional() @IsString() @MaxLength(64) id?: string;
  @IsOptional() @IsBoolean() all?: boolean;
}

class ClearNotificationsDto {
  @IsIn(['read', 'all']) mode!: 'read' | 'all';
}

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

  @Post('notifications/read')
  @HttpCode(200)
  markRead(@Body() body: MarkReadDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.notifications.markRead(request.user, body);
  }

  @Post('notifications/clear')
  @HttpCode(200)
  clear(@Body() body: ClearNotificationsDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.notifications.clearNotifications(request.user, body.mode);
  }

  @Delete('notifications/:id')
  @HttpCode(200)
  dismiss(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.notifications.dismissOne(request.user, id);
  }

  @Get('security/summary')
  @Roles(Role.ADMIN)
  securitySummary() {
    return this.notifications.securitySummary();
  }
}
