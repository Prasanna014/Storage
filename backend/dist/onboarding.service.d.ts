import { AuthService } from './auth.service';
import { FamilyStorageService } from './family-storage.service';
import { RecoveryService } from './recovery.service';
export interface ProvisioningRecord {
    schemaVersion: 1;
    deviceCode: string;
    applianceName: string;
    claimed: boolean;
    claimedAt?: string;
    claimCodeHash?: string;
    createdAt: string;
}
export declare class OnboardingService {
    private readonly authService;
    private readonly familyStorage;
    private readonly recoveryService;
    private readonly root;
    private readonly systemRoot;
    private readonly provisioningPath;
    constructor(authService: AuthService, familyStorage: FamilyStorageService, recoveryService: RecoveryService);
    isClaimed(): boolean;
    getDeviceCode(): string;
    getSetupHotspotSsid(): string;
    assertValidSetupClaimCode(claimCode?: string): void;
    status(requestHost?: string, protocol?: string): {
        claimed: boolean;
        needsSetup: boolean;
        deviceCode: string;
        applianceName: string;
        setupHotspotSsid: string;
        mdnsUrl: string;
        claimCodeRequired: boolean;
        lanUrl: string;
        remoteUrl: string;
        storageReady: boolean;
    };
    qrInfo(requestHost?: string, protocol?: string): {
        deepLink: string;
        qrText: string;
        product: string;
        version: number;
        deviceCode: string;
        applianceName: string;
        setupHotspotSsid: string;
        mdnsUrl: string;
        lanUrl: string;
        remoteUrl: string;
    };
    claimAppliance(input: {
        username: string;
        displayName: string;
        email?: string;
        phone?: string;
        password: string;
        applianceName?: string;
        claimCode?: string;
    }, ipAddress: string): Promise<{
        accessToken: string;
        refreshToken: string;
        expiresAt: string;
        user: import("./auth.types").AuthenticatedUser;
        deviceId: string;
        isNewDevice: boolean;
        claimed: boolean;
        deviceCode: string;
        applianceName: string;
        initialRecoveryCodes: string[];
    }>;
    private resolveUrls;
    private detectLanIp;
    private ensureProvisioningRecord;
    private writeProvisioningRecord;
}
