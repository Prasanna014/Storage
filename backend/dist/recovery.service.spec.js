"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const recovery_service_1 = require("./recovery.service");
const auth_types_1 = require("./auth.types");
describe('RecoveryService dual-resident metadata & burned-Pi rebuild', () => {
    let hddRoot;
    let piMirrorRoot;
    let service;
    const admin = { id: 'admin-1', username: 'owner', displayName: 'Owner', role: auth_types_1.Role.ADMIN };
    beforeEach(() => {
        hddRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-hdd-'));
        piMirrorRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-pi-mirror-'));
        process.env.MYNAS_DATA_ROOT = hddRoot;
        process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
        (0, fs_1.mkdirSync)((0, path_1.join)(hddRoot, 'files', 'user-1'), { recursive: true });
        (0, fs_1.mkdirSync)((0, path_1.join)(hddRoot, '.nas-system'), { recursive: true });
        (0, fs_1.writeFileSync)((0, path_1.join)(hddRoot, '.mynas-users.json'), JSON.stringify([
            { id: 'user-1', username: 'mother', displayName: 'Mother', role: 'FAMILY_USER', enabled: true, passwordHash: '$argon2id$stub', createdAt: new Date().toISOString() },
        ]));
        (0, fs_1.writeFileSync)((0, path_1.join)(hddRoot, '.mynas-index.json'), JSON.stringify([
            { id: 'file-1', name: 'family-photo.jpg', type: 'image', size: 12, modifiedAt: new Date().toISOString(), owner: 'Mother', ownerId: 'user-1', relativePath: 'user-1/file-1', shared: false },
        ]));
        (0, fs_1.writeFileSync)((0, path_1.join)(hddRoot, 'files', 'user-1', 'file-1'), 'photo-bytes!');
        service = new recovery_service_1.RecoveryService();
        service.onModuleInit();
    });
    afterEach(() => {
        service.onModuleDestroy();
        (0, fs_1.rmSync)(hddRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(piMirrorRoot, { recursive: true, force: true });
    });
    it('keeps SHA-256 verified metadata bundles in sync on both HDD and Pi local storage', () => {
        const status = service.status();
        expect(status.dualResidentProtected).toBe(true);
        expect(status.inSync).toBe(true);
        expect(status.replaceableOnNewPi).toBe(true);
        expect(status.mirrors.hdd.verified).toBe(true);
        expect(status.mirrors.piLocal.verified).toBe(true);
        expect(status.mirrors.hdd.bundleSha256).toBe(status.mirrors.piLocal.bundleSha256);
        const verification = service.verify(admin);
        expect(verification.healthy).toBe(true);
        expect(verification.missingFromDisk).toEqual([]);
        expect(verification.unindexedOnDisk).toEqual([]);
    });
    it('rebuilds full NAS metadata and recovers orphan files when plugged into a brand-new replacement Raspberry Pi', () => {
        (0, fs_1.rmSync)(piMirrorRoot, { recursive: true, force: true });
        (0, fs_1.mkdirSync)(piMirrorRoot, { recursive: true });
        (0, fs_1.writeFileSync)((0, path_1.join)(hddRoot, '.mynas-index.json'), '[]');
        (0, fs_1.writeFileSync)((0, path_1.join)(hddRoot, '.mynas-users.json'), '[]');
        (0, fs_1.writeFileSync)((0, path_1.join)(hddRoot, 'files', 'user-1', 'orphan-video.mp4'), 'orphan-video-bytes');
        const rebuilt = service.rebuildFromMirror(admin.id, 'hdd');
        expect(rebuilt.sourceUsed).toBe('hdd');
        expect(rebuilt.restoredUsers).toBe(1);
        expect(rebuilt.recoveredOrphans).toContain('user-1/orphan-video.mp4');
        expect(rebuilt.status.inSync).toBe(true);
        expect(rebuilt.status.mirrors.piLocal.verified).toBe(true);
        const usersAfter = JSON.parse((0, fs_1.readFileSync)((0, path_1.join)(hddRoot, '.mynas-users.json'), 'utf8'));
        const filesAfter = JSON.parse((0, fs_1.readFileSync)((0, path_1.join)(hddRoot, '.mynas-index.json'), 'utf8'));
        expect(usersAfter.map((u) => u.username)).toEqual(['mother']);
        expect(filesAfter.map((f) => f.name)).toEqual(expect.arrayContaining(['family-photo.jpg', 'recovered-orphan-video.mp4']));
    });
});
//# sourceMappingURL=recovery.service.spec.js.map