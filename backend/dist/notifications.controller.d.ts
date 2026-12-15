import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { NotificationsService } from './notifications.service';
declare class MarkReadDto {
    id?: string;
    all?: boolean;
}
declare class ClearNotificationsDto {
    mode: 'read' | 'all';
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class NotificationsController {
    private readonly notifications;
    constructor(notifications: NotificationsService);
    list(request: AuthenticatedRequest): import("./notifications.service").UserNotificationItem[];
    markRead(body: MarkReadDto, request: AuthenticatedRequest): {
        updated: boolean;
        unreadCount: number;
    };
    clear(body: ClearNotificationsDto, request: AuthenticatedRequest): {
        cleared: boolean;
        mode: "read" | "all";
        removedCount: number;
    };
    dismiss(id: string, request: AuthenticatedRequest): {
        removed: boolean;
        id: string;
    };
    securitySummary(): {
        recentLogins: import("./notifications.service").EventRecord[];
        failedLogins: import("./notifications.service").EventRecord[];
        storageEvents: import("./notifications.service").EventRecord[];
        shareActivity: import("./notifications.service").EventRecord[];
        alerts: {
            severity: string;
            category: string;
            title: string;
            detail: string;
            at: string;
        }[];
    };
}
export {};
