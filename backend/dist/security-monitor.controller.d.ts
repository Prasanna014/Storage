import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { SecurityMonitorService } from './security-monitor.service';
declare class UnblockIpDto {
    ipAddress: string;
}
declare class ToggleAutoProtectDto {
    enabled: boolean;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class SecurityMonitorController {
    private readonly monitor;
    constructor(monitor: SecurityMonitorService);
    status(): {
        agent: {
            active: boolean;
            mode: string;
            autoProtectEnabled: boolean;
            externalAiDataSharing: boolean;
            canModifyPermissions: boolean;
            canCreateUsers: boolean;
            canDeleteUserFiles: boolean;
            protectsOwnerAccess: boolean;
            lastSweepAt: string;
        };
        auditChain: {
            intact: boolean;
            entryCount: number;
            latestHash: string | null;
            brokenAtSeq: number | null;
        };
        serviceStability: {
            totalRecordedStarts: number;
            startsInLastHour: number;
            unexpectedRestartAlert: boolean;
            latestStartedAt: string;
        };
        blockedIps: import("./auth.service").BlockedIpRecord[];
        alertCounts: {
            critical: number;
            high: number;
            warning: number;
            info: number;
        };
        alerts: import("./security-monitor.service").SecurityAlert[];
    };
    verifyChain(): {
        intact: boolean;
        entryCount: number;
        latestHash: string | null;
        brokenAtSeq: number | null;
    };
    scan(): {
        sweptAt: string;
        totalAlerts: number;
        highOrCriticalCount: number;
        alerts: import("./security-monitor.service").SecurityAlert[];
    };
    unblockIp(body: UnblockIpDto, request: AuthenticatedRequest): {
        unblocked: boolean;
        ipAddress: string;
    };
    toggleAutoProtect(body: ToggleAutoProtectDto, request: AuthenticatedRequest): {
        autoProtectEnabled: boolean;
    };
    private user;
}
export {};
