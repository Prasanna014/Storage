import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, statfsSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { spawnSync } from 'child_process';
import { durableWriteJson } from './durable-fs';
import { NasService } from './nas.service';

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
  private readonly dataRoot = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = resolve(this.dataRoot, '.nas-system');
  private readonly registrationsPath = join(this.systemRoot, 'storage-registrations.json');
  private readonly allowedMountRoot = resolve(process.env.MYNAS_STORAGE_MOUNT_ROOT ?? process.env.MYNAS_DATA_ROOT ?? '/mnt/mynas-data');
  private readonly autoMountHelper = process.env.MYNAS_USB_AUTOMOUNT_HELPER || '/usr/local/lib/mynas/mynas-usb-automount.sh';

  constructor(@Optional() private readonly nasService?: NasService) {
    try {
      mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
      if (!existsSync(this.registrationsPath)) writeFileSync(this.registrationsPath, '[]\n', { mode: 0o600 });
    } catch {
      // Data root may not be mounted yet on a fresh pre-installed appliance
    }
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

  /**
   * Customer 1-click "Detect & Mount / Remount External HDD / SSD" action.
   * Never formats or touches the Pi SD card (/dev/mmcblk*).
   */
  remountExternalDrive(options: { device?: string; forceRemount?: boolean } = {}) {
    const cleanDevice = options.device?.trim();
    if (cleanDevice && !/^\/dev\/(sd[a-z][0-9]{0,2}|nvme[0-9]n[0-9]p[0-9]{1,2})$/.test(cleanDevice)) {
      throw new BadRequestException('Invalid external USB drive partition path. Only /dev/sd* or /dev/nvme* external partitions are allowed.');
    }

    if (process.platform !== 'linux') {
      return {
        mounted: existsSync(this.dataRoot),
        executedOnHardware: false,
        mountPoint: this.dataRoot,
        message: 'Live USB HDD/SSD mount & remount runs directly on your Raspberry Pi 5 appliance.',
      };
    }

    if (!existsSync(this.autoMountHelper)) {
      throw new ServiceUnavailableException('USB auto-mount helper is not installed yet. Run sudo bash scripts/install-raspberry-pi.sh on the Raspberry Pi.');
    }

    const helperArg = cleanDevice
      ? cleanDevice
      : options.forceRemount
        ? '--remount'
        : '--scan';

    const res = spawnSync(
      'sudo',
      ['-n', this.autoMountHelper, helperArg, '--no-restart', this.dataRoot],
      { encoding: 'utf8', timeout: 25_000, windowsHide: true },
    );

    const output = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
    if (res.error || res.status !== 0) {
      if (res.status === 2) {
        throw new BadRequestException(
          'No compatible external USB HDD/SSD (NTFS, exFAT, or ext4) was detected. Plug your drive into a blue USB 3.0 port and tap Detect & Mount again.',
        );
      }
      if (res.status === 3) {
        throw new ServiceUnavailableException(
          'The external drive is currently open or busy (for example in Raspberry Pi Desktop File Manager or an active upload). Close File Manager or pause uploads and try again.',
        );
      }
      throw new ServiceUnavailableException(output || 'Unable to mount/remount external HDD/SSD');
    }

    // Initialize folders & offline catalog on the freshly mounted drive without restarting the server
    try {
      this.nasService?.initializeMountedStorage();
    } catch {
      // Non-fatal if drive is already initialized
    }

    const mount = this.inspectMount(this.dataRoot);
    return {
      mounted: mount.state === 'CONNECTED',
      executedOnHardware: true,
      ...mount,
      detail: output,
      message: mount.state === 'CONNECTED'
        ? `External drive ${mount.source ?? ''} (${mount.filesystemType ?? 'USB'}) is mounted and ready at ${this.dataRoot}!`
        : 'Mount helper completed — check drive connection.',
    };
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