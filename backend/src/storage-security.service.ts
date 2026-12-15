import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { spawnSync } from 'child_process';
import { AuthenticatedUser } from './auth.types';
import { durableWriteJson } from './durable-fs';

interface BlockDevice {
  name?: string;
  path?: string;
  type?: string;
  model?: string;
  serial?: string;
  vendor?: string;
  size?: number | string;
  fstype?: string;
  uuid?: string;
  mountpoint?: string;
  tran?: string;
  rota?: boolean | number;
  wwn?: string;
  children?: BlockDevice[];
  encryptionType?: string;
  encrypted?: boolean;
}

interface CredentialRecord {
  deviceId: string;
  ciphertext: string;
  iv: string;
  tag: string;
  keyVersion: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  trustedForAutoUnlock: boolean;
}

interface StorageSecurityAudit {
  event: string;
  deviceId: string;
  actorId: string;
  result: string;
  at: string;
}

@Injectable()
export class StorageSecurityService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly credentialsPath = join(this.systemRoot, 'storage-credentials.json');
  private readonly auditPath = join(this.systemRoot, 'storage-security-audit.jsonl');
  private readonly unlockHelper = process.env.MYNAS_STORAGE_UNLOCK_HELPER;

  constructor() {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.credentialsPath)) this.writeCredentials([]);
  }

  listDevices() {
    const devices = this.discoverDevices();
    return devices.map((device) => this.publicDevice(device));
  }

  device(deviceId: string) {
    return this.publicDevice(this.findDevice(deviceId));
  }

  storeCredential(actor: AuthenticatedUser, deviceId: string, password: string, trustedForAutoUnlock: boolean) {
    const device = this.findDevice(deviceId);
    if (!this.hasStableIdentity(device)) throw new BadRequestException('This storage device does not have a stable identity and cannot be trusted for automatic unlock');
    if (!password) throw new BadRequestException('Drive password is required');
    const encrypted = this.encrypt(password);
    const records = this.readCredentials().filter((record) => record.deviceId !== deviceId);
    const now = new Date().toISOString();
    records.push({ deviceId, ...encrypted, keyVersion: 1, createdAt: now, updatedAt: now, updatedBy: actor.id, trustedForAutoUnlock });
    this.writeCredentials(records);
    this.audit('storage.credential_stored', deviceId, actor.id, `trusted=${trustedForAutoUnlock};type=${device.encryptionType}`);
    return this.publicDevice(device);
  }

  removeCredential(actor: AuthenticatedUser, deviceId: string) {
    const previous = this.readCredentials();
    if (!previous.some((record) => record.deviceId === deviceId)) throw new NotFoundException('Stored drive credential not found');
    this.writeCredentials(previous.filter((record) => record.deviceId !== deviceId));
    this.audit('storage.credential_removed', deviceId, actor.id, 'success');
  }

  unlock(actor: AuthenticatedUser, deviceId: string, password?: string, remember = false) {
    const device = this.findDevice(deviceId);
    if (!device.encrypted) throw new BadRequestException('This device is not detected as a supported encrypted volume');
    const secret = password ?? this.readTrustedSecret(deviceId);
    if (!secret) throw new BadRequestException('Enter the drive password or store a trusted credential first');
    if (process.env.MYNAS_STORAGE_UNLOCK_ENABLED !== 'true') {
      this.audit('storage.unlock_blocked', deviceId, actor.id, 'unlock provider disabled');
      throw new ServiceUnavailableException('Storage unlock provider is disabled on this appliance');
    }
    if (!this.unlockHelper) throw new ServiceUnavailableException('Storage unlock helper is not configured on this appliance');
    if (!device.path) throw new BadRequestException('Storage device path is unavailable');
    if (device.encryptionType !== 'luks') {
      this.audit('storage.unlock_unsupported', deviceId, actor.id, device.encryptionType);
      throw new BadRequestException('This drive encryption type is not supported by the configured Linux unlock provider');
    }
    const mapper = `mynas-${device.id.slice(0, 16)}`;
    const result = spawnSync('sudo', ['-n', this.unlockHelper, 'open', device.path, mapper], { input: secret, encoding: 'utf8', timeout: 30_000, windowsHide: true });
    if (result.error || result.status !== 0) {
      this.audit('storage.unlock_failed', deviceId, actor.id, 'provider rejected unlock');
      throw new BadRequestException('Drive unlock failed');
    }
    if (remember && password) this.storeCredential(actor, deviceId, password, true);
    this.audit('storage.unlocked', deviceId, actor.id, `mapper=${mapper}`);
    return { deviceId, mapper, state: 'unlocked', mountRequired: true };
  }

  private discoverDevices() {
    if (process.platform !== 'linux') throw new ServiceUnavailableException('Storage discovery is available only on Linux appliances');
    const result = spawnSync('lsblk', ['--json', '--bytes', '--output', 'NAME,PATH,TYPE,MODEL,SERIAL,WWN,VENDOR,SIZE,FSTYPE,UUID,MOUNTPOINT,TRAN,ROTA'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
    if (result.error || result.status !== 0) throw new ServiceUnavailableException('Unable to inspect attached storage devices');
    const parsed = JSON.parse(result.stdout) as { blockdevices?: BlockDevice[] };
    return this.flatten(parsed.blockdevices ?? []).filter((device) => device.path && ['disk', 'part'].includes(device.type ?? ''))
      .map((device) => ({ ...device, id: this.deviceId(device), encryptionType: this.encryptionType(device) }));
  }

  private findDevice(deviceId: string) {
    const device = this.discoverDevices().find((candidate) => candidate.id === deviceId);
    if (!device) throw new NotFoundException('Storage device not found');
    return device;
  }

  private flatten(devices: BlockDevice[]): BlockDevice[] {
    return devices.flatMap((device) => [device, ...this.flatten(device.children ?? [])]);
  }

  private publicDevice(device: BlockDevice & { id: string; encryptionType: string }) {
    const credential = this.readCredentials().find((record) => record.deviceId === device.id);
    return {
      id: device.id,
      name: device.model?.trim() || device.name || 'Unknown storage',
      manufacturer: device.vendor?.trim() || null,
      serial: device.serial?.trim() || null,
      capacityBytes: Number(device.size) || 0,
      transport: device.tran ?? null,
      rotational: Boolean(device.rota),
      filesystem: device.fstype ?? null,
      filesystemUuid: device.uuid ?? null,
      mountpoint: device.mountpoint ?? null,
      identityStable: this.hasStableIdentity(device),
      encrypted: device.encryptionType !== 'none',
      encryptionType: device.encryptionType,
      locked: device.encryptionType !== 'none' && !device.mountpoint,
      credentialStored: Boolean(credential),
      trustedForAutoUnlock: credential?.trustedForAutoUnlock ?? false,
    };
  }

  private encryptionType(device: BlockDevice) {
    if (device.fstype === 'crypto_LUKS') return 'luks';
    if ((device.type === 'crypt')) return 'mapped-crypt';
    if (device.path && this.isLuks(device.path)) return 'luks';
    return 'none';
  }

  private isLuks(path: string) {
    const result = spawnSync('cryptsetup', ['isLuks', '--', path], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
    return !result.error && result.status === 0;
  }

  private deviceId(device: BlockDevice) {
    const stable = [device.wwn?.trim(), device.serial?.trim(), device.uuid, device.path].filter(Boolean).join('|');
    return createHash('sha256').update(stable).digest('hex');
  }

  private hasStableIdentity(device: BlockDevice) {
    return Boolean(device.wwn?.trim() || device.serial?.trim() || device.uuid);
  }

  private encrypt(secret: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.masterKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
  }

  private decrypt(record: CredentialRecord) {
    const decipher = createDecipheriv('aes-256-gcm', this.masterKey(), Buffer.from(record.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  }

  private readTrustedSecret(deviceId: string) {
    const record = this.readCredentials().find((item) => item.deviceId === deviceId && item.trustedForAutoUnlock);
    return record ? this.decrypt(record) : undefined;
  }

  private masterKey() {
    const configured = process.env.MYNAS_STORAGE_MASTER_KEY;
    if (!configured) throw new ServiceUnavailableException('Storage credential vault is not configured');
    const key = Buffer.from(configured, 'base64');
    if (key.length !== 32) throw new ServiceUnavailableException('Storage credential vault key is invalid');
    return key;
  }

  private readCredentials() {
    return JSON.parse(readFileSync(this.credentialsPath, 'utf8')) as CredentialRecord[];
  }

  private writeCredentials(records: CredentialRecord[]) {
    durableWriteJson(this.credentialsPath, records, 0o600);
  }

  private audit(event: string, deviceId: string, actorId: string, result: string) {
    const entry: StorageSecurityAudit = { event, deviceId, actorId, result, at: new Date().toISOString() };
    writeFileSync(this.auditPath, `${JSON.stringify(entry)}\n`, { mode: 0o600, flag: 'a' });
  }
}