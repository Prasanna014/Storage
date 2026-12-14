"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const nas_service_1 = require("./nas.service");
const auth_types_1 = require("./auth.types");
describe('NasService backups', () => {
    let dataRoot;
    let backupRoot;
    let service;
    const admin = { id: 'admin-id', username: 'admin', displayName: 'Admin', role: auth_types_1.Role.ADMIN };
    beforeEach(() => {
        dataRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-backup-data-'));
        backupRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-backup-target-'));
        process.env.MYNAS_DATA_ROOT = dataRoot;
        process.env.MYNAS_BACKUP_ROOT = backupRoot;
        delete process.env.MYNAS_REQUIRE_MOUNTED_STORAGE;
        service = new nas_service_1.NasService({}, {});
        (0, fs_1.writeFileSync)((0, path_1.join)(dataRoot, 'sample.bin'), Buffer.from('customer file content'));
    });
    afterEach(() => {
        (0, fs_1.rmSync)(dataRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(backupRoot, { recursive: true, force: true });
    });
    it('copies customer files and verifies their snapshot checksums', async () => {
        const job = service.createBackupJob(admin, 'full-copy', 1);
        const snapshot = await service.runBackupJob(admin, job.id);
        const copiedFile = (0, path_1.join)(backupRoot, job.id, snapshot.lastSnapshotId, 'customer-data', 'sample.bin');
        expect((0, fs_1.readFileSync)(copiedFile, 'utf8')).toBe('customer file content');
        await expect(service.verifyBackupJob(admin, job.id, snapshot.lastSnapshotId))
            .resolves.toMatchObject({ verified: true, failures: [] });
    });
    it('keeps private files inaccessible to administrators unless explicitly shared', async () => {
        const member = { id: 'member-id', username: 'member', displayName: 'Member', role: auth_types_1.Role.FAMILY_USER };
        const file = {
            id: 'private-file-id', name: 'private.txt', type: 'document', size: 7, modifiedAt: new Date().toISOString(),
            owner: member.displayName, ownerId: member.id, relativePath: `${member.id}/${'private-file-id'}`, shared: false,
        };
        const contentPath = (0, path_1.join)(dataRoot, 'files', member.id, file.id);
        (0, fs_1.mkdirSync)((0, path_1.join)(dataRoot, 'files', member.id), { recursive: true });
        (0, fs_1.writeFileSync)(contentPath, 'private');
        (0, fs_1.writeFileSync)((0, path_1.join)(dataRoot, '.mynas-index.json'), `${JSON.stringify([file])}\n`);
        expect(service.listFiles(member)).toEqual([expect.objectContaining({ id: file.id })]);
        expect(service.listFiles(admin)).toEqual([]);
        expect(() => service.download(admin, file.id)).toThrow('You do not have access to this file');
        (0, fs_1.writeFileSync)((0, path_1.join)(dataRoot, '.nas-system', 'family-shares.json'), `${JSON.stringify([{
                id: 'explicit-share-id', fileId: file.id, ownerId: member.id, recipientUserId: admin.id, permission: 'DOWNLOAD',
                createdAt: new Date().toISOString(),
            }])}\n`);
        expect(service.listFiles(admin)).toEqual([expect.objectContaining({ id: file.id })]);
        expect(service.download(admin, file.id).file.id).toBe(file.id);
        const uploadId = '00000000-0000-4000-8000-000000000001';
        (0, fs_1.writeFileSync)((0, path_1.join)(dataRoot, '.nas-system', 'uploads', 'sessions.json'), `${JSON.stringify([{
                id: uploadId, ownerId: member.id, owner: member.displayName, name: 'pending.txt', expectedSize: 7, receivedSize: 0,
                createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
            }])}\n`);
        expect(() => service.uploadStatus(admin, uploadId)).toThrow('You do not have access to this upload');
        expect(service.uploadStatus(member, uploadId)).toMatchObject({ id: uploadId, name: 'pending.txt' });
        const ownerDownload = service.download(member, file.id);
        const chunks = [];
        for await (const chunk of ownerDownload.stream)
            chunks.push(chunk);
        expect(Buffer.concat(chunks).toString()).toBe('private');
    });
});
//# sourceMappingURL=nas.service.spec.js.map