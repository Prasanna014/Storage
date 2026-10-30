import { Request } from 'express';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
declare class QuotaDto {
    limitBytes: number;
}
declare class EqualAllocationDto {
    userIds?: string[];
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class FamilyStorageController {
    private readonly familyStorage;
    constructor(familyStorage: FamilyStorageService);
    summary(): {
        totalBytes: number;
        users: {
            user: {
                id: string;
                username: string;
                displayName: string;
                role: Role;
                enabled: boolean;
                expiresAt: string | undefined;
            };
            usage: {
                userId: string;
                quotaBytes: number | null;
                usedBytes: number;
                reservedBytes: number;
                remainingBytes: number | null;
            };
        }[];
    };
    allocateEqual(body: EqualAllocationDto, request: AuthenticatedRequest): {
        totalBytes: number;
        users: {
            user: {
                id: string;
                username: string;
                displayName: string;
                role: Role;
                enabled: boolean;
                expiresAt: string | undefined;
            };
            usage: {
                userId: string;
                quotaBytes: number | null;
                usedBytes: number;
                reservedBytes: number;
                remainingBytes: number | null;
            };
        }[];
    };
    usage(id: string): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
    };
    setQuota(id: string, body: QuotaDto, request: AuthenticatedRequest): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
    };
    private user;
}
export {};
