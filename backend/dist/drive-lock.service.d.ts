import { OnModuleInit } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
export declare class DriveLockService implements OnModuleInit {
    private readonly authService;
    private readonly root;
    private readonly systemRoot;
    private readonly lockConfigPath;
    private readonly auditPath;
    private unlockedInMemory;
    private unlockedAt;
    private unlockedBy;
    private readonly unlockAttempts;
    constructor(authService: AuthService);
    onModuleInit(): void;
    isLocked(): boolean;
    status(): {
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    };
    configure(actor: AuthenticatedUser, input: {
        driveLabel?: string;
        password: string;
        savePassword?: boolean;
        autoUnlockOnBoot?: boolean;
    }): Promise<{
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    }>;
    unlock(actor: AuthenticatedUser, input: {
        password?: string;
        useSaved?: boolean;
        savePassword?: boolean;
        autoUnlockOnBoot?: boolean;
    }): Promise<{
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    }>;
    lockNow(actor: AuthenticatedUser): {
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    };
    forgetSavedPassword(actor: AuthenticatedUser): {
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    };
    resetPassword(actor: AuthenticatedUser, input: {
        currentDrivePassword?: string;
        adminAccountPassword?: string;
        newPassword: string;
        savePassword?: boolean;
        autoUnlockOnBoot?: boolean;
    }): Promise<{
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    }>;
    disable(actor: AuthenticatedUser, input: {
        currentDrivePassword?: string;
        adminAccountPassword?: string;
    }): Promise<{
        enabled: boolean;
        locked: boolean;
        driveLabel: string;
        hasSavedPassword: boolean;
        autoUnlockOnBoot: boolean;
        dedicatedMasterKeyConfigured: boolean;
        unlockedAt: string | null;
        unlockedBy: string | null;
        updatedAt: string;
    }>;
    private encrypt;
    private decrypt;
    private vaultKey;
    private readRecord;
    private audit;
}
