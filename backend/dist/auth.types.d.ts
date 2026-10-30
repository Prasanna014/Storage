export declare enum Role {
    ADMIN = "ADMIN",
    FAMILY_USER = "FAMILY_USER",
    TEMPORARY_USER = "TEMPORARY_USER"
}
export interface AuthenticatedUser {
    id: string;
    username: string;
    displayName: string;
    role: Role;
    expiresAt?: string;
    passwordSetupRequired?: boolean;
}
