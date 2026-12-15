import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { DeviceGuardianService } from './device-guardian.service';
declare class LoginDto {
    username: string;
    password: string;
    mfaCode?: string;
}
declare class RefreshTokenDto {
    refreshToken: string;
}
declare class MfaEnableDto {
    code: string;
}
declare class MfaDisableDto {
    currentPassword: string;
    code: string;
}
declare class RecoveryCodePasswordResetDto {
    username: string;
    recoveryCode: string;
    newPassword: string;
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
declare class DeviceTrustDto {
    trusted: boolean;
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
    private readonly deviceGuardian?;
    constructor(authService: AuthService, deviceGuardian?: DeviceGuardianService | undefined);
    login(credentials: LoginDto, request: Request): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
        isNewDevice: boolean;
    }>;
    refresh(body: RefreshTokenDto, request: Request): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string | null;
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
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
        isNewDevice: boolean;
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
    resetWithRecoveryCode(body: RecoveryCodePasswordResetDto, request: Request): Promise<{
        reset: boolean;
        remainingCount: number;
        usedCount: number;
        reminderLevel: string;
        mandatoryRegenerate: boolean;
        message: string;
    }>;
    logout(request: AuthenticatedRequest): void;
    me(request: AuthenticatedRequest): Express.User & AuthenticatedUser;
    updateProfile(body: ProfileUpdateDto, request: AuthenticatedRequest): Promise<AuthenticatedUser>;
    completePasswordSetup(body: PasswordSetupDto, request: AuthenticatedRequest): Promise<void>;
    changePassword(body: PasswordChangeDto, request: AuthenticatedRequest): Promise<void>;
    mySessions(request: AuthenticatedRequest): {
        current: boolean;
        jti: string;
        userId: string;
        username: string;
        displayName: string;
        role: Role;
        ipAddress: string;
        userAgent: string;
        deviceId: string;
        deviceName: string;
        createdAt: string;
        lastSeenAt: string;
        expiresAt: string;
    }[];
    allSessions(request: AuthenticatedRequest): {
        current: boolean;
        jti: string;
        userId: string;
        username: string;
        displayName: string;
        role: Role;
        ipAddress: string;
        userAgent: string;
        deviceId: string;
        deviceName: string;
        createdAt: string;
        lastSeenAt: string;
        expiresAt: string;
    }[];
    terminateSession(jti: string, request: AuthenticatedRequest): {
        terminated: boolean;
        jti: string;
    };
    devices(request: AuthenticatedRequest): import("./auth.service").TrustedDeviceRecord[];
    trustDevice(id: string, body: DeviceTrustDto, request: AuthenticatedRequest): import("./auth.service").TrustedDeviceRecord;
    removeDevice(id: string, request: AuthenticatedRequest): void;
    mfaStatus(request: AuthenticatedRequest): {
        enabled: boolean;
        pendingSetup: boolean;
        enabledAt: string | null;
        remainingRecoveryCodes: number;
    };
    mfaSetup(request: AuthenticatedRequest): {
        secretBase32: string;
        otpauthUri: string;
        recoveryCodes: string[];
        message: string;
    };
    mfaEnable(body: MfaEnableDto, request: AuthenticatedRequest): {
        enabled: boolean;
        enabledAt: string;
        remainingRecoveryCodes: number;
    };
    mfaDisable(body: MfaDisableDto, request: AuthenticatedRequest): Promise<{
        enabled: boolean;
    }>;
    recoveryCodesStatus(request: AuthenticatedRequest): {
        initialized: boolean;
        remainingCount: number;
        totalIssued: number;
        usedCount: number;
        acknowledged: boolean;
        mustShowInitialSetup: boolean;
        reminderLevel: "none" | "initial_setup" | "low_2_left" | "mandatory_regenerate";
        mandatoryRegenerate: boolean;
        generatedAt: string | null;
        lastUsedAt: string | null;
    };
    generateRecoveryCodes(request: AuthenticatedRequest): {
        codes: string[];
        remainingCount: number;
        totalIssued: number;
        usedCount: number;
        acknowledged: boolean;
        generatedAt: string;
    };
    acknowledgeRecoveryCodes(request: AuthenticatedRequest): {
        initialized: boolean;
        remainingCount: number;
        totalIssued: number;
        usedCount: number;
        acknowledged: boolean;
        mustShowInitialSetup: boolean;
        reminderLevel: "none" | "initial_setup" | "low_2_left" | "mandatory_regenerate";
        mandatoryRegenerate: boolean;
        generatedAt: string | null;
        lastUsedAt: string | null;
    };
}
export {};
