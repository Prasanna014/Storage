import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from 'fs';
import { dirname, join, resolve } from 'path';
import { Readable } from 'stream';
import { durableWriteJson, fsyncPath } from './durable-fs';

export const VAULT_FILE_SUFFIX = '.mynasvault';
export const VAULT_KEY_FILENAME = 'MYNAS_VAULT_KEY.json';
const VAULT_MAGIC = Buffer.from('MYNASV01', 'ascii');
const VAULT_HEADER_SIZE = 20; // 8 magic + 4 chunkSize + 8 plaintextSize
const DEFAULT_CHUNK_SIZE = 1024 * 1024; // 1 MiB plaintext chunks for O(1) video seek & low RAM
const CHUNK_IV_SIZE = 12;
const CHUNK_TAG_SIZE = 16;
const PBKDF2_ITERATIONS = 100_000;

export interface UserVaultKeyFile {
  schemaVersion: 1;
  userId: string;
  username: string;
  ownerFolder: string;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  chunkSize: number;
  saltBase64: string;
  ivBase64: string;
  tagBase64: string;
  wrappedDekBase64: string;
  updatedAt: string;
}

export interface StoredUserVaultRecord extends UserVaultKeyFile {
  enabled: boolean;
  createdAt: string;
}

interface ApplianceKeyWrap {
  userId: string;
  ivBase64: string;
  tagBase64: string;
  wrappedDekBase64: string;
  updatedAt: string;
}

function buildChunkAad(chunkIndex: number): Buffer {
  const aad = Buffer.alloc(12);
  aad.write('MNCH', 0, 'ascii');
  aad.writeBigUInt64BE(BigInt(chunkIndex), 4);
  return aad;
}

@Injectable()
export class UserVaultService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly filesRoot = join(this.root, 'files');
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly vaultsIndexPath = join(this.systemRoot, 'user-vaults.json');
  private readonly pinsPath = join(this.systemRoot, 'user-pins.json');
  private readonly piLocalRoot = resolve(
    process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT?.trim()
      || join(dirname(this.root), '.mynas-pi-metadata-mirror'),
  );
  private readonly applianceKeysPath = join(this.piLocalRoot, 'appliance-vault-keys.json');
  private readonly dekCache = new Map<string, Buffer>();
  private readonly pinAttempts = new Map<string, { count: number; lockUntilMs: number }>();

  constructor() {
    mkdirSync(this.filesRoot, { recursive: true });
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.vaultsIndexPath)) {
      durableWriteJson(this.vaultsIndexPath, [], 0o600);
    }
    if (!existsSync(this.pinsPath)) {
      durableWriteJson(this.pinsPath, [], 0o600);
    }
    try {
      mkdirSync(this.piLocalRoot, { recursive: true, mode: 0o700 });
    } catch {
      // Best-effort if local mirror directory is restricted
    }
  }

  static ownerFolderForUsername(username: string, fallbackUserId: string): string {
    const raw = (username || fallbackUserId).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
    return raw || fallbackUserId;
  }

  ownerFolderPath(username: string, userId: string): string {
    return join(this.filesRoot, UserVaultService.ownerFolderForUsername(username, userId));
  }

  vaultKeyDiskPath(username: string, userId: string): string {
    return join(this.ownerFolderPath(username, userId), VAULT_KEY_FILENAME);
  }

  isVaultEnabled(userId: string): boolean {
    const rec = this.readVaultRecords().find((r) => r.userId === userId);
    return Boolean(rec?.enabled);
  }

  hasVaultRecord(userId: string): boolean {
    return this.readVaultRecords().some((r) => r.userId === userId);
  }

  getVaultRecord(userId: string): StoredUserVaultRecord | undefined {
    return this.readVaultRecords().find((r) => r.userId === userId);
  }

  getPublicStatus(userId: string, username: string) {
    const rec = this.getVaultRecord(userId);
    const ownerFolder = rec?.ownerFolder ?? UserVaultService.ownerFolderForUsername(username, userId);
    const keyFilePath = join(this.filesRoot, ownerFolder, VAULT_KEY_FILENAME);
    return {
      enabled: Boolean(rec?.enabled),
      initialized: Boolean(rec),
      unlockedInAppliance: this.canResolveDek(userId),
      ownerFolder,
      vaultKeyRelativePath: `files/${ownerFolder}/${VAULT_KEY_FILENAME}`,
      vaultKeyPresentOnDrive: existsSync(keyFilePath),
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: rec?.iterations ?? PBKDF2_ITERATIONS,
      updatedAt: rec?.updatedAt ?? null,
    };
  }

  enableVaultForUser(userId: string, username: string, password: string): StoredUserVaultRecord {
    if (!password || password.length < 6) {
      throw new BadRequestException('Personal folder vault password must be at least 6 characters');
    }
    const records = this.readVaultRecords();
    const existing = records.find((r) => r.userId === userId);
    const ownerFolder = UserVaultService.ownerFolderForUsername(username, userId);
    const now = new Date().toISOString();

    let dek: Buffer;
    if (existing) {
      dek = this.tryResolveDek(userId) ?? this.unwrapDekWithPassword(existing, password);
    } else {
      dek = randomBytes(32);
    }

    const wrapped = this.wrapDekWithPassword(dek, password);
    const nextRecord: StoredUserVaultRecord = {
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

  setVaultEnabledFlag(userId: string, enabled: boolean) {
    const records = this.readVaultRecords();
    const target = records.find((r) => r.userId === userId);
    if (!target) {
      throw new BadRequestException('Enable your Personal Folder Vault with your password first');
    }
    target.enabled = enabled;
    target.updatedAt = new Date().toISOString();
    this.writeVaultRecords(records);
    this.writeUserVaultKeyFile(target);
    return target;
  }

  /**
   * Called automatically on user login so even after a Raspberry Pi replacement,
   * the user's DEK is cleanly unwrapped from files/<username>/MYNAS_VAULT_KEY.json.
   */
  onUserPasswordVerified(userId: string, username: string, password: string): boolean {
    const rec = this.getVaultRecord(userId) ?? this.readDiskVaultKeyFallback(userId, username);
    if (!rec) return false;
    try {
      const dek = this.unwrapDekWithPassword(rec, password);
      this.cacheDek(userId, dek);
      // Ensure disk MYNAS_VAULT_KEY.json exists on the HDD in case it was removed
      if (!existsSync(join(this.filesRoot, rec.ownerFolder, VAULT_KEY_FILENAME))) {
        this.writeUserVaultKeyFile(rec);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Re-wraps the user's existing 256-bit DEK with their new password instantly
   * whenever they complete first-login setup, change password, or reset via OTP.
   * Zero file re-encryption needed!
   */
  syncPasswordWrap(userId: string, username: string, newPassword: string, previousPassword?: string): boolean {
    const records = this.readVaultRecords();
    const rec = records.find((r) => r.userId === userId);
    if (!rec) return false;

    let dek = this.tryResolveDek(userId);
    if (!dek && previousPassword) {
      try {
        dek = this.unwrapDekWithPassword(rec, previousPassword);
      } catch {
        dek = undefined;
      }
    }
    if (!dek) return false;

    const ownerFolder = UserVaultService.ownerFolderForUsername(username, userId);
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

  changeVaultPassword(userId: string, username: string, newVaultPassword: string, currentVaultPassword?: string) {
    if (!newVaultPassword || newVaultPassword.length < 6) {
      throw new BadRequestException('New personal folder password must be at least 6 characters');
    }
    const records = this.readVaultRecords();
    const rec = records.find((r) => r.userId === userId);
    if (!rec) {
      return this.enableVaultForUser(userId, username, newVaultPassword);
    }

    let dek: Buffer | undefined;
    if (currentVaultPassword) {
      dek = this.unwrapDekWithPassword(rec, currentVaultPassword);
    } else {
      dek = this.tryResolveDek(userId);
    }
    if (!dek) {
      throw new UnauthorizedException('Enter your current personal folder password to re-wrap your vault key');
    }

    const wrapped = this.wrapDekWithPassword(dek, newVaultPassword);
    Object.assign(rec, wrapped, {
      username,
      ownerFolder: UserVaultService.ownerFolderForUsername(username, userId),
      updatedAt: new Date().toISOString(),
    });
    this.writeVaultRecords(records);
    this.writeUserVaultKeyFile(rec);
    this.cacheDek(userId, dek);
    return rec;
  }

  getDek(userId: string): Buffer {
    const dek = this.tryResolveDek(userId);
    if (!dek) {
      throw new ServiceUnavailableException(
        'Personal folder vault key is locked on this appliance — sign in with your password to unlock your files',
      );
    }
    return dek;
  }

  encryptFileSync(userId: string, sourcePlainPath: string, destVaultPath: string): { plaintextSize: number; encryptedSize: number } {
    const dek = this.getDek(userId);
    const rec = this.getVaultRecord(userId);
    const chunkSize = rec?.chunkSize ?? DEFAULT_CHUNK_SIZE;
    const plaintextSize = statSync(sourcePlainPath).size;
    mkdirSync(dirname(destVaultPath), { recursive: true });
    const tmpPath = `${destVaultPath}.${crypto.randomUUID()}.tmp`;

    let srcFd: number | undefined;
    let dstFd: number | undefined;
    try {
      srcFd = openSync(sourcePlainPath, 'r');
      dstFd = openSync(tmpPath, 'w', 0o600);

      const header = Buffer.alloc(VAULT_HEADER_SIZE);
      VAULT_MAGIC.copy(header, 0);
      header.writeUInt32BE(chunkSize, 8);
      header.writeBigUInt64BE(BigInt(plaintextSize), 12);
      writeSync(dstFd, header);

      const plainBuf = Buffer.allocUnsafe(Math.min(chunkSize, Math.max(1, plaintextSize)));
      let remaining = plaintextSize;
      let chunkIndex = 0;

      if (plaintextSize === 0) {
        this.writeEncryptedChunk(dstFd, dek, 0, Buffer.alloc(0));
      } else {
        while (remaining > 0) {
          const toRead = Math.min(chunkSize, remaining);
          const bytesRead = this.readExact(srcFd, plainBuf, toRead);
          const slice = plainBuf.subarray(0, bytesRead);
          this.writeEncryptedChunk(dstFd, dek, chunkIndex, slice);
          remaining -= bytesRead;
          chunkIndex += 1;
        }
      }

      fsyncSync(dstFd);
      closeSync(dstFd);
      dstFd = undefined;
      closeSync(srcFd);
      srcFd = undefined;

      renameSync(tmpPath, destVaultPath);
      fsyncPath(destVaultPath);
      fsyncPath(dirname(destVaultPath));
      return { plaintextSize, encryptedSize: statSync(destVaultPath).size };
    } catch (error) {
      if (dstFd !== undefined) { try { closeSync(dstFd); } catch {} }
      if (srcFd !== undefined) { try { closeSync(srcFd); } catch {} }
      try { rmSync(tmpPath, { force: true }); } catch {}
      throw error;
    }
  }

  decryptFileToPathSync(userId: string, vaultPath: string, destPlainPath: string): { plaintextSize: number; sha256: string } {
    const dek = this.getDek(userId);
    const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
    mkdirSync(dirname(destPlainPath), { recursive: true });
    const tmpPath = `${destPlainPath}.${crypto.randomUUID()}.tmp`;
    const hash = createHash('sha256');

    let srcFd: number | undefined;
    let dstFd: number | undefined;
    try {
      srcFd = openSync(vaultPath, 'r');
      dstFd = openSync(tmpPath, 'w', 0o600);
      const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);

      for (let i = 0; i < totalChunks; i += 1) {
        const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
        const plain = this.readAndDecryptChunk(srcFd, dek, i, chunkSize, plainLen);
        if (plain.length > 0) {
          writeSync(dstFd, plain);
          hash.update(plain);
        }
      }

      fsyncSync(dstFd);
      closeSync(dstFd);
      dstFd = undefined;
      closeSync(srcFd);
      srcFd = undefined;

      renameSync(tmpPath, destPlainPath);
      fsyncPath(destPlainPath);
      fsyncPath(dirname(destPlainPath));
      return { plaintextSize, sha256: hash.digest('hex') };
    } catch (error) {
      if (dstFd !== undefined) { try { closeSync(dstFd); } catch {} }
      if (srcFd !== undefined) { try { closeSync(srcFd); } catch {} }
      try { rmSync(tmpPath, { force: true }); } catch {}
      throw error;
    }
  }

  readPlaintextSize(vaultPath: string): number {
    return this.readHeader(vaultPath).plaintextSize;
  }

  readDecryptedBuffer(userId: string, vaultPath: string): Buffer {
    const dek = this.getDek(userId);
    const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
    const fd = openSync(vaultPath, 'r');
    try {
      const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
      const parts: Buffer[] = [];
      for (let i = 0; i < totalChunks; i += 1) {
        const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
        parts.push(this.readAndDecryptChunk(fd, dek, i, chunkSize, plainLen));
      }
      return Buffer.concat(parts, plaintextSize);
    } finally {
      try { closeSync(fd); } catch {}
    }
  }

  verifyEncryptedFileAndHash(userId: string, vaultPath: string): { ok: boolean; sha256?: string; error?: string } {
    let fd: number | undefined;
    try {
      const dek = this.getDek(userId);
      const { chunkSize, plaintextSize } = this.readHeader(vaultPath);
      const diskSize = statSync(vaultPath).size;
      const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
      const expectedDiskSize = VAULT_HEADER_SIZE + totalChunks * (CHUNK_IV_SIZE + CHUNK_TAG_SIZE) + plaintextSize;
      if (diskSize !== expectedDiskSize) {
        return { ok: false, error: `Encrypted size mismatch (expected ${expectedDiskSize}, found ${diskSize})` };
      }
      fd = openSync(vaultPath, 'r');
      const hash = createHash('sha256');
      for (let i = 0; i < totalChunks; i += 1) {
        const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
        const plain = this.readAndDecryptChunk(fd, dek, i, chunkSize, plainLen);
        hash.update(plain);
      }
      return { ok: true, sha256: hash.digest('hex') };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Vault authentication failed' };
    } finally {
      if (fd !== undefined) { try { closeSync(fd); } catch {} }
    }
  }

  createDecryptedReadStream(userId: string, vaultPath: string, rangeStart?: number, rangeEnd?: number): Readable {
    const dek = this.getDek(userId);
    const { chunkSize, plaintextSize } = this.readHeader(vaultPath);

    if (plaintextSize === 0) {
      // Authenticate the empty chunk immediately so tampered empty files still fail
      const fd = openSync(vaultPath, 'r');
      try {
        this.readAndDecryptChunk(fd, dek, 0, chunkSize, 0);
      } finally {
        try { closeSync(fd); } catch {}
      }
      return Readable.from([]);
    }

    const start = Math.max(0, rangeStart ?? 0);
    const end = Math.min(plaintextSize - 1, rangeEnd ?? (plaintextSize - 1));
    if (start > end || start >= plaintextSize) {
      return Readable.from([]);
    }

    let fd: number | undefined = openSync(vaultPath, 'r');
    let currentChunk = Math.floor(start / chunkSize);
    const lastChunk = Math.floor(end / chunkSize);
    const readAndDecrypt = this.readAndDecryptChunk.bind(this);

    const closeHandle = () => {
      if (fd !== undefined) {
        try { closeSync(fd); } catch {}
        fd = undefined;
      }
    };

    return new Readable({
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
        } catch (error) {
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

  /**
   * Pure offline verification helper (uses ONLY MYNAS_VAULT_KEY.json + encrypted bytes + user password).
   */
  static decryptBufferOffline(keyFile: UserVaultKeyFile, encryptedBytes: Buffer, password: string): Buffer {
    const salt = Buffer.from(keyFile.saltBase64, 'base64');
    const kek = pbkdf2Sync(password, salt, keyFile.iterations, 32, 'sha256');
    const unwrap = createDecipheriv('aes-256-gcm', kek, Buffer.from(keyFile.ivBase64, 'base64'));
    unwrap.setAuthTag(Buffer.from(keyFile.tagBase64, 'base64'));
    const dek = Buffer.concat([unwrap.update(Buffer.from(keyFile.wrappedDekBase64, 'base64')), unwrap.final()]);

    if (encryptedBytes.length < VAULT_HEADER_SIZE || !encryptedBytes.subarray(0, 8).equals(VAULT_MAGIC)) {
      throw new Error('Invalid MYNASV01 header');
    }
    const chunkSize = encryptedBytes.readUInt32BE(8);
    const plaintextSize = Number(encryptedBytes.readBigUInt64BE(12));
    const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);
    const parts: Buffer[] = [];
    let offset = VAULT_HEADER_SIZE;

    for (let i = 0; i < totalChunks; i += 1) {
      const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
      const iv = encryptedBytes.subarray(offset, offset + CHUNK_IV_SIZE);
      const tag = encryptedBytes.subarray(offset + CHUNK_IV_SIZE, offset + CHUNK_IV_SIZE + CHUNK_TAG_SIZE);
      const ct = encryptedBytes.subarray(offset + CHUNK_IV_SIZE + CHUNK_TAG_SIZE, offset + CHUNK_IV_SIZE + CHUNK_TAG_SIZE + plainLen);
      offset += CHUNK_IV_SIZE + CHUNK_TAG_SIZE + plainLen;

      const dec = createDecipheriv('aes-256-gcm', dek, iv);
      dec.setAAD(buildChunkAad(i));
      dec.setAuthTag(tag);
      parts.push(Buffer.concat([dec.update(ct), dec.final()]));
    }
    return Buffer.concat(parts, plaintextSize);
  }

  private writeEncryptedChunk(dstFd: number, dek: Buffer, chunkIndex: number, plain: Buffer) {
    const iv = randomBytes(CHUNK_IV_SIZE);
    const cipher = createCipheriv('aes-256-gcm', dek, iv);
    cipher.setAAD(buildChunkAad(chunkIndex));
    const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    writeSync(dstFd, iv);
    writeSync(dstFd, tag);
    if (ct.length > 0) writeSync(dstFd, ct);
  }

  private readAndDecryptChunk(fd: number, dek: Buffer, chunkIndex: number, chunkSize: number, plainLen: number): Buffer {
    const diskOffset = VAULT_HEADER_SIZE + chunkIndex * (CHUNK_IV_SIZE + CHUNK_TAG_SIZE + chunkSize);
    const diskLen = CHUNK_IV_SIZE + CHUNK_TAG_SIZE + plainLen;
    const raw = Buffer.allocUnsafe(diskLen);
    this.readExactAt(fd, raw, diskLen, diskOffset);
    const iv = raw.subarray(0, CHUNK_IV_SIZE);
    const tag = raw.subarray(CHUNK_IV_SIZE, CHUNK_IV_SIZE + CHUNK_TAG_SIZE);
    const ct = raw.subarray(CHUNK_IV_SIZE + CHUNK_TAG_SIZE);

    const decipher = createDecipheriv('aes-256-gcm', dek, iv);
    decipher.setAAD(buildChunkAad(chunkIndex));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  }

  private readHeader(vaultPath: string): { chunkSize: number; plaintextSize: number } {
    const fd = openSync(vaultPath, 'r');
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
    } finally {
      try { closeSync(fd); } catch {}
    }
  }

  private readExact(fd: number, buf: Buffer, length: number): number {
    let total = 0;
    while (total < length) {
      const n = readSync(fd, buf, total, length - total, null);
      if (n <= 0) break;
      total += n;
    }
    return total;
  }

  private readExactAt(fd: number, buf: Buffer, length: number, position: number) {
    let total = 0;
    while (total < length) {
      const n = readSync(fd, buf, total, length - total, position + total);
      if (n <= 0) throw new Error('Unexpected end of encrypted vault file');
      total += n;
    }
  }

  private wrapDekWithPassword(dek: Buffer, password: string) {
    const salt = randomBytes(16);
    const kek = pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 32, 'sha256');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', kek, iv);
    const wrappedDek = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      saltBase64: salt.toString('base64'),
      ivBase64: iv.toString('base64'),
      tagBase64: tag.toString('base64'),
      wrappedDekBase64: wrappedDek.toString('base64'),
    };
  }

  private unwrapDekWithPassword(rec: UserVaultKeyFile, password: string): Buffer {
    try {
      const salt = Buffer.from(rec.saltBase64, 'base64');
      const kek = pbkdf2Sync(password, salt, rec.iterations, 32, 'sha256');
      const decipher = createDecipheriv('aes-256-gcm', kek, Buffer.from(rec.ivBase64, 'base64'));
      decipher.setAuthTag(Buffer.from(rec.tagBase64, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(rec.wrappedDekBase64, 'base64')), decipher.final()]);
    } catch {
      throw new UnauthorizedException('Incorrect personal folder password');
    }
  }

  private writeUserVaultKeyFile(rec: StoredUserVaultRecord) {
    const folder = join(this.filesRoot, rec.ownerFolder);
    mkdirSync(folder, { recursive: true });
    const keyFile: UserVaultKeyFile = {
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
    durableWriteJson(join(folder, VAULT_KEY_FILENAME), keyFile, 0o644);
  }

  private readDiskVaultKeyFallback(userId: string, username: string): StoredUserVaultRecord | undefined {
    const keyPath = this.vaultKeyDiskPath(username, userId);
    if (!existsSync(keyPath)) return undefined;
    try {
      const parsed = JSON.parse(readFileSync(keyPath, 'utf8')) as UserVaultKeyFile;
      if (parsed.schemaVersion !== 1 || !parsed.wrappedDekBase64) return undefined;
      return {
        ...parsed,
        userId,
        enabled: true,
        createdAt: parsed.updatedAt,
      };
    } catch {
      return undefined;
    }
  }

  private canResolveDek(userId: string): boolean {
    return Boolean(this.tryResolveDek(userId));
  }

  private tryResolveDek(userId: string): Buffer | undefined {
    const cached = this.dekCache.get(userId);
    if (cached) return cached;
    const wraps = this.readApplianceWraps();
    const wrap = wraps.find((w) => w.userId === userId);
    if (!wrap) return undefined;
    try {
      const masterKey = this.deriveApplianceMasterKey();
      const decipher = createDecipheriv('aes-256-gcm', masterKey, Buffer.from(wrap.ivBase64, 'base64'));
      decipher.setAuthTag(Buffer.from(wrap.tagBase64, 'base64'));
      const dek = Buffer.concat([
        decipher.update(Buffer.from(wrap.wrappedDekBase64, 'base64')),
        decipher.final(),
      ]);
      this.dekCache.set(userId, dek);
      return dek;
    } catch {
      return undefined;
    }
  }

  private cacheDek(userId: string, dek: Buffer) {
    this.dekCache.set(userId, Buffer.from(dek));
    try {
      const masterKey = this.deriveApplianceMasterKey();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
      const wrapped = Buffer.concat([cipher.update(dek), cipher.final()]);
      const tag = cipher.getAuthTag();
      const existing = this.readApplianceWraps().filter((w) => w.userId !== userId);
      const entry: ApplianceKeyWrap = {
        userId,
        ivBase64: iv.toString('base64'),
        tagBase64: tag.toString('base64'),
        wrappedDekBase64: wrapped.toString('base64'),
        updatedAt: new Date().toISOString(),
      };
      durableWriteJson(this.applianceKeysPath, [entry, ...existing], 0o600);
    } catch {
      // In-memory cache remains active even if Pi local mirror path is read-only
    }
  }

  private deriveApplianceMasterKey(): Buffer {
    const raw = process.env.MYNAS_STORAGE_MASTER_KEY?.trim() || process.env.JWT_SECRET?.trim();
    if (!raw) {
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException('MYNAS_STORAGE_MASTER_KEY must be configured in production');
      }
      return createHash('sha256').update('mynas-user-vault-v1:dev-only', 'utf8').digest();
    }
    return createHash('sha256').update(`mynas-user-vault-v1:${raw}`, 'utf8').digest();
  }

  hasIdsPin(userId: string): boolean {
    return this.readPins().some((p) => p.userId === userId);
  }

  getIdsPinStatus(userId: string) {
    const state = this.pinAttempts.get(userId);
    const lockedUntil = state && state.lockUntilMs > Date.now() ? new Date(state.lockUntilMs).toISOString() : null;
    return {
      configured: this.hasIdsPin(userId),
      lockedOut: Boolean(lockedUntil),
      lockedUntil,
      failedAttempts: state?.count ?? 0,
    };
  }

  setIdsPin(userId: string, pin: string, currentPin?: string, bypassCurrentCheck = false) {
    const clean = (pin ?? '').trim();
    if (!/^\d{4,6}$/.test(clean)) {
      throw new BadRequestException('Private IDs Vault PIN must be 4 to 6 digits');
    }
    if (this.hasIdsPin(userId) && !bypassCurrentCheck) {
      if (!currentPin) {
        throw new UnauthorizedException('Enter your current PIN to change it, or use Forgot PIN recovery');
      }
      if (!this.verifyIdsPin(userId, currentPin)) {
        throw new UnauthorizedException('Current Private IDs Vault PIN is incorrect');
      }
    }
    const salt = randomBytes(16).toString('hex');
    const hash = pbkdf2Sync(clean, salt, 60_000, 32, 'sha256').toString('hex');
    const next = this.readPins().filter((p) => p.userId !== userId);
    next.push({ userId, salt, hash, updatedAt: new Date().toISOString() });
    durableWriteJson(this.pinsPath, next, 0o600);
    this.pinAttempts.delete(userId);
    return { configured: true };
  }

  verifyIdsPin(userId: string, pin: string): boolean {
    const state = this.pinAttempts.get(userId);
    if (state && state.lockUntilMs > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((state.lockUntilMs - Date.now()) / 60_000));
      throw new HttpException(
        `Too many incorrect PIN attempts. Try again in ${minsLeft} minute(s) or use Forgot PIN recovery.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const rec = this.readPins().find((p) => p.userId === userId);
    if (!rec) return false;
    const candidate = Buffer.from(pbkdf2Sync((pin ?? '').trim(), rec.salt, 60_000, 32, 'sha256').toString('hex'), 'hex');
    const expected = Buffer.from(rec.hash, 'hex');
    const ok = candidate.length === expected.length && timingSafeEqual(candidate, expected);
    if (ok) {
      this.pinAttempts.delete(userId);
      return true;
    }
    const wasExpiredLock = Boolean(state && state.lockUntilMs > 0 && state.lockUntilMs <= Date.now());
    const nextCount = (wasExpiredLock ? 0 : (state?.count ?? 0)) + 1;
    const lockUntilMs = nextCount >= 5 ? Date.now() + 5 * 60_000 : 0;
    this.pinAttempts.set(userId, { count: nextCount, lockUntilMs });
    if (lockUntilMs > 0) {
      throw new HttpException(
        'Too many incorrect PIN attempts (5/5). Vault PIN locked for 5 minutes — use Forgot PIN recovery if needed.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return false;
  }

  private readPins(): Array<{ userId: string; salt: string; hash: string; updatedAt: string }> {
    if (!existsSync(this.pinsPath)) return [];
    try {
      return JSON.parse(readFileSync(this.pinsPath, 'utf8')) as Array<{ userId: string; salt: string; hash: string; updatedAt: string }>;
    } catch {
      return [];
    }
  }

  private readVaultRecords(): StoredUserVaultRecord[] {
    if (!existsSync(this.vaultsIndexPath)) return [];
    try {
      return JSON.parse(readFileSync(this.vaultsIndexPath, 'utf8')) as StoredUserVaultRecord[];
    } catch {
      return [];
    }
  }

  private writeVaultRecords(records: StoredUserVaultRecord[]) {
    durableWriteJson(this.vaultsIndexPath, records, 0o600);
  }

  private readApplianceWraps(): ApplianceKeyWrap[] {
    if (!existsSync(this.applianceKeysPath)) return [];
    try {
      return JSON.parse(readFileSync(this.applianceKeysPath, 'utf8')) as ApplianceKeyWrap[];
    } catch {
      return [];
    }
  }
}
