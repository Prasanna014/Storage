import { FamilyStorageService } from './family-storage.service';
export interface EventRecord {
    event?: string;
    at?: string;
    result?: string;
    subject?: string;
    userId?: string;
    actorId?: string;
    name?: string;
    fileId?: string;
}
export declare class NotificationsService {
    private readonly familyStorage;
    private readonly root;
    private readonly systemRoot;
    constructor(familyStorage: FamilyStorageService);
    securitySummary(): {
        recentLogins: EventRecord[];
        failedLogins: EventRecord[];
        storageEvents: EventRecord[];
        shareActivity: EventRecord[];
        alerts: {
            severity: string;
            title: string;
            detail: string;
            at: string | undefined;
        }[];
    };
    notifications(): {
        severity: string;
        title: string;
        detail: string;
        at: string | undefined;
    }[];
    private quotaWarnings;
    private readEvents;
}
