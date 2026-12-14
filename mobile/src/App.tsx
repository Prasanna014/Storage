import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import { HealthSummary, mynasClient, NasFileItem, NasUser, StorageSummary } from './api/mynasClient';
import {
  BackupProgressState,
  BackupSettings,
  checkPhoneFreeUpCandidates,
  freeUpVerifiedPhoneSpace,
  getBackupSettings,
  getBackupSummary,
  runCameraBackup,
  saveBackupSettings,
} from './services/autoBackupService';

type Tab = 'home' | 'files' | 'photos' | 'backup' | 'account';

function fmtBytes(n = 0) {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} TB`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

function parsePairingQr(raw: string): { remoteUrl?: string; lanUrl?: string; deviceCode?: string } | null {
  try {
    if (raw.startsWith('mynas://connect')) {
      const q = raw.split('?')[1] || '';
      const params = new URLSearchParams(q);
      return {
        deviceCode: params.get('device') || undefined,
        lanUrl: params.get('lan') || undefined,
        remoteUrl: params.get('remote') || undefined,
      };
    }
    const parsed = JSON.parse(raw) as { product?: string; remoteUrl?: string; lanUrl?: string; deviceCode?: string };
    if (parsed.product === 'MyNAS') return parsed;
  } catch {
    return null;
  }
  return null;
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<NasUser | null>(null);
  const [tab, setTab] = useState<Tab>('home');

  // Login / Endpoint / QR Scanner state
  const [remoteUrl, setRemoteUrl] = useState('https://nas.yourdomain.com');
  const [lanUrl, setLanUrl] = useState('http://192.168.1.50:3000');
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [authMode, setAuthMode] = useState<'password' | 'otp'>('password');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpHint, setOtpHint] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  // App data & Free Up Space state
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [files, setFiles] = useState<NasFileItem[]>([]);
  const [search, setSearch] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<NasFileItem | null>(null);
  const [phoneFreeUp, setPhoneFreeUp] = useState<{ count: number; bytes: number }>({ count: 0, bytes: 0 });
  const [nasCleanup, setNasCleanup] = useState<{ dupCount: number; dupBytes: number }>({ dupCount: 0, dupBytes: 0 });
  const [driveLock, setDriveLock] = useState<{ enabled: boolean; locked: boolean; driveLabel: string; hasSavedPassword: boolean } | null>(null);
  const [drivePasswordInput, setDrivePasswordInput] = useState('');
  const [saveDrivePassword, setSaveDrivePassword] = useState(true);
  const [driveUnlockError, setDriveUnlockError] = useState('');

  const [backupSettings, setBackupSettings] = useState<BackupSettings>({
    enabled: false,
    wifiOnly: true,
    includeVideos: true,
    backupFolderName: 'Mobile Backup',
  });
  const [backupState, setBackupState] = useState<BackupProgressState>({
    running: false,
    currentFile: null,
    currentPercent: 0,
    completedInRun: 0,
    totalInRun: 0,
    backedUpTotal: 0,
    failedCount: 0,
    lastBackupAt: null,
    lastError: null,
  });

  useEffect(() => {
    (async () => {
      try {
        const init = await mynasClient.init();
        const saved = await mynasClient.getSavedEndpoints();
        if (saved.remoteUrl) setRemoteUrl(saved.remoteUrl);
        if (saved.lanUrl) setLanUrl(saved.lanUrl);
        setBackupSettings(await getBackupSettings());
        const summary = await getBackupSummary();
        setBackupState((prev) => ({ ...prev, ...summary }));

        if (init.hasToken && init.baseUrl) {
          const me = await mynasClient.me();
          setUser(me);
        }
      } catch {
        // Stay on login screen
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (user) void refreshData();
  }, [user]);

  async function refreshData() {
    try {
      const dl = await mynasClient.driveLockStatus().catch(() => null);
      setDriveLock(dl);
      if (dl?.enabled && dl.locked) {
        return;
      }
      const [h, s, f, suggestions, candidates] = await Promise.all([
        mynasClient.health(),
        mynasClient.storage(),
        mynasClient.listFiles(),
        mynasClient.backupCleanupSuggestions().catch(() => null),
        checkPhoneFreeUpCandidates().catch(() => ({ verified: [], totalReclaimableBytes: 0 })),
      ]);
      setHealth(h);
      setStorage(s);
      setFiles(f);
      setPhoneFreeUp({ count: candidates.verified.length, bytes: candidates.totalReclaimableBytes });
      if (suggestions) {
        setNasCleanup({ dupCount: suggestions.duplicateFileCount, dupBytes: suggestions.duplicateReclaimableBytes });
      }
    } catch (err) {
      setHealth(null);
      Alert.alert('NAS unreachable', err instanceof Error ? err.message : 'Check your Home Wi-Fi or Remote HTTPS URL.');
    }
  }

  async function openQrScanner() {
    const perm = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
    if (!perm.granted) {
      Alert.alert('Camera Permission', 'Allow camera access to scan your MyNAS Box QR code.');
      return;
    }
    setShowQrScanner(true);
  }

  function handleBarcodeScanned(data: string) {
    const parsed = parsePairingQr(data);
    if (!parsed) return;
    setShowQrScanner(false);
    if (parsed.remoteUrl) setRemoteUrl(parsed.remoteUrl);
    if (parsed.lanUrl) setLanUrl(parsed.lanUrl);
    Alert.alert('MyNAS Box Paired!', `Connected to ${parsed.deviceCode || 'MyNAS Home'}. Sign in with your family account.`);
  }

  async function handleFreeUpPhoneSpace() {
    Alert.alert(
      'Free Up Phone Storage?',
      `${phoneFreeUp.count} photo(s)/video(s) (${fmtBytes(phoneFreeUp.bytes)}) have been verified byte-for-byte (SHA-256) on your Home NAS HDD. Delete these local copies from your phone now?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Free Up ${fmtBytes(phoneFreeUp.bytes)}`,
          style: 'destructive',
          onPress: async () => {
            try {
              const out = await freeUpVerifiedPhoneSpace();
              Alert.alert('Phone Space Freed!', `Safely removed ${out.deletedCount} backed-up item(s) and freed ${fmtBytes(out.freedBytes)}.`);
              await refreshData();
            } catch (err) {
              Alert.alert('Free Up Space', err instanceof Error ? err.message : 'Could not free space');
            }
          },
        },
      ],
    );
  }

  async function handleCleanNasDuplicates() {
    try {
      const out = await mynasClient.cleanupDuplicates();
      Alert.alert('Duplicates Cleaned', `Moved ${out.movedToTrashCount} duplicate file(s) (${fmtBytes(out.reclaimedBytes)}) to Trash while keeping 1 verified copy.`);
      await refreshData();
    } catch (err) {
      Alert.alert('Cleanup Failed', err instanceof Error ? err.message : 'Could not clean duplicates');
    }
  }

  async function handlePasswordLogin() {
    setAuthError('');
    setBusy(true);
    try {
      await mynasClient.setEndpoints(remoteUrl, lanUrl);
      const signedIn = await mynasClient.login(username.trim(), password);
      setUser(signedIn);
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp() {
    setAuthError('');
    setBusy(true);
    try {
      await mynasClient.setEndpoints(remoteUrl, lanUrl);
      const res = await mynasClient.requestOtp(username.trim());
      setOtpChallengeId(res.challengeId);
      setOtpHint(`OTP sent to ${res.maskedDestination}${res.devCode ? ` (Dev code: ${res.devCode})` : ''}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to request OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp() {
    if (!otpChallengeId) return;
    setAuthError('');
    setBusy(true);
    try {
      const signedIn = await mynasClient.verifyOtp(otpChallengeId, otpCode.trim());
      setUser(signedIn);
      setOtpCode('');
      setOtpChallengeId(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function handlePickAndUpload() {
    const res = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    const picked = res.assets[0];
    setBusy(true);
    try {
      await mynasClient.uploadFileResumable(picked.uri, picked.name, picked.mimeType || 'application/octet-stream');
      Alert.alert('Uploaded', `${picked.name} saved to your MyNAS drive.`);
      await refreshData();
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload file');
    } finally {
      setBusy(false);
    }
  }

  async function toggleBackupSetting<K extends keyof BackupSettings>(key: K, value: BackupSettings[K]) {
    const next = { ...backupSettings, [key]: value };
    setBackupSettings(next);
    await saveBackupSettings(next);
  }

  if (booting) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#1976e9" />
        <Text style={styles.muted}>Connecting to MyNAS...</Text>
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.loginRoot}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={styles.loginScroll}>
          <View style={styles.brandRow}>
            <View style={styles.brandBadge}><Text style={styles.brandBadgeTxt}>M</Text></View>
            <View>
              <Text style={styles.brandTitle}>MyNAS</Text>
              <Text style={styles.brandSub}>Your Private Cloud</Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>60-Second Box Setup</Text>
            <TouchableOpacity style={styles.qrBtn} onPress={openQrScanner}>
              <Text style={styles.qrBtnTxt}>📷 Scan MyNAS Box QR Code</Text>
            </TouchableOpacity>
            <Text style={styles.muted}>Or enter your endpoints manually:</Text>

            <Text style={styles.label}>Remote HTTPS URL (Works anywhere)</Text>
            <TextInput style={styles.input} value={remoteUrl} onChangeText={setRemoteUrl} autoCapitalize="none" placeholder="https://home.yourdomain.com" />
            <Text style={styles.label}>Home LAN URL (Optional fast Wi-Fi)</Text>
            <TextInput style={styles.input} value={lanUrl} onChangeText={setLanUrl} autoCapitalize="none" placeholder="http://192.168.1.50:3000" />

            <View style={styles.modeRow}>
              <TouchableOpacity style={[styles.modeBtn, authMode === 'password' && styles.modeBtnActive]} onPress={() => setAuthMode('password')}>
                <Text style={[styles.modeBtnTxt, authMode === 'password' && styles.modeBtnTxtActive]}>Password</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modeBtn, authMode === 'otp' && styles.modeBtnActive]} onPress={() => setAuthMode('otp')}>
                <Text style={[styles.modeBtnTxt, authMode === 'otp' && styles.modeBtnTxtActive]}>Email / Phone OTP</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Username, email, or phone</Text>
            <TextInput style={styles.input} value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="e.g. ui-admin or mother@example.com" />

            {authMode === 'password' ? (
              <>
                <Text style={styles.label}>Password</Text>
                <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="Enter password" />
                <TouchableOpacity style={styles.primaryBtn} onPress={handlePasswordLogin} disabled={busy}>
                  <Text style={styles.primaryBtnTxt}>{busy ? 'Signing in...' : 'Sign In'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleSendOtp} disabled={busy}>
                  <Text style={styles.secondaryBtnTxt}>Send 6-digit OTP</Text>
                </TouchableOpacity>
                {otpChallengeId && (
                  <>
                    <Text style={styles.hintBox}>{otpHint}</Text>
                    <Text style={styles.label}>6-digit code</Text>
                    <TextInput style={styles.input} value={otpCode} onChangeText={setOtpCode} keyboardType="number-pad" maxLength={6} placeholder="000000" />
                    <TouchableOpacity style={styles.primaryBtn} onPress={handleVerifyOtp} disabled={busy}>
                      <Text style={styles.primaryBtnTxt}>Verify &amp; Sign In</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}

            {!!authError && <Text style={styles.errorText}>{authError}</Text>}
          </View>
        </ScrollView>

        <Modal visible={showQrScanner} animationType="slide">
          <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
            <CameraView
              style={{ flex: 1 }}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => handleBarcodeScanned(data)}
            />
            <TouchableOpacity style={[styles.primaryBtn, { margin: 16 }]} onPress={() => setShowQrScanner(false)}>
              <Text style={styles.primaryBtnTxt}>Cancel QR Scan</Text>
            </TouchableOpacity>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    );
  }

  const photos = files.filter((f) => f.type === 'image' && !f.isFolder);
  const videos = files.filter((f) => f.type === 'video' && !f.isFolder);
  const docs = files.filter((f) => f.type === 'document' && !f.isFolder);
  const filteredFiles = files.filter((f) => !search.trim() || f.name.toLowerCase().includes(search.trim().toLowerCase()));
  const usedPct = storage?.totalBytes ? Math.min(100, Math.round((storage.usedBytes / storage.totalBytes) * 100)) : 0;

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>MyNAS</Text>
          <Text style={styles.headerSub}>{health ? `${health.deviceName} · Online` : 'NAS Offline'}</Text>
        </View>
        <TouchableOpacity style={styles.smallBtn} onPress={refreshData}>
          <Text style={styles.smallBtnTxt}>↻ Refresh</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        {tab === 'home' && (
          <ScrollView contentContainerStyle={styles.scrollPad}>
            {/* Free Up Phone Space & Already Backed Up Dashboard Suggestion Card */}
            {(phoneFreeUp.count > 0 || nasCleanup.dupCount > 0) && (
              <View style={[styles.card, styles.cleanupCard]}>
                <Text style={styles.sectionTitle}>✨ Already Backed Up — Free Up Space</Text>
                {phoneFreeUp.count > 0 && (
                  <>
                    <Text style={styles.muted}>
                      {phoneFreeUp.count} photo(s)/video(s) ({fmtBytes(phoneFreeUp.bytes)}) are SHA-256 verified on your Home NAS. Safe to remove local phone copies!
                    </Text>
                    <TouchableOpacity style={styles.primaryBtn} onPress={handleFreeUpPhoneSpace}>
                      <Text style={styles.primaryBtnTxt}>Free Up {fmtBytes(phoneFreeUp.bytes)} from Phone</Text>
                    </TouchableOpacity>
                  </>
                )}
                {nasCleanup.dupCount > 0 && (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={handleCleanNasDuplicates}>
                    <Text style={styles.secondaryBtnTxt}>
                      Clean {nasCleanup.dupCount} Duplicate(s) on NAS ({fmtBytes(nasCleanup.dupBytes)})
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Home NAS Storage</Text>
              <Text style={styles.bigMetric}>{fmtBytes(storage?.usedBytes)} <Text style={styles.muted}>of {fmtBytes(storage?.totalBytes)}</Text></Text>
              <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${usedPct}%` }]} /></View>
              <Text style={styles.muted}>{usedPct}% used · {fmtBytes(storage?.availableBytes)} available</Text>
            </View>

            <View style={styles.gridRow}>
              <TouchableOpacity style={styles.statBox} onPress={() => setTab('photos')}><Text style={styles.statVal}>{photos.length}</Text><Text style={styles.muted}>Photos</Text></TouchableOpacity>
              <TouchableOpacity style={styles.statBox} onPress={() => setTab('files')}><Text style={styles.statVal}>{videos.length}</Text><Text style={styles.muted}>Videos</Text></TouchableOpacity>
              <TouchableOpacity style={styles.statBox} onPress={() => setTab('files')}><Text style={styles.statVal}>{docs.length}</Text><Text style={styles.muted}>Docs</Text></TouchableOpacity>
            </View>

            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.sectionTitle}>Automatic Phone Backup</Text>
                <Text style={[styles.badge, backupSettings.enabled ? styles.badgeOk : styles.badgeMuted]}>
                  {backupSettings.enabled ? 'Active' : 'Paused'}
                </Text>
              </View>
              <Text style={styles.muted}>{backupState.backedUpTotal} items backed up · {backupState.failedCount} failed</Text>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setTab('backup')}>
                <Text style={styles.secondaryBtnTxt}>Manage Backup &amp; Free Up Space →</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Recent Files</Text>
              {files.slice(0, 6).map((f) => (
                <View key={f.id} style={styles.fileRow}>
                  <Text style={styles.fileName} numberOfLines={1}>{f.isFolder ? '📁 ' : ''}{f.name}</Text>
                  <Text style={styles.muted}>{f.isFolder ? 'Folder' : fmtBytes(f.size)}</Text>
                </View>
              ))}
              {!files.length && <Text style={styles.muted}>No files uploaded yet.</Text>}
            </View>
          </ScrollView>
        )}

        {tab === 'files' && (
          <View style={styles.flex1}>
            <View style={styles.toolbar}>
              <TextInput style={[styles.input, styles.flex1, { marginBottom: 0 }]} value={search} onChangeText={setSearch} placeholder="Search your files..." />
              <TouchableOpacity style={styles.primaryBtnSm} onPress={handlePickAndUpload} disabled={busy}>
                <Text style={styles.primaryBtnTxt}>+ Upload</Text>
              </TouchableOpacity>
            </View>
            <FlatList
              data={filteredFiles}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.scrollPad}
              renderItem={({ item }) => (
                <View style={styles.fileCardRow}>
                  <View style={styles.flex1}>
                    <Text style={styles.fileName} numberOfLines={1}>{item.isFolder ? '📁 ' : ''}{item.name}</Text>
                    <Text style={styles.muted}>{item.isFolder ? 'Folder' : `${item.type} · ${fmtBytes(item.size)}`}</Text>
                  </View>
                </View>
              )}
              ListEmptyComponent={<Text style={[styles.muted, { textAlign: 'center', marginTop: 40 }]}>No matching files.</Text>}
            />
          </View>
        )}

        {tab === 'photos' && (
          <FlatList
            data={photos}
            numColumns={3}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.scrollPad}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.photoTile} onPress={() => setLightboxPhoto(item)}>
                <Image
                  source={{
                    uri: `${mynasClient.getActiveBaseUrl()}/api/files/${item.id}/thumbnail`,
                    headers: { Authorization: `Bearer ${mynasClient.getAccessToken()}` },
                  }}
                  style={styles.photoImg}
                />
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={[styles.muted, { textAlign: 'center', marginTop: 40 }]}>No photos on NAS yet. Enable Backup to sync your camera roll.</Text>}
          />
        )}

        {tab === 'backup' && (
          <ScrollView contentContainerStyle={styles.scrollPad}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Automatic Photo &amp; Video Backup</Text>
              <Text style={styles.muted}>Photos and videos are backed up directly to human-readable folders on your Home NAS HDD with SHA-256 checksum verification.</Text>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Enable Automatic Backup</Text>
                <Switch value={backupSettings.enabled} onValueChange={(v) => void toggleBackupSetting('enabled', v)} trackColor={{ true: '#1976e9' }} />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Wi-Fi Only (save mobile data)</Text>
                <Switch value={backupSettings.wifiOnly} onValueChange={(v) => void toggleBackupSetting('wifiOnly', v)} trackColor={{ true: '#1976e9' }} />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Include Videos</Text>
                <Switch value={backupSettings.includeVideos} onValueChange={(v) => void toggleBackupSetting('includeVideos', v)} trackColor={{ true: '#1976e9' }} />
              </View>

              {backupState.running && (
                <View style={{ marginTop: 8 }}>
                  <Text style={styles.label}>Uploading: {backupState.currentFile || 'Scanning...'} ({backupState.currentPercent}%)</Text>
                  <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${backupState.currentPercent}%` }]} /></View>
                  <Text style={styles.muted}>{backupState.completedInRun} of {backupState.totalInRun} completed</Text>
                </View>
              )}

              {!!backupState.lastError && <Text style={styles.errorText}>{backupState.lastError}</Text>}

              <TouchableOpacity
                style={styles.primaryBtn}
                disabled={backupState.running}
                onPress={() => void runCameraBackup(setBackupState, false).then(() => refreshData())}
              >
                <Text style={styles.primaryBtnTxt}>{backupState.running ? 'Backing up...' : 'Back Up Camera Roll Now'}</Text>
              </TouchableOpacity>

              {phoneFreeUp.count > 0 && (
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleFreeUpPhoneSpace}>
                  <Text style={styles.secondaryBtnTxt}>✨ Free Up {fmtBytes(phoneFreeUp.bytes)} of Verified Phone Copies</Text>
                </TouchableOpacity>
              )}

              {backupState.failedCount > 0 && (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  disabled={backupState.running}
                  onPress={() => void runCameraBackup(setBackupState, true).then(() => refreshData())}
                >
                  <Text style={styles.secondaryBtnTxt}>Retry {backupState.failedCount} Failed Item(s)</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        )}

        {tab === 'account' && (
          <ScrollView contentContainerStyle={styles.scrollPad}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{user.displayName}</Text>
              <Text style={styles.muted}>@{user.username} · {user.role.replace('_', ' ')}</Text>
              <Text style={styles.label}>Active Server Endpoint</Text>
              <Text style={styles.codeTxt}>{mynasClient.getActiveBaseUrl()}</Text>
              <TouchableOpacity style={styles.dangerBtn} onPress={async () => { await mynasClient.logout(); setUser(null); }}>
                <Text style={styles.dangerBtnTxt}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}
      </View>

      {/* Fullscreen Photo Lightbox */}
      <Modal visible={Boolean(driveLock?.enabled && driveLock.locked)} transparent animationType="slide">
        <SafeAreaView style={styles.lightboxRoot}>
          <View style={[styles.card, { margin: 20 }]}>
            <Text style={styles.sectionTitle}>🔒 Unlock {driveLock?.driveLabel || 'Seagate HDD'}</Text>
            <Text style={styles.muted}>Enter your storage drive password to access files and backups.</Text>
            {driveLock?.hasSavedPassword && (
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={async () => {
                  setDriveUnlockError('');
                  try {
                    await mynasClient.unlockDrive({ useSaved: true });
                    await refreshData();
                  } catch (err) {
                    setDriveUnlockError(err instanceof Error ? err.message : 'Unlock failed');
                  }
                }}
              >
                <Text style={styles.secondaryBtnTxt}>🔑 Unlock Using Saved Vault Password</Text>
              </TouchableOpacity>
            )}
            <TextInput
              style={styles.input}
              value={drivePasswordInput}
              onChangeText={setDrivePasswordInput}
              secureTextEntry
              placeholder="Enter drive password"
            />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Save password in MyNAS Vault</Text>
              <Switch value={saveDrivePassword} onValueChange={setSaveDrivePassword} trackColor={{ true: '#1976e9' }} />
            </View>
            {!!driveUnlockError && <Text style={styles.errorText}>{driveUnlockError}</Text>}
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={async () => {
                setDriveUnlockError('');
                try {
                  await mynasClient.unlockDrive({ password: drivePasswordInput, savePassword: saveDrivePassword });
                  setDrivePasswordInput('');
                  await refreshData();
                } catch (err) {
                  setDriveUnlockError(err instanceof Error ? err.message : 'Incorrect drive password');
                }
              }}
            >
              <Text style={styles.primaryBtnTxt}>Unlock Storage Drive</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={Boolean(lightboxPhoto)} transparent animationType="fade" onRequestClose={() => setLightboxPhoto(null)}>
        <SafeAreaView style={styles.lightboxRoot}>
          <View style={styles.lightboxHead}>
            <Text style={styles.lightboxTitle} numberOfLines={1}>{lightboxPhoto?.name}</Text>
            <TouchableOpacity onPress={() => setLightboxPhoto(null)}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Close ×</Text>
            </TouchableOpacity>
          </View>
          {lightboxPhoto && (
            <Image
              source={{
                uri: `${mynasClient.getActiveBaseUrl()}/api/files/${lightboxPhoto.id}/preview`,
                headers: { Authorization: `Bearer ${mynasClient.getAccessToken()}` },
              }}
              style={styles.lightboxImg}
              resizeMode="contain"
            />
          )}
        </SafeAreaView>
      </Modal>

      <View style={styles.bottomNav}>
        {(['home', 'files', 'photos', 'backup', 'account'] as Tab[]).map((item) => (
          <TouchableOpacity key={item} style={styles.navItem} onPress={() => setTab(item)}>
            <Text style={[styles.navTxt, tab === item && styles.navTxtActive]}>
              {item === 'home' ? 'Home' : item === 'files' ? 'Files' : item === 'photos' ? 'Photos' : item === 'backup' ? 'Backup' : 'Account'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f8fc' },
  flex1: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#f5f8fc' },
  loginRoot: { flex: 1, backgroundColor: '#144272' },
  loginScroll: { padding: 20, gap: 18 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  brandBadge: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#1976e9', alignItems: 'center', justifyContent: 'center' },
  brandBadgeTxt: { color: '#fff', fontSize: 22, fontWeight: '900' },
  brandTitle: { color: '#fff', fontSize: 24, fontWeight: '800' },
  brandSub: { color: '#cfe4ff', fontSize: 13 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e4ecf5' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#162235' },
  headerSub: { fontSize: 12, color: '#129a60', fontWeight: '600' },
  body: { flex: 1 },
  scrollPad: { padding: 14, gap: 12 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#e4ecf5', gap: 10 },
  cleanupCard: { borderColor: '#a8cdfa', backgroundColor: '#f4f9ff' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#162235' },
  bigMetric: { fontSize: 22, fontWeight: '800', color: '#162235' },
  label: { fontSize: 12, fontWeight: '600', color: '#3b4a62', marginTop: 4 },
  muted: { fontSize: 12, color: '#6e7d94' },
  input: { borderWidth: 1, borderColor: '#d4deea', borderRadius: 10, padding: 11, backgroundColor: '#fff', color: '#162235' },
  qrBtn: { backgroundColor: '#162235', borderRadius: 10, padding: 13, alignItems: 'center' },
  qrBtnTxt: { color: '#fff', fontWeight: '700', fontSize: 14 },
  primaryBtn: { backgroundColor: '#1976e9', borderRadius: 10, padding: 13, alignItems: 'center', marginTop: 4 },
  primaryBtnSm: { backgroundColor: '#1976e9', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, alignItems: 'center' },
  primaryBtnTxt: { color: '#fff', fontWeight: '700', fontSize: 14 },
  secondaryBtn: { backgroundColor: '#ebf4ff', borderRadius: 10, padding: 12, alignItems: 'center' },
  secondaryBtnTxt: { color: '#1976e9', fontWeight: '700', fontSize: 13 },
  dangerBtn: { backgroundColor: '#ffedf0', borderRadius: 10, padding: 12, alignItems: 'center', marginTop: 8 },
  dangerBtnTxt: { color: '#dc3a52', fontWeight: '700' },
  smallBtn: { backgroundColor: '#f2f6fb', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  smallBtnTxt: { color: '#3b4a62', fontWeight: '600', fontSize: 12 },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  modeBtn: { flex: 1, padding: 9, borderRadius: 8, backgroundColor: '#f2f6fb', alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#ebf4ff', borderWidth: 1, borderColor: '#1976e9' },
  modeBtnTxt: { color: '#6e7d94', fontWeight: '600', fontSize: 12 },
  modeBtnTxtActive: { color: '#1976e9' },
  hintBox: { backgroundColor: '#ebf4ff', color: '#114c99', padding: 10, borderRadius: 8, fontSize: 12 },
  errorText: { color: '#dc3a52', fontSize: 12, fontWeight: '600' },
  progressTrack: { height: 8, borderRadius: 99, backgroundColor: '#e4ecf5', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#1976e9' },
  gridRow: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e4ecf5', alignItems: 'center' },
  statVal: { fontSize: 20, fontWeight: '800', color: '#162235' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, fontSize: 11, fontWeight: '700' },
  badgeOk: { backgroundColor: '#e6f9f0', color: '#129a60' },
  badgeMuted: { backgroundColor: '#edf2f7', color: '#6e7d94' },
  fileRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#f0f4f9' },
  fileCardRow: { backgroundColor: '#fff', padding: 14, borderRadius: 10, marginBottom: 8, borderWidth: 1, borderColor: '#e4ecf5', flexDirection: 'row', alignItems: 'center' },
  fileName: { fontSize: 14, fontWeight: '600', color: '#162235', flex: 1, marginRight: 8 },
  toolbar: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e4ecf5' },
  photoTile: { flex: 1 / 3, aspectRatio: 1, padding: 3 },
  photoImg: { flex: 1, borderRadius: 8, backgroundColor: '#e4ecf5' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  switchLabel: { fontSize: 14, color: '#162235', fontWeight: '500' },
  codeTxt: { fontFamily: 'monospace', fontSize: 12, backgroundColor: '#f2f6fb', padding: 10, borderRadius: 8, color: '#162235' },
  lightboxRoot: { flex: 1, backgroundColor: 'rgba(6, 12, 24, 0.96)' },
  lightboxHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  lightboxTitle: { color: '#fff', fontSize: 15, fontWeight: '700', flex: 1, marginRight: 12 },
  lightboxImg: { flex: 1, width: '100%' },
  bottomNav: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e4ecf5', paddingVertical: 10 },
  navItem: { flex: 1, alignItems: 'center' },
  navTxt: { fontSize: 12, fontWeight: '600', color: '#6e7d94' },
  navTxtActive: { color: '#1976e9', fontWeight: '800' },
});
