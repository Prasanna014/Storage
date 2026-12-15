import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { spawnSync } from 'child_process';
import { durableWriteJson } from './durable-fs';

export interface RegisteredStorage {
  deviceId: string;
  filesystemUuid: string;
  source: string;
  mountPoint: string;
  filesystemType: string;
  registeredAt: string;
  lastSeenAt: string;
  state: 'CONNECTED' | 'DISCONNECTED' | 'READ_ONLY' | 'UNKNOWN';
}

interface FindMountResult {
  filesystems?: Array<{ source?: string; fstype?: string; uuid?: string; target?: string }>;
}

@Injectable()
export class StorageManagerService {
  private readonly systemRoot = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'), '.nas-system');
  private readonly registrationsPath = join(this.systemRoot, 'storage-registrations.json');
  private readonly allowedMountRoot = resolve(process.env.MYNAS_STORAGE_MOUNT_ROOT ?? '/mnt/mynas-data');

  constructor() {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.registrationsPath)) writeFileSync(this.registrationsPath, '[]\n', { mode: 0o600 });
  }

  discover() {
    this.assertLinux();
    const result = spawnSync('lsblk', ['--json', '--bytes', '--output', 'NAME,PATH,TYPE,MODEL,SERIAL,WWN,VENDOR,SIZE,FSTYPE,UUID,MOUNTPOINT,TRAN,ROTA'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
    if (result.error || result.status !== 0) throw new ServiceUnavailableException('Unable to discover storage devices');
    const parsed = JSON.parse(result.stdout) as { blockdevices?: Array<Record<string, unknown>> };
    return this.flatten(parsed.blockdevices ?? []).filter((device) => device.PATH && ['disk', 'part'].includes(String(device.TYPE))).map((device) => ({
      deviceId: this.identity(device), source: String(device.PATH), model: device.MODEL ?? null, serial: device.SERIAL ?? null, vendor: device.VENDOR ?? null,
      wwn: device.WWN ?? null, capacityBytes: Number(device.SIZE) || 0, filesystemType: device.FSTYPE ?? null, filesystemUuid: device.UUID ?? null,
      mountPoint: device.MOUNTPOINT ?? null, transport: device.TRAN ?? null, removable: Boolean(device.RM), encryptionType: device.FSTYPE === 'crypto_LUKS' ? 'luks' : 'none',
      locked: device.FSTYPE === 'crypto_LUKS' && !device.MOUNTPOINT,
    }));
  }

  inspectMount(mountPoint: string) {
    this.assertMountPath(mountPoint);
    this.assertLinux();
    const result = spawnSync('findmnt', ['--json', '--target', mountPoint, '--output', 'SOURCE,FSTYPE,UUID,TARGET'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
    if (result.error || result.status !== 0) return { state: 'DISCONNECTED', mountPoint };
    const mount = (JSON.parse(result.stdout) as FindMountResult).filesystems?.[0];
    if (!mount?.source || !mount.uuid || !mount.target) return { state: 'UNKNOWN', mountPoint };
    const filesystem = statfsSync(mount.target);
    return { state: 'CONNECTED', source: mount.source, filesystemType: mount.fstype, filesystemUuid: mount.uuid, mountPoint: mount.target, totalBytes: filesystem.blocks * filesystem.bsize, availableBytes: filesystem.bavail * filesystem.bsize };
  }

  register(mountPoint: string, expectedUuid: string) {
    this.assertMountPath(mountPoint);
    const mount = this.inspectMount(mountPoint);
    if (mount.state !== 'CONNECTED' || mount.filesystemUuid !== expectedUuid) throw new BadRequestException('Mounted storage is unavailable or its UUID does not match the selected device');
    const registrations = this.readRegistrations().filter((item) => item.filesystemUuid !== expectedUuid);
    const registration: RegisteredStorage = { deviceId: createHash('sha256').update(`${mount.source}|${expectedUuid}`).digest('hex'), filesystemUuid: expectedUuid, source: mount.source, mountPoint, filesystemType: mount.filesystemType ?? 'unknown', registeredAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), state: 'CONNECTED' };
    this.writeRegistrations([registration, ...registrations]);
    return registration;
  }

  registrations() {
    return this.readRegistrations().map((item) => {
      const current = this.inspectMount(item.mountPoint);
      return { ...item, ...current, state: current.state === 'CONNECTED' && current.filesystemUuid === item.filesystemUuid ? current.state : 'DISCONNECTED' };
    });
  }

  private assertLinux() {
    if (process.platform !== 'linux') throw new ServiceUnavailableException('Storage management is available only on Linux appliances');
  }

  private assertMountPath(mountPoint: string) {
    const target = resolve(mountPoint);
    if (target !== this.allowedMountRoot && !target.startsWith(`${this.allowedMountRoot}/`)) throw new BadRequestException('Mount point is outside the configured storage root');
  }

  private flatten(devices: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    return devices.flatMap((device) => [device, ...this.flatten(Array.isArray(device.children) ? device.children as Array<Record<string, unknown>> : [])]);
  }

  private identity(device: Record<string, unknown>) {
    return createHash('sha256').update([device.WWN, device.SERIAL, device.UUID, device.PATH].filter(Boolean).join('|')).digest('hex');
  }

  private readRegistrations() { return JSON.parse(readFileSync(this.registrationsPath, 'utf8')) as RegisteredStorage[]; }
  private writeRegistrations(items: RegisteredStorage[]) { durableWriteJson(this.registrationsPath, items, 0o600); }
}