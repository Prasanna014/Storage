import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { DriveLockService } from './drive-lock.service';
declare class ConfigureDriveLockDto {
    driveLabel?: string;
    password: string;
    savePassword?: boolean;
    autoUnlockOnBoot?: boolean;
}
declare class UnlockDriveDto {
    password?: string;
    useSaved?: boolean;
    savePassword?: boolean;
    autoUnlockOnBoot?: boolean;
}
declare class ResetDrivePasswordDto {
    currentDrivePassword?: string;
    adminAccountPassword?: string;
    newPassword: string;
    savePassword?: boolean;
    autoUnlockOnBoot?: boolean;
}
declare class DisableDriveLockDto {
    currentDrivePassword?: string;
    adminAccountPassword?: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class DriveLockController {
    private readonly driveLock;
    constructor(driveLock: DriveLockService);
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
    configure(body: ConfigureDriveLockDto, request: AuthenticatedRequest): Promise<{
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
    unlock(body: UnlockDriveDto, request: AuthenticatedRequest): Promise<{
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
    lock(request: AuthenticatedRequest): {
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
    forgetSaved(request: AuthenticatedRequest): {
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
    resetPassword(body: ResetDrivePasswordDto, request: AuthenticatedRequest): Promise<{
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
    disable(body: DisableDriveLockDto, request: AuthenticatedRequest): Promise<{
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
    private user;
}
export {};
