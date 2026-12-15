import { AuthenticatedUser } from './auth.types';
import { UserVaultService } from './user-vault.service';
export interface BackedUpContact {
    id: string;
    name: string;
    phones: string[];
    emails: string[];
    organization?: string;
    note?: string;
}
export interface UserContactsBackupStore {
    schemaVersion: 1;
    userId: string;
    username: string;
    deviceName: string;
    updatedAt: string;
    snapshotCount: number;
    contacts: BackedUpContact[];
}
export declare class ContactsService {
    private readonly userVault?;
    private readonly root;
    private readonly systemRoot;
    private readonly contactsDir;
    private readonly filesRoot;
    private readonly auditPath;
    constructor(userVault?: UserVaultService | undefined);
    summary(user: AuthenticatedUser): {
        totalContacts: number;
        lastBackedUpAt: string | null;
        deviceName: string | null;
        snapshotCount: number;
        readyForNewPhone: boolean;
    };
    list(user: AuthenticatedUser, query?: string): {
        updatedAt: null;
        deviceName: null;
        contacts: BackedUpContact[];
    } | {
        updatedAt: string;
        deviceName: string;
        contacts: BackedUpContact[];
    };
    backupContacts(user: AuthenticatedUser, input: {
        deviceName?: string;
        contacts?: Array<{
            name: string;
            phones?: string[];
            emails?: string[];
            organization?: string;
            note?: string;
        }>;
        vcfContent?: string;
        mergeExisting?: boolean;
    }): {
        totalContacts: number;
        deviceName: string;
        lastBackedUpAt: string;
        snapshotCount: number;
        readyForNewPhone: boolean;
    };
    exportVcf(user: AuthenticatedUser): {
        filename: string;
        vcf: string;
        count: number;
    };
    static deduplicateContacts(list: BackedUpContact[]): BackedUpContact[];
    static buildVcf(contacts: BackedUpContact[]): string;
    static parseVcf(raw: string): BackedUpContact[];
    private writePortableVcfCopy;
    private storePath;
    private readStore;
    private audit;
}
