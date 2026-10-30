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
process.env.JWT_SECRET = 'integration-test-secret-with-at-least-32-characters';
process.env.MYNAS_DATA_ROOT = dataRoot;
process.env.MYNAS_BACKUP_ROOT = backupRoot;
process.env.MYNAS_INITIAL_ADMIN_USERNAME = 'integration-admin';
process.env.MYNAS_INITIAL_ADMIN_PASSWORD = 'IntegrationAdminPassword!';
delete process.env.MYNAS_SCAN_COMMAND;
describe('MyNAS API integration', () => {
    let app;
    let adminToken;
    let memberToken;
    let uploadedFileId;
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
    });
    it('keeps health public and rejects anonymous protected access', async () => {
        await request(app.getHttpServer())
            .get('/api/health')
            .expect(200)
            .expect(({ body }) => expect(body.status).toBe('online'));
        await request(app.getHttpServer()).get('/api/files').expect(401);
    });
    it('authenticates the bootstrap admin and never returns sensitive user fields', async () => {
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
            .send({ username: 'integration-member', password: 'IntegrationMemberPassword!', role: 'FAMILY_USER' })
            .expect(201);
        expect(JSON.stringify(created.body)).not.toContain('passwordHash');
        expect(JSON.stringify(created.body)).not.toContain('sessionVersion');
        const users = await request(app.getHttpServer()).get('/api/users').set(authorization(adminToken)).expect(200);
        expect(JSON.stringify(users.body)).not.toContain('passwordHash');
        expect(JSON.stringify(users.body)).not.toContain('sessionVersion');
        const memberLogin = await request(app.getHttpServer())
            .post('/api/auth/login')
            .send({ username: 'integration-member', password: 'IntegrationMemberPassword!' })
            .expect(200);
        memberToken = memberLogin.body.accessToken;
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
    it('uploads, lists, downloads, and enforces file ownership', async () => {
        const upload = await request(app.getHttpServer())
            .post('/api/files/upload')
            .set(authorization(memberToken))
            .attach('file', Buffer.from('member-owned content'), { filename: 'member-file.txt', contentType: 'text/plain' })
            .expect(201);
        uploadedFileId = upload.body.id;
        const files = await request(app.getHttpServer()).get('/api/files').set(authorization(memberToken)).expect(200);
        expect(files.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: uploadedFileId, name: 'member-file.txt' })]));
        const download = await request(app.getHttpServer())
            .get(`/api/files/${uploadedFileId}/download`)
            .set(authorization(memberToken))
            .expect(200);
        expect(download.text).toBe('member-owned content');
        await request(app.getHttpServer())
            .get(`/api/files/${uploadedFileId}/download`)
            .set(authorization(adminToken))
            .expect(200);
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
    it('creates, serves, and revokes a public download share', async () => {
        const share = await request(app.getHttpServer())
            .post(`/api/files/${uploadedFileId}/shares`)
            .set(authorization(memberToken))
            .send({ permission: 'DOWNLOAD' })
            .expect(201);
        await request(app.getHttpServer())
            .get(`/api/public/shares/${share.body.token}/download`)
            .expect(200)
            .expect(({ text }) => expect(text).toBe('member-owned content'));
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
    it('backs up customer content and metadata and protects device status', async () => {
        await request(app.getHttpServer()).get('/api/device').set(authorization(memberToken)).expect(403);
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
        expect((0, fs_1.readdirSync)((0, path_1.join)(backupRoot, job.body.id, run.body.lastSnapshotId, 'customer-data', 'files', 'integration-member'))).toContain(uploadedFileId);
        const verification = await request(app.getHttpServer())
            .post(`/api/backups/jobs/${job.body.id}/verify/${run.body.lastSnapshotId}`)
            .set(authorization(adminToken))
            .expect(201);
        expect(verification.body.verified).toBe(true);
    });
});
//# sourceMappingURL=nas.integration.spec.js.map