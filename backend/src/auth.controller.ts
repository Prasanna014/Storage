import { Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { Public } from './auth.decorators';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';

class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string;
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

type AuthenticatedRequest = Request & { user?: AuthenticatedUser; token?: { jti: string; exp: number } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() credentials: LoginDto, @Req() request: Request) {
    return this.authService.login(credentials.username, credentials.password, request.ip ?? 'unknown');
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
}