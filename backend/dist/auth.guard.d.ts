import { CanActivate, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { DeviceGuardianService } from './device-guardian.service';
export declare class AuthGuard implements CanActivate {
    private readonly reflector;
    private readonly jwtService;
    private readonly authService;
    private readonly deviceGuardian?;
    constructor(reflector: Reflector, jwtService: JwtService, authService: AuthService, deviceGuardian?: DeviceGuardianService | undefined);
    canActivate(context: ExecutionContext): Promise<boolean>;
}
