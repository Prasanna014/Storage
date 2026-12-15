import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Public, Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { OnboardingService } from './onboarding.service';
import { WifiService } from './wifi.service';

class SetupScanWifiDto {
  @IsOptional() @IsString() @MaxLength(64) claimCode?: string;
}

class SetupConnectWifiDto {
  @IsOptional() @IsString() @MaxLength(64) claimCode?: string;
  @IsString() @MinLength(1) @MaxLength(32) ssid!: string;
  @IsOptional() @IsString() @MaxLength(63) password?: string;
}

class AdminConnectWifiDto {
  @IsString() @MinLength(1) @MaxLength(32) ssid!: string;
  @IsOptional() @IsString() @MaxLength(63) password?: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('wifi')
export class WifiController {
  constructor(
    private readonly wifiService: WifiService,
    private readonly onboarding: OnboardingService,
  ) {}

  /** Non-sensitive setup info for first-time unboxing / Setup Hotspot discovery */
  @Public()
  @Get('setup/info')
  setupInfo() {
    return this.wifiService.setupInfo();
  }

  /** Strictly gated to unclaimed boxes + valid physical Claim Code (blocks neighbors!) */
  @Public()
  @Post('setup/scan')
  @HttpCode(200)
  setupScan(@Body() body: SetupScanWifiDto) {
    this.onboarding.assertValidSetupClaimCode(body.claimCode);
    return this.wifiService.scanNetworks();
  }

  /** Strictly gated to unclaimed boxes + valid physical Claim Code (blocks neighbors!) */
  @Public()
  @Post('setup/connect')
  @HttpCode(200)
  setupConnect(@Body() body: SetupConnectWifiDto) {
    this.onboarding.assertValidSetupClaimCode(body.claimCode);
    return this.wifiService.connectToWifi('factory-setup', body.ssid, body.password);
  }

  @Get('status')
  @Roles(Role.ADMIN)
  status() {
    return this.wifiService.status();
  }

  @Get('scan')
  @Roles(Role.ADMIN)
  scan() {
    return this.wifiService.scanNetworks();
  }

  @Get('saved')
  @Roles(Role.ADMIN)
  saved() {
    return this.wifiService.listSavedProfiles();
  }

  @Post('connect')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  connect(@Body() body: AdminConnectWifiDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.wifiService.connectToWifi(actor.id, body.ssid, body.password);
  }

  @Delete('saved/:name')
  @Roles(Role.ADMIN)
  forget(@Param('name') name: string, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.wifiService.forgetSavedProfile(actor.id, name);
  }

  @Post('hotspot/start')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  startHotspot(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.wifiService.startSetupHotspot(actor.id);
  }

  @Post('hotspot/stop')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  stopHotspot(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.wifiService.stopSetupHotspot(actor.id);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
