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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const argon2 = require("argon2");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_types_1 = require("./auth.types");
const durable_fs_1 = require("./durable-fs");
const totp_1 = require("./totp");
const user_vault_service_1 = require("./user-vault.service");
let AuthService = class AuthService {
    jwtService;
    userVault;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    usersPath = (0, path_1.join)(this.root, '.mynas-users.json');
    revokedTokensPath = (0, path_1.join)(this.root, '.mynas-revoked-tokens.json');
    otpChallengesPath = (0, path_1.join)(this.systemRoot, 'otp-challenges.json');
    activeSessionsPath = (0, path_1.join)(this.systemRoot, 'active-sessions.json');
    trustedDevicesPath = (0, path_1.join)(this.systemRoot, 'trusted-devices.json');
    blockedIpsPath = (0, path_1.join)(this.systemRoot, 'blocked-ips.json');
    refreshTokensPath = (0, path_1.join)(this.systemRoot, 'refresh-tokens.json');
    userMfaPath = (0, path_1.join)(this.systemRoot, 'user-mfa.json');
    ownerRecoveryCodesPath = (0, path_1.join)(this.systemRoot, 'owner-recovery-codes.json');
    auditPath = (0, path_1.join)(this.root, '.mynas-auth-audit.jsonl');
    loginAttempts = new Map();
    ipLoginAttempts = new Map();
    otpRequests = new Map();
    lastSessionTouchMs = new Map();
    constructor(jwtService, userVault) {
        this.jwtService = jwtService;
        this.userVault = userVault;
        (0, fs_1.mkdirSync)(this.root, { recursive: true });
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.revokedTokensPath))
            this.writeJson(this.revokedTokensPath, []);
        if (!(0, fs_1.existsSync)(this.otpChallengesPath))
            this.writeJson(this.otpChallengesPath, []);
        if (!(0, fs_1.existsSync)(this.activeSessionsPath))
            this.writeJson(this.activeSessionsPath, []);
        if (!(0, fs_1.existsSync)(this.trustedDevicesPath))
            this.writeJson(this.trustedDevicesPath, []);
        if (!(0, fs_1.existsSync)(this.blockedIpsPath))
            this.writeJson(this.blockedIpsPath, []);
        if (!(0, fs_1.existsSync)(this.refreshTokensPath))
            this.writeJson(this.refreshTokensPath, []);
        if (!(0, fs_1.existsSync)(this.userMfaPath))
            this.writeJson(this.userMfaPath, []);
        if (!(0, fs_1.existsSync)(this.ownerRecoveryCodesPath))
            this.writeJson(this.ownerRecoveryCodesPath, []);
    }
    async onModuleInit() {
        await this.ensureUserStore();
    }
    async login(username, password, ipAddress, userAgent = 'Unknown Device', mfaCode, options) {
        const normalized = username.trim().toLowerCase();
        this.assertIpNotBlocked(ipAddress);
        this.checkRateLimit(this.loginAttempts, `${ipAddress}:${normalized}`, 5);
        this.checkRateLimit(this.ipLoginAttempts, ipAddress, 15);
        const user = this.findByIdentifier(normalized);
        const validPassword = user && user.passwordHash.startsWith('$argon2id$') && await argon2.verify(user.passwordHash, password);
        if (!user || !validPassword) {
            this.recordAttempt(this.loginAttempts, `${ipAddress}:${normalized}`);
            const ipCount = this.recordAttempt(this.ipLoginAttempts, ipAddress);
            this.audit('auth.login_failed', normalized || 'unknown', ipAddress, 'denied');
            if (ipCount >= 10 && !this.hasActiveAdminSessionFromIp(ipAddress)) {
                this.blockIp(ipAddress, `Automated block after ${ipCount} failed login attempts in 15 minutes`, 15, true);
            }
            throw new common_1.UnauthorizedException('Invalid username or password');
        }
        this.loginAttempts.delete(`${ipAddress}:${normalized}`);
        this.assertUserActive(user);
        if (process.env.MYNAS_REQUIRE_APPROVED_DEVICE === 'true' && !options?.skipApprovedDeviceGate) {
            this.audit('guardian.unknown_device_denied', user.id, ipAddress, `passwordLoginBlocked=true;ua=${userAgent.slice(0, 80)}`);
            throw new common_1.ForbiddenException('DEVICE_APPROVAL_REQUIRED: Unapproved devices are denied by default. Pair this device via Device Guardian QR enrollment and wait for Owner approval.');
        }
        this.assertMfaVerifiedIfEnabled(user.id, mfaCode, ipAddress);
        this.userVault?.onUserPasswordVerified(user.id, user.username, password);
        const { accessToken, jti, expiresAt } = await this.issueAccessToken(user);
        const device = this.recordDeviceAndSession(user, jti, expiresAt, ipAddress, userAgent);
        const refresh = this.createRefreshToken(user, null, device.deviceName);
        this.audit('auth.login_succeeded', user.id, ipAddress, `success;device=${device.deviceName};newDevice=${device.isNew}`);
        return {
            accessToken,
            refreshToken: refresh.rawToken,
            expiresAt,
            user: this.toPublicUser(user),
            deviceId: device.record.id,
            isNewDevice: device.isNew,
        };
    }
    async verifyCredentialsForPairing(username, password, ipAddress, mfaCode) {
        const normalized = username.trim().toLowerCase();
        this.assertIpNotBlocked(ipAddress);
        this.checkRateLimit(this.loginAttempts, `pair:${ipAddress}:${normalized}`, 5);
        this.checkRateLimit(this.ipLoginAttempts, ipAddress, 15);
        const user = this.findByIdentifier(normalized);
        const validPassword = user && user.passwordHash.startsWith('$argon2id$') && await argon2.verify(user.passwordHash, password);
        if (!user || !validPassword) {
            this.recordAttempt(this.loginAttempts, `pair:${ipAddress}:${normalized}`);
            this.recordAttempt(this.ipLoginAttempts, ipAddress);
            this.audit('auth.pairing_credentials_failed', normalized || 'unknown', ipAddress, 'denied');
            throw new common_1.UnauthorizedException('Invalid username or password');
        }
        this.loginAttempts.delete(`pair:${ipAddress}:${normalized}`);
        this.assertUserActive(user);
        this.assertMfaVerifiedIfEnabled(user.id, mfaCode, ipAddress);
        this.userVault?.onUserPasswordVerified(user.id, user.username, password);
        return this.toPublicUser(user);
    }
    async issueDeviceBoundTokens(userId, deviceId, deviceName, ipAddress, userAgent = 'Approved Device', mfaCode, skipMfaCheck = false) {
        this.assertIpNotBlocked(ipAddress);
        const user = this.readUsers().find((u) => u.id === userId);
        if (!user)
            throw new common_1.UnauthorizedException('Account is unavailable');
        this.assertUserActive(user);
        if (!skipMfaCheck) {
            this.assertMfaVerifiedIfEnabled(user.id, mfaCode, ipAddress);
        }
        const { accessToken, jti, expiresAt } = await this.issueAccessToken(user, deviceId, '15m', 15 * 60_000);
        const refresh = this.createRefreshToken(user, deviceId, deviceName);
        const now = new Date().toISOString();
        const liveSessions = this.readActiveSessions()
            .filter((s) => new Date(s.expiresAt).getTime() > Date.now())
            .slice(0, 199);
        const session = {
            jti,
            userId: user.id,
            username: user.username,
            displayName: user.displayName,
            role: user.role,
            ipAddress,
            userAgent: (userAgent || 'Approved Device').slice(0, 220),
            deviceId,
            deviceName,
            createdAt: now,
            lastSeenAt: now,
            expiresAt,
        };
        this.writeJson(this.activeSessionsPath, [session, ...liveSessions]);
        this.audit('auth.device_token_issued', user.id, ipAddress, `deviceId=${deviceId};device=${deviceName}`);
        return {
            accessToken,
            refreshToken: refresh.rawToken,
            expiresAt,
            user: this.toPublicUser(user),
            deviceId,
        };
    }
    async rotateRefreshToken(rawRefreshToken, ipAddress, userAgent = 'Unknown Device', verifyDeviceApproved) {
        this.assertIpNotBlocked(ipAddress);
        if (!rawRefreshToken || rawRefreshToken.length < 24) {
            throw new common_1.UnauthorizedException('Invalid refresh token');
        }
        const tokenHash = (0, crypto_1.createHash)('sha256').update(rawRefreshToken, 'utf8').digest('hex');
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const tokens = this.readRefreshTokens().filter((t) => new Date(t.expiresAt).getTime() > nowMs - 24 * 3600_000);
        const record = tokens.find((t) => t.tokenHash === tokenHash);
        if (!record) {
            this.audit('auth.refresh_failed', 'unknown', ipAddress, 'reason=not_found');
            throw new common_1.UnauthorizedException('Invalid or expired refresh token');
        }
        if (record.usedAt) {
            for (const item of tokens) {
                if (item.familyId === record.familyId)
                    item.revokedAt = nowIso;
            }
            this.writeJson(this.refreshTokensPath, tokens);
            if (record.deviceId) {
                this.revokeDeviceTokens(record.deviceId, 'security-agent', ipAddress, 'refresh_token_reuse_detected');
            }
            else {
                this.revokeUserSessions(record.userId);
            }
            this.audit('auth.refresh_token_reuse_detected', record.userId, ipAddress, `family=${record.familyId};deviceId=${record.deviceId ?? 'none'}`);
            throw new common_1.UnauthorizedException('Refresh token reuse detected. Session family has been revoked for security.');
        }
        if (record.revokedAt || new Date(record.expiresAt).getTime() <= nowMs) {
            this.audit('auth.refresh_failed', record.userId, ipAddress, 'reason=revoked_or_expired');
            throw new common_1.UnauthorizedException('Refresh token is revoked or expired');
        }
        const user = this.readUsers().find((u) => u.id === record.userId);
        if (!user || (user.sessionVersion ?? 0) !== record.sessionVersion) {
            record.revokedAt = nowIso;
            this.writeJson(this.refreshTokensPath, tokens);
            throw new common_1.UnauthorizedException('Session has been invalidated');
        }
        this.assertUserActive(user);
        if (record.deviceId && verifyDeviceApproved) {
            verifyDeviceApproved(record.deviceId, user.id, ipAddress);
        }
        record.usedAt = nowIso;
        this.writeJson(this.refreshTokensPath, tokens);
        const isDeviceBound = Boolean(record.deviceId);
        const { accessToken, jti, expiresAt } = await this.issueAccessToken(user, record.deviceId ?? undefined, isDeviceBound ? '15m' : '1h', isDeviceBound ? 15 * 60_000 : 60 * 60_000);
        const nextRefresh = this.createRefreshToken(user, record.deviceId, record.deviceName, record.familyId);
        const liveSessions = this.readActiveSessions()
            .filter((s) => new Date(s.expiresAt).getTime() > nowMs)
            .slice(0, 199);
        const session = {
            jti,
            userId: user.id,
            username: user.username,
            displayName: user.displayName,
            role: user.role,
            ipAddress,
            userAgent: (userAgent || record.deviceName).slice(0, 220),
            deviceId: record.deviceId ?? (0, crypto_1.createHash)('sha256').update(`${user.id}|${userAgent}`).digest('hex').slice(0, 24),
            deviceName: record.deviceName,
            createdAt: nowIso,
            lastSeenAt: nowIso,
            expiresAt,
        };
        this.writeJson(this.activeSessionsPath, [session, ...liveSessions]);
        this.audit('auth.refresh_rotated', user.id, ipAddress, `family=${record.familyId};deviceId=${record.deviceId ?? 'legacy'}`);
        return {
            accessToken,
            refreshToken: nextRefresh.rawToken,
            expiresAt,
            user: this.toPublicUser(user),
            deviceId: record.deviceId,
        };
    }
    revokeDeviceTokens(deviceId, actorId, ipAddress, reason = 'device_revoked') {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const sessions = this.readActiveSessions();
        const doomedSessions = sessions.filter((s) => s.deviceId === deviceId);
        if (doomedSessions.length > 0) {
            const revoked = this.readJson(this.revokedTokensPath).filter((t) => new Date(t.expiresAt).getTime() > nowMs);
            for (const s of doomedSessions) {
                revoked.push({ jti: s.jti, expiresAt: s.expiresAt });
            }
            this.writeJson(this.revokedTokensPath, revoked);
            this.writeJson(this.activeSessionsPath, sessions.filter((s) => s.deviceId !== deviceId));
        }
        const refreshTokens = this.readRefreshTokens();
        let revokedRefreshCount = 0;
        for (const rt of refreshTokens) {
            if (rt.deviceId === deviceId && !rt.revokedAt) {
                rt.revokedAt = nowIso;
                revokedRefreshCount += 1;
            }
        }
        if (revokedRefreshCount > 0) {
            this.writeJson(this.refreshTokensPath, refreshTokens);
        }
        this.audit('auth.device_tokens_revoked', actorId, ipAddress, `deviceId=${deviceId};sessions=${doomedSessions.length};refreshTokens=${revokedRefreshCount};reason=${reason}`);
        return { terminatedSessions: doomedSessions.length, revokedRefreshTokens: revokedRefreshCount };
    }
    getMfaStatus(userId) {
        const rec = this.readUserMfa().find((m) => m.userId === userId);
        return {
            enabled: Boolean(rec?.enabled),
            pendingSetup: Boolean(rec && !rec.enabled),
            enabledAt: rec?.enabledAt ?? null,
            remainingRecoveryCodes: rec?.recoveryCodeHashes?.length ?? 0,
        };
    }
    setupMfa(userId, ipAddress) {
        const user = this.readUsers().find((u) => u.id === userId);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        const secretBase32 = (0, totp_1.generateTotpSecret)();
        const recoveryCodes = (0, totp_1.generateRecoveryCodes)(8);
        const recoveryCodeHashes = recoveryCodes.map((c) => (0, crypto_1.createHash)('sha256').update(c.toUpperCase(), 'utf8').digest('hex'));
        const secretEnc = this.encryptMfaSecret(secretBase32);
        const records = this.readUserMfa().filter((m) => m.userId !== userId);
        records.push({
            userId,
            enabled: false,
            secretEnc,
            recoveryCodeHashes,
            setupAt: new Date().toISOString(),
            enabledAt: null,
        });
        this.writeJson(this.userMfaPath, records);
        this.audit('auth.mfa_setup_initiated', userId, ipAddress, 'pending_verification');
        return {
            secretBase32,
            otpauthUri: (0, totp_1.buildOtpAuthUri)(user.username, 'MyNAS', secretBase32),
            recoveryCodes,
            message: 'Scan the QR / enter secret in your authenticator app, save recovery codes offline, then verify a 6-digit code to enable MFA.',
        };
    }
    enableMfa(userId, code, ipAddress) {
        const records = this.readUserMfa();
        const rec = records.find((m) => m.userId === userId);
        if (!rec)
            throw new common_1.BadRequestException('Start MFA setup first before verifying');
        const secretBase32 = this.decryptMfaSecret(rec.secretEnc);
        if (!(0, totp_1.verifyTotpCode)(secretBase32, code, 1)) {
            this.audit('auth.mfa_enable_failed', userId, ipAddress, 'invalid_code');
            throw new common_1.UnauthorizedException('Invalid 6-digit Authenticator code');
        }
        rec.enabled = true;
        rec.enabledAt = new Date().toISOString();
        this.writeJson(this.userMfaPath, records);
        this.audit('auth.mfa_enabled', userId, ipAddress, 'totp_active');
        return { enabled: true, enabledAt: rec.enabledAt, remainingRecoveryCodes: rec.recoveryCodeHashes.length };
    }
    async disableMfa(userId, currentPassword, code, ipAddress) {
        const ok = await this.verifyUserPassword(userId, currentPassword, ipAddress, 'mfa-disable');
        if (!ok)
            throw new common_1.UnauthorizedException('Current password is incorrect');
        this.assertMfaVerifiedIfEnabled(userId, code, ipAddress);
        const records = this.readUserMfa().filter((m) => m.userId !== userId);
        this.writeJson(this.userMfaPath, records);
        this.audit('auth.mfa_disabled', userId, ipAddress, 'owner_verified');
        return { enabled: false };
    }
    getOwnerRecoveryCodesStatus(userId) {
        const rec = this.readOwnerRecoveryCodes().find((r) => r.userId === userId);
        if (!rec) {
            return {
                initialized: false,
                remainingCount: 0,
                totalIssued: 8,
                usedCount: 0,
                acknowledged: false,
                mustShowInitialSetup: true,
                reminderLevel: 'initial_setup',
                mandatoryRegenerate: false,
                generatedAt: null,
                lastUsedAt: null,
            };
        }
        const remainingCount = rec.codeHashes.length;
        const mandatoryRegenerate = remainingCount <= 1;
        const reminderLevel = mandatoryRegenerate
            ? 'mandatory_regenerate'
            : remainingCount <= 2
                ? 'low_2_left'
                : !rec.acknowledged
                    ? 'initial_setup'
                    : 'none';
        return {
            initialized: true,
            remainingCount,
            totalIssued: rec.totalIssued,
            usedCount: rec.usedCount,
            acknowledged: rec.acknowledged,
            mustShowInitialSetup: !rec.acknowledged,
            reminderLevel,
            mandatoryRegenerate,
            generatedAt: rec.generatedAt,
            lastUsedAt: rec.lastUsedAt,
        };
    }
    isMandatoryRecoveryRegenerationRequired(userId) {
        const rec = this.readOwnerRecoveryCodes().find((r) => r.userId === userId);
        return Boolean(rec && rec.codeHashes.length <= 1);
    }
    generateOwnerRecoveryCodes(userId, ipAddress, reason = 'owner_generated') {
        const user = this.readUsers().find((u) => u.id === userId);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        if (user.role !== auth_types_1.Role.ADMIN) {
            throw new common_1.ForbiddenException('Offline Emergency Recovery Codes are issued strictly for the Family Admin (Owner)');
        }
        const codes = (0, totp_1.generateRecoveryCodes)(8);
        const codeHashes = codes.map((c) => (0, crypto_1.createHash)('sha256').update(this.normalizeRecoveryCode(c), 'utf8').digest('hex'));
        const now = new Date().toISOString();
        const record = {
            userId: user.id,
            codeHashes,
            totalIssued: 8,
            usedCount: 0,
            acknowledged: false,
            generatedAt: now,
            lastUsedAt: null,
        };
        const others = this.readOwnerRecoveryCodes().filter((r) => r.userId !== user.id);
        this.writeJson(this.ownerRecoveryCodesPath, [record, ...others]);
        this.audit('auth.owner_recovery_codes_generated', user.id, ipAddress, `reason=${reason};issued=8`);
        return {
            codes,
            remainingCount: 8,
            totalIssued: 8,
            usedCount: 0,
            acknowledged: false,
            generatedAt: now,
        };
    }
    acknowledgeOwnerRecoveryCodes(userId, ipAddress) {
        const records = this.readOwnerRecoveryCodes();
        const rec = records.find((r) => r.userId === userId);
        if (!rec)
            throw new common_1.BadRequestException('Generate your 8 Emergency Recovery Codes first');
        if (rec.codeHashes.length <= 1) {
            throw new common_1.ForbiddenException('RECOVERY_CODES_REGENERATION_REQUIRED: You must regenerate a fresh set of 8 codes before continuing');
        }
        rec.acknowledged = true;
        this.writeJson(this.ownerRecoveryCodesPath, records);
        this.audit('auth.owner_recovery_codes_acknowledged', userId, ipAddress, `remaining=${rec.codeHashes.length}`);
        return this.getOwnerRecoveryCodesStatus(userId);
    }
    async resetOwnerPasswordWithRecoveryCode(identifier, recoveryCode, newPassword, ipAddress) {
        const normalized = identifier.trim().toLowerCase();
        if (!normalized)
            throw new common_1.BadRequestException('Admin username is required');
        if (newPassword.length < 12)
            throw new common_1.BadRequestException('New password must be at least 12 characters');
        this.assertIpNotBlocked(ipAddress);
        this.checkRateLimit(this.loginAttempts, `rec:${ipAddress}:${normalized}`, 5);
        this.checkRateLimit(this.ipLoginAttempts, ipAddress, 15);
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.username.toLowerCase() === normalized);
        if (!user || user.role !== auth_types_1.Role.ADMIN) {
            this.recordAttempt(this.loginAttempts, `rec:${ipAddress}:${normalized}`);
            this.recordAttempt(this.ipLoginAttempts, ipAddress);
            this.audit('auth.recovery_reset_failed', normalized, ipAddress, 'reason=not_admin_or_missing');
            throw new common_1.UnauthorizedException('Invalid Family Admin username or Emergency Recovery Code');
        }
        this.assertUserActive(user);
        const records = this.readOwnerRecoveryCodes();
        const rec = records.find((r) => r.userId === user.id);
        const cleaned = this.normalizeRecoveryCode(recoveryCode);
        if (!rec || rec.codeHashes.length === 0 || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleaned)) {
            this.recordAttempt(this.loginAttempts, `rec:${ipAddress}:${normalized}`);
            this.recordAttempt(this.ipLoginAttempts, ipAddress);
            this.audit('auth.recovery_reset_failed', user.id, ipAddress, 'reason=invalid_format_or_empty');
            throw new common_1.UnauthorizedException('Invalid Family Admin username or Emergency Recovery Code');
        }
        const providedHash = (0, crypto_1.createHash)('sha256').update(cleaned, 'utf8').digest('hex');
        const matchIdx = rec.codeHashes.findIndex((h) => {
            const a = Buffer.from(h, 'hex');
            const b = Buffer.from(providedHash, 'hex');
            return a.length === b.length && (0, crypto_1.timingSafeEqual)(a, b);
        });
        if (matchIdx === -1) {
            this.recordAttempt(this.loginAttempts, `rec:${ipAddress}:${normalized}`);
            this.recordAttempt(this.ipLoginAttempts, ipAddress);
            this.audit('auth.recovery_reset_failed', user.id, ipAddress, 'reason=code_mismatch');
            throw new common_1.UnauthorizedException('Invalid or already-used Emergency Recovery Code');
        }
        this.loginAttempts.delete(`rec:${ipAddress}:${normalized}`);
        rec.codeHashes.splice(matchIdx, 1);
        rec.usedCount += 1;
        rec.lastUsedAt = new Date().toISOString();
        this.writeJson(this.ownerRecoveryCodesPath, records);
        user.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
        user.passwordSetupRequired = false;
        user.sessionVersion = (user.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.revokeUserSessions(user.id);
        this.userVault?.syncPasswordWrap(user.id, user.username, newPassword);
        const remainingCount = rec.codeHashes.length;
        this.audit('auth.password_reset_recovery_code', user.id, ipAddress, `remainingCodes=${remainingCount};usedCount=${rec.usedCount};sessionsRevoked=true`);
        return {
            reset: true,
            remainingCount,
            usedCount: rec.usedCount,
            reminderLevel: remainingCount <= 1 ? 'mandatory_regenerate' : remainingCount <= 2 ? 'low_2_left' : 'none',
            mandatoryRegenerate: remainingCount <= 1,
            message: remainingCount <= 1
                ? `Password reset! WARNING: Only ${remainingCount} Emergency Recovery Code remaining — you will be required to regenerate 8 new codes immediately upon signing in.`
                : remainingCount <= 2
                    ? `Password reset! Reminder: Only ${remainingCount} Emergency Recovery Codes left — please regenerate a fresh set of 8 codes in Device Guardian.`
                    : `Password reset successfully! ${remainingCount} of 8 Emergency Recovery Codes remaining.`,
        };
    }
    normalizeRecoveryCode(raw) {
        const alnum = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (alnum.length === 8)
            return `${alnum.slice(0, 4)}-${alnum.slice(4, 8)}`;
        return (raw || '').trim().toUpperCase();
    }
    assertMfaVerifiedIfEnabled(userId, code, ipAddress) {
        const records = this.readUserMfa();
        const rec = records.find((m) => m.userId === userId && m.enabled);
        if (!rec)
            return;
        const provided = (code ?? '').trim();
        if (!provided) {
            this.audit('auth.mfa_required', userId, ipAddress, 'missing_code');
            throw new common_1.UnauthorizedException('MFA_REQUIRED: Enter your 6-digit Authenticator code or an 8-character recovery code');
        }
        const secretBase32 = this.decryptMfaSecret(rec.secretEnc);
        if ((0, totp_1.verifyTotpCode)(secretBase32, provided, 1)) {
            return;
        }
        const normalizedRecovery = provided.toUpperCase();
        const providedHash = (0, crypto_1.createHash)('sha256').update(normalizedRecovery, 'utf8').digest('hex');
        const idx = rec.recoveryCodeHashes.findIndex((h) => {
            const a = Buffer.from(h, 'hex');
            const b = Buffer.from(providedHash, 'hex');
            return a.length === b.length && (0, crypto_1.timingSafeEqual)(a, b);
        });
        if (idx !== -1) {
            rec.recoveryCodeHashes.splice(idx, 1);
            this.writeJson(this.userMfaPath, records);
            this.audit('auth.mfa_recovery_code_used', userId, ipAddress, `remaining=${rec.recoveryCodeHashes.length}`);
            return;
        }
        this.audit('auth.mfa_failed', userId, ipAddress, 'invalid_code');
        throw new common_1.UnauthorizedException('Invalid MFA Authenticator code or recovery code');
    }
    mfaEncryptionKey() {
        const material = process.env.MYNAS_MFA_KEY || process.env.JWT_SECRET || 'mynas-local-mfa-fallback-key';
        return (0, crypto_1.createHash)('sha256').update(`mynas-mfa-v1:${material}`, 'utf8').digest();
    }
    encryptMfaSecret(plain) {
        const iv = (0, crypto_1.randomBytes)(12);
        const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', this.mfaEncryptionKey(), iv);
        const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
        return { iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), ciphertext: enc.toString('hex') };
    }
    decryptMfaSecret(enc) {
        const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', this.mfaEncryptionKey(), Buffer.from(enc.iv, 'hex'));
        decipher.setAuthTag(Buffer.from(enc.tag, 'hex'));
        return Buffer.concat([decipher.update(Buffer.from(enc.ciphertext, 'hex')), decipher.final()]).toString('utf8');
    }
    createRefreshToken(user, deviceId, deviceName, familyId) {
        const rawToken = (0, crypto_1.randomBytes)(36).toString('base64url');
        const tokenHash = (0, crypto_1.createHash)('sha256').update(rawToken, 'utf8').digest('hex');
        const now = Date.now();
        const record = {
            id: crypto.randomUUID(),
            familyId: familyId ?? crypto.randomUUID(),
            tokenHash,
            userId: user.id,
            deviceId,
            deviceName,
            sessionVersion: user.sessionVersion ?? 0,
            createdAt: new Date(now).toISOString(),
            expiresAt: new Date(now + 14 * 86400_000).toISOString(),
            usedAt: null,
            revokedAt: null,
        };
        const existing = this.readRefreshTokens()
            .filter((t) => new Date(t.expiresAt).getTime() > now - 86400_000)
            .slice(0, 499);
        this.writeJson(this.refreshTokensPath, [record, ...existing]);
        return { rawToken, record };
    }
    revokeUserSessions(userId) {
        const nowMs = Date.now();
        const sessions = this.readActiveSessions();
        const doomed = sessions.filter((s) => s.userId === userId);
        if (doomed.length > 0) {
            const revoked = this.readJson(this.revokedTokensPath).filter((t) => new Date(t.expiresAt).getTime() > nowMs);
            for (const s of doomed)
                revoked.push({ jti: s.jti, expiresAt: s.expiresAt });
            this.writeJson(this.revokedTokensPath, revoked);
            this.writeJson(this.activeSessionsPath, sessions.filter((s) => s.userId !== userId));
        }
    }
    async verifyUserPassword(userId, password, ipAddress, reason = 'reauth') {
        this.checkRateLimit(this.loginAttempts, `reauth:${ipAddress}:${userId}`, 5);
        const user = this.readUsers().find((candidate) => candidate.id === userId);
        const valid = Boolean(user && user.passwordHash.startsWith('$argon2id$') && await argon2.verify(user.passwordHash, password));
        if (!valid) {
            this.recordAttempt(this.loginAttempts, `reauth:${ipAddress}:${userId}`);
            this.audit('auth.reauth_failed', userId, ipAddress, reason);
            return false;
        }
        this.loginAttempts.delete(`reauth:${ipAddress}:${userId}`);
        return true;
    }
    verifyPinResetOtp(userId, challengeId, code, ipAddress) {
        const user = this.consumeOtpChallenge(challengeId, code, 'PIN_RESET', ipAddress);
        if (user.id !== userId) {
            throw new common_1.ForbiddenException('OTP challenge does not belong to your account');
        }
        return true;
    }
    async requestOtp(identifier, purpose, ipAddress) {
        const normalized = identifier.trim().toLowerCase();
        if (!normalized)
            throw new common_1.BadRequestException('Username, email, or phone is required');
        this.checkRateLimit(this.otpRequests, `${ipAddress}:${normalized}`, 5);
        this.recordAttempt(this.otpRequests, `${ipAddress}:${normalized}`);
        const user = this.findByIdentifier(normalized);
        if (!user) {
            this.audit('auth.otp_requested', normalized, ipAddress, `purpose=${purpose};matched=false`);
            throw new common_1.NotFoundException('No matching MyNAS account found for that username, email, or phone');
        }
        this.assertUserActive(user);
        const code = String((0, crypto_1.randomInt)(100000, 1000000));
        const salt = (0, crypto_1.randomBytes)(16).toString('hex');
        const codeHash = this.hashOtp(salt, code);
        const channel = user.email && (normalized === user.email.toLowerCase() || !user.phone)
            ? 'email'
            : user.phone
                ? 'phone'
                : 'account';
        const maskedDestination = channel === 'email' && user.email
            ? this.maskEmail(user.email)
            : channel === 'phone' && user.phone
                ? this.maskPhone(user.phone)
                : user.username;
        const challenge = {
            id: crypto.randomUUID(),
            userId: user.id,
            purpose,
            channel,
            maskedDestination,
            salt,
            codeHash,
            expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            attempts: 0,
            used: false,
            createdAt: new Date().toISOString(),
        };
        const active = this.readOtpChallenges().filter((item) => new Date(item.expiresAt).getTime() > Date.now() && !item.used);
        this.writeJson(this.otpChallengesPath, [challenge, ...active]);
        let deliveryMode = 'unconfigured';
        const webhookUrl = process.env.MYNAS_OTP_WEBHOOK_URL?.trim();
        if (webhookUrl) {
            try {
                const res = await fetch(webhookUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(process.env.MYNAS_OTP_WEBHOOK_SECRET ? { 'X-MyNAS-Webhook-Secret': process.env.MYNAS_OTP_WEBHOOK_SECRET } : {}),
                    },
                    body: JSON.stringify({
                        channel,
                        to: channel === 'email' ? user.email : channel === 'phone' ? user.phone : user.username,
                        purpose,
                        code,
                        expiresMinutes: 5,
                    }),
                });
                if (!res.ok)
                    throw new Error(`Webhook status ${res.status}`);
                deliveryMode = 'webhook';
            }
            catch {
                this.audit('auth.otp_delivery_failed', user.id, ipAddress, `purpose=${purpose};channel=${channel}`);
                throw new common_1.ServiceUnavailableException('Unable to deliver OTP via configured gateway');
            }
        }
        else if (process.env.NODE_ENV !== 'production' && process.env.MYNAS_OTP_DEV_MODE === 'true') {
            deliveryMode = 'local-dev';
        }
        this.audit('auth.otp_requested', user.id, ipAddress, `purpose=${purpose};channel=${channel};delivery=${deliveryMode}`);
        return {
            challengeId: challenge.id,
            channel,
            maskedDestination,
            expiresInSeconds: 300,
            deliveryMode,
            ...(deliveryMode === 'local-dev' ? { devCode: code } : {}),
        };
    }
    async verifyOtpLogin(challengeId, code, ipAddress, userAgent = 'Unknown Device') {
        this.assertIpNotBlocked(ipAddress);
        if (process.env.MYNAS_REQUIRE_APPROVED_DEVICE === 'true') {
            this.audit('guardian.unknown_device_denied', 'otp-login', ipAddress, 'otpLoginBlockedByDeviceGuardian=true');
            throw new common_1.ForbiddenException('DEVICE_APPROVAL_REQUIRED: Unapproved devices must pair and receive Owner approval in Device Guardian');
        }
        const user = this.consumeOtpChallenge(challengeId, code, 'LOGIN', ipAddress);
        this.assertUserActive(user);
        const { accessToken, jti, expiresAt } = await this.issueAccessToken(user);
        const device = this.recordDeviceAndSession(user, jti, expiresAt, ipAddress, userAgent);
        const refresh = this.createRefreshToken(user, null, device.deviceName);
        this.audit('auth.login_succeeded', user.id, ipAddress, `method=otp;device=${device.deviceName};newDevice=${device.isNew}`);
        return { accessToken, refreshToken: refresh.rawToken, expiresAt, user: this.toPublicUser(user), deviceId: device.record.id, isNewDevice: device.isNew };
    }
    async confirmPasswordResetWithOtp(challengeId, code, newPassword, ipAddress) {
        if (newPassword.length < 12)
            throw new common_1.BadRequestException('Password must be at least 12 characters');
        const user = this.consumeOtpChallenge(challengeId, code, 'PASSWORD_RESET', ipAddress);
        const users = this.readUsers();
        const target = users.find((candidate) => candidate.id === user.id);
        if (!target)
            throw new common_1.NotFoundException('User not found');
        target.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
        target.passwordSetupRequired = false;
        target.sessionVersion = (target.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.userVault?.syncPasswordWrap(target.id, target.username, newPassword);
        this.audit('auth.password_reset_completed', target.id, ipAddress, 'method=otp;sessionsRevoked=true');
    }
    async issueStreamTicket(user, fileId) {
        const stored = this.readUsers().find((candidate) => candidate.id === user.id);
        if (!stored)
            throw new common_1.UnauthorizedException('Session is invalid');
        this.assertUserActive(stored);
        const ticket = await this.jwtService.signAsync({ type: 'stream', sub: stored.id, fileId, sv: stored.sessionVersion ?? 0, jti: crypto.randomUUID() }, { expiresIn: '5m' });
        return { ticket, expiresInSeconds: 300 };
    }
    async verifyStreamTicket(ticket, fileId) {
        try {
            const payload = await this.jwtService.verifyAsync(ticket);
            if (payload.type !== 'stream' || payload.fileId !== fileId) {
                throw new common_1.UnauthorizedException('Invalid stream ticket');
            }
            return await this.authenticate(payload);
        }
        catch (error) {
            if (error instanceof common_1.ForbiddenException || error instanceof common_1.UnauthorizedException)
                throw error;
            throw new common_1.UnauthorizedException('Invalid or expired stream ticket');
        }
    }
    async authenticate(payload) {
        if (!payload.sub || !payload.jti || this.isTokenRevoked(payload.jti))
            throw new common_1.UnauthorizedException('Session is invalid');
        const user = this.readUsers().find((candidate) => candidate.id === payload.sub);
        if (!user)
            throw new common_1.UnauthorizedException('Session is invalid');
        if ((payload.sv ?? 0) !== (user.sessionVersion ?? 0))
            throw new common_1.UnauthorizedException('Session is invalid');
        this.assertUserActive(user);
        this.touchSessionThrottled(payload.jti);
        return this.toPublicUser(user);
    }
    listActiveSessions(actor, includeAllForAdmin = false) {
        const now = Date.now();
        const revoked = new Set(this.readJson(this.revokedTokensPath).map((t) => t.jti));
        const usersById = new Map(this.readUsers().map((u) => [u.id, u]));
        const live = this.readActiveSessions().filter((s) => {
            if (new Date(s.expiresAt).getTime() <= now || revoked.has(s.jti))
                return false;
            const u = usersById.get(s.userId);
            return Boolean(u && u.enabled && (!u.expiresAt || new Date(u.expiresAt).getTime() > now));
        });
        if (includeAllForAdmin && actor.role === auth_types_1.Role.ADMIN)
            return live;
        return live.filter((s) => s.userId === actor.id);
    }
    terminateSession(actor, jti, ipAddress) {
        const sessions = this.readActiveSessions();
        const target = sessions.find((s) => s.jti === jti);
        if (!target)
            throw new common_1.NotFoundException('Active session not found');
        if (actor.role !== auth_types_1.Role.ADMIN && target.userId !== actor.id) {
            throw new common_1.ForbiddenException('You can only terminate your own sessions');
        }
        const revokedTokens = this.readJson(this.revokedTokensPath).filter((t) => new Date(t.expiresAt).getTime() > Date.now());
        revokedTokens.push({ jti: target.jti, expiresAt: target.expiresAt });
        this.writeJson(this.revokedTokensPath, revokedTokens);
        this.writeJson(this.activeSessionsPath, sessions.filter((s) => s.jti !== jti));
        this.audit('auth.session_terminated', actor.id, ipAddress, `targetUser=${target.userId};device=${target.deviceName};jti=${jti.slice(0, 8)}`);
        return { terminated: true, jti };
    }
    listDevices(actor, includeAllForAdmin = false) {
        const all = this.readTrustedDevices();
        if (includeAllForAdmin && actor.role === auth_types_1.Role.ADMIN)
            return all;
        return all.filter((d) => d.userId === actor.id);
    }
    setDeviceTrust(actor, deviceId, trusted, ipAddress) {
        const devices = this.readTrustedDevices();
        const target = devices.find((d) => d.id === deviceId);
        if (!target)
            throw new common_1.NotFoundException('Registered device not found');
        if (actor.role !== auth_types_1.Role.ADMIN && target.userId !== actor.id) {
            throw new common_1.ForbiddenException('You can only manage your own devices');
        }
        target.trusted = trusted;
        this.writeJson(this.trustedDevicesPath, devices);
        this.audit(trusted ? 'auth.device_trusted' : 'auth.device_untrusted', actor.id, ipAddress, `device=${target.deviceName};owner=${target.userId}`);
        return target;
    }
    removeDevice(actor, deviceId, ipAddress) {
        const devices = this.readTrustedDevices();
        const target = devices.find((d) => d.id === deviceId);
        if (!target)
            throw new common_1.NotFoundException('Registered device not found');
        if (actor.role !== auth_types_1.Role.ADMIN && target.userId !== actor.id) {
            throw new common_1.ForbiddenException('You can only remove your own devices');
        }
        this.writeJson(this.trustedDevicesPath, devices.filter((d) => d.id !== deviceId));
        const sessions = this.readActiveSessions();
        const doomed = sessions.filter((s) => s.deviceId === deviceId);
        if (doomed.length) {
            const revoked = this.readJson(this.revokedTokensPath).filter((t) => new Date(t.expiresAt).getTime() > Date.now());
            for (const s of doomed)
                revoked.push({ jti: s.jti, expiresAt: s.expiresAt });
            this.writeJson(this.revokedTokensPath, revoked);
            this.writeJson(this.activeSessionsPath, sessions.filter((s) => s.deviceId !== deviceId));
        }
        this.audit('auth.device_removed', actor.id, ipAddress, `device=${target.deviceName};terminatedSessions=${doomed.length}`);
    }
    listBlockedIps() {
        const now = Date.now();
        return this.readBlockedIps().filter((entry) => new Date(entry.expiresAt).getTime() > now);
    }
    blockIp(ipAddress, reason, durationMinutes = 15, automated = true) {
        if (!ipAddress || ipAddress === 'unknown') {
            throw new common_1.BadRequestException('Valid IP address is required');
        }
        const now = Date.now();
        const active = this.readBlockedIps().filter((entry) => new Date(entry.expiresAt).getTime() > now && entry.ipAddress !== ipAddress);
        const record = {
            ipAddress,
            reason: reason.slice(0, 200),
            blockedAt: new Date(now).toISOString(),
            expiresAt: new Date(now + durationMinutes * 60_000).toISOString(),
            automated,
        };
        this.writeJson(this.blockedIpsPath, [record, ...active]);
        this.audit('security.ip_blocked', automated ? 'security-agent' : 'admin', ipAddress, `${record.reason} (${durationMinutes}m)`);
        return record;
    }
    unblockIp(ipAddress, actorId) {
        const existing = this.readBlockedIps();
        const next = existing.filter((entry) => entry.ipAddress !== ipAddress);
        this.writeJson(this.blockedIpsPath, next);
        this.ipLoginAttempts.delete(ipAddress);
        for (const key of [...this.loginAttempts.keys()]) {
            if (key.startsWith(`${ipAddress}:`))
                this.loginAttempts.delete(key);
        }
        this.audit('security.ip_unblocked', actorId, ipAddress, 'manual-override');
        return { unblocked: true, ipAddress };
    }
    assertIpNotBlocked(ipAddress) {
        const active = this.listBlockedIps().find((entry) => entry.ipAddress === ipAddress);
        if (active) {
            throw new common_1.HttpException(`Access from this IP is temporarily blocked due to repeated failed attempts until ${active.expiresAt}. Owner can unblock in Security Dashboard.`, common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
    }
    hasActiveAdminSessionFromIp(ipAddress) {
        const now = Date.now();
        return this.readActiveSessions().some((s) => s.role === auth_types_1.Role.ADMIN && s.ipAddress === ipAddress && new Date(s.expiresAt).getTime() > now);
    }
    listUsers() {
        return this.readUsers().map((user) => this.toManagedUser(user));
    }
    listManagedUsers(actor) {
        if (actor.role === auth_types_1.Role.ADMIN)
            return this.listUsers();
        if (actor.role === auth_types_1.Role.FAMILY_USER) {
            return this.readUsers()
                .filter((user) => user.role === auth_types_1.Role.TEMPORARY_USER && user.createdByUserId === actor.id)
                .map((user) => this.toManagedUser(user));
        }
        throw new common_1.ForbiddenException('Your role cannot view managed users');
    }
    getUser(id) {
        const user = this.readUsers().find((candidate) => candidate.id === id);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        return this.toManagedUser(user);
    }
    listActiveFamilyMembers() {
        return this.readUsers().filter((user) => user.enabled && (!user.expiresAt || new Date(user.expiresAt).getTime() > Date.now()))
            .map((user) => ({ id: user.id, username: user.username, displayName: user.displayName, role: user.role }));
    }
    async createUser(input, actorId, ipAddress, actorUsername) {
        const username = this.normalizeUsername(input.username);
        const email = this.normalizeEmail(input.email);
        const phone = this.normalizePhone(input.phone);
        const users = this.readUsers();
        if (users.some((user) => user.username === username))
            throw new common_1.ConflictException('That username is already in use');
        if (email && users.some((user) => user.email?.toLowerCase() === email))
            throw new common_1.ConflictException('That email is already in use');
        if (phone && users.some((user) => user.phone === phone))
            throw new common_1.ConflictException('That phone number is already in use');
        const expiresAt = this.validateExpiry(input.role, input.expiresAt);
        const defaultPermissions = input.role === auth_types_1.Role.FAMILY_USER
            ? {
                canCreateTempUsers: input.permissions?.canCreateTempUsers ?? true,
                canManageOwnTempUsers: input.permissions?.canManageOwnTempUsers ?? true,
                canCreateShares: input.permissions?.canCreateShares ?? true,
            }
            : input.permissions;
        const user = {
            id: crypto.randomUUID(),
            username,
            displayName: input.displayName?.trim() || input.username.trim(),
            ...(email ? { email } : {}),
            ...(phone ? { phone } : {}),
            passwordHash: await argon2.hash(input.password, { type: argon2.argon2id }),
            role: input.role,
            expiresAt,
            enabled: input.enabled ?? true,
            passwordSetupRequired: input.passwordSetupRequired ?? true,
            createdByUserId: actorId,
            createdByUsername: actorUsername,
            ...(defaultPermissions ? { permissions: defaultPermissions } : {}),
            createdAt: new Date().toISOString(),
            sessionVersion: 0,
        };
        users.push(user);
        this.writeJson(this.usersPath, users);
        const enableVault = input.folderEncryptionEnabled ?? (process.env.MYNAS_USER_VAULT_DEFAULT === 'true');
        if (enableVault) {
            this.userVault?.enableVaultForUser(user.id, user.username, input.password);
        }
        this.audit(user.role === auth_types_1.Role.TEMPORARY_USER ? 'user.temp_created' : 'user.created', actorId, ipAddress, `user=${user.id};username=${user.username};role=${user.role};createdBy=${actorUsername ?? actorId};enabled=${user.enabled}`);
        return this.toManagedUser(user);
    }
    async createDelegatedTempUser(actor, input, ipAddress) {
        if (actor.role !== auth_types_1.Role.ADMIN && !(actor.role === auth_types_1.Role.FAMILY_USER && actor.permissions?.canCreateTempUsers)) {
            throw new common_1.ForbiddenException('You do not have permission to create temporary users');
        }
        return this.createUser({ ...input, role: auth_types_1.Role.TEMPORARY_USER }, actor.id, ipAddress, actor.username);
    }
    async extendTemporaryUser(actor, id, newExpiresAt, ipAddress) {
        const users = this.readUsers();
        const target = users.find((candidate) => candidate.id === id);
        if (!target)
            throw new common_1.NotFoundException('User not found');
        if (target.role !== auth_types_1.Role.TEMPORARY_USER)
            throw new common_1.BadRequestException('Only temporary users can have their access extended');
        this.assertCanManageTempUser(actor, target);
        const validated = this.validateExpiry(auth_types_1.Role.TEMPORARY_USER, newExpiresAt);
        const oldExpiry = target.expiresAt ?? 'none';
        target.expiresAt = validated;
        target.enabled = true;
        this.writeJson(this.usersPath, users);
        this.audit('user.temp_extended', actor.id, ipAddress, `user=${target.id};oldExpiry=${oldExpiry};newExpiry=${validated}`);
        return this.toManagedUser(target);
    }
    async revokeTemporaryUser(actor, id, ipAddress) {
        const users = this.readUsers();
        const target = users.find((candidate) => candidate.id === id);
        if (!target)
            throw new common_1.NotFoundException('User not found');
        if (target.role !== auth_types_1.Role.TEMPORARY_USER)
            throw new common_1.BadRequestException('Use administrator user management for permanent accounts');
        this.assertCanManageTempUser(actor, target);
        target.enabled = false;
        target.sessionVersion = (target.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.audit('user.temp_revoked', actor.id, ipAddress, `user=${target.id};sessionsRevoked=true`);
        return this.toManagedUser(target);
    }
    async updateProfile(userId, input, ipAddress) {
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.id === userId);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        if (input.displayName !== undefined) {
            const trimmed = input.displayName.trim();
            if (!trimmed)
                throw new common_1.BadRequestException('Display name cannot be empty');
            user.displayName = trimmed.slice(0, 100);
        }
        if (Object.prototype.hasOwnProperty.call(input, 'email')) {
            const email = input.email ? this.normalizeEmail(input.email) : undefined;
            if (email && users.some((candidate) => candidate.id !== userId && candidate.email?.toLowerCase() === email)) {
                throw new common_1.ConflictException('That email is already in use');
            }
            user.email = email;
        }
        if (Object.prototype.hasOwnProperty.call(input, 'phone')) {
            const phone = input.phone ? this.normalizePhone(input.phone) : undefined;
            if (phone && users.some((candidate) => candidate.id !== userId && candidate.phone === phone)) {
                throw new common_1.ConflictException('That phone number is already in use');
            }
            user.phone = phone;
        }
        this.writeJson(this.usersPath, users);
        this.audit('auth.profile_updated', user.id, ipAddress, 'success');
        return this.toPublicUser(user);
    }
    async updateUser(id, input, actorId, ipAddress) {
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.id === id);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        const role = input.role ?? user.role;
        const expiryWasProvided = Object.prototype.hasOwnProperty.call(input, 'expiresAt');
        const expiresAt = this.validateExpiry(role, expiryWasProvided ? input.expiresAt ?? undefined : user.expiresAt);
        const enabled = input.enabled ?? user.enabled;
        const username = input.username === undefined ? user.username : this.normalizeUsername(input.username);
        if (username !== user.username && users.some((candidate) => candidate.username === username)) {
            throw new common_1.ConflictException('That username is already in use');
        }
        if (Object.prototype.hasOwnProperty.call(input, 'email')) {
            const email = input.email ? this.normalizeEmail(input.email) : undefined;
            if (email && users.some((candidate) => candidate.id !== id && candidate.email?.toLowerCase() === email)) {
                throw new common_1.ConflictException('That email is already in use');
            }
            user.email = email;
        }
        if (Object.prototype.hasOwnProperty.call(input, 'phone')) {
            const phone = input.phone ? this.normalizePhone(input.phone) : undefined;
            if (phone && users.some((candidate) => candidate.id !== id && candidate.phone === phone)) {
                throw new common_1.ConflictException('That phone number is already in use');
            }
            user.phone = phone;
        }
        this.assertNotLastEnabledAdmin(users, user, role, enabled, false);
        const securityChanged = user.role !== role || user.expiresAt !== expiresAt || user.enabled !== enabled || input.password !== undefined;
        user.role = role;
        user.username = username;
        user.expiresAt = expiresAt;
        user.enabled = enabled;
        if (input.displayName !== undefined)
            user.displayName = input.displayName.trim();
        if (input.permissions !== undefined)
            user.permissions = { ...(user.permissions ?? {}), ...input.permissions };
        if (input.password !== undefined) {
            user.passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
            this.userVault?.syncPasswordWrap(user.id, user.username, input.password);
        }
        if (securityChanged)
            user.sessionVersion = (user.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.audit('user.updated', actorId, ipAddress, `user=${user.id};role=${user.role};enabled=${user.enabled};sessionsRevoked=${securityChanged}`);
        return this.toManagedUser(user);
    }
    async disableUser(id, actorId, ipAddress) {
        return this.updateUser(id, { enabled: false }, actorId, ipAddress);
    }
    async enableUser(id, actorId, ipAddress) {
        return this.updateUser(id, { enabled: true }, actorId, ipAddress);
    }
    async resetUserPassword(id, temporaryPassword, actorId, ipAddress) {
        if (temporaryPassword.length < 12)
            throw new common_1.BadRequestException('Temporary password must be at least 12 characters');
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.id === id);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        user.passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
        user.passwordSetupRequired = true;
        user.sessionVersion = (user.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.userVault?.syncPasswordWrap(user.id, user.username, temporaryPassword);
        this.audit('user.password_reset', actorId, ipAddress, `user=${user.id};sessionsRevoked=true`);
        return this.toManagedUser(user);
    }
    async completePasswordSetup(userId, password, ipAddress) {
        if (password.length < 12)
            throw new common_1.BadRequestException('Password must be at least 12 characters');
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.id === userId);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        user.passwordHash = await argon2.hash(password, { type: argon2.argon2id });
        user.passwordSetupRequired = false;
        user.sessionVersion = (user.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.userVault?.syncPasswordWrap(user.id, user.username, password);
        this.audit('auth.password_setup_completed', user.id, ipAddress, 'success');
    }
    async changePassword(userId, currentPassword, newPassword, ipAddress) {
        if (newPassword.length < 12)
            throw new common_1.BadRequestException('Password must be at least 12 characters');
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.id === userId);
        if (!user || !user.passwordHash.startsWith('$argon2id$') || !await argon2.verify(user.passwordHash, currentPassword)) {
            throw new common_1.UnauthorizedException('Current password is incorrect');
        }
        user.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
        user.passwordSetupRequired = false;
        user.sessionVersion = (user.sessionVersion ?? 0) + 1;
        this.writeJson(this.usersPath, users);
        this.userVault?.syncPasswordWrap(user.id, user.username, newPassword, currentPassword);
        this.audit('auth.password_changed', user.id, ipAddress, 'success;sessionsRevoked=true');
    }
    deleteUser(id, actorId, ipAddress) {
        const users = this.readUsers();
        const user = users.find((candidate) => candidate.id === id);
        if (!user)
            throw new common_1.NotFoundException('User not found');
        this.assertNotLastEnabledAdmin(users, user, user.role, false, true);
        this.writeJson(this.usersPath, users.filter((candidate) => candidate.id !== id));
        this.audit('user.deleted', actorId, ipAddress, `user=${user.id};role=${user.role}`);
    }
    auditEvents() {
        if (!(0, fs_1.existsSync)(this.auditPath))
            return [];
        return (0, fs_1.readFileSync)(this.auditPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    }
    logout(jti, expiresAt, userId, ipAddress) {
        const revokedTokens = this.readJson(this.revokedTokensPath).filter((token) => new Date(token.expiresAt).getTime() > Date.now());
        revokedTokens.push({ jti, expiresAt: new Date(expiresAt * 1000).toISOString() });
        this.writeJson(this.revokedTokensPath, revokedTokens);
        const sessions = this.readActiveSessions().filter((s) => s.jti !== jti);
        this.writeJson(this.activeSessionsPath, sessions);
        this.audit('auth.logout', userId, ipAddress, 'success');
    }
    async issueAccessToken(user, deviceId, expiresIn = '1h', ttlMs = 60 * 60 * 1000) {
        const jti = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + ttlMs).toISOString();
        const accessToken = await this.jwtService.signAsync({
            type: 'access',
            sub: user.id,
            username: user.username,
            role: user.role,
            jti,
            sv: user.sessionVersion ?? 0,
            ...(deviceId ? { did: deviceId } : {}),
        }, { expiresIn });
        return { accessToken, jti, expiresAt };
    }
    parseFriendlyDeviceName(userAgent) {
        const ua = (userAgent || '').trim();
        if (!ua || ua === 'Unknown Device')
            return 'API / Unknown Client';
        const os = /iPhone/i.test(ua) ? 'iPhone'
            : /iPad/i.test(ua) ? 'iPad'
                : /Android/i.test(ua) ? 'Android'
                    : /Windows/i.test(ua) ? 'Windows PC'
                        : /Macintosh|Mac OS/i.test(ua) ? 'Mac'
                            : /Linux/i.test(ua) ? 'Linux'
                                : 'Device';
        const client = /Expo|okhttp|CFNetwork|MyNAS/i.test(ua) ? 'MyNAS App'
            : /Edg\//i.test(ua) ? 'Edge'
                : /Chrome\//i.test(ua) ? 'Chrome'
                    : /Safari\//i.test(ua) ? 'Safari'
                        : /Firefox\//i.test(ua) ? 'Firefox'
                            : 'Client';
        return `${os} · ${client}`;
    }
    recordDeviceAndSession(user, jti, expiresAt, ipAddress, userAgent) {
        const cleanUa = (userAgent || 'Unknown Device').slice(0, 220);
        const deviceName = this.parseFriendlyDeviceName(cleanUa);
        const deviceId = (0, crypto_1.createHash)('sha256').update(`${user.id}|${cleanUa}`).digest('hex').slice(0, 24);
        const now = new Date().toISOString();
        const devices = this.readTrustedDevices();
        let existing = devices.find((d) => d.id === deviceId);
        const isNew = !existing;
        if (existing) {
            existing.lastIpAddress = ipAddress;
            existing.lastSeenAt = now;
            existing.deviceName = deviceName;
        }
        else {
            existing = {
                id: deviceId,
                userId: user.id,
                username: user.username,
                deviceName,
                userAgent: cleanUa,
                lastIpAddress: ipAddress,
                trusted: user.role === auth_types_1.Role.ADMIN && !devices.some((d) => d.userId === user.id),
                firstSeenAt: now,
                lastSeenAt: now,
            };
            devices.unshift(existing);
            this.audit('auth.new_device_seen', user.id, ipAddress, `device=${deviceName};deviceId=${deviceId}`);
        }
        this.writeJson(this.trustedDevicesPath, devices.slice(0, 200));
        const liveSessions = this.readActiveSessions()
            .filter((s) => new Date(s.expiresAt).getTime() > Date.now())
            .slice(0, 199);
        const session = {
            jti,
            userId: user.id,
            username: user.username,
            displayName: user.displayName,
            role: user.role,
            ipAddress,
            userAgent: cleanUa,
            deviceId,
            deviceName,
            createdAt: now,
            lastSeenAt: now,
            expiresAt,
        };
        this.writeJson(this.activeSessionsPath, [session, ...liveSessions]);
        return { record: existing, isNew, deviceName };
    }
    touchSessionThrottled(jti) {
        const now = Date.now();
        const prev = this.lastSessionTouchMs.get(jti) ?? 0;
        if (now - prev < 60_000)
            return;
        this.lastSessionTouchMs.set(jti, now);
        try {
            const sessions = this.readActiveSessions();
            const target = sessions.find((s) => s.jti === jti);
            if (target) {
                target.lastSeenAt = new Date(now).toISOString();
                this.writeJson(this.activeSessionsPath, sessions);
            }
        }
        catch {
        }
    }
    consumeOtpChallenge(challengeId, code, expectedPurpose, ipAddress) {
        const cleanedCode = code.trim();
        if (!/^\d{6}$/.test(cleanedCode))
            throw new common_1.UnauthorizedException('Invalid 6-digit verification code');
        const challenges = this.readOtpChallenges();
        const challenge = challenges.find((item) => item.id === challengeId);
        if (!challenge || challenge.used || challenge.purpose !== expectedPurpose || new Date(challenge.expiresAt).getTime() <= Date.now()) {
            this.audit('auth.otp_failed', challenge?.userId ?? 'unknown', ipAddress, `purpose=${expectedPurpose};reason=expired_or_missing`);
            throw new common_1.UnauthorizedException('OTP is invalid or has expired');
        }
        if (challenge.attempts >= 5) {
            challenge.used = true;
            this.writeJson(this.otpChallengesPath, challenges);
            this.audit('auth.otp_failed', challenge.userId, ipAddress, `purpose=${expectedPurpose};reason=max_attempts`);
            throw new common_1.HttpException('Too many invalid OTP attempts. Request a new code.', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
        const provided = Buffer.from(this.hashOtp(challenge.salt, cleanedCode), 'hex');
        const expected = Buffer.from(challenge.codeHash, 'hex');
        if (provided.length !== expected.length || !(0, crypto_1.timingSafeEqual)(provided, expected)) {
            challenge.attempts += 1;
            if (challenge.attempts >= 5)
                challenge.used = true;
            this.writeJson(this.otpChallengesPath, challenges);
            this.audit('auth.otp_failed', challenge.userId, ipAddress, `purpose=${expectedPurpose};attempts=${challenge.attempts}`);
            throw new common_1.UnauthorizedException('Invalid verification code');
        }
        challenge.used = true;
        this.writeJson(this.otpChallengesPath, challenges);
        const user = this.readUsers().find((candidate) => candidate.id === challenge.userId);
        if (!user)
            throw new common_1.UnauthorizedException('Account is unavailable');
        this.audit('auth.otp_verified', user.id, ipAddress, `purpose=${expectedPurpose}`);
        return user;
    }
    assertCanManageTempUser(actor, target) {
        if (actor.role === auth_types_1.Role.ADMIN)
            return;
        if (actor.role === auth_types_1.Role.FAMILY_USER && target.createdByUserId === actor.id && actor.permissions?.canManageOwnTempUsers !== false) {
            return;
        }
        throw new common_1.ForbiddenException('You can only manage temporary users that you created');
    }
    findByIdentifier(normalized) {
        const compactPhone = normalized.replace(/[\s()-]/g, '');
        return this.readUsers().find((candidate) => candidate.username.toLowerCase() === normalized
            || (candidate.email && candidate.email.toLowerCase() === normalized)
            || (candidate.phone && candidate.phone.replace(/[\s()-]/g, '') === compactPhone));
    }
    hashOtp(salt, code) {
        return (0, crypto_1.createHash)('sha256').update(`${salt}:${code}`, 'utf8').digest('hex');
    }
    maskEmail(email) {
        const [local, domain] = email.split('@');
        if (!domain)
            return '***';
        return `${local.slice(0, 1)}***@${domain}`;
    }
    maskPhone(phone) {
        if (phone.length <= 4)
            return '****';
        return `${phone.slice(0, Math.min(3, phone.length - 4))}${'*'.repeat(Math.max(4, phone.length - 7))}${phone.slice(-4)}`;
    }
    async ensureUserStore() {
        if ((0, fs_1.existsSync)(this.usersPath))
            return;
        const username = process.env.MYNAS_INITIAL_ADMIN_USERNAME?.trim();
        const password = process.env.MYNAS_INITIAL_ADMIN_PASSWORD;
        if (!username || !password) {
            if (process.env.MYNAS_FACTORY_UNCLAIMED === 'true') {
                this.writeJson(this.usersPath, []);
                return;
            }
            throw new common_1.ServiceUnavailableException('Set MYNAS_INITIAL_ADMIN_USERNAME and MYNAS_INITIAL_ADMIN_PASSWORD before first start');
        }
        const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
        const email = this.normalizeEmail(process.env.MYNAS_INITIAL_ADMIN_EMAIL);
        this.writeJson(this.usersPath, [{
                id: crypto.randomUUID(),
                username: username.toLowerCase(),
                displayName: username,
                ...(email ? { email } : {}),
                passwordHash,
                role: auth_types_1.Role.ADMIN,
                enabled: true,
                passwordSetupRequired: false,
                permissions: { canCreateTempUsers: true, canManageOwnTempUsers: true, canCreateShares: true },
                createdAt: new Date().toISOString(),
                sessionVersion: 0,
            }]);
        if (process.env.MYNAS_USER_VAULT_DEFAULT === 'true') {
            const bootstrapped = this.readUsers()[0];
            if (bootstrapped)
                this.userVault?.enableVaultForUser(bootstrapped.id, bootstrapped.username, password);
        }
    }
    assertUserActive(user) {
        if (!user.enabled || (user.expiresAt && new Date(user.expiresAt).getTime() <= Date.now())) {
            throw new common_1.ForbiddenException('Account is unavailable');
        }
    }
    toPublicUser(user) {
        const { passwordHash: _passwordHash, enabled: _enabled, createdAt: _createdAt, sessionVersion: _sessionVersion, ...publicUser } = user;
        return {
            ...publicUser,
            ...(user.email ? { maskedEmail: this.maskEmail(user.email) } : {}),
            ...(user.phone ? { maskedPhone: this.maskPhone(user.phone) } : {}),
        };
    }
    toManagedUser(user) {
        const { passwordHash: _passwordHash, sessionVersion: _sessionVersion, email, phone, ...managedUser } = user;
        return {
            ...managedUser,
            ...(email ? { maskedEmail: this.maskEmail(email) } : {}),
            ...(phone ? { maskedPhone: this.maskPhone(phone) } : {}),
        };
    }
    normalizeUsername(username) {
        const normalized = username.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(normalized)) {
            throw new common_1.BadRequestException('Username must be 3-64 characters using letters, numbers, dots, underscores, or hyphens');
        }
        return normalized;
    }
    normalizeEmail(email) {
        if (!email?.trim())
            return undefined;
        const normalized = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 160) {
            throw new common_1.BadRequestException('Enter a valid email address');
        }
        return normalized;
    }
    normalizePhone(phone) {
        if (!phone?.trim())
            return undefined;
        const cleaned = phone.trim().replace(/[\s()-]/g, '');
        if (!/^\+?[0-9]{7,16}$/.test(cleaned)) {
            throw new common_1.BadRequestException('Enter a valid phone number with country code');
        }
        return cleaned;
    }
    validateExpiry(role, expiresAt) {
        if (role === auth_types_1.Role.TEMPORARY_USER && !expiresAt)
            throw new common_1.BadRequestException('Temporary users require an expiry date');
        if (role !== auth_types_1.Role.TEMPORARY_USER && expiresAt)
            throw new common_1.BadRequestException('Only temporary users can have an expiry date');
        if (expiresAt && new Date(expiresAt).getTime() <= Date.now())
            throw new common_1.BadRequestException('Expiry date must be in the future');
        return expiresAt;
    }
    assertNotLastEnabledAdmin(users, target, nextRole, nextEnabled, deleting) {
        const removesEnabledAdmin = target.role === auth_types_1.Role.ADMIN && target.enabled && (deleting || nextRole !== auth_types_1.Role.ADMIN || !nextEnabled);
        if (removesEnabledAdmin && users.filter((user) => user.role === auth_types_1.Role.ADMIN && user.enabled).length === 1) {
            throw new common_1.BadRequestException('At least one enabled administrator is required');
        }
    }
    checkRateLimit(store, key, maxAttempts) {
        const attempt = store.get(key);
        if (attempt && attempt.resetAt > Date.now() && attempt.count >= maxAttempts) {
            throw new common_1.HttpException('Too many attempts. Try again later.', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
    }
    recordAttempt(store, key) {
        const previous = store.get(key);
        const resetAt = Date.now() + 15 * 60 * 1000;
        const nextCount = previous && previous.resetAt > Date.now() ? previous.count + 1 : 1;
        store.set(key, { count: nextCount, resetAt });
        return nextCount;
    }
    readActiveSessions() {
        return (0, fs_1.existsSync)(this.activeSessionsPath) ? this.readJson(this.activeSessionsPath) : [];
    }
    readTrustedDevices() {
        return (0, fs_1.existsSync)(this.trustedDevicesPath) ? this.readJson(this.trustedDevicesPath) : [];
    }
    readBlockedIps() {
        return (0, fs_1.existsSync)(this.blockedIpsPath) ? this.readJson(this.blockedIpsPath) : [];
    }
    readRefreshTokens() {
        return (0, fs_1.existsSync)(this.refreshTokensPath) ? this.readJson(this.refreshTokensPath) : [];
    }
    readUserMfa() {
        return (0, fs_1.existsSync)(this.userMfaPath) ? this.readJson(this.userMfaPath) : [];
    }
    readOwnerRecoveryCodes() {
        return (0, fs_1.existsSync)(this.ownerRecoveryCodesPath) ? this.readJson(this.ownerRecoveryCodesPath) : [];
    }
    isTokenRevoked(jti) {
        return this.readJson(this.revokedTokensPath).some((token) => token.jti === jti && new Date(token.expiresAt).getTime() > Date.now());
    }
    readOtpChallenges() {
        return (0, fs_1.existsSync)(this.otpChallengesPath) ? this.readJson(this.otpChallengesPath) : [];
    }
    readUsers() {
        return this.readJson(this.usersPath);
    }
    readJson(path) {
        return JSON.parse((0, fs_1.readFileSync)(path, 'utf8'));
    }
    writeJson(path, value) {
        (0, durable_fs_1.durableWriteJson)(path, value, 0o600);
    }
    audit(event, subject, ipAddress, result) {
        (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, subject, ipAddress, result, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [jwt_1.JwtService,
        user_vault_service_1.UserVaultService])
], AuthService);
//# sourceMappingURL=auth.service.js.map