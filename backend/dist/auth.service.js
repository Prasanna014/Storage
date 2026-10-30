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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const argon2 = require("argon2");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_types_1 = require("./auth.types");
let AuthService = class AuthService {
    jwtService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    usersPath = (0, path_1.join)(this.root, '.mynas-users.json');
    revokedTokensPath = (0, path_1.join)(this.root, '.mynas-revoked-tokens.json');
    auditPath = (0, path_1.join)(this.root, '.mynas-auth-audit.jsonl');
    loginAttempts = new Map();
    constructor(jwtService) {
        this.jwtService = jwtService;
        (0, fs_1.mkdirSync)(this.root, { recursive: true });
        if (!(0, fs_1.existsSync)(this.revokedTokensPath))
            this.writeJson(this.revokedTokensPath, []);
    }
    async onModuleInit() {
        await this.ensureUserStore();
    }
    async login(username, password, ipAddress) {
        const normalizedUsername = username.trim().toLowerCase();
        this.checkRateLimit(`${ipAddress}:${normalizedUsername}`);
        const user = this.readUsers().find((candidate) => candidate.username.toLowerCase() === normalizedUsername);
        const validPassword = user && user.passwordHash.startsWith('$argon2id$') && await argon2.verify(user.passwordHash, password);
        if (!user || !validPassword) {
            this.recordFailedAttempt(`${ipAddress}:${normalizedUsername}`);
            this.audit('auth.login_failed', normalizedUsername || 'unknown', ipAddress, 'denied');
            throw new common_1.UnauthorizedException('Invalid username or password');
        }
        this.loginAttempts.delete(`${ipAddress}:${normalizedUsername}`);
        this.assertUserActive(user);
        const jti = crypto.randomUUID();
        const accessToken = await this.jwtService.signAsync({ sub: user.id, username: user.username, role: user.role, jti, sv: user.sessionVersion ?? 0 });
        this.audit('auth.login_succeeded', user.id, ipAddress, 'success');
        return { accessToken, user: this.toPublicUser(user) };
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
    async createUser(input, actorId, ipAddress) {
        const username = this.normalizeUsername(input.username);
        if (this.readUsers().some((user) => user.username === username))
            throw new common_1.ConflictException('That username is already in use');
        const expiresAt = this.validateExpiry(input.role, input.expiresAt);
        const user = {
            id: crypto.randomUUID(),
            username,
            displayName: input.displayName?.trim() || input.username.trim(),
            passwordHash: await argon2.hash(input.password, { type: argon2.argon2id }),
            role: input.role,
            expiresAt,
            enabled: input.enabled ?? true,
            passwordSetupRequired: input.passwordSetupRequired ?? true,
            createdAt: new Date().toISOString(),
            sessionVersion: 0,
        };
        const users = this.readUsers();
        users.push(user);
        this.writeJson(this.usersPath, users);
        this.audit('user.created', actorId, ipAddress, `user=${user.id};role=${user.role};enabled=${user.enabled}`);
        return this.toManagedUser(user);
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
        this.assertNotLastEnabledAdmin(users, user, role, enabled, false);
        const securityChanged = user.role !== role || user.expiresAt !== expiresAt || user.enabled !== enabled || input.password !== undefined;
        user.role = role;
        user.username = username;
        user.expiresAt = expiresAt;
        user.enabled = enabled;
        if (input.displayName !== undefined)
            user.displayName = input.displayName.trim();
        if (input.password !== undefined)
            user.passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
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
    async ensureUserStore() {
        if ((0, fs_1.existsSync)(this.usersPath))
            return;
        const username = process.env.MYNAS_INITIAL_ADMIN_USERNAME?.trim();
        const password = process.env.MYNAS_INITIAL_ADMIN_PASSWORD;
        if (!username || !password) {
            throw new common_1.ServiceUnavailableException('Set MYNAS_INITIAL_ADMIN_USERNAME and MYNAS_INITIAL_ADMIN_PASSWORD before first start');
        }
        const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
        this.writeJson(this.usersPath, [{
                id: crypto.randomUUID(),
                username: username.toLowerCase(),
                displayName: username,
                passwordHash,
                role: auth_types_1.Role.ADMIN,
                enabled: true,
                passwordSetupRequired: false,
                createdAt: new Date().toISOString(),
                sessionVersion: 0,
            }]);
    }
    assertUserActive(user) {
        if (!user.enabled || (user.expiresAt && new Date(user.expiresAt).getTime() <= Date.now())) {
            throw new common_1.ForbiddenException('Account is unavailable');
        }
    }
    toPublicUser(user) {
        const { passwordHash: _passwordHash, enabled: _enabled, createdAt: _createdAt, ...publicUser } = user;
        return publicUser;
    }
    toManagedUser(user) {
        const { passwordHash: _passwordHash, sessionVersion: _sessionVersion, ...managedUser } = user;
        return managedUser;
    }
    normalizeUsername(username) {
        const normalized = username.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(normalized)) {
            throw new common_1.BadRequestException('Username must be 3-64 characters using letters, numbers, dots, underscores, or hyphens');
        }
        return normalized;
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
    checkRateLimit(key) {
        const attempt = this.loginAttempts.get(key);
        if (attempt && attempt.resetAt > Date.now() && attempt.count >= 5) {
            throw new common_1.HttpException('Too many login attempts. Try again later.', common_1.HttpStatus.TOO_MANY_REQUESTS);
        }
    }
    recordFailedAttempt(key) {
        const previous = this.loginAttempts.get(key);
        const resetAt = Date.now() + 15 * 60 * 1000;
        this.loginAttempts.set(key, { count: previous && previous.resetAt > Date.now() ? previous.count + 1 : 1, resetAt });
    }
    isTokenRevoked(jti) {
        return this.readJson(this.revokedTokensPath).some((token) => token.jti === jti && new Date(token.expiresAt).getTime() > Date.now());
    }
    readUsers() {
        return this.readJson(this.usersPath);
    }
    readJson(path) {
        return JSON.parse((0, fs_1.readFileSync)(path, 'utf8'));
    }
    writeJson(path, value) {
        (0, fs_1.writeFileSync)(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    }
    audit(event, subject, ipAddress, result) {
        (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, subject, ipAddress, result, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [jwt_1.JwtService])
], AuthService);
//# sourceMappingURL=auth.service.js.map