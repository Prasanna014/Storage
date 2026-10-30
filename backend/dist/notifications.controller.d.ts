import { NotificationsService } from './notifications.service';
export declare class NotificationsController {
    private readonly notifications;
    constructor(notifications: NotificationsService);
    list(): {
        severity: string;
        title: string;
        detail: string;
        at: string | undefined;
    }[];
    securitySummary(): {
        recentLogins: import("./notifications.service").EventRecord[];
        failedLogins: import("./notifications.service").EventRecord[];
        storageEvents: import("./notifications.service").EventRecord[];
        shareActivity: import("./notifications.service").EventRecord[];
        alerts: {
            severity: string;
            title: string;
            detail: string;
            at: string | undefined;
        }[];
    };
}
