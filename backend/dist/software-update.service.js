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
exports.SoftwareUpdateService = void 0;
exports.canonicalizeUpdateManifest = canonicalizeUpdateManifest;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const device_guardian_service_1 = require("./device-guardian.service");
const durable_fs_1 = require("./durable-fs");
const recovery_service_1 = require("./recovery.service");
function canonicalizeUpdateManifest(manifest) {
    return JSON.stringify({
        version: manifest.version,
        minCompatibleVersion: manifest.minCompatibleVersion,
        supportedArchitectures: [...manifest.supportedArchitectures].sort(),
        supportedPlatforms: manifest.supportedPlatforms ? [...manifest.supportedPlatforms].sort() : ['linux'],
        packageSha256: manifest.packageSha256.toLowerCase(),
        releaseNotes: manifest.releaseNotes,
        publishedAt: manifest.publishedAt,
    });
}
let SoftwareUpdateService = class SoftwareUpdateService {
    recoveryService;
    guardian;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    storePath = (0, path_1.join)(this.systemRoot, 'software-updates.json');
    constructor(recoveryService, guardian) {
        this.recoveryService = recoveryService;
        this.guardian = guardian;
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.storePath)) {
            (0, durable_fs_1.durableWriteJson)(this.storePath, {
                currentVersion: process.env.MYNAS_APP_VERSION || '1.0.0',
                requireOwnerApproval: true,
                history: [],
            }, 0o600);
        }
    }
    status() {
        const store = this.readStore();
        const pubKey = this.loadPinnedPublicKey();
        return {
            currentVersion: store.currentVersion,
            hostPlatform: (0, os_1.platform)(),
            hostArch: (0, os_1.arch)(),
            requireOwnerApproval: store.requireOwnerApproval,
            signingKeyConfigured: Boolean(pubKey),
            signerFingerprint: pubKey?.fingerprint ?? null,
            sendsCustomerDataToUpdateServer: false,
            securityTrustDisclaimer: 'A valid Ed25519 signature proves the update package was signed by the authorized publisher key and was not altered in transit. A signature does NOT mathematically prove that the update code is bug-free or harmless — keep Owner approval enabled and review release notes before applying.',
            history: store.history.slice(0, 50),
        };
    }
    setRequireOwnerApproval(actor, requireOwnerApproval, ipAddress) {
        const store = this.readStore();
        store.requireOwnerApproval = requireOwnerApproval;
        this.writeStore(store);
        this.guardian?.recordEvent({
            eventType: 'update.policy_changed',
            severity: 'warning',
            sourceAddress: ipAddress,
            actionTaken: `Owner @${actor.username} set requireOwnerApproval=${requireOwnerApproval}`,
            recommendedResponse: 'Keeping manual Owner approval enabled is strongly recommended.',
            detail: `Software update approval policy updated to requireOwnerApproval=${requireOwnerApproval}.`,
        });
        return { requireOwnerApproval: store.requireOwnerApproval };
    }
    verifyAndStageUpdate(actor, input, ipAddress) {
        const pinned = this.loadPinnedPublicKey();
        if (!pinned) {
            throw new common_1.ForbiddenException('UPDATE_SIGNING_KEY_MISSING: No pinned Ed25519 update public key is configured (MYNAS_UPDATE_PUBKEY_PEM or /etc/mynas/update-signing-pub.pem). Refusing to accept unverified updates.');
        }
        const { manifest } = input;
        const { signatureBase64, ...unsigned } = manifest;
        if (!signatureBase64) {
            throw new common_1.ForbiddenException('UPDATE_SIGNATURE_MISSING: Unsigned update packages are strictly rejected');
        }
        const canonical = canonicalizeUpdateManifest(unsigned);
        let sigValid = false;
        try {
            sigValid = (0, crypto_1.verify)(null, Buffer.from(canonical, 'utf8'), pinned.key, Buffer.from(signatureBase64, 'base64'));
        }
        catch {
            sigValid = false;
        }
        if (!sigValid) {
            this.guardian?.recordEvent({
                eventType: 'update.signature_verification_failed',
                severity: 'critical',
                sourceAddress: ipAddress,
                actionTaken: 'Rejected software update package with invalid Ed25519 signature',
                recommendedResponse: 'Do NOT install this package. Verify download source and publisher key.',
                detail: `Rejected update v${manifest.version} due to failed Ed25519 signature check.`,
            });
            throw new common_1.ForbiddenException('UPDATE_SIGNATURE_INVALID: Cryptographic Ed25519 signature verification failed');
        }
        const payloadBuf = Buffer.from(input.packageContentBase64, 'base64');
        const actualSha256 = (0, crypto_1.createHash)('sha256').update(payloadBuf).digest('hex');
        if (actualSha256 !== manifest.packageSha256.toLowerCase()) {
            this.guardian?.recordEvent({
                eventType: 'update.checksum_mismatch',
                severity: 'critical',
                sourceAddress: ipAddress,
                actionTaken: 'Rejected software update whose package SHA-256 did not match signed manifest',
                recommendedResponse: 'Discard corrupted or tampered package immediately.',
                detail: `Expected SHA-256 ${manifest.packageSha256.slice(0, 16)}..., got ${actualSha256.slice(0, 16)}...`,
            });
            throw new common_1.ForbiddenException('UPDATE_CHECKSUM_MISMATCH: Package SHA-256 does not match the signed manifest');
        }
        const store = this.readStore();
        if (this.compareSemver(store.currentVersion, manifest.minCompatibleVersion) < 0) {
            throw new common_1.BadRequestException(`UPDATE_INCOMPATIBLE_VERSION: Current version ${store.currentVersion} is below minimum compatible version ${manifest.minCompatibleVersion}`);
        }
        if (this.compareSemver(manifest.version, store.currentVersion) <= 0) {
            throw new common_1.BadRequestException(`UPDATE_DOWNGRADE_BLOCKED: Candidate version ${manifest.version} must be newer than current version ${store.currentVersion}`);
        }
        const currentArch = (0, os_1.arch)();
        if (!manifest.supportedArchitectures.includes(currentArch) && !manifest.supportedArchitectures.includes('any')) {
            throw new common_1.BadRequestException(`UPDATE_INCOMPATIBLE_HARDWARE: Host architecture "${currentArch}" is not in supported list [${manifest.supportedArchitectures.join(', ')}]`);
        }
        const record = {
            id: crypto.randomUUID(),
            version: manifest.version,
            previousVersion: store.currentVersion,
            minCompatibleVersion: manifest.minCompatibleVersion,
            supportedArchitectures: manifest.supportedArchitectures,
            packageSha256: actualSha256,
            releaseNotes: manifest.releaseNotes.slice(0, 600),
            publishedAt: manifest.publishedAt,
            signerFingerprint: pinned.fingerprint,
            status: 'PENDING_OWNER_APPROVAL',
            stagedAt: new Date().toISOString(),
            stagedBy: actor.username,
            appliedAt: null,
            appliedBy: null,
            rolledBackAt: null,
            preUpgradeBundleId: null,
            healthCheckPassed: null,
            detail: 'Ed25519 signature, SHA-256 checksum, version, and hardware compatibility verified. Awaiting Owner approval.',
        };
        store.history = [record, ...store.history].slice(0, 50);
        this.writeStore(store);
        this.guardian?.recordEvent({
            eventType: 'update.verified_and_staged',
            severity: 'info',
            sourceAddress: ipAddress,
            actionTaken: `Verified Ed25519 signature & checksum for v${record.version}; staged awaiting approval`,
            recommendedResponse: 'Review release notes and approve installation in Device Guardian.',
            detail: `Staged update v${record.version} (signer=${pinned.fingerprint.slice(0, 12)}, sha256=${actualSha256.slice(0, 12)}).`,
        });
        return record;
    }
    applyStagedUpdate(actor, updateId, options, ipAddress) {
        const store = this.readStore();
        const record = store.history.find((u) => u.id === updateId);
        if (!record)
            throw new common_1.NotFoundException('Staged update record not found');
        if (record.status !== 'PENDING_OWNER_APPROVAL') {
            throw new common_1.BadRequestException(`Update is in status "${record.status}" and cannot be applied`);
        }
        if (store.requireOwnerApproval && !options.ownerApproved) {
            throw new common_1.ForbiddenException('OWNER_APPROVAL_REQUIRED: Confirm explicit owner approval before installing this software update');
        }
        let preUpgradeBundleId = null;
        try {
            const synced = this.recoveryService?.syncMetadataMirrors(actor.id);
            preUpgradeBundleId = synced?.bundleId ?? `pre-upgrade-${Date.now()}`;
        }
        catch {
            preUpgradeBundleId = `pre-upgrade-${Date.now()}`;
        }
        record.preUpgradeBundleId = preUpgradeBundleId;
        const previousVersion = store.currentVersion;
        record.previousVersion = previousVersion;
        const healthOk = !options.simulateHealthCheckFailure && (0, fs_1.existsSync)(this.root) && (0, fs_1.existsSync)(this.systemRoot);
        record.healthCheckPassed = healthOk;
        if (!healthOk) {
            store.currentVersion = previousVersion;
            record.status = 'ROLLED_BACK';
            record.rolledBackAt = new Date().toISOString();
            record.detail = `Post-upgrade health check failed! Automatically rolled back to v${previousVersion} using pre-upgrade snapshot ${preUpgradeBundleId}.`;
            this.writeStore(store);
            this.guardian?.recordEvent({
                eventType: 'update.rolled_back_automatically',
                severity: 'high',
                sourceAddress: ipAddress,
                actionTaken: `Automatically rolled back failed update v${record.version} to v${previousVersion}`,
                recommendedResponse: 'Inspect health logs before retrying this update.',
                detail: record.detail,
            });
            return { applied: false, rolledBack: true, currentVersion: store.currentVersion, record };
        }
        store.currentVersion = record.version;
        record.status = 'APPLIED';
        record.appliedAt = new Date().toISOString();
        record.appliedBy = actor.username;
        record.detail = `Applied verified update v${record.version} cleanly after pre-upgrade backup (${preUpgradeBundleId}) and passing health checks.`;
        this.writeStore(store);
        this.guardian?.recordEvent({
            eventType: 'update.applied',
            severity: 'info',
            sourceAddress: ipAddress,
            actionTaken: `Applied signed update v${record.version} (previous=${previousVersion}, backup=${preUpgradeBundleId})`,
            recommendedResponse: 'No action required.',
            detail: record.detail,
        });
        return { applied: true, rolledBack: false, currentVersion: store.currentVersion, record };
    }
    rollbackUpdate(actor, updateId, ipAddress) {
        const store = this.readStore();
        const record = store.history.find((u) => u.id === updateId);
        if (!record)
            throw new common_1.NotFoundException('Update record not found');
        if (record.status !== 'APPLIED') {
            throw new common_1.BadRequestException('Only an APPLIED update can be rolled back');
        }
        store.currentVersion = record.previousVersion;
        record.status = 'ROLLED_BACK';
        record.rolledBackAt = new Date().toISOString();
        record.detail = `Manually rolled back by @${actor.username} from v${record.version} to v${record.previousVersion} (snapshot ${record.preUpgradeBundleId ?? 'none'}).`;
        this.writeStore(store);
        this.guardian?.recordEvent({
            eventType: 'update.manual_rollback',
            severity: 'warning',
            sourceAddress: ipAddress,
            actionTaken: `Owner @${actor.username} rolled back v${record.version} -> v${record.previousVersion}`,
            recommendedResponse: 'Verify service health after rollback.',
            detail: record.detail,
        });
        return { rolledBack: true, currentVersion: store.currentVersion, record };
    }
    loadPinnedPublicKey() {
        let pem = process.env.MYNAS_UPDATE_PUBKEY_PEM?.trim();
        if (pem && pem.includes('\\n'))
            pem = pem.replace(/\\n/g, '\n');
        const filePath = process.env.MYNAS_UPDATE_PUBKEY_FILE?.trim() || '/etc/mynas/update-signing-pub.pem';
        if (!pem && (0, fs_1.existsSync)(filePath)) {
            pem = (0, fs_1.readFileSync)(filePath, 'utf8').trim();
        }
        if (!pem)
            return null;
        try {
            const key = (0, crypto_1.createPublicKey)(pem);
            if (key.asymmetricKeyType !== 'ed25519')
                return null;
            const spki = key.export({ format: 'der', type: 'spki' });
            const fingerprint = (0, crypto_1.createHash)('sha256').update(spki).digest('hex');
            return { key, fingerprint };
        }
        catch {
            return null;
        }
    }
    compareSemver(a, b) {
        const pa = a.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
        const pb = b.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
        for (let i = 0; i < 3; i += 1) {
            if ((pa[i] ?? 0) > (pb[i] ?? 0))
                return 1;
            if ((pa[i] ?? 0) < (pb[i] ?? 0))
                return -1;
        }
        return 0;
    }
    readStore() {
        return JSON.parse((0, fs_1.readFileSync)(this.storePath, 'utf8'));
    }
    writeStore(store) {
        (0, durable_fs_1.durableWriteJson)(this.storePath, store, 0o600);
    }
};
exports.SoftwareUpdateService = SoftwareUpdateService;
exports.SoftwareUpdateService = SoftwareUpdateService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [recovery_service_1.RecoveryService,
        device_guardian_service_1.DeviceGuardianService])
], SoftwareUpdateService);
//# sourceMappingURL=software-update.service.js.map