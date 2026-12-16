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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageManagerService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const child_process_1 = require("child_process");
const durable_fs_1 = require("./durable-fs");
const nas_service_1 = require("./nas.service");
let StorageManagerService = class StorageManagerService {
    nasService;
    dataRoot = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.resolve)(this.dataRoot, '.nas-system');
    registrationsPath = (0, path_1.join)(this.systemRoot, 'storage-registrations.json');
    allowedMountRoot = (0, path_1.resolve)(process.env.MYNAS_STORAGE_MOUNT_ROOT ?? process.env.MYNAS_DATA_ROOT ?? '/mnt/mynas-data');
    autoMountHelper = process.env.MYNAS_USB_AUTOMOUNT_HELPER || '/usr/local/lib/mynas/mynas-usb-automount.sh';
    constructor(nasService) {
        this.nasService = nasService;
        try {
            (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
            if (!(0, fs_1.existsSync)(this.registrationsPath))
                (0, fs_1.writeFileSync)(this.registrationsPath, '[]\n', { mode: 0o600 });
        }
        catch {
        }
    }
    discover() {
        this.assertLinux();
        const result = (0, child_process_1.spawnSync)('lsblk', ['--json', '--bytes', '--output', 'NAME,PATH,TYPE,MODEL,SERIAL,WWN,VENDOR,SIZE,FSTYPE,UUID,MOUNTPOINT,TRAN,ROTA'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
        if (result.error || result.status !== 0)
            throw new common_1.ServiceUnavailableException('Unable to discover storage devices');
        const parsed = JSON.parse(result.stdout);
        return this.flatten(parsed.blockdevices ?? []).filter((device) => device.PATH && ['disk', 'part'].includes(String(device.TYPE))).map((device) => ({
            deviceId: this.identity(device), source: String(device.PATH), model: device.MODEL ?? null, serial: device.SERIAL ?? null, vendor: device.VENDOR ?? null,
            wwn: device.WWN ?? null, capacityBytes: Number(device.SIZE) || 0, filesystemType: device.FSTYPE ?? null, filesystemUuid: device.UUID ?? null,
            mountPoint: device.MOUNTPOINT ?? null, transport: device.TRAN ?? null, removable: Boolean(device.RM), encryptionType: device.FSTYPE === 'crypto_LUKS' ? 'luks' : 'none',
            locked: device.FSTYPE === 'crypto_LUKS' && !device.MOUNTPOINT,
        }));
    }
    inspectMount(mountPoint) {
        this.assertMountPath(mountPoint);
        this.assertLinux();
        const result = (0, child_process_1.spawnSync)('findmnt', ['--json', '--target', mountPoint, '--output', 'SOURCE,FSTYPE,UUID,TARGET'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
        if (result.error || result.status !== 0)
            return { state: 'DISCONNECTED', mountPoint };
        const mount = JSON.parse(result.stdout).filesystems?.[0];
        if (!mount?.source || !mount.uuid || !mount.target)
            return { state: 'UNKNOWN', mountPoint };
        const filesystem = (0, fs_1.statfsSync)(mount.target);
        return { state: 'CONNECTED', source: mount.source, filesystemType: mount.fstype, filesystemUuid: mount.uuid, mountPoint: mount.target, totalBytes: filesystem.blocks * filesystem.bsize, availableBytes: filesystem.bavail * filesystem.bsize };
    }
    register(mountPoint, expectedUuid) {
        this.assertMountPath(mountPoint);
        const mount = this.inspectMount(mountPoint);
        if (mount.state !== 'CONNECTED' || mount.filesystemUuid !== expectedUuid)
            throw new common_1.BadRequestException('Mounted storage is unavailable or its UUID does not match the selected device');
        const registrations = this.readRegistrations().filter((item) => item.filesystemUuid !== expectedUuid);
        const registration = { deviceId: (0, crypto_1.createHash)('sha256').update(`${mount.source}|${expectedUuid}`).digest('hex'), filesystemUuid: expectedUuid, source: mount.source, mountPoint, filesystemType: mount.filesystemType ?? 'unknown', registeredAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), state: 'CONNECTED' };
        this.writeRegistrations([registration, ...registrations]);
        return registration;
    }
    registrations() {
        return this.readRegistrations().map((item) => {
            const current = this.inspectMount(item.mountPoint);
            return { ...item, ...current, state: current.state === 'CONNECTED' && current.filesystemUuid === item.filesystemUuid ? current.state : 'DISCONNECTED' };
        });
    }
    remountExternalDrive(options = {}) {
        const cleanDevice = options.device?.trim();
        if (cleanDevice && !/^\/dev\/(sd[a-z][0-9]{0,2}|nvme[0-9]n[0-9]p[0-9]{1,2})$/.test(cleanDevice)) {
            throw new common_1.BadRequestException('Invalid external USB drive partition path. Only /dev/sd* or /dev/nvme* external partitions are allowed.');
        }
        if (process.platform !== 'linux') {
            return {
                mounted: (0, fs_1.existsSync)(this.dataRoot),
                executedOnHardware: false,
                mountPoint: this.dataRoot,
                message: 'Live USB HDD/SSD mount & remount runs directly on your Raspberry Pi 5 appliance.',
            };
        }
        if (!(0, fs_1.existsSync)(this.autoMountHelper)) {
            throw new common_1.ServiceUnavailableException('USB auto-mount helper is not installed yet. Run sudo bash scripts/install-raspberry-pi.sh on the Raspberry Pi.');
        }
        const helperArg = cleanDevice
            ? cleanDevice
            : options.forceRemount
                ? '--remount'
                : '--scan';
        const res = (0, child_process_1.spawnSync)('sudo', ['-n', this.autoMountHelper, helperArg, '--no-restart', this.dataRoot], { encoding: 'utf8', timeout: 25_000, windowsHide: true });
        const output = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
        if (res.error || res.status !== 0) {
            if (res.status === 2) {
                throw new common_1.BadRequestException('No compatible external USB HDD/SSD (NTFS, exFAT, or ext4) was detected. Plug your drive into a blue USB 3.0 port and tap Detect & Mount again.');
            }
            if (res.status === 3) {
                throw new common_1.ServiceUnavailableException('The external drive is currently open or busy (for example in Raspberry Pi Desktop File Manager or an active upload). Close File Manager or pause uploads and try again.');
            }
            throw new common_1.ServiceUnavailableException(output || 'Unable to mount/remount external HDD/SSD');
        }
        try {
            this.nasService?.initializeMountedStorage();
        }
        catch {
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
    assertLinux() {
        if (process.platform !== 'linux')
            throw new common_1.ServiceUnavailableException('Storage management is available only on Linux appliances');
    }
    assertMountPath(mountPoint) {
        const target = (0, path_1.resolve)(mountPoint);
        if (target !== this.allowedMountRoot && !target.startsWith(`${this.allowedMountRoot}/`))
            throw new common_1.BadRequestException('Mount point is outside the configured storage root');
    }
    flatten(devices) {
        return devices.flatMap((device) => [device, ...this.flatten(Array.isArray(device.children) ? device.children : [])]);
    }
    identity(device) {
        return (0, crypto_1.createHash)('sha256').update([device.WWN, device.SERIAL, device.UUID, device.PATH].filter(Boolean).join('|')).digest('hex');
    }
    readRegistrations() { return JSON.parse((0, fs_1.readFileSync)(this.registrationsPath, 'utf8')); }
    writeRegistrations(items) { (0, durable_fs_1.durableWriteJson)(this.registrationsPath, items, 0o600); }
};
exports.StorageManagerService = StorageManagerService;
exports.StorageManagerService = StorageManagerService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [nas_service_1.NasService])
], StorageManagerService);
//# sourceMappingURL=storage-manager.service.js.map