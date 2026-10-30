import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, OnModuleInit, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { AuthenticatedUser, Role } from './auth.types';

interface StoredUser extends AuthenticatedUser {
  passwordHash: string;
  enabled: boolean;
  createdAt: string;
  sessionVersion?: number;
}

export interface ManagedUser extends AuthenticatedUser {
  enabled: boolean;
  createdAt: string;
}

export interface CreateUserInput {
  username: string;
  displayName?: string;
  password: string;
  role: Role;
  expiresAt?: string;
  enabled?: boolean;
  passwordSetupRequired?: boolean;
}

export interface UpdateUserInput {
  username?: string;
  displayName?: string;
  password?: string;
  role?: Role;
  expiresAt?: string | null;
  enabled?: boolean;
}

interface RevokedToken {
  jti: string;
  expiresAt: string;
}

interface LoginAttempt {
  count: number;
  resetAt: number;
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly usersPath = join(this.root, '.mynas-users.json');
  private readonly revokedTokensPath = join(this.root, '.mynas-revoked-tokens.json');
  private readonly auditPath = join(this.root, '.mynas-auth-audit.jsonl');
  private readonly loginAttempts = new Map<string, LoginAttempt>();

  constructor(private readonly jwtService: JwtService) {
    mkdirSync(this.root, { recursive: true });
    if (!existsSync(this.revokedTokensPath)) this.writeJson(this.revokedTokensPath, []);
  }

  async onModuleInit() {
    await this.ensureUserStore();
  }

  async login(username: string, password: string, ipAddress: string) {
    const normalizedUsername = username.trim().toLowerCase();
    this.checkRateLimit(`${ipAddress}:${normalizedUsername}`);
    const user = this.readUsers().find((candidate) => candidate.username.toLowerCase() === normalizedUsername);
    const validPassword = user && user.passwordHash.startsWith('$argon2id$') && await argon2.verify(user.passwordHash, password);
    if (!user || !validPassword) {
      this.recordFailedAttempt(`${ipAddress}:${normalizedUsername}`);
      this.audit('auth.login_failed', normalizedUsername || 'unknown', ipAddress, 'denied');
      throw new UnauthorizedException('Invalid username or password');
    }
    this.loginAttempts.delete(`${ipAddress}:${normalizedUsername}`);
    this.assertUserActive(user);
    const jti = crypto.randomUUID();
    const accessToken = await this.jwtService.signAsync({ sub: user.id, username: user.username, role: user.role, jti, sv: user.sessionVersion ?? 0 });
    this.audit('auth.login_succeeded', user.id, ipAddress, 'success');
    return { accessToken, user: this.toPublicUser(user) };
  }

  async authenticate(payload: { sub?: string; jti?: string; sv?: number }): Promise<AuthenticatedUser> {
    if (!payload.sub || !payload.jti || this.isTokenRevoked(payload.jti)) throw new UnauthorizedException('Session is invalid');
    const user = this.readUsers().find((candidate) => candidate.id === payload.sub);
    if (!user) throw new UnauthorizedException('Session is invalid');
    if ((payload.sv ?? 0) !== (user.sessionVersion ?? 0)) throw new UnauthorizedException('Session is invalid');
    this.assertUserActive(user);
    return this.toPublicUser(user);
  }

  listUsers(): ManagedUser[] {
    return this.readUsers().map((user) => this.toManagedUser(user));
  }

  getUser(id: string): ManagedUser {
    const user = this.readUsers().find((candidate) => candidate.id === id);
    if (!user) throw new NotFoundException('User not found');
    return this.toManagedUser(user);
  }

  listActiveFamilyMembers() {
    return this.readUsers().filter((user) => user.enabled && (!user.expiresAt || new Date(user.expiresAt).getTime() > Date.now()))
      .map((user) => ({ id: user.id, username: user.username, displayName: user.displayName, role: user.role }));
  }

  async createUser(input: CreateUserInput, actorId: string, ipAddress: string): Promise<ManagedUser> {
    const username = this.normalizeUsername(input.username);
    if (this.readUsers().some((user) => user.username === username)) throw new ConflictException('That username is already in use');
    const expiresAt = this.validateExpiry(input.role, input.expiresAt);
    const user: StoredUser = {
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

  async updateUser(id: string, input: UpdateUserInput, actorId: string, ipAddress: string): Promise<ManagedUser> {
    const users = this.readUsers();
    const user = users.find((candidate) => candidate.id === id);
    if (!user) throw new NotFoundException('User not found');
    const role = input.role ?? user.role;
    const expiryWasProvided = Object.prototype.hasOwnProperty.call(input, 'expiresAt');
    const expiresAt = this.validateExpiry(role, expiryWasProvided ? input.expiresAt ?? undefined : user.expiresAt);
    const enabled = input.enabled ?? user.enabled;
    const username = input.username === undefined ? user.username : this.normalizeUsername(input.username);
    if (username !== user.username && users.some((candidate) => candidate.username === username)) {
      throw new ConflictException('That username is already in use');
    }
    this.assertNotLastEnabledAdmin(users, user, role, enabled, false);
    const securityChanged = user.role !== role || user.expiresAt !== expiresAt || user.enabled !== enabled || input.password !== undefined;
    user.role = role;
    user.username = username;
    user.expiresAt = expiresAt;
    user.enabled = enabled;
    if (input.displayName !== undefined) user.displayName = input.displayName.trim();
    if (input.password !== undefined) user.passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    if (securityChanged) user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    this.writeJson(this.usersPath, users);
    this.audit('user.updated', actorId, ipAddress, `user=${user.id};role=${user.role};enabled=${user.enabled};sessionsRevoked=${securityChanged}`);
    return this.toManagedUser(user);
  }

  async disableUser(id: string, actorId: string, ipAddress: string): Promise<ManagedUser> {
    return this.updateUser(id, { enabled: false }, actorId, ipAddress);
  }

  async enableUser(id: string, actorId: string, ipAddress: string): Promise<ManagedUser> {
    return this.updateUser(id, { enabled: true }, actorId, ipAddress);
  }

  async resetUserPassword(id: string, temporaryPassword: string, actorId: string, ipAddress: string): Promise<ManagedUser> {
    if (temporaryPassword.length < 12) throw new BadRequestException('Temporary password must be at least 12 characters');
    const users = this.readUsers();
    const user = users.find((candidate) => candidate.id === id);
    if (!user) throw new NotFoundException('User not found');
    user.passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
    user.passwordSetupRequired = true;
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    this.writeJson(this.usersPath, users);
    this.audit('user.password_reset', actorId, ipAddress, `user=${user.id};sessionsRevoked=true`);
    return this.toManagedUser(user);
  }

  async completePasswordSetup(userId: string, password: string, ipAddress: string) {
    if (password.length < 12) throw new BadRequestException('Password must be at least 12 characters');
    const users = this.readUsers();
    const user = users.find((candidate) => candidate.id === userId);
    if (!user) throw new NotFoundException('User not found');
    user.passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    user.passwordSetupRequired = false;
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    this.writeJson(this.usersPath, users);
    this.audit('auth.password_setup_completed', user.id, ipAddress, 'success');
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string, ipAddress: string) {
    if (newPassword.length < 12) throw new BadRequestException('Password must be at least 12 characters');
    const users = this.readUsers();
    const user = users.find((candidate) => candidate.id === userId);
    if (!user || !user.passwordHash.startsWith('$argon2id$') || !await argon2.verify(user.passwordHash, currentPassword)) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    user.passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    user.passwordSetupRequired = false;
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    this.writeJson(this.usersPath, users);
    this.audit('auth.password_changed', user.id, ipAddress, 'success;sessionsRevoked=true');
  }

  deleteUser(id: string, actorId: string, ipAddress: string) {
    const users = this.readUsers();
    const user = users.find((candidate) => candidate.id === id);
    if (!user) throw new NotFoundException('User not found');
    this.assertNotLastEnabledAdmin(users, user, user.role, false, true);
    this.writeJson(this.usersPath, users.filter((candidate) => candidate.id !== id));
    this.audit('user.deleted', actorId, ipAddress, `user=${user.id};role=${user.role}`);
  }

  auditEvents() {
    if (!existsSync(this.auditPath)) return [];
    return readFileSync(this.auditPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  }

  logout(jti: string, expiresAt: number, userId: string, ipAddress: string) {
    const revokedTokens = this.readJson<RevokedToken[]>(this.revokedTokensPath).filter((token) => new Date(token.expiresAt).getTime() > Date.now());
    revokedTokens.push({ jti, expiresAt: new Date(expiresAt * 1000).toISOString() });
    this.writeJson(this.revokedTokensPath, revokedTokens);
    this.audit('auth.logout', userId, ipAddress, 'success');
  }

  private async ensureUserStore() {
    if (existsSync(this.usersPath)) return;
    const username = process.env.MYNAS_INITIAL_ADMIN_USERNAME?.trim();
    const password = process.env.MYNAS_INITIAL_ADMIN_PASSWORD;
    if (!username || !password) {
      throw new ServiceUnavailableException('Set MYNAS_INITIAL_ADMIN_USERNAME and MYNAS_INITIAL_ADMIN_PASSWORD before first start');
    }
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    this.writeJson(this.usersPath, [{
      id: crypto.randomUUID(),
      username: username.toLowerCase(),
      displayName: username,
      passwordHash,
      role: Role.ADMIN,
      enabled: true,
      passwordSetupRequired: false,
      createdAt: new Date().toISOString(),
      sessionVersion: 0,
    }]);
  }

  private assertUserActive(user: StoredUser) {
    if (!user.enabled || (user.expiresAt && new Date(user.expiresAt).getTime() <= Date.now())) {
      throw new ForbiddenException('Account is unavailable');
    }
  }

  private toPublicUser(user: StoredUser): AuthenticatedUser {
    const { passwordHash: _passwordHash, enabled: _enabled, createdAt: _createdAt, ...publicUser } = user;
    return publicUser;
  }

  private toManagedUser(user: StoredUser): ManagedUser {
    const { passwordHash: _passwordHash, sessionVersion: _sessionVersion, ...managedUser } = user;
    return managedUser;
  }

  private normalizeUsername(username: string) {
    const normalized = username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(normalized)) {
      throw new BadRequestException('Username must be 3-64 characters using letters, numbers, dots, underscores, or hyphens');
    }
    return normalized;
  }

  private validateExpiry(role: Role, expiresAt?: string) {
    if (role === Role.TEMPORARY_USER && !expiresAt) throw new BadRequestException('Temporary users require an expiry date');
    if (role !== Role.TEMPORARY_USER && expiresAt) throw new BadRequestException('Only temporary users can have an expiry date');
    if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) throw new BadRequestException('Expiry date must be in the future');
    return expiresAt;
  }

  private assertNotLastEnabledAdmin(users: StoredUser[], target: StoredUser, nextRole: Role, nextEnabled: boolean, deleting: boolean) {
    const removesEnabledAdmin = target.role === Role.ADMIN && target.enabled && (deleting || nextRole !== Role.ADMIN || !nextEnabled);
    if (removesEnabledAdmin && users.filter((user) => user.role === Role.ADMIN && user.enabled).length === 1) {
      throw new BadRequestException('At least one enabled administrator is required');
    }
  }

  private checkRateLimit(key: string) {
    const attempt = this.loginAttempts.get(key);
    if (attempt && attempt.resetAt > Date.now() && attempt.count >= 5) {
      throw new HttpException('Too many login attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private recordFailedAttempt(key: string) {
    const previous = this.loginAttempts.get(key);
    const resetAt = Date.now() + 15 * 60 * 1000;
    this.loginAttempts.set(key, { count: previous && previous.resetAt > Date.now() ? previous.count + 1 : 1, resetAt });
  }

  private isTokenRevoked(jti: string) {
    return this.readJson<RevokedToken[]>(this.revokedTokensPath).some((token) => token.jti === jti && new Date(token.expiresAt).getTime() > Date.now());
  }

  private readUsers() {
    return this.readJson<StoredUser[]>(this.usersPath);
  }

  private readJson<T>(path: string): T {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  }

  private writeJson(path: string, value: unknown) {
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  }

  private audit(event: string, subject: string, ipAddress: string, result: string) {
    writeFileSync(this.auditPath, `${JSON.stringify({ event, subject, ipAddress, result, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
  }
}