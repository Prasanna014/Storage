import { Request } from 'express';
import { OnboardingService } from './onboarding.service';
declare class ClaimApplianceDto {
    username: string;
    displayName: string;
    email?: string;
    phone?: string;
    password: string;
    applianceName?: string;
    claimCode?: string;
}
export declare class OnboardingController {
    private readonly onboardingService;
    constructor(onboardingService: OnboardingService);
    status(request: Request): {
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
    claim(body: ClaimApplianceDto, request: Request): Promise<{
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
    qrInfo(request: Request): {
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
}
export {};
