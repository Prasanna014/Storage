export interface RegisteredStorage {
    deviceId: string;
    filesystemUuid: string;
    source: string;
    mountPoint: string;
    filesystemType: string;
    registeredAt: string;
    lastSeenAt: string;
    state: 'CONNECTED' | 'DISCONNECTED' | 'READ_ONLY' | 'UNKNOWN';
}
export declare class StorageManagerService {
    private readonly systemRoot;
    private readonly registrationsPath;
    private readonly allowedMountRoot;
    constructor();
    discover(): {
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
    inspectMount(mountPoint: string): {
        state: string;
        mountPoint: string;
        source?: undefined;
        filesystemType?: undefined;
        filesystemUuid?: undefined;
        totalBytes?: undefined;
        availableBytes?: undefined;
    } | {
        state: string;
        source: string;
        filesystemType: string | undefined;
        filesystemUuid: string;
        mountPoint: string;
        totalBytes: number;
        availableBytes: number;
    };
    register(mountPoint: string, expectedUuid: string): RegisteredStorage;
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
    private assertLinux;
    private assertMountPath;
    private flatten;
    private identity;
    private readRegistrations;
    private writeRegistrations;
}
