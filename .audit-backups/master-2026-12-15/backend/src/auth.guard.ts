import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { IS_PUBLIC, ROLES } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser; token?: { jti: string; exp: number } };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly jwtService: JwtService, private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) throw new UnauthorizedException('Bearer token is required');
    try {
      const payload = await this.jwtService.verifyAsync<{ type?: string; sub: string; jti: string; exp: number; sv?: number }>(authorization.slice(7));
      // CRITICAL (V-01): Reject scoped media stream tickets or any non-access token from authenticating API routes
      if (payload.type && payload.type !== 'access') {
        throw new UnauthorizedException('Scoped media tickets cannot be used as API session tokens');
      }
      const user = await this.authService.authenticate(payload);
      const passwordSetupRoute = request.path === '/api/auth/me' || request.path === '/api/auth/password/setup' || request.path === '/api/auth/logout';
      if (user.passwordSetupRequired && !passwordSetupRoute) throw new ForbiddenException('Set a new password before accessing MyNAS');
      const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES, [context.getHandler(), context.getClass()]);
      if (requiredRoles?.length && !requiredRoles.includes(user.role)) throw new ForbiddenException('Your role cannot access this resource');
      request.user = user;
      request.token = { jti: payload.jti, exp: payload.exp };
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}