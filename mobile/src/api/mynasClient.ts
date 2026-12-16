import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'mynas_access_token';
const REMOTE_URL_KEY = 'mynas_remote_url';
const LAN_URL_KEY = 'mynas_lan_url';

export interface NasUser {
  id: string;
  username: string;
  displayName: string;
  role: 'ADMIN' | 'FAMILY_USER' | 'TEMPORARY_USER';
  expiresAt?: string;
  maskedEmail?: string;
  maskedPhone?: string;
}

export interface BackupReadiness {
  ready: boolean;
  scorePercent: number;
  lastBackupAt: string | null;
  hoursSinceLastBackup: number | null;
  staleWarning: boolean;
  verifiedBackedUpMedia: number;
  verifiedBackedUpBytes: number;
  contactsCount: number;
  lastContactsBackupAt: string | null;
  zeroSubscriptionFee: boolean;
  estimatedMonthlySavingsInr: number;
  estimatedYearlySavingsInr: number;
}

export interface BackedUpContact {
  id: string;
  name: string;
  phones: string[];
  emails: string[];
  organization?: string;
  note?: string;
}

export interface FamilyAlbumItem extends NasFileItem {
  albumCaption?: string;
  sharedByName: string;
  addedToAlbumAt: string;
}

export interface GuardianOverview {
  checkedAt: string;
  overallHealth: 'healthy' | 'attention' | 'warning';
  strictApprovedDevicePolicy: boolean;
  llmUsed: boolean;
  daemon: { operational: boolean; status: string; heartbeatAgeSeconds: number | null; warning?: string | null };
  policy: { appLocked: boolean; appLockReason: string | null };
  deviceCounts: { total: number; approved: number; pending: number; rejected: number; revoked: number; expired: number; temporary: number };
  activeSessionsCount: number;
  suspiciousAttemptsCount: number;
  unreadNotificationsCount: number;
  eventChain: { intact: boolean; entryCount: number };
  networkSummary: { tailscaleConnected: boolean; funnelEnabled: boolean; publicExposureStatus: string; firewallStatus: string; listeningPortsCount: number };
  storageSummary: { overallStatus: string; mounted: boolean; encrypted: boolean; warningsCount: number };
}

export interface GuardianDevice {
  id: string;
  userId: string;
  username: string;
  deviceName: string;
  deviceType: string;
  fingerprint: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'EXPIRED';
  permissions: { canAccessFiles: boolean; canUpload: boolean; canShare: boolean; canAdmin: boolean };
  registeredAt: string;
  lastAuthenticatedAt: string | null;
  lastIpAddress: string | null;
  expiresAt: string | null;
  activeSessionCount: number;
  hasActiveSession: boolean;
  isTemporary: boolean;
}

export interface GuardianNotification {
  id: string;
  eventType: string;
  timestamp: string;
  deviceId: string | null;
  sourceAddress: string | null;
  severity: 'warning' | 'high' | 'critical';
  actionTaken: string;
  recommendedResponse: string;
  detail: string;
  acknowledged: boolean;
}

export interface NasFileItem {
  id: string;
  name: string;
  type: 'image' | 'video' | 'document' | 'audio' | 'archive' | 'other';
  size: number;
  modifiedAt: string;
  isFolder?: boolean;
  parentId?: string;
  shared?: boolean;
}

export interface StorageSummary {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  volume: string;
  status: string;
}

export interface HealthSummary {
  deviceName: string;
  status: 'online' | 'degraded';
  storageState: 'connected' | 'disconnected';
  uptimeSeconds: number;
}

export class MyNasClient {
  private baseUrl = '';
  private token: string | null = null;

  async init() {
    this.token = await SecureStore.getItemAsync(TOKEN_KEY);
    const remote = (await AsyncStorage.getItem(REMOTE_URL_KEY)) || '';
    const lan = (await AsyncStorage.getItem(LAN_URL_KEY)) || '';
    this.baseUrl = await this.resolveReachableEndpoint(lan, remote);
    return { baseUrl: this.baseUrl, hasToken: Boolean(this.token) };
  }

  async setEndpoints(remoteUrl: string, lanUrl?: string) {
    const cleanRemote = remoteUrl.trim().replace(/\/+$/, '');
    const cleanLan = (lanUrl || '').trim().replace(/\/+$/, '');
    await AsyncStorage.setItem(REMOTE_URL_KEY, cleanRemote);
    await AsyncStorage.setItem(LAN_URL_KEY, cleanLan);
    this.baseUrl = await this.resolveReachableEndpoint(cleanLan, cleanRemote);
    return this.baseUrl;
  }

  async getSavedEndpoints() {
    return {
      remoteUrl: (await AsyncStorage.getItem(REMOTE_URL_KEY)) || '',
      lanUrl: (await AsyncStorage.getItem(LAN_URL_KEY)) || '',
      activeUrl: this.baseUrl,
    };
  }

  private async resolveReachableEndpoint(lanUrl: string, remoteUrl: string) {
    // Prefer local home LAN when on home Wi-Fi for fastest transfers, fall back automatically to remote HTTPS URL
    for (const candidate of [lanUrl, remoteUrl].filter(Boolean)) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const res = await fetch(`${candidate}/api/health`, { signal: controller.signal });
        clearTimeout(timer);
        if (res.ok) return candidate;
      } catch {
        continue;
      }
    }
    return remoteUrl || lanUrl;
  }

  getActiveBaseUrl() {
    return this.baseUrl;
  }

  getAccessToken() {
    return this.token;
  }

  async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    if (!this.baseUrl) throw new Error('Configure your MyNAS Home or Remote HTTPS URL first.');
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> | undefined),
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch(`${this.baseUrl}/api${path}`, { ...options, headers });
    if (res.status === 401) {
      await this.clearSession();
      throw new Error('Session expired. Please sign in again.');
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(Array.isArray(err.message) ? err.message.join(', ') : err.message || `HTTP ${res.status}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async login(username: string, password: string) {
    const data = await this.request<{ accessToken: string; user: NasUser }>('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    this.token = data.accessToken;
    await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
    return data.user;
  }

  async requestOtp(identifier: string) {
    return this.request<{ challengeId: string; maskedDestination: string; devCode?: string }>('/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, purpose: 'LOGIN' }),
    });
  }

  async verifyOtp(challengeId: string, code: string) {
    const data = await this.request<{ accessToken: string; user: NasUser }>('/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeId, code }),
    });
    this.token = data.accessToken;
    await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
    return data.user;
  }

  async me() {
    return this.request<NasUser>('/auth/me');
  }

  async logout() {
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local token even if NAS is offline
    }
    await this.clearSession();
  }

  async clearSession() {
    this.token = null;
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }

  health() {
    return this.request<HealthSummary>('/health');
  }

  storage() {
    return this.request<StorageSummary>('/storage');
  }

  listFiles(query?: string, type?: NasFileItem['type']) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (type) params.set('type', type);
    return this.request<NasFileItem[]>(`/files${params.toString() ? `?${params}` : ''}`);
  }

  listFolderChildren(parentId?: string) {
    return this.request<NasFileItem[]>(`/folders${parentId ? `?parentId=${encodeURIComponent(parentId)}` : ''}`);
  }

  createFolder(name: string, parentId?: string) {
    return this.request<NasFileItem>('/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, ...(parentId ? { parentId } : {}) }),
    });
  }

  getStreamTicket(fileId: string) {
    return this.request<{
      ticket: string;
      transcodeReady: boolean;
      streamUrl: string;
      stream720pUrl: string;
      streamOriginalUrl: string;
      previewUrl: string;
    }>(`/files/${fileId}/stream-ticket`, {
      method: 'POST',
    });
  }

  verifyBackups(items: Array<{ assetId?: string; fileName: string; sha256: string; size?: number }>) {
    return this.request<{
      verified: Array<{ assetId?: string; fileName: string; sha256: string; nasFileId: string; nasPath: string; size: number }>;
      unverified: Array<{ assetId?: string; fileName: string; sha256: string; reason: string }>;
      totalReclaimableBytes: number;
    }>('/files/verify-backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  }

  backupCleanupSuggestions() {
    return this.request<{
      verifiedBackedUpCount: number;
      totalVerifiedBackedUpBytes: number;
      duplicateFileCount: number;
      duplicateReclaimableBytes: number;
      trashCount: number;
      trashReclaimableBytes: number;
      totalReclaimableOnNasBytes: number;
    }>('/files/backup-cleanup-suggestions');
  }

  cleanupDuplicates() {
    return this.request<{ movedToTrashCount: number; reclaimedBytes: number }>('/files/cleanup-duplicates', {
      method: 'POST',
    });
  }

  startBackupProgressRun(input: { deviceName: string; targetFolder: string; totalFiles: number; totalBytes: number }) {
    return this.request<{ id: string }>('/backup-progress/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  updateBackupProgressRun(runId: string, patch: Record<string, unknown>) {
    return this.request(`/backup-progress/runs/${runId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  }

  backupReadiness() {
    return this.request<BackupReadiness>('/backup-progress/readiness');
  }

  contactsSummary() {
    return this.request<{ totalContacts: number; lastBackedUpAt: string | null; deviceName: string | null; snapshotCount: number; readyForNewPhone: boolean }>('/contacts/summary');
  }

  contactsList(q?: string) {
    return this.request<{ updatedAt: string | null; deviceName: string | null; contacts: BackedUpContact[] }>(
      `/contacts/list${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    );
  }

  backupContacts(input: { deviceName?: string; contacts?: Array<Omit<BackedUpContact, 'id'>>; vcfContent?: string; mergeExisting?: boolean }) {
    return this.request<{ totalContacts: number; deviceName: string; lastBackedUpAt: string; readyForNewPhone: boolean }>('/contacts/backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  familyAlbumList() {
    return this.request<FamilyAlbumItem[]>('/family-album');
  }

  familyAlbumAdd(fileId: string, caption?: string) {
    return this.request('/family-album/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId, ...(caption ? { caption } : {}) }),
    });
  }

  guardianOverview() {
    return this.request<GuardianOverview>('/guardian/overview');
  }

  guardianDevices() {
    return this.request<GuardianDevice[]>('/guardian/devices');
  }

  approveGuardianDevice(id: string, durationHours?: number) {
    return this.request<GuardianDevice>(`/guardian/devices/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(durationHours ? { durationHours } : {}) }),
    });
  }

  rejectGuardianDevice(id: string) {
    return this.request<GuardianDevice>(`/guardian/devices/${id}/reject`, { method: 'POST' });
  }

  revokeGuardianDevice(id: string) {
    return this.request(`/guardian/devices/${id}/revoke`, { method: 'POST' });
  }

  guardianNotifications() {
    return this.request<GuardianNotification[]>('/guardian/notifications?limit=40');
  }

  ackGuardianNotification(id: string) {
    return this.request(`/guardian/notifications/${id}/ack`, { method: 'POST' });
  }

  setGuardianAppLock(locked: boolean, reason?: string) {
    return this.request('/guardian/app-lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked, ...(reason ? { reason } : {}) }),
    });
  }

  remountExternalDrive(forceRemount = true) {
    return this.request<{ mounted: boolean; executedOnHardware: boolean; message: string }>('/storage/manager/remount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forceRemount }),
    });
  }

  driveLockStatus() {
    return this.request<{
      enabled: boolean;
      locked: boolean;
      driveLabel: string;
      hasSavedPassword: boolean;
      autoUnlockOnBoot: boolean;
    }>('/drive-lock/status');
  }

  unlockDrive(input: { password?: string; useSaved?: boolean; savePassword?: boolean; autoUnlockOnBoot?: boolean }) {
    return this.request('/drive-lock/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  resetDrivePassword(input: { currentDrivePassword?: string; adminAccountPassword?: string; newPassword: string; savePassword?: boolean }) {
    return this.request('/drive-lock/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  wifiStatus() {
    return this.request<{
      wifiControlAvailable: boolean;
      deviceCode: string;
      setupHotspotSsid: string;
      hotspotActive: boolean;
      ethernetConnected: boolean;
      wifiConnected: boolean;
      connected: boolean;
      currentSsid: string | null;
      ipAddress: string | null;
      mdnsUrl: string;
    }>('/wifi/status');
  }

  wifiScan() {
    return this.request<Array<{ ssid: string; signal: number; security: string; secured: boolean; inUse: boolean }>>('/wifi/scan');
  }

  wifiConnect(ssid: string, password?: string) {
    return this.request<{ connected: boolean; ssid: string; message: string }>('/wifi/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ssid, password: password || '' }),
    });
  }

  async wifiSetupScanDirect(hotspotUrl: string, claimCode?: string) {
    const res = await fetch(`${hotspotUrl.replace(/\/+$/, '')}/api/wifi/setup/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(claimCode ? { claimCode } : {}) }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Wi-Fi scan failed (${res.status})`);
    }
    return (await res.json()) as Array<{ ssid: string; signal: number; security: string; secured: boolean; inUse: boolean }>;
  }

  async wifiSetupConnectDirect(hotspotUrl: string, ssid: string, password: string, claimCode?: string) {
    const res = await fetch(`${hotspotUrl.replace(/\/+$/, '')}/api/wifi/setup/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ssid, password, ...(claimCode ? { claimCode } : {}) }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Wi-Fi connect failed (${res.status})`);
    }
    return (await res.json()) as { connected: boolean; ssid: string; message: string };
  }

  async uploadFileResumable(
    localUri: string,
    fileName: string,
    mimeType: string,
    parentId?: string,
    onProgress?: (percent: number) => void,
  ) {
    const info = await FileSystem.getInfoAsync(localUri);
    if (!info.exists || !info.size) throw new Error(`File unavailable: ${fileName}`);

    // Use resumable upload sessions for reliable cellular/Wi-Fi transfer recovery
    const session = await this.request<{ id: string; receivedSize: number; expectedSize: number }>(
      `/uploads${parentId ? `?parentId=${encodeURIComponent(parentId)}` : ''}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: fileName, expectedSize: info.size, mimeType }),
      },
    );

    const chunkSize = 4 * 1024 * 1024;
    let offset = session.receivedSize;

    while (offset < info.size) {
      const length = Math.min(chunkSize, info.size - offset);
      const base64Chunk = await FileSystem.readAsStringAsync(localUri, {
        encoding: FileSystem.EncodingType.Base64,
        position: offset,
        length,
      });
      const bytes = base64ToUint8Array(base64Chunk);
      const end = offset + bytes.byteLength - 1;

      const patchRes = await fetch(`${this.baseUrl}/api/uploads/${session.id}/chunks`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/octet-stream',
          'Content-Range': `bytes ${offset}-${end}/${info.size}`,
        },
        body: bytes,
      });
      if (!patchRes.ok) {
        const status = await this.request<{ receivedSize: number }>(`/uploads/${session.id}`);
        if (status.receivedSize === offset) {
          throw new Error(`Chunk upload failed (${patchRes.status})`);
        }
        offset = status.receivedSize;
      } else {
        offset = end + 1;
      }
      onProgress?.(Math.min(99, Math.round((offset / info.size) * 100)));
    }

    const uploaded = await this.request<NasFileItem>(`/uploads/${session.id}/finalize`, { method: 'POST' });
    onProgress?.(100);
    return uploaded;
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i += 1) lookup[chars.charCodeAt(i)] = i;
  const clean = base64.replace(/=+$/, '');
  const len = clean.length;
  const out = new Uint8Array(Math.floor((len * 3) / 4));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const a = lookup[clean.charCodeAt(i)];
    const b = lookup[clean.charCodeAt(i + 1)];
    const c = i + 2 < len ? lookup[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < len ? lookup[clean.charCodeAt(i + 3)] : 0;
    out[p++] = (a << 2) | (b >> 4);
    if (i + 2 < len) out[p++] = ((b & 15) << 4) | (c >> 2);
    if (i + 3 < len) out[p++] = ((c & 3) << 6) | d;
  }
  return out;
}

export const mynasClient = new MyNasClient();
