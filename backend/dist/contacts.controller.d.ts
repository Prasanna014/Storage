import { Request, Response } from 'express';
import { AuthenticatedUser } from './auth.types';
import { ContactsService } from './contacts.service';
declare class ContactItemDto {
    name: string;
    phones?: string[];
    emails?: string[];
    organization?: string;
    note?: string;
}
declare class BackupContactsDto {
    deviceName?: string;
    contacts?: ContactItemDto[];
    vcfContent?: string;
    mergeExisting?: boolean;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class ContactsController {
    private readonly contactsService;
    constructor(contactsService: ContactsService);
    summary(request: AuthenticatedRequest): {
        totalContacts: number;
        lastBackedUpAt: string | null;
        deviceName: string | null;
        snapshotCount: number;
        readyForNewPhone: boolean;
    };
    list(request: AuthenticatedRequest, q?: string): {
        updatedAt: null;
        deviceName: null;
        contacts: import("./contacts.service").BackedUpContact[];
    } | {
        updatedAt: string;
        deviceName: string;
        contacts: import("./contacts.service").BackedUpContact[];
    };
    backup(request: AuthenticatedRequest, body: BackupContactsDto): {
        totalContacts: number;
        deviceName: string;
        lastBackedUpAt: string;
        snapshotCount: number;
        readyForNewPhone: boolean;
    };
    exportVcf(request: AuthenticatedRequest, response: Response): void;
    private user;
}
export {};
