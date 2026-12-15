import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { HardwareHealthService } from './hardware-health.service';
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class HardwareHealthController {
    private readonly hardwareHealth;
    constructor(hardwareHealth: HardwareHealthService);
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
        drives: import("./hardware-health.service").SmartDriveHealth[];
        warnings: string[];
        powerControlEnabled: boolean;
        overallStatus: string;
    };
    safeShutdown(request: AuthenticatedRequest): {
        action: "shutdown" | "reboot" | "unmount";
        metadataSynced: boolean;
        bundleId: string;
        executedOnHardware: boolean;
        message: string;
    };
    safeReboot(request: AuthenticatedRequest): {
        action: "shutdown" | "reboot" | "unmount";
        metadataSynced: boolean;
        bundleId: string;
        executedOnHardware: boolean;
        message: string;
    };
    safeEject(request: AuthenticatedRequest): {
        action: "shutdown" | "reboot" | "unmount";
        metadataSynced: boolean;
        bundleId: string;
        executedOnHardware: boolean;
        message: string;
    };
    private user;
}
export {};
