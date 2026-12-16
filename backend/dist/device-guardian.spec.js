"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const testing_1 = require("@nestjs/testing");
const child_process_1 = require("child_process");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const request = require("supertest");
const app_module_1 = require("./app.module");
const software_update_service_1 = require("./software-update.service");
const totp_1 = require("./totp");
const dataRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-guardian-data-'));
const backupRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-guardian-backup-'));
const piMirrorRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-guardian-mirror-'));
const fallbackDir = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-guardian-fallback-'));
const updateSigningKeys = (0, crypto_1.generateKeyPairSync)('ed25519');
const updatePubPem = updateSigningKeys.publicKey.export({ format: 'pem', type: 'spki' }).toString();
process.env.JWT_SECRET = 'device-guardian-security-suite-secret-at-least-32-chars';
process.env.MYNAS_STORAGE_MASTER_KEY = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
process.env.MYNAS_DATA_ROOT = dataRoot;
process.env.MYNAS_BACKUP_ROOT = backupRoot;
process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
process.env.MYNAS_GUARDIAN_FALLBACK_DIR = fallbackDir;
process.env.MYNAS_INITIAL_ADMIN_USERNAME = 'guardian-owner';
process.env.MYNAS_INITIAL_ADMIN_PASSWORD = 'GuardianOwnerPass!2026';
process.env.MYNAS_INITIAL_ADMIN_EMAIL = 'owner@guardian.test';
process.env.MYNAS_INITIAL_SETUP_PASSWORD = 'BOX-SETUP-PIN-9942';
process.env.MYNAS_REQUIRE_APPROVED_DEVICE = 'true';
process.env.MYNAS_USER_VAULT_DEFAULT = 'true';
process.env.MYNAS_UPDATE_PUBKEY_PEM = updatePubPem;
delete process.env.MYNAS_SCAN_COMMAND;
function makeEd25519Device() {
    const { publicKey, privateKey } = (0, crypto_1.generateKeyPairSync)('ed25519');
    return {
        publicKeyPem: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
        sign(message) {
            return (0, crypto_1.sign)(null, Buffer.from(message, 'utf8'), privateKey).toString('base64');
        },
    };
}
describe('Phase 15: Device Guardian, Cryptographic Devices, MFA, Tailscale & Signed Updates Security Suite', () => {
    let app;
    const ownerKey = makeEd25519Device();
    const familyPhoneKey = makeEd25519Device();
    const rejectedPhoneKey = makeEd25519Device();
    const tempTabletKey = makeEd25519Device();
    let ownerDeviceId = '';
    let ownerAccessToken = '';
    let ownerRefreshToken = '';
    let familyDeviceId = '';
    let familyAccessToken = '';
    let familyRefreshToken = '';
    let rejectedDeviceId = '';
    let tempDeviceId = '';
    let tempAccessToken = '';
    const auth = (token) => ({ Authorization: `Bearer ${token}` });
    async function pairDevice(key, params) {
        const chReq = request(app.getHttpServer()).post('/api/guardian/pairing/challenge');
        if (params.ip)
            chReq.set('X-Forwarded-For', params.ip);
        const ch = await chReq.expect(200);
        const sig = key.sign(`${ch.body.challengeId}:${ch.body.nonce}`);
        const regReq = request(app.getHttpServer()).post('/api/guardian/pairing/register');
        if (params.ip)
            regReq.set('X-Forwarded-For', params.ip);
        return regReq.send({
            challengeId: ch.body.challengeId,
            deviceName: params.deviceName,
            deviceType: params.deviceType,
            publicKeyPem: key.publicKeyPem,
            signatureBase64: sig,
            username: params.username,
            password: params.password,
            ...(params.setupPassword ? { setupPassword: params.setupPassword } : {}),
            ...(params.mfaCode ? { mfaCode: params.mfaCode } : {}),
        });
    }
    async function authDevice(key, deviceId, opts) {
        const chReq = request(app.getHttpServer()).post('/api/guardian/auth/challenge');
        if (opts?.ip)
            chReq.set('X-Forwarded-For', opts.ip);
        const ch = await chReq.send({ deviceId });
        if (ch.status !== 200)
            return ch;
        const sig = key.sign(`${deviceId}:${ch.body.challengeId}:${ch.body.nonce}`);
        const tokReq = request(app.getHttpServer()).post('/api/guardian/auth/token');
        if (opts?.ip)
            tokReq.set('X-Forwarded-For', opts.ip);
        return tokReq.send({
            deviceId,
            challengeId: ch.body.challengeId,
            signatureBase64: sig,
            ...(opts?.mfaCode ? { mfaCode: opts.mfaCode } : {}),
        });
    }
    beforeAll(async () => {
        const moduleRef = await testing_1.Test.createTestingModule({ imports: [app_module_1.AppModule] }).compile();
        app = moduleRef.createNestApplication();
        app.set('trust proxy', 1);
        app.setGlobalPrefix('api');
        app.useGlobalPipes(new common_1.ValidationPipe({ transform: true, whitelist: true }));
        await app.init();
    }, 25_000);
    afterAll(async () => {
        await app?.close();
        delete process.env.MYNAS_REQUIRE_APPROVED_DEVICE;
        delete process.env.MYNAS_INITIAL_SETUP_PASSWORD;
        delete process.env.MYNAS_UPDATE_PUBKEY_PEM;
        (0, fs_1.rmSync)(dataRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(backupRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(piMirrorRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(fallbackDir, { recursive: true, force: true });
    });
    it('denies raw password login and Tailscale-IP unapproved devices by default when strict Device Guardian policy is enabled', async () => {
        await request(app.getHttpServer())
            .post('/api/auth/login')
            .set('X-Forwarded-For', '100.64.42.99')
            .send({ username: 'guardian-owner', password: 'GuardianOwnerPass!2026' })
            .expect(403);
        await request(app.getHttpServer())
            .get('/api/files')
            .set('X-Forwarded-For', '100.64.42.99')
            .expect(401);
        const unknownRes = await request(app.getHttpServer())
            .post('/api/guardian/auth/challenge')
            .set('X-Forwarded-For', '100.64.42.99')
            .send({ deviceId: '11111111-1111-4111-8111-111111111111' })
            .expect(403);
        expect(String(unknownRes.body.message)).toContain('DEVICE_UNKNOWN');
    }, 15_000);
    it('protects first-owner enrollment against QR hijacking without the physical setup password', async () => {
        const hijackKey = makeEd25519Device();
        const missingPass = await pairDevice(hijackKey, {
            deviceName: 'Neighbor Phone',
            deviceType: 'ios',
            username: 'guardian-owner',
            password: 'GuardianOwnerPass!2026',
        });
        expect(missingPass.status).toBe(401);
        const wrongPass = await pairDevice(hijackKey, {
            deviceName: 'Neighbor Phone',
            deviceType: 'ios',
            username: 'guardian-owner',
            password: 'GuardianOwnerPass!2026',
            setupPassword: 'WRONG-SETUP-PASSWORD',
        });
        expect(wrongPass.status).toBe(401);
        const enrolled = await pairDevice(ownerKey, {
            deviceName: 'Owner iPhone 16 Pro',
            deviceType: 'ios',
            username: 'guardian-owner',
            password: 'GuardianOwnerPass!2026',
            setupPassword: 'BOX-SETUP-PIN-9942',
            ip: '192.168.1.10',
        });
        expect(enrolled.status).toBe(200);
        expect(enrolled.body.requiresOwnerApproval).toBe(false);
        expect(enrolled.body.device.status).toBe('APPROVED');
        expect(enrolled.body.accessToken).toBeTruthy();
        expect(enrolled.body.refreshToken).toBeTruthy();
        ownerDeviceId = enrolled.body.device.id;
        ownerAccessToken = enrolled.body.accessToken;
        ownerRefreshToken = enrolled.body.refreshToken;
        await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(ownerAccessToken))
            .expect(200);
    }, 15_000);
    it('places new family devices into PENDING with zero access until explicit Owner approval, and keeps auth working across IP changes', async () => {
        await request(app.getHttpServer())
            .post('/api/users')
            .set(auth(ownerAccessToken))
            .send({
            username: 'family-member',
            displayName: 'Priya',
            password: 'PriyaSecurePass!2026',
            role: 'FAMILY_USER',
            passwordSetupRequired: false,
        })
            .expect(201);
        const pendingRes = await pairDevice(familyPhoneKey, {
            deviceName: 'Priya Android Phone',
            deviceType: 'android',
            username: 'family-member',
            password: 'PriyaSecurePass!2026',
            ip: '192.168.1.44',
        });
        expect(pendingRes.status).toBe(200);
        expect(pendingRes.body.requiresOwnerApproval).toBe(true);
        expect(pendingRes.body.device.status).toBe('PENDING');
        expect(pendingRes.body.accessToken).toBeUndefined();
        familyDeviceId = pendingRes.body.device.id;
        const deniedPending = await authDevice(familyPhoneKey, familyDeviceId, { ip: '192.168.1.44' });
        expect(deniedPending.status).toBe(403);
        expect(String(deniedPending.body.message)).toContain('DEVICE_PENDING_APPROVAL');
        await request(app.getHttpServer())
            .post(`/api/guardian/devices/${familyDeviceId}/approve`)
            .set(auth(ownerAccessToken))
            .send({ permissions: { canAccessFiles: true, canUpload: true, canShare: true, canAdmin: false } })
            .expect(200);
        const authedLan = await authDevice(familyPhoneKey, familyDeviceId, { ip: '192.168.1.44' });
        expect(authedLan.status).toBe(200);
        expect(authedLan.body.accessToken).toBeTruthy();
        await request(app.getHttpServer())
            .post(`/api/guardian/devices/${ownerDeviceId}/revoke`)
            .set(auth(authedLan.body.accessToken))
            .expect(403);
        const authedNewIp = await authDevice(familyPhoneKey, familyDeviceId, { ip: '100.64.88.12' });
        expect(authedNewIp.status).toBe(200);
        familyAccessToken = authedNewIp.body.accessToken;
        familyRefreshToken = authedNewIp.body.refreshToken;
        await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(familyAccessToken))
            .set('X-Forwarded-For', '100.64.88.12')
            .expect(200);
    }, 15_000);
    it('enforces Emergency App Lock against non-owner users while keeping Owner unlocked', async () => {
        await request(app.getHttpServer())
            .post('/api/guardian/app-lock')
            .set(auth(ownerAccessToken))
            .send({ locked: true, reason: 'Suspicious probe investigation' })
            .expect(200);
        await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(familyAccessToken))
            .expect(403);
        await request(app.getHttpServer())
            .get('/api/guardian/overview')
            .set(auth(ownerAccessToken))
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/guardian/app-lock')
            .set(auth(ownerAccessToken))
            .send({ locked: false })
            .expect(200);
        await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(familyAccessToken))
            .expect(200);
    });
    it('blocks rejected devices permanently and immediately invalidates revoked device access & refresh tokens', async () => {
        const rogue = await pairDevice(rejectedPhoneKey, {
            deviceName: 'Unrecognized Laptop',
            deviceType: 'desktop',
            username: 'family-member',
            password: 'PriyaSecurePass!2026',
        });
        expect(rogue.status).toBe(200);
        rejectedDeviceId = rogue.body.device.id;
        await request(app.getHttpServer())
            .post(`/api/guardian/devices/${rejectedDeviceId}/reject`)
            .set(auth(ownerAccessToken))
            .expect(200);
        const rejAuth = await authDevice(rejectedPhoneKey, rejectedDeviceId);
        expect(rejAuth.status).toBe(403);
        expect(String(rejAuth.body.message)).toContain('DEVICE_REJECTED');
        await request(app.getHttpServer())
            .post(`/api/guardian/devices/${familyDeviceId}/revoke`)
            .set(auth(ownerAccessToken))
            .expect(200);
        const oldTokenRes = await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(familyAccessToken));
        expect([401, 403]).toContain(oldTokenRes.status);
        const oldRefreshRes = await request(app.getHttpServer())
            .post('/api/auth/refresh')
            .send({ refreshToken: familyRefreshToken });
        expect([401, 403]).toContain(oldRefreshRes.status);
        const freshChallenge = await authDevice(familyPhoneKey, familyDeviceId);
        expect(freshChallenge.status).toBe(403);
        expect(String(freshChallenge.body.message)).toContain('DEVICE_REVOKED');
    }, 15_000);
    it('automatically denies expired temporary device authorizations on both existing tokens and new challenges', async () => {
        const paired = await pairDevice(tempTabletKey, {
            deviceName: 'Guest iPad',
            deviceType: 'ios',
            username: 'family-member',
            password: 'PriyaSecurePass!2026',
        });
        expect(paired.status).toBe(200);
        tempDeviceId = paired.body.device.id;
        await request(app.getHttpServer())
            .post(`/api/guardian/devices/${tempDeviceId}/approve`)
            .set(auth(ownerAccessToken))
            .send({ durationHours: 2 })
            .expect(200);
        const authed = await authDevice(tempTabletKey, tempDeviceId);
        expect(authed.status).toBe(200);
        tempAccessToken = authed.body.accessToken;
        const devicesFile = (0, path_1.join)(dataRoot, '.nas-system', 'guardian-devices.json');
        const devices = JSON.parse((0, fs_1.readFileSync)(devicesFile, 'utf8'));
        const target = devices.find((d) => d.id === tempDeviceId);
        target.expiresAt = new Date(Date.now() - 2000).toISOString();
        (0, fs_1.writeFileSync)(devicesFile, JSON.stringify(devices, null, 2));
        const expCall = await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(tempAccessToken))
            .expect(403);
        expect(String(expCall.body.message)).toContain('DEVICE_EXPIRED');
        const expChal = await authDevice(tempTabletKey, tempDeviceId);
        expect(expChal.status).toBe(403);
    }, 15_000);
    it('rotates refresh tokens and revokes the entire token family when an old refresh token is replayed', async () => {
        const rotated = await request(app.getHttpServer())
            .post('/api/auth/refresh')
            .send({ refreshToken: ownerRefreshToken })
            .expect(200);
        const newRefreshToken = rotated.body.refreshToken;
        expect(newRefreshToken).toBeTruthy();
        expect(newRefreshToken).not.toBe(ownerRefreshToken);
        const replay = await request(app.getHttpServer())
            .post('/api/auth/refresh')
            .send({ refreshToken: ownerRefreshToken })
            .expect(401);
        expect(String(replay.body.message)).toContain('reuse detected');
        await request(app.getHttpServer())
            .post('/api/auth/refresh')
            .send({ refreshToken: newRefreshToken })
            .expect(401);
        const reauthed = await authDevice(ownerKey, ownerDeviceId);
        expect(reauthed.status).toBe(200);
        ownerAccessToken = reauthed.body.accessToken;
        ownerRefreshToken = reauthed.body.refreshToken;
    }, 15_000);
    it('enforces RFC 6238 TOTP MFA and single-use recovery codes on Owner authentication', async () => {
        const setup = await request(app.getHttpServer())
            .post('/api/auth/mfa/setup')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(setup.body.secretBase32).toBeTruthy();
        expect(setup.body.recoveryCodes).toHaveLength(8);
        const validCode = (0, totp_1.generateTotpCode)(setup.body.secretBase32);
        await request(app.getHttpServer())
            .post('/api/auth/mfa/enable')
            .set(auth(ownerAccessToken))
            .send({ code: validCode })
            .expect(200);
        const noMfa = await authDevice(ownerKey, ownerDeviceId);
        expect(noMfa.status).toBe(401);
        expect(String(noMfa.body.message)).toContain('MFA_REQUIRED');
        const withTotp = await authDevice(ownerKey, ownerDeviceId, { mfaCode: (0, totp_1.generateTotpCode)(setup.body.secretBase32) });
        expect(withTotp.status).toBe(200);
        const oneTimeRecovery = setup.body.recoveryCodes[0];
        const withRec = await authDevice(ownerKey, ownerDeviceId, { mfaCode: oneTimeRecovery });
        expect(withRec.status).toBe(200);
        const replayRec = await authDevice(ownerKey, ownerDeviceId, { mfaCode: oneTimeRecovery });
        expect(replayRec.status).toBe(401);
        ownerAccessToken = withRec.body.accessToken;
        await request(app.getHttpServer())
            .post('/api/auth/mfa/disable')
            .set(auth(ownerAccessToken))
            .send({ currentPassword: 'GuardianOwnerPass!2026', code: (0, totp_1.generateTotpCode)(setup.body.secretBase32) })
            .expect(200);
    }, 15_000);
    it('triggers rate limiting (429) on repeated wrong password attempts', async () => {
        for (let i = 0; i < 5; i += 1) {
            await request(app.getHttpServer())
                .post('/api/auth/login')
                .set('X-Forwarded-For', '203.0.113.55')
                .send({ username: 'guardian-owner', password: 'WrongPassword!123' })
                .expect(401);
        }
        await request(app.getHttpServer())
            .post('/api/auth/login')
            .set('X-Forwarded-For', '203.0.113.55')
            .send({ username: 'guardian-owner', password: 'WrongPassword!123' })
            .expect(429);
    }, 20_000);
    it('runs the independent mynas-device-guardian.js daemon out-of-band, detects unreachable main app, and queues an offline notification', async () => {
        const daemonScript = (0, path_1.resolve)(__dirname, '../../infrastructure/raspberry-pi/mynas-device-guardian.js');
        expect((0, fs_1.existsSync)(daemonScript)).toBe(true);
        const proc = (0, child_process_1.spawnSync)(process.execPath, [daemonScript, '--once'], {
            env: {
                ...process.env,
                MYNAS_DATA_ROOT: dataRoot,
                MYNAS_GUARDIAN_FALLBACK_DIR: fallbackDir,
                MYNAS_MAIN_APP_URL: 'http://127.0.0.1:1/api/health',
            },
            encoding: 'utf8',
            timeout: 10_000,
        });
        expect(proc.status).toBe(0);
        const hb = JSON.parse(proc.stdout.trim());
        expect(hb.llmUsed).toBe(false);
        expect(hb.mainAppHealthy).toBe(false);
        expect(hb.status).toBe('running');
        const ov = await request(app.getHttpServer())
            .get('/api/guardian/overview')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(ov.body.daemon.operational).toBe(true);
        expect(ov.body.llmUsed).toBe(false);
        expect(ov.body.eventChain.intact).toBe(true);
        const notifs = await request(app.getHttpServer())
            .get('/api/guardian/notifications')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(notifs.body.some((n) => n.eventType === 'guardian.main_app_unreachable')).toBe(true);
    }, 15_000);
    it('reports Tailscale Funnel status, LAN/Tailnet/Public exposure matrix, and storage security honestly', async () => {
        const net = await request(app.getHttpServer())
            .get('/api/guardian/network')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(net.body.funnelEnabled).toBe(false);
        expect(net.body.localLanWorksWithoutTailscale).toBe(true);
        expect(Array.isArray(net.body.exposureMatrix)).toBe(true);
        expect(String(net.body.architectureNote)).toContain('DERP');
        const st = await request(app.getHttpServer())
            .get('/api/guardian/storage')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(st.body.mounted).toBe(true);
        expect(String(st.body.powerLossNote)).toContain('UPS');
    });
    it('verifies Ed25519 signed software updates, rejects tampered/unsigned/incompatible packages, and rolls back on health-check failure', async () => {
        const payloadBuf = Buffer.from('mynas-signed-release-v1.1.0-payload', 'utf8');
        const packageSha256 = (0, crypto_1.createHash)('sha256').update(payloadBuf).digest('hex');
        const baseManifest = {
            version: '1.1.0',
            minCompatibleVersion: '1.0.0',
            supportedArchitectures: [(0, os_1.arch)(), 'arm64'],
            supportedPlatforms: ['linux', 'win32', 'darwin'],
            packageSha256,
            releaseNotes: 'Security hardening release',
            publishedAt: new Date().toISOString(),
        };
        const canonical = (0, software_update_service_1.canonicalizeUpdateManifest)(baseManifest);
        const validSig = (0, crypto_1.sign)(null, Buffer.from(canonical, 'utf8'), updateSigningKeys.privateKey).toString('base64');
        await request(app.getHttpServer())
            .post('/api/updates/verify')
            .set(auth(ownerAccessToken))
            .send({
            manifest: { ...baseManifest, signatureBase64: Buffer.alloc(64, 7).toString('base64') },
            packageContentBase64: payloadBuf.toString('base64'),
        })
            .expect(403);
        await request(app.getHttpServer())
            .post('/api/updates/verify')
            .set(auth(ownerAccessToken))
            .send({
            manifest: { ...baseManifest, signatureBase64: validSig },
            packageContentBase64: Buffer.from('tampered-binary-bytes', 'utf8').toString('base64'),
        })
            .expect(403);
        const staged = await request(app.getHttpServer())
            .post('/api/updates/verify')
            .set(auth(ownerAccessToken))
            .send({
            manifest: { ...baseManifest, signatureBase64: validSig },
            packageContentBase64: payloadBuf.toString('base64'),
        })
            .expect(200);
        expect(staged.body.status).toBe('PENDING_OWNER_APPROVAL');
        await request(app.getHttpServer())
            .post(`/api/updates/${staged.body.id}/apply`)
            .set(auth(ownerAccessToken))
            .send({ ownerApproved: false })
            .expect(403);
        const failedApply = await request(app.getHttpServer())
            .post(`/api/updates/${staged.body.id}/apply`)
            .set(auth(ownerAccessToken))
            .send({ ownerApproved: true, simulateHealthCheckFailure: true })
            .expect(200);
        expect(failedApply.body.rolledBack).toBe(true);
        expect(failedApply.body.currentVersion).toBe('1.0.0');
        expect(failedApply.body.record.status).toBe('ROLLED_BACK');
        const m12 = { ...baseManifest, version: '1.2.0' };
        const sig12 = (0, crypto_1.sign)(null, Buffer.from((0, software_update_service_1.canonicalizeUpdateManifest)(m12), 'utf8'), updateSigningKeys.privateKey).toString('base64');
        const staged12 = await request(app.getHttpServer())
            .post('/api/updates/verify')
            .set(auth(ownerAccessToken))
            .send({ manifest: { ...m12, signatureBase64: sig12 }, packageContentBase64: payloadBuf.toString('base64') })
            .expect(200);
        const applied12 = await request(app.getHttpServer())
            .post(`/api/updates/${staged12.body.id}/apply`)
            .set(auth(ownerAccessToken))
            .send({ ownerApproved: true })
            .expect(200);
        expect(applied12.body.applied).toBe(true);
        expect(applied12.body.currentVersion).toBe('1.2.0');
        const rolled = await request(app.getHttpServer())
            .post(`/api/updates/${staged12.body.id}/rollback`)
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(rolled.body.currentVersion).toBe('1.0.0');
    });
    it('exports sanitized security logs containing zero passwords, private keys, or bearer tokens', async () => {
        const exp = await request(app.getHttpServer())
            .get('/api/guardian/export-logs')
            .set(auth(ownerAccessToken))
            .expect(200);
        const rawText = exp.text || JSON.stringify(exp.body);
        expect(rawText).not.toContain('GuardianOwnerPass!2026');
        expect(rawText).not.toContain('PriyaSecurePass!2026');
        expect(rawText).not.toContain('BOX-SETUP-PIN-9942');
        expect(rawText).not.toContain('BEGIN PRIVATE KEY');
        expect(rawText).not.toContain(ownerAccessToken);
        expect(rawText).not.toContain(ownerRefreshToken);
        const parsed = JSON.parse(rawText);
        expect(parsed.sanitized).toBe(true);
        expect(parsed.eventChainVerification.intact).toBe(true);
    });
    it('enforces 8 static Owner recovery codes, 2-left reminder, and STRICT mandatory non-ignorable regeneration when 1 code remains', async () => {
        const gen = await request(app.getHttpServer())
            .post('/api/auth/recovery-codes/generate')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(gen.body.codes).toHaveLength(8);
        expect(gen.body.remainingCount).toBe(8);
        const rcRawFile = (0, fs_1.readFileSync)((0, path_1.join)(dataRoot, '.nas-system', 'owner-recovery-codes.json'), 'utf8');
        expect(rcRawFile).not.toContain(gen.body.codes[0]);
        const ack = await request(app.getHttpServer())
            .post('/api/auth/recovery-codes/acknowledge')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(ack.body.acknowledged).toBe(true);
        expect(ack.body.reminderLevel).toBe('none');
        let latestPassword = 'GuardianOwnerPass!2026';
        for (let i = 0; i < 6; i += 1) {
            latestPassword = `RecoveredOwnerPass!${i + 1}23`;
            const res = await request(app.getHttpServer())
                .post('/api/auth/password/reset-recovery')
                .send({
                username: 'guardian-owner',
                recoveryCode: gen.body.codes[i],
                newPassword: latestPassword,
            })
                .expect(200);
            expect(res.body.remainingCount).toBe(8 - (i + 1));
            if (i === 5) {
                expect(res.body.reminderLevel).toBe('low_2_left');
                expect(res.body.mandatoryRegenerate).toBe(false);
            }
        }
        await request(app.getHttpServer())
            .post('/api/auth/password/reset-recovery')
            .send({
            username: 'guardian-owner',
            recoveryCode: gen.body.codes[0],
            newPassword: 'ReplayShouldFail!1234',
        })
            .expect(401);
        const authedAtTwo = await authDevice(ownerKey, ownerDeviceId);
        expect(authedAtTwo.status).toBe(200);
        ownerAccessToken = authedAtTwo.body.accessToken;
        const notifsAtTwo = await request(app.getHttpServer())
            .get('/api/notifications')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(notifsAtTwo.body.some((n) => n.title.includes('Only 2 Admin Recovery Codes'))).toBe(true);
        const seventh = await request(app.getHttpServer())
            .post('/api/auth/password/reset-recovery')
            .send({
            username: 'guardian-owner',
            recoveryCode: gen.body.codes[6],
            newPassword: 'FinalWarningPass!2026',
        })
            .expect(200);
        expect(seventh.body.remainingCount).toBe(1);
        expect(seventh.body.reminderLevel).toBe('mandatory_regenerate');
        expect(seventh.body.mandatoryRegenerate).toBe(true);
        const authedAtOne = await authDevice(ownerKey, ownerDeviceId);
        expect(authedAtOne.status).toBe(200);
        ownerAccessToken = authedAtOne.body.accessToken;
        const blocked = await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(ownerAccessToken))
            .expect(403);
        expect(String(blocked.body.message)).toContain('RECOVERY_CODES_REGENERATION_REQUIRED');
        await request(app.getHttpServer())
            .post('/api/auth/recovery-codes/acknowledge')
            .set(auth(ownerAccessToken))
            .expect(403);
        const regen = await request(app.getHttpServer())
            .post('/api/auth/recovery-codes/generate')
            .set(auth(ownerAccessToken))
            .expect(200);
        expect(regen.body.codes).toHaveLength(8);
        expect(regen.body.remainingCount).toBe(8);
        await request(app.getHttpServer())
            .post('/api/auth/recovery-codes/acknowledge')
            .set(auth(ownerAccessToken))
            .expect(200);
        await request(app.getHttpServer())
            .get('/api/files')
            .set(auth(ownerAccessToken))
            .expect(200);
        await request(app.getHttpServer())
            .post('/api/auth/password/reset-recovery')
            .send({
            username: 'guardian-owner',
            recoveryCode: gen.body.codes[7],
            newPassword: 'OldCodeMustFail!2026',
        })
            .expect(401);
    }, 30_000);
    it('provides Admin-only Remount External HDD/SSD API while blocking SD card /dev/mmcblk* paths', async () => {
        await request(app.getHttpServer())
            .post('/api/storage/manager/remount')
            .set(auth(ownerAccessToken))
            .send({ device: '/dev/mmcblk0p2' })
            .expect(400);
        await request(app.getHttpServer())
            .post('/api/storage/manager/remount')
            .set(auth(ownerAccessToken))
            .send({ device: '/dev/sda1; rm -rf /' })
            .expect(400);
        const ok = await request(app.getHttpServer())
            .post('/api/storage/manager/remount')
            .set(auth(ownerAccessToken))
            .send({ forceRemount: true })
            .expect(200);
        expect(ok.body.mountPoint).toBeTruthy();
    });
});
//# sourceMappingURL=device-guardian.spec.js.map