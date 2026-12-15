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
exports.DriveLockService = void 0;
const common_1 = require("@nestjs/common");
const argon2 = require("argon2");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_service_1 = require("./auth.service");
const durable_fs_1 = require("./durable-fs");
let DriveLockService = class DriveLockService {
    authService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    lockConfigPath = (0, path_1.join)(this.systemRoot, 'drive-lock.json');
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    unlockedInMemory = true;
    unlockedAt = null;
    unlockedBy = null;
    unlockAttempts = new Map();
    constructor(authService) {
        this.authService = authService;
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
    }
    onModuleInit() {
        const record = this.readRecord();
        if (!record.enabled) {
            this.unlockedInMemory = true;
            return;
        }
        if (record.autoUnlockOnBoot && record.savedCredential) {
            try {
                const secret = this.decrypt(record.savedCredential);
                if (secret) {
                    this.unlockedInMemory = true;
                    this.unlockedAt = new Date().toISOString();
                    this.unlockedBy = 'vault-auto-unlock';
                    this.audit('drive_lock.auto_unlocked_boot', 'system', record.driveLabel, 'success');
                    return;
                }
            }
            catch {
            }
        }
        this.unlockedInMemory = false;
    }
    isLocked() {
        const record = this.readRecord();
        return record.enabled && !this.unlockedInMemory;
    }
    status() {
        const record = this.readRecord();
        return {
            enabled: record.enabled,
            locked: record.enabled && !this.unlockedInMemory,
            driveLabel: record.driveLabel,
            hasSavedPassword: Boolean(record.savedCredential),
            autoUnlockOnBoot: record.autoUnlockOnBoot,
            dedicatedMasterKeyConfigured: Boolean(process.env.MYNAS_STORAGE_MASTER_KEY),
            unlockedAt: this.unlockedInMemory ? this.unlockedAt : null,
            unlockedBy: this.unlockedInMemory ? this.unlockedBy : null,
            updatedAt: record.updatedAt,
        };
    }
    async configure(actor, input) {
        if (!input.password || input.password.length < 6) {
            throw new common_1.BadRequestException('Drive password must be at least 6 characters');
        }
        const existing = this.readRecord();
        const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
        const now = new Date().toISOString();
        const savePassword = Boolean(input.savePassword);
        const next = {
            schemaVersion: 1,
            enabled: true,
            driveLabel: input.driveLabel?.trim().slice(0, 80) || existing.driveLabel || 'Seagate External HDD',
            passwordHash,
            autoUnlockOnBoot: savePassword && Boolean(input.autoUnlockOnBoot),
            ...(savePassword ? { savedCredential: this.encrypt(input.password, actor.id) } : {}),
            updatedAt: now,
            updatedBy: actor.id,
        };
        (0, durable_fs_1.durableWriteJson)(this.lockConfigPath, next, 0o600);
        this.unlockedInMemory = true;
        this.unlockedAt = now;
        this.unlockedBy = actor.username;
        this.audit('drive_lock.configured', actor.id, next.driveLabel, `saved=${savePassword};autoBoot=${next.autoUnlockOnBoot}`);
        return this.status();
    }
    async unlock(actor, input) {
        const record = this.readRecord();
        if (!record.enabled || !record.passwordHash) {
            this.unlockedInMemory = true;
            return this.status();
        }
        let candidate = input.password;
        if (!candidate && input.useSaved) {
            if (!record.savedCredential) {
                throw new common_1.BadRequestException('No saved drive password exists in the MyNAS vault');
            }
            try {
                candidate = this.decrypt(record.savedCredential);
            }
            catch {
                throw new common_1.UnauthorizedException('Saved drive password could not be decrypted; enter the drive password manually');
            }
        }
        if (!candidate) {
            throw new common_1.BadRequestException('Enter the storage drive password to unlock');
        }
        const attemptState = this.unlockAttempts.get(actor.id);
        if (attemptState && attemptState.resetAt > Date.now() && attemptState.count >= 5) {
            throw new common_1.HttpException('Too many failed drive unlock attempts. Wait 15 minutes or reset with your Admin account password.', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
        const valid = await argon2.verify(record.passwordHash, candidate);
        if (!valid) {
            const nextCount = attemptState && attemptState.resetAt > Date.now() ? attemptState.count + 1 : 1;
            this.unlockAttempts.set(actor.id, { count: nextCount, resetAt: Date.now() + 15 * 60_000 });
            this.audit('drive_lock.unlock_failed', actor.id, record.driveLabel, `denied;attempts=${nextCount}`);
            throw new common_1.UnauthorizedException('Incorrect storage drive password');
        }
        this.unlockAttempts.delete(actor.id);
        const now = new Date().toISOString();
        if (input.savePassword && input.password) {
            record.savedCredential = this.encrypt(input.password, actor.id);
            if (input.autoUnlockOnBoot !== undefined)
                record.autoUnlockOnBoot = input.autoUnlockOnBoot;
            record.updatedAt = now;
            record.updatedBy = actor.id;
            (0, durable_fs_1.durableWriteJson)(this.lockConfigPath, record, 0o600);
        }
        this.unlockedInMemory = true;
        this.unlockedAt = now;
        this.unlockedBy = actor.username;
        this.audit('drive_lock.unlocked', actor.id, record.driveLabel, input.useSaved ? 'vault' : 'password');
        return this.status();
    }
    lockNow(actor) {
        const record = this.readRecord();
        if (!record.enabled) {
            throw new common_1.ConflictException('Configure a drive password first before locking the drive');
        }
        this.unlockedInMemory = false;
        this.unlockedAt = null;
        this.unlockedBy = null;
        this.audit('drive_lock.locked', actor.id, record.driveLabel, 'manual');
        return this.status();
    }
    forgetSavedPassword(actor) {
        const record = this.readRecord();
        delete record.savedCredential;
        record.autoUnlockOnBoot = false;
        record.updatedAt = new Date().toISOString();
        record.updatedBy = actor.id;
        (0, durable_fs_1.durableWriteJson)(this.lockConfigPath, record, 0o600);
        this.audit('drive_lock.saved_password_cleared', actor.id, record.driveLabel, 'success');
        return this.status();
    }
    async resetPassword(actor, input) {
        if (!input.newPassword || input.newPassword.length < 6) {
            throw new common_1.BadRequestException('New drive password must be at least 6 characters');
        }
        const record = this.readRecord();
        let authorized = false;
        if (input.currentDrivePassword && record.passwordHash) {
            authorized = await argon2.verify(record.passwordHash, input.currentDrivePassword);
        }
        if (!authorized && input.adminAccountPassword) {
            authorized = await this.authService.verifyUserPassword(actor.id, input.adminAccountPassword, 'drive-lock-reset', 'drive-lock-reset');
        }
        if (!authorized) {
            this.audit('drive_lock.password_reset_failed', actor.id, record.driveLabel, 'denied');
            throw new common_1.UnauthorizedException('Provide either the current drive password or your Administrator account password');
        }
        const now = new Date().toISOString();
        const shouldSave = input.savePassword !== undefined ? input.savePassword : Boolean(record.savedCredential);
        record.enabled = true;
        record.passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });
        if (shouldSave) {
            record.savedCredential = this.encrypt(input.newPassword, actor.id);
            record.autoUnlockOnBoot = input.autoUnlockOnBoot ?? record.autoUnlockOnBoot;
        }
        else {
            delete record.savedCredential;
            record.autoUnlockOnBoot = false;
        }
        record.updatedAt = now;
        record.updatedBy = actor.id;
        (0, durable_fs_1.durableWriteJson)(this.lockConfigPath, record, 0o600);
        this.unlockedInMemory = true;
        this.unlockedAt = now;
        this.unlockedBy = actor.username;
        this.audit('drive_lock.password_reset', actor.id, record.driveLabel, `saved=${shouldSave}`);
        return this.status();
    }
    async disable(actor, input) {
        const record = this.readRecord();
        if (!record.enabled)
            return this.status();
        let authorized = false;
        if (input.currentDrivePassword && record.passwordHash) {
            authorized = await argon2.verify(record.passwordHash, input.currentDrivePassword);
        }
        if (!authorized && input.adminAccountPassword) {
            authorized = await this.authService.verifyUserPassword(actor.id, input.adminAccountPassword, 'drive-lock-disable', 'drive-lock-disable');
        }
        if (!authorized) {
            throw new common_1.UnauthorizedException('Verify current drive password or Administrator password to disable drive lock');
        }
        record.enabled = false;
        delete record.passwordHash;
        delete record.savedCredential;
        record.autoUnlockOnBoot = false;
        record.updatedAt = new Date().toISOString();
        record.updatedBy = actor.id;
        (0, durable_fs_1.durableWriteJson)(this.lockConfigPath, record, 0o600);
        this.unlockedInMemory = true;
        this.audit('drive_lock.disabled', actor.id, record.driveLabel, 'success');
        return this.status();
    }
    encrypt(secret, actorId) {
        const iv = (0, crypto_1.randomBytes)(12);
        const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', this.vaultKey(), iv);
        const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
        return {
            ciphertext: ciphertext.toString('base64'),
            iv: iv.toString('base64'),
            tag: cipher.getAuthTag().toString('base64'),
            savedAt: new Date().toISOString(),
            savedBy: actorId,
        };
    }
    decrypt(enc) {
        const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', this.vaultKey(), Buffer.from(enc.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(enc.tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(enc.ciphertext, 'base64')), decipher.final()]).toString('utf8');
    }
    vaultKey() {
        const master = process.env.MYNAS_STORAGE_MASTER_KEY?.trim();
        if (master) {
            const buf = Buffer.from(master, 'base64');
            if (buf.length === 32)
                return buf;
        }
        const fallback = process.env.JWT_SECRET?.trim();
        if (!fallback) {
            if (process.env.NODE_ENV === 'production') {
                throw new common_1.ServiceUnavailableException('MYNAS_STORAGE_MASTER_KEY must be configured in production');
            }
            return (0, crypto_1.createHash)('sha256').update('mynas-drive-lock-v1:dev-only', 'utf8').digest();
        }
        return (0, crypto_1.createHash)('sha256').update(`mynas-drive-lock-v1:${fallback}`, 'utf8').digest();
    }
    readRecord() {
        if (!(0, fs_1.existsSync)(this.lockConfigPath)) {
            return {
                schemaVersion: 1,
                enabled: false,
                driveLabel: 'Seagate External HDD',
                autoUnlockOnBoot: false,
                updatedAt: new Date().toISOString(),
            };
        }
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.lockConfigPath, 'utf8'));
        }
        catch {
            return {
                schemaVersion: 1,
                enabled: false,
                driveLabel: 'Seagate External HDD',
                autoUnlockOnBoot: false,
                updatedAt: new Date().toISOString(),
            };
        }
    }
    audit(event, userId, driveLabel, result) {
        try {
            (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId, fileId: 'drive-lock', name: `${driveLabel} (${result})`, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
};
exports.DriveLockService = DriveLockService;
exports.DriveLockService = DriveLockService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [auth_service_1.AuthService])
], DriveLockService);
//# sourceMappingURL=drive-lock.service.js.map