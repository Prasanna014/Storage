export declare function base32Encode(buffer: Buffer): string;
export declare function base32Decode(input: string): Buffer;
export declare function generateTotpSecret(byteLength?: number): string;
export declare function generateTotpCode(secretBase32: string, timestampMs?: number, stepSeconds?: number, digits?: number): string;
export declare function verifyTotpCode(secretBase32: string, code: string, window?: number, timestampMs?: number): boolean;
export declare function buildOtpAuthUri(username: string, issuer: string, secretBase32: string): string;
export declare function generateRecoveryCodes(count?: number): string[];
