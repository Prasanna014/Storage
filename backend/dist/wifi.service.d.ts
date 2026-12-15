import { OnboardingService } from './onboarding.service';
export interface WifiNetworkInfo {
    ssid: string;
    signal: number;
    security: string;
    secured: boolean;
    inUse: boolean;
}
export interface SavedWifiProfile {
    name: string;
    autoconnect: boolean;
}
export interface WifiStatusReport {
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
}
export type WifiCommandRunner = (action: string, args: string[], stdinText?: string) => {
    ok: boolean;
    stdout: string;
    stderr: string;
};
export declare class WifiService {
    private readonly onboarding;
    private readonly root;
    private readonly auditPath;
    private readonly helperPath;
    constructor(onboarding: OnboardingService);
    private customRunner?;
    setCommandRunnerForTesting(runner?: WifiCommandRunner): void;
    isWifiControlAvailable(): boolean;
    status(): WifiStatusReport;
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
    scanNetworks(): WifiNetworkInfo[];
    listSavedProfiles(): SavedWifiProfile[];
    connectToWifi(actorLabel: string, rawSsid: string, rawPassword?: string): {
        connected: boolean;
        ssid: string;
        status: WifiStatusReport;
        message: string;
    };
    forgetSavedProfile(actorLabel: string, rawProfileName: string): {
        forgotten: string;
    };
    startSetupHotspot(actorLabel: string): {
        hotspotActive: boolean;
        ssid: string;
        hotspotIp: string;
    };
    stopSetupHotspot(actorLabel: string): {
        hotspotActive: boolean;
    };
    static validateSsid(raw: string): string;
    static validatePassword(raw?: string): string;
    static parseStatusOutput(raw: string): Record<string, string>;
    static parseScanOutput(raw: string): WifiNetworkInfo[];
    static parseSavedOutput(raw: string): SavedWifiProfile[];
    private runHelper;
    private detectLocalIp;
    private audit;
}
