import { AuthenticatedUser } from './auth.types';
import { DeviceGuardianService } from './device-guardian.service';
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
export declare function canonicalizeUpdateManifest(manifest: Omit<SignedUpdateManifest, 'signatureBase64'>): string;
export declare class SoftwareUpdateService {
    private readonly recoveryService?;
    private readonly guardian?;
    private readonly root;
    private readonly systemRoot;
    private readonly storePath;
    constructor(recoveryService?: RecoveryService | undefined, guardian?: DeviceGuardianService | undefined);
    status(): {
        currentVersion: string;
        hostPlatform: NodeJS.Platform;
        hostArch: string;
        requireOwnerApproval: boolean;
        signingKeyConfigured: boolean;
        signerFingerprint: string | null;
        sendsCustomerDataToUpdateServer: boolean;
        securityTrustDisclaimer: string;
        history: UpdateHistoryRecord[];
    };
    setRequireOwnerApproval(actor: AuthenticatedUser, requireOwnerApproval: boolean, ipAddress: string): {
        requireOwnerApproval: boolean;
    };
    verifyAndStageUpdate(actor: AuthenticatedUser, input: {
        manifest: SignedUpdateManifest;
        packageContentBase64: string;
    }, ipAddress: string): UpdateHistoryRecord;
    applyStagedUpdate(actor: AuthenticatedUser, updateId: string, options: {
        ownerApproved?: boolean;
        simulateHealthCheckFailure?: boolean;
    }, ipAddress: string): {
        applied: boolean;
        rolledBack: boolean;
        currentVersion: string;
        record: UpdateHistoryRecord;
    };
    rollbackUpdate(actor: AuthenticatedUser, updateId: string, ipAddress: string): {
        rolledBack: boolean;
        currentVersion: string;
        record: UpdateHistoryRecord;
    };
    private loadPinnedPublicKey;
    private compareSemver;
    private readStore;
    private writeStore;
}
