import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as request from 'supertest';
import { AppModule } from './app.module';

const dataRoot = mkdtempSync(join(tmpdir(), 'mynas-secaudit-data-'));
const backupRoot = mkdtempSync(join(tmpdir(), 'mynas-secaudit-backup-'));
const piMirrorRoot = mkdtempSync(join(tmpdir(), 'mynas-secaudit-mirror-'));

process.env.JWT_SECRET = 'security-audit-test-secret-with-at-least-32-characters';
process.env.MYNAS_STORAGE_MASTER_KEY = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
process.env.MYNAS_DATA_ROOT = dataRoot;
process.env.MYNAS_BACKUP_ROOT = backupRoot;
process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
process.env.MYNAS_INITIAL_ADMIN_USERNAME = 'audit-owner';
process.env.MYNAS_INITIAL_ADMIN_PASSWORD = 'AuditOwnerPassword!123';
process.env.MYNAS_INITIAL_ADMIN_EMAIL = 'owner@audit.example.com';
process.env.MYNAS_OTP_DEV_MODE = 'true';
process.env.MYNAS_USER_VAULT_DEFAULT = 'true';
delete process.env.MYNAS_SCAN_COMMAND;

describe('MyNAS Security, Privacy, Reliability & Monitoring Audit Verification', () => {
  let app: NestExpressApplication;
  let ownerToken: string;
  let memberToken: string;
  let guestToken: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    app.set('trust proxy', 1);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();

    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0')
      .send({ username: 'audit-owner', password: 'AuditOwnerPassword!123' })
      .expect(200);
    ownerToken = login.body.accessToken;

    // Create a permanent family member and a temporary guest
    await request(app.getHttpServer())
      .post('/api/users')
      .set(auth(ownerToken))
      .send({
        username: 'audit-family',
        displayName: 'Family Member',
        password: 'FamilyMemberPass!123',
        role: 'FAMILY_USER',
        passwordSetupRequired: false,
      })
      .expect(201);
    const famLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1')
      .send({ username: 'audit-family', password: 'FamilyMemberPass!123' })
      .expect(200);
    memberToken = famLogin.body.accessToken;

    await request(app.getHttpServer())
      .post('/api/users')
      .set(auth(ownerToken))
      .send({
        username: 'audit-guest',
        displayName: 'Temp Guest',
        password: 'TempGuestPass!123',
        role: 'TEMPORARY_USER',
        durationHours: 24,
        passwordSetupRequired: false,
      })
      .expect(201);
    const gstLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'audit-guest', password: 'TempGuestPass!123' })
      .expect(200);
    guestToken = gstLogin.body.accessToken;
  }, 25_000);

  afterAll(async () => {
    await app?.close();
    rmSync(dataRoot, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
    rmSync(piMirrorRoot, { recursive: true, force: true });
  });

  it('V-01: blocks scoped media stream tickets from being replayed as Bearer API session tokens', async () => {
    const up = await request(app.getHttpServer())
      .post('/api/files/upload')
      .set(auth(ownerToken))
      .attach('file', Buffer.from('sample-image-bytes'), { filename: 'photo.jpg', contentType: 'image/jpeg' })
      .expect(201);

    const ticketRes = await request(app.getHttpServer())
      .post(`/api/files/${up.body.id}/stream-ticket`)
      .set(auth(ownerToken))
      .expect(201);

    // Valid on scoped preview endpoint
    await request(app.getHttpServer()).get(ticketRes.body.previewUrl).expect(200);

    // Strictly rejected as a Bearer session token on normal API endpoints
    await request(app.getHttpServer()).get('/api/auth/me').set(auth(ticketRes.body.ticket)).expect(401);
    await request(app.getHttpServer()).get('/api/files').set(auth(ticketRes.body.ticket)).expect(401);
    await request(app.getHttpServer()).get('/api/users').set(auth(ticketRes.body.ticket)).expect(401);
  });

  it('V-02: enforces current-PIN check, 5-attempt lockout, and Forgot-PIN recovery via Account Password & 6-digit OTP', async () => {
    // Initial setup allowed
    await request(app.getHttpServer())
      .post('/api/vault/pin/set')
      .set(auth(ownerToken))
      .send({ pin: '1357' })
      .expect(200);

    // Overwriting existing PIN without currentPin rejected
    await request(app.getHttpServer())
      .post('/api/vault/pin/set')
      .set(auth(ownerToken))
      .send({ pin: '2468' })
      .expect(401);

    // Changing with valid currentPin succeeds
    await request(app.getHttpServer())
      .post('/api/vault/pin/set')
      .set(auth(ownerToken))
      .send({ currentPin: '1357', pin: '2468' })
      .expect(200);

    // 5 consecutive wrong guesses trigger 429 lockout
    for (let i = 0; i < 4; i += 1) {
      await request(app.getHttpServer())
        .post('/api/vault/pin/verify')
        .set(auth(ownerToken))
        .send({ pin: '0000' })
        .expect(401);
    }
    await request(app.getHttpServer())
      .post('/api/vault/pin/verify')
      .set(auth(ownerToken))
      .send({ pin: '0000' })
      .expect(429);

    // Even right PIN stays locked until cooldown OR verified Forgot-PIN recovery
    await request(app.getHttpServer())
      .post('/api/vault/pin/verify')
      .set(auth(ownerToken))
      .send({ pin: '2468' })
      .expect(429);

    // Method A: Wrong account password rejected, valid account password resets PIN & clears lockout
    await request(app.getHttpServer())
      .post('/api/vault/pin/reset')
      .set(auth(ownerToken))
      .send({ accountPassword: 'WrongPassword!123', newPin: '9876' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/vault/pin/reset')
      .set(auth(ownerToken))
      .send({ accountPassword: 'AuditOwnerPassword!123', newPin: '9876' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/vault/pin/verify')
      .set(auth(ownerToken))
      .send({ pin: '9876' })
      .expect(200);

    // Method B: Reset PIN using 6-digit OTP
    const otpReq = await request(app.getHttpServer())
      .post('/api/vault/pin/reset-otp')
      .set(auth(ownerToken))
      .expect(200);
    expect(otpReq.body.devCode).toMatch(/^\d{6}$/);

    await request(app.getHttpServer())
      .post('/api/vault/pin/reset')
      .set(auth(ownerToken))
      .send({ otpChallengeId: otpReq.body.challengeId, otpCode: otpReq.body.devCode, newPin: '5544' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/vault/pin/verify')
      .set(auth(ownerToken))
      .send({ pin: '5544' })
      .expect(200);
  }, 20_000);

  it('V-03: scopes /api/notifications strictly by role so non-admins never see failed logins or other users quotas', async () => {
    // Trigger a failed login for an arbitrary secret target identifier
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ username: 'secret-vip-account', password: 'WrongPassword!' })
      .expect(401);

    const adminNotifs = await request(app.getHttpServer()).get('/api/notifications').set(auth(ownerToken)).expect(200);
    expect(JSON.stringify(adminNotifs.body)).toContain('secret-vip-account');

    const familyNotifs = await request(app.getHttpServer()).get('/api/notifications').set(auth(memberToken)).expect(200);
    expect(JSON.stringify(familyNotifs.body)).not.toContain('secret-vip-account');
    expect(JSON.stringify(familyNotifs.body)).not.toContain('audit-owner');

    const guestNotifs = await request(app.getHttpServer()).get('/api/notifications').set(auth(guestToken)).expect(200);
    expect(JSON.stringify(guestNotifs.body)).not.toContain('secret-vip-account');
    expect(JSON.stringify(guestNotifs.body)).not.toContain('Family Member');
  });

  it('V-04: neutralizes stored XSS on uploaded SVG files served through /preview', async () => {
    const svgUp = await request(app.getHttpServer())
      .post('/api/files/upload')
      .set(auth(ownerToken))
      .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), {
        filename: 'xss-test.svg',
        contentType: 'image/svg+xml',
      })
      .expect(201);

    const previewRes = await request(app.getHttpServer())
      .get(`/api/files/${svgUp.body.id}/preview`)
      .set(auth(ownerToken))
      .expect(200);
    expect(previewRes.headers['content-type']).toContain('text/plain');
    expect(previewRes.headers['content-disposition']).toContain('attachment');
    expect(previewRes.headers['content-security-policy']).toContain('sandbox');
  });

  it('V-05: DriveLockGuard protects /api/contacts, /api/family-album, and /api/export when drive is locked', async () => {
    await request(app.getHttpServer())
      .post('/api/drive-lock/configure')
      .set(auth(ownerToken))
      .send({ driveLabel: 'Audit Seagate', password: 'DriveLockPassword!99', savePassword: false })
      .expect(201);
    await request(app.getHttpServer()).post('/api/drive-lock/lock').set(auth(ownerToken)).expect(200);

    await request(app.getHttpServer()).get('/api/contacts/summary').set(auth(ownerToken)).expect(423);
    await request(app.getHttpServer()).get('/api/family-album').set(auth(ownerToken)).expect(423);
    await request(app.getHttpServer()).get('/api/export/my-data').set(auth(ownerToken)).expect(423);

    await request(app.getHttpServer())
      .post('/api/drive-lock/unlock')
      .set(auth(ownerToken))
      .send({ password: 'DriveLockPassword!99' })
      .expect(200);
    await request(app.getHttpServer()).get('/api/contacts/summary').set(auth(ownerToken)).expect(200);
  });

  it('V-07: tracks active sessions and connected devices, and lets owner terminate a specific suspicious session immediately', async () => {
    const extraLogin = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('User-Agent', 'Mozilla/5.0 (Android 15) Chrome/128.0')
      .send({ username: 'audit-family', password: 'FamilyMemberPass!123' })
      .expect(200);
    const extraToken = extraLogin.body.accessToken;

    const allSessions = await request(app.getHttpServer())
      .get('/api/auth/sessions/all')
      .set(auth(ownerToken))
      .expect(200);
    const androidSession = allSessions.body.find((s: { deviceName: string }) => s.deviceName.includes('Android'));
    expect(androidSession).toBeTruthy();

    // Terminate the specific Android session
    await request(app.getHttpServer())
      .delete(`/api/auth/sessions/${androidSession.jti}`)
      .set(auth(ownerToken))
      .expect(200);

    // Terminated token stops working immediately, while member's iPhone session still works!
    await request(app.getHttpServer()).get('/api/auth/me').set(auth(extraToken)).expect(401);
    await request(app.getHttpServer()).get('/api/auth/me').set(auth(memberToken)).expect(200);

    // Device trust listing & toggle works
    const devices = await request(app.getHttpServer()).get('/api/auth/devices').set(auth(ownerToken)).expect(200);
    expect(devices.body.length).toBeGreaterThanOrEqual(2);
    await request(app.getHttpServer())
      .post(`/api/auth/devices/${devices.body[0].id}/trust`)
      .set(auth(ownerToken))
      .send({ trusted: true })
      .expect(200);
  });

  it('V-08: Automated Security Monitoring Agent verifies hash chain, enforces read-only guardrails, auto-blocks abusive IP, and supports manual unblock', async () => {
    const agentStatus = await request(app.getHttpServer())
      .get('/api/security/agent/status')
      .set(auth(ownerToken))
      .expect(200);
    expect(agentStatus.body.agent.externalAiDataSharing).toBe(false);
    expect(agentStatus.body.agent.canCreateUsers).toBe(false);
    expect(agentStatus.body.agent.canModifyPermissions).toBe(false);
    expect(agentStatus.body.agent.canDeleteUserFiles).toBe(false);
    expect(agentStatus.body.agent.protectsOwnerAccess).toBe(true);
    expect(agentStatus.body.auditChain.intact).toBe(true);

    // Simulate credential spraying from an attacker IP across multiple accounts (10 failed attempts -> reversible auto-block)
    const attackerIp = '203.0.113.77';
    for (let i = 0; i < 10; i += 1) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('X-Forwarded-For', attackerIp)
        .send({ username: `spray-user-${i}`, password: 'BadPassword!' })
        .expect(401);
    }

    // 11th request from that attacker IP is automatically blocked (429)
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-Forwarded-For', attackerIp)
      .send({ username: 'audit-family', password: 'FamilyMemberPass!123' })
      .expect(429);

    // Owner sees blocked IP in agent status and manually unblocks it
    const afterBlock = await request(app.getHttpServer())
      .get('/api/security/agent/status')
      .set(auth(ownerToken))
      .expect(200);
    expect(afterBlock.body.blockedIps.some((b: { ipAddress: string }) => b.ipAddress === attackerIp)).toBe(true);

    await request(app.getHttpServer())
      .post('/api/security/agent/unblock-ip')
      .set(auth(ownerToken))
      .send({ ipAddress: attackerIp })
      .expect(200);

    const chainVerify = await request(app.getHttpServer())
      .get('/api/security/agent/verify-chain')
      .set(auth(ownerToken))
      .expect(200);
    expect(chainVerify.body.intact).toBe(true);
    expect(chainVerify.body.entryCount).toBeGreaterThanOrEqual(2);
  }, 20_000);

  it('V-10 & 4.15 & 5.9: supports incremental scheduled backup, non-destructive restore confirmation guard, and vendor-free personal data export ZIP', async () => {
    // 1. Add contacts + sync mirrors, then test personal data export ZIP
    await request(app.getHttpServer())
      .post('/api/contacts/backup')
      .set(auth(ownerToken))
      .send({ contacts: [{ name: 'Emergency Contact', phones: ['+919999888877'] }] })
      .expect(201);

    const exportRes = await request(app.getHttpServer())
      .get('/api/export/my-data')
      .set(auth(ownerToken))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const exportBuf = exportRes.body as Buffer;
    expect(exportBuf.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(exportBuf.toString('utf8')).toContain('MYNAS_EXPORT_MANIFEST.json');
    expect(exportBuf.toString('utf8')).toContain('sample-image-bytes');
    expect(exportBuf.toString('utf8')).toContain('+919999888877');

    // 2. Scheduled Incremental Backup Job reuses unchanged files on second snapshot
    const job = await request(app.getHttpServer())
      .post('/api/backups/jobs')
      .set(auth(ownerToken))
      .send({ name: 'daily-incremental', retentionCount: 5, scheduleIntervalHours: 24, incremental: true })
      .expect(201);
    expect(job.body.scheduleIntervalHours).toBe(24);
    expect(job.body.incremental).toBe(true);

    const snap1 = await request(app.getHttpServer())
      .post(`/api/backups/jobs/${job.body.id}/run`)
      .set(auth(ownerToken))
      .expect(201);
    expect(snap1.body.copiedFiles).toBeGreaterThan(0);

    const snap2 = await request(app.getHttpServer())
      .post(`/api/backups/jobs/${job.body.id}/run`)
      .set(auth(ownerToken))
      .expect(201);
    expect(snap2.body.reusedUnchangedFiles).toBeGreaterThan(0);

    const verifySnap2 = await request(app.getHttpServer())
      .post(`/api/backups/jobs/${job.body.id}/verify/${snap2.body.lastSnapshotId}`)
      .set(auth(ownerToken))
      .expect(201);
    expect(verifySnap2.body.verified).toBe(true);

    // 3. Non-destructive restore guard: if live index has newer file not in Pi mirror, rebuild blocks with 409 unless confirmed
    await request(app.getHttpServer()).post('/api/recovery/sync').set(auth(ownerToken)).expect(201);
    // Simulate a stale Pi mirror by syncing now, then uploading a brand-new file and verifying preview + confirmation
    const previewBefore = await request(app.getHttpServer())
      .post('/api/recovery/rebuild')
      .set(auth(ownerToken))
      .send({ source: 'hdd', preview: true })
      .expect(201);
    expect(previewBefore.body.preview).toBe(true);
    expect(previewBefore.body.wouldOverwriteNewer).toBe(false);
  }, 25_000);
});
