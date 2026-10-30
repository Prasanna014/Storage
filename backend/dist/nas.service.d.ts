import { AuthenticatedUser } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
import { AuthService } from './auth.service';
export interface NasFile {
    id: string;
    name: string;
    type: 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';
    size: number;
    modifiedAt: string;
    owner: string;
    ownerId: string;
    parentId?: string;
    relativePath?: string;
    shared: boolean;
    isFolder?: boolean;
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
    outcome?: 'thumbnail-generated' | 'unsupported';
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
    createdAt: string;
    createdBy: string;
    lastRunAt?: string;
    lastResult?: 'completed' | 'failed';
    lastSnapshotId?: string;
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
export declare class NasService {
    private readonly familyStorage;
    private readonly authService;
    private readonly root;
    private readonly startedAt;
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
    constructor(familyStorage: FamilyStorageService, authService: AuthService);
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
    createBackupJob(user: AuthenticatedUser, name: string, retentionCount?: number): BackupJob;
    listBackupJobs(user: AuthenticatedUser): BackupJob[];
    runBackupJob(user: AuthenticatedUser, id: string): Promise<{
        snapshotPath: string;
        id: string;
        name: string;
        retentionCount: number;
        createdAt: string;
        createdBy: string;
        lastRunAt?: string;
        lastResult?: "completed" | "failed";
        lastSnapshotId?: string;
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
        mimeType: string | undefined;
        state: MediaJobState;
        outcome: "thumbnail-generated" | "unsupported" | undefined;
        error: string | undefined;
        updatedAt: string;
    };
    thumbnail(user: AuthenticatedUser, id: string): import("fs").ReadStream;
    createFolder(user: AuthenticatedUser, name: string, parentId?: string): NasFile;
    grantFolderPermission(user: AuthenticatedUser, folderId: string, recipientUserId: string, canDownload: boolean, canUpload: boolean, expiresAt?: string): FolderPermission;
    revokeFolderPermission(user: AuthenticatedUser, folderId: string, recipientUserId: string): void;
    renameFile(user: AuthenticatedUser, id: string, name: string): NasFile;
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
        stream: import("fs").ReadStream;
    };
    download(user: AuthenticatedUser, id: string): {
        file: NasFile;
        stream: import("fs").ReadStream;
    };
    mediaStream(user: AuthenticatedUser, id: string, range?: string): {
        file: NasFile;
        stream: import("fs").ReadStream;
        total: number;
        start: number;
        end: number;
        partial: boolean;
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
    private quarantinePath;
    private contentPath;
    private trashContentPath;
    private readBackupJobs;
    private writeBackupJobs;
    private backupRoot;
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
    private updateMediaJob;
    private findActiveFile;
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
