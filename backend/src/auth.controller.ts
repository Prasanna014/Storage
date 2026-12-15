import { Body, Controller, Delete, Get, HttpCode, Optional, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Public, Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { DeviceGuardianService } from './device-guardian.service';

class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  mfaCode?: string;
}

class RefreshTokenDto {
  @IsString()
  @MinLength(24)
  @MaxLength(512)
  refreshToken!: string;
}

class MfaEnableDto {
  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

class MfaDisableDto {
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  currentPassword!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(32)
  code!: string;
}

class RecoveryCodePasswordResetDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  username!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(32)
  recoveryCode!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(512)
  newPassword!: string;
}

class OtpRequestDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  identifier!: string;

  @IsOptional()
  @IsIn(['LOGIN', 'PASSWORD_RESET'])
  purpose?: 'LOGIN' | 'PASSWORD_RESET';
}

class OtpVerifyDto {
  @IsUUID('4')
  challengeId!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

class PasswordResetConfirmDto extends OtpVerifyDto {
  @IsString()
  @MinLength(12)
  @MaxLength(512)
  newPassword!: string;
}

class PasswordSetupDto {
  @IsString()
  @MinLength(12)
  @MaxLength(512)
  password!: string;
}

class PasswordChangeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  currentPassword!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(512)
  newPassword!: string;
}

class ProfileUpdateDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;
}

class DeviceTrustDto {
  @IsBoolean()
  trusted!: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser; token?: { jti: string; exp: number } };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly deviceGuardian?: DeviceGuardianService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() credentials: LoginDto, @Req() request: Request) {
    return this.authService.login(
      credentials.username,
      credentials.password,
      request.ip ?? 'unknown',
      request.get('user-agent') ?? 'Unknown Device',
      credentials.mfaCode,
    );
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() body: RefreshTokenDto, @Req() request: Request) {
    return this.authService.rotateRefreshToken(
      body.refreshToken,
      request.ip ?? 'unknown',
      request.get('user-agent') ?? 'Unknown Device',
      (deviceId, userId, ip) => this.deviceGuardian?.assertDeviceStillApprovedForRefresh(deviceId, userId, ip),
    );
  }

  @Public()
  @Post('otp/request')
  @HttpCode(200)
  requestOtp(@Body() body: OtpRequestDto, @Req() request: Request) {
    return this.authService.requestOtp(body.identifier, body.purpose ?? 'LOGIN', request.ip ?? 'unknown');
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  verifyOtp(@Body() body: OtpVerifyDto, @Req() request: Request) {
    return this.authService.verifyOtpLogin(
      body.challengeId,
      body.code,
      request.ip ?? 'unknown',
      request.get('user-agent') ?? 'Unknown Device',
    );
  }

  @Public()
  @Post('password/reset-request')
  @HttpCode(200)
  requestPasswordReset(@Body() body: OtpRequestDto, @Req() request: Request) {
    return this.authService.requestOtp(body.identifier, 'PASSWORD_RESET', request.ip ?? 'unknown');
  }

  @Public()
  @Post('password/reset-confirm')
  @HttpCode(204)
  async confirmPasswordReset(@Body() body: PasswordResetConfirmDto, @Req() request: Request) {
    await this.authService.confirmPasswordResetWithOtp(body.challengeId, body.code, body.newPassword, request.ip ?? 'unknown');
  }

  @Public()
  @Post('password/reset-recovery')
  @HttpCode(200)
  resetWithRecoveryCode(@Body() body: RecoveryCodePasswordResetDto, @Req() request: Request) {
    return this.authService.resetOwnerPasswordWithRecoveryCode(
      body.username,
      body.recoveryCode,
      body.newPassword,
      request.ip ?? 'unknown',
    );
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Req() request: AuthenticatedRequest) {
    if (!request.user || !request.token) throw new UnauthorizedException('Session is invalid');
    this.authService.logout(request.token.jti, request.token.exp, request.user.id, request.ip ?? 'unknown');
  }

  @Get('me')
  me(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }

  @Patch('profile')
  updateProfile(@Body() body: ProfileUpdateDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.updateProfile(request.user.id, body, request.ip ?? 'unknown');
  }

  @Post('password/setup')
  @HttpCode(204)
  async completePasswordSetup(@Body() body: PasswordSetupDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    await this.authService.completePasswordSetup(request.user.id, body.password, request.ip ?? 'unknown');
  }

  @Post('password/change')
  @HttpCode(204)
  async changePassword(@Body() body: PasswordChangeDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    await this.authService.changePassword(request.user.id, body.currentPassword, body.newPassword, request.ip ?? 'unknown');
  }

  @Get('sessions')
  mySessions(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.listActiveSessions(request.user, false).map((s) => ({
      ...s,
      current: s.jti === request.token?.jti,
    }));
  }

  @Get('sessions/all')
  @Roles(Role.ADMIN)
  allSessions(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.listActiveSessions(request.user, true).map((s) => ({
      ...s,
      current: s.jti === request.token?.jti,
    }));
  }

  @Delete('sessions/:jti')
  terminateSession(@Param('jti') jti: string, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.terminateSession(request.user, jti, request.ip ?? 'unknown');
  }

  @Get('devices')
  devices(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.listDevices(request.user, request.user.role === Role.ADMIN);
  }

  @Post('devices/:id/trust')
  @HttpCode(200)
  trustDevice(@Param('id') id: string, @Body() body: DeviceTrustDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.setDeviceTrust(request.user, id, body.trusted, request.ip ?? 'unknown');
  }

  @Delete('devices/:id')
  @HttpCode(204)
  removeDevice(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    this.authService.removeDevice(request.user, id, request.ip ?? 'unknown');
  }

  @Get('mfa/status')
  mfaStatus(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.getMfaStatus(request.user.id);
  }

  @Post('mfa/setup')
  @HttpCode(200)
  mfaSetup(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.setupMfa(request.user.id, request.ip ?? 'unknown');
  }

  @Post('mfa/enable')
  @HttpCode(200)
  mfaEnable(@Body() body: MfaEnableDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.enableMfa(request.user.id, body.code, request.ip ?? 'unknown');
  }

  @Post('mfa/disable')
  @HttpCode(200)
  mfaDisable(@Body() body: MfaDisableDto, @Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.disableMfa(request.user.id, body.currentPassword, body.code, request.ip ?? 'unknown');
  }

  @Get('recovery-codes/status')
  @Roles(Role.ADMIN)
  recoveryCodesStatus(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.getOwnerRecoveryCodesStatus(request.user.id);
  }

  @Post('recovery-codes/generate')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  generateRecoveryCodes(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.generateOwnerRecoveryCodes(request.user.id, request.ip ?? 'unknown', 'owner_manual_or_initial');
  }

  @Post('recovery-codes/acknowledge')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  acknowledgeRecoveryCodes(@Req() request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return this.authService.acknowledgeOwnerRecoveryCodes(request.user.id, request.ip ?? 'unknown');
  }
}
