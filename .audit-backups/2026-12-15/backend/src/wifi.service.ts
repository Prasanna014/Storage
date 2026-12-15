import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { hostname, networkInterfaces } from 'os';
import { join, resolve } from 'path';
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

export type WifiCommandRunner = (
  action: string,
  args: string[],
  stdinText?: string,
) => { ok: boolean; stdout: string; stderr: string };

@Injectable()
export class WifiService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');
  private readonly helperPath = process.env.MYNAS_WIFI_HELPER?.trim() || '/usr/local/lib/mynas/mynas-wifi-helper';

  constructor(private readonly onboarding: OnboardingService) {
    mkdirSync(this.root, { recursive: true });
  }

  private customRunner?: WifiCommandRunner;

  /** Test hook for deterministic unit verification without requiring Linux nmcli */
  setCommandRunnerForTesting(runner?: WifiCommandRunner) {
    this.customRunner = runner;
  }

  isWifiControlAvailable(): boolean {
    if (this.customRunner) return true;
    return process.platform === 'linux' && existsSync(this.helperPath);
  }

  status(): WifiStatusReport {
    const port = process.env.PORT ?? '3000';
    const deviceCode = this.onboarding.getDeviceCode();
    const setupHotspotSsid = this.onboarding.getSetupHotspotSsid();
    const localHost = hostname().toLowerCase().replace(/\.local$/, '') || 'mynas';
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
      throw new ServiceUnavailableException(res.stderr || 'Unable to query Raspberry Pi Wi-Fi status');
    }
    const parsed = WifiService.parseStatusOutput(res.stdout);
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

  scanNetworks(): WifiNetworkInfo[] {
    if (!this.isWifiControlAvailable()) {
      return [];
    }
    const res = this.runHelper('scan', []);
    if (!res.ok) {
      throw new ServiceUnavailableException(res.stderr || 'Wi-Fi scan failed on Raspberry Pi');
    }
    return WifiService.parseScanOutput(res.stdout);
  }

  listSavedProfiles(): SavedWifiProfile[] {
    if (!this.isWifiControlAvailable()) {
      return [];
    }
    const res = this.runHelper('saved', []);
    if (!res.ok) return [];
    return WifiService.parseSavedOutput(res.stdout);
  }

  connectToWifi(actorLabel: string, rawSsid: string, rawPassword?: string) {
    const ssid = WifiService.validateSsid(rawSsid);
    const password = WifiService.validatePassword(rawPassword);

    if (!this.isWifiControlAvailable()) {
      throw new ServiceUnavailableException(
        'Wi-Fi connection switching runs on the Raspberry Pi appliance via NetworkManager (nmcli).',
      );
    }

    const res = this.runHelper('connect', [ssid], `${password}\n`);
    if (!res.ok) {
      this.audit('wifi.connect_failed', actorLabel, ssid, 'failed');
      throw new BadRequestException(
        res.stderr?.trim() || `Could not connect Raspberry Pi to Wi-Fi "${ssid}". Verify the password and signal.`,
      );
    }

    this.audit('wifi.connected', actorLabel, ssid, 'success');
    return {
      connected: true,
      ssid,
      status: this.status(),
      message: `Connected MyNAS to "${ssid}". Setup hotspot is now off and remote HTTPS tunnel will reconnect automatically.`,
    };
  }

  forgetSavedProfile(actorLabel: string, rawProfileName: string) {
    const profileName = WifiService.validateSsid(rawProfileName);
    if (profileName === 'mynas-setup-hotspot') {
      throw new BadRequestException('Cannot delete the internal setup hotspot profile');
    }
    if (!this.isWifiControlAvailable()) {
      throw new ServiceUnavailableException('Wi-Fi profile management runs on the Raspberry Pi appliance.');
    }
    const res = this.runHelper('forget', [profileName]);
    if (!res.ok) {
      throw new BadRequestException(res.stderr?.trim() || `Could not forget Wi-Fi "${profileName}"`);
    }
    this.audit('wifi.profile_forgotten', actorLabel, profileName, 'success');
    return { forgotten: profileName };
  }

  startSetupHotspot(actorLabel: string) {
    if (!this.isWifiControlAvailable()) {
      throw new ServiceUnavailableException('Setup Hotspot mode runs on the Raspberry Pi appliance.');
    }
    const ssid = this.onboarding.getSetupHotspotSsid();
    const pass = process.env.MYNAS_SETUP_HOTSPOT_PASSWORD?.trim();
    if (!pass || pass.length < 8) {
      throw new ServiceUnavailableException(
        'MYNAS_SETUP_HOTSPOT_PASSWORD is not configured in /etc/mynas/mynas.env (minimum 8 characters)',
      );
    }
    const res = this.runHelper('start-hotspot', [ssid], `${pass}\n`);
    if (!res.ok) {
      throw new ServiceUnavailableException(res.stderr?.trim() || 'Could not start Setup Hotspot');
    }
    this.audit('wifi.hotspot_started', actorLabel, ssid, '10.42.0.1');
    return { hotspotActive: true, ssid, hotspotIp: '10.42.0.1' };
  }

  stopSetupHotspot(actorLabel: string) {
    if (!this.isWifiControlAvailable()) {
      throw new ServiceUnavailableException('Setup Hotspot mode runs on the Raspberry Pi appliance.');
    }
    const res = this.runHelper('stop-hotspot', []);
    if (!res.ok) {
      throw new ServiceUnavailableException(res.stderr?.trim() || 'Could not stop Setup Hotspot');
    }
    this.audit('wifi.hotspot_stopped', actorLabel, 'mynas-setup-hotspot', 'success');
    return { hotspotActive: false };
  }

  static validateSsid(raw: string): string {
    const ssid = (raw ?? '').trim();
    if (!ssid || ssid.length > 32) {
      throw new BadRequestException('Wi-Fi network name (SSID) must be 1 to 32 characters');
    }
    if (/[\x00-\x1f\x7f]/.test(ssid)) {
      throw new BadRequestException('Wi-Fi network name contains invalid control characters');
    }
    return ssid;
  }

  static validatePassword(raw?: string): string {
    const pw = raw ?? '';
    if (pw === '') return '';
    if (pw.length < 8 || pw.length > 63) {
      throw new BadRequestException('Wi-Fi password must be 8 to 63 characters (or empty for an open Wi-Fi network)');
    }
    if (/[\x00-\x1f\x7f]/.test(pw)) {
      throw new BadRequestException('Wi-Fi password contains invalid control characters');
    }
    return pw;
  }

  static parseStatusOutput(raw: string): Record<string, string> {
    const result: Record<string, string> = {};
    for (const line of raw.split(/\r?\n/)) {
      const idx = line.indexOf('=');
      if (idx <= 0) continue;
      result[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
    return result;
  }

  static parseScanOutput(raw: string): WifiNetworkInfo[] {
    const bySsid = new Map<string, WifiNetworkInfo>();
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      // Split unescaped colons (nmcli -t escapes literal colons as \:)
      const cols: string[] = [];
      let cur = '';
      for (let i = 0; i < line.length; i += 1) {
        if (line[i] === '\\' && i + 1 < line.length && line[i + 1] === ':') {
          cur += ':';
          i += 1;
        } else if (line[i] === ':') {
          cols.push(cur);
          cur = '';
        } else {
          cur += line[i];
        }
      }
      cols.push(cur);

      const ssid = (cols[0] ?? '').trim();
      if (!ssid || ssid.startsWith('MyNAS-Setup-')) continue;
      const signal = Math.max(0, Math.min(100, Number.parseInt(cols[1] ?? '0', 10) || 0));
      const security = (cols[2] ?? '').trim() || 'Open';
      const inUse = (cols[3] ?? '').trim() === '*';
      const entry: WifiNetworkInfo = {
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

  static parseSavedOutput(raw: string): SavedWifiProfile[] {
    const out: SavedWifiProfile[] = [];
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split(':');
      const name = (parts[0] ?? '').trim();
      if (!name || name === 'mynas-setup-hotspot') continue;
      out.push({ name, autoconnect: (parts[2] ?? 'yes').trim() !== 'no' });
    }
    return out;
  }

  private runHelper(action: string, args: string[], stdinText?: string) {
    if (this.customRunner) {
      return this.customRunner(action, args, stdinText);
    }
    const res = spawnSync('sudo', ['-n', this.helperPath, action, ...args], {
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

  private detectLocalIp(): string | null {
    const nets = networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const net of entries ?? []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
          return net.address;
        }
      }
    }
    return null;
  }

  private audit(event: string, actor: string, target: string, detail: string) {
    try {
      writeFileSync(
        this.auditPath,
        `${JSON.stringify({ event, userId: actor, fileId: target, name: detail, at: new Date().toISOString() })}\n`,
        { mode: 0o600, flag: 'a' },
      );
    } catch {
      // Non-fatal
    }
  }
}
