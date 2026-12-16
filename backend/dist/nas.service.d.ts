import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuthenticatedUser } from './auth.types';
import { ContactsService } from './contacts.service';
import { FamilyStorageService } from './family-storage.service';
import { AuthService } from './auth.service';
import { RecoveryService } from './recovery.service';
import { UserVaultService } from './user-vault.service';
import { FamilyAlbumService } from './family-album.service';
export interface NasFile {
    id: string;
    name: string;
    type: 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';
    size: number;
    sha256?: string;
    source?: 'web' | 'mobile-backup' | 'api';
    modifiedAt: string;
    owner: string;
    ownerId: string;
    parentId?: string;
    relativePath?: string;
    shared: boolean;
    isFolder?: boolean;
    encrypted?: boolean;
}
export interface TrashedFile {
    file: NasFile;
    trashedAt: string;
    trashedBy: string;
}
export type MediaJobState = 'pending' | 'processing' | 'completed' | 'failed';
export interface MediaJob {
    fileId: string;
    category: NasFile['type'];
    mimeType?: string;
    state: MediaJobState;
    outcome?: 'thumbnail-generated' | 'video-transcoded' | 'ffmpeg-unavailable' | 'unsupported';
    hasThumbnail?: boolean;
    transcodeReady?: boolean;
    error?: string;
    createdAt: string;
    updatedAt: string;
}
type SharePermission = 'VIEW' | 'DOWNLOAD';
export interface FamilyShare {
    id: string;
    fileId: string;
    ownerId: string;
    recipientUserId: string;
    permission: SharePermission;
    createdAt: string;
    expiresAt?: string;
    revokedAt?: string;
}
export interface FolderPermission {
    folderId: string;
    userId: string;
    canView: boolean;
    canDownload: boolean;
    canUpload: boolean;
    canRename?: boolean;
    canDelete?: boolean;
    expiresAt?: string;
    createdAt: string;
}
export interface FileVersion {
    id: string;
    fileId: string;
    ownerId: string;
    name: string;
    size: number;
    createdAt: string;
    createdBy: string;
}
export interface QuarantinedItem {
    id: string;
    name: string;
    ownerId: string;
    owner: string;
    size: number;
    source: 'multipart' | 'resumable';
    scannerStatus: 'rejected';
    quarantinedAt: string;
}
export interface BackupJob {
    id: string;
    name: string;
    retentionCount: number;
    scheduleIntervalHours?: number;
    incremental?: boolean;
    createdAt: string;
    createdBy: string;
    lastRunAt?: string;
    lastResult?: 'completed' | 'failed';
    lastSnapshotId?: string;
    lastIncrementalReused?: number;
    lastError?: string;
}
export interface StorageManifest {
    schemaVersion: 1;
    storageId: string;
    rootBasename: string;
    filesystem: {
        device: string | null;
        uuid: null;
    };
    registeredAt: string;
    lastSeenAt: string;
}
type RemoteAccessStatus = 'not configured' | 'disconnected' | 'configured';
export declare class NasService implements OnModuleInit, OnModuleDestroy {
    private readonly familyStorage;
    private readonly authService;
    private readonly recoveryService?;
    private readonly userVault?;
    private readonly familyAlbum?;
    private readonly contactsService?;
    private readonly root;
    private readonly startedAt;
    private backupSchedulerTimer?;
    private readonly filesRoot;
    private readonly systemRoot;
    private readonly trashRoot;
    private readonly indexPath;
    private readonly trashIndexPath;
    private readonly favoritesPath;
    private readonly sharesPath;
    private readonly familySharesPath;
    private readonly folderPermissionsPath;
    private readonly storageManifestPath;
    private readonly mediaJobsPath;
    private readonly thumbnailsRoot;
    private readonly transcodesRoot;
    private readonly versionsRoot;
    private readonly versionsPath;
    private readonly uploadsRoot;
    private readonly uploadSessionsPath;
    private readonly quarantineRoot;
    private readonly quarantineIndexPath;
    private readonly backupJobsPath;
    private readonly devicePath;
    private readonly enrollmentPrivateKeyPath;
    private readonly auditPath;
    private readonly activeUploadWrites;
    private readonly maxUploadBytes;
    constructor(familyStorage: FamilyStorageService, authService: AuthService, recoveryService?: RecoveryService | undefined, userVault?: UserVaultService | undefined, familyAlbum?: FamilyAlbumService | undefined, contactsService?: ContactsService | undefined);
    initializeMountedStorage(): void;
    onModuleInit(): void;
    onModuleDestroy(): void;
    private runDueScheduledBackups;
    health(): {
        deviceName: string;
        status: string;
        storageState: "connected" | "disconnected";
        uptimeSeconds: number;
        temperatureC: null;
        lastBackup: null;
    };
    storage(): {
        totalBytes: number;
        usedBytes: number;
        availableBytes: number;
        volume: string;
        status: string;
    };
    deviceStatus(user: AuthenticatedUser): {
        deviceId: string;
        createdAt: string;
        enrollment: {
            requestId: string;
            publicKey: string;
            createdAt: string;
        };
        remoteAccess: {
            enabled: boolean;
            endpoint: string | undefined;
            status: RemoteAccessStatus;
            remoteAccessAvailable: boolean;
        };
    };
    updateRemoteAccess(user: AuthenticatedUser, enabled: boolean, endpoint?: string): {
        deviceId: string;
        createdAt: string;
        enrollment: {
            requestId: string;
            publicKey: string;
            createdAt: string;
        };
        remoteAccess: {
            enabled: boolean;
            endpoint: string | undefined;
            status: RemoteAccessStatus;
            remoteAccessAvailable: boolean;
        };
    };
    storageHealth(user: AuthenticatedUser): {
        state: string;
        checkedAt: string;
        filesystem: {
            device: null;
            uuid: null;
        };
        capacity: null;
    } | {
        state: string;
        checkedAt: string;
        storageId: string;
        rootBasename: string;
        filesystem: {
            device: string | null;
            uuid: null;
        };
        capacity: {
            totalBytes: number;
            usedBytes: number;
            availableBytes: number;
            freePercent: number | null;
        };
    };
    recoveryManifest(user: AuthenticatedUser): StorageManifest;
    reconcileStorage(user: AuthenticatedUser): {
        checkedAt: string;
        indexedCount: number;
        diskContentCount: number;
        missingIndexedContent: string[];
        unindexedContent: string[];
    };
    listFiles(user: AuthenticatedUser, query?: string, type?: NasFile['type']): NasFile[];
    listOwnedFolders(user: AuthenticatedUser): {
        displayPath: string;
        id: string;
        name: string;
        type: "image" | "video" | "document" | "audio" | "archive" | "other";
        size: number;
        sha256?: string;
        source?: "web" | "mobile-backup" | "api";
        modifiedAt: string;
        owner: string;
        ownerId: string;
        parentId?: string;
        relativePath?: string;
        shared: boolean;
        isFolder?: boolean;
        encrypted?: boolean;
    }[];
    assertOwnsFolders(user: AuthenticatedUser, folderIds?: string[]): void;
    listFolderChildren(user: AuthenticatedUser, parentId?: string): NasFile[];
    addFile(user: AuthenticatedUser, name: string, content: Buffer, mimeType?: string, type?: NasFile['type'], parentId?: string): NasFile;
    createUpload(user: AuthenticatedUser, name: string, expectedSize: number, mimeType?: string, parentId?: string): {
        id: string;
        name: string;
        expectedSize: number;
        receivedSize: number;
        mimeType: string | undefined;
        createdAt: string;
        expiresAt: string;
    };
    uploadStatus(user: AuthenticatedUser, id: string): {
        id: string;
        name: string;
        expectedSize: number;
        receivedSize: number;
        mimeType: string | undefined;
        createdAt: string;
        expiresAt: string;
    };
    uploadChunk(user: AuthenticatedUser, id: string, source: NodeJS.ReadableStream, contentRange?: string, offset?: string): Promise<{
        id: string;
        name: string;
        expectedSize: number;
        receivedSize: number;
        mimeType: string | undefined;
        createdAt: string;
        expiresAt: string;
    }>;
    finalizeUpload(user: AuthenticatedUser, id: string): NasFile;
    createBackupJob(user: AuthenticatedUser, name: string, retentionCount?: number, scheduleIntervalHours?: number, incremental?: boolean): BackupJob;
    listBackupJobs(user: AuthenticatedUser): BackupJob[];
    runBackupJob(user: AuthenticatedUser, id: string): Promise<{
        snapshotPath: string;
        reusedUnchangedFiles: number;
        copiedFiles: number;
        id: string;
        name: string;
        retentionCount: number;
        scheduleIntervalHours?: number;
        incremental?: boolean;
        createdAt: string;
        createdBy: string;
        lastRunAt?: string;
        lastResult?: "completed" | "failed";
        lastSnapshotId?: string;
        lastIncrementalReused?: number;
        lastError?: string;
    }>;
    verifyBackupJob(user: AuthenticatedUser, id: string, snapshotId: string): Promise<{
        jobId: string;
        snapshotId: string;
        verified: boolean;
        failures: string[];
    }>;
    listQuarantinedItems(user: AuthenticatedUser): QuarantinedItem[];
    cancelUpload(user: AuthenticatedUser, id: string): void;
    mediaStatus(user: AuthenticatedUser, id: string): {
        fileId: string;
        category: "image" | "video" | "document" | "audio" | "archive" | "other";
        state: string;
        outcome: string;
        hasThumbnail: boolean;
        transcodeReady: boolean;
        updatedAt: string;
        mimeType?: undefined;
        error?: undefined;
    } | {
        fileId: string;
        category: "image" | "video" | "document" | "audio" | "archive" | "other";
        mimeType: string | undefined;
        state: MediaJobState;
        outcome: "unsupported" | "thumbnail-generated" | "video-transcoded" | "ffmpeg-unavailable" | undefined;
        hasThumbnail: boolean;
        transcodeReady: boolean;
        error: string | undefined;
        updatedAt: string;
    };
    thumbnail(user: AuthenticatedUser, id: string): {
        stream: import("fs").ReadStream | import("stream").Readable;
        mimeType: string;
        immutable: boolean;
    };
    createFolder(user: AuthenticatedUser, name: string, parentId?: string): NasFile;
    grantFolderPermission(user: AuthenticatedUser, folderId: string, recipientUserId: string, canDownload: boolean, canUpload: boolean, expiresAt?: string, canRename?: boolean, canDelete?: boolean): FolderPermission;
    listFolderPermissions(user: AuthenticatedUser, folderId: string): FolderPermission[];
    revokeFolderPermission(user: AuthenticatedUser, folderId: string, recipientUserId: string): void;
    renameFile(user: AuthenticatedUser, id: string, name: string): NasFile;
    moveFile(user: AuthenticatedUser, id: string, targetParentId?: string | null): NasFile;
    copyFile(user: AuthenticatedUser, id: string, targetParentId?: string | null, newName?: string): NasFile;
    checkExistingFiles(user: AuthenticatedUser, items: Array<{
        name: string;
        size: number;
        sha256?: string;
    }>, parentId?: string): {
        results: {
            name: string;
            exists: boolean;
            matchReason: string | null;
        }[];
        existingCount: number;
    };
    verifyBackups(user: AuthenticatedUser, items: Array<{
        assetId?: string;
        fileName: string;
        sha256: string;
        size?: number;
    }>): {
        verified: {
            assetId?: string;
            fileName: string;
            sha256: string;
            nasFileId: string;
            nasPath: string;
            size: number;
        }[];
        unverified: {
            assetId?: string;
            fileName: string;
            sha256: string;
            reason: string;
        }[];
        totalReclaimableBytes: number;
    };
    backupCleanupSuggestions(user: AuthenticatedUser): {
        generatedAt: string;
        verifiedBackedUpCount: number;
        totalVerifiedBackedUpBytes: number;
        duplicateGroups: {
            sha256: string;
            keep: {
                id: string;
                name: string;
                size: number;
                relativePath: string;
            };
            duplicates: Array<{
                id: string;
                name: string;
                size: number;
                relativePath: string;
            }>;
            reclaimableBytes: number;
        }[];
        duplicateFileCount: number;
        duplicateReclaimableBytes: number;
        trashCount: number;
        trashReclaimableBytes: number;
        totalReclaimableOnNasBytes: number;
        mobileBackedUpFiles: {
            id: string;
            name: string;
            type: NasFile["type"];
            size: number;
            sha256: string;
            relativePath: string;
            modifiedAt: string;
        }[];
    };
    cleanupDuplicates(user: AuthenticatedUser): {
        movedToTrashCount: number;
        reclaimedBytes: number;
    };
    emptyTrash(user: AuthenticatedUser): {
        deletedCount: number;
        reclaimedBytes: number;
    };
    storagePortability(user: AuthenticatedUser): {
        checkedAt: string;
        singleDriveRoot: string;
        filesFolderName: string;
        filesystem: {
            type: string;
            windowsReadable: boolean;
            macReadable: boolean;
            linuxReadable: boolean;
            journaled: boolean;
        };
        durableFsyncEnabled: boolean;
        atomicMetadataEnabled: boolean;
        portableFilenamesEnforced: boolean;
        counts: {
            totalFiles: number;
            humanReadableFiles: number;
            legacyUuidFiles: number;
            sha256ProtectedFiles: number;
            encryptedFiles: number;
        };
        offlineArtifacts: {
            readmeReady: boolean;
            offlineCatalogReady: boolean;
        };
        recommendation: string;
    };
    verifyDiskIntegrity(user: AuthenticatedUser): {
        checkedAt: string;
        healthy: boolean;
        checkedFiles: number;
        verifiedCount: number;
        corrupted: {
            id: string;
            name: string;
            relativePath: string;
            expectedSha256: string;
            actualSha256: string;
        }[];
        missing: {
            id: string;
            name: string;
            relativePath: string;
        }[];
    };
    migrateToPortableReadablePaths(user: AuthenticatedUser): {
        migratedCount: number;
        portability: {
            checkedAt: string;
            singleDriveRoot: string;
            filesFolderName: string;
            filesystem: {
                type: string;
                windowsReadable: boolean;
                macReadable: boolean;
                linuxReadable: boolean;
                journaled: boolean;
            };
            durableFsyncEnabled: boolean;
            atomicMetadataEnabled: boolean;
            portableFilenamesEnforced: boolean;
            counts: {
                totalFiles: number;
                humanReadableFiles: number;
                legacyUuidFiles: number;
                sha256ProtectedFiles: number;
                encryptedFiles: number;
            };
            offlineArtifacts: {
                readmeReady: boolean;
                offlineCatalogReady: boolean;
            };
            recommendation: string;
        };
    };
    userVaultFileCounts(userId: string): {
        totalOwnedFiles: number;
        encryptedFileCount: number;
        unencryptedFileCount: number;
    };
    encryptExistingUserFiles(user: AuthenticatedUser): {
        encryptedCount: number;
    };
    decryptExistingUserFiles(user: AuthenticatedUser): {
        decryptedCount: number;
    };
    refreshOfflinePortableCatalog(): void;
    private detectFilesystemPortability;
    listUserShares(user: AuthenticatedUser): {
        fileName: string;
        fileType: "image" | "video" | "document" | "audio" | "archive" | "other";
        active: boolean;
        id: string;
        fileId: string;
        ownerId: string;
        permission: SharePermission;
        createdAt: string;
        expiresAt?: string;
        revokedAt?: string;
    }[];
    previewFile(user: AuthenticatedUser, id: string): {
        file: NasFile;
        mimeType: string;
        stream: import("fs").ReadStream | import("stream").Readable;
    };
    snapshotFile(user: AuthenticatedUser, id: string): FileVersion;
    listFileVersions(user: AuthenticatedUser, id: string): FileVersion[];
    restoreFileVersion(user: AuthenticatedUser, id: string, versionId: string): NasFile;
    createFileShare(user: AuthenticatedUser, id: string, permission: SharePermission, expiresAt?: string): {
        token: string;
        id: string;
        permission: SharePermission;
        createdAt: string;
        expiresAt: string | undefined;
    };
    listFileShares(user: AuthenticatedUser, id: string): {
        id: string;
        fileId: string;
        ownerId: string;
        permission: SharePermission;
        createdAt: string;
        expiresAt?: string;
        revokedAt?: string;
    }[];
    revokeFileShare(user: AuthenticatedUser, fileId: string, shareId: string): {
        id: string;
        fileId: string;
        ownerId: string;
        permission: SharePermission;
        createdAt: string;
        expiresAt?: string;
        revokedAt?: string;
    };
    createFamilyShare(user: AuthenticatedUser, fileId: string, recipientUserId: string, permission: SharePermission, expiresAt?: string): FamilyShare;
    listFamilyShares(user: AuthenticatedUser, fileId: string): FamilyShare[];
    revokeFamilyShare(user: AuthenticatedUser, fileId: string, shareId: string): FamilyShare;
    receivedFamilyShares(user: AuthenticatedUser): NasFile[];
    listSharedItemsForRecipient(recipientUserId: string): {
        id: string;
        name: string;
        displayPath: string;
        isFolder: boolean;
        permission: string;
        expiresAt?: string;
    }[];
    publicShareMetadata(token: string): {
        name: string;
        type: "image" | "video" | "document" | "audio" | "archive" | "other";
        size: number;
        modifiedAt: string;
        permission: SharePermission;
        expiresAt: string | undefined;
    };
    publicShareDownload(token: string): {
        file: NasFile;
        stream: import("fs").ReadStream | import("stream").Readable;
    };
    download(user: AuthenticatedUser, id: string): {
        file: NasFile;
        stream: import("fs").ReadStream | import("stream").Readable;
    };
    mediaStream(user: AuthenticatedUser, id: string, range?: string, quality?: 'auto' | '720p' | 'original'): {
        file: NasFile;
        mimeType: string;
        stream: import("fs").ReadStream | import("stream").Readable;
        total: number;
        start: number;
        end: number;
        partial: boolean;
        activeQuality: string;
        transcodeAvailable: boolean;
    };
    trashFile(user: AuthenticatedUser, id: string): {
        id: string;
        trashedAt: string;
    };
    listTrash(user: AuthenticatedUser): TrashedFile[];
    restoreTrash(user: AuthenticatedUser, id: string): NasFile;
    permanentlyDeleteTrash(user: AuthenticatedUser, id: string): void;
    listFavorites(user: AuthenticatedUser): NasFile[];
    addFavorite(user: AuthenticatedUser, id: string): NasFile;
    removeFavorite(user: AuthenticatedUser, id: string): void;
    auditEvents(): any[];
    private readFiles;
    private ensureDeviceRegistration;
    private readDeviceRecord;
    private writeDeviceRecord;
    private publicDeviceStatus;
    private remoteAccessStatus;
    private validTunnelEndpoint;
    private refreshStorageManifest;
    private unknownStorageHealth;
    private writeFiles;
    private readTrash;
    private writeTrash;
    private readFavorites;
    private writeFavorites;
    private readShares;
    private writeShares;
    private readFamilyShares;
    private writeFamilyShares;
    private readVersions;
    private writeVersions;
    private versionLimit;
    private versionPath;
    private readFolderPermissions;
    private writeFolderPermissions;
    private readMediaJobs;
    private writeMediaJobs;
    private readUploadSessions;
    private writeUploadSessions;
    private activateScannedUpload;
    private scanUpload;
    private readQuarantinedItems;
    private writeQuarantinedItems;
    private assertDiskSpaceAvailable;
    private quarantinePath;
    private contentPath;
    private resolveStoragePath;
    private buildReadableRelativePath;
    private resolveOwnerFolderName;
    private hashFileSync;
    private transcodePath;
    private trashContentPath;
    private readBackupJobs;
    private writeBackupJobs;
    private backupRoot;
    private renameWithRetry;
    private copyDataTree;
    private copyAndHash;
    private hashFile;
    private cleanupExpiredUploads;
    private findUploadSession;
    private assertUploadParent;
    private publicUploadSession;
    private uploadPath;
    private parseChunkOffset;
    private parseExpectedChunkSize;
    private readMaxUploadBytes;
    private assertDataRootMounted;
    private createMediaJob;
    private processMediaJob;
    private processVideoMediaJob;
    private runFfmpeg;
    private updateMediaJob;
    private findModifiableFile;
    private guessContentType;
    private syncRecoveryMirrors;
    private findActiveFile;
    assertOwnsFileForFamilyAlbum(user: AuthenticatedUser, fileId: string): NasFile;
    listFamilyAlbumItems(user: AuthenticatedUser): (NasFile & {
        albumCaption?: string;
        sharedByName: string;
        addedToAlbumAt: string;
    })[];
    buildFilesZip(user: AuthenticatedUser, fileIds: string[]): {
        filename: string;
        buffer: Buffer;
        count: number;
    };
    buildFolderZip(user: AuthenticatedUser, folderId: string): {
        filename: string;
        buffer: Buffer;
        count: number;
    };
    buildUserDataExportZip(user: AuthenticatedUser): {
        filename: string;
        buffer: Buffer;
        fileCount: number;
    };
    private findReadableFile;
    private findTrashedFile;
    private findShareableFile;
    private resolvePublicShare;
    private isShareActive;
    private publicManagementShare;
    private hashToken;
    private throwPublicShareUnavailable;
    private assertOwnerOrAdmin;
    private canAccess;
    private canRead;
    private canWriteToFolder;
    private effectiveFolderPermission;
    private isFolderPermissionActive;
    private isFamilyShareActive;
    private assertNameAvailable;
    private removeFavoriteForFile;
    private audit;
    private safeName;
    private detectType;
    private safeMimeType;
    private isThumbnailSupported;
}
export {};
