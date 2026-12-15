import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Public, Roles } from './auth.decorators';
import { Role } from './auth.types';
import { OnboardingService } from './onboarding.service';

class ClaimApplianceDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,63}$/)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  displayName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsString()
  @MinLength(12)
  @MaxLength(512)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  applianceName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  claimCode?: string;
}

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Public()
  @Get('status')
  status(@Req() request: Request) {
    return this.onboardingService.status(request.get('host'), request.protocol);
  }

  @Public()
  @Post('claim')
  @HttpCode(201)
  claim(@Body() body: ClaimApplianceDto, @Req() request: Request) {
    return this.onboardingService.claimAppliance(body, request.ip ?? 'unknown');
  }

  @Get('qr-info')
  @Roles(Role.ADMIN, Role.FAMILY_USER)
  qrInfo(@Req() request: Request) {
    return this.onboardingService.qrInfo(request.get('host'), request.protocol);
  }
}
