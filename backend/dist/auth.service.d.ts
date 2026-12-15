import { OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthenticatedUser, Role, UserPermissions } from './auth.types';
import { UserVaultService } from './user-vault.service';
export interface ManagedUser extends AuthenticatedUser {
    enabled: boolean;
    createdAt: string;
}
export interface CreateUserInput {
    username: string;
    displayName?: string;
    email?: string;
    phone?: string;
    password: string;
    role: Role;
    expiresAt?: string;
    enabled?: boolean;
    passwordSetupRequired?: boolean;
    permissions?: UserPermissions;
    folderEncryptionEnabled?: boolean;
}
export interface UpdateUserInput {
    username?: string;
    displayName?: string;
    email?: string | null;
    phone?: string | null;
    password?: string;
    role?: Role;
    expiresAt?: string | null;
    enabled?: boolean;
    permissions?: UserPermissions;
}
type OtpPurpose = 'LOGIN' | 'PASSWORD_RESET' | 'PIN_RESET';
export interface ActiveSessionRecord {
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
}
export interface TrustedDeviceRecord {
    id: string;
    userId: string;
    username: string;
    deviceName: string;
    userAgent: string;
    lastIpAddress: string;
    trusted: boolean;
    firstSeenAt: string;
    lastSeenAt: string;
}
export interface BlockedIpRecord {
    ipAddress: string;
    reason: string;
    blockedAt: string;
    expiresAt: string;
    automated: boolean;
}
export interface OwnerRecoveryCodeRecord {
    userId: string;
    codeHashes: string[];
    totalIssued: number;
    usedCount: number;
    acknowledged: boolean;
    generatedAt: string;
    lastUsedAt: string | null;
}
export declare class AuthService implements OnModuleInit {
    private readonly jwtService;
    private readonly userVault?;
    private readonly root;
    private readonly systemRoot;
    private readonly usersPath;
    private readonly revokedTokensPath;
    private readonly otpChallengesPath;
    private readonly activeSessionsPath;
    private readonly trustedDevicesPath;
    private readonly blockedIpsPath;
    private readonly refreshTokensPath;
    private readonly userMfaPath;
    private readonly ownerRecoveryCodesPath;
    private readonly auditPath;
    private readonly loginAttempts;
    private readonly ipLoginAttempts;
    private readonly otpRequests;
    private readonly lastSessionTouchMs;
    constructor(jwtService: JwtService, userVault?: UserVaultService | undefined);
    onModuleInit(): Promise<void>;
    login(username: string, password: string, ipAddress: string, userAgent?: string, mfaCode?: string, options?: {
        skipApprovedDeviceGate?: boolean;
    }): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
        isNewDevice: boolean;
    }>;
    verifyCredentialsForPairing(username: string, password: string, ipAddress: string, mfaCode?: string): Promise<AuthenticatedUser>;
    issueDeviceBoundTokens(userId: string, deviceId: string, deviceName: string, ipAddress: string, userAgent?: string, mfaCode?: string, skipMfaCheck?: boolean): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
    }>;
    rotateRefreshToken(rawRefreshToken: string, ipAddress: string, userAgent?: string, verifyDeviceApproved?: (deviceId: string, userId: string, ip: string) => void): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string | null;
    }>;
    revokeDeviceTokens(deviceId: string, actorId: string, ipAddress: string, reason?: string): {
        terminatedSessions: number;
        revokedRefreshTokens: number;
    };
    getMfaStatus(userId: string): {
        enabled: boolean;
        pendingSetup: boolean;
        enabledAt: string | null;
        remainingRecoveryCodes: number;
    };
    setupMfa(userId: string, ipAddress: string): {
        secretBase32: string;
        otpauthUri: string;
        recoveryCodes: string[];
        message: string;
    };
    enableMfa(userId: string, code: string, ipAddress: string): {
        enabled: boolean;
        enabledAt: string;
        remainingRecoveryCodes: number;
    };
    disableMfa(userId: string, currentPassword: string, code: string, ipAddress: string): Promise<{
        enabled: boolean;
    }>;
    getOwnerRecoveryCodesStatus(userId: string): {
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
    isMandatoryRecoveryRegenerationRequired(userId: string): boolean;
    generateOwnerRecoveryCodes(userId: string, ipAddress: string, reason?: string): {
        codes: string[];
        remainingCount: number;
        totalIssued: number;
        usedCount: number;
        acknowledged: boolean;
        generatedAt: string;
    };
    acknowledgeOwnerRecoveryCodes(userId: string, ipAddress: string): {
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
    resetOwnerPasswordWithRecoveryCode(identifier: string, recoveryCode: string, newPassword: string, ipAddress: string): Promise<{
        reset: boolean;
        remainingCount: number;
        usedCount: number;
        reminderLevel: string;
        mandatoryRegenerate: boolean;
        message: string;
    }>;
    private normalizeRecoveryCode;
    private assertMfaVerifiedIfEnabled;
    private mfaEncryptionKey;
    private encryptMfaSecret;
    private decryptMfaSecret;
    private createRefreshToken;
    private revokeUserSessions;
    verifyUserPassword(userId: string, password: string, ipAddress: string, reason?: string): Promise<boolean>;
    verifyPinResetOtp(userId: string, challengeId: string, code: string, ipAddress: string): boolean;
    requestOtp(identifier: string, purpose: OtpPurpose, ipAddress: string): Promise<{
        devCode?: string | undefined;
        challengeId: string;
        channel: "email" | "phone" | "account";
        maskedDestination: string;
        expiresInSeconds: number;
        deliveryMode: "webhook" | "local-dev" | "unconfigured";
    }>;
    verifyOtpLogin(challengeId: string, code: string, ipAddress: string, userAgent?: string): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
        isNewDevice: boolean;
    }>;
    confirmPasswordResetWithOtp(challengeId: string, code: string, newPassword: string, ipAddress: string): Promise<void>;
    issueStreamTicket(user: AuthenticatedUser, fileId: string): Promise<{
        ticket: string;
        expiresInSeconds: number;
    }>;
    verifyStreamTicket(ticket: string, fileId: string): Promise<AuthenticatedUser>;
    authenticate(payload: {
        sub?: string;
        jti?: string;
        sv?: number;
    }): Promise<AuthenticatedUser>;
    listActiveSessions(actor: AuthenticatedUser, includeAllForAdmin?: boolean): ActiveSessionRecord[];
    terminateSession(actor: AuthenticatedUser, jti: string, ipAddress: string): {
        terminated: boolean;
        jti: string;
    };
    listDevices(actor: AuthenticatedUser, includeAllForAdmin?: boolean): TrustedDeviceRecord[];
    setDeviceTrust(actor: AuthenticatedUser, deviceId: string, trusted: boolean, ipAddress: string): TrustedDeviceRecord;
    removeDevice(actor: AuthenticatedUser, deviceId: string, ipAddress: string): void;
    listBlockedIps(): BlockedIpRecord[];
    blockIp(ipAddress: string, reason: string, durationMinutes?: number, automated?: boolean): BlockedIpRecord;
    unblockIp(ipAddress: string, actorId: string): {
        unblocked: boolean;
        ipAddress: string;
    };
    private assertIpNotBlocked;
    private hasActiveAdminSessionFromIp;
    listUsers(): ManagedUser[];
    listManagedUsers(actor: AuthenticatedUser): ManagedUser[];
    getUser(id: string): ManagedUser;
    listActiveFamilyMembers(): {
        id: string;
        username: string;
        displayName: string;
        role: Role;
    }[];
    createUser(input: CreateUserInput, actorId: string, ipAddress: string, actorUsername?: string): Promise<ManagedUser>;
    createDelegatedTempUser(actor: AuthenticatedUser, input: Omit<CreateUserInput, 'role'>, ipAddress: string): Promise<ManagedUser>;
    extendTemporaryUser(actor: AuthenticatedUser, id: string, newExpiresAt: string, ipAddress: string): Promise<ManagedUser>;
    revokeTemporaryUser(actor: AuthenticatedUser, id: string, ipAddress: string): Promise<ManagedUser>;
    updateProfile(userId: string, input: {
        displayName?: string;
        email?: string | null;
        phone?: string | null;
    }, ipAddress: string): Promise<AuthenticatedUser>;
    updateUser(id: string, input: UpdateUserInput, actorId: string, ipAddress: string): Promise<ManagedUser>;
    disableUser(id: string, actorId: string, ipAddress: string): Promise<ManagedUser>;
    enableUser(id: string, actorId: string, ipAddress: string): Promise<ManagedUser>;
    resetUserPassword(id: string, temporaryPassword: string, actorId: string, ipAddress: string): Promise<ManagedUser>;
    completePasswordSetup(userId: string, password: string, ipAddress: string): Promise<void>;
    changePassword(userId: string, currentPassword: string, newPassword: string, ipAddress: string): Promise<void>;
    deleteUser(id: string, actorId: string, ipAddress: string): void;
    auditEvents(): any[];
    logout(jti: string, expiresAt: number, userId: string, ipAddress: string): void;
    private issueAccessToken;
    private parseFriendlyDeviceName;
    private recordDeviceAndSession;
    private touchSessionThrottled;
    private consumeOtpChallenge;
    private assertCanManageTempUser;
    private findByIdentifier;
    private hashOtp;
    private maskEmail;
    private maskPhone;
    private ensureUserStore;
    private assertUserActive;
    private toPublicUser;
    private toManagedUser;
    private normalizeUsername;
    private normalizeEmail;
    private normalizePhone;
    private validateExpiry;
    private assertNotLastEnabledAdmin;
    private checkRateLimit;
    private recordAttempt;
    private readActiveSessions;
    private readTrustedDevices;
    private readBlockedIps;
    private readRefreshTokens;
    private readUserMfa;
    private readOwnerRecoveryCodes;
    private isTokenRevoked;
    private readOtpChallenges;
    private readUsers;
    private readJson;
    private writeJson;
    private audit;
}
export {};
