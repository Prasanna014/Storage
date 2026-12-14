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
const user_vault_service_1 = require("./user-vault.service");
let AuthService = class AuthService {
    jwtService;
    userVault;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    usersPath = (0, path_1.join)(this.root, '.mynas-users.json');
    revokedTokensPath = (0, path_1.join)(this.root, '.mynas-revoked-tokens.json');
    otpChallengesPath = (0, path_1.join)(this.systemRoot, 'otp-challenges.json');
    auditPath = (0, path_1.join)(this.root, '.mynas-auth-audit.jsonl');
    loginAttempts = new Map();
    otpRequests = new Map();
    constructor(jwtService, userVault) {
        this.jwtService = jwtService;
        this.userVault = userVault;
        (0, fs_1.mkdirSync)(this.root, { recursive: true });
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.revokedTokensPath))
            this.writeJson(this.revokedTokensPath, []);
        if (!(0, fs_1.existsSync)(this.otpChallengesPath))
            this.writeJson(this.otpChallengesPath, []);
    }
    async onModuleInit() {
        await this.ensureUserStore();
    }
    async login(username, password, ipAddress) {
        const normalized = username.trim().toLowerCase();
        this.checkRateLimit(this.loginAttempts, `${ipAddress}:${normalized}`, 5);
        const user = this.findByIdentifier(normalized);
        const validPassword = user && user.passwordHash.startsWith('$argon2id$') && await argon2.verify(user.passwordHash, password);
        if (!user || !validPassword) {
            this.recordAttempt(this.loginAttempts, `${ipAddress}:${normalized}`);
            this.audit('auth.login_failed', normalized || 'unknown', ipAddress, 'denied');
            throw new common_1.UnauthorizedException('Invalid username or password');
        }
        this.loginAttempts.delete(`${ipAddress}:${normalized}`);
        this.assertUserActive(user);
        this.userVault?.onUserPasswordVerified(user.id, user.username, password);
        const accessToken = await this.issueAccessToken(user);
        this.audit('auth.login_succeeded', user.id, ipAddress, 'success');
        return { accessToken, user: this.toPublicUser(user) };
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
    async verifyOtpLogin(challengeId, code, ipAddress) {
        const user = this.consumeOtpChallenge(challengeId, code, 'LOGIN', ipAddress);
        this.assertUserActive(user);
        const accessToken = await this.issueAccessToken(user);
        this.audit('auth.login_succeeded', user.id, ipAddress, 'method=otp');
        return { accessToken, user: this.toPublicUser(user) };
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
        return this.toPublicUser(user);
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
        this.audit('auth.logout', userId, ipAddress, 'success');
    }
    async issueAccessToken(user) {
        const jti = crypto.randomUUID();
        return this.jwtService.signAsync({ sub: user.id, username: user.username, role: user.role, jti, sv: user.sessionVersion ?? 0 });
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
        store.set(key, { count: previous && previous.resetAt > Date.now() ? previous.count + 1 : 1, resetAt });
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