import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuthService } from './auth.service';
import { FamilyStorageService } from './family-storage.service';
import { HardwareHealthService } from './hardware-health.service';
import { NasService } from './nas.service';
import { RecoveryService } from './recovery.service';
export interface SecurityAlert {
    id: string;
    severity: 'critical' | 'high' | 'warning' | 'info';
    category: 'failed_login' | 'user_lifecycle' | 'permission_change' | 'unknown_device' | 'access_anomaly' | 'mass_deletion' | 'network_security' | 'storage_health' | 'hardware_telemetry' | 'backup_status' | 'service_restart' | 'quota';
    title: string;
    detail: string;
    at: string;
}
export declare class SecurityMonitorService implements OnModuleInit, OnModuleDestroy {
    private readonly authService;
    private readonly familyStorage;
    private readonly hardwareHealth?;
    private readonly nasService?;
    private readonly recoveryService?;
    private readonly root;
    private readonly systemRoot;
    private readonly chainPath;
    private readonly bootsPath;
    private monitorTimer?;
    private lastSweepAt;
    private autoProtectEnabled;
    constructor(authService: AuthService, familyStorage: FamilyStorageService, hardwareHealth?: HardwareHealthService | undefined, nasService?: NasService | undefined, recoveryService?: RecoveryService | undefined);
    onModuleInit(): void;
    onModuleDestroy(): void;
    setAutoProtect(actorId: string, enabled: boolean): {
        autoProtectEnabled: boolean;
    };
    manualUnblockIp(actorId: string, ipAddress: string): {
        unblocked: boolean;
        ipAddress: string;
    };
    runSweep(trigger?: 'scheduled' | 'manual'): {
        sweptAt: string;
        totalAlerts: number;
        highOrCriticalCount: number;
        alerts: SecurityAlert[];
    };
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
        alerts: SecurityAlert[];
    };
    collectAllAlerts(): SecurityAlert[];
    appendChain(actor: string, action: string, detail: string): void;
    verifyAuditChain(): {
        intact: boolean;
        entryCount: number;
        latestHash: string | null;
        brokenAtSeq: number | null;
    };
    private recordServiceBoot;
    private readBoots;
    private readChainEntries;
    private readAllAuditEvents;
}
