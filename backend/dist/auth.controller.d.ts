import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
declare class LoginDto {
    username: string;
    password: string;
}
declare class OtpRequestDto {
    identifier: string;
    purpose?: 'LOGIN' | 'PASSWORD_RESET';
}
declare class OtpVerifyDto {
    challengeId: string;
    code: string;
}
declare class PasswordResetConfirmDto extends OtpVerifyDto {
    newPassword: string;
}
declare class PasswordSetupDto {
    password: string;
}
declare class PasswordChangeDto {
    currentPassword: string;
    newPassword: string;
}
declare class ProfileUpdateDto {
    displayName?: string;
    email?: string;
    phone?: string;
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
    requestOtp(body: OtpRequestDto, request: Request): Promise<{
        devCode?: string | undefined;
        challengeId: string;
        channel: "email" | "phone" | "account";
        maskedDestination: string;
        expiresInSeconds: number;
        deliveryMode: "webhook" | "local-dev" | "unconfigured";
    }>;
    verifyOtp(body: OtpVerifyDto, request: Request): Promise<{
        accessToken: string;
        user: AuthenticatedUser;
    }>;
    requestPasswordReset(body: OtpRequestDto, request: Request): Promise<{
        devCode?: string | undefined;
        challengeId: string;
        channel: "email" | "phone" | "account";
        maskedDestination: string;
        expiresInSeconds: number;
        deliveryMode: "webhook" | "local-dev" | "unconfigured";
    }>;
    confirmPasswordReset(body: PasswordResetConfirmDto, request: Request): Promise<void>;
    logout(request: AuthenticatedRequest): void;
    me(request: AuthenticatedRequest): Express.User & AuthenticatedUser;
    updateProfile(body: ProfileUpdateDto, request: AuthenticatedRequest): Promise<AuthenticatedUser>;
    completePasswordSetup(body: PasswordSetupDto, request: AuthenticatedRequest): Promise<void>;
    changePassword(body: PasswordChangeDto, request: AuthenticatedRequest): Promise<void>;
}
export {};
