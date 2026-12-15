"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RecoveryService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const durable_fs_1 = require("./durable-fs");
let RecoveryService = class RecoveryService {
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    filesRoot = (0, path_1.join)(this.root, 'files');
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    hddMirrorRoot = (0, path_1.join)(this.systemRoot, 'recovery-bundle');
    piLocalMirrorRoot = (0, path_1.resolve)(process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT?.trim()
        || (0, path_1.join)((0, path_1.dirname)(this.root), '.mynas-pi-metadata-mirror'));
    auditPath = (0, path_1.join)(this.root, '.mynas-audit.jsonl');
    syncTimer;
    artifactPaths = {
        users: (0, path_1.join)(this.root, '.mynas-users.json'),
        files: (0, path_1.join)(this.root, '.mynas-index.json'),
        trash: (0, path_1.join)(this.root, '.mynas-trash.json'),
        favorites: (0, path_1.join)(this.root, '.mynas-favorites.json'),
        shares: (0, path_1.join)(this.systemRoot, 'shares.json'),
        familyShares: (0, path_1.join)(this.systemRoot, 'family-shares.json'),
        folderPermissions: (0, path_1.join)(this.systemRoot, 'folder-permissions.json'),
        quotas: (0, path_1.join)(this.systemRoot, 'storage-quotas.json'),
        versions: (0, path_1.join)(this.systemRoot, 'file-versions.json'),
        userVaults: (0, path_1.join)(this.systemRoot, 'user-vaults.json'),
        familyAlbum: (0, path_1.join)(this.systemRoot, 'family-album.json'),
        applianceConfig: (0, path_1.join)(this.systemRoot, 'provisioning.json'),
        storageManifest: (0, path_1.join)(this.systemRoot, 'storage.json'),
    };
    onModuleInit() {
        this.ensureDir(this.hddMirrorRoot);
        this.ensureDir((0, path_1.join)(this.hddMirrorRoot, 'history'));
        try {
            this.ensureDir(this.piLocalMirrorRoot);
            this.ensureDir((0, path_1.join)(this.piLocalMirrorRoot, 'history'));
        }
        catch {
        }
        try {
            if ((0, fs_1.existsSync)(this.artifactPaths.users)) {
                this.syncMetadataMirrors('system');
            }
        }
        catch {
        }
        const intervalMs = Number(process.env.MYNAS_METADATA_SYNC_INTERVAL_MS ?? 5 * 60 * 1000);
        if (Number.isFinite(intervalMs) && intervalMs >= 10_000) {
            this.syncTimer = setInterval(() => {
                try {
                    if ((0, fs_1.existsSync)(this.artifactPaths.users))
                        this.syncMetadataMirrors('system-timer');
                }
                catch {
                }
            }, intervalMs);
            this.syncTimer.unref();
        }
    }
    onModuleDestroy() {
        if (this.syncTimer)
            clearInterval(this.syncTimer);
    }
    status() {
        const hdd = this.inspectMirror('hdd', this.hddMirrorRoot);
        const piLocal = this.inspectMirror('pi-local', this.piLocalMirrorRoot);
        const diskInventory = this.scanDiskFiles();
        const indexedFiles = this.readArray(this.artifactPaths.files);
        const users = this.readArray(this.artifactPaths.users);
        const inSync = Boolean(hdd.verified && piLocal.verified && hdd.bundleSha256 && hdd.bundleSha256 === piLocal.bundleSha256);
        return {
            checkedAt: new Date().toISOString(),
            dualResidentProtected: Boolean(hdd.verified && piLocal.verified),
            inSync,
            replaceableOnNewPi: hdd.verified,
            counts: {
                users: users.length,
                indexedEntries: indexedFiles.length,
                diskContentFiles: diskInventory.length,
            },
            mirrors: {
                hdd,
                piLocal,
            },
        };
    }
    syncMetadataMirrors(actorId) {
        const bundle = this.buildBundle();
        const written = [];
        const errors = {};
        try {
            this.writeBundleToMirror(this.hddMirrorRoot, bundle);
            written.push('hdd');
        }
        catch (error) {
            errors.hdd = error instanceof Error ? error.message : 'Failed writing HDD metadata mirror';
        }
        try {
            this.writeBundleToMirror(this.piLocalMirrorRoot, bundle);
            written.push('pi-local');
        }
        catch (error) {
            errors.piLocal = error instanceof Error ? error.message : 'Failed writing Pi local metadata mirror';
        }
        this.audit('recovery.metadata_synced', actorId, bundle.bundleId, `mirrors=${written.join(',')};sha256=${bundle.bundleSha256.slice(0, 12)}`);
        return {
            bundleId: bundle.bundleId,
            createdAt: bundle.createdAt,
            bundleSha256: bundle.bundleSha256,
            counts: bundle.counts,
            writtenMirrors: written,
            errors,
            status: this.status(),
        };
    }
    verify(actor) {
        const currentStatus = this.status();
        const indexed = this.readArray(this.artifactPaths.files);
        const indexedNonFolders = indexed.filter((item) => !item.isFolder);
        const missingFromDisk = [];
        const knownDiskPaths = new Set();
        for (const file of indexedNonFolders) {
            const rel = file.relativePath ?? file.id;
            const fullPath = (0, path_1.resolve)(this.filesRoot, rel);
            knownDiskPaths.add(fullPath);
            if (!(0, fs_1.existsSync)(fullPath))
                missingFromDisk.push(file.id);
        }
        const diskFiles = this.scanDiskFiles();
        const unindexedOnDisk = diskFiles.filter((item) => !knownDiskPaths.has(item.fullPath)).map((item) => item.relativePath);
        const healthy = currentStatus.mirrors.hdd.verified && missingFromDisk.length === 0 && unindexedOnDisk.length === 0;
        this.audit('recovery.verified', actor.id, currentStatus.mirrors.hdd.bundleId ?? '*', `healthy=${healthy};missing=${missingFromDisk.length};unindexed=${unindexedOnDisk.length}`);
        return {
            checkedAt: new Date().toISOString(),
            healthy,
            mirrors: currentStatus.mirrors,
            inSync: currentStatus.inSync,
            indexedFilesCount: indexedNonFolders.length,
            diskFilesCount: diskFiles.length,
            missingFromDisk,
            unindexedOnDisk,
        };
    }
    previewRebuild(preferredSource = 'hdd') {
        const { chosenSource, bundle } = this.loadPreferredBundle(preferredSource);
        const liveFiles = this.readArray(this.artifactPaths.files);
        const newerLiveFiles = this.findNewerLiveFiles(liveFiles, bundle);
        return {
            preview: true,
            sourceUsed: chosenSource,
            bundleId: bundle.bundleId,
            bundleCreatedAt: bundle.createdAt,
            wouldOverwriteNewer: newerLiveFiles.length > 0,
            newerLiveFileCount: newerLiveFiles.length,
            bundleCounts: bundle.counts,
            liveIndexedCount: liveFiles.length,
        };
    }
    rebuildFromMirror(actorId, preferredSource = 'hdd', options = {}) {
        const { chosenSource, bundle } = this.loadPreferredBundle(preferredSource);
        const liveFiles = this.readArray(this.artifactPaths.files);
        const newerLiveFiles = this.findNewerLiveFiles(liveFiles, bundle);
        if (newerLiveFiles.length > 0 && !options.confirmOverwriteNewer) {
            throw new common_1.ConflictException(`Live metadata contains ${newerLiveFiles.length} file(s) newer than bundle ${bundle.bundleId} (${bundle.createdAt}). Pass confirmOverwriteNewer=true to proceed deliberately.`);
        }
        this.atomicWriteJson(this.artifactPaths.users, bundle.artifacts.users);
        this.atomicWriteJson(this.artifactPaths.trash, bundle.artifacts.trash);
        this.atomicWriteJson(this.artifactPaths.favorites, bundle.artifacts.favorites);
        this.atomicWriteJson(this.artifactPaths.shares, bundle.artifacts.shares);
        this.atomicWriteJson(this.artifactPaths.familyShares, bundle.artifacts.familyShares);
        this.atomicWriteJson(this.artifactPaths.folderPermissions, bundle.artifacts.folderPermissions);
        this.atomicWriteJson(this.artifactPaths.quotas, bundle.artifacts.quotas);
        this.atomicWriteJson(this.artifactPaths.versions, bundle.artifacts.versions);
        if (Array.isArray(bundle.artifacts.userVaults)) {
            this.atomicWriteJson(this.artifactPaths.userVaults, bundle.artifacts.userVaults);
        }
        if (Array.isArray(bundle.artifacts.familyAlbum)) {
            this.atomicWriteJson(this.artifactPaths.familyAlbum, bundle.artifacts.familyAlbum);
        }
        if (bundle.artifacts.storageManifest) {
            this.atomicWriteJson(this.artifactPaths.storageManifest, bundle.artifacts.storageManifest);
        }
        const restoredFiles = [...bundle.artifacts.files];
        const knownPaths = new Set(restoredFiles
            .filter((item) => !item.isFolder)
            .map((item) => (0, path_1.resolve)(this.filesRoot, String(item.relativePath ?? item.id))));
        const missingFiles = [];
        for (const file of restoredFiles) {
            if (file.isFolder)
                continue;
            const target = (0, path_1.resolve)(this.filesRoot, String(file.relativePath ?? file.id));
            if (!(0, fs_1.existsSync)(target))
                missingFiles.push(String(file.id));
        }
        const usersList = bundle.artifacts.users;
        const usersById = new Map(usersList.map((u) => [u.id, u]));
        const usersByUsername = new Map(usersList.filter((u) => u.username).map((u) => [String(u.username).toLowerCase(), u]));
        const fallbackOwner = usersList[0];
        const recoveredOrphans = [];
        for (const diskFile of this.scanDiskFiles()) {
            if (knownPaths.has(diskFile.fullPath))
                continue;
            const parts = diskFile.relativePath.split('/');
            const firstPart = parts[0] || '';
            const matchedOwner = (parts.length >= 2 && (usersById.get(firstPart) || usersByUsername.get(firstPart.toLowerCase()))) || fallbackOwner;
            if (!matchedOwner)
                continue;
            const orphanId = crypto.randomUUID();
            restoredFiles.unshift({
                id: orphanId,
                name: `recovered-${parts[parts.length - 1]}`,
                type: 'other',
                size: diskFile.size,
                modifiedAt: diskFile.mtime,
                owner: matchedOwner.displayName ?? matchedOwner.username ?? 'Recovered',
                ownerId: matchedOwner.id,
                relativePath: diskFile.relativePath,
                shared: false,
            });
            recoveredOrphans.push(diskFile.relativePath);
        }
        this.atomicWriteJson(this.artifactPaths.files, restoredFiles);
        const synced = this.syncMetadataMirrors(actorId);
        this.audit('recovery.rebuilt', actorId, bundle.bundleId, `source=${chosenSource};users=${bundle.artifacts.users.length};files=${restoredFiles.length};orphans=${recoveredOrphans.length};missing=${missingFiles.length}`);
        return {
            sourceUsed: chosenSource,
            restoredFromBundleId: bundle.bundleId,
            restoredUsers: bundle.artifacts.users.length,
            restoredEntries: restoredFiles.length,
            recoveredOrphans,
            missingFiles,
            newSyncedBundleId: synced.bundleId,
            status: synced.status,
        };
    }
    loadPreferredBundle(preferredSource) {
        const order = preferredSource === 'hdd' ? ['hdd', 'pi-local'] : ['pi-local', 'hdd'];
        for (const source of order) {
            const mirrorRoot = source === 'hdd' ? this.hddMirrorRoot : this.piLocalMirrorRoot;
            const loaded = this.loadVerifiedBundle(mirrorRoot);
            if (loaded)
                return { chosenSource: source, bundle: loaded };
        }
        throw new common_1.NotFoundException('No verified recovery metadata bundle found on HDD or Pi local mirror');
    }
    findNewerLiveFiles(liveFiles, bundle) {
        const bundleCreatedMs = new Date(bundle.createdAt).getTime();
        const bundleIds = new Set(bundle.artifacts.files.map((f) => String(f.id ?? '')));
        return liveFiles.filter((f) => !f.isFolder && (!bundleIds.has(String(f.id ?? '')) || (f.modifiedAt && new Date(f.modifiedAt).getTime() > bundleCreatedMs + 1000)));
    }
    buildBundle() {
        const artifacts = {
            users: this.readArray(this.artifactPaths.users),
            files: this.readArray(this.artifactPaths.files),
            trash: this.readArray(this.artifactPaths.trash),
            favorites: this.readArray(this.artifactPaths.favorites),
            shares: this.readArray(this.artifactPaths.shares),
            familyShares: this.readArray(this.artifactPaths.familyShares),
            folderPermissions: this.readArray(this.artifactPaths.folderPermissions),
            quotas: this.readArray(this.artifactPaths.quotas),
            versions: this.readArray(this.artifactPaths.versions),
            userVaults: this.readArray(this.artifactPaths.userVaults),
            familyAlbum: this.readArray(this.artifactPaths.familyAlbum),
            applianceConfig: this.readSanitizedApplianceConfig(),
            storageManifest: this.readObject(this.artifactPaths.storageManifest),
        };
        const artifactChecksums = {};
        for (const [key, value] of Object.entries(artifacts)) {
            artifactChecksums[key] = this.sha256(JSON.stringify(value));
        }
        const basePayload = {
            schemaVersion: 2,
            bundleId: crypto.randomUUID(),
            createdAt: new Date().toISOString(),
            applianceName: process.env.MYNAS_DEVICE_NAME ?? 'MyNAS Home',
            artifactChecksums,
            counts: {
                users: artifacts.users.length,
                files: artifacts.files.filter((f) => !f.isFolder).length,
                folders: artifacts.files.filter((f) => Boolean(f.isFolder)).length,
                trash: artifacts.trash.length,
                shares: artifacts.shares.length,
                familyShares: artifacts.familyShares.length,
                quotas: artifacts.quotas.length,
            },
            artifacts,
        };
        const bundleSha256 = this.sha256(JSON.stringify(basePayload));
        return { ...basePayload, bundleSha256 };
    }
    writeBundleToMirror(mirrorRoot, bundle) {
        this.ensureDir(mirrorRoot);
        const historyDir = (0, path_1.join)(mirrorRoot, 'history');
        this.ensureDir(historyDir);
        const latestPath = (0, path_1.join)(mirrorRoot, 'latest-bundle.json');
        this.atomicWriteJson(latestPath, bundle);
        const stamp = bundle.createdAt.replace(/[:.]/g, '-');
        const historyPath = (0, path_1.join)(historyDir, `${stamp}-${bundle.bundleId.slice(0, 8)}.json`);
        this.atomicWriteJson(historyPath, bundle);
        const entries = (0, fs_1.readdirSync)(historyDir).filter((name) => name.endsWith('.json')).sort().reverse();
        for (const old of entries.slice(10)) {
            (0, fs_1.rmSync)((0, path_1.join)(historyDir, old), { force: true });
        }
    }
    inspectMirror(location, mirrorRoot) {
        const latestPath = (0, path_1.join)(mirrorRoot, 'latest-bundle.json');
        const historyDir = (0, path_1.join)(mirrorRoot, 'history');
        const historyCount = (0, fs_1.existsSync)(historyDir)
            ? (0, fs_1.readdirSync)(historyDir).filter((name) => name.endsWith('.json')).length
            : 0;
        if (!(0, fs_1.existsSync)(latestPath)) {
            return {
                location,
                path: mirrorRoot,
                available: false,
                verified: false,
                bundleId: null,
                createdAt: null,
                bundleSha256: null,
                historyCount,
                error: 'No metadata snapshot written yet',
            };
        }
        try {
            const parsed = JSON.parse((0, fs_1.readFileSync)(latestPath, 'utf8'));
            const verified = this.isBundleValid(parsed);
            return {
                location,
                path: mirrorRoot,
                available: true,
                verified,
                bundleId: parsed.bundleId ?? null,
                createdAt: parsed.createdAt ?? null,
                bundleSha256: parsed.bundleSha256 ?? null,
                historyCount,
                ...(verified ? {} : { error: 'SHA-256 checksum mismatch' }),
            };
        }
        catch (error) {
            return {
                location,
                path: mirrorRoot,
                available: false,
                verified: false,
                bundleId: null,
                createdAt: null,
                bundleSha256: null,
                historyCount,
                error: error instanceof Error ? error.message : 'Unable to parse metadata bundle',
            };
        }
    }
    loadVerifiedBundle(mirrorRoot) {
        const latestPath = (0, path_1.join)(mirrorRoot, 'latest-bundle.json');
        if ((0, fs_1.existsSync)(latestPath)) {
            try {
                const parsed = JSON.parse((0, fs_1.readFileSync)(latestPath, 'utf8'));
                if (this.isBundleValid(parsed))
                    return parsed;
            }
            catch {
            }
        }
        const historyDir = (0, path_1.join)(mirrorRoot, 'history');
        if (!(0, fs_1.existsSync)(historyDir))
            return null;
        const candidates = (0, fs_1.readdirSync)(historyDir).filter((name) => name.endsWith('.json')).sort().reverse();
        for (const file of candidates) {
            try {
                const parsed = JSON.parse((0, fs_1.readFileSync)((0, path_1.join)(historyDir, file), 'utf8'));
                if (this.isBundleValid(parsed))
                    return parsed;
            }
            catch {
                continue;
            }
        }
        return null;
    }
    isBundleValid(bundle) {
        if (!bundle || bundle.schemaVersion !== 2 || !bundle.bundleSha256 || !bundle.artifacts)
            return false;
        const { bundleSha256, ...rest } = bundle;
        if (this.sha256(JSON.stringify(rest)) !== bundleSha256)
            return false;
        for (const [key, expected] of Object.entries(bundle.artifactChecksums ?? {})) {
            const value = bundle.artifacts[key];
            if (this.sha256(JSON.stringify(value)) !== expected)
                return false;
        }
        return true;
    }
    scanDiskFiles() {
        if (!(0, fs_1.existsSync)(this.filesRoot))
            return [];
        const results = [];
        const walk = (dir, relPrefix) => {
            for (const entry of (0, fs_1.readdirSync)(dir, { withFileTypes: true })) {
                const fullPath = (0, path_1.join)(dir, entry.name);
                const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
                if (entry.isDirectory()) {
                    walk(fullPath, rel);
                }
                else if (entry.isFile()) {
                    if (entry.name === 'MYNAS_VAULT_KEY.json'
                        || entry.name === 'contacts-latest.vcf'
                        || entry.name === 'contacts-latest.vcf.mynasvault')
                        continue;
                    const info = (0, fs_1.statSync)(fullPath);
                    results.push({ fullPath, relativePath: rel, size: info.size, mtime: info.mtime.toISOString() });
                }
            }
        };
        walk(this.filesRoot, '');
        return results;
    }
    readArray(path) {
        if (!(0, fs_1.existsSync)(path))
            return [];
        try {
            const parsed = JSON.parse((0, fs_1.readFileSync)(path, 'utf8'));
            return Array.isArray(parsed) ? parsed : [];
        }
        catch {
            return [];
        }
    }
    readObject(path) {
        if (!(0, fs_1.existsSync)(path))
            return null;
        try {
            return JSON.parse((0, fs_1.readFileSync)(path, 'utf8'));
        }
        catch {
            return null;
        }
    }
    readSanitizedApplianceConfig() {
        const raw = this.readObject(this.artifactPaths.applianceConfig);
        if (!raw)
            return null;
        const { claimCodeHash: _claimCodeHash, ...safe } = raw;
        return safe;
    }
    atomicWriteJson(targetPath, value) {
        (0, durable_fs_1.durableWriteJson)(targetPath, value, 0o600);
    }
    ensureDir(path) {
        if (!(0, fs_1.existsSync)(path))
            (0, fs_1.mkdirSync)(path, { recursive: true, mode: 0o700 });
    }
    sha256(value) {
        return (0, crypto_1.createHash)('sha256').update(value, 'utf8').digest('hex');
    }
    audit(event, userId, fileId, name) {
        try {
            (0, fs_1.writeFileSync)(this.auditPath, `${JSON.stringify({ event, userId, fileId, name, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
};
exports.RecoveryService = RecoveryService;
exports.RecoveryService = RecoveryService = __decorate([
    (0, common_1.Injectable)()
], RecoveryService);
//# sourceMappingURL=recovery.service.js.map