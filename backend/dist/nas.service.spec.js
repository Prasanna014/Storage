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
});
//# sourceMappingURL=nas.service.spec.js.map