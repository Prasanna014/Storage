import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { spawnSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { arch, cpus, freemem, loadavg, platform, totalmem, uptime } from 'os';
import { join, resolve } from 'path';
import { AuthenticatedUser } from './auth.types';
import { RecoveryService } from './recovery.service';

export interface SmartDriveHealth {
  device: string;
  model: string;
  serial: string | null;
  transport: string | null;
  capacityBytes: number;
  smartStatus: 'PASSED' | 'WARNING' | 'FAILING' | 'UNAVAILABLE';
  temperatureC: number | null;
  powerOnHours: number | null;
  reallocatedSectors: number | null;
  pendingSectors: number | null;
  warningMessage: string | null;
  smartBridgeLimitation: string | null;
}

@Injectable()
export class HardwareHealthService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');
  private readonly powerHelper = process.env.MYNAS_POWER_HELPER || '/usr/local/lib/mynas/mynas-power-helper';

  constructor(private readonly recoveryService: RecoveryService) {}

  health() {
    const isLinux = platform() === 'linux';
    const cpuTempC = isLinux ? this.readCpuTempC() : null;
    const powerTelemetry = isLinux ? this.readPiThrottleStatus() : {
      available: false,
      underVoltageNow: false,
      underVoltageOccurred: false,
      throttledNow: false,
      recommendedPsu: 'Raspberry Pi 5 Official 27W USB-C Power Supply',
      status: 'unavailable-on-host',
      warning: null as string | null,
    };
    const drives = isLinux ? this.inspectSmartDrives() : [];
    const mountHealth = isLinux ? this.inspectMountReadOnly() : { mounted: existsSync(this.root), readOnly: false, fsType: null as string | null };
    const warnings: string[] = [];

    if (mountHealth.readOnly) {
      warnings.push(`CRITICAL: Storage filesystem at ${this.root} (${mountHealth.fsType ?? 'unknown'}) remounted READ-ONLY. Halt writes and inspect drive health immediately.`);
    }
    if (cpuTempC !== null && cpuTempC >= 80) {
      warnings.push(`High Raspberry Pi CPU temperature (${cpuTempC.toFixed(1)}°C). Ensure active cooling or heatsink airflow.`);
    }
    if (powerTelemetry.warning) warnings.push(powerTelemetry.warning);
    for (const d of drives) {
      if (d.warningMessage) warnings.push(`${d.model} (${d.device}): ${d.warningMessage}`);
    }

    const totalMemBytes = totalmem();
    const freeMemBytes = freemem();
    const usedMemPercent = totalMemBytes ? Math.round(((totalMemBytes - freeMemBytes) / totalMemBytes) * 100) : 0;

    return {
      checkedAt: new Date().toISOString(),
      platform: platform(),
      arch: arch(),
      cpuCores: cpus().length,
      loadAverage: loadavg(),
      hostUptimeSeconds: Math.floor(uptime()),
      memory: {
        totalBytes: totalMemBytes,
        freeBytes: freeMemBytes,
        usedPercent: usedMemPercent,
      },
      cpuTempC,
      power: powerTelemetry,
      mountHealth,
      drives,
      warnings,
      powerControlEnabled: isLinux && process.env.MYNAS_POWER_CONTROL_ENABLED === 'true',
      overallStatus: warnings.length > 0 ? 'warning' : 'healthy',
    };
  }

  safePowerAction(actor: AuthenticatedUser, action: 'shutdown' | 'reboot' | 'unmount') {
    if (!['shutdown', 'reboot', 'unmount'].includes(action)) {
      throw new BadRequestException('Unsupported hardware action');
    }
    // Always sync dual-resident metadata mirrors BEFORE flushing/unmounting/shutting down!
    const syncResult = this.recoveryService.syncMetadataMirrors(actor.id);
    this.audit(`hardware.safe_${action}`, actor.id, '*', `syncedBundle=${syncResult.bundleId}`);

    if (platform() !== 'linux' || process.env.MYNAS_POWER_CONTROL_ENABLED !== 'true') {
      return {
        action,
        metadataSynced: true,
        bundleId: syncResult.bundleId,
        executedOnHardware: false,
        message: 'Dual-resident metadata synced safely to both mirrors. Hardware power control executes on the Raspberry Pi appliance when MYNAS_POWER_CONTROL_ENABLED=true.',
      };
    }

    if (!existsSync(this.powerHelper)) {
      throw new ServiceUnavailableException('Raspberry Pi power helper is not installed');
    }

    spawnSync('sync', [], { timeout: 10_000 });
    const args = action === 'unmount' ? ['-n', this.powerHelper, 'unmount', this.root] : ['-n', this.powerHelper, action];
    const res = spawnSync('sudo', args, { encoding: 'utf8', timeout: 15_000, windowsHide: true });
    if (res.error || res.status !== 0) {
      throw new ServiceUnavailableException(`Hardware ${action} helper returned an error`);
    }

    return {
      action,
      metadataSynced: true,
      bundleId: syncResult.bundleId,
      executedOnHardware: true,
      message: action === 'unmount'
        ? 'External HDD buffers flushed and safely unmounted. You may disconnect the USB cable.'
        : `Raspberry Pi safe ${action} initiated cleanly.`,
    };
  }

  private readCpuTempC(): number | null {
    const thermalPath = '/sys/class/thermal/thermal_zone0/temp';
    if (!existsSync(thermalPath)) return null;
    try {
      const milli = Number(readFileSync(thermalPath, 'utf8').trim());
      return Number.isFinite(milli) ? Math.round((milli / 1000) * 10) / 10 : null;
    } catch {
      return null;
    }
  }

  private readPiThrottleStatus() {
    const res = spawnSync('vcgencmd', ['get_throttled'], { encoding: 'utf8', timeout: 3_000, windowsHide: true });
    if (res.error || res.status !== 0) {
      return {
        available: false,
        underVoltageNow: false,
        underVoltageOccurred: false,
        throttledNow: false,
        recommendedPsu: 'Raspberry Pi 5 Official 27W USB-C Power Supply',
        status: 'unavailable',
        warning: null as string | null,
      };
    }
    const match = /throttled=0x([0-9a-fA-F]+)/.exec(res.stdout);
    const flags = match ? parseInt(match[1], 16) : 0;
    const underVoltageNow = Boolean(flags & 0x1);
    const throttledNow = Boolean(flags & 0x4);
    const underVoltageOccurred = Boolean(flags & 0x10000);
    const warning = underVoltageNow
      ? 'Under-voltage detected right now! Use an official 27W Raspberry Pi 5 PSU or powered USB hub to protect your external HDD.'
      : underVoltageOccurred
        ? 'Past under-voltage event detected since boot. Verify your Raspberry Pi power adapter (27W recommended).'
        : throttledNow
          ? 'CPU thermal throttling active. Check heatsink/fan cooling.'
          : null;

    return {
      available: true,
      underVoltageNow,
      underVoltageOccurred,
      throttledNow,
      recommendedPsu: 'Raspberry Pi 5 Official 27W USB-C Power Supply',
      status: warning ? 'warning' : 'healthy',
      warning,
    };
  }

  private inspectSmartDrives(): SmartDriveHealth[] {
    const lsblk = spawnSync('lsblk', ['--json', '--bytes', '--nodeps', '--output', 'PATH,MODEL,SERIAL,SIZE,TRAN,TYPE'], {
      encoding: 'utf8',
      timeout: 5_000,
      windowsHide: true,
    });
    if (lsblk.error || lsblk.status !== 0) return [];
    let disks: Array<{ path?: string; model?: string; serial?: string; size?: number | string; tran?: string; type?: string }> = [];
    try {
      disks = (JSON.parse(lsblk.stdout) as { blockdevices?: typeof disks }).blockdevices ?? [];
    } catch {
      return [];
    }

    return disks
      .filter((d) => d.path && d.type === 'disk' && !d.path.includes('loop') && !d.path.includes('ram'))
      .map((disk) => this.inspectSingleDrive(disk));
  }

  private inspectSingleDrive(disk: { path?: string; model?: string; serial?: string; size?: number | string; tran?: string }): SmartDriveHealth {
    const device = disk.path!;
    const base: SmartDriveHealth = {
      device,
      model: disk.model?.trim() || device,
      serial: disk.serial?.trim() || null,
      transport: disk.tran ?? null,
      capacityBytes: Number(disk.size) || 0,
      smartStatus: 'UNAVAILABLE',
      temperatureC: null,
      powerOnHours: null,
      reallocatedSectors: null,
      pendingSectors: null,
      warningMessage: null,
      smartBridgeLimitation: null,
    };

    let smart = spawnSync('smartctl', ['-j', '-H', '-A', device], { encoding: 'utf8', timeout: 8_000, windowsHide: true });
    // Many USB-to-SATA bridges on external HDD/SSD enclosures require explicit `-d sat` passthrough
    if ((smart.error || smart.status !== 0 || !smart.stdout) && disk.tran === 'usb') {
      const satTry = spawnSync('smartctl', ['-d', 'sat', '-j', '-H', '-A', device], { encoding: 'utf8', timeout: 8_000, windowsHide: true });
      if (!satTry.error && satTry.stdout) smart = satTry;
    }
    if (smart.error || !smart.stdout) {
      return {
        ...base,
        smartBridgeLimitation: disk.tran === 'usb'
          ? 'This USB-to-SATA enclosure bridge does not expose SMART telemetry to Linux smartctl (even with -d sat).'
          : 'SMART telemetry unavailable on this block device or smartmontools is not permitted.',
      };
    }
    try {
      const data = JSON.parse(smart.stdout) as {
        smart_status?: { passed?: boolean };
        temperature?: { current?: number };
        power_on_time?: { hours?: number };
        ata_smart_attributes?: { table?: Array<{ id?: number; raw?: { value?: number } }> };
      };
      const attrs = data.ata_smart_attributes?.table ?? [];
      const reallocated = attrs.find((a) => a.id === 5)?.raw?.value ?? null;
      const pending = attrs.find((a) => a.id === 197)?.raw?.value ?? null;
      const temp = data.temperature?.current ?? null;
      const passed = data.smart_status?.passed;

      let smartStatus: SmartDriveHealth['smartStatus'] = passed === false ? 'FAILING' : passed === true ? 'PASSED' : 'UNAVAILABLE';
      let warningMessage: string | null = null;
      if (passed === false) {
        warningMessage = 'SMART drive health FAILED! Back up immediately and replace this HDD/SSD.';
      } else if ((reallocated ?? 0) > 0 || (pending ?? 0) > 0) {
        smartStatus = 'WARNING';
        warningMessage = `Drive is showing early sector wear (reallocated=${reallocated ?? 0}, pending=${pending ?? 0}). Plug in a replacement drive soon.`;
      } else if (temp !== null && temp >= 55) {
        smartStatus = 'WARNING';
        warningMessage = `High drive temperature (${temp}°C). Improve ventilation around the HDD enclosure.`;
      }

      const smartBridgeLimitation = smartStatus === 'UNAVAILABLE' && disk.tran === 'usb'
        ? 'USB-to-SATA enclosure bridge did not report SMART health status; monitor capacity and I/O errors separately.'
        : null;

      return {
        ...base,
        smartStatus,
        temperatureC: temp,
        powerOnHours: data.power_on_time?.hours ?? null,
        reallocatedSectors: reallocated,
        pendingSectors: pending,
        warningMessage,
        smartBridgeLimitation,
      };
    } catch {
      return {
        ...base,
        smartBridgeLimitation: disk.tran === 'usb'
          ? 'USB-to-SATA bridge returned unreadable SMART payload.'
          : 'Unable to parse smartctl JSON output.',
      };
    }
  }

  private inspectMountReadOnly(): { mounted: boolean; readOnly: boolean; fsType: string | null } {
    const mp = spawnSync('mountpoint', ['-q', this.root], { timeout: 3_000, windowsHide: true });
    const fm = spawnSync('findmnt', ['-n', '-o', 'FSTYPE,OPTIONS', '--target', this.root], { encoding: 'utf8', timeout: 3_000, windowsHide: true });
    if (fm.error || fm.status !== 0 || !fm.stdout) {
      return { mounted: mp.status === 0, readOnly: false, fsType: null };
    }
    const parts = fm.stdout.trim().split(/\s+/);
    const fsType = parts[0] || null;
    const opts = (parts[1] || '').split(',');
    return { mounted: mp.status === 0, readOnly: opts.includes('ro'), fsType };
  }

  private audit(event: string, userId: string, fileId: string, name: string) {
    try {
      writeFileSync(this.auditPath, `${JSON.stringify({ event, userId, fileId, name, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
    } catch {
      // Non-fatal
    }
  }
}
