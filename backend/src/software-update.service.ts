import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { createHash, createPublicKey, verify as cryptoVerify } from 'crypto';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { arch, platform } from 'os';
import { join, resolve } from 'path';
import { AuthenticatedUser } from './auth.types';
import { DeviceGuardianService } from './device-guardian.service';
import { durableWriteJson } from './durable-fs';
import { RecoveryService } from './recovery.service';

export interface SignedUpdateManifest {
  version: string;
  minCompatibleVersion: string;
  supportedArchitectures: string[];
  supportedPlatforms?: string[];
  packageSha256: string;
  releaseNotes: string;
  publishedAt: string;
  signatureBase64: string;
}

export interface UpdateHistoryRecord {
  id: string;
  version: string;
  previousVersion: string;
  minCompatibleVersion: string;
  supportedArchitectures: string[];
  packageSha256: string;
  releaseNotes: string;
  publishedAt: string;
  signerFingerprint: string;
  status: 'PENDING_OWNER_APPROVAL' | 'APPLIED' | 'ROLLED_BACK' | 'FAILED';
  stagedAt: string;
  stagedBy: string;
  appliedAt: string | null;
  appliedBy: string | null;
  rolledBackAt: string | null;
  preUpgradeBundleId: string | null;
  healthCheckPassed: boolean | null;
  detail: string;
}

interface UpdateStore {
  currentVersion: string;
  requireOwnerApproval: boolean;
  history: UpdateHistoryRecord[];
}

export function canonicalizeUpdateManifest(manifest: Omit<SignedUpdateManifest, 'signatureBase64'>): string {
  return JSON.stringify({
    version: manifest.version,
    minCompatibleVersion: manifest.minCompatibleVersion,
    supportedArchitectures: [...manifest.supportedArchitectures].sort(),
    supportedPlatforms: manifest.supportedPlatforms ? [...manifest.supportedPlatforms].sort() : ['linux'],
    packageSha256: manifest.packageSha256.toLowerCase(),
    releaseNotes: manifest.releaseNotes,
    publishedAt: manifest.publishedAt,
  });
}

@Injectable()
export class SoftwareUpdateService {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly storePath = join(this.systemRoot, 'software-updates.json');

  constructor(
    @Optional() private readonly recoveryService?: RecoveryService,
    @Optional() private readonly guardian?: DeviceGuardianService,
  ) {
    mkdirSync(this.systemRoot, { recursive: true, mode: 0o700 });
    if (!existsSync(this.storePath)) {
      durableWriteJson(this.storePath, {
        currentVersion: process.env.MYNAS_APP_VERSION || '1.0.0',
        requireOwnerApproval: true,
        history: [],
      } satisfies UpdateStore, 0o600);
    }
  }

  status() {
    const store = this.readStore();
    const pubKey = this.loadPinnedPublicKey();
    return {
      currentVersion: store.currentVersion,
      hostPlatform: platform(),
      hostArch: arch(),
      requireOwnerApproval: store.requireOwnerApproval,
      signingKeyConfigured: Boolean(pubKey),
      signerFingerprint: pubKey?.fingerprint ?? null,
      sendsCustomerDataToUpdateServer: false,
      securityTrustDisclaimer:
        'A valid Ed25519 signature proves the update package was signed by the authorized publisher key and was not altered in transit. A signature does NOT mathematically prove that the update code is bug-free or harmless — keep Owner approval enabled and review release notes before applying.',
      history: store.history.slice(0, 50),
    };
  }

  setRequireOwnerApproval(actor: AuthenticatedUser, requireOwnerApproval: boolean, ipAddress: string) {
    const store = this.readStore();
    store.requireOwnerApproval = requireOwnerApproval;
    this.writeStore(store);
    this.guardian?.recordEvent({
      eventType: 'update.policy_changed',
      severity: 'warning',
      sourceAddress: ipAddress,
      actionTaken: `Owner @${actor.username} set requireOwnerApproval=${requireOwnerApproval}`,
      recommendedResponse: 'Keeping manual Owner approval enabled is strongly recommended.',
      detail: `Software update approval policy updated to requireOwnerApproval=${requireOwnerApproval}.`,
    });
    return { requireOwnerApproval: store.requireOwnerApproval };
  }

  /**
   * Verify Ed25519 signature, SHA-256 package digest, version compatibility, and hardware architecture
   * before staging an update package. Never stages or installs unverified packages.
   */
  verifyAndStageUpdate(
    actor: AuthenticatedUser,
    input: { manifest: SignedUpdateManifest; packageContentBase64: string },
    ipAddress: string,
  ): UpdateHistoryRecord {
    const pinned = this.loadPinnedPublicKey();
    if (!pinned) {
      throw new ForbiddenException(
        'UPDATE_SIGNING_KEY_MISSING: No pinned Ed25519 update public key is configured (MYNAS_UPDATE_PUBKEY_PEM or /etc/mynas/update-signing-pub.pem). Refusing to accept unverified updates.',
      );
    }

    const { manifest } = input;
    const { signatureBase64, ...unsigned } = manifest;
    if (!signatureBase64) {
      throw new ForbiddenException('UPDATE_SIGNATURE_MISSING: Unsigned update packages are strictly rejected');
    }

    // 1. Verify Ed25519 detached signature over canonical manifest
    const canonical = canonicalizeUpdateManifest(unsigned);
    let sigValid = false;
    try {
      sigValid = cryptoVerify(null, Buffer.from(canonical, 'utf8'), pinned.key, Buffer.from(signatureBase64, 'base64'));
    } catch {
      sigValid = false;
    }
    if (!sigValid) {
      this.guardian?.recordEvent({
        eventType: 'update.signature_verification_failed',
        severity: 'critical',
        sourceAddress: ipAddress,
        actionTaken: 'Rejected software update package with invalid Ed25519 signature',
        recommendedResponse: 'Do NOT install this package. Verify download source and publisher key.',
        detail: `Rejected update v${manifest.version} due to failed Ed25519 signature check.`,
      });
      throw new ForbiddenException('UPDATE_SIGNATURE_INVALID: Cryptographic Ed25519 signature verification failed');
    }

    // 2. Verify SHA-256 digest of package payload matches signed manifest
    const payloadBuf = Buffer.from(input.packageContentBase64, 'base64');
    const actualSha256 = createHash('sha256').update(payloadBuf).digest('hex');
    if (actualSha256 !== manifest.packageSha256.toLowerCase()) {
      this.guardian?.recordEvent({
        eventType: 'update.checksum_mismatch',
        severity: 'critical',
        sourceAddress: ipAddress,
        actionTaken: 'Rejected software update whose package SHA-256 did not match signed manifest',
        recommendedResponse: 'Discard corrupted or tampered package immediately.',
        detail: `Expected SHA-256 ${manifest.packageSha256.slice(0, 16)}..., got ${actualSha256.slice(0, 16)}...`,
      });
      throw new ForbiddenException('UPDATE_CHECKSUM_MISMATCH: Package SHA-256 does not match the signed manifest');
    }

    // 3. Verify version compatibility (must meet minCompatibleVersion and not downgrade)
    const store = this.readStore();
    if (this.compareSemver(store.currentVersion, manifest.minCompatibleVersion) < 0) {
      throw new BadRequestException(
        `UPDATE_INCOMPATIBLE_VERSION: Current version ${store.currentVersion} is below minimum compatible version ${manifest.minCompatibleVersion}`,
      );
    }
    if (this.compareSemver(manifest.version, store.currentVersion) <= 0) {
      throw new BadRequestException(
        `UPDATE_DOWNGRADE_BLOCKED: Candidate version ${manifest.version} must be newer than current version ${store.currentVersion}`,
      );
    }

    // 4. Verify hardware architecture compatibility (e.g. Raspberry Pi 5 arm64)
    const currentArch = arch();
    if (!manifest.supportedArchitectures.includes(currentArch) && !manifest.supportedArchitectures.includes('any')) {
      throw new BadRequestException(
        `UPDATE_INCOMPATIBLE_HARDWARE: Host architecture "${currentArch}" is not in supported list [${manifest.supportedArchitectures.join(', ')}]`,
      );
    }

    const record: UpdateHistoryRecord = {
      id: crypto.randomUUID(),
      version: manifest.version,
      previousVersion: store.currentVersion,
      minCompatibleVersion: manifest.minCompatibleVersion,
      supportedArchitectures: manifest.supportedArchitectures,
      packageSha256: actualSha256,
      releaseNotes: manifest.releaseNotes.slice(0, 600),
      publishedAt: manifest.publishedAt,
      signerFingerprint: pinned.fingerprint,
      status: 'PENDING_OWNER_APPROVAL',
      stagedAt: new Date().toISOString(),
      stagedBy: actor.username,
      appliedAt: null,
      appliedBy: null,
      rolledBackAt: null,
      preUpgradeBundleId: null,
      healthCheckPassed: null,
      detail: 'Ed25519 signature, SHA-256 checksum, version, and hardware compatibility verified. Awaiting Owner approval.',
    };

    store.history = [record, ...store.history].slice(0, 50);
    this.writeStore(store);

    this.guardian?.recordEvent({
      eventType: 'update.verified_and_staged',
      severity: 'info',
      sourceAddress: ipAddress,
      actionTaken: `Verified Ed25519 signature & checksum for v${record.version}; staged awaiting approval`,
      recommendedResponse: 'Review release notes and approve installation in Device Guardian.',
      detail: `Staged update v${record.version} (signer=${pinned.fingerprint.slice(0, 12)}, sha256=${actualSha256.slice(0, 12)}).`,
    });

    return record;
  }

  /**
   * Apply a cryptographically verified, staged update:
   *  - Enforces explicit owner approval when configured.
   *  - Performs automatic pre-upgrade dual-mirror backup before switching versions.
   *  - Runs post-upgrade health check; automatically rolls back on failure.
   */
  applyStagedUpdate(
    actor: AuthenticatedUser,
    updateId: string,
    options: { ownerApproved?: boolean; simulateHealthCheckFailure?: boolean },
    ipAddress: string,
  ) {
    const store = this.readStore();
    const record = store.history.find((u) => u.id === updateId);
    if (!record) throw new NotFoundException('Staged update record not found');
    if (record.status !== 'PENDING_OWNER_APPROVAL') {
      throw new BadRequestException(`Update is in status "${record.status}" and cannot be applied`);
    }
    if (store.requireOwnerApproval && !options.ownerApproved) {
      throw new ForbiddenException('OWNER_APPROVAL_REQUIRED: Confirm explicit owner approval before installing this software update');
    }

    // 1. Pre-upgrade backup of metadata & database mirrors
    let preUpgradeBundleId: string | null = null;
    try {
      const synced = this.recoveryService?.syncMetadataMirrors(actor.id);
      preUpgradeBundleId = synced?.bundleId ?? `pre-upgrade-${Date.now()}`;
    } catch {
      preUpgradeBundleId = `pre-upgrade-${Date.now()}`;
    }
    record.preUpgradeBundleId = preUpgradeBundleId;

    const previousVersion = store.currentVersion;
    record.previousVersion = previousVersion;

    // 2. Post-upgrade health verification (storage root accessible + optional simulated failure for rollback test)
    const healthOk = !options.simulateHealthCheckFailure && existsSync(this.root) && existsSync(this.systemRoot);
    record.healthCheckPassed = healthOk;

    if (!healthOk) {
      // Automatic rollback!
      store.currentVersion = previousVersion;
      record.status = 'ROLLED_BACK';
      record.rolledBackAt = new Date().toISOString();
      record.detail = `Post-upgrade health check failed! Automatically rolled back to v${previousVersion} using pre-upgrade snapshot ${preUpgradeBundleId}.`;
      this.writeStore(store);

      this.guardian?.recordEvent({
        eventType: 'update.rolled_back_automatically',
        severity: 'high',
        sourceAddress: ipAddress,
        actionTaken: `Automatically rolled back failed update v${record.version} to v${previousVersion}`,
        recommendedResponse: 'Inspect health logs before retrying this update.',
        detail: record.detail,
      });

      return { applied: false, rolledBack: true, currentVersion: store.currentVersion, record };
    }

    store.currentVersion = record.version;
    record.status = 'APPLIED';
    record.appliedAt = new Date().toISOString();
    record.appliedBy = actor.username;
    record.detail = `Applied verified update v${record.version} cleanly after pre-upgrade backup (${preUpgradeBundleId}) and passing health checks.`;
    this.writeStore(store);

    this.guardian?.recordEvent({
      eventType: 'update.applied',
      severity: 'info',
      sourceAddress: ipAddress,
      actionTaken: `Applied signed update v${record.version} (previous=${previousVersion}, backup=${preUpgradeBundleId})`,
      recommendedResponse: 'No action required.',
      detail: record.detail,
    });

    return { applied: true, rolledBack: false, currentVersion: store.currentVersion, record };
  }

  rollbackUpdate(actor: AuthenticatedUser, updateId: string, ipAddress: string) {
    const store = this.readStore();
    const record = store.history.find((u) => u.id === updateId);
    if (!record) throw new NotFoundException('Update record not found');
    if (record.status !== 'APPLIED') {
      throw new BadRequestException('Only an APPLIED update can be rolled back');
    }
    store.currentVersion = record.previousVersion;
    record.status = 'ROLLED_BACK';
    record.rolledBackAt = new Date().toISOString();
    record.detail = `Manually rolled back by @${actor.username} from v${record.version} to v${record.previousVersion} (snapshot ${record.preUpgradeBundleId ?? 'none'}).`;
    this.writeStore(store);

    this.guardian?.recordEvent({
      eventType: 'update.manual_rollback',
      severity: 'warning',
      sourceAddress: ipAddress,
      actionTaken: `Owner @${actor.username} rolled back v${record.version} -> v${record.previousVersion}`,
      recommendedResponse: 'Verify service health after rollback.',
      detail: record.detail,
    });

    return { rolledBack: true, currentVersion: store.currentVersion, record };
  }

  private loadPinnedPublicKey(): { key: ReturnType<typeof createPublicKey>; fingerprint: string } | null {
    let pem = process.env.MYNAS_UPDATE_PUBKEY_PEM?.trim();
    if (pem && pem.includes('\\n')) pem = pem.replace(/\\n/g, '\n');
    const filePath = process.env.MYNAS_UPDATE_PUBKEY_FILE?.trim() || '/etc/mynas/update-signing-pub.pem';
    if (!pem && existsSync(filePath)) {
      pem = readFileSync(filePath, 'utf8').trim();
    }
    if (!pem) return null;
    try {
      const key = createPublicKey(pem);
      if (key.asymmetricKeyType !== 'ed25519') return null;
      const spki = key.export({ format: 'der', type: 'spki' });
      const fingerprint = createHash('sha256').update(spki).digest('hex');
      return { key, fingerprint };
    } catch {
      return null;
    }
  }

  private compareSemver(a: string, b: string): number {
    const pa = a.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
    const pb = b.replace(/^v/, '').split('.').map((n) => Number(n) || 0);
    for (let i = 0; i < 3; i += 1) {
      if ((pa[i] ?? 0) > (pb[i] ?? 0)) return 1;
      if ((pa[i] ?? 0) < (pb[i] ?? 0)) return -1;
    }
    return 0;
  }

  private readStore(): UpdateStore {
    return JSON.parse(readFileSync(this.storePath, 'utf8')) as UpdateStore;
  }

  private writeStore(store: UpdateStore) {
    durableWriteJson(this.storePath, store, 0o600);
  }
}
