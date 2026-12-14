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
type OtpPurpose = 'LOGIN' | 'PASSWORD_RESET';
export declare class AuthService implements OnModuleInit {
    private readonly jwtService;
    private readonly userVault?;
    private readonly root;
    private readonly systemRoot;
    private readonly usersPath;
    private readonly revokedTokensPath;
    private readonly otpChallengesPath;
    private readonly auditPath;
    private readonly loginAttempts;
    private readonly otpRequests;
    constructor(jwtService: JwtService, userVault?: UserVaultService | undefined);
    onModuleInit(): Promise<void>;
    login(username: string, password: string, ipAddress: string): Promise<{
        accessToken: string;
        user: AuthenticatedUser;
    }>;
    requestOtp(identifier: string, purpose: OtpPurpose, ipAddress: string): Promise<{
        devCode?: string | undefined;
        challengeId: string;
        channel: "email" | "phone" | "account";
        maskedDestination: string;
        expiresInSeconds: number;
        deliveryMode: "webhook" | "local-dev" | "unconfigured";
    }>;
    verifyOtpLogin(challengeId: string, code: string, ipAddress: string): Promise<{
        accessToken: string;
        user: AuthenticatedUser;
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
    private isTokenRevoked;
    private readOtpChallenges;
    private readUsers;
    private readJson;
    private writeJson;
    private audit;
}
export {};
