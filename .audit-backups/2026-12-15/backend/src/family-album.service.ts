import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthenticatedUser, Role } from './auth.types';
import { durableWriteJson } from './durable-fs';

export interface FamilyAlbumEntry {
  fileId: string;
  ownerId: string;
  ownerName: string;
  caption?: string;
  addedAt: string;
}

@Injectable()
export class FamilyAlbumService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly albumPath = join(this.systemRoot, 'family-album.json');
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');

  constructor() {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.albumPath)) {
      durableWriteJson(this.albumPath, [], 0o600);
    }
  }

  listEntries(): FamilyAlbumEntry[] {
    if (!existsSync(this.albumPath)) return [];
    try {
      return JSON.parse(readFileSync(this.albumPath, 'utf8')) as FamilyAlbumEntry[];
    } catch {
      return [];
    }
  }

  isInFamilyAlbum(fileId: string): boolean {
    return this.listEntries().some((e) => e.fileId === fileId);
  }

  canReadViaFamilyAlbum(user: AuthenticatedUser, fileId: string): boolean {
    if (user.role !== Role.ADMIN && user.role !== Role.FAMILY_USER) return false;
    return this.isInFamilyAlbum(fileId);
  }

  addEntry(user: AuthenticatedUser, fileId: string, caption?: string) {
    if (user.role !== Role.ADMIN && user.role !== Role.FAMILY_USER) {
      throw new ForbiddenException('Only permanent family members can add items to the Family Shared Album');
    }
    const entries = this.listEntries();
    const existing = entries.find((e) => e.fileId === fileId);
    const cleanCaption = caption?.trim().slice(0, 200) || undefined;
    if (existing) {
      if (existing.ownerId !== user.id) throw new BadRequestException('This item is already in the Family Album');
      existing.caption = cleanCaption ?? existing.caption;
      durableWriteJson(this.albumPath, entries, 0o600);
      return existing;
    }
    const entry: FamilyAlbumEntry = {
      fileId,
      ownerId: user.id,
      ownerName: user.displayName,
      ...(cleanCaption ? { caption: cleanCaption } : {}),
      addedAt: new Date().toISOString(),
    };
    durableWriteJson(this.albumPath, [entry, ...entries], 0o600);
    this.audit('family_album.added', user.id, fileId, cleanCaption || 'shared');
    return entry;
  }

  removeEntry(user: AuthenticatedUser, fileId: string) {
    const entries = this.listEntries();
    const target = entries.find((e) => e.fileId === fileId);
    if (!target) throw new NotFoundException('Item is not in the Family Album');
    if (target.ownerId !== user.id && user.role !== Role.ADMIN) {
      throw new ForbiddenException('Only the owner or Family Admin can remove this item from the Family Album');
    }
    durableWriteJson(this.albumPath, entries.filter((e) => e.fileId !== fileId), 0o600);
    this.audit('family_album.removed', user.id, fileId, 'removed');
  }

  private audit(event: string, userId: string, fileId: string, detail: string) {
    try {
      writeFileSync(
        this.auditPath,
        `${JSON.stringify({ event, userId, fileId, name: detail, at: new Date().toISOString() })}\n`,
        { mode: 0o600, flag: 'a' },
      );
    } catch {
      // Non-fatal
    }
  }
}
