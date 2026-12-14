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
    private user;
}
export {};
