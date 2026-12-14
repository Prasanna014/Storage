import { Body, Controller, Get, Param, Post, Put, Req, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';

class QuotaDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  limitBytes!: number;
}

class EqualAllocationDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  userIds?: string[];
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('family/storage')
export class FamilyStorageController {
  constructor(private readonly familyStorage: FamilyStorageService) {}

  @Get('me')
  @Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
  myUsage(@Req() request: AuthenticatedRequest) {
    return this.familyStorage.usage(this.user(request).id);
  }

  @Get('summary')
  @Roles(Role.ADMIN)
  summary() { return this.familyStorage.familySummary(); }

  @Post('allocate-equal')
  @Roles(Role.ADMIN)
  allocateEqual(@Body() body: EqualAllocationDto, @Req() request: AuthenticatedRequest) {
    return this.familyStorage.allocateEqual(this.user(request).id, body.userIds);
  }

  @Get('users/:id')
  @Roles(Role.ADMIN)
  usage(@Param('id') id: string) { return this.familyStorage.usage(id); }

  @Put('users/:id/quota')
  @Roles(Role.ADMIN)
  setQuota(@Param('id') id: string, @Body() body: QuotaDto, @Req() request: AuthenticatedRequest) {
    return this.familyStorage.setQuota(this.user(request).id, id, body.limitBytes);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
