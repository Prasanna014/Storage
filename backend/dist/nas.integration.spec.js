"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const testing_1 = require("@nestjs/testing");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const request = require("supertest");
const app_module_1 = require("./app.module");
const dataRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-integration-data-'));
const backupRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-integration-backup-'));
const piMirrorRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-integration-pi-mirror-'));
process.env.JWT_SECRET = 'integration-test-secret-with-at-least-32-characters';
process.env.MYNAS_DATA_ROOT = dataRoot;
process.env.MYNAS_BACKUP_ROOT = backupRoot;
process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
process.env.MYNAS_INITIAL_ADMIN_USERNAME = 'integration-admin';
process.env.MYNAS_INITIAL_ADMIN_PASSWORD = 'IntegrationAdminPassword!';
process.env.MYNAS_OTP_DEV_MODE = 'true';
delete process.env.MYNAS_SCAN_COMMAND;
describe('MyNAS API integration', () => {
    let app;
    let adminToken;
    let memberToken;
    let memberId;
    let uploadedFileId;
    let secondFileId;
    const authorization = (token) => ({ Authorization: `Bearer ${token}` });
    beforeAll(async () => {
        const moduleRef = await testing_1.Test.createTestingModule({ imports: [app_module_1.AppModule] }).compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api');
        app.useGlobalPipes(new common_1.ValidationPipe({ transform: true, whitelist: true }));
        await app.init();
    });
    afterAll(async () => {
        await app?.close();
        (0, fs_1.rmSync)(dataRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(backupRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(piMirrorRoot, { recursive: true, force: true });
    });
    it('keeps health public and rejects anonymous protected access', async () => {
        await request(app.getHttpServer())
            .get('/api/health')
            .expect(200)
            .expect(({ body }) => expect(body.status).toBe('online'));
        await request(app.getHttpServer()).get('/api/files').expect(401);
    });
    it('authenticates the bootstrap admin, enforces first-login password setup, and never returns sensitive user fields', async () => {
        const login = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'integration-admin', password: 'IntegrationAdminPassword!' })
            .expect(200);
        adminToken = login.body.accessToken;
        expect(login.body.user).toMatchObject({ username: 'integration-admin', role: 'ADMIN' });
        expect(JSON.stringify(login.body)).not.toContain('passwordHash');
        expect(JSON.stringify(login.body)).not.toContain('sessionVersion');
        const created = await request(app.getHttpServer())
            .post('/api/users')
            .set(authorization(adminToken))
            .send({
            username: 'integration-member',
            email: 'member@example.com',
            phone: '+919876543210',
            password: 'IntegrationMemberPassword!',
            role: 'FAMILY_USER',
        })
            .expect(201);
        memberId = created.body.id;
        expect(JSON.stringify(created.body)).not.toContain('passwordHash');
        expect(JSON.stringify(created.body)).not.toContain('sessionVersion');
        expect(created.body.maskedEmail).toBe('m***@example.com');
        const users = await request(app.getHttpServer()).get('/api/users').set(authorization(adminToken)).expect(200);
        expect(JSON.stringify(users.body)).not.toContain('passwordHash');
        expect(JSON.stringify(users.body)).not.toContain('sessionVersion');
        const firstLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'integration-member', password: 'IntegrationMemberPassword!' })
            .expect(200);
        await request(app.getHttpServer()).get('/api/files').set(authorization(firstLogin.body.accessToken)).expect(403);
        await request(app.getHttpServer())
            .post('/api/auth/password/setup')
            .set(authorization(firstLogin.body.accessToken))
            .send({ password: 'MemberActivatedPassword!1' })
            .expect(204);
        const activeLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'integration-member', password: 'MemberActivatedPassword!1' })
            .expect(200);
        memberToken = activeLogin.body.accessToken;
    });
    it('supports single-use OTP login and OTP password reset', async () => {
        const otpReq = await request(app.getHttpServer())
            .post('/api/auth/otp/request')
            .send({ identifier: 'member@example.com', purpose: 'LOGIN' })
            .expect(200);
        expect(otpReq.body.maskedDestination).toBe('m***@example.com');
        expect(otpReq.body.devCode).toMatch(/^\d{6}$/);
        const otpLogin = await request(app.getHttpServer())
            .post('/api/auth/otp/verify')
            .send({ challengeId: otpReq.body.challengeId, code: otpReq.body.devCode })
            .expect(200);
        expect(otpLogin.body.accessToken).toBeTruthy();
        await request(app.getHttpServer())
            .post('/api/auth/otp/verify')
            .send({ challengeId: otpReq.body.challengeId, code: otpReq.body.devCode })
            .expect(401);
    });
    it('allows permanent family members to create, extend, and revoke delegated temporary users', async () => {
        const expiresAt = new Date(Date.now() + 86400_000).toISOString();
        const guest = await request(app.getHttpServer())
            .post('/api/users/temporary')
            .set(authorization(memberToken))
            .send({
            username: 'guest-rahul',
            displayName: 'Rahul Guest',
            password: 'GuestTemporaryPassword!1',
            expiresAt,
        })
            .expect(201);
        expect(guest.body.role).toBe('TEMPORARY_USER');
        expect(guest.body.createdByUserId).toBe(memberId);
        const managed = await request(app.getHttpServer())
            .get('/api/users/managed')
            .set(authorization(memberToken))
            .expect(200);
        expect(managed.body.map((u) => u.username)).toEqual(['guest-rahul']);
        const extendedExpiry = new Date(Date.now() + 5 * 86400_000).toISOString();
        await request(app.getHttpServer())
            .post(`/api/users/${guest.body.id}/extend`)
            .set(authorization(memberToken))
            .send({ expiresAt: extendedExpiry })
            .expect(201);
        await request(app.getHttpServer())
            .post(`/api/users/${guest.body.id}/revoke`)
            .set(authorization(memberToken))
            .expect(201);
        await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'guest-rahul', password: 'GuestTemporaryPassword!1' })
            .expect(403);
    });
    it('changes a password only with the current password and revokes existing sessions', async () => {
        await request(app.getHttpServer())
            .post('/api/auth/password/change')
            .set(authorization(adminToken))
            .send({ currentPassword: 'wrong-password', newPassword: 'UpdatedAdminPassword!' })
            .expect(401);
        await request(app.getHttpServer())
            .post('/api/auth/password/change')
            .set(authorization(adminToken))
            .send({ currentPassword: 'IntegrationAdminPassword!', newPassword: 'UpdatedAdminPassword!' })
            .expect(204);
        await request(app.getHttpServer()).get('/api/auth/me').set(authorization(adminToken)).expect(401);
        await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'integration-admin', password: 'IntegrationAdminPassword!' })
            .expect(401);
        const updatedLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'integration-admin', password: 'UpdatedAdminPassword!' })
            .expect(200);
        adminToken = updatedLogin.body.accessToken;
    });
    it('uploads, lists, moves, copies, previews via stream ticket, downloads, and isolates private files', async () => {
        const upload = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(memberToken))
            .attach('file', Buffer.from('member-owned content'), { filename: 'member-file.txt', contentType: 'text/plain' })
            .expect(201);
        uploadedFileId = upload.body.id;
        const files = await request(app.getHttpServer()).get('/api/files').set(authorization(memberToken)).expect(200);
        expect(files.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: uploadedFileId, name: 'member-file.txt' })]));
        const adminFiles = await request(app.getHttpServer()).get('/api/files').set(authorization(adminToken)).expect(200);
        expect(adminFiles.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: uploadedFileId })]));
        const download = await request(app.getHttpServer())
            .get(`/api/files/${uploadedFileId}/download`)
            .set(authorization(memberToken))
            .expect(200);
        expect(download.text || download.body.toString('utf8')).toBe('member-owned content');
        const ticketRes = await request(app.getHttpServer())
            .post(`/api/files/${uploadedFileId}/stream-ticket`)
            .set(authorization(memberToken))
            .expect(201);
        const previewRes = await request(app.getHttpServer()).get(ticketRes.body.previewUrl).expect(200);
        expect(previewRes.text).toBe('member-owned content');
        const folder = await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(memberToken))
            .send({ name: 'DocsFolder' })
            .expect(201);
        const copied = await request(app.getHttpServer())
            .post(`/api/files/${uploadedFileId}/copy`)
            .set(authorization(memberToken))
            .send({ targetParentId: folder.body.id, name: 'copied-file.txt' })
            .expect(201);
        secondFileId = copied.body.id;
        await request(app.getHttpServer())
            .post(`/api/files/${secondFileId}/move`)
            .set(authorization(memberToken))
            .send({ targetParentId: null })
            .expect(201);
        await request(app.getHttpServer())
            .get(`/api/files/${uploadedFileId}/download`)
            .set(authorization(adminToken))
            .expect(403);
        const ownerUpload = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(adminToken))
            .attach('file', Buffer.from('admin-owned content'), { filename: 'admin-file.txt', contentType: 'text/plain' })
            .expect(201);
        await request(app.getHttpServer())
            .get(`/api/files/${ownerUpload.body.id}/download`)
            .set(authorization(memberToken))
            .expect(403);
    });
    it('finalizes a resumable upload', async () => {
        const content = Buffer.from('resumable upload content');
        const session = await request(app.getHttpServer())
            .post('/api/uploads')
            .set(authorization(memberToken))
            .send({ name: 'resumable.txt', expectedSize: content.length, mimeType: 'text/plain' })
            .expect(201);
        await request(app.getHttpServer())
            .patch(`/api/uploads/${session.body.id}/chunks`)
            .set(authorization(memberToken))
            .set('Content-Type', 'application/octet-stream')
            .set('Content-Range', `bytes 0-${content.length - 1}/${content.length}`)
            .send(content)
            .expect(200)
            .expect(({ body }) => expect(body.receivedSize).toBe(content.length));
        const finalized = await request(app.getHttpServer())
            .post(`/api/uploads/${session.body.id}/finalize`)
            .set(authorization(memberToken))
            .expect(201);
        expect(finalized.body).toMatchObject({ name: 'resumable.txt', size: content.length });
    });
    it('creates, lists, serves, and revokes a public download share', async () => {
        const share = await request(app.getHttpServer())
            .post(`/api/files/${uploadedFileId}/shares`)
            .set(authorization(memberToken))
            .send({ permission: 'DOWNLOAD' })
            .expect(201);
        const listed = await request(app.getHttpServer())
            .get('/api/shares')
            .set(authorization(memberToken))
            .expect(200);
        expect(listed.body.some((s) => s.id === share.body.id && s.active)).toBe(true);
        await request(app.getHttpServer())
            .get(`/api/public/shares/${share.body.token}/download`)
            .expect(200)
            .expect((res) => expect(res.text || res.body.toString('utf8')).toBe('member-owned content'));
        await request(app.getHttpServer())
            .delete(`/api/files/${uploadedFileId}/shares/${share.body.id}`)
            .set(authorization(memberToken))
            .expect(200);
        await request(app.getHttpServer()).get(`/api/public/shares/${share.body.token}/download`).expect(404);
    });
    it('restores and permanently deletes trash entries', async () => {
        await request(app.getHttpServer()).delete(`/api/files/${uploadedFileId}`).set(authorization(memberToken)).expect(200);
        const trash = await request(app.getHttpServer()).get('/api/trash').set(authorization(memberToken)).expect(200);
        expect(trash.body).toEqual(expect.arrayContaining([expect.objectContaining({ file: expect.objectContaining({ id: uploadedFileId }) })]));
        await request(app.getHttpServer()).post(`/api/trash/${uploadedFileId}/restore`).set(authorization(memberToken)).expect(201);
        await request(app.getHttpServer()).delete(`/api/files/${uploadedFileId}`).set(authorization(memberToken)).expect(200);
        await request(app.getHttpServer()).delete(`/api/trash/${uploadedFileId}`).set(authorization(memberToken)).expect(204);
        await request(app.getHttpServer()).get('/api/trash').set(authorization(memberToken)).expect(200).expect(({ body }) => expect(body).toEqual([]));
    });
    it('keeps dual-resident metadata synced, backs up customer data, and rebuilds cleanly from HDD mirror', async () => {
        await request(app.getHttpServer()).get('/api/device').set(authorization(memberToken)).expect(403);
        const syncRes = await request(app.getHttpServer()).post('/api/recovery/sync').set(authorization(adminToken)).expect(201);
        expect(syncRes.body.status.dualResidentProtected).toBe(true);
        expect(syncRes.body.status.inSync).toBe(true);
        const verifyRes = await request(app.getHttpServer()).post('/api/recovery/verify').set(authorization(adminToken)).expect(201);
        expect(verifyRes.body.healthy).toBe(true);
        const rebuildRes = await request(app.getHttpServer())
            .post('/api/recovery/rebuild')
            .set(authorization(adminToken))
            .send({ source: 'hdd' })
            .expect(201);
        expect(rebuildRes.body.sourceUsed).toBe('hdd');
        expect(rebuildRes.body.restoredUsers).toBeGreaterThanOrEqual(2);
        const job = await request(app.getHttpServer())
            .post('/api/backups/jobs')
            .set(authorization(adminToken))
            .send({ name: 'full-data', retentionCount: 1 })
            .expect(201);
        const run = await request(app.getHttpServer())
            .post(`/api/backups/jobs/${job.body.id}/run`)
            .set(authorization(adminToken))
            .expect(201);
        const snapshotEntries = (0, fs_1.readdirSync)((0, path_1.join)(backupRoot, job.body.id, run.body.lastSnapshotId));
        expect(snapshotEntries).toContain('backup-manifest.json');
        expect(snapshotEntries).toContain('customer-data');
        expect((0, fs_1.readdirSync)((0, path_1.join)(backupRoot, job.body.id, run.body.lastSnapshotId, 'customer-data', 'files', 'integration-member'))).toContain('copied-file.txt');
        const verification = await request(app.getHttpServer())
            .post(`/api/backups/jobs/${job.body.id}/verify/${run.body.lastSnapshotId}`)
            .set(authorization(adminToken))
            .expect(201);
        expect(verification.body.verified).toBe(true);
    });
    it('verifies SHA-256 backups, computes dashboard cleanup suggestions, exposes QR onboarding & hardware health', async () => {
        const first = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(memberToken))
            .attach('file', Buffer.from('duplicate-photo-bytes'), { filename: 'trip-1.jpg', contentType: 'image/jpeg' })
            .expect(201);
        expect(first.body.sha256).toHaveLength(64);
        expect(first.body.relativePath).toBe('integration-member/trip-1.jpg');
        await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(memberToken))
            .attach('file', Buffer.from('duplicate-photo-bytes'), { filename: 'trip-1-copy.jpg', contentType: 'image/jpeg' })
            .expect(201);
        const verifyRes = await request(app.getHttpServer())
            .post('/api/files/verify-backups')
            .set(authorization(memberToken))
            .send({ items: [{ assetId: 'asset-1', fileName: 'trip-1.jpg', sha256: first.body.sha256, size: 21 }] })
            .expect(201);
        expect(verifyRes.body.verified).toHaveLength(1);
        expect(verifyRes.body.totalReclaimableBytes).toBe(21);
        const suggestions = await request(app.getHttpServer())
            .get('/api/files/backup-cleanup-suggestions')
            .set(authorization(memberToken))
            .expect(200);
        expect(suggestions.body.duplicateFileCount).toBe(1);
        expect(suggestions.body.duplicateReclaimableBytes).toBe(21);
        const cleaned = await request(app.getHttpServer())
            .post('/api/files/cleanup-duplicates')
            .set(authorization(memberToken))
            .expect(201);
        expect(cleaned.body.movedToTrashCount).toBe(1);
        const qrInfo = await request(app.getHttpServer())
            .get('/api/onboarding/qr-info')
            .set(authorization(adminToken))
            .expect(200);
        expect(qrInfo.body.product).toBe('MyNAS');
        expect(qrInfo.body.deepLink).toContain('mynas://connect?');
        const hw = await request(app.getHttpServer())
            .get('/api/hardware/health')
            .set(authorization(adminToken))
            .expect(200);
        expect(hw.body.cpuCores).toBeGreaterThan(0);
        const safeShut = await request(app.getHttpServer())
            .post('/api/hardware/safe-shutdown')
            .set(authorization(adminToken))
            .expect(201);
        expect(safeShut.body.metadataSynced).toBe(true);
        const reserved = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(memberToken))
            .attach('file', Buffer.from('safe-windows-name'), { filename: 'CON.txt', contentType: 'text/plain' })
            .expect(201);
        expect(reserved.body.name).toBe('_CON.txt');
        const portability = await request(app.getHttpServer())
            .get('/api/storage/portability')
            .set(authorization(adminToken))
            .expect(200);
        expect(portability.body.durableFsyncEnabled).toBe(true);
        expect(portability.body.offlineArtifacts.readmeReady).toBe(true);
        expect(portability.body.offlineArtifacts.offlineCatalogReady).toBe(true);
        expect((0, fs_1.readFileSync)((0, path_1.join)(dataRoot, 'OPEN_MY_FILES_OFFLINE.html'), 'utf8')).toContain('files/integration-member/trip-1.jpg');
        const cleanCheck = await request(app.getHttpServer())
            .post('/api/storage/verify-integrity')
            .set(authorization(adminToken))
            .expect(201);
        expect(cleanCheck.body.healthy).toBe(true);
        expect(cleanCheck.body.corrupted).toHaveLength(0);
        (0, fs_1.writeFileSync)((0, path_1.join)(dataRoot, 'files', 'integration-member', '_CON.txt'), 'CORRUPTED-BYTES!');
        const corruptCheck = await request(app.getHttpServer())
            .post('/api/storage/verify-integrity')
            .set(authorization(adminToken))
            .expect(201);
        expect(corruptCheck.body.healthy).toBe(false);
        expect(corruptCheck.body.corrupted).toHaveLength(1);
        expect(corruptCheck.body.corrupted[0].name).toBe('_CON.txt');
        const existingCheck = await request(app.getHttpServer())
            .post('/api/files/check-existing')
            .set(authorization(memberToken))
            .send({ items: [{ name: 'trip-1.jpg', size: 21 }, { name: 'brand-new.jpg', size: 500 }] })
            .expect(201);
        expect(existingCheck.body.existingCount).toBe(1);
        const run = await request(app.getHttpServer())
            .post('/api/backup-progress/runs')
            .set(authorization(memberToken))
            .send({ deviceName: 'iPhone 15', targetFolder: 'iPhone Backup', totalFiles: 10, totalBytes: 50000 })
            .expect(201);
        expect(run.body.status).toBe('in_progress');
        const active = await request(app.getHttpServer())
            .get('/api/backup-progress/active')
            .set(authorization(memberToken))
            .expect(200);
        expect(active.body.activeRun.id).toBe(run.body.id);
        const updated = await request(app.getHttpServer())
            .patch(`/api/backup-progress/runs/${run.body.id}`)
            .set(authorization(memberToken))
            .send({ status: 'completed', completedFiles: 9, skippedDuplicates: 1, failedFiles: 0, uploadedBytes: 50000, speedBytesPerSec: 12500, etaSeconds: 0 })
            .expect(200);
        expect(updated.body.status).toBe('completed');
        expect(updated.body.finishedAt).toBeTruthy();
        const runs = await request(app.getHttpServer())
            .get('/api/backup-progress/runs')
            .set(authorization(memberToken))
            .expect(200);
        expect(runs.body.some((r) => r.id === run.body.id)).toBe(true);
    });
});
//# sourceMappingURL=nas.integration.spec.js.map