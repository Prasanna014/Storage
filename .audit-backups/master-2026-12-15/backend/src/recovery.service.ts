import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { AuthenticatedUser } from './auth.types';
import { durableWriteJson } from './durable-fs';

interface MetadataArtifactMap {
  users: unknown[];
  files: Array<Record<string, unknown>>;
  trash: unknown[];
  favorites: unknown[];
  shares: unknown[];
  familyShares: unknown[];
  folderPermissions: unknown[];
  quotas: unknown[];
  versions: unknown[];
  userVaults?: unknown[];
  familyAlbum?: unknown[];
  applianceConfig?: Record<string, unknown> | null;
  storageManifest: Record<string, unknown> | null;
}

export interface RecoveryBundle {
  schemaVersion: 2;
  bundleId: string;
  createdAt: string;
  applianceName: string;
  artifactChecksums: Record<string, string>;
  counts: {
    users: number;
    files: number;
    folders: number;
    trash: number;
    shares: number;
    familyShares: number;
    quotas: number;
  };
  artifacts: MetadataArtifactMap;
  bundleSha256: string;
}

export interface MirrorStatus {
  location: 'hdd' | 'pi-local';
  path: string;
  available: boolean;
  verified: boolean;
  bundleId: string | null;
  createdAt: string | null;
  bundleSha256: string | null;
  historyCount: number;
  error?: string;
}

@Injectable()
export class RecoveryService implements OnModuleInit, OnModuleDestroy {
  private readonly root = resolve(process.env.MYNAS_DATA_ROOT ?? join(process.cwd(), 'data'));
  private readonly filesRoot = join(this.root, 'files');
  private readonly systemRoot = join(this.root, '.nas-system');
  private readonly hddMirrorRoot = join(this.systemRoot, 'recovery-bundle');
  private readonly piLocalMirrorRoot = resolve(
    process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT?.trim()
      || join(dirname(this.root), '.mynas-pi-metadata-mirror'),
  );
  private readonly auditPath = join(this.root, '.mynas-audit.jsonl');
  private syncTimer?: NodeJS.Timeout;

  private readonly artifactPaths: Record<keyof MetadataArtifactMap, string> = {
    users: join(this.root, '.mynas-users.json'),
    files: join(this.root, '.mynas-index.json'),
    trash: join(this.root, '.mynas-trash.json'),
    favorites: join(this.root, '.mynas-favorites.json'),
    shares: join(this.systemRoot, 'shares.json'),
    familyShares: join(this.systemRoot, 'family-shares.json'),
    folderPermissions: join(this.systemRoot, 'folder-permissions.json'),
    quotas: join(this.systemRoot, 'storage-quotas.json'),
    versions: join(this.systemRoot, 'file-versions.json'),
    userVaults: join(this.systemRoot, 'user-vaults.json'),
    familyAlbum: join(this.systemRoot, 'family-album.json'),
    applianceConfig: join(this.systemRoot, 'provisioning.json'),
    storageManifest: join(this.systemRoot, 'storage.json'),
  };

  onModuleInit() {
    this.ensureDir(this.hddMirrorRoot);
    this.ensureDir(join(this.hddMirrorRoot, 'history'));
    try {
      this.ensureDir(this.piLocalMirrorRoot);
      this.ensureDir(join(this.piLocalMirrorRoot, 'history'));
    } catch {
      // Pi local mirror directory may be read-only in restricted environments; status reports it transparently.
    }
    try {
      if (existsSync(this.artifactPaths.users)) {
        this.syncMetadataMirrors('system');
      }
    } catch {
      // Non-fatal during initial bootstrap before files exist.
    }
    const intervalMs = Number(process.env.MYNAS_METADATA_SYNC_INTERVAL_MS ?? 5 * 60 * 1000);
    if (Number.isFinite(intervalMs) && intervalMs >= 10_000) {
      this.syncTimer = setInterval(() => {
        try {
          if (existsSync(this.artifactPaths.users)) this.syncMetadataMirrors('system-timer');
        } catch {
          // Recorded on next explicit status/verify check.
        }
      }, intervalMs);
      this.syncTimer.unref();
    }
  }

  onModuleDestroy() {
    if (this.syncTimer) clearInterval(this.syncTimer);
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

  syncMetadataMirrors(actorId: string) {
    const bundle = this.buildBundle();
    const written: string[] = [];
    const errors: Record<string, string> = {};

    try {
      this.writeBundleToMirror(this.hddMirrorRoot, bundle);
      written.push('hdd');
    } catch (error) {
      errors.hdd = error instanceof Error ? error.message : 'Failed writing HDD metadata mirror';
    }

    try {
      this.writeBundleToMirror(this.piLocalMirrorRoot, bundle);
      written.push('pi-local');
    } catch (error) {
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

  verify(actor: AuthenticatedUser) {
    const currentStatus = this.status();
    const indexed = this.readArray(this.artifactPaths.files) as Array<{ id: string; relativePath?: string; isFolder?: boolean; ownerId?: string }>;
    const indexedNonFolders = indexed.filter((item) => !item.isFolder);
    const missingFromDisk: string[] = [];
    const knownDiskPaths = new Set<string>();

    for (const file of indexedNonFolders) {
      const rel = file.relativePath ?? file.id;
      const fullPath = resolve(this.filesRoot, rel);
      knownDiskPaths.add(fullPath);
      if (!existsSync(fullPath)) missingFromDisk.push(file.id);
    }

    const diskFiles = this.scanDiskFiles();
    const unindexedOnDisk = diskFiles.filter((item) => !knownDiskPaths.has(item.fullPath)).map((item) => item.relativePath);
    const healthy = currentStatus.mirrors.hdd.verified && missingFromDisk.length === 0 && unindexedOnDisk.length === 0;

    this.audit(
      'recovery.verified',
      actor.id,
      currentStatus.mirrors.hdd.bundleId ?? '*',
      `healthy=${healthy};missing=${missingFromDisk.length};unindexed=${unindexedOnDisk.length}`,
    );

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

  previewRebuild(preferredSource: 'hdd' | 'pi-local' = 'hdd') {
    const { chosenSource, bundle } = this.loadPreferredBundle(preferredSource);
    const liveFiles = this.readArray(this.artifactPaths.files) as Array<{ id?: string; modifiedAt?: string; isFolder?: boolean }>;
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

  rebuildFromMirror(
    actorId: string,
    preferredSource: 'hdd' | 'pi-local' = 'hdd',
    options: { confirmOverwriteNewer?: boolean } = {},
  ) {
    const { chosenSource, bundle } = this.loadPreferredBundle(preferredSource);

    // Non-destructive overwrite guard (Checklist 4.15): detect if live index has newer files than the recovery bundle
    const liveFiles = this.readArray(this.artifactPaths.files) as Array<{ id?: string; modifiedAt?: string; isFolder?: boolean }>;
    const newerLiveFiles = this.findNewerLiveFiles(liveFiles, bundle);
    if (newerLiveFiles.length > 0 && !options.confirmOverwriteNewer) {
      throw new ConflictException(
        `Live metadata contains ${newerLiveFiles.length} file(s) newer than bundle ${bundle.bundleId} (${bundle.createdAt}). Pass confirmOverwriteNewer=true to proceed deliberately.`,
      );
    }

    // Restore all metadata stores atomically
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

    // Reconcile restored file index with actual binary files present on the HDD
    const restoredFiles = [...bundle.artifacts.files];
    const knownPaths = new Set(
      restoredFiles
        .filter((item) => !item.isFolder)
        .map((item) => resolve(this.filesRoot, String(item.relativePath ?? item.id))),
    );

    const missingFiles: string[] = [];
    for (const file of restoredFiles) {
      if (file.isFolder) continue;
      const target = resolve(this.filesRoot, String(file.relativePath ?? file.id));
      if (!existsSync(target)) missingFiles.push(String(file.id));
    }

    const usersList = bundle.artifacts.users as Array<{ id: string; displayName?: string; username?: string }>;
    const usersById = new Map(usersList.map((u) => [u.id, u]));
    const usersByUsername = new Map(usersList.filter((u) => u.username).map((u) => [String(u.username).toLowerCase(), u]));
    const fallbackOwner = usersList[0];
    const recoveredOrphans: string[] = [];

    for (const diskFile of this.scanDiskFiles()) {
      if (knownPaths.has(diskFile.fullPath)) continue;
      const parts = diskFile.relativePath.split('/');
      const firstPart = parts[0] || '';
      const matchedOwner = (parts.length >= 2 && (usersById.get(firstPart) || usersByUsername.get(firstPart.toLowerCase()))) || fallbackOwner;
      if (!matchedOwner) continue;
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

    // Re-sync both mirrors immediately so the new Pi and HDD are 100% aligned
    const synced = this.syncMetadataMirrors(actorId);
    this.audit(
      'recovery.rebuilt',
      actorId,
      bundle.bundleId,
      `source=${chosenSource};users=${bundle.artifacts.users.length};files=${restoredFiles.length};orphans=${recoveredOrphans.length};missing=${missingFiles.length}`,
    );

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

  private loadPreferredBundle(preferredSource: 'hdd' | 'pi-local'): { chosenSource: 'hdd' | 'pi-local'; bundle: RecoveryBundle } {
    const order: Array<'hdd' | 'pi-local'> = preferredSource === 'hdd' ? ['hdd', 'pi-local'] : ['pi-local', 'hdd'];
    for (const source of order) {
      const mirrorRoot = source === 'hdd' ? this.hddMirrorRoot : this.piLocalMirrorRoot;
      const loaded = this.loadVerifiedBundle(mirrorRoot);
      if (loaded) return { chosenSource: source, bundle: loaded };
    }
    throw new NotFoundException('No verified recovery metadata bundle found on HDD or Pi local mirror');
  }

  private findNewerLiveFiles(
    liveFiles: Array<{ id?: string; modifiedAt?: string; isFolder?: boolean }>,
    bundle: RecoveryBundle,
  ) {
    const bundleCreatedMs = new Date(bundle.createdAt).getTime();
    const bundleIds = new Set(bundle.artifacts.files.map((f) => String(f.id ?? '')));
    return liveFiles.filter(
      (f) => !f.isFolder && (!bundleIds.has(String(f.id ?? '')) || (f.modifiedAt && new Date(f.modifiedAt).getTime() > bundleCreatedMs + 1000)),
    );
  }

  private buildBundle(): RecoveryBundle {
    const artifacts: MetadataArtifactMap = {
      users: this.readArray(this.artifactPaths.users),
      files: this.readArray(this.artifactPaths.files) as Array<Record<string, unknown>>,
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

    const artifactChecksums: Record<string, string> = {};
    for (const [key, value] of Object.entries(artifacts)) {
      artifactChecksums[key] = this.sha256(JSON.stringify(value));
    }

    const basePayload = {
      schemaVersion: 2 as const,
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

  private writeBundleToMirror(mirrorRoot: string, bundle: RecoveryBundle) {
    this.ensureDir(mirrorRoot);
    const historyDir = join(mirrorRoot, 'history');
    this.ensureDir(historyDir);
    const latestPath = join(mirrorRoot, 'latest-bundle.json');
    this.atomicWriteJson(latestPath, bundle);

    const stamp = bundle.createdAt.replace(/[:.]/g, '-');
    const historyPath = join(historyDir, `${stamp}-${bundle.bundleId.slice(0, 8)}.json`);
    this.atomicWriteJson(historyPath, bundle);

    // Keep latest 10 snapshots in history
    const entries = readdirSync(historyDir).filter((name) => name.endsWith('.json')).sort().reverse();
    for (const old of entries.slice(10)) {
      rmSync(join(historyDir, old), { force: true });
    }
  }

  private inspectMirror(location: 'hdd' | 'pi-local', mirrorRoot: string): MirrorStatus {
    const latestPath = join(mirrorRoot, 'latest-bundle.json');
    const historyDir = join(mirrorRoot, 'history');
    const historyCount = existsSync(historyDir)
      ? readdirSync(historyDir).filter((name) => name.endsWith('.json')).length
      : 0;

    if (!existsSync(latestPath)) {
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
      const parsed = JSON.parse(readFileSync(latestPath, 'utf8')) as RecoveryBundle;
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
    } catch (error) {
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

  private loadVerifiedBundle(mirrorRoot: string): RecoveryBundle | null {
    const latestPath = join(mirrorRoot, 'latest-bundle.json');
    if (existsSync(latestPath)) {
      try {
        const parsed = JSON.parse(readFileSync(latestPath, 'utf8')) as RecoveryBundle;
        if (this.isBundleValid(parsed)) return parsed;
      } catch {
        // Fall back to history snapshots below.
      }
    }
    const historyDir = join(mirrorRoot, 'history');
    if (!existsSync(historyDir)) return null;
    const candidates = readdirSync(historyDir).filter((name) => name.endsWith('.json')).sort().reverse();
    for (const file of candidates) {
      try {
        const parsed = JSON.parse(readFileSync(join(historyDir, file), 'utf8')) as RecoveryBundle;
        if (this.isBundleValid(parsed)) return parsed;
      } catch {
        continue;
      }
    }
    return null;
  }

  private isBundleValid(bundle: RecoveryBundle) {
    if (!bundle || bundle.schemaVersion !== 2 || !bundle.bundleSha256 || !bundle.artifacts) return false;
    const { bundleSha256, ...rest } = bundle;
    if (this.sha256(JSON.stringify(rest)) !== bundleSha256) return false;
    for (const [key, expected] of Object.entries(bundle.artifactChecksums ?? {})) {
      const value = (bundle.artifacts as unknown as Record<string, unknown>)[key];
      if (this.sha256(JSON.stringify(value)) !== expected) return false;
    }
    return true;
  }

  private scanDiskFiles(): Array<{ fullPath: string; relativePath: string; size: number; mtime: string }> {
    if (!existsSync(this.filesRoot)) return [];
    const results: Array<{ fullPath: string; relativePath: string; size: number; mtime: string }> = [];
    const walk = (dir: string, relPrefix: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(fullPath, rel);
        } else if (entry.isFile()) {
          if (
            entry.name === 'MYNAS_VAULT_KEY.json'
            || entry.name === 'contacts-latest.vcf'
            || entry.name === 'contacts-latest.vcf.mynasvault'
          ) continue;
          const info = statSync(fullPath);
          results.push({ fullPath, relativePath: rel, size: info.size, mtime: info.mtime.toISOString() });
        }
      }
    };
    walk(this.filesRoot, '');
    return results;
  }

  private readArray(path: string): unknown[] {
    if (!existsSync(path)) return [];
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private readObject(path: string): Record<string, unknown> | null {
    if (!existsSync(path)) return null;
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private readSanitizedApplianceConfig(): Record<string, unknown> | null {
    const raw = this.readObject(this.artifactPaths.applianceConfig);
    if (!raw) return null;
    const { claimCodeHash: _claimCodeHash, ...safe } = raw;
    return safe;
  }

  private atomicWriteJson(targetPath: string, value: unknown) {
    durableWriteJson(targetPath, value, 0o600);
  }

  private ensureDir(path: string) {
    if (!existsSync(path)) mkdirSync(path, { recursive: true, mode: 0o700 });
  }

  private sha256(value: string) {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private audit(event: string, userId: string, fileId: string, name: string) {
    try {
      writeFileSync(this.auditPath, `${JSON.stringify({ event, userId, fileId, name, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: 'a' });
    } catch {
      // Ignore audit failure during early disaster rebuild.
    }
  }
}
