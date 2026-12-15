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
exports.OnboardingService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const durable_fs_1 = require("./durable-fs");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const family_storage_service_1 = require("./family-storage.service");
const recovery_service_1 = require("./recovery.service");
let OnboardingService = class OnboardingService {
    authService;
    familyStorage;
    recoveryService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    provisioningPath = (0, path_1.join)(this.systemRoot, 'provisioning.json');
    constructor(authService, familyStorage, recoveryService) {
        this.authService = authService;
        this.familyStorage = familyStorage;
        this.recoveryService = recoveryService;
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        this.ensureProvisioningRecord();
    }
    isClaimed() {
        const record = this.ensureProvisioningRecord();
        return record.claimed || this.authService.listUsers().length > 0;
    }
    getDeviceCode() {
        return this.ensureProvisioningRecord().deviceCode;
    }
    getSetupHotspotSsid() {
        const envSsid = process.env.MYNAS_SETUP_HOTSPOT_SSID?.trim();
        if (envSsid)
            return envSsid;
        const code = this.ensureProvisioningRecord().deviceCode;
        const suffix = code.split('-').pop()?.toUpperCase() || 'HOME';
        return `MyNAS-Setup-${suffix}`;
    }
    assertValidSetupClaimCode(claimCode) {
        const record = this.ensureProvisioningRecord();
        if (record.claimed || this.authService.listUsers().length > 0) {
            throw new common_1.ForbiddenException('This MyNAS box is already claimed — sign in as Family Admin to manage Wi-Fi');
        }
        if (record.claimCodeHash) {
            const providedHash = (0, crypto_1.createHash)('sha256').update((claimCode ?? '').trim().toUpperCase(), 'utf8').digest('hex');
            if (providedHash !== record.claimCodeHash) {
                throw new common_1.UnauthorizedException('Invalid factory pairing code from the device sticker');
            }
        }
    }
    status(requestHost, protocol = 'http') {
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
            mdnsUrl: `http://${(0, os_1.hostname)().toLowerCase().replace(/\.local$/, '')}.local:${port}`,
            claimCodeRequired: Boolean(record.claimCodeHash && !claimed),
            lanUrl: urls.lanUrl,
            remoteUrl: urls.remoteUrl,
            storageReady: (0, fs_1.existsSync)(this.root),
        };
    }
    qrInfo(requestHost, protocol = 'http') {
        const record = this.ensureProvisioningRecord();
        const urls = this.resolveUrls(requestHost, protocol);
        const port = process.env.PORT ?? '3000';
        const mdnsUrl = `http://${(0, os_1.hostname)().toLowerCase().replace(/\.local$/, '')}.local:${port}`;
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
    async claimAppliance(input, ipAddress) {
        const record = this.ensureProvisioningRecord();
        if (record.claimed || this.authService.listUsers().length > 0) {
            throw new common_1.ConflictException('This MyNAS appliance has already been claimed by an owner');
        }
        if (record.claimCodeHash) {
            const providedHash = (0, crypto_1.createHash)('sha256').update((input.claimCode ?? '').trim().toUpperCase(), 'utf8').digest('hex');
            if (providedHash !== record.claimCodeHash) {
                throw new common_1.UnauthorizedException('Invalid factory pairing code from the device sticker');
            }
        }
        if (input.password.length < 12) {
            throw new common_1.BadRequestException('Owner password must be at least 12 characters');
        }
        const admin = await this.authService.createUser({
            username: input.username,
            displayName: input.displayName,
            email: input.email,
            phone: input.phone,
            password: input.password,
            role: auth_types_1.Role.ADMIN,
            passwordSetupRequired: false,
        }, 'factory-onboarding', ipAddress, 'factory-onboarding');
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
    resolveUrls(requestHost, protocol = 'http') {
        const port = process.env.PORT ?? '3000';
        const lanIp = this.detectLanIp();
        const lanUrl = lanIp
            ? `http://${lanIp}:${port}`
            : requestHost
                ? `${protocol}://${requestHost}`
                : `http://127.0.0.1:${port}`;
        const configuredPublic = process.env.MYNAS_PUBLIC_URL?.trim().replace(/\/+$/, '');
        const deviceFile = (0, path_1.join)(this.systemRoot, 'device.json');
        let remoteEndpoint = configuredPublic || '';
        if (!remoteEndpoint && (0, fs_1.existsSync)(deviceFile)) {
            try {
                const dev = JSON.parse((0, fs_1.readFileSync)(deviceFile, 'utf8'));
                if (dev.remoteAccess?.endpoint)
                    remoteEndpoint = dev.remoteAccess.endpoint.replace(/\/+$/, '');
            }
            catch {
            }
        }
        return { lanUrl, remoteUrl: remoteEndpoint || lanUrl };
    }
    detectLanIp() {
        const nets = (0, os_1.networkInterfaces)();
        for (const entries of Object.values(nets)) {
            for (const net of entries ?? []) {
                if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
                    return net.address;
                }
            }
        }
        return null;
    }
    ensureProvisioningRecord() {
        if ((0, fs_1.existsSync)(this.provisioningPath)) {
            return JSON.parse((0, fs_1.readFileSync)(this.provisioningPath, 'utf8'));
        }
        const suffix = (0, crypto_1.randomBytes)(2).toString('hex');
        const code = process.env.MYNAS_DEVICE_CODE?.trim() || `mynas-${suffix}`;
        const factoryClaimCode = process.env.MYNAS_FACTORY_CLAIM_CODE?.trim();
        const record = {
            schemaVersion: 1,
            deviceCode: code,
            applianceName: process.env.MYNAS_DEVICE_NAME?.trim() || 'MyNAS Home',
            claimed: process.env.MYNAS_FACTORY_UNCLAIMED !== 'true',
            ...(factoryClaimCode
                ? { claimCodeHash: (0, crypto_1.createHash)('sha256').update(factoryClaimCode.toUpperCase(), 'utf8').digest('hex') }
                : {}),
            createdAt: new Date().toISOString(),
        };
        this.writeProvisioningRecord(record);
        return record;
    }
    writeProvisioningRecord(record) {
        (0, durable_fs_1.durableWriteJson)(this.provisioningPath, record, 0o600);
    }
};
exports.OnboardingService = OnboardingService;
exports.OnboardingService = OnboardingService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        family_storage_service_1.FamilyStorageService,
        recovery_service_1.RecoveryService])
], OnboardingService);
//# sourceMappingURL=onboarding.service.js.map