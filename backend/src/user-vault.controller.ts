import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { NasService } from './nas.service';
import { UserVaultService } from './user-vault.service';

class EnableVaultDto {
  @IsString() @MinLength(6) @MaxLength(512) password!: string;
  @IsOptional() @IsBoolean() encryptExisting?: boolean;
}

class ToggleVaultDto {
  @IsBoolean() enabled!: boolean;
}

class ChangeVaultPasswordDto {
  @IsOptional() @IsString() @MaxLength(512) currentVaultPassword?: string;
  @IsOptional() @IsString() @MaxLength(512) accountPassword?: string;
  @IsString() @MinLength(6) @MaxLength(512) newVaultPassword!: string;
}

class IdsPinDto {
  @IsString() @Matches(/^\d{4,6}$/) pin!: string;
  @IsOptional() @IsString() @Matches(/^\d{4,6}$/) currentPin?: string;
}

class ResetIdsPinDto {
  @IsString() @Matches(/^\d{4,6}$/) newPin!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(512) accountPassword?: string;
  @IsOptional() @IsUUID('4') otpChallengeId?: string;
  @IsOptional() @IsString() @Matches(/^\d{6}$/) otpCode?: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('vault')
@Roles(Role.ADMIN, Role.FAMILY_USER, Role.TEMPORARY_USER)
export class UserVaultController {
  constructor(
    private readonly userVault: UserVaultService,
    private readonly nasService: NasService,
    private readonly authService: AuthService,
  ) {}

  @Get('status')
  status(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const counts = this.nasService.userVaultFileCounts(actor.id);
    return {
      ...this.userVault.getPublicStatus(actor.id, actor.username),
      ...counts,
    };
  }

  @Get('recovery-info')
  recoveryInfo(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const pub = this.userVault.getPublicStatus(actor.id, actor.username);
    return {
      username: actor.username,
      vaultConfigured: pub.initialized,
      vaultEnabled: pub.enabled,
      encryptionType: 'Server-side per-user AES-256-GCM at-rest vault (NOT client-side end-to-end encryption)',
      visibleMetadataNote: 'Folder structure, file names, MIME types, sizes, and thumbnails remain visible to the local NAS service for gallery previews and search.',
      vendorKeyAccess: 'None — the company has zero master decryption key and cannot access your files or vault password.',
      offlineRecoveryInstructions: [
        '1. Connect the external HDD/SSD to any Windows, Mac, or Linux computer.',
        '2. Open OPEN_MY_FILES_OFFLINE.html in the root of your drive using any modern browser (works 100% offline).',
        '3. Select your personal folder and enter your personal Vault Password to decrypt .mynasenc files locally in the browser.',
        '4. Store a written copy of your Vault Password and Account Recovery Codes in a safe physical location separate from the NAS.',
      ],
    };
  }

  @Post('enable')
  enable(@Body() body: EnableVaultDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    this.userVault.enableVaultForUser(actor.id, actor.username, body.password);
    let migratedCount = 0;
    if (body.encryptExisting !== false) {
      migratedCount = this.nasService.encryptExistingUserFiles(actor).encryptedCount;
    } else {
      this.nasService.refreshOfflinePortableCatalog();
    }
    return {
      ...this.userVault.getPublicStatus(actor.id, actor.username),
      ...this.nasService.userVaultFileCounts(actor.id),
      migratedCount,
    };
  }

  @Post('toggle')
  @HttpCode(200)
  toggle(@Body() body: ToggleVaultDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    this.userVault.setVaultEnabledFlag(actor.id, body.enabled);
    return {
      ...this.userVault.getPublicStatus(actor.id, actor.username),
      ...this.nasService.userVaultFileCounts(actor.id),
    };
  }

  @Post('change-password')
  @HttpCode(200)
  async changePassword(@Body() body: ChangeVaultPasswordDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    if (!body.currentVaultPassword && body.accountPassword) {
      const ok = await this.authService.verifyUserPassword(actor.id, body.accountPassword, request.ip ?? 'vault-change', 'vault-password-change');
      if (!ok) throw new UnauthorizedException('Account password is incorrect');
    }
    this.userVault.changeVaultPassword(actor.id, actor.username, body.newVaultPassword, body.currentVaultPassword);
    return {
      ...this.userVault.getPublicStatus(actor.id, actor.username),
      ...this.nasService.userVaultFileCounts(actor.id),
    };
  }

  @Post('encrypt-existing')
  @HttpCode(200)
  encryptExisting(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const result = this.nasService.encryptExistingUserFiles(actor);
    return {
      ...result,
      status: {
        ...this.userVault.getPublicStatus(actor.id, actor.username),
        ...this.nasService.userVaultFileCounts(actor.id),
      },
    };
  }

  @Post('decrypt-existing')
  @HttpCode(200)
  decryptExisting(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const result = this.nasService.decryptExistingUserFiles(actor);
    return {
      ...result,
      status: {
        ...this.userVault.getPublicStatus(actor.id, actor.username),
        ...this.nasService.userVaultFileCounts(actor.id),
      },
    };
  }

  @Get('pin/status')
  pinStatus(@Req() request: AuthenticatedRequest) {
    return this.userVault.getIdsPinStatus(this.user(request).id);
  }

  @Post('pin/set')
  @HttpCode(200)
  setPin(@Body() body: IdsPinDto, @Req() request: AuthenticatedRequest) {
    return this.userVault.setIdsPin(this.user(request).id, body.pin, body.currentPin);
  }

  @Post('pin/verify')
  @HttpCode(200)
  verifyPin(@Body() body: IdsPinDto, @Req() request: AuthenticatedRequest) {
    const valid = this.userVault.verifyIdsPin(this.user(request).id, body.pin);
    if (!valid) throw new UnauthorizedException('Incorrect Private IDs Vault PIN');
    return { unlocked: true };
  }

  @Post('pin/reset-otp')
  @HttpCode(200)
  requestPinResetOtp(@Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    return this.authService.requestOtp(actor.username, 'PIN_RESET', request.ip ?? 'unknown');
  }

  @Post('pin/reset')
  @HttpCode(200)
  async resetPin(@Body() body: ResetIdsPinDto, @Req() request: AuthenticatedRequest) {
    const actor = this.user(request);
    const ip = request.ip ?? 'unknown';
    let verified = false;
    if (body.accountPassword) {
      verified = await this.authService.verifyUserPassword(actor.id, body.accountPassword, ip, 'ids-pin-reset');
      if (!verified) throw new UnauthorizedException('Account password is incorrect');
    } else if (body.otpChallengeId && body.otpCode) {
      verified = this.authService.verifyPinResetOtp(actor.id, body.otpChallengeId, body.otpCode, ip);
    } else {
      throw new BadRequestException('Provide either your MyNAS account password or a 6-digit OTP to reset your Vault PIN');
    }
    if (!verified) throw new UnauthorizedException('Verification failed');
    return { ...this.userVault.setIdsPin(actor.id, body.newPin, undefined, true), reset: true };
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
