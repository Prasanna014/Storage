import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { hostname, networkInterfaces } from 'os';
import { join, resolve } from 'path';
import { durableWriteJson } from './durable-fs';
import { AuthService } from './auth.service';
import { Role } from './auth.types';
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

@Injectable()
export class OnboardingService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly provisioningPath = join(this.systemRoot, 'provisioning.json');

  constructor(
    private readonly authService: AuthService,
    private readonly familyStorage: FamilyStorageService,
    private readonly recoveryService: RecoveryService,
  ) {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    this.ensureProvisioningRecord();
  }

  isClaimed(): boolean {
    const record = this.ensureProvisioningRecord();
    return record.claimed || this.authService.listUsers().length > 0;
  }

  getDeviceCode(): string {
    return this.ensureProvisioningRecord().deviceCode;
  }

  getSetupHotspotSsid(): string {
    const envSsid = process.env.MYNAS_SETUP_HOTSPOT_SSID?.trim();
    if (envSsid) return envSsid;
    const code = this.ensureProvisioningRecord().deviceCode;
    const suffix = code.split('-').pop()?.toUpperCase() || 'HOME';
    return `MyNAS-Setup-${suffix}`;
  }

  assertValidSetupClaimCode(claimCode?: string) {
    const record = this.ensureProvisioningRecord();
    if (record.claimed || this.authService.listUsers().length > 0) {
      throw new ForbiddenException('This MyNAS box is already claimed — sign in as Family Admin to manage Wi-Fi');
    }
    if (record.claimCodeHash) {
      const providedHash = createHash('sha256').update((claimCode ?? '').trim().toUpperCase(), 'utf8').digest('hex');
      if (providedHash !== record.claimCodeHash) {
        throw new UnauthorizedException('Invalid factory pairing code from the device sticker');
      }
    }
  }

  status(requestHost?: string, protocol = 'http') {
    const record = this.ensureProvisioningRecord();
    const usersCount = this.authService.listUsers().length;
    const claimed = record.claimed || usersCount > 0;
    const urls = this.resolveUrls(requestHost, protocol);
    const port = process.env.PORT ?? '3000';
    return {
      claimed,
      needsSetup: !claimed,
      deviceCode: record.deviceCode,
      applianceName: record.applianceName,
      setupHotspotSsid: this.getSetupHotspotSsid(),
      mdnsUrl: `http://${hostname().toLowerCase().replace(/\.local$/, '')}.local:${port}`,
      claimCodeRequired: Boolean(record.claimCodeHash && !claimed),
      lanUrl: urls.lanUrl,
      remoteUrl: urls.remoteUrl,
      storageReady: existsSync(this.root),
    };
  }

  qrInfo(requestHost?: string, protocol = 'http') {
    const record = this.ensureProvisioningRecord();
    const urls = this.resolveUrls(requestHost, protocol);
    const port = process.env.PORT ?? '3000';
    const mdnsUrl = `http://${hostname().toLowerCase().replace(/\.local$/, '')}.local:${port}`;
    const payload = {
      product: 'MyNAS',
      version: 1,
      deviceCode: record.deviceCode,
      applianceName: record.applianceName,
      setupHotspotSsid: this.getSetupHotspotSsid(),
      mdnsUrl,
      lanUrl: urls.lanUrl,
      remoteUrl: urls.remoteUrl,
    };
    const deepLink = `mynas://connect?device=${encodeURIComponent(record.deviceCode)}&lan=${encodeURIComponent(urls.lanUrl)}&remote=${encodeURIComponent(urls.remoteUrl)}`;
    return {
      ...payload,
      deepLink,
      qrText: JSON.stringify(payload),
    };
  }

  async claimAppliance(
    input: {
      username: string;
      displayName: string;
      email?: string;
      phone?: string;
      password: string;
      applianceName?: string;
      claimCode?: string;
    },
    ipAddress: string,
  ) {
    const record = this.ensureProvisioningRecord();
    if (record.claimed || this.authService.listUsers().length > 0) {
      throw new ConflictException('This MyNAS appliance has already been claimed by an owner');
    }
    if (record.claimCodeHash) {
      const providedHash = createHash('sha256').update((input.claimCode ?? '').trim().toUpperCase(), 'utf8').digest('hex');
      if (providedHash !== record.claimCodeHash) {
        throw new UnauthorizedException('Invalid factory pairing code from the device sticker');
      }
    }
    if (input.password.length < 12) {
      throw new BadRequestException('Owner password must be at least 12 characters');
    }

    const admin = await this.authService.createUser(
      {
        username: input.username,
        displayName: input.displayName,
        email: input.email,
        phone: input.phone,
        password: input.password,
        role: Role.ADMIN,
        passwordSetupRequired: false,
      },
      'factory-onboarding',
      ipAddress,
      'factory-onboarding',
    );
    this.familyStorage.provisionUser(admin);

    record.claimed = true;
    record.claimedAt = new Date().toISOString();
    delete record.claimCodeHash;
    if (input.applianceName?.trim()) {
      record.applianceName = input.applianceName.trim().slice(0, 80);
    }
    this.writeProvisioningRecord(record);
    this.recoveryService.syncMetadataMirrors(admin.id);

    const initialRecovery = this.authService.generateOwnerRecoveryCodes(admin.id, ipAddress, 'initial_factory_claim');
    const session = await this.authService.login(admin.username, input.password, ipAddress, 'Owner First Setup', undefined, { skipApprovedDeviceGate: true });
    return {
      claimed: true,
      deviceCode: record.deviceCode,
      applianceName: record.applianceName,
      initialRecoveryCodes: initialRecovery.codes,
      ...session,
    };
  }

  private resolveUrls(requestHost?: string, protocol = 'http') {
    const port = process.env.PORT ?? '3000';
    const lanIp = this.detectLanIp();
    const lanUrl = lanIp
      ? `http://${lanIp}:${port}`
      : requestHost
        ? `${protocol}://${requestHost}`
        : `http://127.0.0.1:${port}`;
    const configuredPublic = process.env.MYNAS_PUBLIC_URL?.trim().replace(/\/+$/, '');
    const deviceFile = join(this.systemRoot, 'device.json');
    let remoteEndpoint = configuredPublic || '';
    if (!remoteEndpoint && existsSync(deviceFile)) {
      try {
        const dev = JSON.parse(readFileSync(deviceFile, 'utf8')) as { remoteAccess?: { endpoint?: string } };
        if (dev.remoteAccess?.endpoint) remoteEndpoint = dev.remoteAccess.endpoint.replace(/\/+$/, '');
      } catch {
        // Ignore
      }
    }
    return { lanUrl, remoteUrl: remoteEndpoint || lanUrl };
  }

  private detectLanIp(): string | null {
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

  private ensureProvisioningRecord(): ProvisioningRecord {
    if (existsSync(this.provisioningPath)) {
      return JSON.parse(readFileSync(this.provisioningPath, 'utf8')) as ProvisioningRecord;
    }
    const suffix = randomBytes(2).toString('hex');
    const code = process.env.MYNAS_DEVICE_CODE?.trim() || `mynas-${suffix}`;
    const factoryClaimCode = process.env.MYNAS_FACTORY_CLAIM_CODE?.trim();
    const record: ProvisioningRecord = {
      schemaVersion: 1,
      deviceCode: code,
      applianceName: process.env.MYNAS_DEVICE_NAME?.trim() || 'MyNAS Home',
      claimed: process.env.MYNAS_FACTORY_UNCLAIMED !== 'true',
      ...(factoryClaimCode
        ? { claimCodeHash: createHash('sha256').update(factoryClaimCode.toUpperCase(), 'utf8').digest('hex') }
        : {}),
      createdAt: new Date().toISOString(),
    };
    this.writeProvisioningRecord(record);
    return record;
  }

  private writeProvisioningRecord(record: ProvisioningRecord) {
    durableWriteJson(this.provisioningPath, record, 0o600);
  }
}
