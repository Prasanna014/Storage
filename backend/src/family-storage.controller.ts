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
@Roles(Role.ADMIN)
export class FamilyStorageController {
  constructor(private readonly familyStorage: FamilyStorageService) {}

  @Get('summary')
  summary() { return this.familyStorage.familySummary(); }

  @Post('allocate-equal')
  allocateEqual(@Body() body: EqualAllocationDto, @Req() request: AuthenticatedRequest) {
    return this.familyStorage.allocateEqual(this.user(request).id, body.userIds);
  }

  @Get('users/:id')
  usage(@Param('id') id: string) { return this.familyStorage.usage(id); }

  @Put('users/:id/quota')
  setQuota(@Param('id') id: string, @Body() body: QuotaDto, @Req() request: AuthenticatedRequest) {
    return this.familyStorage.setQuota(this.user(request).id, id, body.limitBytes);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}