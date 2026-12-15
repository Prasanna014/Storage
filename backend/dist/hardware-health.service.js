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
Object.defineProperty(exports, "__esModule", { value: true });
exports.HardwareHealthService = void 0;
const common_1 = require("@nestjs/common");
const child_process_1 = require("child_process");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const recovery_service_1 = require("./recovery.service");
let HardwareHealthService = class HardwareHealthService {
    recoveryService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    powerHelper = process.env.MYNAS_POWER_HELPER || '/usr/local/lib/mynas/mynas-power-helper';
    constructor(recoveryService) {
        this.recoveryService = recoveryService;
    }
    health() {
        const isLinux = (0, os_1.platform)() === 'linux';
        const cpuTempC = isLinux ? this.readCpuTempC() : null;
        const powerTelemetry = isLinux ? this.readPiThrottleStatus() : {
            available: false,
            underVoltageNow: false,
            underVoltageOccurred: false,
            throttledNow: false,
            recommendedPsu: 'Raspberry Pi 5 Official 27W USB-C Power Supply',
            status: 'unavailable-on-host',
            warning: null,
        };
        const drives = isLinux ? this.inspectSmartDrives() : [];
        const mountHealth = isLinux ? this.inspectMountReadOnly() : { mounted: (0, fs_1.existsSync)(this.root), readOnly: false, fsType: null };
        const warnings = [];
        if (mountHealth.readOnly) {
            warnings.push(`CRITICAL: Storage filesystem at ${this.root} (${mountHealth.fsType ?? 'unknown'}) remounted READ-ONLY. Halt writes and inspect drive health immediately.`);
        }
        if (cpuTempC !== null && cpuTempC >= 80) {
            warnings.push(`High Raspberry Pi CPU temperature (${cpuTempC.toFixed(1)}°C). Ensure active cooling or heatsink airflow.`);
        }
        if (powerTelemetry.warning)
            warnings.push(powerTelemetry.warning);
        for (const d of drives) {
            if (d.warningMessage)
                warnings.push(`${d.model} (${d.device}): ${d.warningMessage}`);
        }
        const totalMemBytes = (0, os_1.totalmem)();
        const freeMemBytes = (0, os_1.freemem)();
        const usedMemPercent = totalMemBytes ? Math.round(((totalMemBytes - freeMemBytes) / totalMemBytes) * 100) : 0;
        return {
            checkedAt: new Date().toISOString(),
            platform: (0, os_1.platform)(),
            arch: (0, os_1.arch)(),
            cpuCores: (0, os_1.cpus)().length,
            loadAverage: (0, os_1.loadavg)(),
            hostUptimeSeconds: Math.floor((0, os_1.uptime)()),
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
    safePowerAction(actor, action) {
        if (!['shutdown', 'reboot', 'unmount'].includes(action)) {
            throw new common_1.BadRequestException('Unsupported hardware action');
        }
        const syncResult = this.recoveryService.syncMetadataMirrors(actor.id);
        this.audit(`hardware.safe_${action}`, actor.id, '*', `syncedBundle=${syncResult.bundleId}`);
        if ((0, os_1.platform)() !== 'linux' || process.env.MYNAS_POWER_CONTROL_ENABLED !== 'true') {
            return {
                action,
                metadataSynced: true,
                bundleId: syncResult.bundleId,
                executedOnHardware: false,
                message: 'Dual-resident metadata synced safely to both mirrors. Hardware power control executes on the Raspberry Pi appliance when MYNAS_POWER_CONTROL_ENABLED=true.',
            };
        }
        if (!(0, fs_1.existsSync)(this.powerHelper)) {
            throw new common_1.ServiceUnavailableException('Raspberry Pi power helper is not installed');
        }
        (0, child_process_1.spawnSync)('sync', [], { timeout: 10_000 });
        const args = action === 'unmount' ? ['-n', this.powerHelper, 'unmount', this.root] : ['-n', this.powerHelper, action];
        const res = (0, child_process_1.spawnSync)('sudo', args, { encoding: 'utf8', timeout: 15_000, windowsHide: true });
        if (res.error || res.status !== 0) {
            throw new common_1.ServiceUnavailableException(`Hardware ${action} helper returned an error`);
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
    readCpuTempC() {
        const thermalPath = '/sys/class/thermal/thermal_zone0/temp';
        if (!(0, fs_1.existsSync)(thermalPath))
            return null;
        try {
            const milli = Number((0, fs_1.readFileSync)(thermalPath, 'utf8').trim());
            return Number.isFinite(milli) ? Math.round((milli / 1000) * 10) / 10 : null;
        }
        catch {
            return null;
        }
    }
    readPiThrottleStatus() {
        const res = (0, child_process_1.spawnSync)('vcgencmd', ['get_throttled'], { encoding: 'utf8', timeout: 3_000, windowsHide: true });
        if (res.error || res.status !== 0) {
            return {
                available: false,
                underVoltageNow: false,
                underVoltageOccurred: false,
                throttledNow: false,
                recommendedPsu: 'Raspberry Pi 5 Official 27W USB-C Power Supply',
                status: 'unavailable',
                warning: null,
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
    inspectSmartDrives() {
        const lsblk = (0, child_process_1.spawnSync)('lsblk', ['--json', '--bytes', '--nodeps', '--output', 'PATH,MODEL,SERIAL,SIZE,TRAN,TYPE'], {
            encoding: 'utf8',
            timeout: 5_000,
            windowsHide: true,
        });
        if (lsblk.error || lsblk.status !== 0)
            return [];
        let disks = [];
        try {
            disks = JSON.parse(lsblk.stdout).blockdevices ?? [];
        }
        catch {
            return [];
        }
        return disks
            .filter((d) => d.path && d.type === 'disk' && !d.path.includes('loop') && !d.path.includes('ram'))
            .map((disk) => this.inspectSingleDrive(disk));
    }
    inspectSingleDrive(disk) {
        const device = disk.path;
        const base = {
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
        let smart = (0, child_process_1.spawnSync)('smartctl', ['-j', '-H', '-A', device], { encoding: 'utf8', timeout: 8_000, windowsHide: true });
        if ((smart.error || smart.status !== 0 || !smart.stdout) && disk.tran === 'usb') {
            const satTry = (0, child_process_1.spawnSync)('smartctl', ['-d', 'sat', '-j', '-H', '-A', device], { encoding: 'utf8', timeout: 8_000, windowsHide: true });
            if (!satTry.error && satTry.stdout)
                smart = satTry;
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
            const data = JSON.parse(smart.stdout);
            const attrs = data.ata_smart_attributes?.table ?? [];
            const reallocated = attrs.find((a) => a.id === 5)?.raw?.value ?? null;
            const pending = attrs.find((a) => a.id === 197)?.raw?.value ?? null;
            const temp = data.temperature?.current ?? null;
            const passed = data.smart_status?.passed;
            let smartStatus = passed === false ? 'FAILING' : passed === true ? 'PASSED' : 'UNAVAILABLE';
            let warningMessage = null;
            if (passed === false) {
                warningMessage = 'SMART drive health FAILED! Back up immediately and replace this HDD/SSD.';
            }
            else if ((reallocated ?? 0) > 0 || (pending ?? 0) > 0) {
                smartStatus = 'WARNING';
                warningMessage = `Drive is showing early sector wear (reallocated=${reallocated ?? 0}, pending=${pending ?? 0}). Plug in a replacement drive soon.`;
            }
            else if (temp !== null && temp >= 55) {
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
        }
        catch {
            return {
                ...base,
                smartBridgeLimitation: disk.tran === 'usb'
                    ? 'USB-to-SATA bridge returned unreadable SMART payload.'
                    : 'Unable to parse smartctl JSON output.',
            };
        }
    }
    inspectMountReadOnly() {
        const mp = (0, child_process_1.spawnSync)('mountpoint', ['-q', this.root], { timeout: 3_000, windowsHide: true });
        const fm = (0, child_process_1.spawnSync)('findmnt', ['-n', '-o', 'FSTYPE,OPTIONS', '--target', this.root], { encoding: 'utf8', timeout: 3_000, windowsHide: true });
        if (fm.error || fm.status !== 0 || !fm.stdout) {
            return { mounted: mp.status === 0, readOnly: false, fsType: null };
        }
        const parts = fm.stdout.trim().split(/\s+/);
        const fsType = parts[0] || null;
        const opts = (parts[1] || '').split(',');
        return { mounted: mp.status === 0, readOnly: opts.includes('ro'), fsType };
    }
    audit(event, userId, fileId, name) {
        try {
            (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId, fileId, name, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
};
exports.HardwareHealthService = HardwareHealthService;
exports.HardwareHealthService = HardwareHealthService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [recovery_service_1.RecoveryService])
], HardwareHealthService);
//# sourceMappingURL=hardware-health.service.js.map