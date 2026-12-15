"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var WifiService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WifiService = void 0;
const common_1 = require("@nestjs/common");
const child_process_1 = require("child_process");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const onboarding_service_1 = require("./onboarding.service");
let WifiService = WifiService_1 = class WifiService {
    onboarding;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    helperPath = process.env.MYNAS_WIFI_HELPER?.trim() || '/usr/local/lib/mynas/mynas-wifi-helper';
    constructor(onboarding) {
        this.onboarding = onboarding;
        (0, fs_1.mkdirSync)(this.root, { recursive: true });
    }
    customRunner;
    setCommandRunnerForTesting(runner) {
        this.customRunner = runner;
    }
    isWifiControlAvailable() {
        if (this.customRunner)
            return true;
        return process.platform === 'linux' && (0, fs_1.existsSync)(this.helperPath);
    }
    status() {
        const port = process.env.PORT ?? '3000';
        const deviceCode = this.onboarding.getDeviceCode();
        const setupHotspotSsid = this.onboarding.getSetupHotspotSsid();
        const localHost = (0, os_1.hostname)().toLowerCase().replace(/\.local$/, '') || 'mynas';
        const mdnsUrl = `http://${localHost}.local:${port}`;
        if (!this.isWifiControlAvailable()) {
            const lanIp = this.detectLocalIp();
            return {
                platform: process.platform,
                wifiControlAvailable: false,
                deviceCode,
                setupHotspotSsid,
                hotspotIp: '10.42.0.1',
                hotspotActive: false,
                ethernetConnected: Boolean(lanIp),
                wifiConnected: false,
                connected: Boolean(lanIp),
                currentSsid: null,
                ipAddress: lanIp,
                hostname: localHost,
                mdnsUrl,
                note: 'Automatic Wi-Fi scanning & Setup Hotspot (MyNAS-Setup-XXXX) activate automatically when deployed on Raspberry Pi OS.',
            };
        }
        const res = this.runHelper('status', []);
        if (!res.ok) {
            throw new common_1.ServiceUnavailableException(res.stderr || 'Unable to query Raspberry Pi Wi-Fi status');
        }
        const parsed = WifiService_1.parseStatusOutput(res.stdout);
        const resolvedHost = (parsed.HOSTNAME || localHost).toLowerCase().replace(/\.local$/, '');
        const ethernetConnected = parsed.ETH_CONNECTED === 'true';
        const wifiConnected = parsed.WIFI_CONNECTED === 'true';
        const hotspotActive = parsed.HOTSPOT_ACTIVE === 'true';
        return {
            platform: process.platform,
            wifiControlAvailable: true,
            deviceCode,
            setupHotspotSsid,
            hotspotIp: '10.42.0.1',
            hotspotActive,
            ethernetConnected,
            wifiConnected,
            connected: ethernetConnected || wifiConnected,
            currentSsid: parsed.CURRENT_SSID || null,
            ipAddress: parsed.IP_ADDRESS || this.detectLocalIp(),
            hostname: resolvedHost,
            mdnsUrl: `http://${resolvedHost}.local:${port}`,
        };
    }
    setupInfo() {
        const st = this.status();
        const onb = this.onboarding.status();
        return {
            ...st,
            needsSetup: onb.needsSetup,
            claimed: onb.claimed,
            claimCodeRequired: onb.claimCodeRequired,
            requiresAdminLogin: onb.claimed,
            remoteUrl: onb.remoteUrl,
            lanUrl: onb.lanUrl,
        };
    }
    scanNetworks() {
        if (!this.isWifiControlAvailable()) {
            return [];
        }
        const res = this.runHelper('scan', []);
        if (!res.ok) {
            throw new common_1.ServiceUnavailableException(res.stderr || 'Wi-Fi scan failed on Raspberry Pi');
        }
        return WifiService_1.parseScanOutput(res.stdout);
    }
    listSavedProfiles() {
        if (!this.isWifiControlAvailable()) {
            return [];
        }
        const res = this.runHelper('saved', []);
        if (!res.ok)
            return [];
        return WifiService_1.parseSavedOutput(res.stdout);
    }
    connectToWifi(actorLabel, rawSsid, rawPassword) {
        const ssid = WifiService_1.validateSsid(rawSsid);
        const password = WifiService_1.validatePassword(rawPassword);
        if (!this.isWifiControlAvailable()) {
            throw new common_1.ServiceUnavailableException('Wi-Fi connection switching runs on the Raspberry Pi appliance via NetworkManager (nmcli).');
        }
        const res = this.runHelper('connect', [ssid], `${password}\n`);
        if (!res.ok) {
            this.audit('wifi.connect_failed', actorLabel, ssid, 'failed');
            throw new common_1.BadRequestException(res.stderr?.trim() || `Could not connect Raspberry Pi to Wi-Fi "${ssid}". Verify the password and signal.`);
        }
        this.audit('wifi.connected', actorLabel, ssid, 'success');
        return {
            connected: true,
            ssid,
            status: this.status(),
            message: `Connected MyNAS to "${ssid}". Setup hotspot is now off and remote HTTPS tunnel will reconnect automatically.`,
        };
    }
    forgetSavedProfile(actorLabel, rawProfileName) {
        const profileName = WifiService_1.validateSsid(rawProfileName);
        if (profileName === 'mynas-setup-hotspot') {
            throw new common_1.BadRequestException('Cannot delete the internal setup hotspot profile');
        }
        if (!this.isWifiControlAvailable()) {
            throw new common_1.ServiceUnavailableException('Wi-Fi profile management runs on the Raspberry Pi appliance.');
        }
        const res = this.runHelper('forget', [profileName]);
        if (!res.ok) {
            throw new common_1.BadRequestException(res.stderr?.trim() || `Could not forget Wi-Fi "${profileName}"`);
        }
        this.audit('wifi.profile_forgotten', actorLabel, profileName, 'success');
        return { forgotten: profileName };
    }
    startSetupHotspot(actorLabel) {
        if (!this.isWifiControlAvailable()) {
            throw new common_1.ServiceUnavailableException('Setup Hotspot mode runs on the Raspberry Pi appliance.');
        }
        const ssid = this.onboarding.getSetupHotspotSsid();
        const pass = process.env.MYNAS_SETUP_HOTSPOT_PASSWORD?.trim();
        if (!pass || pass.length < 8) {
            throw new common_1.ServiceUnavailableException('MYNAS_SETUP_HOTSPOT_PASSWORD is not configured in /etc/mynas/mynas.env (minimum 8 characters)');
        }
        const res = this.runHelper('start-hotspot', [ssid], `${pass}\n`);
        if (!res.ok) {
            throw new common_1.ServiceUnavailableException(res.stderr?.trim() || 'Could not start Setup Hotspot');
        }
        this.audit('wifi.hotspot_started', actorLabel, ssid, '10.42.0.1');
        return { hotspotActive: true, ssid, hotspotIp: '10.42.0.1' };
    }
    stopSetupHotspot(actorLabel) {
        if (!this.isWifiControlAvailable()) {
            throw new common_1.ServiceUnavailableException('Setup Hotspot mode runs on the Raspberry Pi appliance.');
        }
        const res = this.runHelper('stop-hotspot', []);
        if (!res.ok) {
            throw new common_1.ServiceUnavailableException(res.stderr?.trim() || 'Could not stop Setup Hotspot');
        }
        this.audit('wifi.hotspot_stopped', actorLabel, 'mynas-setup-hotspot', 'success');
        return { hotspotActive: false };
    }
    static validateSsid(raw) {
        const ssid = (raw ?? '').trim();
        if (!ssid || ssid.length > 32) {
            throw new common_1.BadRequestException('Wi-Fi network name (SSID) must be 1 to 32 characters');
        }
        if (/[\x00-\x1f\x7f]/.test(ssid)) {
            throw new common_1.BadRequestException('Wi-Fi network name contains invalid control characters');
        }
        return ssid;
    }
    static validatePassword(raw) {
        const pw = raw ?? '';
        if (pw === '')
            return '';
        if (pw.length < 8 || pw.length > 63) {
            throw new common_1.BadRequestException('Wi-Fi password must be 8 to 63 characters (or empty for an open Wi-Fi network)');
        }
        if (/[\x00-\x1f\x7f]/.test(pw)) {
            throw new common_1.BadRequestException('Wi-Fi password contains invalid control characters');
        }
        return pw;
    }
    static parseStatusOutput(raw) {
        const result = {};
        for (const line of raw.split(/\r?\n/)) {
            const idx = line.indexOf('=');
            if (idx <= 0)
                continue;
            result[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
        return result;
    }
    static parseScanOutput(raw) {
        const bySsid = new Map();
        for (const line of raw.split(/\r?\n/)) {
            if (!line.trim())
                continue;
            const cols = [];
            let cur = '';
            for (let i = 0; i < line.length; i += 1) {
                if (line[i] === '\\' && i + 1 < line.length && line[i + 1] === ':') {
                    cur += ':';
                    i += 1;
                }
                else if (line[i] === ':') {
                    cols.push(cur);
                    cur = '';
                }
                else {
                    cur += line[i];
                }
            }
            cols.push(cur);
            const ssid = (cols[0] ?? '').trim();
            if (!ssid || ssid.startsWith('MyNAS-Setup-'))
                continue;
            const signal = Math.max(0, Math.min(100, Number.parseInt(cols[1] ?? '0', 10) || 0));
            const security = (cols[2] ?? '').trim() || 'Open';
            const inUse = (cols[3] ?? '').trim() === '*';
            const entry = {
                ssid,
                signal,
                security,
                secured: security !== 'Open' && security !== '--' && security !== '',
                inUse,
            };
            const existing = bySsid.get(ssid);
            if (!existing || entry.inUse || (!existing.inUse && entry.signal > existing.signal)) {
                bySsid.set(ssid, entry);
            }
        }
        return [...bySsid.values()].sort((a, b) => Number(b.inUse) - Number(a.inUse) || b.signal - a.signal || a.ssid.localeCompare(b.ssid));
    }
    static parseSavedOutput(raw) {
        const out = [];
        for (const line of raw.split(/\r?\n/)) {
            if (!line.trim())
                continue;
            const parts = line.split(':');
            const name = (parts[0] ?? '').trim();
            if (!name || name === 'mynas-setup-hotspot')
                continue;
            out.push({ name, autoconnect: (parts[2] ?? 'yes').trim() !== 'no' });
        }
        return out;
    }
    runHelper(action, args, stdinText) {
        if (this.customRunner) {
            return this.customRunner(action, args, stdinText);
        }
        const res = (0, child_process_1.spawnSync)('sudo', ['-n', this.helperPath, action, ...args], {
            encoding: 'utf8',
            input: stdinText,
            timeout: action === 'connect' ? 35_000 : 15_000,
            shell: false,
            windowsHide: true,
        });
        return {
            ok: !res.error && res.status === 0,
            stdout: res.stdout || '',
            stderr: (res.stderr || res.error?.message || '').trim(),
        };
    }
    detectLocalIp() {
        const nets = (0, os_1.networkInterfaces)();
        for (const entries of Object.values(nets)) {
            for (const net of entries ?? []) {
                if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
                    return net.address;
                }
            }
        }
        return null;
    }
    audit(event, actor, target, detail) {
        try {
            (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId: actor, fileId: target, name: detail, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
};
exports.WifiService = WifiService;
exports.WifiService = WifiService = WifiService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [onboarding_service_1.OnboardingService])
], WifiService);
//# sourceMappingURL=wifi.service.js.map