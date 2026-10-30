import { StreamableFile } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { Role } from './auth.types';
import { AuthenticatedUser } from './auth.types';
import { NasFile, NasService } from './nas.service';
declare class NameDto {
    name: string;
}
declare class CreateFolderDto extends NameDto {
    parentId?: string;
}
declare class FolderPermissionDto {
    recipientUserId: string;
    canDownload?: boolean;
    canUpload?: boolean;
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
}
declare class UpdateRemoteAccessDto {
    enabled: boolean;
    endpoint?: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class NasController {
    private readonly nasService;
    private readonly authService;
    constructor(nasService: NasService, authService: AuthService);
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
    verifyBackup(request: AuthenticatedRequest, id: string, snapshotId: string): Promise<{
        jobId: string;
        snapshotId: string;
        verified: boolean;
        failures: string[];
    }>;
    quarantinedItems(request: AuthenticatedRequest): import("./nas.service").QuarantinedItem[];
    files(request: AuthenticatedRequest, query?: string, type?: NasFile['type']): NasFile[];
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
        mimeType: string | undefined;
        state: import("./nas.service").MediaJobState;
        outcome: "thumbnail-generated" | "unsupported" | undefined;
        error: string | undefined;
        updatedAt: string;
    };
    thumbnail(request: AuthenticatedRequest, id: string): StreamableFile;
    createFolder(request: AuthenticatedRequest, body: CreateFolderDto): NasFile;
    rootFolderChildren(request: AuthenticatedRequest, parentId?: string): NasFile[];
    folderChildren(request: AuthenticatedRequest, id: string): NasFile[];
    grantFolderPermission(request: AuthenticatedRequest, id: string, body: FolderPermissionDto): import("./nas.service").FolderPermission;
    revokeFolderPermission(request: AuthenticatedRequest, id: string, userId: string): void;
    renameFile(request: AuthenticatedRequest, id: string, body: NameDto): NasFile;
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
    mediaStream(request: AuthenticatedRequest, response: Response, id: string): void;
    trashFile(request: AuthenticatedRequest, id: string): {
        id: string;
        trashedAt: string;
    };
    trash(request: AuthenticatedRequest): import("./nas.service").TrashedFile[];
    restoreTrash(request: AuthenticatedRequest, id: string): NasFile;
    permanentlyDeleteTrash(request: AuthenticatedRequest, id: string): void;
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
    private user;
}
export {};
