import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { RecoveryService } from './recovery.service';
declare class RebuildMirrorDto {
    source?: 'hdd' | 'pi-local';
    preview?: boolean;
    confirmOverwriteNewer?: boolean;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class RecoveryController {
    private readonly recoveryService;
    constructor(recoveryService: RecoveryService);
    status(): {
        checkedAt: string;
        dualResidentProtected: boolean;
        inSync: boolean;
        replaceableOnNewPi: boolean;
        counts: {
            users: number;
            indexedEntries: number;
            diskContentFiles: number;
        };
        mirrors: {
            hdd: import("./recovery.service").MirrorStatus;
            piLocal: import("./recovery.service").MirrorStatus;
        };
    };
    sync(request: AuthenticatedRequest): {
        bundleId: string;
        createdAt: string;
        bundleSha256: string;
        counts: {
            users: number;
            files: number;
            folders: number;
            trash: number;
            shares: number;
            familyShares: number;
            quotas: number;
        };
        writtenMirrors: string[];
        errors: Record<string, string>;
        status: {
            checkedAt: string;
            dualResidentProtected: boolean;
            inSync: boolean;
            replaceableOnNewPi: boolean;
            counts: {
                users: number;
                indexedEntries: number;
                diskContentFiles: number;
            };
            mirrors: {
                hdd: import("./recovery.service").MirrorStatus;
                piLocal: import("./recovery.service").MirrorStatus;
            };
        };
    };
    verify(request: AuthenticatedRequest): {
        checkedAt: string;
        healthy: boolean;
        mirrors: {
            hdd: import("./recovery.service").MirrorStatus;
            piLocal: import("./recovery.service").MirrorStatus;
        };
        inSync: boolean;
        indexedFilesCount: number;
        diskFilesCount: number;
        missingFromDisk: string[];
        unindexedOnDisk: string[];
    };
    rebuild(request: AuthenticatedRequest, body: RebuildMirrorDto): {
        preview: boolean;
        sourceUsed: "hdd" | "pi-local";
        bundleId: string;
        bundleCreatedAt: string;
        wouldOverwriteNewer: boolean;
        newerLiveFileCount: number;
        bundleCounts: {
            users: number;
            files: number;
            folders: number;
            trash: number;
            shares: number;
            familyShares: number;
            quotas: number;
        };
        liveIndexedCount: number;
    } | {
        sourceUsed: "hdd" | "pi-local";
        restoredFromBundleId: string;
        restoredUsers: number;
        restoredEntries: number;
        recoveredOrphans: string[];
        missingFiles: string[];
        newSyncedBundleId: string;
        status: {
            checkedAt: string;
            dualResidentProtected: boolean;
            inSync: boolean;
            replaceableOnNewPi: boolean;
            counts: {
                users: number;
                indexedEntries: number;
                diskContentFiles: number;
            };
            mirrors: {
                hdd: import("./recovery.service").MirrorStatus;
                piLocal: import("./recovery.service").MirrorStatus;
            };
        };
    };
    private user;
}
export {};
