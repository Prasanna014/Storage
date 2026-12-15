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
exports.StorageSecurityService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const child_process_1 = require("child_process");
const durable_fs_1 = require("./durable-fs");
let StorageSecurityService = class StorageSecurityService {
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    credentialsPath = (0, path_1.join)(this.systemRoot, 'storage-credentials.json');
    auditPath = (0, path_1.join)(this.systemRoot, 'storage-security-audit.jsonl');
    unlockHelper = process.env.MYNAS_STORAGE_UNLOCK_HELPER;
    constructor() {
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.credentialsPath))
            this.writeCredentials([]);
    }
    listDevices() {
        const devices = this.discoverDevices();
        return devices.map((device) => this.publicDevice(device));
    }
    device(deviceId) {
        return this.publicDevice(this.findDevice(deviceId));
    }
    storeCredential(actor, deviceId, password, trustedForAutoUnlock) {
        const device = this.findDevice(deviceId);
        if (!this.hasStableIdentity(device))
            throw new common_1.BadRequestException('This storage device does not have a stable identity and cannot be trusted for automatic unlock');
        if (!password)
            throw new common_1.BadRequestException('Drive password is required');
        const encrypted = this.encrypt(password);
        const records = this.readCredentials().filter((record) => record.deviceId !== deviceId);
        const now = new Date().toISOString();
        records.push({ deviceId, ...encrypted, keyVersion: 1, createdAt: now, updatedAt: now, updatedBy: actor.id, trustedForAutoUnlock });
        this.writeCredentials(records);
        this.audit('storage.credential_stored', deviceId, actor.id, `trusted=${trustedForAutoUnlock};type=${device.encryptionType}`);
        return this.publicDevice(device);
    }
    removeCredential(actor, deviceId) {
        const previous = this.readCredentials();
        if (!previous.some((record) => record.deviceId === deviceId))
            throw new common_1.NotFoundException('Stored drive credential not found');
        this.writeCredentials(previous.filter((record) => record.deviceId !== deviceId));
        this.audit('storage.credential_removed', deviceId, actor.id, 'success');
    }
    unlock(actor, deviceId, password, remember = false) {
        const device = this.findDevice(deviceId);
        if (!device.encrypted)
            throw new common_1.BadRequestException('This device is not detected as a supported encrypted volume');
        const secret = password ?? this.readTrustedSecret(deviceId);
        if (!secret)
            throw new common_1.BadRequestException('Enter the drive password or store a trusted credential first');
        if (process.env.MYNAS_STORAGE_UNLOCK_ENABLED !== 'true') {
            this.audit('storage.unlock_blocked', deviceId, actor.id, 'unlock provider disabled');
            throw new common_1.ServiceUnavailableException('Storage unlock provider is disabled on this appliance');
        }
        if (!this.unlockHelper)
            throw new common_1.ServiceUnavailableException('Storage unlock helper is not configured on this appliance');
        if (!device.path)
            throw new common_1.BadRequestException('Storage device path is unavailable');
        if (device.encryptionType !== 'luks') {
            this.audit('storage.unlock_unsupported', deviceId, actor.id, device.encryptionType);
            throw new common_1.BadRequestException('This drive encryption type is not supported by the configured Linux unlock provider');
        }
        const mapper = `mynas-${device.id.slice(0, 16)}`;
        const result = (0, child_process_1.spawnSync)('sudo', ['-n', this.unlockHelper, 'open', device.path, mapper], { input: secret, encoding: 'utf8', timeout: 30_000, windowsHide: true });
        if (result.error || result.status !== 0) {
            this.audit('storage.unlock_failed', deviceId, actor.id, 'provider rejected unlock');
            throw new common_1.BadRequestException('Drive unlock failed');
        }
        if (remember && password)
            this.storeCredential(actor, deviceId, password, true);
        this.audit('storage.unlocked', deviceId, actor.id, `mapper=${mapper}`);
        return { deviceId, mapper, state: 'unlocked', mountRequired: true };
    }
    discoverDevices() {
        if (process.platform !== 'linux')
            throw new common_1.ServiceUnavailableException('Storage discovery is available only on Linux appliances');
        const result = (0, child_process_1.spawnSync)('lsblk', ['--json', '--bytes', '--output', 'NAME,PATH,TYPE,MODEL,SERIAL,WWN,VENDOR,SIZE,FSTYPE,UUID,MOUNTPOINT,TRAN,ROTA'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
        if (result.error || result.status !== 0)
            throw new common_1.ServiceUnavailableException('Unable to inspect attached storage devices');
        const parsed = JSON.parse(result.stdout);
        return this.flatten(parsed.blockdevices ?? []).filter((device) => device.path && ['disk', 'part'].includes(device.type ?? ''))
            .map((device) => ({ ...device, id: this.deviceId(device), encryptionType: this.encryptionType(device) }));
    }
    findDevice(deviceId) {
        const device = this.discoverDevices().find((candidate) => candidate.id === deviceId);
        if (!device)
            throw new common_1.NotFoundException('Storage device not found');
        return device;
    }
    flatten(devices) {
        return devices.flatMap((device) => [device, ...this.flatten(device.children ?? [])]);
    }
    publicDevice(device) {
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
    encryptionType(device) {
        if (device.fstype === 'crypto_LUKS')
            return 'luks';
        if ((device.type === 'crypt'))
            return 'mapped-crypt';
        if (device.path && this.isLuks(device.path))
            return 'luks';
        return 'none';
    }
    isLuks(path) {
        const result = (0, child_process_1.spawnSync)('cryptsetup', ['isLuks', '--', path], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
        return !result.error && result.status === 0;
    }
    deviceId(device) {
        const stable = [device.wwn?.trim(), device.serial?.trim(), device.uuid, device.path].filter(Boolean).join('|');
        return (0, crypto_1.createHash)('sha256').update(stable).digest('hex');
    }
    hasStableIdentity(device) {
        return Boolean(device.wwn?.trim() || device.serial?.trim() || device.uuid);
    }
    encrypt(secret) {
        const iv = (0, crypto_1.randomBytes)(12);
        const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', this.masterKey(), iv);
        const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
        return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
    }
    decrypt(record) {
        const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', this.masterKey(), Buffer.from(record.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]).toString('utf8');
    }
    readTrustedSecret(deviceId) {
        const record = this.readCredentials().find((item) => item.deviceId === deviceId && item.trustedForAutoUnlock);
        return record ? this.decrypt(record) : undefined;
    }
    masterKey() {
        const configured = process.env.MYNAS_STORAGE_MASTER_KEY;
        if (!configured)
            throw new common_1.ServiceUnavailableException('Storage credential vault is not configured');
        const key = Buffer.from(configured, 'base64');
        if (key.length !== 32)
            throw new common_1.ServiceUnavailableException('Storage credential vault key is invalid');
        return key;
    }
    readCredentials() {
        return JSON.parse((0, fs_1.readFileSync)(this.credentialsPath, 'utf8'));
    }
    writeCredentials(records) {
        (0, durable_fs_1.durableWriteJson)(this.credentialsPath, records, 0o600);
    }
    audit(event, deviceId, actorId, result) {
        const entry = { event, deviceId, actorId, result, at: new Date().toISOString() };
        (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify(entry)}\n`, { mode: 0o600, flag: 'a' });
    }
};
exports.StorageSecurityService = StorageSecurityService;
exports.StorageSecurityService = StorageSecurityService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], StorageSecurityService);
//# sourceMappingURL=storage-security.service.js.map