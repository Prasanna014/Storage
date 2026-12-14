"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const os_1 = require("os");
const path_1 = require("path");
const vm = require("vm");
const offline_vault_html_1 = require("./offline-vault-html");
const user_vault_service_1 = require("./user-vault.service");
describe('UserVaultService (Per-User AES-256-GCM Offline Folder Vault)', () => {
    let dataRoot;
    let piMirrorRoot;
    let service;
    beforeEach(() => {
        dataRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-vault-data-'));
        piMirrorRoot = (0, fs_1.mkdtempSync)((0, path_1.join)((0, os_1.tmpdir)(), 'mynas-vault-pi-'));
        process.env.MYNAS_DATA_ROOT = dataRoot;
        process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
        process.env.MYNAS_STORAGE_MASTER_KEY = 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
        service = new user_vault_service_1.UserVaultService();
    });
    afterEach(() => {
        (0, fs_1.rmSync)(dataRoot, { recursive: true, force: true });
        (0, fs_1.rmSync)(piMirrorRoot, { recursive: true, force: true });
    });
    function loadPureJsOfflineCrypto() {
        const sandbox = {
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
        vm.runInNewContext(offline_vault_html_1.OFFLINE_PURE_JS_CRYPTO_SOURCE, sandbox);
        return sandbox.MyNasOfflineCrypto;
    }
    it('encrypts files per user, supports cross-chunk byte-range streaming, and matches pure-JS offline laptop decryption', async () => {
        const userId = 'user-person2';
        const username = 'person2';
        const password = 'Person2SecretPassword!';
        service.enableVaultForUser(userId, username, password);
        const textPlain = Buffer.from('Personal tax document for Person 2 — strictly private!');
        const textSrc = (0, path_1.join)(dataRoot, 'plain-text.bin');
        const textVault = (0, path_1.join)(dataRoot, 'files', username, 'tax.txt.mynasvault');
        (0, fs_1.writeFileSync)(textSrc, textPlain);
        service.encryptFileSync(userId, textSrc, textVault);
        const rawEncrypted = (0, fs_1.readFileSync)(textVault);
        expect(rawEncrypted.subarray(0, 8).toString('ascii')).toBe('MYNASV01');
        expect(rawEncrypted.toString('utf8')).not.toContain('Personal tax document');
        const emptySrc = (0, path_1.join)(dataRoot, 'plain-empty.bin');
        const emptyVault = (0, path_1.join)(dataRoot, 'files', username, 'empty.txt.mynasvault');
        (0, fs_1.writeFileSync)(emptySrc, Buffer.alloc(0));
        service.encryptFileSync(userId, emptySrc, emptyVault);
        const bigPlain = (0, crypto_1.randomBytes)(2 * 1024 * 1024 + 12345);
        const bigSrc = (0, path_1.join)(dataRoot, 'plain-big.bin');
        const bigVault = (0, path_1.join)(dataRoot, 'files', username, 'video.mp4.mynasvault');
        (0, fs_1.writeFileSync)(bigSrc, bigPlain);
        service.encryptFileSync(userId, bigSrc, bigVault);
        const rangeStart = 1024 * 1024 - 100;
        const rangeEnd = 1024 * 1024 + 250;
        const stream = service.createDecryptedReadStream(userId, bigVault, rangeStart, rangeEnd);
        const chunks = [];
        for await (const chunk of stream)
            chunks.push(chunk);
        expect(Buffer.concat(chunks).equals(bigPlain.subarray(rangeStart, rangeEnd + 1))).toBe(true);
        const expectedSha = (0, crypto_1.createHash)('sha256').update(textPlain).digest('hex');
        expect(service.verifyEncryptedFileAndHash(userId, textVault)).toEqual({ ok: true, sha256: expectedSha });
        const keyFile = JSON.parse((0, fs_1.readFileSync)(service.vaultKeyDiskPath(username, userId), 'utf8'));
        const pureCrypto = loadPureJsOfflineCrypto();
        await expect(pureCrypto.unwrapUserDek(keyFile, 'WrongPerson1Password!', true)).rejects.toThrow();
        const dek = await pureCrypto.unwrapUserDek(keyFile, password, true);
        const offlineText = Buffer.from(await pureCrypto.decryptVaultBytes(dek, rawEncrypted, true));
        expect(offlineText.equals(textPlain)).toBe(true);
        const offlineEmpty = Buffer.from(await pureCrypto.decryptVaultBytes(dek, (0, fs_1.readFileSync)(emptyVault), true));
        expect(offlineEmpty.length).toBe(0);
        const offlineBig = Buffer.from(await pureCrypto.decryptVaultBytes(dek, (0, fs_1.readFileSync)(bigVault), true));
        expect(offlineBig.equals(bigPlain)).toBe(true);
        const tampered = Buffer.from(rawEncrypted);
        tampered[tampered.length - 1] ^= 0xff;
        await expect(pureCrypto.decryptVaultBytes(dek, tampered, true)).rejects.toThrow();
        (0, fs_1.writeFileSync)(textVault, tampered);
        expect(service.verifyEncryptedFileAndHash(userId, textVault).ok).toBe(false);
        const newPassword = 'Person2BrandNewPassword!';
        expect(service.syncPasswordWrap(userId, username, newPassword, password)).toBe(true);
        const updatedKey = JSON.parse((0, fs_1.readFileSync)(service.vaultKeyDiskPath(username, userId), 'utf8'));
        expect(() => user_vault_service_1.UserVaultService.decryptBufferOffline(updatedKey, (0, fs_1.readFileSync)(bigVault), password)).toThrow();
        expect(user_vault_service_1.UserVaultService.decryptBufferOffline(updatedKey, (0, fs_1.readFileSync)(bigVault), newPassword).equals(bigPlain)).toBe(true);
    }, 20_000);
});
//# sourceMappingURL=user-vault.service.spec.js.map