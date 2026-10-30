import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { StorageSecurityService } from './storage-security.service';
declare class StorageCredentialDto {
    password: string;
    trustedForAutoUnlock?: boolean;
}
declare class UnlockStorageDto {
    password?: string;
    remember?: boolean;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class StorageSecurityController {
    private readonly storageSecurity;
    constructor(storageSecurity: StorageSecurityService);
    listDevices(): {
        id: string;
        name: string;
        manufacturer: string | null;
        serial: string | null;
        capacityBytes: number;
        transport: string | null;
        rotational: boolean;
        filesystem: string | null;
        filesystemUuid: string | null;
        mountpoint: string | null;
        identityStable: boolean;
        encrypted: boolean;
        encryptionType: string;
        locked: boolean;
        credentialStored: boolean;
        trustedForAutoUnlock: boolean;
    }[];
    device(id: string): {
        id: string;
        name: string;
        manufacturer: string | null;
        serial: string | null;
        capacityBytes: number;
        transport: string | null;
        rotational: boolean;
        filesystem: string | null;
        filesystemUuid: string | null;
        mountpoint: string | null;
        identityStable: boolean;
        encrypted: boolean;
        encryptionType: string;
        locked: boolean;
        credentialStored: boolean;
        trustedForAutoUnlock: boolean;
    };
    storeCredential(id: string, body: StorageCredentialDto, request: AuthenticatedRequest): {
        id: string;
        name: string;
        manufacturer: string | null;
        serial: string | null;
        capacityBytes: number;
        transport: string | null;
        rotational: boolean;
        filesystem: string | null;
        filesystemUuid: string | null;
        mountpoint: string | null;
        identityStable: boolean;
        encrypted: boolean;
        encryptionType: string;
        locked: boolean;
        credentialStored: boolean;
        trustedForAutoUnlock: boolean;
    };
    removeCredential(id: string, request: AuthenticatedRequest): void;
    unlock(id: string, body: UnlockStorageDto, request: AuthenticatedRequest): {
        deviceId: string;
        mapper: string;
        state: string;
        mountRequired: boolean;
    };
    private user;
}
export {};
