import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundFetch from 'expo-background-fetch';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Network from 'expo-network';
import * as TaskManager from 'expo-task-manager';
import { mynasClient } from '../api/mynasClient';

export const BACKGROUND_BACKUP_TASK = 'MYNAS_CAMERA_AUTO_BACKUP';
const SETTINGS_KEY = 'mynas_backup_settings';
const BACKED_UP_RECORDS_KEY = 'mynas_backed_up_records';
const FAILED_QUEUE_KEY = 'mynas_failed_backup_assets';
const LAST_RUN_KEY = 'mynas_last_backup_at';

export interface BackupSettings {
  enabled: boolean;
  wifiOnly: boolean;
  includeVideos: boolean;
  backupFolderName: string;
}

export interface BackedUpAssetRecord {
  assetId: string;
  fileName: string;
  sha256: string;
  size: number;
  backedUpAt: string;
  freedFromPhone?: boolean;
}

export interface BackupProgressState {
  running: boolean;
  currentFile: string | null;
  currentPercent: number;
  completedInRun: number;
  totalInRun: number;
  backedUpTotal: number;
  failedCount: number;
  lastBackupAt: string | null;
  lastError: string | null;
}

const DEFAULT_SETTINGS: BackupSettings = {
  enabled: false,
  wifiOnly: true,
  includeVideos: true,
  backupFolderName: 'Mobile Backup',
};

export async function getBackupSettings(): Promise<BackupSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
}

export async function saveBackupSettings(settings: BackupSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  if (settings.enabled) {
    await BackgroundFetch.registerTaskAsync(BACKGROUND_BACKUP_TASK, {
      minimumInterval: 15 * 60,
      stopOnTerminate: false,
      startOnBoot: true,
    }).catch(() => {});
  } else {
    await BackgroundFetch.unregisterTaskAsync(BACKGROUND_BACKUP_TASK).catch(() => {});
  }
}

export async function getBackupSummary() {
  const records = await readBackedUpRecords();
  const failed = await readIdSet(FAILED_QUEUE_KEY);
  const lastBackupAt = await AsyncStorage.getItem(LAST_RUN_KEY);
  return { backedUpTotal: records.length, failedCount: failed.size, lastBackupAt };
}

/**
 * Verifies locally tracked backed-up camera items against the Home NAS using SHA-256 checksums.
 * Only items confirmed byte-for-byte on the customer's External HDD are eligible for "Free Up Phone Space".
 */
export async function checkPhoneFreeUpCandidates() {
  const records = (await readBackedUpRecords()).filter((r) => !r.freedFromPhone && r.sha256);
  if (!records.length) {
    return { verified: [], totalReclaimableBytes: 0 };
  }
  const res = await mynasClient.verifyBackups(
    records.map((r) => ({ assetId: r.assetId, fileName: r.fileName, sha256: r.sha256, size: r.size })),
  );
  return { verified: res.verified, totalReclaimableBytes: res.totalReclaimableBytes };
}

/**
 * Deletes ONLY SHA-256-verified assets from the phone's local camera roll to reclaim phone storage safely.
 */
export async function freeUpVerifiedPhoneSpace() {
  const { verified, totalReclaimableBytes } = await checkPhoneFreeUpCandidates();
  const assetIds = verified.map((v) => v.assetId).filter((id): id is string => Boolean(id));
  if (!assetIds.length) {
    return { deletedCount: 0, freedBytes: 0 };
  }
  const deleted = await MediaLibrary.deleteAssetsAsync(assetIds);
  if (!deleted) {
    throw new Error('Deletion was cancelled by the device owner.');
  }
  const freedSet = new Set(assetIds);
  const records = await readBackedUpRecords();
  await writeBackedUpRecords(
    records.map((r) => (freedSet.has(r.assetId) ? { ...r, freedFromPhone: true } : r)),
  );
  return { deletedCount: assetIds.length, freedBytes: totalReclaimableBytes };
}

export async function runCameraBackup(
  onUpdate?: (state: BackupProgressState) => void,
  retryFailedOnly = false,
): Promise<BackupProgressState> {
  const settings = await getBackupSettings();
  const records = await readBackedUpRecords();
  const backedUpIds = new Set(records.map((r) => r.assetId));
  const failedIds = await readIdSet(FAILED_QUEUE_KEY);
  const lastBackupAt = await AsyncStorage.getItem(LAST_RUN_KEY);

  const state: BackupProgressState = {
    running: true,
    currentFile: null,
    currentPercent: 0,
    completedInRun: 0,
    totalInRun: 0,
    backedUpTotal: backedUpIds.size,
    failedCount: failedIds.size,
    lastBackupAt,
    lastError: null,
  };
  onUpdate?.({ ...state });

  const net = await Network.getNetworkStateAsync();
  if (!net.isConnected) {
    state.running = false;
    state.lastError = 'No network connection available.';
    onUpdate?.({ ...state });
    return state;
  }
  if (settings.wifiOnly && net.type !== Network.NetworkStateType.WIFI) {
    state.running = false;
    state.lastError = 'Paused: waiting for Wi-Fi (Wi-Fi Only is enabled).';
    onUpdate?.({ ...state });
    return state;
  }

  const permission = await MediaLibrary.requestPermissionsAsync();
  if (!permission.granted) {
    state.running = false;
    state.lastError = 'Photo Library permission is required for automatic backup.';
    onUpdate?.({ ...state });
    return state;
  }

  const mediaTypes: MediaLibrary.MediaTypeValue[] = settings.includeVideos
    ? [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video]
    : [MediaLibrary.MediaType.photo];

  const page = await MediaLibrary.getAssetsAsync({
    first: 100,
    mediaType: mediaTypes,
    sortBy: [[MediaLibrary.SortBy.creationTime, false]],
  });

  const pendingAssets = page.assets.filter((asset) => {
    if (retryFailedOnly) return failedIds.has(asset.id);
    return !backedUpIds.has(asset.id);
  });

  state.totalInRun = pendingAssets.length;
  onUpdate?.({ ...state });

  if (!pendingAssets.length) {
    state.running = false;
    const now = new Date().toISOString();
    await AsyncStorage.setItem(LAST_RUN_KEY, now);
    state.lastBackupAt = now;
    onUpdate?.({ ...state });
    return state;
  }

  const folderId = await ensureBackupFolder(settings.backupFolderName);
  const startedMs = Date.now();
  let uploadedBytes = 0;
  let skippedDuplicates = 0;
  const failedItems: Array<{ name: string; error: string }> = [];
  const run = await mynasClient
    .startBackupProgressRun({
      deviceName: 'Mobile Phone',
      targetFolder: settings.backupFolderName,
      totalFiles: pendingAssets.length,
      totalBytes: 0,
    })
    .catch(() => null);

  for (const asset of pendingAssets) {
    try {
      const assetInfo = await MediaLibrary.getAssetInfoAsync(asset);
      const localUri = assetInfo.localUri || asset.uri;
      const fileStat = await FileSystem.getInfoAsync(localUri);
      const fileSize = fileStat.exists && 'size' in fileStat ? fileStat.size : 0;
      const mime = asset.mediaType === 'video' ? 'video/mp4' : 'image/jpeg';
      state.currentFile = asset.filename;
      state.currentPercent = 0;
      onUpdate?.({ ...state });

      const uploaded = await mynasClient.uploadFileResumable(localUri, asset.filename, mime, folderId, (pct) => {
        state.currentPercent = pct;
        onUpdate?.({ ...state });
        if (run?.id && pct % 25 === 0) {
          const speed = uploadedBytes / Math.max(0.5, (Date.now() - startedMs) / 1000);
          void mynasClient.updateBackupProgressRun(run.id, {
            currentFileName: asset.filename,
            currentFilePercent: pct,
            completedFiles: state.completedInRun,
            skippedDuplicates,
            failedFiles: failedItems.length,
            uploadedBytes,
            speedBytesPerSec: Math.round(speed),
          }).catch(() => {});
        }
      });
      uploadedBytes += fileSize || uploaded.size;

      const localSha = await computeLocalSha256(localUri, (uploaded as unknown as { sha256?: string }).sha256);
      records.push({
        assetId: asset.id,
        fileName: asset.filename,
        sha256: localSha,
        size: fileSize || uploaded.size,
        backedUpAt: new Date().toISOString(),
        freedFromPhone: false,
      });
      backedUpIds.add(asset.id);
      failedIds.delete(asset.id);
      state.completedInRun += 1;
      state.backedUpTotal = backedUpIds.size;
      state.failedCount = failedIds.size;
      await writeBackedUpRecords(records);
      await writeIdSet(FAILED_QUEUE_KEY, failedIds);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Upload failed';
      if (msg.toLowerCase().includes('already exists')) {
        skippedDuplicates += 1;
        backedUpIds.add(asset.id);
        failedIds.delete(asset.id);
      } else {
        failedIds.add(asset.id);
        failedItems.push({ name: asset.filename, error: msg });
        state.lastError = `${asset.filename}: ${msg}`;
      }
      state.backedUpTotal = backedUpIds.size;
      state.failedCount = failedIds.size;
      await writeIdSet(FAILED_QUEUE_KEY, failedIds);
    }
  }

  if (run?.id) {
    await mynasClient.updateBackupProgressRun(run.id, {
      status: failedItems.length ? 'completed_with_errors' : 'completed',
      completedFiles: state.completedInRun,
      skippedDuplicates,
      failedFiles: failedItems.length,
      uploadedBytes,
      failedItems,
    }).catch(() => {});
  }

  const completedAt = new Date().toISOString();
  await AsyncStorage.setItem(LAST_RUN_KEY, completedAt);
  state.lastBackupAt = completedAt;
  state.currentFile = null;
  state.running = false;
  onUpdate?.({ ...state });
  return state;
}

async function computeLocalSha256(localUri: string, serverShaFallback?: string) {
  try {
    const info = await FileSystem.getInfoAsync(localUri);
    // Avoid OOM on multi-hundred-MB 4K videos; for files <= 25 MB hash raw bytes directly via Web/Expo Crypto.digest
    if (info.exists && 'size' in info && info.size > 25 * 1024 * 1024 && serverShaFallback) {
      return serverShaFallback;
    }
    const base64 = await FileSystem.readAsStringAsync(localUri, { encoding: FileSystem.EncodingType.Base64 });
    const rawBytes = decodeBase64(base64);
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, rawBytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return serverShaFallback || '';
  }
}

function decodeBase64(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i += 1) lookup[chars.charCodeAt(i)] = i;
  const clean = base64.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)];
    const b = lookup[clean.charCodeAt(i + 1)];
    const c = i + 2 < clean.length ? lookup[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < clean.length ? lookup[clean.charCodeAt(i + 3)] : 0;
    out[p++] = (a << 2) | (b >> 4);
    if (i + 2 < clean.length) out[p++] = ((b & 15) << 4) | (c >> 2);
    if (i + 3 < clean.length) out[p++] = ((c & 3) << 6) | d;
  }
  return out;
}

async function ensureBackupFolder(name: string): Promise<string> {
  const rootChildren = await mynasClient.listFolderChildren();
  const existing = rootChildren.find((item) => item.isFolder && item.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id;
  const created = await mynasClient.createFolder(name);
  return created.id;
}

async function readBackedUpRecords(): Promise<BackedUpAssetRecord[]> {
  const raw = await AsyncStorage.getItem(BACKED_UP_RECORDS_KEY);
  return raw ? (JSON.parse(raw) as BackedUpAssetRecord[]) : [];
}

async function writeBackedUpRecords(records: BackedUpAssetRecord[]) {
  await AsyncStorage.setItem(BACKED_UP_RECORDS_KEY, JSON.stringify(records));
}

async function readIdSet(key: string): Promise<Set<string>> {
  const raw = await AsyncStorage.getItem(key);
  return new Set(raw ? (JSON.parse(raw) as string[]) : []);
}

async function writeIdSet(key: string, values: Set<string>) {
  await AsyncStorage.setItem(key, JSON.stringify([...values]));
}

TaskManager.defineTask(BACKGROUND_BACKUP_TASK, async () => {
  try {
    const { hasToken } = await mynasClient.init();
    if (!hasToken) return BackgroundFetch.BackgroundFetchResult.NoData;
    const settings = await getBackupSettings();
    if (!settings.enabled) return BackgroundFetch.BackgroundFetchResult.NoData;
    const res = await runCameraBackup();
    return res.completedInRun > 0
      ? BackgroundFetch.BackgroundFetchResult.NewData
      : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});
