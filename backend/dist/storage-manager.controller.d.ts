import { StorageManagerService } from './storage-manager.service';
declare class RegisterStorageDto {
    mountPoint: string;
    expectedUuid: string;
}
declare class RemountStorageDto {
    device?: string;
    forceRemount?: boolean;
}
export declare class StorageManagerController {
    private readonly storageManager;
    constructor(storageManager: StorageManagerService);
    devices(): {
        deviceId: string;
        source: string;
        model: {} | null;
        serial: {} | null;
        vendor: {} | null;
        wwn: {} | null;
        capacityBytes: number;
        filesystemType: {} | null;
        filesystemUuid: {} | null;
        mountPoint: {} | null;
        transport: {} | null;
        removable: boolean;
        encryptionType: string;
        locked: boolean;
    }[];
    registrations(): ({
        state: string;
        mountPoint: string;
        source: string;
        filesystemType: string;
        filesystemUuid: string;
        totalBytes?: undefined;
        availableBytes?: undefined;
        deviceId: string;
        registeredAt: string;
        lastSeenAt: string;
    } | {
        state: string;
        source: string;
        filesystemType: string | undefined;
        filesystemUuid: string;
        mountPoint: string;
        totalBytes: number;
        availableBytes: number;
        deviceId: string;
        registeredAt: string;
        lastSeenAt: string;
    })[];
    register(body: RegisterStorageDto): import("./storage-manager.service").RegisteredStorage;
    remount(body?: RemountStorageDto): {
        mounted: boolean;
        executedOnHardware: boolean;
        mountPoint: string;
        message: string;
    } | {
        detail: string;
        message: string;
        state: string;
        mountPoint: string;
        source?: undefined;
        filesystemType?: undefined;
        filesystemUuid?: undefined;
        totalBytes?: undefined;
        availableBytes?: undefined;
        mounted: boolean;
        executedOnHardware: boolean;
    } | {
        detail: string;
        message: string;
        state: string;
        source: string;
        filesystemType: string | undefined;
        filesystemUuid: string;
        mountPoint: string;
        totalBytes: number;
        availableBytes: number;
        mounted: boolean;
        executedOnHardware: boolean;
    };
}
export {};
