import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
import { HardwareHealthService } from './hardware-health.service';
import { OnboardingService } from './onboarding.service';
import { SecurityMonitorService } from './security-monitor.service';
import { StorageManagerService } from './storage-manager.service';
import { StorageSecurityService } from './storage-security.service';
export type GuardianDeviceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'EXPIRED';
export type GuardianDeviceType = 'ios' | 'android' | 'web' | 'desktop' | 'other';
export interface GuardianDevicePermissions {
    canAccessFiles: boolean;
    canUpload: boolean;
    canShare: boolean;
    canAdmin: boolean;
}
export interface GuardianDeviceRecord {
    id: string;
    userId: string;
    username: string;
    deviceName: string;
    deviceType: GuardianDeviceType;
    publicKeyPem: string;
    fingerprint: string;
    status: GuardianDeviceStatus;
    permissions: GuardianDevicePermissions;
    registeredAt: string;
    approvedAt: string | null;
    approvedBy: string | null;
    lastAuthenticatedAt: string | null;
    lastIpAddress: string | null;
    expiresAt: string | null;
    revokedAt: string | null;
    revokedBy: string | null;
}
export interface GuardianEventRecord {
    seq: number;
    id: string;
    eventType: string;
    timestamp: string;
    deviceId: string | null;
    sourceAddress: string | null;
    severity: 'info' | 'warning' | 'high' | 'critical';
    actionTaken: string;
    recommendedResponse: string;
    detail: string;
    prevHash: string;
    entryHash: string;
}
export interface GuardianNotificationRecord {
    id: string;
    eventType: string;
    timestamp: string;
    deviceId: string | null;
    sourceAddress: string | null;
    severity: 'warning' | 'high' | 'critical';
    actionTaken: string;
    recommendedResponse: string;
    detail: string;
    acknowledged: boolean;
    acknowledgedAt: string | null;
    deliveryStatus: 'queued-local' | 'acknowledged';
    source: string;
}
export interface GuardianPolicy {
    appLocked: boolean;
    appLockReason: string | null;
    appLockedAt: string | null;
    appLockedBy: string | null;
}
export declare class DeviceGuardianService {
    private readonly authService;
    private readonly hardwareHealth?;
    private readonly storageManager?;
    private readonly storageSecurity?;
    private readonly securityMonitor?;
    private readonly onboarding?;
    private readonly root;
    private readonly systemRoot;
    private readonly devicesPath;
    private readonly policyPath;
    private readonly eventsPath;
    private readonly notificationsPath;
    private readonly heartbeatPath;
    private readonly fallbackDir;
    private readonly challenges;
    private readonly rateLimits;
    constructor(authService: AuthService, hardwareHealth?: HardwareHealthService | undefined, storageManager?: StorageManagerService | undefined, storageSecurity?: StorageSecurityService | undefined, securityMonitor?: SecurityMonitorService | undefined, onboarding?: OnboardingService | undefined);
    createPairingChallenge(ipAddress: string): {
        challengeId: `${string}-${string}-${string}-${string}-${string}`;
        nonce: string;
        algorithm: string;
        messageToSign: string;
        expiresAt: string;
        deviceCode: string;
        note: string;
    };
    registerDeviceWithChallenge(input: {
        challengeId: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        publicKeyPem: string;
        signatureBase64: string;
        username: string;
        password: string;
        mfaCode?: string;
        setupPassword?: string;
    }, ipAddress: string, userAgent?: string): Promise<{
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
            status: GuardianDeviceStatus;
            permissions: GuardianDevicePermissions;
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
            status: GuardianDeviceStatus;
            permissions: GuardianDevicePermissions;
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
    createAuthChallenge(deviceId: string, ipAddress: string): {
        challengeId: `${string}-${string}-${string}-${string}-${string}`;
        nonce: string;
        deviceId: string;
        algorithm: string;
        messageToSign: string;
        expiresAt: string;
    };
    authenticateDeviceWithChallenge(input: {
        deviceId: string;
        challengeId: string;
        signatureBase64: string;
        mfaCode?: string;
    }, ipAddress: string, userAgent?: string): Promise<{
        device: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: GuardianDeviceStatus;
            permissions: GuardianDevicePermissions;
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
    isAppLocked(): boolean;
    assertRequestAuthorized(deviceId: string | undefined, user: AuthenticatedUser, ipAddress: string, method: string, path: string): void;
    assertDeviceStillApprovedForRefresh(deviceId: string, userId: string, ipAddress: string): void;
    listDevices(actor: AuthenticatedUser): {
        activeSessionCount: number;
        hasActiveSession: boolean;
        isTemporary: boolean;
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: GuardianDeviceStatus;
        permissions: GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    }[];
    approveDevice(actor: AuthenticatedUser, deviceId: string, options: {
        permissions?: Partial<GuardianDevicePermissions>;
        expiresAt?: string | null;
        durationHours?: number;
    }, ipAddress: string): {
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: GuardianDeviceStatus;
        permissions: GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    };
    rejectDevice(actor: AuthenticatedUser, deviceId: string, ipAddress: string): {
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: GuardianDeviceStatus;
        permissions: GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    };
    revokeDevice(actor: AuthenticatedUser, deviceId: string, ipAddress: string): {
        terminatedSessions: number;
        revokedRefreshTokens: number;
        device: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: GuardianDeviceStatus;
            permissions: GuardianDevicePermissions;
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
    updateDevice(actor: AuthenticatedUser, deviceId: string, patch: {
        deviceName?: string;
        permissions?: Partial<GuardianDevicePermissions>;
        expiresAt?: string | null;
        durationHours?: number;
    }, ipAddress: string): {
        id: string;
        userId: string;
        username: string;
        deviceName: string;
        deviceType: GuardianDeviceType;
        fingerprint: string;
        status: GuardianDeviceStatus;
        permissions: GuardianDevicePermissions;
        registeredAt: string;
        approvedAt: string | null;
        approvedBy: string | null;
        lastAuthenticatedAt: string | null;
        lastIpAddress: string | null;
        expiresAt: string | null;
        revokedAt: string | null;
        revokedBy: string | null;
    };
    terminateDeviceSessions(actor: AuthenticatedUser, deviceId: string, ipAddress: string): {
        terminatedSessions: number;
        revokedRefreshTokens: number;
        deviceId: string;
    };
    setAppLock(actor: AuthenticatedUser, locked: boolean, reason: string | undefined, ipAddress: string): GuardianPolicy;
    overview(actor: AuthenticatedUser): {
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
        policy: GuardianPolicy;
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
    inspectNetworkSecurity(): {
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
    inspectStorageSecurity(): {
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
    readDaemonStatus(): {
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
    listEvents(limit?: number): GuardianEventRecord[];
    listNotifications(limit?: number): GuardianNotificationRecord[];
    acknowledgeNotification(actor: AuthenticatedUser, id: string): GuardianNotificationRecord;
    acknowledgeAllNotifications(): {
        acknowledgedCount: number;
    };
    removeNotification(id: string): {
        removed: boolean;
        id: string;
    };
    clearNotifications(mode: 'read' | 'all'): {
        cleared: boolean;
        mode: "read" | "all";
        removedCount: number;
        remainingCount: number;
    };
    exportSanitizedLogs(actor: AuthenticatedUser): {
        exportedAt: string;
        exportedBy: string;
        sanitized: boolean;
        containsCredentialsOrFileContents: boolean;
        daemonStatus: {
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
        eventChainVerification: {
            intact: boolean;
            entryCount: number;
            latestHash: string | null;
            brokenAtSeq: number | null;
        };
        devices: {
            id: string;
            userId: string;
            username: string;
            deviceName: string;
            deviceType: GuardianDeviceType;
            fingerprint: string;
            status: GuardianDeviceStatus;
            permissions: GuardianDevicePermissions;
            registeredAt: string;
            approvedAt: string | null;
            approvedBy: string | null;
            lastAuthenticatedAt: string | null;
            lastIpAddress: string | null;
            expiresAt: string | null;
            revokedAt: string | null;
            revokedBy: string | null;
        }[];
        events: GuardianEventRecord[];
        notifications: GuardianNotificationRecord[];
    };
    verifyGuardianEventChain(): {
        intact: boolean;
        entryCount: number;
        latestHash: string | null;
        brokenAtSeq: number | null;
    };
    recordEvent(input: {
        eventType: string;
        severity: 'info' | 'warning' | 'high' | 'critical';
        deviceId?: string | null;
        sourceAddress?: string | null;
        actionTaken: string;
        recommendedResponse: string;
        detail: string;
    }): void;
    private assertDeviceStateAllowsAccess;
    private findAndRefreshExpiry;
    private refreshDeviceExpiryInMemory;
    private parseEd25519PublicKey;
    private consumeChallenge;
    private pruneExpiredChallenges;
    private enforceRateLimit;
    private validateFutureIso;
    private sanitizeLogText;
    private toPublicDevice;
    private readDevices;
    private writeDevices;
    private readPolicy;
    private readEvents;
    private readNotifications;
}
