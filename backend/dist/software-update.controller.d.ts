import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { SoftwareUpdateService } from './software-update.service';
declare class ManifestDto {
    version: string;
    minCompatibleVersion: string;
    supportedArchitectures: string[];
    supportedPlatforms?: string[];
    packageSha256: string;
    releaseNotes: string;
    publishedAt: string;
    signatureBase64: string;
}
declare class VerifyUpdateDto {
    manifest: ManifestDto;
    packageContentBase64: string;
}
declare class ApplyUpdateDto {
    ownerApproved?: boolean;
    simulateHealthCheckFailure?: boolean;
}
declare class UpdatePolicyDto {
    requireOwnerApproval: boolean;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class SoftwareUpdateController {
    private readonly updates;
    constructor(updates: SoftwareUpdateService);
    status(): {
        currentVersion: string;
        hostPlatform: NodeJS.Platform;
        hostArch: string;
        requireOwnerApproval: boolean;
        signingKeyConfigured: boolean;
        signerFingerprint: string | null;
        sendsCustomerDataToUpdateServer: boolean;
        securityTrustDisclaimer: string;
        history: import("./software-update.service").UpdateHistoryRecord[];
    };
    policy(body: UpdatePolicyDto, request: AuthenticatedRequest): {
        requireOwnerApproval: boolean;
    };
    verify(body: VerifyUpdateDto, request: AuthenticatedRequest): import("./software-update.service").UpdateHistoryRecord;
    apply(id: string, body: ApplyUpdateDto, request: AuthenticatedRequest): {
        applied: boolean;
        rolledBack: boolean;
        currentVersion: string;
        record: import("./software-update.service").UpdateHistoryRecord;
    };
    rollback(id: string, request: AuthenticatedRequest): {
        rolledBack: boolean;
        currentVersion: string;
        record: import("./software-update.service").UpdateHistoryRecord;
    };
    private actor;
}
export {};
