import { Request } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
declare class CreateUserDto {
    username: string;
    displayName?: string;
    password: string;
    role: Role;
    expiresAt?: string;
    enabled?: boolean;
}
declare class UpdateUserDto {
    username?: string;
    displayName?: string;
    password?: string;
    role?: Role;
    expiresAt?: string;
    enabled?: boolean;
}
declare class ResetPasswordDto {
    temporaryPassword: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class UsersController {
    private readonly authService;
    private readonly familyStorage;
    constructor(authService: AuthService, familyStorage: FamilyStorageService);
    list(): import("./auth.service").ManagedUser[];
    create(body: CreateUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    update(id: string, body: UpdateUserDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    disable(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    enable(id: string, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    resetPassword(id: string, body: ResetPasswordDto, request: AuthenticatedRequest): Promise<import("./auth.service").ManagedUser>;
    remove(id: string, request: AuthenticatedRequest): void;
    private user;
}
export {};
