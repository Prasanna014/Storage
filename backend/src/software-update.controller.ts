import { Body, Controller, Get, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsObject, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { SoftwareUpdateService } from './software-update.service';

class ManifestDto {
  @IsString() @MinLength(1) @MaxLength(32) version!: string;
  @IsString() @MinLength(1) @MaxLength(32) minCompatibleVersion!: string;
  @IsArray() @IsString({ each: true }) supportedArchitectures!: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) supportedPlatforms?: string[];
  @IsString() @MinLength(64) @MaxLength(64) packageSha256!: string;
  @IsString() @MaxLength(1000) releaseNotes!: string;
  @IsString() @MinLength(10) @MaxLength(64) publishedAt!: string;
  @IsString() @MinLength(32) @MaxLength(512) signatureBase64!: string;
}

class VerifyUpdateDto {
  @IsObject()
  @ValidateNested()
  @Type(() => ManifestDto)
  manifest!: ManifestDto;

  @IsString()
  @MinLength(1)
  packageContentBase64!: string;
}

class ApplyUpdateDto {
  @IsOptional() @IsBoolean() ownerApproved?: boolean;
  @IsOptional() @IsBoolean() simulateHealthCheckFailure?: boolean;
}

class UpdatePolicyDto {
  @IsBoolean() requireOwnerApproval!: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('updates')
@Roles(Role.ADMIN)
export class SoftwareUpdateController {
  constructor(private readonly updates: SoftwareUpdateService) {}

  @Get('status')
  status() {
    return this.updates.status();
  }

  @Post('policy')
  @HttpCode(200)
  policy(@Body() body: UpdatePolicyDto, @Req() request: AuthenticatedRequest) {
    return this.updates.setRequireOwnerApproval(this.actor(request), body.requireOwnerApproval, request.ip ?? 'unknown');
  }

  @Post('verify')
  @HttpCode(200)
  verify(@Body() body: VerifyUpdateDto, @Req() request: AuthenticatedRequest) {
    return this.updates.verifyAndStageUpdate(this.actor(request), body, request.ip ?? 'unknown');
  }

  @Post(':id/apply')
  @HttpCode(200)
  apply(@Param('id') id: string, @Body() body: ApplyUpdateDto, @Req() request: AuthenticatedRequest) {
    return this.updates.applyStagedUpdate(this.actor(request), id, body, request.ip ?? 'unknown');
  }

  @Post(':id/rollback')
  @HttpCode(200)
  rollback(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.updates.rollbackUpdate(this.actor(request), id, request.ip ?? 'unknown');
  }

  private actor(request: AuthenticatedRequest): AuthenticatedUser {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
