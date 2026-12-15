import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { OnboardingService } from './onboarding.service';
import { WifiService } from './wifi.service';
declare class SetupScanWifiDto {
    claimCode?: string;
}
declare class SetupConnectWifiDto {
    claimCode?: string;
    ssid: string;
    password?: string;
}
declare class AdminConnectWifiDto {
    ssid: string;
    password?: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class WifiController {
    private readonly wifiService;
    private readonly onboarding;
    constructor(wifiService: WifiService, onboarding: OnboardingService);
    setupInfo(): {
        needsSetup: boolean;
        claimed: boolean;
        claimCodeRequired: boolean;
        requiresAdminLogin: boolean;
        remoteUrl: string;
        lanUrl: string;
        platform: string;
        wifiControlAvailable: boolean;
        deviceCode: string;
        setupHotspotSsid: string;
        hotspotIp: string;
        hotspotActive: boolean;
        ethernetConnected: boolean;
        wifiConnected: boolean;
        connected: boolean;
        currentSsid: string | null;
        ipAddress: string | null;
        hostname: string;
        mdnsUrl: string;
        note?: string;
    };
    setupScan(body: SetupScanWifiDto): import("./wifi.service").WifiNetworkInfo[];
    setupConnect(body: SetupConnectWifiDto): {
        connected: boolean;
        ssid: string;
        status: import("./wifi.service").WifiStatusReport;
        message: string;
    };
    status(): import("./wifi.service").WifiStatusReport;
    scan(): import("./wifi.service").WifiNetworkInfo[];
    saved(): import("./wifi.service").SavedWifiProfile[];
    connect(body: AdminConnectWifiDto, request: AuthenticatedRequest): {
        connected: boolean;
        ssid: string;
        status: import("./wifi.service").WifiStatusReport;
        message: string;
    };
    forget(name: string, request: AuthenticatedRequest): {
        forgotten: string;
    };
    startHotspot(request: AuthenticatedRequest): {
        hotspotActive: boolean;
        ssid: string;
        hotspotIp: string;
    };
    stopHotspot(request: AuthenticatedRequest): {
        hotspotActive: boolean;
    };
    private user;
}
export {};
