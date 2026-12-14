export declare enum Role {
    ADMIN = "ADMIN",
    FAMILY_USER = "FAMILY_USER",
    TEMPORARY_USER = "TEMPORARY_USER"
}
export interface UserPermissions {
    canCreateTempUsers?: boolean;
    canManageOwnTempUsers?: boolean;
    canCreateShares?: boolean;
}
export interface AuthenticatedUser {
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
    permissions?: UserPermissions;
}
