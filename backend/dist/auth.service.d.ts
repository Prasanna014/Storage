import { OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthenticatedUser, Role } from './auth.types';
export interface ManagedUser extends AuthenticatedUser {
    enabled: boolean;
    createdAt: string;
}
export interface CreateUserInput {
    username: string;
    displayName?: string;
    password: string;
    role: Role;
    expiresAt?: string;
    enabled?: boolean;
    passwordSetupRequired?: boolean;
}
export interface UpdateUserInput {
    username?: string;
    displayName?: string;
    password?: string;
    role?: Role;
    expiresAt?: string | null;
    enabled?: boolean;
}
export declare class AuthService implements OnModuleInit {
    private readonly jwtService;
    private readonly root;
    private readonly usersPath;
    private readonly revokedTokensPath;
    private readonly auditPath;
    private readonly loginAttempts;
    constructor(jwtService: JwtService);
    onModuleInit(): Promise<void>;
    login(username: string, password: string, ipAddress: string): Promise<{
        accessToken: string;
        user: AuthenticatedUser;
    }>;
    authenticate(payload: {
        sub?: string;
        jti?: string;
        sv?: number;
    }): Promise<AuthenticatedUser>;
    listUsers(): ManagedUser[];
    getUser(id: string): ManagedUser;
    listActiveFamilyMembers(): {
        id: string;
        username: string;
        displayName: string;
        role: Role;
    }[];
    createUser(input: CreateUserInput, actorId: string, ipAddress: string): Promise<ManagedUser>;
    updateUser(id: string, input: UpdateUserInput, actorId: string, ipAddress: string): Promise<ManagedUser>;
    disableUser(id: string, actorId: string, ipAddress: string): Promise<ManagedUser>;
    enableUser(id: string, actorId: string, ipAddress: string): Promise<ManagedUser>;
    resetUserPassword(id: string, temporaryPassword: string, actorId: string, ipAddress: string): Promise<ManagedUser>;
    completePasswordSetup(userId: string, password: string, ipAddress: string): Promise<void>;
    changePassword(userId: string, currentPassword: string, newPassword: string, ipAddress: string): Promise<void>;
    deleteUser(id: string, actorId: string, ipAddress: string): void;
    auditEvents(): any[];
    logout(jti: string, expiresAt: number, userId: string, ipAddress: string): void;
    private ensureUserStore;
    private assertUserActive;
    private toPublicUser;
    private toManagedUser;
    private normalizeUsername;
    private validateExpiry;
    private assertNotLastEnabledAdmin;
    private checkRateLimit;
    private recordFailedAttempt;
    private isTokenRevoked;
    private readUsers;
    private readJson;
    private writeJson;
    private audit;
}
