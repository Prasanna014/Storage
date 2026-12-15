import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { OnboardingService } from './onboarding.service';
import { WifiService } from './wifi.service';

describe('WifiService (Plug-and-Play Auto-Hotspot & Neighbor Isolation)', () => {
  let dataRoot: string;
  let onboarding: OnboardingService;
  let wifi: WifiService;

  beforeEach(() => {
    dataRoot = mkdtempSync(join(tmpdir(), 'mynas-wifi-data-'));
    process.env.MYNAS_DATA_ROOT = dataRoot;
    process.env.MYNAS_DEVICE_CODE = 'mynas-84a2';
    process.env.MYNAS_SETUP_HOTSPOT_SSID = 'MyNAS-Setup-84A2';
    process.env.MYNAS_SETUP_HOTSPOT_PASSWORD = 'K7P9M2QX42';
    process.env.MYNAS_FACTORY_UNCLAIMED = 'true';
    process.env.MYNAS_FACTORY_CLAIM_CODE = 'A94F72B1';

    const fakeAuth = { listUsers: () => [] } as unknown as ConstructorParameters<typeof OnboardingService>[0];
    const fakeStorage = {} as unknown as ConstructorParameters<typeof OnboardingService>[1];
    const fakeRecovery = {} as unknown as ConstructorParameters<typeof OnboardingService>[2];
    onboarding = new OnboardingService(fakeAuth, fakeStorage, fakeRecovery);
    wifi = new WifiService(onboarding);
  });

  afterEach(() => {
    rmSync(dataRoot, { recursive: true, force: true });
    delete process.env.MYNAS_FACTORY_UNCLAIMED;
    delete process.env.MYNAS_FACTORY_CLAIM_CODE;
  });

  it('parses nmcli scan output, filters neighbor setup hotspots, deduplicates strongest signal, and handles escaped colons', () => {
    const raw = [
      'MyNAS-Setup-9F31:98:WPA2:',
      'JioFiber_5G:62:WPA2:',
      'JioFiber_5G:89:WPA2:*',
      'Cafe\\:Guest:55::',
      ':90:WPA2:',
      'Airtel_Home:74:WPA2 WPA3:',
    ].join('\n');

    const parsed = WifiService.parseScanOutput(raw);
    expect(parsed.map((n) => n.ssid)).toEqual(['JioFiber_5G', 'Airtel_Home', 'Cafe:Guest']);
    expect(parsed[0]).toMatchObject({ ssid: 'JioFiber_5G', signal: 89, inUse: true, secured: true });
    expect(parsed[2]).toMatchObject({ ssid: 'Cafe:Guest', secured: false });
  });

  it('validates SSID & password rules and pipes passwords safely over STDIN without command-line exposure', () => {
    const calls: Array<{ action: string; args: string[]; stdin?: string }> = [];
    wifi.setCommandRunnerForTesting((action, args, stdin) => {
      calls.push({ action, args, stdin });
      if (action === 'status') {
        return {
          ok: true,
          stdout: 'WIFI_DEV=wlan0\nETH_CONNECTED=false\nWIFI_CONNECTED=true\nCURRENT_SSID=JioFiber_5G\nIP_ADDRESS=192.168.1.44\nHOTSPOT_ACTIVE=false\nHOSTNAME=mynas\n',
          stderr: '',
        };
      }
      return { ok: true, stdout: 'CONNECTED:JioFiber_5G', stderr: '' };
    });

    expect(() => wifi.connectToWifi('admin-1', '', 'StrongPass123')).toThrow('SSID');
    expect(() => wifi.connectToWifi('admin-1', 'HomeWifi', 'short')).toThrow('8 to 63');
    expect(() => wifi.connectToWifi('admin-1', 'Bad\nSSID', 'StrongPass123')).toThrow('control');

    const res = wifi.connectToWifi('admin-1', 'JioFiber_5G', 'MyHomeWifiPass99');
    expect(res.connected).toBe(true);
    expect(res.status.currentSsid).toBe('JioFiber_5G');
    expect(calls[0]).toEqual({ action: 'connect', args: ['JioFiber_5G'], stdin: 'MyHomeWifiPass99\n' });
  });

  it('blocks neighbors without the physical Claim PIN from scanning or connecting an unclaimed box', () => {
    expect(() => onboarding.assertValidSetupClaimCode(undefined)).toThrow('Invalid factory pairing code');
    expect(() => onboarding.assertValidSetupClaimCode('WRONGPIN')).toThrow('Invalid factory pairing code');
    expect(() => onboarding.assertValidSetupClaimCode('a94f72b1')).not.toThrow();
  });
});
