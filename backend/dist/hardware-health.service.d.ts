import { AuthenticatedUser } from './auth.types';
import { RecoveryService } from './recovery.service';
export interface SmartDriveHealth {
    device: string;
    model: string;
    serial: string | null;
    transport: string | null;
    capacityBytes: number;
    smartStatus: 'PASSED' | 'WARNING' | 'FAILING' | 'UNAVAILABLE';
    temperatureC: number | null;
    powerOnHours: number | null;
    reallocatedSectors: number | null;
    pendingSectors: number | null;
    warningMessage: string | null;
    smartBridgeLimitation: string | null;
}
export declare class HardwareHealthService {
    private readonly recoveryService;
    private readonly root;
    private readonly auditPath;
    private readonly powerHelper;
    constructor(recoveryService: RecoveryService);
    health(): {
        checkedAt: string;
        platform: NodeJS.Platform;
        arch: string;
        cpuCores: number;
        loadAverage: number[];
        hostUptimeSeconds: number;
        memory: {
            totalBytes: number;
            freeBytes: number;
            usedPercent: number;
        };
        cpuTempC: number | null;
        power: {
            available: boolean;
            underVoltageNow: boolean;
            underVoltageOccurred: boolean;
            throttledNow: boolean;
            recommendedPsu: string;
            status: string;
            warning: string | null;
        };
        mountHealth: {
            mounted: boolean;
            readOnly: boolean;
            fsType: string | null;
        };
        drives: SmartDriveHealth[];
        warnings: string[];
        powerControlEnabled: boolean;
        overallStatus: string;
    };
    safePowerAction(actor: AuthenticatedUser, action: 'shutdown' | 'reboot' | 'unmount'): {
        action: "shutdown" | "reboot" | "unmount";
        metadataSynced: boolean;
        bundleId: string;
        executedOnHardware: boolean;
        message: string;
    };
    private readCpuTempC;
    private readPiThrottleStatus;
    private inspectSmartDrives;
    private inspectSingleDrive;
    private inspectMountReadOnly;
    private audit;
}
