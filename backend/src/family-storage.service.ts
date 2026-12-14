import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, statfsSync } from 'fs';
import { join, resolve } from 'path';
import { ManagedUser, AuthService } from './auth.service';
import { Role } from './auth.types';
import { durableWriteJson } from './durable-fs';

interface QuotaRecord {
  userId: string;
  limitBytes: number;
  allocatedBy: string;
  updatedAt: string;
}

interface Reservation {
  id: string;
  userId: string;
  bytes: number;
  expiresAt: string;
}

interface IndexedFile { id: string; ownerId: string; size: number; relativePath?: string; }
interface TrashedFile { file: IndexedFile; }

@Injectable()
export class FamilyStorageService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly filesRoot = join(this.root, 'files');
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly quotasPath = join(this.systemRoot, 'storage-quotas.json');
  private readonly reservationsPath = join(this.systemRoot, 'storage-reservations.json');
  private readonly indexPath = join(this.root, '.mynas-index.json');
  private readonly trashPath = join(this.root, '.mynas-trash.json');

  constructor(private readonly authService: AuthService) {
    mkdirSync(this.filesRoot, { recursive: true, mode: 0o750 });
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.quotasPath)) this.writeJson(this.quotasPath, []);
    if (!existsSync(this.reservationsPath)) this.writeJson(this.reservationsPath, []);
  }

  provisionUser(user: Pick<ManagedUser, 'id'>) {
    mkdirSync(this.userRoot(user.id), { recursive: true, mode: 0o700 });
  }

  usage(userId: string) {
    this.cleanupReservations();
    const filesystem = statfsSync(this.root);
    const driveTotalBytes = filesystem.blocks * filesystem.bsize;
    const activeBytes = this.readFiles().filter((file) => file.ownerId === userId).reduce((total, file) => total + file.size, 0);
    const trashBytes = this.readTrash().filter((item) => item.file.ownerId === userId).reduce((total, item) => total + item.file.size, 0);
    const reservedBytes = this.readReservations().filter((item) => item.userId === userId).reduce((total, item) => total + item.bytes, 0);
    const quota = this.readQuotas().find((item) => item.userId === userId)?.limitBytes ?? null;
    const usedBytes = activeBytes + trashBytes;
    const remainingBytes = quota === null ? null : Math.max(0, quota - usedBytes - reservedBytes);
    const usedPercent = quota === null ? null : quota === 0 ? 100 : Math.min(100, Math.round((usedBytes / quota) * 100));
    return { userId, quotaBytes: quota, usedBytes, reservedBytes, remainingBytes, usedPercent, driveTotalBytes };
  }

  familySummary() {
    const filesystem = statfsSync(this.root);
    const totalBytes = filesystem.blocks * filesystem.bsize;
    const users = this.authService.listUsers();
    const userEntries = users.map((user) => ({ user: this.publicUser(user), usage: this.usage(user.id) }));
    const allocatedBytes = userEntries.reduce((sum, entry) => sum + (entry.usage.quotaBytes ?? 0), 0);
    const unallocatedBytes = Math.max(0, totalBytes - allocatedBytes);
    const totalUsedBytes = userEntries.reduce((sum, entry) => sum + entry.usage.usedBytes, 0);
    const allocatedMemberCount = userEntries.filter((entry) => entry.usage.quotaBytes !== null).length;
    return {
      totalBytes,
      allocatedBytes,
      unallocatedBytes,
      totalUsedBytes,
      allocatedMemberCount,
      users: userEntries,
    };
  }

  assertQuotaAvailableForNewUser(limitBytes: number) {
    if (!Number.isSafeInteger(limitBytes) || limitBytes < 0) {
      throw new BadRequestException('Quota must be a non-negative whole number of bytes');
    }
    const summary = this.familySummary();
    if (limitBytes > summary.unallocatedBytes) {
      throw new ConflictException('Requested quota exceeds remaining unallocated drive capacity');
    }
  }

  setQuota(actorId: string, userId: string, limitBytes: number) {
    if (!Number.isSafeInteger(limitBytes) || limitBytes < 0) throw new BadRequestException('Quota must be a non-negative whole number of bytes');
    this.requireUser(userId);
    const used = this.usage(userId).usedBytes;
    if (limitBytes < used) throw new ConflictException('Quota cannot be lower than current used storage');
    const quotas = this.readQuotas().filter((item) => item.userId !== userId);
    quotas.push({ userId, limitBytes, allocatedBy: actorId, updatedAt: new Date().toISOString() });
    this.assertAllocatedWithinStorage(quotas);
    this.writeJson(this.quotasPath, quotas);
    return this.usage(userId);
  }

  allocateEqual(actorId: string, userIds?: string[]) {
    const users = (userIds?.length ? userIds.map((id) => this.requireUser(id)) : this.authService.listUsers().filter((user) => user.enabled && user.role !== Role.TEMPORARY_USER));
    if (!users.length) throw new BadRequestException('Select at least one active permanent family member');
    const filesystem = statfsSync(this.root);
    const perUserBytes = Math.floor((filesystem.blocks * filesystem.bsize) / users.length);
    const replacementQuotas = users.map((user) => ({ userId: user.id, limitBytes: perUserBytes, allocatedBy: actorId, updatedAt: new Date().toISOString() }));
    for (const quota of replacementQuotas) if (quota.limitBytes < this.usage(quota.userId).usedBytes) throw new ConflictException('Equal allocation would be lower than existing user storage');
    const selectedIds = new Set(users.map((user) => user.id));
    const quotas = [...this.readQuotas().filter((quota) => !selectedIds.has(quota.userId)), ...replacementQuotas];
    this.assertAllocatedWithinStorage(quotas);
    this.writeJson(this.quotasPath, quotas);
    return this.familySummary();
  }

  reserve(userId: string, reservationId: string, bytes: number) {
    if (!Number.isSafeInteger(bytes) || bytes < 1) throw new BadRequestException('Upload reservation is invalid');
    this.cleanupReservations();
    const current = this.usage(userId);
    if (current.quotaBytes !== null && current.usedBytes + current.reservedBytes + bytes > current.quotaBytes) {
      throw new ConflictException('Storage quota exceeded');
    }
    const reservations = this.readReservations().filter((item) => item.id !== reservationId);
    reservations.push({ id: reservationId, userId, bytes, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() });
    this.writeJson(this.reservationsPath, reservations);
  }

  release(reservationId: string) {
    this.writeJson(this.reservationsPath, this.readReservations().filter((item) => item.id !== reservationId));
  }

  assertCanStore(userId: string, bytes: number) {
    const current = this.usage(userId);
    if (current.quotaBytes !== null && current.usedBytes + current.reservedBytes + bytes > current.quotaBytes) throw new ConflictException('Storage quota exceeded');
  }

  userRoot(userId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new BadRequestException('Invalid storage owner');
    return join(this.filesRoot, userId);
  }

  private assertAllocatedWithinStorage(quotas: QuotaRecord[]) {
    const filesystem = statfsSync(this.root);
    const totalAllocated = quotas.reduce((total, quota) => total + quota.limitBytes, 0);
    if (totalAllocated > filesystem.blocks * filesystem.bsize) throw new ConflictException('Combined user quotas exceed storage capacity');
  }

  private requireUser(userId: string) {
    const user = this.authService.listUsers().find((item) => item.id === userId);
    if (!user) throw new BadRequestException('User not found');
    this.provisionUser(user);
    return user;
  }

  private publicUser(user: ManagedUser) {
    return { id: user.id, username: user.username, displayName: user.displayName, role: user.role, enabled: user.enabled, expiresAt: user.expiresAt };
  }

  private cleanupReservations() {
    const now = Date.now();
    this.writeJson(this.reservationsPath, this.readReservations().filter((item) => new Date(item.expiresAt).getTime() > now));
  }

  private readFiles() { return this.readJson<IndexedFile[]>(this.indexPath, []); }
  private readTrash() { return this.readJson<TrashedFile[]>(this.trashPath, []); }
  private readQuotas() { return this.readJson<QuotaRecord[]>(this.quotasPath, []); }
  private readReservations() { return this.readJson<Reservation[]>(this.reservationsPath, []); }
  private readJson<T>(path: string, fallback: T) { return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as T : fallback; }
  private writeJson(path: string, value: unknown) { durableWriteJson(path, value, 0o600); }
}