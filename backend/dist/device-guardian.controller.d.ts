import { Request, Response } from 'express';
import { AuthenticatedUser } from './auth.types';
import { DeviceGuardianService, GuardianDeviceType } from './device-guardian.service';
declare class PairingRegisterDto {
    challengeId: string;
    deviceName: string;
    deviceType: GuardianDeviceType;
    publicKeyPem: string;
    signatureBase64: string;
    username: string;
    password: string;
    mfaCode?: string;
    setupPassword?: string;
}
declare class AuthChallengeDto {
    deviceId: string;
}
declare class AuthTokenDto {
    deviceId: string;
    challengeId: string;
    signatureBase64: string;
    mfaCode?: string;
}
declare class DevicePermissionsDto {
    canAccessFiles?: boolean;
    canUpload?: boolean;
    canShare?: boolean;
    canAdmin?: boolean;
}
declare class ApproveDeviceDto {
    permissions?: DevicePermissionsDto;
    expiresAt?: string | null;
    durationHours?: number;
}
declare class UpdateDeviceDto {
    deviceName?: string;
    permissions?: DevicePermissionsDto;
    expiresAt?: string | null;
    durationHours?: number;
}
declare class AppLockDto {
    locked: boolean;
    reason?: string;
}
declare class ClearGuardianNotificationsDto {
    mode: 'read' | 'all';
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class DeviceGuardianController {
    private readonly guardian;
    constructor(guardian: DeviceGuardianService);
    pairingChallenge(request: Request): {
        challengeId: `${string}-${string}-${string}-${string}-${string}`;
        nonce: string;
        algorithm: string;
        messageToSign: string;
        expiresAt: string;
        deviceCode: string;
        note: string;
    };
    registerDevice(body: PairingRegisterDto, request: Request): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
        device: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: import("./device-guardian.service").GuardianDeviceStatus;
            permissions: import("./device-guardian.service").GuardianDevicePermissions;
            registeredAt: string;
            approvedAt: string | null;
            approvedBy: string | null;
            lastAuthenticatedAt: string | null;
            lastIpAddress: string | null;
            expiresAt: string | null;
            revokedAt: string | null;
            revokedBy: string | null;
        };
        requiresOwnerApproval: boolean;
        message?: undefined;
    } | {
        device: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: import("./device-guardian.service").GuardianDeviceStatus;
            permissions: import("./device-guardian.service").GuardianDevicePermissions;
            registeredAt: string;
            approvedAt: string | null;
            approvedBy: string | null;
            lastAuthenticatedAt: string | null;
            lastIpAddress: string | null;
            expiresAt: string | null;
            revokedAt: string | null;
            revokedBy: string | null;
        };
        requiresOwnerApproval: boolean;
        message: string;
    }>;
    authChallenge(body: AuthChallengeDto, request: Request): {
        challengeId: `${string}-${string}-${string}-${string}-${string}`;
        nonce: string;
        deviceId: string;
        algorithm: string;
        messageToSign: string;
        expiresAt: string;
    };
    authToken(body: AuthTokenDto, request: Request): Promise<{
        device: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: import("./device-guardian.service").GuardianDeviceStatus;
            permissions: import("./device-guardian.service").GuardianDevicePermissions;
            registeredAt: string;
            approvedAt: string | null;
            approvedBy: string | null;
            lastAuthenticatedAt: string | null;
            lastIpAddress: string | null;
            expiresAt: string | null;
            revokedAt: string | null;
            revokedBy: string | null;
        };
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: AuthenticatedUser;
        deviceId: string;
    }>;
    overview(request: AuthenticatedRequest): {
        checkedAt: string;
        overallHealth: string;
        strictApprovedDevicePolicy: boolean;
        llmUsed: boolean;
        daemon: {
            warning: string | null;
            checkedAt: string;
            intervalSeconds?: number;
            pid?: number;
            mainAppHealthy?: boolean;
            storageAvailable?: boolean;
            storageReadOnly?: boolean;
            funnelEnabled?: boolean;
            usingFallbackStateDir?: boolean;
            version?: string;
            operational: boolean;
            status: string;
            heartbeatAgeSeconds: number;
        } | {
            operational: boolean;
            status: string;
            heartbeatAgeSeconds: null;
            pid: null;
            checkedAt: null;
            warning: string;
        };
        policy: import("./device-guardian.service").GuardianPolicy;
        deviceCounts: {
            total: number;
            approved: number;
            pending: number;
            rejected: number;
            revoked: number;
            expired: number;
            temporary: number;
        };
        activeSessionsCount: number;
        suspiciousAttemptsCount: number;
        unreadNotificationsCount: number;
        eventChain: {
            intact: boolean;
            entryCount: number;
            latestHash: string | null;
            brokenAtSeq: number | null;
        };
        blockedIps: import("./auth.service").BlockedIpRecord[];
        networkSummary: {
            tailscaleConnected: boolean;
            funnelEnabled: boolean;
            publicExposureStatus: string;
            firewallStatus: string;
            listeningPortsCount: number;
        };
        storageSummary: {
            overallStatus: string;
            mounted: boolean;
            encrypted: boolean;
            warningsCount: number;
        };
        monitorAlertsCount: number;
    };
    devices(request: AuthenticatedRequest): {
        activeSessionCount: number;
        hasActiveSession: boolean;
        isTemporary: boolean;
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: import("./device-guardian.service").GuardianDeviceStatus;
        permissions: import("./device-guardian.service").GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    }[];
    approve(id: string, body: ApproveDeviceDto, request: AuthenticatedRequest): {
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: import("./device-guardian.service").GuardianDeviceStatus;
        permissions: import("./device-guardian.service").GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    };
    reject(id: string, request: AuthenticatedRequest): {
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: import("./device-guardian.service").GuardianDeviceStatus;
        permissions: import("./device-guardian.service").GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    };
    revoke(id: string, request: AuthenticatedRequest): {
        terminatedSessions: number;
        revokedRefreshTokens: number;
        device: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: import("./device-guardian.service").GuardianDeviceStatus;
            permissions: import("./device-guardian.service").GuardianDevicePermissions;
            registeredAt: string;
            approvedAt: string | null;
            approvedBy: string | null;
            lastAuthenticatedAt: string | null;
            lastIpAddress: string | null;
            expiresAt: string | null;
            revokedAt: string | null;
            revokedBy: string | null;
        };
    };
    update(id: string, body: UpdateDeviceDto, request: AuthenticatedRequest): {
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: import("./device-guardian.service").GuardianDeviceStatus;
        permissions: import("./device-guardian.service").GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    };
    terminateSessions(id: string, request: AuthenticatedRequest): {
        terminatedSessions: number;
        revokedRefreshTokens: number;
        deviceId: string;
    };
    network(): {
        checkedAt: string;
        platform: NodeJS.Platform;
        hostLimitation: string | null;
        lanIps: string[];
        localLanWorksWithoutTailscale: boolean;
        tailscale: {
            installed: boolean;
            daemonStatus: string;
            connected: boolean;
            selfHostname: string | null;
            tailnetIps: string[];
            registeredPeersCount: number;
            tailscaleSshEnabled: boolean;
            exitNodeActive: boolean;
            subnetRoutes: string[];
            serveConfigSummary: string;
        };
        funnelEnabled: boolean;
        publicExposureStatus: string;
        firewall: {
            status: string;
            detail: string;
        };
        listeningPorts: {
            proto: string;
            address: string;
            port: number | null;
            scope: "loopback" | "lan-or-all";
        }[];
        exposureMatrix: {
            service: string;
            port: number;
            lan: string;
            tailnet: string;
            publicInternet: string;
        }[];
        architectureNote: string;
    };
    storage(): {
        checkedAt: string;
        dataRoot: string;
        mounted: boolean;
        mountReadOnly: boolean;
        overallStatus: string;
        encrypted: boolean;
        encryptionMode: string;
        smartDrives: import("./hardware-health.service").SmartDriveHealth[];
        detectedDevices: unknown[];
        warnings: string[];
        powerLossNote: string;
    };
    events(limit?: string): {
        chain: {
            intact: boolean;
            entryCount: number;
            latestHash: string | null;
            brokenAtSeq: number | null;
        };
        events: import("./device-guardian.service").GuardianEventRecord[];
    };
    notifications(limit?: string): import("./device-guardian.service").GuardianNotificationRecord[];
    ackNotification(id: string, request: AuthenticatedRequest): import("./device-guardian.service").GuardianNotificationRecord;
    ackAll(): {
        acknowledgedCount: number;
    };
    clearNotifications(body: ClearGuardianNotificationsDto): {
        cleared: boolean;
        mode: "read" | "all";
        removedCount: number;
        remainingCount: number;
    };
    removeNotification(id: string): {
        removed: boolean;
        id: string;
    };
    appLock(body: AppLockDto, request: AuthenticatedRequest): import("./device-guardian.service").GuardianPolicy;
    exportLogs(request: AuthenticatedRequest, response: Response): void;
    private actor;
}
export {};
