import { Readable } from 'stream';
export declare const VAULT_FILE_SUFFIX = ".mynasvault";
export declare const VAULT_KEY_FILENAME = "MYNAS_VAULT_KEY.json";
export interface UserVaultKeyFile {
    schemaVersion: 1;
    userId: string;
    username: string;
    ownerFolder: string;
    algorithm: 'AES-256-GCM';
    kdf: 'PBKDF2-SHA256';
    iterations: number;
    chunkSize: number;
    saltBase64: string;
    ivBase64: string;
    tagBase64: string;
    wrappedDekBase64: string;
    updatedAt: string;
}
export interface StoredUserVaultRecord extends UserVaultKeyFile {
    enabled: boolean;
    createdAt: string;
}
export declare class UserVaultService {
    private readonly root;
    private readonly filesRoot;
    private readonly systemRoot;
    private readonly vaultsIndexPath;
    private readonly pinsPath;
    private readonly piLocalRoot;
    private readonly applianceKeysPath;
    private readonly dekCache;
    private readonly pinAttempts;
    constructor();
    static ownerFolderForUsername(username: string, fallbackUserId: string): string;
    ownerFolderPath(username: string, userId: string): string;
    vaultKeyDiskPath(username: string, userId: string): string;
    isVaultEnabled(userId: string): boolean;
    hasVaultRecord(userId: string): boolean;
    getVaultRecord(userId: string): StoredUserVaultRecord | undefined;
    getPublicStatus(userId: string, username: string): {
        enabled: boolean;
        initialized: boolean;
        unlockedInAppliance: boolean;
        ownerFolder: string;
        vaultKeyRelativePath: string;
        vaultKeyPresentOnDrive: boolean;
        algorithm: string;
        kdf: string;
        iterations: number;
        updatedAt: string | null;
    };
    enableVaultForUser(userId: string, username: string, password: string): StoredUserVaultRecord;
    setVaultEnabledFlag(userId: string, enabled: boolean): StoredUserVaultRecord;
    onUserPasswordVerified(userId: string, username: string, password: string): boolean;
    syncPasswordWrap(userId: string, username: string, newPassword: string, previousPassword?: string): boolean;
    changeVaultPassword(userId: string, username: string, newVaultPassword: string, currentVaultPassword?: string): StoredUserVaultRecord;
    getDek(userId: string): Buffer;
    encryptFileSync(userId: string, sourcePlainPath: string, destVaultPath: string): {
        plaintextSize: number;
        encryptedSize: number;
    };
    decryptFileToPathSync(userId: string, vaultPath: string, destPlainPath: string): {
        plaintextSize: number;
        sha256: string;
    };
    readPlaintextSize(vaultPath: string): number;
    readDecryptedBuffer(userId: string, vaultPath: string): Buffer;
    verifyEncryptedFileAndHash(userId: string, vaultPath: string): {
        ok: boolean;
        sha256?: string;
        error?: string;
    };
    createDecryptedReadStream(userId: string, vaultPath: string, rangeStart?: number, rangeEnd?: number): Readable;
    static decryptBufferOffline(keyFile: UserVaultKeyFile, encryptedBytes: Buffer, password: string): Buffer;
    private writeEncryptedChunk;
    private readAndDecryptChunk;
    private readHeader;
    private readExact;
    private readExactAt;
    private wrapDekWithPassword;
    private unwrapDekWithPassword;
    private writeUserVaultKeyFile;
    private readDiskVaultKeyFallback;
    private canResolveDek;
    private tryResolveDek;
    private cacheDek;
    private deriveApplianceMasterKey;
    hasIdsPin(userId: string): boolean;
    getIdsPinStatus(userId: string): {
        configured: boolean;
        lockedOut: boolean;
        lockedUntil: string | null;
        failedAttempts: number;
    };
    setIdsPin(userId: string, pin: string, currentPin?: string, bypassCurrentCheck?: boolean): {
        configured: boolean;
    };
    verifyIdsPin(userId: string, pin: string): boolean;
    private readPins;
    private readVaultRecords;
    private writeVaultRecords;
    private readApplianceWraps;
}
