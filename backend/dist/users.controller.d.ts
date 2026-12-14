import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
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
    enabled?: boolean;
    passwordSetupRequired?: boolean;
    permissions?: UserPermissionsDto;
}
declare class CreateDelegatedTempUserDto {
    username: string;
    displayName?: string;
    email?: string;
    phone?: string;
    password: string;
    expiresAt: string;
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
    expiresAt: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class UsersController {
    private readonly authService;
    private readonly familyStorage;
    constructor(authService: AuthService, familyStorage: FamilyStorageService);
    list(): import("./auth.service").ManagedUser[];
    listManaged(request: AuthenticatedRequest): import("./auth.service").ManagedUser[];
    create(body: CreateUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    createTemporary(body: CreateDelegatedTempUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    extendTemporary(id: string, body: ExtendTempUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    revokeTemporary(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    update(id: string, body: UpdateUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    disable(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    enable(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    resetPassword(id: string, body: ResetPasswordDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    remove(id: string, request: AuthenticatedRequest): void;
    private user;
}
export {};
