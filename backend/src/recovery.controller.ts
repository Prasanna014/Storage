import { Body, Controller, Get, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { RecoveryService } from './recovery.service';

class RebuildMirrorDto {
  @IsOptional()
  @IsIn(['hdd', 'pi-local'])
  source?: 'hdd' | 'pi-local';

  @IsOptional()
  @IsBoolean()
  preview?: boolean;

  @IsOptional()
  @IsBoolean()
  confirmOverwriteNewer?: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('recovery')
@Roles(Role.ADMIN)
export class RecoveryController {
  constructor(private readonly recoveryService: RecoveryService) {}

  @Get('status')
  status() {
    return this.recoveryService.status();
  }

  @Post('sync')
  sync(@Req() request: AuthenticatedRequest) {
    return this.recoveryService.syncMetadataMirrors(this.user(request).id);
  }

  @Post('verify')
  verify(@Req() request: AuthenticatedRequest) {
    return this.recoveryService.verify(this.user(request));
  }

  @Post('rebuild')
  rebuild(@Req() request: AuthenticatedRequest, @Body() body: RebuildMirrorDto) {
    if (body.preview) {
      return this.recoveryService.previewRebuild(body.source ?? 'hdd');
    }
    return this.recoveryService.rebuildFromMirror(this.user(request).id, body.source ?? 'hdd', {
      confirmOverwriteNewer: body.confirmOverwriteNewer,
    });
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
