"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const testing_1 = require("@nestjs/testing");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const request = require("supertest");
const app_module_1 = require("./app.module");
const user_vault_service_1 = require("./user-vault.service");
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
        await request(app.getHttpServer())
            .post('/api/drive-lock/configure')
            .set(authorization(adminToken))
            .send({ driveLabel: 'Seagate 4TB HDD', password: 'SeagateVaultPassword1', savePassword: true, autoUnlockOnBoot: false })
            .expect(201);
        await request(app.getHttpServer()).post('/api/drive-lock/lock').set(authorization(adminToken)).expect(200);
        await request(app.getHttpServer()).get('/api/files').set(authorization(adminToken)).expect(423);
        await request(app.getHttpServer()).get('/api/files').set(authorization(memberToken)).expect(423);
        await request(app.getHttpServer())
            .post('/api/drive-lock/unlock')
            .set(authorization(memberToken))
            .send({ password: 'SeagateVaultPassword1' })
            .expect(403);
        await request(app.getHttpServer())
            .post('/api/drive-lock/unlock')
            .set(authorization(adminToken))
            .send({ password: 'wrong-drive-password' })
            .expect(401);
        await request(app.getHttpServer())
            .post('/api/drive-lock/unlock')
            .set(authorization(adminToken))
            .send({ useSaved: true })
            .expect(200);
        await request(app.getHttpServer()).get('/api/files').set(authorization(adminToken)).expect(200);
        await request(app.getHttpServer()).get('/api/files').set(authorization(memberToken)).expect(200);
        await request(app.getHttpServer())
            .post('/api/drive-lock/reset-password')
            .set(authorization(adminToken))
            .send({ adminAccountPassword: 'UpdatedAdminPassword!', newPassword: 'NewSeagatePassword22', savePassword: false })
            .expect(200);
        await request(app.getHttpServer()).post('/api/drive-lock/lock').set(authorization(adminToken)).expect(200);
        await request(app.getHttpServer())
            .post('/api/drive-lock/unlock')
            .set(authorization(adminToken))
            .send({ password: 'SeagateVaultPassword1' })
            .expect(401);
        await request(app.getHttpServer())
            .post('/api/drive-lock/unlock')
            .set(authorization(adminToken))
            .send({ password: 'NewSeagatePassword22' })
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/drive-lock/disable')
            .set(authorization(adminToken))
            .send({ currentDrivePassword: 'NewSeagatePassword22' })
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/users')
            .set(authorization(memberToken))
            .send({ username: 'rogue-admin', password: 'RoguePassword!1234', role: 'ADMIN' })
            .expect(403);
        await request(app.getHttpServer())
            .post('/api/users')
            .set(authorization(adminToken))
            .send({ username: 'bad-perm', password: 'PermPassword!1234', role: 'FAMILY_USER', durationHours: 24 })
            .expect(400);
        const quotaUser = await request(app.getHttpServer())
            .post('/api/users')
            .set(authorization(adminToken))
            .send({ username: 'sister-user', displayName: 'Sister', password: 'SisterPassword!1234', role: 'FAMILY_USER', quotaBytes: 250_000_000 })
            .expect(201);
        expect(quotaUser.body.usage.quotaBytes).toBe(250_000_000);
        const poolSummary = await request(app.getHttpServer())
            .get('/api/family/storage/summary')
            .set(authorization(adminToken))
            .expect(200);
        expect(poolSummary.body.allocatedBytes).toBe(250_000_000);
        expect(poolSummary.body.unallocatedBytes).toBe(poolSummary.body.totalBytes - 250_000_000);
        const myPersonalUsage = await request(app.getHttpServer())
            .get('/api/family/storage/me')
            .set(authorization(memberToken))
            .expect(200);
        expect(myPersonalUsage.body.userId).toBe(memberId);
        const sharedFolder = await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(memberToken))
            .send({ name: 'Wedding Album' })
            .expect(201);
        const timedGuest = await request(app.getHttpServer())
            .post('/api/users/temporary')
            .set(authorization(memberToken))
            .send({
            username: 'guest-48h',
            displayName: 'Relative 48h',
            password: 'Guest48hPassword!12',
            durationHours: 48,
            sharedFolderIds: [sharedFolder.body.id],
            sharePermission: 'DOWNLOAD',
        })
            .expect(201);
        expect(timedGuest.body.role).toBe('TEMPORARY_USER');
        expect(timedGuest.body.sharedItems).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Wedding Album', isFolder: true })]));
        await request(app.getHttpServer())
            .post(`/api/users/${quotaUser.body.id}/make-admin`)
            .set(authorization(memberToken))
            .send({ transferOwnership: false })
            .expect(403);
    }, 20_000);
    it('isolates each permanent member private folders in dropdown and surfaces only shared subfolders to temporary guests', async () => {
        const person1Photos = await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(memberToken))
            .send({ name: 'Person1 Private Photos' })
            .expect(201);
        const sisterFirstLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'sister-user', password: 'SisterPassword!1234' })
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/auth/password/setup')
            .set(authorization(sisterFirstLogin.body.accessToken))
            .send({ password: 'SisterActivatedPass!1' })
            .expect(204);
        const sisterLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'sister-user', password: 'SisterActivatedPass!1' })
            .expect(200);
        const sisterToken = sisterLogin.body.accessToken;
        const workFolder = await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(sisterToken))
            .send({ name: 'Work' })
            .expect(201);
        const invoicesFolder = await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(sisterToken))
            .send({ name: 'Invoices', parentId: workFolder.body.id })
            .expect(201);
        await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(sisterToken))
            .send({ name: 'Personal' })
            .expect(201);
        const invoiceFile = await request(app.getHttpServer())
            .post(`/api/files/upload?parentId=${invoicesFolder.body.id}`)
            .set(authorization(sisterToken))
            .attach('file', Buffer.from('april-invoice-data'), { filename: 'invoice-april.txt', contentType: 'text/plain' })
            .expect(201);
        const person1Mine = await request(app.getHttpServer()).get('/api/folders/mine').set(authorization(memberToken)).expect(200);
        expect(person1Mine.body.map((f) => f.name)).toContain('Person1 Private Photos');
        expect(person1Mine.body.map((f) => f.name)).not.toContain('Work');
        expect(person1Mine.body.map((f) => f.name)).not.toContain('Invoices');
        const person2Mine = await request(app.getHttpServer()).get('/api/folders/mine').set(authorization(sisterToken)).expect(200);
        expect(person2Mine.body.map((f) => f.displayPath)).toEqual(['Personal', 'Work', 'Work / Invoices']);
        const adminMine = await request(app.getHttpServer()).get('/api/folders/mine').set(authorization(adminToken)).expect(200);
        expect(adminMine.body).toEqual([]);
        await request(app.getHttpServer())
            .post('/api/users/temporary')
            .set(authorization(sisterToken))
            .send({
            username: 'guest-hijack',
            displayName: 'Should Fail',
            password: 'GuestFailPassword!12',
            durationHours: 24,
            sharedFolderIds: [person1Photos.body.id],
        })
            .expect(403);
        const nestedGuest = await request(app.getHttpServer())
            .post('/api/users/temporary')
            .set(authorization(sisterToken))
            .send({
            username: 'guest-invoices',
            displayName: 'Accountant Guest',
            password: 'GuestInvoicePass!123',
            durationHours: 24,
            sharedFolderIds: [invoicesFolder.body.id],
            sharePermission: 'DOWNLOAD',
        })
            .expect(201);
        expect(nestedGuest.body.sharedItems).toEqual([
            expect.objectContaining({ id: invoicesFolder.body.id, name: 'Invoices', displayPath: 'Work / Invoices', isFolder: true }),
        ]);
        const guestFirst = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'guest-invoices', password: 'GuestInvoicePass!123' })
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/auth/password/setup')
            .set(authorization(guestFirst.body.accessToken))
            .send({ password: 'GuestInvoiceActive!1' })
            .expect(204);
        const guestLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'guest-invoices', password: 'GuestInvoiceActive!1' })
            .expect(200);
        const guestToken = guestLogin.body.accessToken;
        const guestRoot = await request(app.getHttpServer()).get('/api/folders').set(authorization(guestToken)).expect(200);
        expect(guestRoot.body.map((f) => f.name)).toEqual(['Invoices']);
        const guestChildren = await request(app.getHttpServer())
            .get(`/api/folders/${invoicesFolder.body.id}/children`)
            .set(authorization(guestToken))
            .expect(200);
        expect(guestChildren.body.map((f) => f.name)).toEqual(['invoice-april.txt']);
        const guestDownload = await request(app.getHttpServer())
            .get(`/api/files/${invoiceFile.body.id}/download`)
            .set(authorization(guestToken))
            .expect(200);
        expect(guestDownload.text || guestDownload.body.toString('utf8')).toBe('april-invoice-data');
        await request(app.getHttpServer()).get(`/api/folders/${workFolder.body.id}/children`).set(authorization(guestToken)).expect(404);
        await request(app.getHttpServer()).get(`/api/folders/${person1Photos.body.id}/children`).set(authorization(guestToken)).expect(404);
        const guestReceived = await request(app.getHttpServer()).get('/api/family-shares/received').set(authorization(guestToken)).expect(200);
        expect(guestReceived.body.map((f) => f.id)).toContain(invoicesFolder.body.id);
    }, 20_000);
    it('encrypts each user HDD folder with their personal password for direct laptop plug-in and syncs password changes', async () => {
        const createdAlice = await request(app.getHttpServer())
            .post('/api/users')
            .set(authorization(adminToken))
            .send({
            username: 'vault-alice',
            displayName: 'Alice Vault',
            password: 'AliceTempPassword!12',
            role: 'FAMILY_USER',
            folderEncryptionEnabled: true,
        })
            .expect(201);
        expect(createdAlice.body.username).toBe('vault-alice');
        const aliceFirst = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'vault-alice', password: 'AliceTempPassword!12' })
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/auth/password/setup')
            .set(authorization(aliceFirst.body.accessToken))
            .send({ password: 'AlicePersonalPass!99' })
            .expect(204);
        const aliceLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'vault-alice', password: 'AlicePersonalPass!99' })
            .expect(200);
        const aliceToken = aliceLogin.body.accessToken;
        const aliceDiary = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(aliceToken))
            .attach('file', Buffer.from('alice-private-diary-entry'), { filename: 'diary.txt', contentType: 'text/plain' })
            .expect(201);
        expect(aliceDiary.body.encrypted).toBe(true);
        expect(aliceDiary.body.relativePath).toBe('vault-alice/diary.txt.mynasvault');
        const rawVaultBytes = (0, fs_1.readFileSync)((0, path_1.join)(dataRoot, 'files', 'vault-alice', 'diary.txt.mynasvault'));
        expect(rawVaultBytes.subarray(0, 8).toString('ascii')).toBe('MYNASV01');
        expect(rawVaultBytes.toString('utf8')).not.toContain('alice-private-diary-entry');
        const dl = await request(app.getHttpServer())
            .get(`/api/files/${aliceDiary.body.id}/download`)
            .set(authorization(aliceToken))
            .expect(200);
        expect(dl.text || dl.body.toString('utf8')).toBe('alice-private-diary-entry');
        const clip = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(aliceToken))
            .attach('file', Buffer.from('0123456789abcdefghij'), { filename: 'clip.mp4', contentType: 'video/mp4' })
            .expect(201);
        const clipTicket = await request(app.getHttpServer())
            .post(`/api/files/${clip.body.id}/stream-ticket`)
            .set(authorization(aliceToken))
            .expect(201);
        const partial = await request(app.getHttpServer())
            .get(clipTicket.body.streamOriginalUrl)
            .set('Range', 'bytes=4-11')
            .expect(206);
        expect((partial.text || partial.body.toString('utf8'))).toBe('456789ab');
        const integrity = await request(app.getHttpServer())
            .post('/api/storage/verify-integrity')
            .set(authorization(aliceToken))
            .expect(201);
        expect(integrity.body.healthy).toBe(true);
        expect(integrity.body.verifiedCount).toBe(2);
        const keyFile = JSON.parse((0, fs_1.readFileSync)((0, path_1.join)(dataRoot, 'files', 'vault-alice', 'MYNAS_VAULT_KEY.json'), 'utf8'));
        expect(() => user_vault_service_1.UserVaultService.decryptBufferOffline(keyFile, rawVaultBytes, 'UpdatedAdminPassword!')).toThrow();
        expect(user_vault_service_1.UserVaultService.decryptBufferOffline(keyFile, rawVaultBytes, 'AlicePersonalPass!99').toString('utf8')).toBe('alice-private-diary-entry');
        await request(app.getHttpServer())
            .post('/api/auth/password/change')
            .set(authorization(aliceToken))
            .send({ currentPassword: 'AlicePersonalPass!99', newPassword: 'AliceRotatedPass!777' })
            .expect(204);
        const rotatedKeyFile = JSON.parse((0, fs_1.readFileSync)((0, path_1.join)(dataRoot, 'files', 'vault-alice', 'MYNAS_VAULT_KEY.json'), 'utf8'));
        expect(() => user_vault_service_1.UserVaultService.decryptBufferOffline(rotatedKeyFile, rawVaultBytes, 'AlicePersonalPass!99')).toThrow();
        expect(user_vault_service_1.UserVaultService.decryptBufferOffline(rotatedKeyFile, rawVaultBytes, 'AliceRotatedPass!777').toString('utf8')).toBe('alice-private-diary-entry');
        const sisterLogin2 = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'sister-user', password: 'SisterActivatedPass!1' })
            .expect(200);
        const enabledSister = await request(app.getHttpServer())
            .post('/api/vault/enable')
            .set(authorization(sisterLogin2.body.accessToken))
            .send({ password: 'SisterActivatedPass!1', encryptExisting: true })
            .expect(201);
        expect(enabledSister.body.enabled).toBe(true);
        expect(enabledSister.body.migratedCount).toBeGreaterThanOrEqual(1);
        expect(enabledSister.body.encryptedFileCount).toBeGreaterThanOrEqual(1);
        await request(app.getHttpServer()).post('/api/recovery/sync').set(authorization(adminToken)).expect(201);
        const recVerify = await request(app.getHttpServer()).post('/api/recovery/verify').set(authorization(adminToken)).expect(201);
        expect(recVerify.body.healthy).toBe(true);
        expect(recVerify.body.unindexedOnDisk).toEqual([]);
        const setupInfo = await request(app.getHttpServer()).get('/api/wifi/setup/info').expect(200);
        expect(setupInfo.body.claimed).toBe(true);
        expect(setupInfo.body.setupHotspotSsid).toMatch(/^MyNAS-Setup-/);
        await request(app.getHttpServer()).post('/api/wifi/setup/scan').send({}).expect(403);
        await request(app.getHttpServer()).post('/api/wifi/setup/connect').send({ ssid: 'NeighborWifi', password: 'Password1234' }).expect(403);
        await request(app.getHttpServer()).get('/api/wifi/status').set(authorization(memberToken)).expect(403);
        const adminWifi = await request(app.getHttpServer()).get('/api/wifi/status').set(authorization(adminToken)).expect(200);
        expect(adminWifi.body.setupHotspotSsid).toMatch(/^MyNAS-Setup-/);
        expect(adminWifi.body.hotspotIp).toBe('10.42.0.1');
    }, 25_000);
    it('supports recallable contacts backup/restore, phone upgrade readiness, opt-in family album, batch/folder ZIP download, and PIN-locked Important IDs vault', async () => {
        const backup1 = await request(app.getHttpServer())
            .post('/api/contacts/backup')
            .set(authorization(adminToken))
            .send({
            deviceName: 'Vijay iPhone 16',
            contacts: [
                { name: 'Mom', phones: ['+919876500001'], emails: ['mom@example.com'], organization: 'Family' },
                { name: 'Dr. Sharma', phones: ['+919876500002'], note: 'Family Doctor' },
            ],
        })
            .expect(201);
        expect(backup1.body.totalContacts).toBe(2);
        expect(backup1.body.readyForNewPhone).toBe(true);
        const vcfInput = [
            'BEGIN:VCARD',
            'VERSION:3.0',
            'FN:Mom',
            'TEL;TYPE=CELL:+919876500001',
            'TEL;TYPE=HOME:+9144223344',
            'END:VCARD',
            'BEGIN:VCARD',
            'VERSION:3.0',
            'FN:Dad',
            'TEL;TYPE=CELL:+919876500003',
            'EMAIL;TYPE=INTERNET:dad@example.com',
            'END:VCARD',
        ].join('\r\n');
        const backup2 = await request(app.getHttpServer())
            .post('/api/contacts/backup')
            .set(authorization(adminToken))
            .send({ deviceName: 'iPhone Export', vcfContent: vcfInput, mergeExisting: true })
            .expect(201);
        expect(backup2.body.totalContacts).toBe(3);
        const searchContacts = await request(app.getHttpServer())
            .get('/api/contacts/list?q=sharma')
            .set(authorization(adminToken))
            .expect(200);
        expect(searchContacts.body.contacts).toHaveLength(1);
        expect(searchContacts.body.contacts[0].name).toBe('Dr. Sharma');
        const exportedVcf = await request(app.getHttpServer())
            .get('/api/contacts/export.vcf')
            .set(authorization(adminToken))
            .expect(200);
        expect(exportedVcf.headers['content-type']).toContain('text/vcard');
        expect(exportedVcf.text).toContain('BEGIN:VCARD');
        expect(exportedVcf.text).toContain('FN:Mom');
        expect(exportedVcf.text).toContain('+919876500003');
        const photoForAlbum = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(adminToken))
            .attach('file', Buffer.from('fake-family-photo-jpeg-data'), { filename: 'diwali-family.jpg', contentType: 'image/jpeg' })
            .expect(201);
        const readiness = await request(app.getHttpServer())
            .get('/api/backup-progress/readiness')
            .set(authorization(adminToken))
            .expect(200);
        expect(readiness.body.zeroSubscriptionFee).toBe(true);
        expect(readiness.body.contactsCount).toBe(3);
        expect(readiness.body.verifiedBackedUpMedia).toBeGreaterThanOrEqual(1);
        expect(readiness.body.ready).toBe(true);
        expect(readiness.body.scorePercent).toBe(100);
        await request(app.getHttpServer())
            .post('/api/family-album/add')
            .set(authorization(adminToken))
            .send({ fileId: photoForAlbum.body.id, caption: 'Diwali 2026 Celebration' })
            .expect(201);
        const memberAlbum = await request(app.getHttpServer())
            .get('/api/family-album')
            .set(authorization(memberToken))
            .expect(200);
        expect(memberAlbum.body.some((item) => item.id === photoForAlbum.body.id && item.albumCaption === 'Diwali 2026 Celebration')).toBe(true);
        const memberAlbumDl = await request(app.getHttpServer())
            .get(`/api/files/${photoForAlbum.body.id}/download`)
            .set(authorization(memberToken))
            .expect(200);
        expect(memberAlbumDl.body.toString('utf8')).toBe('fake-family-photo-jpeg-data');
        const guestFolder = await request(app.getHttpServer())
            .post('/api/folders')
            .set(authorization(adminToken))
            .send({ name: 'Wedding Guest Album' })
            .expect(201);
        const guestPhoto = await request(app.getHttpServer())
            .post(`/api/files/upload?parentId=${guestFolder.body.id}`)
            .set(authorization(adminToken))
            .attach('file', Buffer.from('wedding-photo-bytes-123'), { filename: 'stage.jpg', contentType: 'image/jpeg' })
            .expect(201);
        await request(app.getHttpServer())
            .post('/api/users')
            .set(authorization(adminToken))
            .send({
            username: 'zip-guest',
            displayName: 'Guest Rahul',
            password: 'GuestTempPassword!123',
            role: 'TEMPORARY_USER',
            durationHours: 24,
            sharedFolderIds: [guestFolder.body.id],
            sharePermission: 'DOWNLOAD',
        })
            .expect(201);
        const guestFirst = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'zip-guest', password: 'GuestTempPassword!123' })
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/auth/password/setup')
            .set(authorization(guestFirst.body.accessToken))
            .send({ password: 'GuestActivatedPass!99' })
            .expect(204);
        const guestLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'zip-guest', password: 'GuestActivatedPass!99' })
            .expect(200);
        const guestToken = guestLogin.body.accessToken;
        await request(app.getHttpServer()).get('/api/family-album').set(authorization(guestToken)).expect(403);
        await request(app.getHttpServer()).get('/api/contacts/summary').set(authorization(guestToken)).expect(403);
        const folderZipRes = await request(app.getHttpServer())
            .get(`/api/folders/${guestFolder.body.id}/download-zip`)
            .set(authorization(guestToken))
            .buffer(true)
            .parse((res, cb) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
            .expect(200);
        expect(folderZipRes.headers['content-type']).toContain('application/zip');
        expect(folderZipRes.body.subarray(0, 4).toString('hex')).toBe('504b0304');
        expect(folderZipRes.body.toString('utf8')).toContain('stage.jpg');
        expect(folderZipRes.body.toString('utf8')).toContain('wedding-photo-bytes-123');
        const batchZipRes = await request(app.getHttpServer())
            .post('/api/files/download-zip')
            .set(authorization(adminToken))
            .send({ fileIds: [photoForAlbum.body.id, guestPhoto.body.id] })
            .buffer(true)
            .parse((res, cb) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
            .expect(200);
        expect(batchZipRes.body.subarray(0, 4).toString('hex')).toBe('504b0304');
        expect(batchZipRes.body.toString('utf8')).toContain('diwali-family.jpg');
        await request(app.getHttpServer())
            .delete(`/api/family-album/${photoForAlbum.body.id}`)
            .set(authorization(adminToken))
            .expect(204);
        await request(app.getHttpServer())
            .get(`/api/files/${photoForAlbum.body.id}/download`)
            .set(authorization(memberToken))
            .expect(403);
        const pinBefore = await request(app.getHttpServer())
            .get('/api/vault/pin/status')
            .set(authorization(adminToken))
            .expect(200);
        expect(pinBefore.body.configured).toBe(false);
        await request(app.getHttpServer())
            .post('/api/vault/pin/set')
            .set(authorization(adminToken))
            .send({ pin: '2468' })
            .expect(200);
        const pinAfter = await request(app.getHttpServer())
            .get('/api/vault/pin/status')
            .set(authorization(adminToken))
            .expect(200);
        expect(pinAfter.body.configured).toBe(true);
        await request(app.getHttpServer())
            .post('/api/vault/pin/verify')
            .set(authorization(adminToken))
            .send({ pin: '9999' })
            .expect(401);
        await request(app.getHttpServer())
            .post('/api/vault/pin/verify')
            .set(authorization(adminToken))
            .send({ pin: '2468' })
            .expect(200)
            .expect(({ body }) => expect(body.unlocked).toBe(true));
        await request(app.getHttpServer()).post('/api/recovery/sync').set(authorization(adminToken)).expect(201);
        const verifyAfterContacts = await request(app.getHttpServer()).post('/api/recovery/verify').set(authorization(adminToken)).expect(201);
        expect(verifyAfterContacts.body.healthy).toBe(true);
        expect(verifyAfterContacts.body.unindexedOnDisk).toEqual([]);
    }, 25_000);
});
//# sourceMappingURL=nas.integration.spec.js.map