import { Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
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
      await this.authService.login(actor.username, body.accountPassword, request.ip ?? 'vault-change');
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

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
