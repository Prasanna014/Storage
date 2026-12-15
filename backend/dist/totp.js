"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.base32Encode = base32Encode;
exports.base32Decode = base32Decode;
exports.generateTotpSecret = generateTotpSecret;
exports.generateTotpCode = generateTotpCode;
exports.verifyTotpCode = verifyTotpCode;
exports.buildOtpAuthUri = buildOtpAuthUri;
exports.generateRecoveryCodes = generateRecoveryCodes;
const crypto_1 = require("crypto");
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buffer) {
    let bits = 0;
    let value = 0;
    let output = '';
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
}
function base32Decode(input) {
    const clean = input.toUpperCase().replace(/[\s=-]/g, '');
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const ch of clean) {
        const idx = BASE32_ALPHABET.indexOf(ch);
        if (idx === -1)
            throw new Error('Invalid Base32 character in TOTP secret');
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}
function generateTotpSecret(byteLength = 20) {
    return base32Encode((0, crypto_1.randomBytes)(byteLength));
}
function generateTotpCode(secretBase32, timestampMs = Date.now(), stepSeconds = 30, digits = 6) {
    const key = base32Decode(secretBase32);
    const counter = Math.floor(timestampMs / 1000 / stepSeconds);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
    counterBuf.writeUInt32BE(counter >>> 0, 4);
    const hmac = (0, crypto_1.createHmac)('sha1', key).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary = ((hmac[offset] & 0x7f) << 24)
        | ((hmac[offset + 1] & 0xff) << 16)
        | ((hmac[offset + 2] & 0xff) << 8)
        | (hmac[offset + 3] & 0xff);
    const mod = 10 ** digits;
    return String(binary % mod).padStart(digits, '0');
}
function verifyTotpCode(secretBase32, code, window = 1, timestampMs = Date.now()) {
    const clean = code.trim().replace(/\s+/g, '');
    if (!/^\d{6}$/.test(clean))
        return false;
    const providedBuf = Buffer.from(clean, 'utf8');
    for (let delta = -window; delta <= window; delta += 1) {
        const expected = generateTotpCode(secretBase32, timestampMs + delta * 30_000);
        const expectedBuf = Buffer.from(expected, 'utf8');
        if (providedBuf.length === expectedBuf.length && (0, crypto_1.timingSafeEqual)(providedBuf, expectedBuf)) {
            return true;
        }
    }
    return false;
}
function buildOtpAuthUri(username, issuer, secretBase32) {
    const label = encodeURIComponent(`${issuer}:${username}`);
    return `otpauth://totp/${label}?secret=${encodeURIComponent(secretBase32)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
function generateRecoveryCodes(count = 8) {
    const codes = [];
    for (let i = 0; i < count; i += 1) {
        const hex = (0, crypto_1.randomBytes)(4).toString('hex').toUpperCase();
        codes.push(`${hex.slice(0, 4)}-${hex.slice(4, 8)}`);
    }
    return codes;
}
//# sourceMappingURL=totp.js.map