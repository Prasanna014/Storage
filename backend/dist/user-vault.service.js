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
var UserVaultService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.UserVaultService = exports.VAULT_KEY_FILENAME = exports.VAULT_FILE_SUFFIX = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const stream_1 = require("stream");
const durable_fs_1 = require("./durable-fs");
exports.VAULT_FILE_SUFFIX = '.mynasvault';
exports.VAULT_KEY_FILENAME = 'MYNAS_VAULT_KEY.json';
const VAULT_MAGIC = Buffer.from('MYNASV01', 'ascii');
const VAULT_HEADER_SIZE = 20;
const DEFAULT_CHUNK_SIZE = 1024 * 1024;
const CHUNK_IV_SIZE = 12;
const CHUNK_TAG_SIZE = 16;
const PBKDF2_ITERATIONS = 100_000;
function buildChunkAad(chunkIndex) {
    const aad = Buffer.alloc(12);
    aad.write('MNCH', 0, 'ascii');
    aad.writeBigUInt64BE(BigInt(chunkIndex), 4);
    return aad;
}
let UserVaultService = UserVaultService_1 = class UserVaultService {
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    filesRoot = (0, path_1.join)(this.root, 'files');
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    vaultsIndexPath = (0, path_1.join)(this.systemRoot, 'user-vaults.json');
    pinsPath = (0, path_1.join)(this.systemRoot, 'user-pins.json');
    piLocalRoot = (0, path_1.resolve)(process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT?.trim()
        || (0, path_1.join)((0, path_1.dirname)(this.root), '.mynas-pi-metadata-mirror'));
    applianceKeysPath = (0, path_1.join)(this.piLocalRoot, 'appliance-vault-keys.json');
    dekCache = new Map();
    pinAttempts = new Map();
    constructor() {
        (0, fs_1.mkdirSync)(this.filesRoot, { recursive: true });
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.vaultsIndexPath)) {
            (0, durable_fs_1.durableWriteJson)(this.vaultsIndexPath, [], 0o600);
        }
        if (!(0, fs_1.existsSync)(this.pinsPath)) {
            (0, durable_fs_1.durableWriteJson)(this.pinsPath, [], 0o600);
        }
        try {
            (0, fs_1.mkdirSync)(this.piLocalRoot, { recursive: true, mode: 0o700 });
        }
        catch {
        }
    }
    static ownerFolderForUsername(username, fallbackUserId) {
        const raw = (username || fallbackUserId).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
        return raw || fallbackUserId;
    }
    ownerFolderPath(username, userId) {
        return (0, path_1.join)(this.filesRoot, UserVaultService_1.ownerFolderForUsername(username, userId));
    }
    vaultKeyDiskPath(username, userId) {
        return (0, path_1.join)(this.ownerFolderPath(username, userId), exports.VAULT_KEY_FILENAME);
    }
    isVaultEnabled(userId) {
        const rec = this.readVaultRecords().find((r) => r.userId === userId);
        return Boolean(rec?.enabled);
    }
    hasVaultRecord(userId) {
        return this.readVaultRecords().some((r) => r.userId === userId);
    }
    getVaultRecord(userId) {
        return this.readVaultRecords().find((r) => r.userId === userId);
    }
    getPublicStatus(userId, username) {
        const rec = this.getVaultRecord(userId);
        const ownerFolder = rec?.ownerFolder ?? UserVaultService_1.ownerFolderForUsername(username, userId);
        const keyFilePath = (0, path_1.join)(this.filesRoot, ownerFolder, exports.VAULT_KEY_FILENAME);
        return {
            enabled: Boolean(rec?.enabled),
            initialized: Boolean(rec),
            unlockedInAppliance: this.canResolveDek(userId),
            ownerFolder,
            vaultKeyRelativePath: `files/${ownerFolder}/${exports.VAULT_KEY_FILENAME}`,
            vaultKeyPresentOnDrive: (0, fs_1.existsSync)(keyFilePath),
            algorithm: 'AES-256-GCM',
            kdf: 'PBKDF2-SHA256',
            iterations: rec?.iterations ?? PBKDF2_ITERATIONS,
            updatedAt: rec?.updatedAt ?? null,
        };
    }
    enableVaultForUser(userId, username, password) {
        if (!password || password.length < 6) {
            throw new common_1.BadRequestException('Personal folder vault password must be at least 6 characters');
        }
        const records = this.readVaultRecords();
        const existing = records.find((r) => r.userId === userId);
        const ownerFolder = UserVaultService_1.ownerFolderForUsername(username, userId);
        const now = new Date().toISOString();
        let dek;
        if (existing) {
            dek = this.tryResolveDek(userId) ?? this.unwrapDekWithPassword(existing, password);
        }
        else {
            dek = (0, crypto_1.randomBytes)(32);
        }
        const wrapped = this.wrapDekWithPassword(dek, password);
        const nextRecord = {
            schemaVersion: 1,
            userId,
            username,
            ownerFolder,
            algorithm: 'AES-256-GCM',
            kdf: 'PBKDF2-SHA256',
            iterations: PBKDF2_ITERATIONS,
            chunkSize: existing?.chunkSize ?? DEFAULT_CHUNK_SIZE,
            ...wrapped,
            enabled: true,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
        };
        const updated = existing
            ? records.map((r) => (r.userId === userId ? nextRecord : r))
            : [nextRecord, ...records];
        this.writeVaultRecords(updated);
        this.writeUserVaultKeyFile(nextRecord);
        this.cacheDek(userId, dek);
        return nextRecord;
    }
    setVaultEnabledFlag(userId, enabled) {
        const records = this.readVaultRecords();
        const target = records.find((r) => r.userId === userId);
        if (!target) {
            throw new common_1.BadRequestException('Enable your Personal Folder Vault with your password first');
        }
        target.enabled = enabled;
        target.updatedAt = new Date().toISOString();
        this.writeVaultRecords(records);
        this.writeUserVaultKeyFile(target);
        return target;
    }
    onUserPasswordVerified(userId, username, password) {
        const rec = this.getVaultRecord(userId) ?? this.readDiskVaultKeyFallback(userId, username);
        if (!rec)
            return false;
        try {
            const dek = this.unwrapDekWithPassword(rec, password);
            this.cacheDek(userId, dek);
            if (!(0, fs_1.existsSync)((0, path_1.join)(this.filesRoot, rec.ownerFolder, exports.VAULT_KEY_FILENAME))) {
                this.writeUserVaultKeyFile(rec);
            }
            return true;
        }
        catch {
            return false;
        }
    }
    syncPasswordWrap(userId, username, newPassword, previousPassword) {
        const records = this.readVaultRecords();
        const rec = records.find((r) => r.userId === userId);
        if (!rec)
            return false;
        let dek = this.tryResolveDek(userId);
        if (!dek && previousPassword) {
            try {
                dek = this.unwrapDekWithPassword(rec, previousPassword);
            }
            catch {
                dek = undefined;
            }
        }
        if (!dek)
            return false;
        const ownerFolder = UserVaultService_1.ownerFolderForUsername(username, userId);
        const wrapped = this.wrapDekWithPassword(dek, newPassword);
        Object.assign(rec, wrapped, {
            username,
            ownerFolder,
            updatedAt: new Date().toISOString(),
        });
        this.writeVaultRecords(records);
        this.writeUserVaultKeyFile(rec);
        this.cacheDek(userId, dek);
        return true;
    }
    changeVaultPassword(userId, username, newVaultPassword, currentVaultPassword) {
        if (!newVaultPassword || newVaultPassword.length < 6) {
            throw new common_1.BadRequestException('New personal folder password must be at least 6 characters');
        }
        const records = this.readVaultRecords();
        const rec = records.find((r) => r.userId === userId);
        if (!rec) {
            return this.enableVaultForUser(userId, username, newVaultPassword);
        }
        let dek;
        if (currentVaultPassword) {
            dek = this.unwrapDekWithPassword(rec, currentVaultPassword);
        }
        else {
            dek = this.tryResolveDek(userId);
        }
        if (!dek) {
            throw new common_1.UnauthorizedException('Enter your current personal folder password to re-wrap your vault key');
        }
        const wrapped = this.wrapDekWithPassword(dek, newVaultPassword);
        Object.assign(rec, wrapped, {
            username,
            ownerFolder: UserVaultService_1.ownerFolderForUsername(username, userId),
            updatedAt: new Date().toISOString(),
        });
        this.writeVaultRecords(records);
        this.writeUserVaultKeyFile(rec);
        this.cacheDek(userId, dek);
        return rec;
    }
    getDek(userId) {
        const dek = this.tryResolveDek(userId);
        if (!dek) {
            throw new common_1.ServiceUnavailableException('Personal folder vault key is locked on this appliance — sign in with your password to unlock your files');
        }
        return dek;
    }
    encryptFileSync(userId, sourcePlainPath, destVaultPath) {
        const dek = this.getDek(userId);
        const rec = this.getVaultRecord(userId);
        const chunkSize = rec?.chunkSize ?? DEFAULT_CHUNK_SIZE;
        const plaintextSize = (0, fs_1.statSync)(sourcePlainPath).size;
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destVaultPath), { recursive: true });
        const tmpPath = `${destVaultPath}.${crypto.randomUUID()}.tmp`;
        let srcFd;
        let dstFd;
        try {
            srcFd = (0, fs_1.openSync)(sourcePlainPath, 'r');
            dstFd = (0, fs_1.openSync)(tmpPath, 'w', 0o600);
            const header = Buffer.alloc(VAULT_HEADER_SIZE);
            VAULT_MAGIC.copy(header, 0);
            header.writeUInt32BE(chunkSize, 8);
            header.writeBigUInt64BE(BigInt(plaintextSize), 12);
            (0, fs_1.writeSync)(dstFd, header);
            const plainBuf = Buffer.allocUnsafe(Math.min(chunkSize, Math.max(1, plaintextSize)));
            let remaining = plaintextSize;
            let chunkIndex = 0;
            if (plaintextSize === 0) {
                this.writeEncryptedChunk(dstFd, dek, 0, Buffer.alloc(0));
            }
            else {
                while (remaining > 0) {
                    const toRead = Math.min(chunkSize, remaining);
                    const bytesRead = this.readExact(srcFd, plainBuf, toRead);
                    const slice = plainBuf.subarray(0, bytesRead);
                    this.writeEncryptedChunk(dstFd, dek, chunkIndex, slice);
                    remaining -= bytesRead;
                    chunkIndex += 1;
                }
            }
            (0, fs_1.fsyncSync)(dstFd);
            (0, fs_1.closeSync)(dstFd);
            dstFd = undefined;
            (0, fs_1.closeSync)(srcFd);
            srcFd = undefined;
            (0, fs_1.renameSync)(tmpPath, destVaultPath);
            (0, durable_fs_1.fsyncPath)(destVaultPath);
            (0, durable_fs_1.fsyncPath)((0, path_1.dirname)(destVaultPath));
            return { plaintextSize, encryptedSize: (0, fs_1.statSync)(destVaultPath).size };
        }
        catch (error) {
            if (dstFd !== undefined) {
                try {
                    (0, fs_1.closeSync)(dstFd);
                }
                catch { }
            }
            if (srcFd !== undefined) {
                try {
                    (0, fs_1.closeSync)(srcFd);
                }
                catch { }
            }
            try {
                (0, fs_1.rmSync)(tmpPath, { force: true });
            }
            catch { }
            throw error;
        }
    }
    decryptFileToPathSync(userId, vaultPath, destPlainPath) {
        const dek = this.getDek(userId);
        const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
        (0, fs_1.mkdirSync)((0, path_1.dirname)(destPlainPath), { recursive: true });
        const tmpPath = `${destPlainPath}.${crypto.randomUUID()}.tmp`;
        const hash = (0, crypto_1.createHash)('sha256');
        let srcFd;
        let dstFd;
        try {
            srcFd = (0, fs_1.openSync)(vaultPath, 'r');
            dstFd = (0, fs_1.openSync)(tmpPath, 'w', 0o600);
            const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
            for (let i = 0; i < totalChunks; i += 1) {
                const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
                const plain = this.readAndDecryptChunk(srcFd, dek, i, chunkSize, plainLen);
                if (plain.length > 0) {
                    (0, fs_1.writeSync)(dstFd, plain);
                    hash.update(plain);
                }
            }
            (0, fs_1.fsyncSync)(dstFd);
            (0, fs_1.closeSync)(dstFd);
            dstFd = undefined;
            (0, fs_1.closeSync)(srcFd);
            srcFd = undefined;
            (0, fs_1.renameSync)(tmpPath, destPlainPath);
            (0, durable_fs_1.fsyncPath)(destPlainPath);
            (0, durable_fs_1.fsyncPath)((0, path_1.dirname)(destPlainPath));
            return { plaintextSize, sha256: hash.digest('hex') };
        }
        catch (error) {
            if (dstFd !== undefined) {
                try {
                    (0, fs_1.closeSync)(dstFd);
                }
                catch { }
            }
            if (srcFd !== undefined) {
                try {
                    (0, fs_1.closeSync)(srcFd);
                }
                catch { }
            }
            try {
                (0, fs_1.rmSync)(tmpPath, { force: true });
            }
            catch { }
            throw error;
        }
    }
    readPlaintextSize(vaultPath) {
        return this.readHeader(vaultPath).plaintextSize;
    }
    readDecryptedBuffer(userId, vaultPath) {
        const dek = this.getDek(userId);
        const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
        const fd = (0, fs_1.openSync)(vaultPath, 'r');
        try {
            const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
            const parts = [];
            for (let i = 0; i < totalChunks; i += 1) {
                const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
                parts.push(this.readAndDecryptChunk(fd, dek, i, chunkSize, plainLen));
            }
            return Buffer.concat(parts, plaintextSize);
        }
        finally {
            try {
                (0, fs_1.closeSync)(fd);
            }
            catch { }
        }
    }
    verifyEncryptedFileAndHash(userId, vaultPath) {
        let fd;
        try {
            const dek = this.getDek(userId);
            const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
            const diskSize = (0, fs_1.statSync)(vaultPath).size;
            const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
            const expectedDiskSize = VAULT_HEADER_SIZE + totalChunks * (CHUNK_IV_SIZE + CHUNK_TAG_SIZE) + plaintextSize;
            if (diskSize !== expectedDiskSize) {
                return { ok: false, error: `Encrypted size mismatch (expected ${expectedDiskSize}, found ${diskSize})` };
            }
            fd = (0, fs_1.openSync)(vaultPath, 'r');
            const hash = (0, crypto_1.createHash)('sha256');
            for (let i = 0; i < totalChunks; i += 1) {
                const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
                const plain = this.readAndDecryptChunk(fd, dek, i, chunkSize, plainLen);
                hash.update(plain);
            }
            return { ok: true, sha256: hash.digest('hex') };
        }
        catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : 'Vault authentication failed' };
        }
        finally {
            if (fd !== undefined) {
                try {
                    (0, fs_1.closeSync)(fd);
                }
                catch { }
            }
        }
    }
    createDecryptedReadStream(userId, vaultPath, rangeStart, rangeEnd) {
        const dek = this.getDek(userId);
        const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
        if (plaintextSize === 0) {
            const fd = (0, fs_1.openSync)(vaultPath, 'r');
            try {
                this.readAndDecryptChunk(fd, dek, 0, chunkSize, 0);
            }
            finally {
                try {
                    (0, fs_1.closeSync)(fd);
                }
                catch { }
            }
            return stream_1.Readable.from([]);
        }
        const start = Math.max(0, rangeStart ?? 0);
        const end = Math.min(plaintextSize - 1, rangeEnd ?? (plaintextSize - 1));
        if (start > end || start >= plaintextSize) {
            return stream_1.Readable.from([]);
        }
        let fd = (0, fs_1.openSync)(vaultPath, 'r');
        let currentChunk = Math.floor(start / chunkSize);
        const lastChunk = Math.floor(end / chunkSize);
        const readAndDecrypt = this.readAndDecryptChunk.bind(this);
        const closeHandle = () => {
            if (fd !== undefined) {
                try {
                    (0, fs_1.closeSync)(fd);
                }
                catch { }
                fd = undefined;
            }
        };
        return new stream_1.Readable({
            read() {
                if (currentChunk > lastChunk || fd === undefined) {
                    closeHandle();
                    this.push(null);
                    return;
                }
                try {
                    const chunkIdx = currentChunk;
                    currentChunk += 1;
                    const plainLen = Math.min(chunkSize, plaintextSize - chunkIdx * chunkSize);
                    const plain = readAndDecrypt(fd, dek, chunkIdx, chunkSize, plainLen);
                    const chunkStartOffset = chunkIdx * chunkSize;
                    const sliceStart = Math.max(0, start - chunkStartOffset);
                    const sliceEnd = Math.min(plainLen, end - chunkStartOffset + 1);
                    this.push(plain.subarray(sliceStart, sliceEnd));
                }
                catch (error) {
                    closeHandle();
                    this.destroy(error instanceof Error ? error : new Error('Failed to decrypt vault chunk'));
                }
            },
            destroy(err, callback) {
                closeHandle();
                callback(err);
            },
        });
    }
    static decryptBufferOffline(keyFile, encryptedBytes, password) {
        const salt = Buffer.from(keyFile.saltBase64, 'base64');
        const kek = (0, crypto_1.pbkdf2Sync)(password, salt, keyFile.iterations, 32, 'sha256');
        const unwrap = (0, crypto_1.createDecipheriv)('aes-256-gcm', kek, Buffer.from(keyFile.ivBase64, 'base64'));
        unwrap.setAuthTag(Buffer.from(keyFile.tagBase64, 'base64'));
        const dek = Buffer.concat([unwrap.update(Buffer.from(keyFile.wrappedDekBase64, 'base64')), unwrap.final()]);
        if (encryptedBytes.length < VAULT_HEADER_SIZE || !encryptedBytes.subarray(0, 8).equals(VAULT_MAGIC)) {
            throw new Error('Invalid MYNASV01 header');
        }
        const chunkSize = encryptedBytes.readUInt32BE(8);
        const plaintextSize = Number(encryptedBytes.readBigUInt64BE(12));
        const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
        const parts = [];
        let offset = VAULT_HEADER_SIZE;
        for (let i = 0; i < totalChunks; i += 1) {
            const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
            const iv = encryptedBytes.subarray(offset, offset + CHUNK_IV_SIZE);
            const tag = encryptedBytes.subarray(offset + CHUNK_IV_SIZE, offset + CHUNK_IV_SIZE + CHUNK_TAG_SIZE);
            const ct = encryptedBytes.subarray(offset + CHUNK_IV_SIZE + CHUNK_TAG_SIZE, offset + CHUNK_IV_SIZE + CHUNK_TAG_SIZE + plainLen);
            offset += CHUNK_IV_SIZE + CHUNK_TAG_SIZE + plainLen;
            const dec = (0, crypto_1.createDecipheriv)('aes-256-gcm', dek, iv);
            dec.setAAD(buildChunkAad(i));
            dec.setAuthTag(tag);
            parts.push(Buffer.concat([dec.update(ct), dec.final()]));
        }
        return Buffer.concat(parts, plaintextSize);
    }
    writeEncryptedChunk(dstFd, dek, chunkIndex, plain) {
        const iv = (0, crypto_1.randomBytes)(CHUNK_IV_SIZE);
        const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', dek, iv);
        cipher.setAAD(buildChunkAad(chunkIndex));
        const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
        const tag = cipher.getAuthTag();
        (0, fs_1.writeSync)(dstFd, iv);
        (0, fs_1.writeSync)(dstFd, tag);
        if (ct.length > 0)
            (0, fs_1.writeSync)(dstFd, ct);
    }
    readAndDecryptChunk(fd, dek, chunkIndex, chunkSize, plainLen) {
        const diskOffset = VAULT_HEADER_SIZE + chunkIndex * (CHUNK_IV_SIZE + CHUNK_TAG_SIZE + chunkSize);
        const diskLen = CHUNK_IV_SIZE + CHUNK_TAG_SIZE + plainLen;
        const raw = Buffer.allocUnsafe(diskLen);
        this.readExactAt(fd, raw, diskLen, diskOffset);
        const iv = raw.subarray(0, CHUNK_IV_SIZE);
        const tag = raw.subarray(CHUNK_IV_SIZE, CHUNK_IV_SIZE + CHUNK_TAG_SIZE);
        const ct = raw.subarray(CHUNK_IV_SIZE + CHUNK_TAG_SIZE);
        const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', dek, iv);
        decipher.setAAD(buildChunkAad(chunkIndex));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ct), decipher.final()]);
    }
    readHeader(vaultPath) {
        const fd = (0, fs_1.openSync)(vaultPath, 'r');
        try {
            const header = Buffer.alloc(VAULT_HEADER_SIZE);
            this.readExactAt(fd, header, VAULT_HEADER_SIZE, 0);
            if (!header.subarray(0, 8).equals(VAULT_MAGIC)) {
                throw new Error('Not a valid MyNAS encrypted vault file');
            }
            const chunkSize = header.readUInt32BE(8);
            const plaintextSize = Number(header.readBigUInt64BE(12));
            if (!Number.isSafeInteger(chunkSize) || chunkSize < 1024 || !Number.isSafeInteger(plaintextSize) || plaintextSize < 0) {
                throw new Error('Corrupted MyNAS vault header');
            }
            return { chunkSize, plaintextSize };
        }
        finally {
            try {
                (0, fs_1.closeSync)(fd);
            }
            catch { }
        }
    }
    readExact(fd, buf, length) {
        let total = 0;
        while (total < length) {
            const n = (0, fs_1.readSync)(fd, buf, total, length - total, null);
            if (n <= 0)
                break;
            total += n;
        }
        return total;
    }
    readExactAt(fd, buf, length, position) {
        let total = 0;
        while (total < length) {
            const n = (0, fs_1.readSync)(fd, buf, total, length - total, position + total);
            if (n <= 0)
                throw new Error('Unexpected end of encrypted vault file');
            total += n;
        }
    }
    wrapDekWithPassword(dek, password) {
        const salt = (0, crypto_1.randomBytes)(16);
        const kek = (0, crypto_1.pbkdf2Sync)(password, salt, PBKDF2_ITERATIONS, 32, 'sha256');
        const iv = (0, crypto_1.randomBytes)(12);
        const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', kek, iv);
        const wrappedDek = Buffer.concat([cipher.update(dek), cipher.final()]);
        const tag = cipher.getAuthTag();
        return {
            saltBase64: salt.toString('base64'),
            ivBase64: iv.toString('base64'),
            tagBase64: tag.toString('base64'),
            wrappedDekBase64: wrappedDek.toString('base64'),
        };
    }
    unwrapDekWithPassword(rec, password) {
        try {
            const salt = Buffer.from(rec.saltBase64, 'base64');
            const kek = (0, crypto_1.pbkdf2Sync)(password, salt, rec.iterations, 32, 'sha256');
            const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', kek, Buffer.from(rec.ivBase64, 'base64'));
            decipher.setAuthTag(Buffer.from(rec.tagBase64, 'base64'));
            return Buffer.concat([decipher.update(Buffer.from(rec.wrappedDekBase64, 'base64')), decipher.final()]);
        }
        catch {
            throw new common_1.UnauthorizedException('Incorrect personal folder password');
        }
    }
    writeUserVaultKeyFile(rec) {
        const folder = (0, path_1.join)(this.filesRoot, rec.ownerFolder);
        (0, fs_1.mkdirSync)(folder, { recursive: true });
        const keyFile = {
            schemaVersion: 1,
            userId: rec.userId,
            username: rec.username,
            ownerFolder: rec.ownerFolder,
            algorithm: rec.algorithm,
            kdf: rec.kdf,
            iterations: rec.iterations,
            chunkSize: rec.chunkSize,
            saltBase64: rec.saltBase64,
            ivBase64: rec.ivBase64,
            tagBase64: rec.tagBase64,
            wrappedDekBase64: rec.wrappedDekBase64,
            updatedAt: rec.updatedAt,
        };
        (0, durable_fs_1.durableWriteJson)((0, path_1.join)(folder, exports.VAULT_KEY_FILENAME), keyFile, 0o644);
    }
    readDiskVaultKeyFallback(userId, username) {
        const keyPath = this.vaultKeyDiskPath(username, userId);
        if (!(0, fs_1.existsSync)(keyPath))
            return undefined;
        try {
            const parsed = JSON.parse((0, fs_1.readFileSync)(keyPath, 'utf8'));
            if (parsed.schemaVersion !== 1 || !parsed.wrappedDekBase64)
                return undefined;
            return {
                ...parsed,
                userId,
                enabled: true,
                createdAt: parsed.updatedAt,
            };
        }
        catch {
            return undefined;
        }
    }
    canResolveDek(userId) {
        return Boolean(this.tryResolveDek(userId));
    }
    tryResolveDek(userId) {
        const cached = this.dekCache.get(userId);
        if (cached)
            return cached;
        const wraps = this.readApplianceWraps();
        const wrap = wraps.find((w) => w.userId === userId);
        if (!wrap)
            return undefined;
        try {
            const masterKey = this.deriveApplianceMasterKey();
            const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', masterKey, Buffer.from(wrap.ivBase64, 'base64'));
            decipher.setAuthTag(Buffer.from(wrap.tagBase64, 'base64'));
            const dek = Buffer.concat([
                decipher.update(Buffer.from(wrap.wrappedDekBase64, 'base64')),
                decipher.final(),
            ]);
            this.dekCache.set(userId, dek);
            return dek;
        }
        catch {
            return undefined;
        }
    }
    cacheDek(userId, dek) {
        this.dekCache.set(userId, Buffer.from(dek));
        try {
            const masterKey = this.deriveApplianceMasterKey();
            const iv = (0, crypto_1.randomBytes)(12);
            const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', masterKey, iv);
            const wrapped = Buffer.concat([cipher.update(dek), cipher.final()]);
            const tag = cipher.getAuthTag();
            const existing = this.readApplianceWraps().filter((w) => w.userId !== userId);
            const entry = {
                userId,
                ivBase64: iv.toString('base64'),
                tagBase64: tag.toString('base64'),
                wrappedDekBase64: wrapped.toString('base64'),
                updatedAt: new Date().toISOString(),
            };
            (0, durable_fs_1.durableWriteJson)(this.applianceKeysPath, [entry, ...existing], 0o600);
        }
        catch {
        }
    }
    deriveApplianceMasterKey() {
        const raw = process.env.MYNAS_STORAGE_MASTER_KEY?.trim() || process.env.JWT_SECRET?.trim();
        if (!raw) {
            if (process.env.NODE_ENV === 'production') {
                throw new common_1.ServiceUnavailableException('MYNAS_STORAGE_MASTER_KEY must be configured in production');
            }
            return (0, crypto_1.createHash)('sha256').update('mynas-user-vault-v1:dev-only', 'utf8').digest();
        }
        return (0, crypto_1.createHash)('sha256').update(`mynas-user-vault-v1:${raw}`, 'utf8').digest();
    }
    hasIdsPin(userId) {
        return this.readPins().some((p) => p.userId === userId);
    }
    getIdsPinStatus(userId) {
        const state = this.pinAttempts.get(userId);
        const lockedUntil = state && state.lockUntilMs > Date.now() ? new Date(state.lockUntilMs).toISOString() : null;
        return {
            configured: this.hasIdsPin(userId),
            lockedOut: Boolean(lockedUntil),
            lockedUntil,
            failedAttempts: state?.count ?? 0,
        };
    }
    setIdsPin(userId, pin, currentPin, bypassCurrentCheck = false) {
        const clean = (pin ?? '').trim();
        if (!/^\d{4,6}$/.test(clean)) {
            throw new common_1.BadRequestException('Private IDs Vault PIN must be 4 to 6 digits');
        }
        if (this.hasIdsPin(userId) && !bypassCurrentCheck) {
            if (!currentPin) {
                throw new common_1.UnauthorizedException('Enter your current PIN to change it, or use Forgot PIN recovery');
            }
            if (!this.verifyIdsPin(userId, currentPin)) {
                throw new common_1.UnauthorizedException('Current Private IDs Vault PIN is incorrect');
            }
        }
        const salt = (0, crypto_1.randomBytes)(16).toString('hex');
        const hash = (0, crypto_1.pbkdf2Sync)(clean, salt, 60_000, 32, 'sha256').toString('hex');
        const next = this.readPins().filter((p) => p.userId !== userId);
        next.push({ userId, salt, hash, updatedAt: new Date().toISOString() });
        (0, durable_fs_1.durableWriteJson)(this.pinsPath, next, 0o600);
        this.pinAttempts.delete(userId);
        return { configured: true };
    }
    verifyIdsPin(userId, pin) {
        const state = this.pinAttempts.get(userId);
        if (state && state.lockUntilMs > Date.now()) {
            const minsLeft = Math.max(1, Math.ceil((state.lockUntilMs - Date.now()) / 60_000));
            throw new common_1.HttpException(`Too many incorrect PIN attempts. Try again in ${minsLeft} minute(s) or use Forgot PIN recovery.`, common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
        const rec = this.readPins().find((p) => p.userId === userId);
        if (!rec)
            return false;
        const candidate = Buffer.from((0, crypto_1.pbkdf2Sync)((pin ?? '').trim(), rec.salt, 60_000, 32, 'sha256').toString('hex'), 'hex');
        const expected = Buffer.from(rec.hash, 'hex');
        const ok = candidate.length === expected.length && (0, crypto_1.timingSafeEqual)(candidate, expected);
        if (ok) {
            this.pinAttempts.delete(userId);
            return true;
        }
        const wasExpiredLock = Boolean(state && state.lockUntilMs > 0 && state.lockUntilMs <= Date.now());
        const nextCount = (wasExpiredLock ? 0 : (state?.count ?? 0)) + 1;
        const lockUntilMs = nextCount >= 5 ? Date.now() + 5 * 60_000 : 0;
        this.pinAttempts.set(userId, { count: nextCount, lockUntilMs });
        if (lockUntilMs > 0) {
            throw new common_1.HttpException('Too many incorrect PIN attempts (5/5). Vault PIN locked for 5 minutes — use Forgot PIN recovery if needed.', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
        return false;
    }
    readPins() {
        if (!(0, fs_1.existsSync)(this.pinsPath))
            return [];
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.pinsPath, 'utf8'));
        }
        catch {
            return [];
        }
    }
    readVaultRecords() {
        if (!(0, fs_1.existsSync)(this.vaultsIndexPath))
            return [];
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.vaultsIndexPath, 'utf8'));
        }
        catch {
            return [];
        }
    }
    writeVaultRecords(records) {
        (0, durable_fs_1.durableWriteJson)(this.vaultsIndexPath, records, 0o600);
    }
    readApplianceWraps() {
        if (!(0, fs_1.existsSync)(this.applianceKeysPath))
            return [];
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.applianceKeysPath, 'utf8'));
        }
        catch {
            return [];
        }
    }
};
exports.UserVaultService = UserVaultService;
exports.UserVaultService = UserVaultService = UserVaultService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], UserVaultService);
//# sourceMappingURL=user-vault.service.js.map