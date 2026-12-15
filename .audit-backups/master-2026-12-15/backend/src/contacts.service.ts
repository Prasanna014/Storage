import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthenticatedUser } from './auth.types';
import { durableWriteJson, durableWriteText } from './durable-fs';
import { UserVaultService } from './user-vault.service';

export interface BackedUpContact {
  id: string;
  name: string;
  phones: string[];
  emails: string[];
  organization?: string;
  note?: string;
}

export interface UserContactsBackupStore {
  schemaVersion: 1;
  userId: string;
  username: string;
  deviceName: string;
  updatedAt: string;
  snapshotCount: number;
  contacts: BackedUpContact[];
}

@Injectable()
export class ContactsService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly contactsDir = join(this.systemRoot, 'contacts-backups');
  private readonly filesRoot = join(this.root, 'files');
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');

  constructor(@Optional() private readonly userVault?: UserVaultService) {
    mkdirSync(this.contactsDir, { recursive: true, mode: 0o700 });
  }

  summary(user: AuthenticatedUser) {
    const store = this.readStore(user.id);
    return {
      totalContacts: store?.contacts.length ?? 0,
      lastBackedUpAt: store?.updatedAt ?? null,
      deviceName: store?.deviceName ?? null,
      snapshotCount: store?.snapshotCount ?? 0,
      readyForNewPhone: Boolean(store && store.contacts.length > 0),
    };
  }

  list(user: AuthenticatedUser, query?: string) {
    const store = this.readStore(user.id);
    if (!store) return { updatedAt: null, deviceName: null, contacts: [] as BackedUpContact[] };
    const q = query?.trim().toLowerCase();
    const contacts = q
      ? store.contacts.filter((c) =>
          c.name.toLowerCase().includes(q)
          || c.phones.some((p) => p.toLowerCase().includes(q))
          || c.emails.some((e) => e.toLowerCase().includes(q))
          || (c.organization || '').toLowerCase().includes(q))
      : store.contacts;
    return {
      updatedAt: store.updatedAt,
      deviceName: store.deviceName,
      contacts,
    };
  }

  backupContacts(
    user: AuthenticatedUser,
    input: {
      deviceName?: string;
      contacts?: Array<{ name: string; phones?: string[]; emails?: string[]; organization?: string; note?: string }>;
      vcfContent?: string;
      mergeExisting?: boolean;
    },
  ) {
    let incoming: BackedUpContact[] = [];
    if (input.vcfContent?.trim()) {
      incoming = ContactsService.parseVcf(input.vcfContent);
    } else if (Array.isArray(input.contacts)) {
      incoming = input.contacts
        .map((c) => ({
          id: crypto.randomUUID(),
          name: (c.name || '').trim().slice(0, 140),
          phones: [...new Set((c.phones ?? []).map((p) => String(p).trim()).filter(Boolean))].slice(0, 12),
          emails: [...new Set((c.emails ?? []).map((e) => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 12),
          ...(c.organization?.trim() ? { organization: c.organization.trim().slice(0, 120) } : {}),
          ...(c.note?.trim() ? { note: c.note.trim().slice(0, 300) } : {}),
        }))
        .filter((c) => c.name || c.phones.length > 0 || c.emails.length > 0);
    }

    if (!incoming.length) {
      throw new BadRequestException('Provide at least one contact or a valid .vcf vCard file');
    }

    const existing = this.readStore(user.id);
    const merged = input.mergeExisting && existing
      ? ContactsService.deduplicateContacts([...existing.contacts, ...incoming])
      : ContactsService.deduplicateContacts(incoming);

    const now = new Date().toISOString();
    const nextStore: UserContactsBackupStore = {
      schemaVersion: 1,
      userId: user.id,
      username: user.username,
      deviceName: input.deviceName?.trim().slice(0, 80) || 'Phone',
      updatedAt: now,
      snapshotCount: (existing?.snapshotCount ?? 0) + 1,
      contacts: merged,
    };

    durableWriteJson(this.storePath(user.id), nextStore, 0o600);
    this.writePortableVcfCopy(user, nextStore);
    this.audit('contacts.backed_up', user.id, nextStore.deviceName, `count=${merged.length}`);

    return {
      totalContacts: merged.length,
      deviceName: nextStore.deviceName,
      lastBackedUpAt: now,
      snapshotCount: nextStore.snapshotCount,
      readyForNewPhone: true,
    };
  }

  exportVcf(user: AuthenticatedUser): { filename: string; vcf: string; count: number } {
    const store = this.readStore(user.id);
    if (!store || !store.contacts.length) {
      throw new NotFoundException('No backed-up contacts found yet. Back up contacts from your phone or upload a .vcf file first.');
    }
    this.audit('contacts.exported_vcf', user.id, '*', `count=${store.contacts.length}`);
    return {
      filename: `MyNAS-Contacts-${user.username}.vcf`,
      vcf: ContactsService.buildVcf(store.contacts),
      count: store.contacts.length,
    };
  }

  static deduplicateContacts(list: BackedUpContact[]): BackedUpContact[] {
    const map = new Map<string, BackedUpContact>();
    for (const c of list) {
      const normalizedPhones = c.phones.map((p) => p.replace(/[\s()-]/g, ''));
      const key = `${c.name.toLowerCase()}|${normalizedPhones[0] || c.emails[0] || c.id}`;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, { ...c, name: c.name || c.phones[0] || c.emails[0] || 'Unnamed Contact' });
      } else {
        prev.phones = [...new Set([...prev.phones, ...c.phones])];
        prev.emails = [...new Set([...prev.emails, ...c.emails])];
        if (!prev.organization && c.organization) prev.organization = c.organization;
        if (!prev.note && c.note) prev.note = c.note;
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  static buildVcf(contacts: BackedUpContact[]): string {
    const escapeV = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
    return contacts.map((c) => {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${escapeV(c.name)}`,
        `N:;${escapeV(c.name)};;;`,
      ];
      for (const phone of c.phones) {
        lines.push(`TEL;TYPE=CELL:${phone.replace(/[\r\n]/g, '')}`);
      }
      for (const email of c.emails) {
        lines.push(`EMAIL;TYPE=INTERNET:${email.replace(/[\r\n]/g, '')}`);
      }
      if (c.organization) lines.push(`ORG:${escapeV(c.organization)}`);
      if (c.note) lines.push(`NOTE:${escapeV(c.note)}`);
      lines.push('END:VCARD');
      return lines.join('\r\n');
    }).join('\r\n') + '\r\n';
  }

  static parseVcf(raw: string): BackedUpContact[] {
    // Unfold RFC 6350 folded lines (CRLF followed by space or tab)
    const unfolded = raw.replace(/\r?\n[ \t]/g, '');
    const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
    const out: BackedUpContact[] = [];

    for (const block of cards) {
      const body = block.split(/END:VCARD/i)[0] || '';
      let fn = '';
      let nFallback = '';
      const phones: string[] = [];
      const emails: string[] = [];
      let org = '';
      let note = '';

      for (const line of body.split(/\r?\n/)) {
        const idx = line.indexOf(':');
        if (idx <= 0) continue;
        const prop = line.slice(0, idx).toUpperCase();
        const val = line.slice(idx + 1).trim().replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
        if (!val) continue;
        if (prop === 'FN' || prop.startsWith('FN;')) fn = val;
        else if ((prop === 'N' || prop.startsWith('N;')) && !nFallback) {
          const parts = val.split(';').map((s) => s.trim()).filter(Boolean);
          nFallback = parts.length >= 2 ? `${parts[1]} ${parts[0]}`.trim() : parts.join(' ');
        } else if (prop === 'TEL' || prop.startsWith('TEL;')) phones.push(val);
        else if (prop === 'EMAIL' || prop.startsWith('EMAIL;')) emails.push(val.toLowerCase());
        else if (prop === 'ORG' || prop.startsWith('ORG;')) org = val.replace(/;/g, ' ').trim();
        else if (prop === 'NOTE' || prop.startsWith('NOTE;')) note = val;
      }

      const name = (fn || nFallback || phones[0] || emails[0] || '').trim();
      if (!name && !phones.length && !emails.length) continue;
      out.push({
        id: crypto.randomUUID(),
        name: name.slice(0, 140),
        phones: [...new Set(phones)].slice(0, 12),
        emails: [...new Set(emails)].slice(0, 12),
        ...(org ? { organization: org.slice(0, 120) } : {}),
        ...(note ? { note: note.slice(0, 300) } : {}),
      });
    }
    return ContactsService.deduplicateContacts(out);
  }

  private writePortableVcfCopy(user: AuthenticatedUser, store: UserContactsBackupStore) {
    try {
      const ownerFolder = UserVaultService.ownerFolderForUsername(user.username, user.id);
      const targetDir = join(this.filesRoot, ownerFolder, 'Phone Backups', 'Contacts');
      const vcfText = ContactsService.buildVcf(store.contacts);
      if (this.userVault?.isVaultEnabled(user.id)) {
        const tmpPlain = join(this.contactsDir, `${user.id}.vcf.tmp`);
        durableWriteText(tmpPlain, vcfText, 0o600);
        this.userVault.encryptFileSync(user.id, tmpPlain, join(targetDir, 'contacts-latest.vcf.mynasvault'));
      } else {
        durableWriteText(join(targetDir, 'contacts-latest.vcf'), vcfText, 0o600);
      }
    } catch {
      // Never block contacts backup if portable copy fails
    }
  }

  private storePath(userId: string) {
    return join(this.contactsDir, `${userId}.json`);
  }

  private readStore(userId: string): UserContactsBackupStore | null {
    const p = this.storePath(userId);
    if (!existsSync(p)) return null;
    try {
      return JSON.parse(readFileSync(p, 'utf8')) as UserContactsBackupStore;
    } catch {
      return null;
    }
  }

  private audit(event: string, userId: string, target: string, detail: string) {
    try {
      writeFileSync(
        this.auditPath,
        `${JSON.stringify({ event, userId, fileId: target, name: detail, at: new Date().toISOString() })}\n`,
        { mode: 0o600, flag: 'a' },
      );
    } catch {
      // Non-fatal
    }
  }
}
