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
    myUsage(request: AuthenticatedRequest): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
        usedPercent: number | null;
        driveTotalBytes: number;
    };
    summary(): {
        totalBytes: number;
        allocatedBytes: number;
        unallocatedBytes: number;
        totalUsedBytes: number;
        allocatedMemberCount: number;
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
                usedPercent: number | null;
                driveTotalBytes: number;
            };
        }[];
    };
    allocateEqual(body: EqualAllocationDto, request: AuthenticatedRequest): {
        totalBytes: number;
        allocatedBytes: number;
        unallocatedBytes: number;
        totalUsedBytes: number;
        allocatedMemberCount: number;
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
                usedPercent: number | null;
                driveTotalBytes: number;
            };
        }[];
    };
    usage(id: string): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
        usedPercent: number | null;
        driveTotalBytes: number;
    };
    setQuota(id: string, body: QuotaDto, request: AuthenticatedRequest): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
        usedPercent: number | null;
        driveTotalBytes: number;
    };
    private user;
}
export {};
