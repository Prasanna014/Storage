import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
declare class LoginDto {
    username: string;
    password: string;
}
declare class PasswordSetupDto {
    password: string;
}
declare class PasswordChangeDto {
    currentPassword: string;
    newPassword: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
    token?: {
        jti: string;
        exp: number;
    };
};
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    login(credentials: LoginDto, request: Request): Promise<{
        accessToken: string;
        user: AuthenticatedUser;
    }>;
    logout(request: AuthenticatedRequest): void;
    me(request: AuthenticatedRequest): Express.User & AuthenticatedUser;
    completePasswordSetup(body: PasswordSetupDto, request: AuthenticatedRequest): Promise<void>;
    changePassword(body: PasswordChangeDto, request: AuthenticatedRequest): Promise<void>;
}
export {};
