import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
import { NasService } from './nas.service';
declare class UserPermissionsDto {
    canCreateTempUsers?: boolean;
    canManageOwnTempUsers?: boolean;
    canCreateShares?: boolean;
}
declare class CreateUserDto {
    username: string;
    displayName?: string;
    email?: string;
    phone?: string;
    password: string;
    role: Role;
    expiresAt?: string;
    durationHours?: number;
    quotaBytes?: number;
    enabled?: boolean;
    passwordSetupRequired?: boolean;
    permissions?: UserPermissionsDto;
    sharedFolderIds?: string[];
    sharedFileIds?: string[];
    sharePermission?: 'VIEW' | 'DOWNLOAD';
    allowUpload?: boolean;
    folderEncryptionEnabled?: boolean;
}
declare class CreateDelegatedTempUserDto {
    username: string;
    displayName?: string;
    email?: string;
    phone?: string;
    password: string;
    expiresAt?: string;
    durationHours?: number;
    sharedFolderIds?: string[];
    sharedFileIds?: string[];
    sharePermission?: 'VIEW' | 'DOWNLOAD';
    allowUpload?: boolean;
    folderEncryptionEnabled?: boolean;
}
declare class UpdateUserDto {
    username?: string;
    displayName?: string;
    email?: string;
    phone?: string;
    password?: string;
    role?: Role;
    expiresAt?: string;
    enabled?: boolean;
    permissions?: UserPermissionsDto;
}
declare class ResetPasswordDto {
    temporaryPassword: string;
}
declare class ExtendTempUserDto {
    expiresAt?: string;
    durationHours?: number;
}
declare class PromoteAdminDto {
    transferOwnership?: boolean;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class UsersController {
    private readonly authService;
    private readonly familyStorage;
    private readonly nasService;
    constructor(authService: AuthService, familyStorage: FamilyStorageService, nasService: NasService);
    list(): {
        sharedItems: {
            id: string;
            name: string;
            displayPath: string;
            isFolder: boolean;
            permission: string;
            expiresAt?: string;
        }[];
        enabled: boolean;
        createdAt: string;
        id: string;
        username: string;
        displayName: string;
        role: Role;
        email?: string;
        phone?: string;
        maskedEmail?: string;
        maskedPhone?: string;
        expiresAt?: string;
        passwordSetupRequired?: boolean;
        createdByUserId?: string;
        createdByUsername?: string;
        permissions?: import("./auth.types").UserPermissions;
    }[];
    listManaged(request: AuthenticatedRequest): {
        sharedItems: {
            id: string;
            name: string;
            displayPath: string;
            isFolder: boolean;
            permission: string;
            expiresAt?: string;
        }[];
        enabled: boolean;
        createdAt: string;
        id: string;
        username: string;
        displayName: string;
        role: Role;
        email?: string;
        phone?: string;
        maskedEmail?: string;
        maskedPhone?: string;
        expiresAt?: string;
        passwordSetupRequired?: boolean;
        createdByUserId?: string;
        createdByUsername?: string;
        permissions?: import("./auth.types").UserPermissions;
    }[];
    create(body: CreateUserDto, request: AuthenticatedRequest): Promise<{
        usage: {
            userId: string;
            quotaBytes: number | null;
            usedBytes: number;
            reservedBytes: number;
            remainingBytes: number | null;
            usedPercent: number | null;
            driveTotalBytes: number;
        };
        sharedItems: {
            id: string;
            name: string;
            displayPath: string;
            isFolder: boolean;
            permission: string;
            expiresAt?: string;
        }[];
        enabled: boolean;
        createdAt: string;
        id: string;
        username: string;
        displayName: string;
        role: Role;
        email?: string;
        phone?: string;
        maskedEmail?: string;
        maskedPhone?: string;
        expiresAt?: string;
        passwordSetupRequired?: boolean;
        createdByUserId?: string;
        createdByUsername?: string;
        permissions?: import("./auth.types").UserPermissions;
    }>;
    createTemporary(body: CreateDelegatedTempUserDto, request: AuthenticatedRequest): Promise<{
        sharedItems: {
            id: string;
            name: string;
            displayPath: string;
            isFolder: boolean;
            permission: string;
            expiresAt?: string;
        }[];
        enabled: boolean;
        createdAt: string;
        id: string;
        username: string;
        displayName: string;
        role: Role;
        email?: string;
        phone?: string;
        maskedEmail?: string;
        maskedPhone?: string;
        expiresAt?: string;
        passwordSetupRequired?: boolean;
        createdByUserId?: string;
        createdByUsername?: string;
        permissions?: import("./auth.types").UserPermissions;
    }>;
    promoteToAdmin(id: string, body: PromoteAdminDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    extendTemporary(id: string, body: ExtendTempUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    revokeTemporary(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    update(id: string, body: UpdateUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    disable(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    enable(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    resetPassword(id: string, body: ResetPasswordDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    remove(id: string, request: AuthenticatedRequest): void;
    private resolveTempExpiry;
    private applyTemporaryShares;
    private user;
}
export {};
