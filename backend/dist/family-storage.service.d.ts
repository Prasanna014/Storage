import { ManagedUser, AuthService } from './auth.service';
import { Role } from './auth.types';
export declare class FamilyStorageService {
    private readonly authService;
    private readonly root;
    private readonly filesRoot;
    private readonly systemRoot;
    private readonly quotasPath;
    private readonly reservationsPath;
    private readonly indexPath;
    private readonly trashPath;
    constructor(authService: AuthService);
    provisionUser(user: Pick<ManagedUser, 'id'>): void;
    usage(userId: string): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
        usedPercent: number | null;
        driveTotalBytes: number;
    };
    familySummary(): {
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
    assertQuotaAvailableForNewUser(limitBytes: number): void;
    setQuota(actorId: string, userId: string, limitBytes: number): {
        userId: string;
        quotaBytes: number | null;
        usedBytes: number;
        reservedBytes: number;
        remainingBytes: number | null;
        usedPercent: number | null;
        driveTotalBytes: number;
    };
    allocateEqual(actorId: string, userIds?: string[]): {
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
    reserve(userId: string, reservationId: string, bytes: number): void;
    release(reservationId: string): void;
    assertCanStore(userId: string, bytes: number): void;
    userRoot(userId: string): string;
    private assertAllocatedWithinStorage;
    private requireUser;
    private publicUser;
    private cleanupReservations;
    private readFiles;
    private readTrash;
    private readQuotas;
    private readReservations;
    private readJson;
    private writeJson;
}
