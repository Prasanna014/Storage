import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuthenticatedUser } from './auth.types';
interface MetadataArtifactMap {
    users: unknown[];
    files: Array<Record<string, unknown>>;
    trash: unknown[];
    favorites: unknown[];
    shares: unknown[];
    familyShares: unknown[];
    folderPermissions: unknown[];
    quotas: unknown[];
    versions: unknown[];
    userVaults?: unknown[];
    familyAlbum?: unknown[];
    applianceConfig?: Record<string, unknown> | null;
    storageManifest: Record<string, unknown> | null;
}
export interface RecoveryBundle {
    schemaVersion: 2;
    bundleId: string;
    createdAt: string;
    applianceName: string;
    artifactChecksums: Record<string, string>;
    counts: {
        users: number;
        files: number;
        folders: number;
        trash: number;
        shares: number;
        familyShares: number;
        quotas: number;
    };
    artifacts: MetadataArtifactMap;
    bundleSha256: string;
}
export interface MirrorStatus {
    location: 'hdd' | 'pi-local';
    path: string;
    available: boolean;
    verified: boolean;
    bundleId: string | null;
    createdAt: string | null;
    bundleSha256: string | null;
    historyCount: number;
    error?: string;
}
export declare class RecoveryService implements OnModuleInit, OnModuleDestroy {
    private readonly root;
    private readonly filesRoot;
    private readonly systemRoot;
    private readonly hddMirrorRoot;
    private readonly piLocalMirrorRoot;
    private readonly auditPath;
    private syncTimer?;
    private readonly artifactPaths;
    onModuleInit(): void;
    onModuleDestroy(): void;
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
            hdd: MirrorStatus;
            piLocal: MirrorStatus;
        };
    };
    syncMetadataMirrors(actorId: string): {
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
                hdd: MirrorStatus;
                piLocal: MirrorStatus;
            };
        };
    };
    verify(actor: AuthenticatedUser): {
        checkedAt: string;
        healthy: boolean;
        mirrors: {
            hdd: MirrorStatus;
            piLocal: MirrorStatus;
        };
        inSync: boolean;
        indexedFilesCount: number;
        diskFilesCount: number;
        missingFromDisk: string[];
        unindexedOnDisk: string[];
    };
    previewRebuild(preferredSource?: 'hdd' | 'pi-local'): {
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
    };
    rebuildFromMirror(actorId: string, preferredSource?: 'hdd' | 'pi-local', options?: {
        confirmOverwriteNewer?: boolean;
    }): {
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
                hdd: MirrorStatus;
                piLocal: MirrorStatus;
            };
        };
    };
    private loadPreferredBundle;
    private findNewerLiveFiles;
    private buildBundle;
    private writeBundleToMirror;
    private inspectMirror;
    private loadVerifiedBundle;
    private isBundleValid;
    private scanDiskFiles;
    private readArray;
    private readObject;
    private readSanitizedApplianceConfig;
    private atomicWriteJson;
    private ensureDir;
    private sha256;
    private audit;
}
export {};
