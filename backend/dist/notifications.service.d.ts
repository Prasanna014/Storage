import { AuthenticatedUser } from './auth.types';
import { FamilyStorageService } from './family-storage.service';
import { SecurityMonitorService } from './security-monitor.service';
export interface EventRecord {
    event?: string;
    at?: string;
    result?: string;
    subject?: string;
    userId?: string;
    actorId?: string;
    ipAddress?: string;
    name?: string;
    fileId?: string;
}
export interface UserNotificationItem {
    id: string;
    severity: string;
    category?: string;
    title: string;
    detail: string;
    at: string;
    read: boolean;
}
export declare class NotificationsService {
    private readonly familyStorage;
    private readonly securityMonitor?;
    private readonly root;
    private readonly systemRoot;
    private readonly statePath;
    constructor(familyStorage: FamilyStorageService, securityMonitor?: SecurityMonitorService | undefined);
    securitySummary(): {
        recentLogins: EventRecord[];
        failedLogins: EventRecord[];
        storageEvents: EventRecord[];
        shareActivity: EventRecord[];
        alerts: {
            severity: string;
            category: string;
            title: string;
            detail: string;
            at: string;
        }[];
    };
    notificationsForUser(actor: AuthenticatedUser): UserNotificationItem[];
    markRead(actor: AuthenticatedUser, input: {
        id?: string;
        all?: boolean;
    }): {
        updated: boolean;
        unreadCount: number;
    };
    dismissOne(actor: AuthenticatedUser, id: string): {
        removed: boolean;
        id: string;
    };
    clearNotifications(actor: AuthenticatedUser, mode: 'read' | 'all'): {
        cleared: boolean;
        mode: "read" | "all";
        removedCount: number;
    };
    private rawNotificationsForUser;
    private stableNotificationId;
    private getUserState;
    private readStateStore;
    private quotaWarnings;
    private readEvents;
}
