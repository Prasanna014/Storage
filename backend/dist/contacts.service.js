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
var ContactsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ContactsService = void 0;
const common_1 = require("@nestjs/common");
const fs_1 = require("fs");
const path_1 = require("path");
const durable_fs_1 = require("./durable-fs");
const user_vault_service_1 = require("./user-vault.service");
let ContactsService = ContactsService_1 = class ContactsService {
    userVault;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    contactsDir = (0, path_1.join)(this.systemRoot, 'contacts-backups');
    filesRoot = (0, path_1.join)(this.root, 'files');
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    constructor(userVault) {
        this.userVault = userVault;
        (0, fs_1.mkdirSync)(this.contactsDir, { recursive: true, mode: 0o700 });
    }
    summary(user) {
        const store = this.readStore(user.id);
        return {
            totalContacts: store?.contacts.length ?? 0,
            lastBackedUpAt: store?.updatedAt ?? null,
            deviceName: store?.deviceName ?? null,
            snapshotCount: store?.snapshotCount ?? 0,
            readyForNewPhone: Boolean(store && store.contacts.length > 0),
        };
    }
    list(user, query) {
        const store = this.readStore(user.id);
        if (!store)
            return { updatedAt: null, deviceName: null, contacts: [] };
        const q = query?.trim().toLowerCase();
        const contacts = q
            ? store.contacts.filter((c) => c.name.toLowerCase().includes(q)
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
    backupContacts(user, input) {
        let incoming = [];
        if (input.vcfContent?.trim()) {
            incoming = ContactsService_1.parseVcf(input.vcfContent);
        }
        else if (Array.isArray(input.contacts)) {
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
            throw new common_1.BadRequestException('Provide at least one contact or a valid .vcf vCard file');
        }
        const existing = this.readStore(user.id);
        const merged = input.mergeExisting && existing
            ? ContactsService_1.deduplicateContacts([...existing.contacts, ...incoming])
            : ContactsService_1.deduplicateContacts(incoming);
        const now = new Date().toISOString();
        const nextStore = {
            schemaVersion: 1,
            userId: user.id,
            username: user.username,
            deviceName: input.deviceName?.trim().slice(0, 80) || 'Phone',
            updatedAt: now,
            snapshotCount: (existing?.snapshotCount ?? 0) + 1,
            contacts: merged,
        };
        (0, durable_fs_1.durableWriteJson)(this.storePath(user.id), nextStore, 0o600);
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
    exportVcf(user) {
        const store = this.readStore(user.id);
        if (!store || !store.contacts.length) {
            throw new common_1.NotFoundException('No backed-up contacts found yet. Back up contacts from your phone or upload a .vcf file first.');
        }
        this.audit('contacts.exported_vcf', user.id, '*', `count=${store.contacts.length}`);
        return {
            filename: `MyNAS-Contacts-${user.username}.vcf`,
            vcf: ContactsService_1.buildVcf(store.contacts),
            count: store.contacts.length,
        };
    }
    static deduplicateContacts(list) {
        const map = new Map();
        for (const c of list) {
            const normalizedPhones = c.phones.map((p) => p.replace(/[\s()-]/g, ''));
            const key = `${c.name.toLowerCase()}|${normalizedPhones[0] || c.emails[0] || c.id}`;
            const prev = map.get(key);
            if (!prev) {
                map.set(key, { ...c, name: c.name || c.phones[0] || c.emails[0] || 'Unnamed Contact' });
            }
            else {
                prev.phones = [...new Set([...prev.phones, ...c.phones])];
                prev.emails = [...new Set([...prev.emails, ...c.emails])];
                if (!prev.organization && c.organization)
                    prev.organization = c.organization;
                if (!prev.note && c.note)
                    prev.note = c.note;
            }
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    }
    static buildVcf(contacts) {
        const escapeV = (s) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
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
            if (c.organization)
                lines.push(`ORG:${escapeV(c.organization)}`);
            if (c.note)
                lines.push(`NOTE:${escapeV(c.note)}`);
            lines.push('END:VCARD');
            return lines.join('\r\n');
        }).join('\r\n') + '\r\n';
    }
    static parseVcf(raw) {
        const unfolded = raw.replace(/\r?\n[ \t]/g, '');
        const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
        const out = [];
        for (const block of cards) {
            const body = block.split(/END:VCARD/i)[0] || '';
            let fn = '';
            let nFallback = '';
            const phones = [];
            const emails = [];
            let org = '';
            let note = '';
            for (const line of body.split(/\r?\n/)) {
                const idx = line.indexOf(':');
                if (idx <= 0)
                    continue;
                const prop = line.slice(0, idx).toUpperCase();
                const val = line.slice(idx + 1).trim().replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
                if (!val)
                    continue;
                if (prop === 'FN' || prop.startsWith('FN;'))
                    fn = val;
                else if ((prop === 'N' || prop.startsWith('N;')) && !nFallback) {
                    const parts = val.split(';').map((s) => s.trim()).filter(Boolean);
                    nFallback = parts.length >= 2 ? `${parts[1]} ${parts[0]}`.trim() : parts.join(' ');
                }
                else if (prop === 'TEL' || prop.startsWith('TEL;'))
                    phones.push(val);
                else if (prop === 'EMAIL' || prop.startsWith('EMAIL;'))
                    emails.push(val.toLowerCase());
                else if (prop === 'ORG' || prop.startsWith('ORG;'))
                    org = val.replace(/;/g, ' ').trim();
                else if (prop === 'NOTE' || prop.startsWith('NOTE;'))
                    note = val;
            }
            const name = (fn || nFallback || phones[0] || emails[0] || '').trim();
            if (!name && !phones.length && !emails.length)
                continue;
            out.push({
                id: crypto.randomUUID(),
                name: name.slice(0, 140),
                phones: [...new Set(phones)].slice(0, 12),
                emails: [...new Set(emails)].slice(0, 12),
                ...(org ? { organization: org.slice(0, 120) } : {}),
                ...(note ? { note: note.slice(0, 300) } : {}),
            });
        }
        return ContactsService_1.deduplicateContacts(out);
    }
    writePortableVcfCopy(user, store) {
        try {
            const ownerFolder = user_vault_service_1.UserVaultService.ownerFolderForUsername(user.username, user.id);
            const targetDir = (0, path_1.join)(this.filesRoot, ownerFolder, 'Phone Backups', 'Contacts');
            const vcfText = ContactsService_1.buildVcf(store.contacts);
            if (this.userVault?.isVaultEnabled(user.id)) {
                const tmpPlain = (0, path_1.join)(this.contactsDir, `${user.id}.vcf.tmp`);
                (0, durable_fs_1.durableWriteText)(tmpPlain, vcfText, 0o600);
                this.userVault.encryptFileSync(user.id, tmpPlain, (0, path_1.join)(targetDir, 'contacts-latest.vcf.mynasvault'));
            }
            else {
                (0, durable_fs_1.durableWriteText)((0, path_1.join)(targetDir, 'contacts-latest.vcf'), vcfText, 0o600);
            }
        }
        catch {
        }
    }
    storePath(userId) {
        return (0, path_1.join)(this.contactsDir, `${userId}.json`);
    }
    readStore(userId) {
        const p = this.storePath(userId);
        if (!(0, fs_1.existsSync)(p))
            return null;
        try {
            return JSON.parse((0, fs_1.readFileSync)(p, 'utf8'));
        }
        catch {
            return null;
        }
    }
    audit(event, userId, target, detail) {
        try {
            (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId, fileId: target, name: detail, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
};
exports.ContactsService = ContactsService;
exports.ContactsService = ContactsService = ContactsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [user_vault_service_1.UserVaultService])
], ContactsService);
//# sourceMappingURL=contacts.service.js.map