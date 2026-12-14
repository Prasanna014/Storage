import {
  BadRequestException,
  ConflictException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
import { durableWriteJson } from './durable-fs';

interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  tag: string;
  savedAt: string;
  savedBy: string;
}

interface DriveLockRecord {
  schemaVersion: 1;
  enabled: boolean;
  driveLabel: string;
  passwordHash?: string;
  autoUnlockOnBoot: boolean;
  savedCredential?: EncryptedSecret;
  updatedAt: string;
  updatedBy?: string;
}

@Injectable()
export class DriveLockService implements OnModuleInit {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly lockConfigPath = join(this.systemRoot, 'drive-lock.json');
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');
  private unlockedInMemory = true;
  private unlockedAt: string | null = null;
  private unlockedBy: string | null = null;

  constructor(private readonly authService: AuthService) {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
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
      } catch {
        // Fall back to locked state if vault key changed or decryption failed
      }
    }
    this.unlockedInMemory = false;
  }

  isLocked(): boolean {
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

  async configure(
    actor: AuthenticatedUser,
    input: { driveLabel?: string; password: string; savePassword?: boolean; autoUnlockOnBoot?: boolean },
  ) {
    if (!input.password || input.password.length < 6) {
      throw new BadRequestException('Drive password must be at least 6 characters');
    }
    const existing = this.readRecord();
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const now = new Date().toISOString();
    const savePassword = Boolean(input.savePassword);
    const next: DriveLockRecord = {
      schemaVersion: 1,
      enabled: true,
      driveLabel: input.driveLabel?.trim().slice(0, 80) || existing.driveLabel || 'Seagate External HDD',
      passwordHash,
      autoUnlockOnBoot: savePassword && Boolean(input.autoUnlockOnBoot),
      ...(savePassword ? { savedCredential: this.encrypt(input.password, actor.id) } : {}),
      updatedAt: now,
      updatedBy: actor.id,
    };
    durableWriteJson(this.lockConfigPath, next, 0o600);
    this.unlockedInMemory = true;
    this.unlockedAt = now;
    this.unlockedBy = actor.username;
    this.audit('drive_lock.configured', actor.id, next.driveLabel, `saved=${savePassword};autoBoot=${next.autoUnlockOnBoot}`);
    return this.status();
  }

  async unlock(
    actor: AuthenticatedUser,
    input: { password?: string; useSaved?: boolean; savePassword?: boolean; autoUnlockOnBoot?: boolean },
  ) {
    const record = this.readRecord();
    if (!record.enabled || !record.passwordHash) {
      this.unlockedInMemory = true;
      return this.status();
    }

    let candidate = input.password;
    if (!candidate && input.useSaved) {
      if (!record.savedCredential) {
        throw new BadRequestException('No saved drive password exists in the MyNAS vault');
      }
      try {
        candidate = this.decrypt(record.savedCredential);
      } catch {
        throw new UnauthorizedException('Saved drive password could not be decrypted; enter the drive password manually');
      }
    }

    if (!candidate) {
      throw new BadRequestException('Enter the storage drive password to unlock');
    }

    const valid = await argon2.verify(record.passwordHash, candidate);
    if (!valid) {
      this.audit('drive_lock.unlock_failed', actor.id, record.driveLabel, 'denied');
      throw new UnauthorizedException('Incorrect storage drive password');
    }

    const now = new Date().toISOString();
    if (input.savePassword && input.password) {
      record.savedCredential = this.encrypt(input.password, actor.id);
      if (input.autoUnlockOnBoot !== undefined) record.autoUnlockOnBoot = input.autoUnlockOnBoot;
      record.updatedAt = now;
      record.updatedBy = actor.id;
      durableWriteJson(this.lockConfigPath, record, 0o600);
    }

    this.unlockedInMemory = true;
    this.unlockedAt = now;
    this.unlockedBy = actor.username;
    this.audit('drive_lock.unlocked', actor.id, record.driveLabel, input.useSaved ? 'vault' : 'password');
    return this.status();
  }

  lockNow(actor: AuthenticatedUser) {
    const record = this.readRecord();
    if (!record.enabled) {
      throw new ConflictException('Configure a drive password first before locking the drive');
    }
    this.unlockedInMemory = false;
    this.unlockedAt = null;
    this.unlockedBy = null;
    this.audit('drive_lock.locked', actor.id, record.driveLabel, 'manual');
    return this.status();
  }

  forgetSavedPassword(actor: AuthenticatedUser) {
    const record = this.readRecord();
    delete record.savedCredential;
    record.autoUnlockOnBoot = false;
    record.updatedAt = new Date().toISOString();
    record.updatedBy = actor.id;
    durableWriteJson(this.lockConfigPath, record, 0o600);
    this.audit('drive_lock.saved_password_cleared', actor.id, record.driveLabel, 'success');
    return this.status();
  }

  async resetPassword(
    actor: AuthenticatedUser,
    input: {
      currentDrivePassword?: string;
      adminAccountPassword?: string;
      newPassword: string;
      savePassword?: boolean;
      autoUnlockOnBoot?: boolean;
    },
  ) {
    if (!input.newPassword || input.newPassword.length < 6) {
      throw new BadRequestException('New drive password must be at least 6 characters');
    }
    const record = this.readRecord();
    let authorized = false;

    if (input.currentDrivePassword && record.passwordHash) {
      authorized = await argon2.verify(record.passwordHash, input.currentDrivePassword);
    }
    if (!authorized && input.adminAccountPassword) {
      // Verify the administrator's own MyNAS account password to allow recovery reset
      try {
        await this.authService.login(actor.username, input.adminAccountPassword, 'drive-lock-reset');
        authorized = true;
      } catch {
        authorized = false;
      }
    }

    if (!authorized) {
      this.audit('drive_lock.password_reset_failed', actor.id, record.driveLabel, 'denied');
      throw new UnauthorizedException('Provide either the current drive password or your Administrator account password');
    }

    const now = new Date().toISOString();
    const shouldSave = input.savePassword !== undefined ? input.savePassword : Boolean(record.savedCredential);
    record.enabled = true;
    record.passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });
    if (shouldSave) {
      record.savedCredential = this.encrypt(input.newPassword, actor.id);
      record.autoUnlockOnBoot = input.autoUnlockOnBoot ?? record.autoUnlockOnBoot;
    } else {
      delete record.savedCredential;
      record.autoUnlockOnBoot = false;
    }
    record.updatedAt = now;
    record.updatedBy = actor.id;
    durableWriteJson(this.lockConfigPath, record, 0o600);
    this.unlockedInMemory = true;
    this.unlockedAt = now;
    this.unlockedBy = actor.username;
    this.audit('drive_lock.password_reset', actor.id, record.driveLabel, `saved=${shouldSave}`);
    return this.status();
  }

  async disable(actor: AuthenticatedUser, input: { currentDrivePassword?: string; adminAccountPassword?: string }) {
    const record = this.readRecord();
    if (!record.enabled) return this.status();

    let authorized = false;
    if (input.currentDrivePassword && record.passwordHash) {
      authorized = await argon2.verify(record.passwordHash, input.currentDrivePassword);
    }
    if (!authorized && input.adminAccountPassword) {
      try {
        await this.authService.login(actor.username, input.adminAccountPassword, 'drive-lock-disable');
        authorized = true;
      } catch {
        authorized = false;
      }
    }
    if (!authorized) {
      throw new UnauthorizedException('Verify current drive password or Administrator password to disable drive lock');
    }

    record.enabled = false;
    delete record.passwordHash;
    delete record.savedCredential;
    record.autoUnlockOnBoot = false;
    record.updatedAt = new Date().toISOString();
    record.updatedBy = actor.id;
    durableWriteJson(this.lockConfigPath, record, 0o600);
    this.unlockedInMemory = true;
    this.audit('drive_lock.disabled', actor.id, record.driveLabel, 'success');
    return this.status();
  }

  private encrypt(secret: string, actorId: string): EncryptedSecret {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.vaultKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      savedAt: new Date().toISOString(),
      savedBy: actorId,
    };
  }

  private decrypt(enc: EncryptedSecret): string {
    const decipher = createDecipheriv('aes-256-gcm', this.vaultKey(), Buffer.from(enc.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(enc.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(enc.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  }

  private vaultKey(): Buffer {
    const master = process.env.MYNAS_STORAGE_MASTER_KEY?.trim();
    if (master) {
      const buf = Buffer.from(master, 'base64');
      if (buf.length === 32) return buf;
    }
    // Derive deterministic 32-byte key from JWT_SECRET for local dev testing when dedicated master key is unset
    const fallback = process.env.JWT_SECRET ?? 'mynas-dev-drive-vault-key';
    return createHash('sha256').update(`mynas-drive-lock-v1:${fallback}`, 'utf8').digest();
  }

  private readRecord(): DriveLockRecord {
    if (!existsSync(this.lockConfigPath)) {
      return {
        schemaVersion: 1,
        enabled: false,
        driveLabel: 'Seagate External HDD',
        autoUnlockOnBoot: false,
        updatedAt: new Date().toISOString(),
      };
    }
    try {
      return JSON.parse(readFileSync(this.lockConfigPath, 'utf8')) as DriveLockRecord;
    } catch {
      return {
        schemaVersion: 1,
        enabled: false,
        driveLabel: 'Seagate External HDD',
        autoUnlockOnBoot: false,
        updatedAt: new Date().toISOString(),
      };
    }
  }

  private audit(event: string, userId: string, driveLabel: string, result: string) {
    try {
      writeFileSync(
        this.auditPath,
        `${JSON.stringify({ event, userId, fileId: 'drive-lock', name: `${driveLabel} (${result})`, at: new Date().toISOString() })}\n`,
        { mode: 0o600, flag: 'a' },
      );
    } catch {
      // Non-fatal
    }
  }
}
