import { StreamableFile } from '@nestjs/common';
import { Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { NasFile, NasService } from './nas.service';
declare class NameDto {
    name: string;
}
declare class CreateFolderDto extends NameDto {
    parentId?: string;
}
declare class MoveFileDto {
    targetParentId?: string | null;
}
declare class CopyFileDto {
    targetParentId?: string | null;
    name?: string;
}
declare class FolderPermissionDto {
    recipientUserId: string;
    canDownload?: boolean;
    canUpload?: boolean;
    canRename?: boolean;
    canDelete?: boolean;
    expiresAt?: string;
}
declare class CreateShareDto {
    expiresAt?: string;
    permission?: 'VIEW' | 'DOWNLOAD';
}
declare class CreateFamilyShareDto extends CreateShareDto {
    recipientUserId: string;
}
declare class CreateUploadDto {
    name: string;
    expectedSize: number;
    mimeType?: string;
}
declare class CreateBackupJobDto {
    name: string;
    retentionCount?: number;
    scheduleIntervalHours?: number;
    incremental?: boolean;
}
declare class UpdateRemoteAccessDto {
    enabled: boolean;
    endpoint?: string;
}
declare class VerifyBackupItemDto {
    assetId?: string;
    fileName: string;
    sha256: string;
    size?: number;
}
declare class VerifyBackupsDto {
    items: VerifyBackupItemDto[];
}
declare class CheckExistingItemDto {
    name: string;
    size: number;
    sha256?: string;
}
declare class CheckExistingDto {
    parentId?: string;
    items: CheckExistingItemDto[];
}
declare class DownloadZipDto {
    fileIds: string[];
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class NasController {
    private readonly nasService;
    private readonly authService;
    private readonly jwtService;
    constructor(nasService: NasService, authService: AuthService, jwtService: JwtService);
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
    deviceStatus(request: AuthenticatedRequest): {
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
            status: "disconnected" | "not configured" | "configured";
            remoteAccessAvailable: boolean;
        };
    };
    updateRemoteAccess(request: AuthenticatedRequest, body: UpdateRemoteAccessDto): {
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
            status: "disconnected" | "not configured" | "configured";
            remoteAccessAvailable: boolean;
        };
    };
    storageHealth(request: AuthenticatedRequest): {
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
    storagePortability(request: AuthenticatedRequest): {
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
    verifyDiskIntegrity(request: AuthenticatedRequest): {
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
    migrateReadable(request: AuthenticatedRequest): {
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
    refreshOfflineCatalog(request: AuthenticatedRequest): {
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
    recoveryManifest(request: AuthenticatedRequest): import("./nas.service").StorageManifest;
    reconcileStorage(request: AuthenticatedRequest): {
        checkedAt: string;
        indexedCount: number;
        diskContentCount: number;
        missingIndexedContent: string[];
        unindexedContent: string[];
    };
    createBackupJob(request: AuthenticatedRequest, body: CreateBackupJobDto): import("./nas.service").BackupJob;
    backupJobs(request: AuthenticatedRequest): import("./nas.service").BackupJob[];
    runBackupJob(request: AuthenticatedRequest, id: string): Promise<{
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
    verifyBackup(request: AuthenticatedRequest, id: string, snapshotId: string): Promise<{
        jobId: string;
        snapshotId: string;
        verified: boolean;
        failures: string[];
    }>;
    quarantinedItems(request: AuthenticatedRequest): import("./nas.service").QuarantinedItem[];
    files(request: AuthenticatedRequest, query?: string, type?: NasFile['type']): NasFile[];
    checkExisting(request: AuthenticatedRequest, body: CheckExistingDto): {
        results: {
            name: string;
            exists: boolean;
            matchReason: string | null;
        }[];
        existingCount: number;
    };
    verifyBackups(request: AuthenticatedRequest, body: VerifyBackupsDto): {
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
    backupCleanupSuggestions(request: AuthenticatedRequest): {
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
            duplicates: {
                id: string;
                name: string;
                size: number;
                relativePath: string;
            }[];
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
    cleanupDuplicates(request: AuthenticatedRequest): {
        movedToTrashCount: number;
        reclaimedBytes: number;
    };
    downloadFilesZip(request: AuthenticatedRequest, body: DownloadZipDto, response: Response): void;
    exportMyData(request: AuthenticatedRequest, response: Response): void;
    listUserShares(request: AuthenticatedRequest): {
        fileName: string;
        fileType: "image" | "video" | "document" | "audio" | "archive" | "other";
        active: boolean;
        id: string;
        fileId: string;
        ownerId: string;
        permission: "VIEW" | "DOWNLOAD";
        createdAt: string;
        expiresAt?: string;
        revokedAt?: string;
    }[];
    receivedFamilyShares(request: AuthenticatedRequest): NasFile[];
    familyMembers(): {
        id: string;
        username: string;
        displayName: string;
        role: Role;
    }[];
    uploadFile(request: AuthenticatedRequest, parentId?: string, file?: Express.Multer.File): NasFile;
    createUpload(request: AuthenticatedRequest, body: CreateUploadDto, parentId?: string): {
        id: string;
        name: string;
        expectedSize: number;
        receivedSize: number;
        mimeType: string | undefined;
        createdAt: string;
        expiresAt: string;
    };
    uploadStatus(request: AuthenticatedRequest, id: string): {
        id: string;
        name: string;
        expectedSize: number;
        receivedSize: number;
        mimeType: string | undefined;
        createdAt: string;
        expiresAt: string;
    };
    uploadChunk(request: AuthenticatedRequest, id: string, contentRange?: string, offset?: string): Promise<{
        id: string;
        name: string;
        expectedSize: number;
        receivedSize: number;
        mimeType: string | undefined;
        createdAt: string;
        expiresAt: string;
    }>;
    finalizeUpload(request: AuthenticatedRequest, id: string): NasFile;
    cancelUpload(request: AuthenticatedRequest, id: string): void;
    mediaStatus(request: AuthenticatedRequest, id: string): {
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
        state: import("./nas.service").MediaJobState;
        outcome: "unsupported" | "thumbnail-generated" | "video-transcoded" | "ffmpeg-unavailable" | undefined;
        hasThumbnail: boolean;
        transcodeReady: boolean;
        error: string | undefined;
        updatedAt: string;
    };
    thumbnail(request: AuthenticatedRequest, id: string, response: Response): StreamableFile;
    createStreamTicket(request: AuthenticatedRequest, id: string): Promise<{
        transcodeReady: boolean;
        streamUrl: string;
        stream720pUrl: string;
        streamOriginalUrl: string;
        previewUrl: string;
        ticket: string;
        expiresInSeconds: number;
    }>;
    createFolder(request: AuthenticatedRequest, body: CreateFolderDto): NasFile;
    rootFolderChildren(request: AuthenticatedRequest, parentId?: string): NasFile[];
    ownedFolders(request: AuthenticatedRequest): {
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
    folderChildren(request: AuthenticatedRequest, id: string): NasFile[];
    downloadFolderZip(request: AuthenticatedRequest, id: string, response: Response): void;
    listFolderPermissions(request: AuthenticatedRequest, id: string): import("./nas.service").FolderPermission[];
    grantFolderPermission(request: AuthenticatedRequest, id: string, body: FolderPermissionDto): import("./nas.service").FolderPermission;
    revokeFolderPermission(request: AuthenticatedRequest, id: string, userId: string): void;
    renameFile(request: AuthenticatedRequest, id: string, body: NameDto): NasFile;
    moveFile(request: AuthenticatedRequest, id: string, body: MoveFileDto): NasFile;
    copyFile(request: AuthenticatedRequest, id: string, body: CopyFileDto): NasFile;
    fileVersions(request: AuthenticatedRequest, id: string): import("./nas.service").FileVersion[];
    createFileVersion(request: AuthenticatedRequest, id: string): import("./nas.service").FileVersion;
    restoreFileVersion(request: AuthenticatedRequest, id: string, versionId: string): NasFile;
    createFileShare(request: AuthenticatedRequest, id: string, body: CreateShareDto): {
        shareUrl: string;
        token: string;
        id: string;
        permission: "VIEW" | "DOWNLOAD";
        createdAt: string;
        expiresAt: string | undefined;
    };
    listFileShares(request: AuthenticatedRequest, id: string): {
        id: string;
        fileId: string;
        ownerId: string;
        permission: "VIEW" | "DOWNLOAD";
        createdAt: string;
        expiresAt?: string;
        revokedAt?: string;
    }[];
    revokeFileShare(request: AuthenticatedRequest, id: string, shareId: string): {
        id: string;
        fileId: string;
        ownerId: string;
        permission: "VIEW" | "DOWNLOAD";
        createdAt: string;
        expiresAt?: string;
        revokedAt?: string;
    };
    createFamilyShare(request: AuthenticatedRequest, id: string, body: CreateFamilyShareDto): import("./nas.service").FamilyShare;
    listFamilyShares(request: AuthenticatedRequest, id: string): import("./nas.service").FamilyShare[];
    revokeFamilyShare(request: AuthenticatedRequest, id: string, shareId: string): import("./nas.service").FamilyShare;
    downloadFile(request: AuthenticatedRequest, id: string): StreamableFile;
    previewFile(request: AuthenticatedRequest, response: Response, id: string, ticket?: string): Promise<void>;
    mediaStream(request: AuthenticatedRequest, response: Response, id: string, ticket?: string, quality?: 'auto' | '720p' | 'original'): Promise<void>;
    trashFile(request: AuthenticatedRequest, id: string): {
        id: string;
        trashedAt: string;
    };
    trash(request: AuthenticatedRequest): import("./nas.service").TrashedFile[];
    restoreTrash(request: AuthenticatedRequest, id: string): NasFile;
    permanentlyDeleteTrash(request: AuthenticatedRequest, id: string): void;
    emptyTrash(request: AuthenticatedRequest): {
        deletedCount: number;
        reclaimedBytes: number;
    };
    favorites(request: AuthenticatedRequest): NasFile[];
    addFavorite(request: AuthenticatedRequest, id: string): NasFile;
    removeFavorite(request: AuthenticatedRequest, id: string): void;
    publicShareMetadata(token: string): {
        name: string;
        type: "image" | "video" | "document" | "audio" | "archive" | "other";
        size: number;
        modifiedAt: string;
        permission: "VIEW" | "DOWNLOAD";
        expiresAt: string | undefined;
    };
    publicShareDownload(token: string): StreamableFile;
    audit(): any[];
    private resolveMediaUser;
    private user;
}
export {};
