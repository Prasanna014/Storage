import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { spawnSync } from 'child_process';
import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify as cryptoVerify } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { networkInterfaces, platform, tmpdir } from 'os';
import { join, resolve } from 'path';
import { AuthService } from './auth.service';
import { AuthenticatedUser, Role } from './auth.types';
import { durableWriteJson } from './durable-fs';
import { HardwareHealthService } from './hardware-health.service';
import { OnboardingService } from './onboarding.service';
import { SecurityMonitorService } from './security-monitor.service';
import { StorageManagerService } from './storage-manager.service';
import { StorageSecurityService } from './storage-security.service';

export type GuardianDeviceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'EXPIRED';
export type GuardianDeviceType = 'ios' | 'android' | 'web' | 'desktop' | 'other';

export interface GuardianDevicePermissions {
  canAccessFiles: boolean;
  canUpload: boolean;
  canShare: boolean;
  canAdmin: boolean;
}

export interface GuardianDeviceRecord {
  id: string;
  userId: string;
  username: string;
  deviceName: string;
  deviceType: GuardianDeviceType;
  publicKeyPem: string;
  fingerprint: string;
  status: GuardianDeviceStatus;
  permissions: GuardianDevicePermissions;
  registeredAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
  lastAuthenticatedAt: string | null;
  lastIpAddress: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
}

export interface GuardianEventRecord {
  seq: number;
  id: string;
  eventType: string;
  timestamp: string;
  deviceId: string | null;
  sourceAddress: string | null;
  severity: 'info' | 'warning' | 'high' | 'critical';
  actionTaken: string;
  recommendedResponse: string;
  detail: string;
  prevHash: string;
  entryHash: string;
}

export interface GuardianNotificationRecord {
  id: string;
  eventType: string;
  timestamp: string;
  deviceId: string | null;
  sourceAddress: string | null;
  severity: 'warning' | 'high' | 'critical';
  actionTaken: string;
  recommendedResponse: string;
  detail: string;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  deliveryStatus: 'queued-local' | 'acknowledged';
  source: string;
}

export interface GuardianPolicy {
  appLocked: boolean;
  appLockReason: string | null;
  appLockedAt: string | null;
  appLockedBy: string | null;
}

interface PendingChallenge {
  challengeId: string;
  nonce: string;
  purpose: 'pairing' | 'auth';
  deviceId?: string;
  expiresAtMs: number;
}

interface RateCounter {
  count: number;
  resetAt: number;
}

@Injectable()
export class DeviceGuardianService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly devicesPath = join(this.systemRoot, 'guardian-devices.json');
  private readonly policyPath = join(this.systemRoot, 'guardian-policy.json');
  private readonly eventsPath = join(this.systemRoot, 'guardian-events.jsonl');
  private readonly notificationsPath = join(this.systemRoot, 'guardian-notifications.json');
  private readonly heartbeatPath = join(this.systemRoot, 'guardian-heartbeat.json');
  private readonly fallbackDir = resolve(process.env.MYNAS_GUARDIAN_FALLBACK_DIR ?? join(tmpdir(), 'mynas-guardian-fallback'));

  private readonly challenges = new Map<string, PendingChallenge>();
  private readonly rateLimits = new Map<string, RateCounter>();

  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly hardwareHealth?: HardwareHealthService,
    @Optional() private readonly storageManager?: StorageManagerService,
    @Optional() private readonly storageSecurity?: StorageSecurityService,
    @Optional() private readonly securityMonitor?: SecurityMonitorService,
    @Optional() private readonly onboarding?: OnboardingService,
  ) {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.devicesPath)) durableWriteJson(this.devicesPath, [], 0o600);
    if (!existsSync(this.policyPath)) {
      durableWriteJson(this.policyPath, {
        appLocked: false,
        appLockReason: null,
        appLockedAt: null,
        appLockedBy: null,
      } satisfies GuardianPolicy, 0o600);
    }
    if (!existsSync(this.notificationsPath)) durableWriteJson(this.notificationsPath, [], 0o600);
  }

  // -------------------- Phase 3: Cryptographic QR Pairing & Enrollment --------------------

  createPairingChallenge(ipAddress: string) {
    this.enforceRateLimit(`pair-chal:${ipAddress}`, 20);
    this.pruneExpiredChallenges();
    const challengeId = crypto.randomUUID();
    const nonce = randomBytes(32).toString('base64url');
    const expiresAtMs = Date.now() + 5 * 60_000;
    this.challenges.set(challengeId, { challengeId, nonce, purpose: 'pairing', expiresAtMs });
    return {
      challengeId,
      nonce,
      algorithm: 'Ed25519',
      messageToSign: `${challengeId}:${nonce}`,
      expiresAt: new Date(expiresAtMs).toISOString(),
      deviceCode: this.onboarding?.getDeviceCode() ?? 'mynas-local',
      note: 'QR code provides discovery only and never grants NAS access on its own. Sign the pairing challenge with your device Ed25519 private key and complete owner approval.',
    };
  }

  async registerDeviceWithChallenge(
    input: {
      challengeId: string;
      deviceName: string;
      deviceType: GuardianDeviceType;
      publicKeyPem: string;
      signatureBase64: string;
      username: string;
      password: string;
      mfaCode?: string;
      setupPassword?: string;
    },
    ipAddress: string,
    userAgent = 'MyNAS Companion',
  ) {
    this.enforceRateLimit(`pair-reg:${ipAddress}`, 15);
    const challenge = this.consumeChallenge(input.challengeId, 'pairing');

    const { publicKey, fingerprint } = this.parseEd25519PublicKey(input.publicKeyPem);
    const signedPayload = Buffer.from(`${challenge.challengeId}:${challenge.nonce}`, 'utf8');
    const sigBuf = Buffer.from(input.signatureBase64, 'base64');
    const sigValid = cryptoVerify(null, signedPayload, publicKey, sigBuf);
    if (!sigValid) {
      this.recordEvent({
        eventType: 'guardian.invalid_pairing_signature',
        severity: 'high',
        sourceAddress: ipAddress,
        actionTaken: 'Rejected device pairing request with invalid cryptographic signature',
        recommendedResponse: 'Investigate if an untrusted client attempted to forge device registration.',
        detail: `Device "${input.deviceName}" presented an invalid Ed25519 signature.`,
      });
      throw new UnauthorizedException('Invalid Ed25519 pairing signature');
    }

    const user = await this.authService.verifyCredentialsForPairing(
      input.username,
      input.password,
      ipAddress,
      input.mfaCode,
    );

    const devices = this.readDevices();
    const duplicate = devices.find((d) => d.fingerprint === fingerprint && d.status !== 'REJECTED' && d.status !== 'REVOKED');
    if (duplicate) {
      throw new BadRequestException(`This cryptographic device key is already registered (${duplicate.status})`);
    }

    // Protect first-owner enrollment: auto-approve ONLY if
    // (1) user is ADMIN, (2) zero APPROVED devices exist yet, AND
    // (3) if MYNAS_INITIAL_SETUP_PASSWORD is configured, setupPassword matches timing-safely.
    const hasApprovedDevice = devices.some((d) => d.status === 'APPROVED');
    const configuredSetupPass = process.env.MYNAS_INITIAL_SETUP_PASSWORD?.trim();
    let autoApproveFirstOwner = false;

    if (!hasApprovedDevice && user.role === Role.ADMIN) {
      if (configuredSetupPass) {
        if (!input.setupPassword) {
          this.recordEvent({
            eventType: 'guardian.first_owner_setup_password_missing',
            severity: 'high',
            sourceAddress: ipAddress,
            actionTaken: 'Blocked unverified first-owner auto-approval; setup password required',
            recommendedResponse: 'Provide the initial setup password printed on the NAS card.',
            detail: `Device "${input.deviceName}" attempted first-owner bootstrap without setup password.`,
          });
          throw new UnauthorizedException('Initial device setup password is required to enroll the first owner device');
        }
        const a = createHash('sha256').update(input.setupPassword, 'utf8').digest();
        const b = createHash('sha256').update(configuredSetupPass, 'utf8').digest();
        if (!timingSafeEqual(a, b)) {
          this.recordEvent({
            eventType: 'guardian.first_owner_setup_password_invalid',
            severity: 'critical',
            sourceAddress: ipAddress,
            actionTaken: 'Denied first-owner claim attempt with incorrect setup password',
            recommendedResponse: 'Verify physical security of your NAS box and QR sticker.',
            detail: `Invalid setup password supplied for device "${input.deviceName}".`,
          });
          throw new UnauthorizedException('Invalid initial device setup password');
        }
        autoApproveFirstOwner = true;
      } else {
        autoApproveFirstOwner = true;
      }
    }

    const now = new Date().toISOString();
    const defaultPerms: GuardianDevicePermissions = {
      canAccessFiles: true,
      canUpload: true,
      canShare: user.role !== Role.TEMPORARY_USER,
      canAdmin: user.role === Role.ADMIN && autoApproveFirstOwner,
    };

    const record: GuardianDeviceRecord = {
      id: crypto.randomUUID(),
      userId: user.id,
      username: user.username,
      deviceName: input.deviceName.trim().slice(0, 80) || 'Unnamed Device',
      deviceType: input.deviceType,
      publicKeyPem: input.publicKeyPem.trim(),
      fingerprint,
      status: autoApproveFirstOwner ? 'APPROVED' : 'PENDING',
      permissions: defaultPerms,
      registeredAt: now,
      approvedAt: autoApproveFirstOwner ? now : null,
      approvedBy: autoApproveFirstOwner ? 'initial-owner-bootstrap' : null,
      lastAuthenticatedAt: autoApproveFirstOwner ? now : null,
      lastIpAddress: ipAddress,
      expiresAt: user.expiresAt ?? null,
      revokedAt: null,
      revokedBy: null,
    };

    this.writeDevices([record, ...devices]);

    if (autoApproveFirstOwner) {
      this.recordEvent({
        eventType: 'device.first_owner_enrolled',
        severity: 'warning',
        deviceId: record.id,
        sourceAddress: ipAddress,
        actionTaken: 'Enrolled and approved first trusted Owner device',
        recommendedResponse: 'Confirm this is your primary owner device; all future devices require manual Owner approval.',
        detail: `Owner @${user.username} enrolled primary device "${record.deviceName}" (${record.fingerprint.slice(0, 12)}).`,
      });
      const tokens = await this.authService.issueDeviceBoundTokens(
        user.id,
        record.id,
        record.deviceName,
        ipAddress,
        userAgent,
        input.mfaCode,
        true,
      );
      return {
        device: this.toPublicDevice(record),
        requiresOwnerApproval: false,
        ...tokens,
      };
    }

    this.recordEvent({
      eventType: 'device.pairing_requested',
      severity: 'high',
      deviceId: record.id,
      sourceAddress: ipAddress,
      actionTaken: 'Placed new device in PENDING state with zero NAS access until Owner approves',
      recommendedResponse: 'Open Device Guardian to explicitly Approve or Reject this device request.',
      detail: `New ${record.deviceType} device "${record.deviceName}" requested pairing for @${user.username} (fp=${record.fingerprint.slice(0, 12)}).`,
    });

    return {
      device: this.toPublicDevice(record),
      requiresOwnerApproval: true,
      message: 'Device registered as PENDING. No access is granted until the NAS Owner explicitly approves it in Device Guardian.',
    };
  }

  // -------------------- Phase 3/4: Cryptographic Device Authentication --------------------

  createAuthChallenge(deviceId: string, ipAddress: string) {
    this.enforceRateLimit(`auth-chal:${ipAddress}`, 30);
    this.pruneExpiredChallenges();
    const device = this.findAndRefreshExpiry(deviceId);
    if (!device) {
      this.recordEvent({
        eventType: 'guardian.unknown_device_denied',
        severity: 'high',
        deviceId,
        sourceAddress: ipAddress,
        actionTaken: 'Denied authentication challenge for unregistered/unknown device',
        recommendedResponse: 'Check whether an unauthorized device on LAN or Tailscale probed the NAS.',
        detail: `Unknown device ID ${deviceId} attempted to request an authentication challenge.`,
      });
      throw new ForbiddenException('DEVICE_UNKNOWN: This device is not registered with Device Guardian');
    }

    this.assertDeviceStateAllowsAccess(device, ipAddress);

    const challengeId = crypto.randomUUID();
    const nonce = randomBytes(32).toString('base64url');
    const expiresAtMs = Date.now() + 2 * 60_000;
    this.challenges.set(challengeId, {
      challengeId,
      nonce,
      purpose: 'auth',
      deviceId: device.id,
      expiresAtMs,
    });
    return {
      challengeId,
      nonce,
      deviceId: device.id,
      algorithm: 'Ed25519',
      messageToSign: `${device.id}:${challengeId}:${nonce}`,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  async authenticateDeviceWithChallenge(
    input: { deviceId: string; challengeId: string; signatureBase64: string; mfaCode?: string },
    ipAddress: string,
    userAgent = 'Approved Device',
  ) {
    this.enforceRateLimit(`auth-tok:${ipAddress}`, 25);
    const challenge = this.consumeChallenge(input.challengeId, 'auth', input.deviceId);
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === input.deviceId);
    if (!device) {
      throw new ForbiddenException('DEVICE_UNKNOWN: This device is not registered');
    }
    this.refreshDeviceExpiryInMemory(device);
    this.assertDeviceStateAllowsAccess(device, ipAddress);

    const { publicKey } = this.parseEd25519PublicKey(device.publicKeyPem);
    const msg = Buffer.from(`${device.id}:${challenge.challengeId}:${challenge.nonce}`, 'utf8');
    const sig = Buffer.from(input.signatureBase64, 'base64');
    if (!cryptoVerify(null, msg, publicKey, sig)) {
      this.recordEvent({
        eventType: 'guardian.invalid_device_signature',
        severity: 'critical',
        deviceId: device.id,
        sourceAddress: ipAddress,
        actionTaken: 'Denied authentication due to invalid cryptographic device proof',
        recommendedResponse: 'Inspect device identity and revoke if compromise is suspected.',
        detail: `Failed Ed25519 challenge verification for device "${device.deviceName}".`,
      });
      throw new UnauthorizedException('Invalid cryptographic device signature');
    }

    const previousIp = device.lastIpAddress;
    device.lastAuthenticatedAt = new Date().toISOString();
    device.lastIpAddress = ipAddress;
    this.writeDevices(devices);

    const tokens = await this.authService.issueDeviceBoundTokens(
      device.userId,
      device.id,
      device.deviceName,
      ipAddress,
      userAgent,
      input.mfaCode,
    );

    this.recordEvent({
      eventType: 'device.authenticated',
      severity: 'info',
      deviceId: device.id,
      sourceAddress: ipAddress,
      actionTaken: 'Issued short-lived device-bound session and rotating refresh token',
      recommendedResponse: 'No action required.',
      detail: `Approved device "${device.deviceName}" authenticated for @${device.username}${previousIp && previousIp !== ipAddress ? ` (IP changed: ${previousIp} -> ${ipAddress})` : ''}.`,
    });

    return {
      ...tokens,
      device: this.toPublicDevice(device),
    };
  }

  // -------------------- Real-Time Request Guard Enforcement --------------------

  isAppLocked(): boolean {
    return this.readPolicy().appLocked;
  }

  assertRequestAuthorized(
    deviceId: string | undefined,
    user: AuthenticatedUser,
    ipAddress: string,
    method: string,
    path: string,
  ) {
    const policy = this.readPolicy();
    if (policy.appLocked && user.role !== Role.ADMIN) {
      this.recordEvent({
        eventType: 'guardian.app_lock_denied',
        severity: 'warning',
        deviceId: deviceId ?? null,
        sourceAddress: ipAddress,
        actionTaken: 'Blocked non-owner request while Emergency App Lock is active',
        recommendedResponse: 'Unlock application in Device Guardian when ready to resume family access.',
        detail: `Blocked @${user.username} (${method} ${path}) under Emergency App Lock.`,
      });
      throw new ForbiddenException('APPLICATION_LOCKED: The NAS owner has temporarily locked non-owner access via Device Guardian');
    }

    if (deviceId) {
      const device = this.findAndRefreshExpiry(deviceId);
      if (!device || device.userId !== user.id) {
        this.recordEvent({
          eventType: 'guardian.unknown_device_denied',
          severity: 'high',
          deviceId,
          sourceAddress: ipAddress,
          actionTaken: 'Rejected API token bound to unknown or mismatched device',
          recommendedResponse: 'Revoke sessions and inspect audit logs.',
          detail: `Token presented unknown/mismatched deviceId ${deviceId} on ${method} ${path}.`,
        });
        throw new ForbiddenException('DEVICE_NOT_APPROVED: Device identity is not recognized');
      }
      this.assertDeviceStateAllowsAccess(device, ipAddress, `${method} ${path}`);

      // Enforce per-device granular permissions on backend
      if (path.startsWith('/api/files') && !device.permissions.canAccessFiles) {
        throw new ForbiddenException('DEVICE_PERMISSION_DENIED: File access is disabled for this device');
      }
      if ((method === 'POST' || method === 'PUT' || method === 'PATCH') && path.startsWith('/api/files') && !device.permissions.canUpload) {
        throw new ForbiddenException('DEVICE_PERMISSION_DENIED: File uploads/modifications are disabled for this device');
      }
      if (path.startsWith('/api/shares') && method !== 'GET' && !device.permissions.canShare) {
        throw new ForbiddenException('DEVICE_PERMISSION_DENIED: Sharing is disabled for this device');
      }
      if (path.startsWith('/api/guardian') && user.role === Role.ADMIN && !device.permissions.canAdmin) {
        throw new ForbiddenException('DEVICE_PERMISSION_DENIED: Administrative actions are disabled on this device');
      }
      return;
    }

    if (process.env.MYNAS_REQUIRE_APPROVED_DEVICE === 'true') {
      this.recordEvent({
        eventType: 'guardian.unknown_device_denied',
        severity: 'high',
        sourceAddress: ipAddress,
        actionTaken: 'Denied API request lacking cryptographic approved-device binding',
        recommendedResponse: 'Approve the user device in Device Guardian before granting API access.',
        detail: `Unbound token for @${user.username} denied on ${method} ${path}.`,
      });
      throw new ForbiddenException('DEVICE_NOT_APPROVED: Only cryptographically approved devices may access this NAS');
    }
  }

  assertDeviceStillApprovedForRefresh(deviceId: string, userId: string, ipAddress: string) {
    const device = this.findAndRefreshExpiry(deviceId);
    if (!device || device.userId !== userId) {
      throw new ForbiddenException('DEVICE_UNKNOWN: Device is no longer registered');
    }
    this.assertDeviceStateAllowsAccess(device, ipAddress, 'POST /api/auth/refresh');
  }

  // -------------------- Owner Device Lifecycle Controls --------------------

  listDevices(actor: AuthenticatedUser) {
    const devices = this.readDevices();
    let changed = false;
    for (const d of devices) {
      if (this.refreshDeviceExpiryInMemory(d)) changed = true;
    }
    if (changed) this.writeDevices(devices);

    const activeSessions = this.authService.listActiveSessions(actor, actor.role === Role.ADMIN);
    const sessionsByDevice = new Map<string, number>();
    for (const s of activeSessions) {
      sessionsByDevice.set(s.deviceId, (sessionsByDevice.get(s.deviceId) ?? 0) + 1);
    }

    const filtered = actor.role === Role.ADMIN ? devices : devices.filter((d) => d.userId === actor.id);
    return filtered.map((d) => ({
      ...this.toPublicDevice(d),
      activeSessionCount: sessionsByDevice.get(d.id) ?? 0,
      hasActiveSession: (sessionsByDevice.get(d.id) ?? 0) > 0,
      isTemporary: Boolean(d.expiresAt),
    }));
  }

  approveDevice(
    actor: AuthenticatedUser,
    deviceId: string,
    options: { permissions?: Partial<GuardianDevicePermissions>; expiresAt?: string | null; durationHours?: number },
    ipAddress: string,
  ) {
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === deviceId);
    if (!device) throw new NotFoundException('Device not found');
    if (device.status === 'REVOKED') {
      throw new BadRequestException('Revoked devices cannot be re-approved; pair with a fresh cryptographic keypair');
    }

    let expiresAt: string | null = device.expiresAt;
    if (typeof options.durationHours === 'number' && options.durationHours > 0) {
      expiresAt = new Date(Date.now() + options.durationHours * 3600_000).toISOString();
    } else if (Object.prototype.hasOwnProperty.call(options, 'expiresAt')) {
      expiresAt = options.expiresAt ? this.validateFutureIso(options.expiresAt) : null;
    }

    device.status = 'APPROVED';
    device.approvedAt = new Date().toISOString();
    device.approvedBy = actor.username;
    device.expiresAt = expiresAt;
    if (options.permissions) {
      device.permissions = {
        ...device.permissions,
        ...options.permissions,
      };
    }
    this.writeDevices(devices);

    this.recordEvent({
      eventType: 'device.approved',
      severity: 'info',
      deviceId: device.id,
      sourceAddress: ipAddress,
      actionTaken: `Owner @${actor.username} approved device "${device.deviceName}"`,
      recommendedResponse: 'No action required.',
      detail: `Device "${device.deviceName}" for @${device.username} approved${expiresAt ? ` (temporary until ${expiresAt})` : ''}.`,
    });
    return this.toPublicDevice(device);
  }

  rejectDevice(actor: AuthenticatedUser, deviceId: string, ipAddress: string) {
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === deviceId);
    if (!device) throw new NotFoundException('Device not found');
    device.status = 'REJECTED';
    device.revokedAt = new Date().toISOString();
    device.revokedBy = actor.username;
    this.writeDevices(devices);
    this.authService.revokeDeviceTokens(device.id, actor.id, ipAddress, 'device_rejected');
    this.recordEvent({
      eventType: 'device.rejected',
      severity: 'warning',
      deviceId: device.id,
      sourceAddress: ipAddress,
      actionTaken: `Owner @${actor.username} rejected device pairing request`,
      recommendedResponse: 'If you do not recognize this device, rotate the account password and verify Wi-Fi/Tailscale peers.',
      detail: `Rejected device "${device.deviceName}" (@${device.username}).`,
    });
    return this.toPublicDevice(device);
  }

  revokeDevice(actor: AuthenticatedUser, deviceId: string, ipAddress: string) {
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === deviceId);
    if (!device) throw new NotFoundException('Device not found');
    device.status = 'REVOKED';
    device.revokedAt = new Date().toISOString();
    device.revokedBy = actor.username;
    this.writeDevices(devices);

    const revoked = this.authService.revokeDeviceTokens(device.id, actor.id, ipAddress, 'owner_device_revocation');
    this.recordEvent({
      eventType: 'device.revoked',
      severity: 'high',
      deviceId: device.id,
      sourceAddress: ipAddress,
      actionTaken: `Revoked device credentials immediately (sessions=${revoked.terminatedSessions}, refreshTokens=${revoked.revokedRefreshTokens})`,
      recommendedResponse: 'Device must generate a brand-new keypair and request fresh Owner approval to reconnect.',
      detail: `Owner @${actor.username} revoked device "${device.deviceName}" (@${device.username}).`,
    });
    return { device: this.toPublicDevice(device), ...revoked };
  }

  updateDevice(
    actor: AuthenticatedUser,
    deviceId: string,
    patch: {
      deviceName?: string;
      permissions?: Partial<GuardianDevicePermissions>;
      expiresAt?: string | null;
      durationHours?: number;
    },
    ipAddress: string,
  ) {
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === deviceId);
    if (!device) throw new NotFoundException('Device not found');

    if (patch.deviceName !== undefined) {
      const clean = patch.deviceName.trim().slice(0, 80);
      if (!clean) throw new BadRequestException('Device name cannot be empty');
      device.deviceName = clean;
    }
    if (patch.permissions) {
      device.permissions = { ...device.permissions, ...patch.permissions };
    }
    if (typeof patch.durationHours === 'number' && patch.durationHours > 0) {
      device.expiresAt = new Date(Date.now() + patch.durationHours * 3600_000).toISOString();
      if (device.status === 'EXPIRED') device.status = 'APPROVED';
    } else if (Object.prototype.hasOwnProperty.call(patch, 'expiresAt')) {
      device.expiresAt = patch.expiresAt ? this.validateFutureIso(patch.expiresAt) : null;
      if (device.status === 'EXPIRED' && (!device.expiresAt || new Date(device.expiresAt).getTime() > Date.now())) {
        device.status = 'APPROVED';
      }
    }

    this.writeDevices(devices);
    this.recordEvent({
      eventType: 'device.updated',
      severity: 'info',
      deviceId: device.id,
      sourceAddress: ipAddress,
      actionTaken: `Updated device settings for "${device.deviceName}"`,
      recommendedResponse: 'No action required.',
      detail: `Owner @${actor.username} updated name/permissions/expiry on "${device.deviceName}".`,
    });
    return this.toPublicDevice(device);
  }

  terminateDeviceSessions(actor: AuthenticatedUser, deviceId: string, ipAddress: string) {
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === deviceId);
    if (!device) throw new NotFoundException('Device not found');
    const res = this.authService.revokeDeviceTokens(device.id, actor.id, ipAddress, 'manual_session_termination');
    this.recordEvent({
      eventType: 'device.sessions_terminated',
      severity: 'warning',
      deviceId: device.id,
      sourceAddress: ipAddress,
      actionTaken: `Terminated ${res.terminatedSessions} session(s) and ${res.revokedRefreshTokens} refresh token(s)`,
      recommendedResponse: 'Device will need to re-authenticate via Ed25519 challenge.',
      detail: `Owner @${actor.username} terminated active sessions on "${device.deviceName}".`,
    });
    return { deviceId: device.id, ...res };
  }

  setAppLock(actor: AuthenticatedUser, locked: boolean, reason: string | undefined, ipAddress: string) {
    const policy: GuardianPolicy = {
      appLocked: locked,
      appLockReason: locked ? (reason?.trim().slice(0, 180) || 'Emergency security lock enabled by Owner') : null,
      appLockedAt: locked ? new Date().toISOString() : null,
      appLockedBy: locked ? actor.username : null,
    };
    durableWriteJson(this.policyPath, policy, 0o600);
    this.recordEvent({
      eventType: locked ? 'guardian.app_locked' : 'guardian.app_unlocked',
      severity: locked ? 'high' : 'info',
      sourceAddress: ipAddress,
      actionTaken: locked ? 'Locked all non-owner application access immediately' : 'Restored normal application access',
      recommendedResponse: locked ? 'Investigate security alerts before unlocking.' : 'No action required.',
      detail: `Owner @${actor.username} ${locked ? 'ENABLED' : 'DISABLED'} Emergency App Lock.`,
    });
    return policy;
  }

  // -------------------- Overview, Network, Storage, Events & Notifications --------------------

  overview(actor: AuthenticatedUser) {
    const devices = this.listDevices(actor);
    const daemon = this.readDaemonStatus();
    const policy = this.readPolicy();
    const network = this.inspectNetworkSecurity();
    const storage = this.inspectStorageSecurity();
    const activeSessions = this.authService.listActiveSessions(actor, true);
    const notifications = this.readNotifications();
    const chain = this.verifyGuardianEventChain();
    const monitorStatus = this.securityMonitor?.status();

    const counts = {
      total: devices.length,
      approved: devices.filter((d) => d.status === 'APPROVED').length,
      pending: devices.filter((d) => d.status === 'PENDING').length,
      rejected: devices.filter((d) => d.status === 'REJECTED').length,
      revoked: devices.filter((d) => d.status === 'REVOKED').length,
      expired: devices.filter((d) => d.status === 'EXPIRED').length,
      temporary: devices.filter((d) => d.isTemporary && d.status === 'APPROVED').length,
    };

    const recentEvents = this.readEvents().slice(-60).reverse();
    const suspiciousAttempts = recentEvents.filter((e) =>
      e.eventType.includes('denied') || e.eventType.includes('invalid_') || e.eventType.includes('burst') || e.severity === 'critical',
    ).length;

    const overallHealth =
      network.funnelEnabled || storage.warnings.length > 0 || !chain.intact
        ? 'warning'
        : counts.pending > 0 || suspiciousAttempts > 0
          ? 'attention'
          : 'healthy';

    return {
      checkedAt: new Date().toISOString(),
      overallHealth,
      strictApprovedDevicePolicy: process.env.MYNAS_REQUIRE_APPROVED_DEVICE === 'true',
      llmUsed: false,
      daemon,
      policy,
      deviceCounts: counts,
      activeSessionsCount: activeSessions.length,
      suspiciousAttemptsCount: suspiciousAttempts,
      unreadNotificationsCount: notifications.filter((n) => !n.acknowledged).length,
      eventChain: chain,
      blockedIps: this.authService.listBlockedIps(),
      networkSummary: {
        tailscaleConnected: network.tailscale.connected,
        funnelEnabled: network.funnelEnabled,
        publicExposureStatus: network.publicExposureStatus,
        firewallStatus: network.firewall.status,
        listeningPortsCount: network.listeningPorts.length,
      },
      storageSummary: {
        overallStatus: storage.overallStatus,
        mounted: storage.mounted,
        encrypted: storage.encrypted,
        warningsCount: storage.warnings.length,
      },
      monitorAlertsCount: monitorStatus?.alerts?.length ?? 0,
    };
  }

  inspectNetworkSecurity() {
    const isLinux = platform() === 'linux';
    const lanIps: string[] = [];
    for (const entries of Object.values(networkInterfaces())) {
      for (const net of entries ?? []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
          lanIps.push(net.address);
        }
      }
    }

    const tailscale = {
      installed: false,
      daemonStatus: 'unavailable',
      connected: false,
      selfHostname: null as string | null,
      tailnetIps: [] as string[],
      registeredPeersCount: 0,
      tailscaleSshEnabled: false,
      exitNodeActive: false,
      subnetRoutes: [] as string[],
      serveConfigSummary: 'not-inspected',
    };
    let funnelEnabled = false;
    const firewall = { status: isLinux ? 'unknown' : 'host-not-linux', detail: '' };
    const listeningPorts: Array<{ proto: string; address: string; port: number | null; scope: 'loopback' | 'lan-or-all' }> = [];

    if (isLinux) {
      const ts = spawnSync('tailscale', ['status', '--json'], { encoding: 'utf8', timeout: 4000, windowsHide: true });
      if (!ts.error && ts.stdout) {
        tailscale.installed = true;
        try {
          const data = JSON.parse(ts.stdout) as {
            BackendState?: string;
            Self?: { HostName?: string; TailscaleIPs?: string[]; PrimaryRoutes?: string[]; ExitNode?: boolean; Capabilities?: string[] };
            Peer?: Record<string, unknown>;
          };
          tailscale.daemonStatus = data.BackendState || 'unknown';
          tailscale.connected = data.BackendState === 'Running';
          tailscale.selfHostname = data.Self?.HostName ?? null;
          tailscale.tailnetIps = data.Self?.TailscaleIPs ?? [];
          tailscale.registeredPeersCount = data.Peer ? Object.keys(data.Peer).length : 0;
          tailscale.exitNodeActive = Boolean(data.Self?.ExitNode);
          tailscale.subnetRoutes = data.Self?.PrimaryRoutes ?? [];
          tailscale.tailscaleSshEnabled = JSON.stringify(data.Self?.Capabilities ?? []).includes('ssh');
        } catch {
          tailscale.daemonStatus = 'parse-error';
        }
      }

      if (tailscale.installed) {
        const serve = spawnSync('tailscale', ['serve', 'status'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
        if (!serve.error && serve.stdout) {
          tailscale.serveConfigSummary = serve.stdout.trim().slice(0, 300) || 'No serve config';
        }
        const funnel = spawnSync('tailscale', ['funnel', 'status'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
        if (!funnel.error && funnel.stdout) {
          const out = funnel.stdout.toLowerCase();
          funnelEnabled = out.includes('funnel on') || (out.includes('https://') && !out.includes('no serve config'));
        }
      }

      const ufw = spawnSync('ufw', ['status'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
      if (!ufw.error && ufw.stdout) {
        const firstLine = ufw.stdout.split('\n')[0]?.trim() || 'unknown';
        firewall.status = firstLine.toLowerCase().includes('active') ? 'active' : 'inactive';
        firewall.detail = ufw.stdout.trim().slice(0, 400);
      } else {
        firewall.status = 'unavailable-or-unprivileged';
        firewall.detail = 'Run sudo ufw status on the Raspberry Pi to verify live firewall rules.';
      }

      const ss = spawnSync('ss', ['-tulnH'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
      if (!ss.error && ss.stdout) {
        for (const line of ss.stdout.split('\n').filter(Boolean).slice(0, 40)) {
          const cols = line.trim().split(/\s+/);
          const proto = cols[0] || '';
          const address = cols[4] || '';
          const m = /:(\d+)$/.exec(address);
          const port = m ? Number(m[1]) : null;
          const isLoopback = address.startsWith('127.') || address.startsWith('[::1]');
          listeningPorts.push({ proto, address, port, scope: isLoopback ? 'loopback' : 'lan-or-all' });
        }
      }
    }

    const appPort = Number(process.env.PORT ?? 3000);
    const publicExposureStatus = funnelEnabled
      ? 'PUBLIC_FUNNEL_ENABLED'
      : isLinux
        ? 'PRIVATE_ONLY'
        : 'LOCAL_HOST_ONLY';

    return {
      checkedAt: new Date().toISOString(),
      platform: platform(),
      hostLimitation: isLinux
        ? null
        : 'Running on non-Linux host. Tailscale daemon, UFW firewall, and Linux ss socket inspection execute live on Raspberry Pi OS.',
      lanIps,
      localLanWorksWithoutTailscale: true,
      tailscale,
      funnelEnabled,
      publicExposureStatus,
      firewall,
      listeningPorts,
      exposureMatrix: [
        {
          service: 'MyNAS Web & API',
          port: appPort,
          lan: 'Reachable on home LAN (requires Device Guardian + user authentication)',
          tailnet: tailscale.connected ? 'Reachable via Tailscale Serve HTTPS (still requires Device Guardian + user auth)' : 'Not active',
          publicInternet: funnelEnabled ? 'EXPOSED via Tailscale Funnel (NOT RECOMMENDED)' : 'Blocked (Funnel disabled, no port forwarding)',
        },
        {
          service: 'Raspberry Pi SSH',
          port: 22,
          lan: isLinux ? 'Admin management only (key-based auth recommended)' : 'N/A on dev host',
          tailnet: tailscale.tailscaleSshEnabled ? 'Tailscale SSH active (review ACLs)' : 'Disabled on tailnet by default',
          publicInternet: 'Blocked (never expose port 22 publicly)',
        },
      ],
      architectureNote:
        'Tailscale is an optional remote connectivity layer, NOT MyNAS identity or authorization. When enabled, Tailscale uses Tailscale coordination servers for device key exchange and peer discovery, prefers direct peer-to-peer WireGuard tunnels, and falls back to encrypted DERP relays if NAT traversal blocks direct UDP. Every Tailscale request must still pass Device Guardian cryptographic device approval and user authentication. If Tailscale is offline, local home LAN access continues working without interruption.',
    };
  }

  inspectStorageSecurity() {
    const hw = this.hardwareHealth?.health();
    let securityDevices: Array<{ encrypted?: boolean; encryptionType?: string }> = [];
    let discoveredDrives: unknown[] = [];
    try {
      securityDevices = (this.storageSecurity?.listDevices() ?? []) as Array<{ encrypted?: boolean; encryptionType?: string }>;
    } catch {
      securityDevices = [];
    }
    try {
      if (platform() === 'linux') {
        discoveredDrives = this.storageManager?.discover() ?? [];
      }
    } catch {
      discoveredDrives = [];
    }

    const warnings: string[] = [...(hw?.warnings ?? [])];
    const mounted = existsSync(this.root);
    if (!mounted) warnings.push(`Primary data root (${this.root}) is currently unavailable or disconnected.`);

    const hasLuks = securityDevices.some((d) => d.encrypted || d.encryptionType === 'luks');
    const vaultKeyFileExists = existsSync(join(this.systemRoot, 'user-vaults.json'));
    const driveLockExists = existsSync(join(this.systemRoot, 'drive-lock.json'));
    const encrypted = hasLuks || vaultKeyFileExists;
    const encryptionMode = hasLuks
      ? 'LUKS block-level encryption + per-user AES-256-GCM vault'
      : vaultKeyFileExists
        ? 'Per-user AES-256-GCM file vault at rest'
        : driveLockExists
          ? 'Application Drive Password Lock (enable Per-User Vault or LUKS for cryptographic at-rest encryption)'
          : 'Unencrypted (enable Per-User Vault or LUKS for at-rest protection)';

    return {
      checkedAt: new Date().toISOString(),
      dataRoot: this.root,
      mounted,
      mountReadOnly: Boolean(hw?.mountHealth?.readOnly),
      overallStatus: warnings.length > 0 ? 'warning' : 'healthy',
      encrypted,
      encryptionMode,
      smartDrives: hw?.drives ?? [],
      detectedDevices: discoveredDrives,
      warnings,
      powerLossNote:
        'Software safeguards (fsync + atomic rename, journaled filesystem, pre-write capacity checks, safe unmount) significantly reduce corruption risk, but cannot completely prevent data loss during abrupt power loss without a UPS battery backup and official 27W Raspberry Pi 5 PSU.',
    };
  }

  readDaemonStatus() {
    const candidates = [this.heartbeatPath, join(this.fallbackDir, 'guardian-heartbeat.json')];
    for (const p of candidates) {
      if (!existsSync(p)) continue;
      try {
        const hb = JSON.parse(readFileSync(p, 'utf8')) as {
          checkedAt: string;
          intervalSeconds?: number;
          pid?: number;
          mainAppHealthy?: boolean;
          storageAvailable?: boolean;
          storageReadOnly?: boolean;
          funnelEnabled?: boolean;
          usingFallbackStateDir?: boolean;
          version?: string;
        };
        const ageSec = Math.round((Date.now() - new Date(hb.checkedAt).getTime()) / 1000);
        const maxFreshSec = Math.max(90, (hb.intervalSeconds ?? 30) * 3);
        return {
          operational: ageSec <= maxFreshSec,
          status: ageSec <= maxFreshSec ? 'running' : 'stale',
          heartbeatAgeSeconds: ageSec,
          ...hb,
          warning: ageSec > maxFreshSec
            ? `Device Guardian daemon heartbeat is stale (${ageSec}s old). Check sudo systemctl status mynas-device-guardian.`
            : null,
        };
      } catch {
        // Try next candidate
      }
    }
    return {
      operational: false,
      status: 'not-running',
      heartbeatAgeSeconds: null,
      pid: null,
      checkedAt: null,
      warning: 'Independent Device Guardian daemon has not reported a heartbeat yet. Backend enforcement remains active; start mynas-device-guardian.service on Raspberry Pi for out-of-band monitoring.',
    };
  }

  listEvents(limit = 100) {
    return this.readEvents().slice(-Math.min(Math.max(limit, 1), 300)).reverse();
  }

  listNotifications(limit = 100) {
    return this.readNotifications().slice(0, Math.min(Math.max(limit, 1), 250));
  }

  acknowledgeNotification(actor: AuthenticatedUser, id: string) {
    const items = this.readNotifications();
    const target = items.find((n) => n.id === id);
    if (!target) throw new NotFoundException('Notification not found');
    target.acknowledged = true;
    target.acknowledgedAt = new Date().toISOString();
    target.deliveryStatus = 'acknowledged';
    durableWriteJson(this.notificationsPath, items, 0o600);
    return target;
  }

  acknowledgeAllNotifications() {
    const now = new Date().toISOString();
    const items = this.readNotifications().map((n) =>
      n.acknowledged ? n : { ...n, acknowledged: true, acknowledgedAt: now, deliveryStatus: 'acknowledged' as const },
    );
    durableWriteJson(this.notificationsPath, items, 0o600);
    return { acknowledgedCount: items.length };
  }

  removeNotification(id: string) {
    const items = this.readNotifications();
    const next = items.filter((n) => n.id !== id);
    if (next.length === items.length) throw new NotFoundException('Notification not found');
    durableWriteJson(this.notificationsPath, next, 0o600);
    return { removed: true, id };
  }

  clearNotifications(mode: 'read' | 'all') {
    const items = this.readNotifications();
    const next = mode === 'all' ? [] : items.filter((n) => !n.acknowledged);
    const removedCount = items.length - next.length;
    durableWriteJson(this.notificationsPath, next, 0o600);
    return { cleared: true, mode, removedCount, remainingCount: next.length };
  }

  exportSanitizedLogs(actor: AuthenticatedUser) {
    this.recordEvent({
      eventType: 'guardian.logs_exported',
      severity: 'info',
      sourceAddress: null,
      actionTaken: `Owner @${actor.username} exported sanitized security audit logs`,
      recommendedResponse: 'Store exported logs safely.',
      detail: 'Generated sanitized security bundle with zero credentials, private keys, tokens, or file contents.',
    });

    return {
      exportedAt: new Date().toISOString(),
      exportedBy: actor.username,
      sanitized: true,
      containsCredentialsOrFileContents: false,
      daemonStatus: this.readDaemonStatus(),
      eventChainVerification: this.verifyGuardianEventChain(),
      devices: this.readDevices().map((d) => this.toPublicDevice(d)),
      events: this.readEvents().slice(-500),
      notifications: this.readNotifications().slice(0, 250),
    };
  }

  verifyGuardianEventChain(): { intact: boolean; entryCount: number; latestHash: string | null; brokenAtSeq: number | null } {
    const entries = this.readEvents();
    let expectedPrev = 'GENESIS';
    for (let i = 0; i < entries.length; i += 1) {
      const e = entries[i];
      const expectedSeq = i + 1;
      const body = `${e.seq}|${e.timestamp}|${e.eventType}|${e.severity}|${e.deviceId ?? ''}|${e.sourceAddress ?? ''}|${e.detail}|${e.prevHash}`;
      const computed = createHash('sha256').update(body, 'utf8').digest('hex');
      if (e.seq !== expectedSeq || e.prevHash !== expectedPrev || e.entryHash !== computed) {
        return { intact: false, entryCount: entries.length, latestHash: entries[entries.length - 1]?.entryHash ?? null, brokenAtSeq: e.seq };
      }
      expectedPrev = e.entryHash;
    }
    return {
      intact: true,
      entryCount: entries.length,
      latestHash: entries[entries.length - 1]?.entryHash ?? null,
      brokenAtSeq: null,
    };
  }

  // -------------------- Internal Helpers --------------------

  recordEvent(input: {
    eventType: string;
    severity: 'info' | 'warning' | 'high' | 'critical';
    deviceId?: string | null;
    sourceAddress?: string | null;
    actionTaken: string;
    recommendedResponse: string;
    detail: string;
  }) {
    try {
      const existing = this.readEvents();
      const prev = existing[existing.length - 1];
      const seq = prev ? prev.seq + 1 : 1;
      const prevHash = prev ? prev.entryHash : 'GENESIS';
      const timestamp = new Date().toISOString();
      const cleanDetail = this.sanitizeLogText(input.detail);
      const cleanAction = this.sanitizeLogText(input.actionTaken);
      const cleanResponse = this.sanitizeLogText(input.recommendedResponse);
      const deviceId = input.deviceId ?? null;
      const sourceAddress = input.sourceAddress ?? null;
      const body = `${seq}|${timestamp}|${input.eventType}|${input.severity}|${deviceId ?? ''}|${sourceAddress ?? ''}|${cleanDetail}|${prevHash}`;
      const entryHash = createHash('sha256').update(body, 'utf8').digest('hex');

      const record: GuardianEventRecord = {
        seq,
        id: crypto.randomUUID(),
        eventType: input.eventType,
        timestamp,
        deviceId,
        sourceAddress,
        severity: input.severity,
        actionTaken: cleanAction,
        recommendedResponse: cleanResponse,
        detail: cleanDetail,
        prevHash,
        entryHash,
      };
      writeFileSync(this.eventsPath, `${JSON.stringify(record)}\n`, { mode: 0o600, flag: 'a' });

      if (input.severity === 'warning' || input.severity === 'high' || input.severity === 'critical') {
        const notifications = this.readNotifications();
        const notif: GuardianNotificationRecord = {
          id: record.id,
          eventType: record.eventType,
          timestamp: record.timestamp,
          deviceId: record.deviceId,
          sourceAddress: record.sourceAddress,
          severity: input.severity,
          actionTaken: record.actionTaken,
          recommendedResponse: record.recommendedResponse,
          detail: record.detail,
          acknowledged: false,
          acknowledgedAt: null,
          deliveryStatus: 'queued-local',
          source: 'device-guardian-backend',
        };
        durableWriteJson(this.notificationsPath, [notif, ...notifications].slice(0, 250), 0o600);
      }
      this.securityMonitor?.appendChain('device-guardian', input.eventType, cleanDetail);
    } catch {
      // Non-fatal
    }
  }

  private assertDeviceStateAllowsAccess(device: GuardianDeviceRecord, ipAddress: string, target = 'auth') {
    if (device.status === 'PENDING') {
      this.recordEvent({
        eventType: 'guardian.pending_device_denied',
        severity: 'warning',
        deviceId: device.id,
        sourceAddress: ipAddress,
        actionTaken: 'Blocked unapproved pending device from accessing NAS',
        recommendedResponse: 'Approve or reject the pending device in Device Guardian.',
        detail: `Pending device "${device.deviceName}" attempted ${target}.`,
      });
      throw new ForbiddenException('DEVICE_PENDING_APPROVAL: This device awaits explicit Owner approval in Device Guardian');
    }
    if (device.status === 'REJECTED') {
      this.recordEvent({
        eventType: 'guardian.rejected_device_denied',
        severity: 'high',
        deviceId: device.id,
        sourceAddress: ipAddress,
        actionTaken: 'Blocked previously rejected device',
        recommendedResponse: 'Investigate repeated access attempts from a rejected device.',
        detail: `Rejected device "${device.deviceName}" attempted ${target}.`,
      });
      throw new ForbiddenException('DEVICE_REJECTED: Access for this device was rejected by the NAS Owner');
    }
    if (device.status === 'REVOKED') {
      this.recordEvent({
        eventType: 'guardian.revoked_device_denied',
        severity: 'high',
        deviceId: device.id,
        sourceAddress: ipAddress,
        actionTaken: 'Blocked revoked device immediately',
        recommendedResponse: 'Verify whether a revoked/lost device is still trying to reach the NAS.',
        detail: `Revoked device "${device.deviceName}" attempted ${target}.`,
      });
      throw new ForbiddenException('DEVICE_REVOKED: This device has been revoked by the NAS Owner');
    }
    if (device.status === 'EXPIRED') {
      this.recordEvent({
        eventType: 'guardian.expired_device_denied',
        severity: 'warning',
        deviceId: device.id,
        sourceAddress: ipAddress,
        actionTaken: 'Blocked expired temporary device authorization',
        recommendedResponse: 'Extend expiry in Device Guardian if temporary access is still needed.',
        detail: `Expired temporary device "${device.deviceName}" attempted ${target}.`,
      });
      throw new ForbiddenException('DEVICE_EXPIRED: Temporary authorization for this device has expired');
    }
  }

  private findAndRefreshExpiry(deviceId: string): GuardianDeviceRecord | null {
    const devices = this.readDevices();
    const device = devices.find((d) => d.id === deviceId);
    if (!device) return null;
    if (this.refreshDeviceExpiryInMemory(device)) {
      this.writeDevices(devices);
    }
    return device;
  }

  private refreshDeviceExpiryInMemory(device: GuardianDeviceRecord): boolean {
    if (device.status === 'APPROVED' && device.expiresAt && new Date(device.expiresAt).getTime() <= Date.now()) {
      device.status = 'EXPIRED';
      return true;
    }
    return false;
  }

  private parseEd25519PublicKey(pem: string) {
    try {
      const publicKey = createPublicKey(pem);
      if (publicKey.asymmetricKeyType !== 'ed25519') {
        throw new BadRequestException('Only Ed25519 public keys are accepted for Device Guardian identity');
      }
      const spki = publicKey.export({ format: 'der', type: 'spki' });
      const fingerprint = createHash('sha256').update(spki).digest('hex');
      return { publicKey, fingerprint };
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException('Invalid Ed25519 SPKI public key PEM');
    }
  }

  private consumeChallenge(challengeId: string, purpose: 'pairing' | 'auth', expectedDeviceId?: string): PendingChallenge {
    const ch = this.challenges.get(challengeId);
    this.challenges.delete(challengeId);
    if (!ch || ch.purpose !== purpose || ch.expiresAtMs <= Date.now()) {
      throw new UnauthorizedException('Cryptographic challenge is invalid or expired');
    }
    if (expectedDeviceId && ch.deviceId !== expectedDeviceId) {
      throw new UnauthorizedException('Challenge does not match the specified device');
    }
    return ch;
  }

  private pruneExpiredChallenges() {
    const now = Date.now();
    for (const [key, ch] of this.challenges.entries()) {
      if (ch.expiresAtMs <= now) this.challenges.delete(key);
    }
  }

  private enforceRateLimit(key: string, maxRequests: number) {
    const now = Date.now();
    const prev = this.rateLimits.get(key);
    if (prev && prev.resetAt > now) {
      if (prev.count >= maxRequests) {
        throw new HttpException('Too many Device Guardian requests. Please wait before trying again.', HttpStatus.TOO_MANY_REQUESTS);
      }
      prev.count += 1;
      return;
    }
    this.rateLimits.set(key, { count: 1, resetAt: now + 15 * 60_000 });
  }

  private validateFutureIso(value: string): string {
    const ms = new Date(value).getTime();
    if (!Number.isFinite(ms) || ms <= Date.now()) {
      throw new BadRequestException('Device expiry timestamp must be a valid future date');
    }
    return new Date(ms).toISOString();
  }

  private sanitizeLogText(text: string): string {
    return String(text || '')
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[PRIVATE_KEY_REDACTED]')
      .replace(/(password|secret|token|privateKey)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
      .slice(0, 400);
  }

  private toPublicDevice(d: GuardianDeviceRecord) {
    return {
      id: d.id,
      userId: d.userId,
      username: d.username,
      deviceName: d.deviceName,
      deviceType: d.deviceType,
      fingerprint: d.fingerprint,
      status: d.status,
      permissions: d.permissions,
      registeredAt: d.registeredAt,
      approvedAt: d.approvedAt,
      approvedBy: d.approvedBy,
      lastAuthenticatedAt: d.lastAuthenticatedAt,
      lastIpAddress: d.lastIpAddress,
      expiresAt: d.expiresAt,
      revokedAt: d.revokedAt,
      revokedBy: d.revokedBy,
    };
  }

  private readDevices(): GuardianDeviceRecord[] {
    if (!existsSync(this.devicesPath)) return [];
    try {
      return JSON.parse(readFileSync(this.devicesPath, 'utf8')) as GuardianDeviceRecord[];
    } catch {
      return [];
    }
  }

  private writeDevices(devices: GuardianDeviceRecord[]) {
    durableWriteJson(this.devicesPath, devices, 0o600);
  }

  private readPolicy(): GuardianPolicy {
    if (!existsSync(this.policyPath)) {
      return { appLocked: false, appLockReason: null, appLockedAt: null, appLockedBy: null };
    }
    try {
      return JSON.parse(readFileSync(this.policyPath, 'utf8')) as GuardianPolicy;
    } catch {
      return { appLocked: false, appLockReason: null, appLockedAt: null, appLockedBy: null };
    }
  }

  private readEvents(): GuardianEventRecord[] {
    if (!existsSync(this.eventsPath)) return [];
    try {
      return readFileSync(this.eventsPath, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as GuardianEventRecord);
    } catch {
      return [];
    }
  }

  private readNotifications(): GuardianNotificationRecord[] {
    if (!existsSync(this.notificationsPath)) return [];
    try {
      return JSON.parse(readFileSync(this.notificationsPath, 'utf8')) as GuardianNotificationRecord[];
    } catch {
      return [];
    }
  }
}
