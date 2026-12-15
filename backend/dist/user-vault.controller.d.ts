import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
import { NasService } from './nas.service';
import { UserVaultService } from './user-vault.service';
declare class EnableVaultDto {
    password: string;
    encryptExisting?: boolean;
}
declare class ToggleVaultDto {
    enabled: boolean;
}
declare class ChangeVaultPasswordDto {
    currentVaultPassword?: string;
    accountPassword?: string;
    newVaultPassword: string;
}
declare class IdsPinDto {
    pin: string;
    currentPin?: string;
}
declare class ResetIdsPinDto {
    newPin: string;
    accountPassword?: string;
    otpChallengeId?: string;
    otpCode?: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class UserVaultController {
    private readonly userVault;
    private readonly nasService;
    private readonly authService;
    constructor(userVault: UserVaultService, nasService: NasService, authService: AuthService);
    status(request: AuthenticatedRequest): {
        totalOwnedFiles: number;
        encryptedFileCount: number;
        unencryptedFileCount: number;
        enabled: boolean;
        initialized: boolean;
        unlockedInAppliance: boolean;
        ownerFolder: string;
        vaultKeyRelativePath: string;
        vaultKeyPresentOnDrive: boolean;
        algorithm: string;
        kdf: string;
        iterations: number;
        updatedAt: string | null;
    };
    recoveryInfo(request: AuthenticatedRequest): {
        username: string;
        vaultConfigured: boolean;
        vaultEnabled: boolean;
        encryptionType: string;
        visibleMetadataNote: string;
        vendorKeyAccess: string;
        offlineRecoveryInstructions: string[];
    };
    enable(body: EnableVaultDto, request: AuthenticatedRequest): {
        migratedCount: number;
        totalOwnedFiles: number;
        encryptedFileCount: number;
        unencryptedFileCount: number;
        enabled: boolean;
        initialized: boolean;
        unlockedInAppliance: boolean;
        ownerFolder: string;
        vaultKeyRelativePath: string;
        vaultKeyPresentOnDrive: boolean;
        algorithm: string;
        kdf: string;
        iterations: number;
        updatedAt: string | null;
    };
    toggle(body: ToggleVaultDto, request: AuthenticatedRequest): {
        totalOwnedFiles: number;
        encryptedFileCount: number;
        unencryptedFileCount: number;
        enabled: boolean;
        initialized: boolean;
        unlockedInAppliance: boolean;
        ownerFolder: string;
        vaultKeyRelativePath: string;
        vaultKeyPresentOnDrive: boolean;
        algorithm: string;
        kdf: string;
        iterations: number;
        updatedAt: string | null;
    };
    changePassword(body: ChangeVaultPasswordDto, request: AuthenticatedRequest): Promise<{
        totalOwnedFiles: number;
        encryptedFileCount: number;
        unencryptedFileCount: number;
        enabled: boolean;
        initialized: boolean;
        unlockedInAppliance: boolean;
        ownerFolder: string;
        vaultKeyRelativePath: string;
        vaultKeyPresentOnDrive: boolean;
        algorithm: string;
        kdf: string;
        iterations: number;
        updatedAt: string | null;
    }>;
    encryptExisting(request: AuthenticatedRequest): {
        status: {
            totalOwnedFiles: number;
            encryptedFileCount: number;
            unencryptedFileCount: number;
            enabled: boolean;
            initialized: boolean;
            unlockedInAppliance: boolean;
            ownerFolder: string;
            vaultKeyRelativePath: string;
            vaultKeyPresentOnDrive: boolean;
            algorithm: string;
            kdf: string;
            iterations: number;
            updatedAt: string | null;
        };
        encryptedCount: number;
    };
    decryptExisting(request: AuthenticatedRequest): {
        status: {
            totalOwnedFiles: number;
            encryptedFileCount: number;
            unencryptedFileCount: number;
            enabled: boolean;
            initialized: boolean;
            unlockedInAppliance: boolean;
            ownerFolder: string;
            vaultKeyRelativePath: string;
            vaultKeyPresentOnDrive: boolean;
            algorithm: string;
            kdf: string;
            iterations: number;
            updatedAt: string | null;
        };
        decryptedCount: number;
    };
    pinStatus(request: AuthenticatedRequest): {
        configured: boolean;
        lockedOut: boolean;
        lockedUntil: string | null;
        failedAttempts: number;
    };
    setPin(body: IdsPinDto, request: AuthenticatedRequest): {
        configured: boolean;
    };
    verifyPin(body: IdsPinDto, request: AuthenticatedRequest): {
        unlocked: boolean;
    };
    requestPinResetOtp(request: AuthenticatedRequest): Promise<{
        devCode?: string | undefined;
        challengeId: string;
        channel: "email" | "phone" | "account";
        maskedDestination: string;
        expiresInSeconds: number;
        deliveryMode: "webhook" | "local-dev" | "unconfigured";
    }>;
    resetPin(body: ResetIdsPinDto, request: AuthenticatedRequest): Promise<{
        reset: boolean;
        configured: boolean;
    }>;
    private user;
}
export {};
