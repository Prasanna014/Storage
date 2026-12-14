export interface OfflineCatalogEntry {
  name: string;
  owner: string;
  relativePath: string;
  size: number;
  modifiedAt: string;
  sha256?: string;
  encrypted?: boolean;
}

/**
 * Pure-JS FIPS-180-4 (SHA-256 / HMAC / PBKDF2) + FIPS-197 (AES-256) + NIST SP 800-38D (GCM)
 * Works 100% offline directly from file:// in Chrome, Edge, Safari, and Firefox even when
 * window.crypto.subtle is unavailable in non-HTTPS file:// contexts.
 */
export const OFFLINE_PURE_JS_CRYPTO_SOURCE = `
(function (root) {
  const K256 = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ]);

  function sha256(msg) {
    const len = msg.length;
    const bitLenHi = Math.floor((len * 8) / 0x100000000);
    const bitLenLo = (len * 8) >>> 0;
    const paddedLen = ((len + 9 + 63) & ~63);
    const buf = new Uint8Array(paddedLen);
    buf.set(msg, 0);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, bitLenHi, false);
    dv.setUint32(paddedLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let off = 0; off < paddedLen; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
        const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const odv = new DataView(out.buffer);
    odv.setUint32(0, h0, false); odv.setUint32(4, h1, false); odv.setUint32(8, h2, false); odv.setUint32(12, h3, false);
    odv.setUint32(16, h4, false); odv.setUint32(20, h5, false); odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
    return out;
  }

  function hmacSha256(keyBytes, dataBytes) {
    let k = keyBytes.length > 64 ? sha256(keyBytes) : keyBytes;
    const ipad = new Uint8Array(64 + dataBytes.length);
    const opad = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) {
      const kb = i < k.length ? k[i] : 0;
      ipad[i] = kb ^ 0x36;
      opad[i] = kb ^ 0x5c;
    }
    ipad.set(dataBytes, 64);
    opad.set(sha256(ipad), 64);
    return sha256(opad);
  }

  function pbkdf2Sha256Pure(passwordBytes, saltBytes, iterations) {
    // 32-byte derived key = single 32-byte SHA-256 block (blockIndex = 1)
    const block1 = new Uint8Array(saltBytes.length + 4);
    block1.set(saltBytes, 0);
    block1[saltBytes.length + 3] = 1;
    let u = hmacSha256(passwordBytes, block1);
    const out = new Uint8Array(u);
    for (let i = 1; i < iterations; i++) {
      u = hmacSha256(passwordBytes, u);
      for (let j = 0; j < 32; j++) out[j] ^= u[j];
    }
    return out;
  }

  const SBOX = new Uint8Array([
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
  ]);
  const RCON = [0x01,0x02,0x04,0x08,0x10,0x20,0x40];

  function aes256ExpandKey(key) {
    const w = new Uint8Array(240);
    w.set(key, 0);
    let rconIdx = 0;
    for (let i = 32; i < 240; i += 4) {
      let t0 = w[i - 4], t1 = w[i - 3], t2 = w[i - 2], t3 = w[i - 1];
      if ((i & 31) === 0) {
        const tmp = t0;
        t0 = SBOX[t1] ^ RCON[rconIdx++];
        t1 = SBOX[t2];
        t2 = SBOX[t3];
        t3 = SBOX[tmp];
      } else if ((i & 31) === 16) {
        t0 = SBOX[t0]; t1 = SBOX[t1]; t2 = SBOX[t2]; t3 = SBOX[t3];
      }
      w[i] = w[i - 32] ^ t0;
      w[i + 1] = w[i - 31] ^ t1;
      w[i + 2] = w[i - 30] ^ t2;
      w[i + 3] = w[i - 29] ^ t3;
    }
    return w;
  }

  function xtime(x) { return ((x << 1) ^ ((x & 0x80) ? 0x1b : 0)) & 0xff; }

  function aes256EncryptBlock(rk, inp) {
    const s = new Uint8Array(16);
    for (let i = 0; i < 16; i++) s[i] = inp[i] ^ rk[i];
    for (let round = 1; round <= 14; round++) {
      // SubBytes + ShiftRows
      const t0 = SBOX[s[0]],  t1 = SBOX[s[5]],  t2 = SBOX[s[10]], t3 = SBOX[s[15]];
      const t4 = SBOX[s[4]],  t5 = SBOX[s[9]],  t6 = SBOX[s[14]], t7 = SBOX[s[3]];
      const t8 = SBOX[s[8]],  t9 = SBOX[s[13]], t10 = SBOX[s[2]], t11 = SBOX[s[7]];
      const t12 = SBOX[s[12]], t13 = SBOX[s[1]], t14 = SBOX[s[6]], t15 = SBOX[s[11]];
      const kOff = round * 16;
      if (round < 14) {
        // MixColumns + AddRoundKey
        let x, m;
        x = t0 ^ t1 ^ t2 ^ t3;
        s[0] = t0 ^ x ^ xtime(t0 ^ t1) ^ rk[kOff];
        s[1] = t1 ^ x ^ xtime(t1 ^ t2) ^ rk[kOff + 1];
        s[2] = t2 ^ x ^ xtime(t2 ^ t3) ^ rk[kOff + 2];
        s[3] = t3 ^ x ^ xtime(t3 ^ t0) ^ rk[kOff + 3];

        x = t4 ^ t5 ^ t6 ^ t7;
        s[4] = t4 ^ x ^ xtime(t4 ^ t5) ^ rk[kOff + 4];
        s[5] = t5 ^ x ^ xtime(t5 ^ t6) ^ rk[kOff + 5];
        s[6] = t6 ^ x ^ xtime(t6 ^ t7) ^ rk[kOff + 6];
        s[7] = t7 ^ x ^ xtime(t7 ^ t4) ^ rk[kOff + 7];

        x = t8 ^ t9 ^ t10 ^ t11;
        s[8] = t8 ^ x ^ xtime(t8 ^ t9) ^ rk[kOff + 8];
        s[9] = t9 ^ x ^ xtime(t9 ^ t10) ^ rk[kOff + 9];
        s[10] = t10 ^ x ^ xtime(t10 ^ t11) ^ rk[kOff + 10];
        s[11] = t11 ^ x ^ xtime(t11 ^ t8) ^ rk[kOff + 11];

        x = t12 ^ t13 ^ t14 ^ t15;
        s[12] = t12 ^ x ^ xtime(t12 ^ t13) ^ rk[kOff + 12];
        s[13] = t13 ^ x ^ xtime(t13 ^ t14) ^ rk[kOff + 13];
        s[14] = t14 ^ x ^ xtime(t14 ^ t15) ^ rk[kOff + 14];
        s[15] = t15 ^ x ^ xtime(t15 ^ t12) ^ rk[kOff + 15];
        void m;
      } else {
        s[0]=t0^rk[kOff]; s[1]=t1^rk[kOff+1]; s[2]=t2^rk[kOff+2]; s[3]=t3^rk[kOff+3];
        s[4]=t4^rk[kOff+4]; s[5]=t5^rk[kOff+5]; s[6]=t6^rk[kOff+6]; s[7]=t7^rk[kOff+7];
        s[8]=t8^rk[kOff+8]; s[9]=t9^rk[kOff+9]; s[10]=t10^rk[kOff+10]; s[11]=t11^rk[kOff+11];
        s[12]=t12^rk[kOff+12]; s[13]=t13^rk[kOff+13]; s[14]=t14^rk[kOff+14]; s[15]=t15^rk[kOff+15];
      }
    }
    return s;
  }

  function gfMul(x, y) {
    const z = new Uint8Array(16);
    const v = new Uint8Array(y);
    for (let byteIdx = 0; byteIdx < 16; byteIdx++) {
      const xb = x[byteIdx];
      for (let bit = 7; bit >= 0; bit--) {
        if ((xb >>> bit) & 1) {
          for (let j = 0; j < 16; j++) z[j] ^= v[j];
        }
        const lsb = v[15] & 1;
        for (let j = 15; j > 0; j--) v[j] = (v[j] >>> 1) | ((v[j - 1] & 1) << 7);
        v[0] = v[0] >>> 1;
        if (lsb) v[0] ^= 0xe1;
      }
    }
    return z;
  }

  function ghashUpdate(h, acc, data) {
    for (let off = 0; off < data.length; off += 16) {
      const len = Math.min(16, data.length - off);
      for (let j = 0; j < len; j++) acc[j] ^= data[off + j];
      const next = gfMul(acc, h);
      acc.set(next);
    }
  }

  function aesGcmDecryptPure(keyBytes, ivBytes, ciphertext, tagBytes, aadBytes) {
    const rk = aes256ExpandKey(keyBytes);
    const h = aes256EncryptBlock(rk, new Uint8Array(16));
    const j0 = new Uint8Array(16);
    j0.set(ivBytes, 0);
    j0[15] = 1;

    // Verify GHASH authentication tag first
    const acc = new Uint8Array(16);
    if (aadBytes && aadBytes.length) ghashUpdate(h, acc, aadBytes);
    if (ciphertext.length) ghashUpdate(h, acc, ciphertext);
    const lenBlock = new Uint8Array(16);
    const ldv = new DataView(lenBlock.buffer);
    const aadBits = (aadBytes ? aadBytes.length : 0) * 8;
    const ctBits = ciphertext.length * 8;
    ldv.setUint32(0, Math.floor(aadBits / 0x100000000), false);
    ldv.setUint32(4, aadBits >>> 0, false);
    ldv.setUint32(8, Math.floor(ctBits / 0x100000000), false);
    ldv.setUint32(12, ctBits >>> 0, false);
    ghashUpdate(h, acc, lenBlock);

    const eJ0 = aes256EncryptBlock(rk, j0);
    let diff = 0;
    for (let i = 0; i < 16; i++) diff |= ((eJ0[i] ^ acc[i]) ^ tagBytes[i]);
    if (diff !== 0) throw new Error('Incorrect password or tampered encrypted data');

    // CTR decryption starting at inc32(J0)
    const plain = new Uint8Array(ciphertext.length);
    const ctr = new Uint8Array(j0);
    const cdv = new DataView(ctr.buffer);
    let cVal = 1;
    for (let off = 0; off < ciphertext.length; off += 16) {
      cVal = (cVal + 1) >>> 0;
      cdv.setUint32(12, cVal, false);
      const ks = aes256EncryptBlock(rk, ctr);
      const n = Math.min(16, ciphertext.length - off);
      for (let j = 0; j < n; j++) plain[off + j] = ciphertext[off + j] ^ ks[j];
    }
    return plain;
  }

  function b64ToBytes(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function strToUtf8(str) {
    return new TextEncoder().encode(str);
  }

  function buildChunkAad(chunkIndex) {
    const aad = new Uint8Array(12);
    aad[0] = 0x4d; aad[1] = 0x4e; aad[2] = 0x43; aad[3] = 0x48; // "MNCH"
    const dv = new DataView(aad.buffer);
    dv.setUint32(4, Math.floor(chunkIndex / 0x100000000), false);
    dv.setUint32(8, chunkIndex >>> 0, false);
    return aad;
  }

  async function deriveKek(password, saltBytes, iterations, forcePure) {
    const pwBytes = strToUtf8(password);
    if (!forcePure && typeof crypto !== 'undefined' && crypto && crypto.subtle) {
      try {
        const baseKey = await crypto.subtle.importKey('raw', pwBytes, 'PBKDF2', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' }, baseKey, 256);
        return new Uint8Array(bits);
      } catch (_) {}
    }
    return pbkdf2Sha256Pure(pwBytes, saltBytes, iterations);
  }

  async function aesGcmDecrypt(keyBytes, ivBytes, ciphertext, tagBytes, aadBytes, forcePure) {
    if (!forcePure && typeof crypto !== 'undefined' && crypto && crypto.subtle) {
      try {
        const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
        const combined = new Uint8Array(ciphertext.length + tagBytes.length);
        combined.set(ciphertext, 0);
        combined.set(tagBytes, ciphertext.length);
        const params = aadBytes && aadBytes.length
          ? { name: 'AES-GCM', iv: ivBytes, additionalData: aadBytes, tagLength: 128 }
          : { name: 'AES-GCM', iv: ivBytes, tagLength: 128 };
        const res = await crypto.subtle.decrypt(params, key, combined);
        return new Uint8Array(res);
      } catch (err) {
        throw new Error('Incorrect password or tampered encrypted data');
      }
    }
    return aesGcmDecryptPure(keyBytes, ivBytes, ciphertext, tagBytes, aadBytes);
  }

  async function unwrapUserDek(keyFile, password, forcePure) {
    const salt = b64ToBytes(keyFile.saltBase64);
    const iv = b64ToBytes(keyFile.ivBase64);
    const tag = b64ToBytes(keyFile.tagBase64);
    const wrapped = b64ToBytes(keyFile.wrappedDekBase64);
    const kek = await deriveKek(password, salt, keyFile.iterations || 100000, forcePure);
    return aesGcmDecrypt(kek, iv, wrapped, tag, null, forcePure);
  }

  async function decryptVaultBytes(dekBytes, encryptedBytes, forcePure) {
    const bytes = encryptedBytes instanceof Uint8Array ? encryptedBytes : new Uint8Array(encryptedBytes);
    if (bytes.length < 20) throw new Error('File is too small to be a valid MyNAS vault file');
    const magic = String.fromCharCode(bytes[0],bytes[1],bytes[2],bytes[3],bytes[4],bytes[5],bytes[6],bytes[7]);
    if (magic !== 'MYNASV01') throw new Error('Not a valid MYNASV01 encrypted file');
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunkSize = dv.getUint32(8, false);
    const sizeHi = dv.getUint32(12, false);
    const sizeLo = dv.getUint32(16, false);
    const plaintextSize = sizeHi * 0x100000000 + sizeLo;
    const totalChunks = plaintextSize === 0 ? 1 : Math.ceil(plaintextSize / chunkSize);

    const out = new Uint8Array(plaintextSize);
    let srcOff = 20;
    let dstOff = 0;
    for (let i = 0; i < totalChunks; i++) {
      const plainLen = plaintextSize === 0 ? 0 : Math.min(chunkSize, plaintextSize - i * chunkSize);
      const iv = bytes.subarray(srcOff, srcOff + 12);
      const tag = bytes.subarray(srcOff + 12, srcOff + 28);
      const ct = bytes.subarray(srcOff + 28, srcOff + 28 + plainLen);
      srcOff += 28 + plainLen;
      const plain = await aesGcmDecrypt(dekBytes, iv, ct, tag, buildChunkAad(i), forcePure);
      if (plainLen > 0) {
        out.set(plain, dstOff);
        dstOff += plainLen;
      }
    }
    return out;
  }

  root.MyNasOfflineCrypto = { unwrapUserDek, decryptVaultBytes, pbkdf2Sha256Pure, aesGcmDecryptPure };
})(typeof window !== 'undefined' ? window : globalThis);
`;

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildOfflineVaultHtml(files: OfflineCatalogEntry[], updatedAtIso: string): string {
  const encryptedCount = files.filter((f) => f.encrypted).length;
  const plainFiles = files.filter((f) => !f.encrypted);

  const plainRows = plainFiles.map((f) => {
    const rel = f.relativePath.split('/').map((seg) => encodeURIComponent(seg)).join('/');
    return `<tr><td><a href="files/${rel}" target="_blank">${escHtml(f.name)}</a></td><td>${escHtml(f.owner)}</td><td><code>files/${escHtml(f.relativePath)}</code></td><td>${(f.size / 1024).toFixed(1)} KB</td><td>${escHtml(f.modifiedAt.slice(0, 10))}</td><td><code>${escHtml((f.sha256 ?? '').slice(0, 12))}</code></td></tr>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>MyNAS — Offline Personal Folder Unlocker & File Catalog</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 24px; background: #f3f7fc; color: #162235; line-height: 1.45; }
  .wrap { max-width: 1080px; margin: 0 auto; display: grid; gap: 18px; }
  .card { background: #fff; border: 1px solid #dde7f3; border-radius: 14px; padding: 20px 22px; box-shadow: 0 4px 16px rgba(15,35,68,.06); }
  h1 { margin: 0 0 6px; color: #1468d6; font-size: 24px; }
  h2 { margin: 0 0 8px; font-size: 17px; color: #162235; }
  p { color: #52627a; margin: 0 0 12px; font-size: 14px; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .btn { border: 0; border-radius: 8px; padding: 10px 16px; background: #1976e9; color: #fff; font-weight: 600; font-size: 13px; cursor: pointer; }
  .btn:hover { background: #125ec0; }
  .btn:disabled { opacity: .5; cursor: not-allowed; }
  .btn.sec { background: #eaf3ff; color: #1468d6; border: 1px solid #bcd7fb; }
  .btn.sm { padding: 6px 11px; font-size: 12px; }
  input[type=password] { padding: 10px 12px; border: 1px solid #c9d7e8; border-radius: 8px; font-size: 14px; min-width: 240px; }
  .pill { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #eaf3ff; color: #1468d6; }
  .pill.ok { background: #e5f9ef; color: #0f8a54; }
  .pill.err { background: #ffecef; color: #c72a42; }
  .status { font-size: 13px; font-weight: 600; margin-top: 8px; }
  .status.err { color: #c72a42; }
  .status.ok { color: #0f8a54; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e7eef6; font-size: 13px; }
  th { background: #edf5ff; color: #162235; }
  code { font-size: 11px; background: #eef3fa; padding: 2px 6px; border-radius: 4px; }
  a { color: #1976e9; font-weight: 600; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .preview-box { margin-top: 14px; padding: 14px; border-radius: 10px; background: #0f1929; color: #fff; display: none; }
  .preview-box img, .preview-box video { max-width: 100%; max-height: 65vh; border-radius: 6px; display: block; margin: 10px auto 0; }
  .preview-box iframe { width: 100%; height: 65vh; border: 0; background: #fff; border-radius: 6px; margin-top: 10px; }
  .preview-box pre { background: #fff; color: #162235; padding: 12px; border-radius: 6px; max-height: 55vh; overflow: auto; white-space: pre-wrap; margin-top: 10px; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<div class="wrap">
  <section class="card">
    <h1>🔒 MyNAS — Direct Laptop Access &amp; Personal Folder Unlocker</h1>
    <p>Works <strong>100% offline</strong> on Windows, Mac, and Linux without your Raspberry Pi, internet, or any installed software. Updated ${escHtml(updatedAtIso)} · ${files.length} indexed file(s) (${encryptedCount} password-encrypted, ${plainFiles.length} standard).</p>
  </section>

  <section class="card">
    <h2>1. Unlock Your Password-Protected Personal Folder (AES-256-GCM)</h2>
    <p>Each family member's folder inside <code>files/&lt;username&gt;/</code> is individually encrypted with <strong>that person's personal password</strong>. Select your own folder below and enter your password to preview or save decrypted copies on this laptop.</p>
    <div class="row">
      <button type="button" class="btn" id="pick-folder-btn">📁 Select My Personal Folder (e.g. files/yourname)</button>
      <input type="file" id="folder-input" webkitdirectory directory multiple hidden />
      <span id="vault-detected-pill" class="pill" hidden></span>
    </div>

    <div id="unlock-row" class="row" style="margin-top:12px" hidden>
      <input type="password" id="vault-pw-input" placeholder="Enter your personal MyNAS password" />
      <button type="button" class="btn" id="unlock-btn">🔓 Unlock My Files</button>
    </div>
    <div id="vault-status" class="status"></div>

    <div id="unlocked-area" hidden style="margin-top:14px">
      <div class="row" style="justify-content:space-between">
        <strong id="unlocked-heading"></strong>
        <button type="button" class="btn sec sm" id="lock-again-btn">🔒 Lock Folder Again</button>
      </div>
      <table>
        <thead><tr><th>File</th><th>Folder Path</th><th>Size</th><th>Actions</th></tr></thead>
        <tbody id="vault-files-tbody"></tbody>
      </table>
      <div id="preview-box" class="preview-box">
        <div class="row" style="justify-content:space-between">
          <strong id="preview-title"></strong>
          <button type="button" class="btn sec sm" id="close-preview-btn">Close Preview</button>
        </div>
        <div id="preview-stage"></div>
      </div>
    </div>
  </section>

  <section class="card">
    <h2>2. Standard Unencrypted Files Catalog</h2>
    <p>Any files stored without personal folder encryption can be opened directly below or inside <code>files/</code>.</p>
    <table>
      <thead><tr><th>File</th><th>Owner</th><th>Path on Drive</th><th>Size</th><th>Modified</th><th>SHA-256</th></tr></thead>
      <tbody>${plainRows || '<tr><td colspan="6">No unencrypted files listed (all personal files are protected in encrypted vaults above).</td></tr>'}</tbody>
    </table>
  </section>
</div>

<script>${OFFLINE_PURE_JS_CRYPTO_SOURCE}</script>
<script>
(function () {
  let activeKeyFile = null;
  let activeVaultFiles = [];
  let activeDek = null;
  let activeBlobUrl = null;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

  function guessMime(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const map = {
      jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', gif:'image/gif', webp:'image/webp',
      mp4:'video/mp4', mov:'video/quicktime', webm:'video/webm', mp3:'audio/mpeg', wav:'audio/wav', m4a:'audio/mp4',
      pdf:'application/pdf', txt:'text/plain', md:'text/plain', json:'application/json', csv:'text/csv'
    };
    return map[ext] || 'application/octet-stream';
  }

  $('pick-folder-btn').addEventListener('click', () => $('folder-input').click());

  $('folder-input').addEventListener('change', async (e) => {
    const picked = Array.from(e.target.files || []);
    activeKeyFile = null;
    activeVaultFiles = [];
    activeDek = null;
    $('unlocked-area').hidden = true;
    $('vault-status').textContent = '';
    $('vault-status').className = 'status';

    const keyEntry = picked.find((f) => f.name === 'MYNAS_VAULT_KEY.json');
    if (!keyEntry) {
      $('vault-detected-pill').hidden = false;
      $('vault-detected-pill').className = 'pill err';
      $('vault-detected-pill').textContent = 'No MYNAS_VAULT_KEY.json found in selected folder';
      $('unlock-row').hidden = true;
      $('vault-status').textContent = 'Please select your specific user folder inside files/ (for example: files/person2).';
      $('vault-status').className = 'status err';
      return;
    }

    try {
      activeKeyFile = JSON.parse(await keyEntry.text());
      activeVaultFiles = picked
        .filter((f) => f.name.endsWith('.mynasvault'))
        .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
      $('vault-detected-pill').hidden = false;
      $('vault-detected-pill').className = 'pill ok';
      $('vault-detected-pill').textContent = 'Private Vault: @' + (activeKeyFile.username || activeKeyFile.ownerFolder) + ' (' + activeVaultFiles.length + ' encrypted file(s))';
      $('unlock-row').hidden = false;
      $('vault-pw-input').value = '';
      $('vault-pw-input').focus();
    } catch (err) {
      $('vault-status').textContent = 'Could not read MYNAS_VAULT_KEY.json: ' + err.message;
      $('vault-status').className = 'status err';
    }
  });

  async function doUnlock() {
    if (!activeKeyFile) return;
    const pw = $('vault-pw-input').value;
    if (!pw) {
      $('vault-status').textContent = 'Enter your personal password to unlock this folder.';
      $('vault-status').className = 'status err';
      return;
    }
    $('unlock-btn').disabled = true;
    $('vault-status').textContent = 'Verifying personal password (PBKDF2-SHA256 + AES-256-GCM)...';
    $('vault-status').className = 'status';
    await new Promise((r) => setTimeout(r, 20));
    try {
      activeDek = await window.MyNasOfflineCrypto.unwrapUserDek(activeKeyFile, pw);
      $('vault-status').textContent = 'Unlocked @' + activeKeyFile.username + ' privately in local memory!';
      $('vault-status').className = 'status ok';
      $('unlocked-heading').textContent = 'Unlocked Private Files for @' + activeKeyFile.username + ' (' + activeVaultFiles.length + ' files)';
      renderVaultRows();
      $('unlocked-area').hidden = false;
    } catch (_) {
      activeDek = null;
      $('unlocked-area').hidden = true;
      $('vault-status').textContent = 'Incorrect password for @' + (activeKeyFile.username || 'this user') + ' — cannot open this private folder.';
      $('vault-status').className = 'status err';
    } finally {
      $('unlock-btn').disabled = false;
    }
  }

  $('unlock-btn').addEventListener('click', doUnlock);
  $('vault-pw-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') doUnlock(); });
  $('lock-again-btn').addEventListener('click', () => {
    activeDek = null;
    $('vault-pw-input').value = '';
    $('unlocked-area').hidden = true;
    $('preview-box').style.display = 'none';
    if (activeBlobUrl) { URL.revokeObjectURL(activeBlobUrl); activeBlobUrl = null; }
    $('vault-status').textContent = 'Folder locked again.';
    $('vault-status').className = 'status';
  });
  $('close-preview-btn').addEventListener('click', () => {
    $('preview-box').style.display = 'none';
    $('preview-stage').innerHTML = '';
    if (activeBlobUrl) { URL.revokeObjectURL(activeBlobUrl); activeBlobUrl = null; }
  });

  function renderVaultRows() {
    const tbody = $('vault-files-tbody');
    if (!activeVaultFiles.length) {
      tbody.innerHTML = '<tr><td colspan="4">No encrypted files inside this folder yet.</td></tr>';
      return;
    }
    tbody.innerHTML = activeVaultFiles.map((f, idx) => {
      const origName = f.name.replace(/\\.mynasvault$/i, '');
      const relPath = (f.webkitRelativePath || f.name).replace(/\\.mynasvault$/i, '');
      return '<tr><td><strong>' + esc(origName) + '</strong></td><td><code>' + esc(relPath) + '</code></td><td>' + (f.size / 1024).toFixed(1) + ' KB</td><td><button type="button" class="btn sec sm" data-prev="' + idx + '">Preview</button> <button type="button" class="btn sm" data-dl="' + idx + '">Save Decrypted</button></td></tr>';
    }).join('');

    tbody.querySelectorAll('[data-prev]').forEach((btn) => {
      btn.addEventListener('click', () => decryptAndAction(Number(btn.dataset.prev), false));
    });
    tbody.querySelectorAll('[data-dl]').forEach((btn) => {
      btn.addEventListener('click', () => decryptAndAction(Number(btn.dataset.dl), true));
    });
  }

  async function decryptAndAction(idx, downloadOnly) {
    if (!activeDek) return;
    const fileObj = activeVaultFiles[idx];
    const origName = fileObj.name.replace(/\\.mynasvault$/i, '');
    $('vault-status').textContent = 'Decrypting ' + origName + '...';
    $('vault-status').className = 'status';
    try {
      const encBytes = new Uint8Array(await fileObj.arrayBuffer());
      const plainBytes = await window.MyNasOfflineCrypto.decryptVaultBytes(activeDek, encBytes);
      const mime = guessMime(origName);
      const blob = new Blob([plainBytes], { type: mime });
      const url = URL.createObjectURL(blob);

      if (downloadOnly) {
        const a = document.createElement('a');
        a.href = url;
        a.download = origName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        $('vault-status').textContent = 'Saved decrypted copy of ' + origName + '!';
        $('vault-status').className = 'status ok';
        return;
      }

      if (activeBlobUrl) URL.revokeObjectURL(activeBlobUrl);
      activeBlobUrl = url;
      $('preview-title').textContent = origName + ' (' + (plainBytes.length / 1024).toFixed(1) + ' KB decrypted)';
      const stage = $('preview-stage');
      if (mime.startsWith('image/')) stage.innerHTML = '<img src="' + url + '" alt="' + esc(origName) + '"/>';
      else if (mime.startsWith('video/')) stage.innerHTML = '<video controls autoplay src="' + url + '"></video>';
      else if (mime.startsWith('audio/')) stage.innerHTML = '<audio controls autoplay src="' + url + '" style="width:100%;margin-top:10px"></audio>';
      else if (mime === 'application/pdf') stage.innerHTML = '<iframe src="' + url + '"></iframe>';
      else if (mime.startsWith('text/') || mime === 'application/json') {
        const txt = new TextDecoder().decode(plainBytes.subarray(0, 120000));
        stage.innerHTML = '<pre>' + esc(txt) + '</pre>';
      } else {
        stage.innerHTML = '<p style="color:#dce9ff;margin-top:10px">Inline preview unavailable for this type. Click "Save Decrypted" to open it with your laptop app.</p>';
      }
      $('preview-box').style.display = 'block';
      $('vault-status').textContent = 'Decrypted ' + origName + ' locally in browser memory.';
      $('vault-status').className = 'status ok';
    } catch (err) {
      $('vault-status').textContent = 'Decryption failed for ' + origName + ': ' + err.message;
      $('vault-status').className = 'status err';
    }
  }
})();
</script>
</body>
</html>
`;
}
