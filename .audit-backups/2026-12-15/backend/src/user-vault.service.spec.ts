import { createHash, randomBytes } from 'crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as vm from 'vm';
import { OFFLINE_PURE_JS_CRYPTO_SOURCE } from './offline-vault-html';
import { UserVaultKeyFile, UserVaultService } from './user-vault.service';

describe('UserVaultService (Per-User AES-256-GCM Offline Folder Vault)', () => {
  let dataRoot: string;
  let piMirrorRoot: string;
  let service: UserVaultService;

  beforeEach(() => {
    dataRoot = mkdtempSync(join(tmpdir(), 'mynas-vault-data-'));
    piMirrorRoot = mkdtempSync(join(tmpdir(), 'mynas-vault-pi-'));
    process.env.MYNAS_DATA_ROOT = dataRoot;
    process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
    process.env.MYNAS_STORAGE_MASTER_KEY = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
    service = new UserVaultService();
  });

  afterEach(() => {
    rmSync(dataRoot, { recursive: true, force: true });
    rmSync(piMirrorRoot, { recursive: true, force: true });
  });

  function loadPureJsOfflineCrypto() {
    const sandbox: Record<string, unknown> = {
      Uint8Array,
      Uint32Array,
      DataView,
      ArrayBuffer,
      TextEncoder,
      Buffer,
      Math,
      String,
      Error,
      Promise,
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(OFFLINE_PURE_JS_CRYPTO_SOURCE, sandbox);
    return sandbox.MyNasOfflineCrypto as {
      unwrapUserDek: (keyFile: UserVaultKeyFile, password: string, forcePure?: boolean) => Promise<Uint8Array>;
      decryptVaultBytes: (dek: Uint8Array, encrypted: Uint8Array, forcePure?: boolean) => Promise<Uint8Array>;
    };
  }

  it('encrypts files per user, supports cross-chunk byte-range streaming, and matches pure-JS offline laptop decryption', async () => {
    const userId = 'user-person2';
    const username = 'person2';
    const password = 'Person2SecretPassword!';
    service.enableVaultForUser(userId, username, password);

    // 1. Small text file + 0-byte empty file + multi-chunk 2.3 MiB file
    const textPlain = Buffer.from('Personal tax document for Person 2 — strictly private!');
    const textSrc = join(dataRoot, 'plain-text.bin');
    const textVault = join(dataRoot, 'files', username, 'tax.txt.mynasvault');
    writeFileSync(textSrc, textPlain);
    service.encryptFileSync(userId, textSrc, textVault);

    const rawEncrypted = readFileSync(textVault);
    expect(rawEncrypted.subarray(0, 8).toString('ascii')).toBe('MYNASV01');
    expect(rawEncrypted.toString('utf8')).not.toContain('Personal tax document');

    const emptySrc = join(dataRoot, 'plain-empty.bin');
    const emptyVault = join(dataRoot, 'files', username, 'empty.txt.mynasvault');
    writeFileSync(emptySrc, Buffer.alloc(0));
    service.encryptFileSync(userId, emptySrc, emptyVault);

    const bigPlain = randomBytes(2 * 1024 * 1024 + 12345);
    const bigSrc = join(dataRoot, 'plain-big.bin');
    const bigVault = join(dataRoot, 'files', username, 'video.mp4.mynasvault');
    writeFileSync(bigSrc, bigPlain);
    service.encryptFileSync(userId, bigSrc, bigVault);

    // 2. Verify streaming byte-range crossing the 1 MiB chunk boundary
    const rangeStart = 1024 * 1024 - 100;
    const rangeEnd = 1024 * 1024 + 250;
    const stream = service.createDecryptedReadStream(userId, bigVault, rangeStart, rangeEnd);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).equals(bigPlain.subarray(rangeStart, rangeEnd + 1))).toBe(true);

    // 3. Verify integrity hash matches plaintext SHA-256
    const expectedSha = createHash('sha256').update(textPlain).digest('hex');
    expect(service.verifyEncryptedFileAndHash(userId, textVault)).toEqual({ ok: true, sha256: expectedSha });

    // 4. Verify pure-JS offline laptop decryptor (with crypto.subtle intentionally disabled via forcePure=true)
    const keyFile = JSON.parse(readFileSync(service.vaultKeyDiskPath(username, userId), 'utf8')) as UserVaultKeyFile;
    const pureCrypto = loadPureJsOfflineCrypto();

    await expect(pureCrypto.unwrapUserDek(keyFile, 'WrongPerson1Password!', true)).rejects.toThrow();

    const dek = await pureCrypto.unwrapUserDek(keyFile, password, true);
    const offlineText = Buffer.from(await pureCrypto.decryptVaultBytes(dek, rawEncrypted, true));
    expect(offlineText.equals(textPlain)).toBe(true);

    const offlineEmpty = Buffer.from(await pureCrypto.decryptVaultBytes(dek, readFileSync(emptyVault), true));
    expect(offlineEmpty.length).toBe(0);

    const offlineBig = Buffer.from(await pureCrypto.decryptVaultBytes(dek, readFileSync(bigVault), true));
    expect(offlineBig.equals(bigPlain)).toBe(true);

    // 5. Tampering 1 single byte in encrypted file must fail BOTH online & offline GCM verification
    const tampered = Buffer.from(rawEncrypted);
    tampered[tampered.length - 1] ^= 0xff;
    await expect(pureCrypto.decryptVaultBytes(dek, tampered, true)).rejects.toThrow();
    writeFileSync(textVault, tampered);
    expect(service.verifyEncryptedFileAndHash(userId, textVault).ok).toBe(false);

    // 6. Password re-wrap updates MYNAS_VAULT_KEY.json instantly without re-encrypting existing files
    const newPassword = 'Person2BrandNewPassword!';
    expect(service.syncPasswordWrap(userId, username, newPassword, password)).toBe(true);
    const updatedKey = JSON.parse(readFileSync(service.vaultKeyDiskPath(username, userId), 'utf8')) as UserVaultKeyFile;
    expect(() => UserVaultService.decryptBufferOffline(updatedKey, readFileSync(bigVault), password)).toThrow();
    expect(UserVaultService.decryptBufferOffline(updatedKey, readFileSync(bigVault), newPassword).equals(bigPlain)).toBe(true);
  }, 20_000);
});
