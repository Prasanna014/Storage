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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  BackupReadiness,
  FamilyAlbumItem,
  GuardianDevice,
  GuardianNotification,
  GuardianOverview,
  HealthSummary,
  mynasClient,
  NasFileItem,
  NasUser,
  StorageSummary,
} from './api/mynasClient';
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
import { backupPhoneContactsToNas, restoreContactsToNewPhone } from './services/contactsBackupService';

type Tab = 'home' | 'files' | 'photos' | 'backup' | 'guardian' | 'account';

function fmtBytes(n = 0) {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} TB`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

function fmtGalleryDay(dateIso: string) {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - itemStart) / 86400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function parsePairingQr(raw: string): {
  remoteUrl?: string;
  lanUrl?: string;
  deviceCode?: string;
  claimCode?: string;
  setupHotspotSsid?: string;
  setupHotspotPassword?: string;
} | null {
  try {
    if (raw.startsWith('mynas://connect') || raw.startsWith('mynas://setup')) {
      const q = raw.split('?')[1] || '';
      const params = new URLSearchParams(q);
      return {
        deviceCode: params.get('device') || undefined,
        lanUrl: params.get('lan') || undefined,
        remoteUrl: params.get('remote') || undefined,
        claimCode: params.get('claim') || undefined,
        setupHotspotSsid: params.get('setupSsid') || undefined,
        setupHotspotPassword: params.get('setupPass') || undefined,
      };
    }
    const parsed = JSON.parse(raw) as {
      product?: string;
      remoteUrl?: string;
      lanUrl?: string;
      deviceCode?: string;
      claimCode?: string;
      setupHotspotSsid?: string;
      setupHotspotPassword?: string;
    };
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

  // App data, Dark Mode, Contacts, Family Album & Free Up Space state
  const [darkMode, setDarkMode] = useState(false);
  const [keepAwakeSync, setKeepAwakeSync] = useState(true);
  const [health, setHealth] = useState<HealthSummary | null>(null);
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [files, setFiles] = useState<NasFileItem[]>([]);
  const [familyAlbum, setFamilyAlbum] = useState<FamilyAlbumItem[]>([]);
  const [readiness, setReadiness] = useState<BackupReadiness | null>(null);
  const [guardianOverview, setGuardianOverview] = useState<GuardianOverview | null>(null);
  const [guardianDevices, setGuardianDevices] = useState<GuardianDevice[]>([]);
  const [guardianNotifs, setGuardianNotifs] = useState<GuardianNotification[]>([]);
  const [contactsBusy, setContactsBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [homeGalleryFilter, setHomeGalleryFilter] = useState<'all' | 'photos' | 'videos' | 'family'>('all');
  const [lightboxPhoto, setLightboxPhoto] = useState<NasFileItem | null>(null);
  const [phoneFreeUp, setPhoneFreeUp] = useState<{ count: number; bytes: number }>({ count: 0, bytes: 0 });
  const [nasCleanup, setNasCleanup] = useState<{ dupCount: number; dupBytes: number }>({ dupCount: 0, dupBytes: 0 });
  const [driveLock, setDriveLock] = useState<{ enabled: boolean; locked: boolean; driveLabel: string; hasSavedPassword: boolean } | null>(null);
  const [drivePasswordInput, setDrivePasswordInput] = useState('');
  const [saveDrivePassword, setSaveDrivePassword] = useState(true);
  const [driveUnlockError, setDriveUnlockError] = useState('');

  // Plug-and-Play Box Wi-Fi Provisioning & Admin Wi-Fi Switcher state
  const [showWifiModal, setShowWifiModal] = useState(false);
  const [wifiModalMode, setWifiModalMode] = useState<'setup' | 'admin'>('admin');
  const [boxClaimCode, setBoxClaimCode] = useState('');
  const [boxSetupSsid, setBoxSetupSsid] = useState('');
  const [wifiNetworks, setWifiNetworks] = useState<Array<{ ssid: string; signal: number; security: string; inUse: boolean }>>([]);
  const [targetWifiSsid, setTargetWifiSsid] = useState('');
  const [targetWifiPass, setTargetWifiPass] = useState('');
  const [wifiBusy, setWifiBusy] = useState(false);
  const [wifiMsg, setWifiMsg] = useState('');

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
        const savedDark = await AsyncStorage.getItem('mynas_dark_mode');
        if (savedDark === 'true') setDarkMode(true);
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
      const isGuest = user?.role === 'TEMPORARY_USER';
      const isAdmin = user?.role === 'ADMIN';
      const [h, s, f, suggestions, candidates, readyInfo, famItems, gdOv, gdDevs, gdNotifs] = await Promise.all([
        mynasClient.health(),
        mynasClient.storage(),
        mynasClient.listFiles(),
        isGuest ? Promise.resolve(null) : mynasClient.backupCleanupSuggestions().catch(() => null),
        isGuest ? Promise.resolve({ verified: [], totalReclaimableBytes: 0 }) : checkPhoneFreeUpCandidates().catch(() => ({ verified: [], totalReclaimableBytes: 0 })),
        isGuest ? Promise.resolve(null) : mynasClient.backupReadiness().catch(() => null),
        isGuest ? Promise.resolve([]) : mynasClient.familyAlbumList().catch(() => []),
        isAdmin ? mynasClient.guardianOverview().catch(() => null) : Promise.resolve(null),
        isAdmin ? mynasClient.guardianDevices().catch(() => []) : Promise.resolve([]),
        isAdmin ? mynasClient.guardianNotifications().catch(() => []) : Promise.resolve([]),
      ]);
      setHealth(h);
      setStorage(s);
      setFiles(f);
      setReadiness(readyInfo);
      setFamilyAlbum(famItems);
      setGuardianOverview(gdOv);
      setGuardianDevices(gdDevs);
      setGuardianNotifs(gdNotifs);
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
    if (parsed.claimCode) setBoxClaimCode(parsed.claimCode);
    if (parsed.setupHotspotSsid) setBoxSetupSsid(parsed.setupHotspotSsid);
    if (parsed.setupHotspotSsid && parsed.claimCode) {
      Alert.alert(
        `New MyNAS Box (${parsed.deviceCode || 'MyNAS'})`,
        `1. Join your box's private Wi-Fi "${parsed.setupHotspotSsid}"${parsed.setupHotspotPassword ? ` (password: ${parsed.setupHotspotPassword})` : ''} in phone Wi-Fi settings.\n2. Tap "Configure Box Wi-Fi" below to connect your box to Home Wi-Fi!`,
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Configure Box Wi-Fi', onPress: () => { setWifiModalMode('setup'); setWifiMsg(''); setShowWifiModal(true); } },
        ],
      );
      return;
    }
    Alert.alert('MyNAS Box Paired!', `Connected to ${parsed.deviceCode || 'MyNAS Home'}. Sign in with your family account.`);
  }

  async function handleScanBoxWifi() {
    setWifiBusy(true);
    setWifiMsg('Scanning nearby Wi-Fi networks...');
    try {
      const nets = wifiModalMode === 'setup'
        ? await mynasClient.wifiSetupScanDirect('http://10.42.0.1:3000', boxClaimCode.trim() || undefined)
        : await mynasClient.wifiScan();
      setWifiNetworks(nets);
      setWifiMsg(nets.length ? `Found ${nets.length} Wi-Fi network(s). Tap one to select.` : 'No networks returned — enter your Wi-Fi name manually.');
    } catch (err) {
      setWifiMsg(err instanceof Error ? err.message : 'Wi-Fi scan failed');
    } finally {
      setWifiBusy(false);
    }
  }

  async function handleConnectBoxWifi() {
    const ssid = targetWifiSsid.trim();
    if (!ssid) { setWifiMsg('Select or type a Wi-Fi name first.'); return; }
    setWifiBusy(true);
    setWifiMsg(`Connecting MyNAS box to "${ssid}"...`);
    try {
      const out = wifiModalMode === 'setup'
        ? await mynasClient.wifiSetupConnectDirect('http://10.42.0.1:3000', ssid, targetWifiPass, boxClaimCode.trim() || undefined)
        : await mynasClient.wifiConnect(ssid, targetWifiPass);
      setTargetWifiPass('');
      setShowWifiModal(false);
      Alert.alert('Box Connected to Wi-Fi!', out.message || `Your MyNAS box is now connecting to "${ssid}". Reconnect your phone to Home Wi-Fi.`);
    } catch (err) {
      setWifiMsg(err instanceof Error ? err.message : 'Wi-Fi connection failed');
    } finally {
      setWifiBusy(false);
    }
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

  async function toggleDarkMode() {
    const next = !darkMode;
    setDarkMode(next);
    await AsyncStorage.setItem('mynas_dark_mode', String(next));
  }

  async function handleRunTurboCameraBackup(retryFailed = false) {
    if (keepAwakeSync) {
      await activateKeepAwakeAsync('mynas-backup').catch(() => {});
    }
    try {
      await runCameraBackup(setBackupState, retryFailed);
      await refreshData();
    } finally {
      deactivateKeepAwake('mynas-backup');
    }
  }

  async function handleBackupContacts() {
    setContactsBusy(true);
    try {
      const res = await backupPhoneContactsToNas();
      Alert.alert(
        'Contacts Backed Up ✓',
        `Saved ${res.totalContacts} recallable contact(s) privately to your Home MyNAS drive. You can restore them to any new iPhone or Android in 1 tap.`,
      );
      await refreshData();
    } catch (err) {
      Alert.alert('Contacts Backup', err instanceof Error ? err.message : 'Could not back up contacts');
    } finally {
      setContactsBusy(false);
    }
  }

  async function handleRestoreContacts() {
    Alert.alert(
      'Restore Contacts to This Phone?',
      'MyNAS will safely import your backed-up contacts into this phone’s native Contacts app while skipping duplicates already on this phone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore Contacts',
          onPress: async () => {
            setContactsBusy(true);
            try {
              const out = await restoreContactsToNewPhone();
              Alert.alert(
                'Contacts Restored ✓',
                `Added ${out.restoredCount} contact(s) to this phone (${out.skippedExisting} already present were skipped).`,
              );
            } catch (err) {
              Alert.alert('Contacts Restore', err instanceof Error ? err.message : 'Could not restore contacts');
            } finally {
              setContactsBusy(false);
            }
          },
        },
      ],
    );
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
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => { setWifiModalMode('setup'); setWifiMsg(''); setShowWifiModal(true); }}
            >
              <Text style={styles.secondaryBtnTxt}>📶 Connect New Box to Home Wi-Fi (10.42.0.1)</Text>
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

        <Modal visible={showWifiModal} animationType="slide" transparent>
          <SafeAreaView style={styles.lightboxRoot}>
            <ScrollView contentContainerStyle={{ padding: 18 }}>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>📶 Connect MyNAS Box to Home Wi-Fi</Text>
                <Text style={styles.muted}>
                  First join your box's private setup hotspot ({boxSetupSsid || 'MyNAS-Setup-XXXX'}) in phone Wi-Fi settings, then scan &amp; pick your Home Wi-Fi below.
                </Text>
                <Text style={styles.label}>Box Sticker Claim PIN</Text>
                <TextInput style={styles.input} value={boxClaimCode} onChangeText={setBoxClaimCode} autoCapitalize="characters" placeholder="8-char PIN from box sticker" />
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleScanBoxWifi} disabled={wifiBusy}>
                  <Text style={styles.secondaryBtnTxt}>{wifiBusy ? 'Scanning...' : '🔍 Scan Nearby Home Wi-Fi'}</Text>
                </TouchableOpacity>
                {wifiNetworks.map((n) => (
                  <TouchableOpacity key={n.ssid} style={styles.fileRow} onPress={() => setTargetWifiSsid(n.ssid)}>
                    <Text style={styles.fileName}>📶 {n.ssid}</Text>
                    <Text style={styles.muted}>{n.signal}% · {n.security}</Text>
                  </TouchableOpacity>
                ))}
                <Text style={styles.label}>Home Wi-Fi Name (SSID)</Text>
                <TextInput style={styles.input} value={targetWifiSsid} onChangeText={setTargetWifiSsid} placeholder="e.g. JioFiber_5G" />
                <Text style={styles.label}>Home Wi-Fi Password</Text>
                <TextInput style={styles.input} value={targetWifiPass} onChangeText={setTargetWifiPass} secureTextEntry placeholder="Wi-Fi password" />
                {!!wifiMsg && <Text style={styles.hintBox}>{wifiMsg}</Text>}
                <TouchableOpacity style={styles.primaryBtn} onPress={handleConnectBoxWifi} disabled={wifiBusy}>
                  <Text style={styles.primaryBtnTxt}>{wifiBusy ? 'Connecting...' : 'Connect Box to Wi-Fi'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.dangerBtn} onPress={() => setShowWifiModal(false)}>
                  <Text style={styles.dangerBtnTxt}>Close</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </SafeAreaView>
        </Modal>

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

  const isGuest = user.role === 'TEMPORARY_USER';
  const photos = files.filter((f) => f.type === 'image' && !f.isFolder);
  const videos = files.filter((f) => f.type === 'video' && !f.isFolder);
  const galleryMedia = homeGalleryFilter === 'family'
    ? [...familyAlbum].sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)))
    : [...files]
        .filter((f) => !f.isFolder && (homeGalleryFilter === 'photos' ? f.type === 'image' : homeGalleryFilter === 'videos' ? f.type === 'video' : (f.type === 'image' || f.type === 'video')))
        .sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)));
  const galleryGroups: Array<{ label: string; items: NasFileItem[] }> = [];
  for (const item of galleryMedia) {
    const label = fmtGalleryDay(item.modifiedAt);
    const last = galleryGroups[galleryGroups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else galleryGroups.push({ label, items: [item] });
  }
  const filteredFiles = files.filter((f) => !search.trim() || f.name.toLowerCase().includes(search.trim().toLowerCase()));
  const usedPct = storage?.totalBytes ? Math.min(100, Math.round((storage.usedBytes / storage.totalBytes) * 100)) : 0;

  const bgRoot = darkMode ? '#0b1220' : '#f5f8fc';
  const bgSurface = darkMode ? '#131d31' : '#ffffff';
  const borderCol = darkMode ? '#22314d' : '#e4ecf5';
  const inkCol = darkMode ? '#eef4ff' : '#162235';
  const mutedCol = darkMode ? '#93a5c4' : '#6e7d94';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: bgRoot }]}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <View style={[styles.header, { backgroundColor: bgSurface, borderBottomColor: borderCol }]}>
        <View>
          <Text style={[styles.headerTitle, { color: inkCol }]}>{isGuest ? 'MyNAS Shared' : 'MyNAS Photos'}</Text>
          <Text style={styles.headerSub}>
            {backupState.running
              ? `↻ Backing up ${backupState.completedInRun}/${backupState.totalInRun} (${backupState.currentPercent}%)`
              : health
                ? `☁ ${health.deviceName} · ${isGuest ? 'Guest Access' : backupSettings.enabled ? 'Auto-Backup On' : 'Online'}`
                : 'NAS Offline'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity style={[styles.smallBtn, darkMode && { backgroundColor: '#1e2c45' }]} onPress={() => void toggleDarkMode()}>
            <Text style={[styles.smallBtnTxt, { color: inkCol }]}>{darkMode ? '☀' : '🌙'}</Text>
          </TouchableOpacity>
          {!isGuest && (
            <TouchableOpacity
              style={[styles.smallBtn, darkMode && { backgroundColor: '#1e2c45' }]}
              onPress={() => void handleRunTurboCameraBackup(false)}
              disabled={backupState.running}
            >
              <Text style={[styles.smallBtnTxt, { color: inkCol }]}>{backupState.running ? 'Syncing...' : '☁ Back Up'}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[styles.smallBtn, darkMode && { backgroundColor: '#1e2c45' }]} onPress={refreshData}>
            <Text style={[styles.smallBtnTxt, { color: inkCol }]}>↻</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.body}>
        {tab === 'home' && (
          <ScrollView contentContainerStyle={styles.gpScroll}>
            {isGuest && (
              <View style={styles.guestCard}>
                <Text style={styles.guestTitle}>👋 Shared With You — {user.displayName}</Text>
                <Text style={styles.guestSub}>
                  {user.expiresAt ? `⏳ Access valid until ${new Date(user.expiresAt).toLocaleString()}` : 'Temporary Shared Album Access'}
                </Text>
              </View>
            )}

            {/* Google Photos–style Live Auto-Backup Bar */}
            {!isGuest && backupState.running && (
              <View style={styles.gpBackupStrip}>
                <View style={styles.rowBetween}>
                  <Text style={styles.gpBackupTxt}>↻ Backing up: {backupState.currentFile || 'Scanning camera roll...'}</Text>
                  <Text style={styles.gpBackupPct}>{backupState.currentPercent}%</Text>
                </View>
                <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${backupState.currentPercent}%` }]} /></View>
              </View>
            )}

            {/* Compact Horizontal Smart Suggestions Strip */}
            {!isGuest && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gpChipsScroll}>
                {readiness && (
                  <TouchableOpacity style={[styles.gpSugChip, readiness.ready ? styles.gpSugChipGreen : styles.gpSugChipBlue]} onPress={() => setTab('backup')}>
                    <Text style={styles.gpSugChipTxt}>
                      {readiness.ready ? '🛡 Phone Upgrade Ready ✓' : `🛡 Readiness ${readiness.scorePercent}% · ${readiness.contactsCount} contacts`}
                    </Text>
                  </TouchableOpacity>
                )}
                {phoneFreeUp.count > 0 && (
                  <TouchableOpacity style={[styles.gpSugChip, styles.gpSugChipBlue]} onPress={handleFreeUpPhoneSpace}>
                    <Text style={styles.gpSugChipTxt}>✨ Free up {fmtBytes(phoneFreeUp.bytes)} ({phoneFreeUp.count} backed up)</Text>
                  </TouchableOpacity>
                )}
                {nasCleanup.dupCount > 0 && (
                  <TouchableOpacity style={[styles.gpSugChip, styles.gpSugChipWarn]} onPress={handleCleanNasDuplicates}>
                    <Text style={styles.gpSugChipTxt}>❐ Clean {nasCleanup.dupCount} duplicate(s) · {fmtBytes(nasCleanup.dupBytes)}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.gpSugChip} onPress={() => setTab('backup')}>
                  <Text style={styles.gpSugChipTxt}>₹0/mo · No Subscription</Text>
                </TouchableOpacity>
                <View style={styles.gpSugChip}>
                  <Text style={styles.gpSugChipTxt}>
                    ▰ {fmtBytes(storage?.usedBytes)} / {fmtBytes(storage?.totalBytes)} ({usedPct}%)
                  </Text>
                </View>
              </ScrollView>
            )}

            {/* Gallery Filter Pills */}
            <View style={styles.gpFilterRow}>
              {([
                ['all', `All (${photos.length + videos.length})`],
                ['photos', `Photos (${photos.length})`],
                ['videos', `Videos (${videos.length})`],
                ...(!isGuest ? [['family', `🏠 Family (${familyAlbum.length})`]] : []),
              ] as Array<['all' | 'photos' | 'videos' | 'family', string]>).map(([key, label]) => (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.gpFilterChip,
                    { backgroundColor: bgSurface, borderColor: borderCol },
                    homeGalleryFilter === key && styles.gpFilterChipActive,
                  ]}
                  onPress={() => setHomeGalleryFilter(key)}
                >
                  <Text style={[styles.gpFilterTxt, { color: inkCol }, homeGalleryFilter === key && styles.gpFilterTxtActive]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Edge-to-Edge 3-Column Date-Grouped Mobile Gallery */}
            {galleryGroups.length === 0 ? (
              <View style={[styles.gpEmptyBox, { backgroundColor: bgSurface, borderColor: borderCol }]}>
                <Text style={{ fontSize: 40 }}>{homeGalleryFilter === 'family' ? '🏠' : '🖼️'}</Text>
                <Text style={[styles.sectionTitle, { color: inkCol }]}>
                  {homeGalleryFilter === 'family' ? 'Family Shared Album is Empty' : 'Your Private Gallery is Ready'}
                </Text>
                <Text style={[styles.muted, { color: mutedCol, textAlign: 'center' }]}>
                  {homeGalleryFilter === 'family'
                    ? 'Tap any of your photos and choose "Add to Family Album" to share favorite moments with family.'
                    : 'Turn on Auto-Backup or tap below to back up your camera roll directly to your Home NAS with duplicate skipping and SHA-256 verification.'}
                </Text>
                {!isGuest && homeGalleryFilter !== 'family' && (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => void handleRunTurboCameraBackup(false)}
                  >
                    <Text style={styles.primaryBtnTxt}>📱 Back Up Camera Roll Now</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              galleryGroups.map((group) => (
                <View key={group.label} style={styles.gpDaySection}>
                  <View style={styles.gpDayHead}>
                    <Text style={[styles.gpDayTitle, { color: inkCol }]}>{group.label}</Text>
                    <Text style={[styles.muted, { color: mutedCol }]}>{group.items.length}</Text>
                  </View>
                  <View style={styles.gpGridWrap}>
                    {group.items.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.gpTile}
                        activeOpacity={0.85}
                        onPress={() => setLightboxPhoto(item)}
                      >
                        <Image
                          source={{
                            uri: `${mynasClient.getActiveBaseUrl()}/api/files/${item.id}/thumbnail`,
                            headers: { Authorization: `Bearer ${mynasClient.getAccessToken()}` },
                          }}
                          style={styles.gpTileImg}
                          resizeMode="cover"
                        />
                        {item.type === 'video' && (
                          <View style={styles.gpVideoPill}>
                            <Text style={styles.gpVideoPillTxt}>▶</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ))
            )}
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

        {tab === 'backup' && !isGuest && (
          <ScrollView contentContainerStyle={styles.scrollPad}>
            {readiness && (
              <View style={[styles.shieldCard, !readiness.ready && styles.shieldCardBlue]}>
                <Text style={styles.shieldTitle}>
                  {readiness.ready ? '🛡 Phone Upgrade Ready ✓ (100%)' : `🛡 Phone Backup Readiness — ${readiness.scorePercent}%`}
                </Text>
                <Text style={styles.shieldSub}>
                  {readiness.verifiedBackedUpMedia} verified media · {readiness.contactsCount} recallable contacts · ₹0/month to MyNAS (Est. ₹{readiness.estimatedYearlySavingsInr}/yr saved vs. Cloud)
                </Text>
              </View>
            )}

            <View style={[styles.card, { backgroundColor: bgSurface, borderColor: borderCol }]}>
              <Text style={[styles.sectionTitle, { color: inkCol }]}>📇 Recallable Phone Contacts Backup &amp; Restore</Text>
              <Text style={[styles.muted, { color: mutedCol }]}>
                Back up all contacts from this phone to your Home NAS ({readiness?.contactsCount ?? 0} saved). When you buy a new iPhone or Android, tap Restore below to recall every contact back into your phone!
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleBackupContacts} disabled={contactsBusy}>
                <Text style={styles.primaryBtnTxt}>{contactsBusy ? 'Working...' : '📇 Back Up Phone Contacts Now'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={handleRestoreContacts} disabled={contactsBusy || !(readiness?.contactsCount)}>
                <Text style={styles.secondaryBtnTxt}>📲 Restore Contacts to This New Phone</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.card, { backgroundColor: bgSurface, borderColor: borderCol }]}>
              <Text style={[styles.sectionTitle, { color: inkCol }]}>Automatic Photo &amp; Video Backup</Text>
              <Text style={[styles.muted, { color: mutedCol }]}>Photos and videos are backed up directly to human-readable folders on your Home NAS HDD with SHA-256 checksum verification.</Text>

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: inkCol }]}>Enable Automatic Backup</Text>
                <Switch value={backupSettings.enabled} onValueChange={(v) => void toggleBackupSetting('enabled', v)} trackColor={{ true: '#1976e9' }} />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: inkCol }]}>Wi-Fi Only (save mobile data)</Text>
                <Switch value={backupSettings.wifiOnly} onValueChange={(v) => void toggleBackupSetting('wifiOnly', v)} trackColor={{ true: '#1976e9' }} />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: inkCol }]}>Include Videos</Text>
                <Switch value={backupSettings.includeVideos} onValueChange={(v) => void toggleBackupSetting('includeVideos', v)} trackColor={{ true: '#1976e9' }} />
              </View>
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: inkCol }]}>Keep Screen Awake During Turbo Sync</Text>
                <Switch value={keepAwakeSync} onValueChange={setKeepAwakeSync} trackColor={{ true: '#1976e9' }} />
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
                onPress={() => void handleRunTurboCameraBackup(false)}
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
                  onPress={() => void handleRunTurboCameraBackup(true)}
                >
                  <Text style={styles.secondaryBtnTxt}>Retry {backupState.failedCount} Failed Item(s)</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        )}

        {tab === 'guardian' && user.role === 'ADMIN' && (
          <ScrollView contentContainerStyle={styles.scrollPad}>
            <View style={[styles.card, { backgroundColor: bgSurface, borderColor: borderCol }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.sectionTitle, { color: textCol }]}>🛡 Device Guardian</Text>
                <Text style={[styles.badge, guardianOverview?.overallHealth === 'healthy' ? styles.badgeOk : styles.badgeMuted]}>
                  {(guardianOverview?.overallHealth || 'checking').toUpperCase()}
                </Text>
              </View>
              <Text style={[styles.muted, { color: mutedCol }]}>
                Deterministic local security agent (no LLM/AI). Daemon: {guardianOverview?.daemon.status || 'unknown'} · Audit Chain: {guardianOverview?.eventChain.intact ? 'INTACT' : 'CHECK'}
              </Text>
              <View style={styles.gridRow}>
                <View style={[styles.statBox, { backgroundColor: bgSurface, borderColor: borderCol }]}>
                  <Text style={[styles.statVal, { color: textCol }]}>{guardianOverview?.deviceCounts.approved ?? 0}</Text>
                  <Text style={[styles.muted, { color: mutedCol }]}>Approved</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: bgSurface, borderColor: borderCol }]}>
                  <Text style={[styles.statVal, { color: textCol }]}>{guardianOverview?.deviceCounts.pending ?? 0}</Text>
                  <Text style={[styles.muted, { color: mutedCol }]}>Pending</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: bgSurface, borderColor: borderCol }]}>
                  <Text style={[styles.statVal, { color: textCol }]}>{guardianOverview?.suspiciousAttemptsCount ?? 0}</Text>
                  <Text style={[styles.muted, { color: mutedCol }]}>Alerts</Text>
                </View>
              </View>
              <TouchableOpacity
                style={guardianOverview?.policy.appLocked ? styles.primaryBtn : styles.dangerBtn}
                onPress={() => {
                  const nextLock = !guardianOverview?.policy.appLocked;
                  Alert.alert(
                    nextLock ? 'Enable Emergency App Lock?' : 'Unlock Family Access?',
                    nextLock
                      ? 'All non-owner family and guest access will be blocked immediately until you unlock.'
                      : 'Restore normal access for approved family members?',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: nextLock ? 'Lock Now' : 'Unlock',
                        style: nextLock ? 'destructive' : 'default',
                        onPress: async () => {
                          try {
                            await mynasClient.setGuardianAppLock(nextLock);
                            await refreshData();
                          } catch (err) {
                            Alert.alert('Device Guardian', err instanceof Error ? err.message : 'Action failed');
                          }
                        },
                      },
                    ],
                  );
                }}
              >
                <Text style={guardianOverview?.policy.appLocked ? styles.primaryBtnTxt : styles.dangerBtnTxt}>
                  {guardianOverview?.policy.appLocked ? '🔓 Unlock Family Access' : '🔒 Emergency App Lock'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.card, { backgroundColor: bgSurface, borderColor: borderCol }]}>
              <Text style={[styles.sectionTitle, { color: textCol }]}>Devices ({guardianDevices.length})</Text>
              {guardianDevices.length === 0 ? (
                <Text style={[styles.muted, { color: mutedCol }]}>No cryptographically paired devices registered yet.</Text>
              ) : (
                guardianDevices.map((d) => (
                  <View key={d.id} style={[styles.fileRow, { flexDirection: 'column', gap: 6 }]}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.fileName, { color: textCol }]}>{d.deviceName} (@{d.username})</Text>
                      <Text style={[styles.badge, d.status === 'APPROVED' ? styles.badgeOk : styles.badgeMuted]}>{d.status}</Text>
                    </View>
                    <Text style={[styles.muted, { color: mutedCol }]}>
                      {d.deviceType} · fp:{d.fingerprint.slice(0, 12)}… · {d.activeSessionCount} active session(s)
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {d.status === 'PENDING' && (
                        <>
                          <TouchableOpacity
                            style={styles.primaryBtnSm}
                            onPress={async () => {
                              await mynasClient.approveGuardianDevice(d.id);
                              await refreshData();
                            }}
                          >
                            <Text style={styles.primaryBtnTxt}>Approve</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.smallBtn}
                            onPress={async () => {
                              await mynasClient.rejectGuardianDevice(d.id);
                              await refreshData();
                            }}
                          >
                            <Text style={styles.smallBtnTxt}>Reject</Text>
                          </TouchableOpacity>
                        </>
                      )}
                      {d.status === 'APPROVED' && (
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={() => {
                            Alert.alert('Revoke Device?', `Immediately revoke "${d.deviceName}" and invalidate its sessions?`, [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Revoke',
                                style: 'destructive',
                                onPress: async () => {
                                  await mynasClient.revokeGuardianDevice(d.id);
                                  await refreshData();
                                },
                              },
                            ]);
                          }}
                        >
                          <Text style={[styles.smallBtnTxt, { color: '#dc3a52' }]}>Revoke</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))
              )}
            </View>

            <View style={[styles.card, { backgroundColor: bgSurface, borderColor: borderCol }]}>
              <Text style={[styles.sectionTitle, { color: textCol }]}>Network &amp; Storage Security</Text>
              <Text style={[styles.muted, { color: mutedCol }]}>
                Tailscale: {guardianOverview?.networkSummary.tailscaleConnected ? 'Connected' : 'Local LAN Only'} · Funnel: {guardianOverview?.networkSummary.funnelEnabled ? 'ENABLED (PUBLIC!)' : 'Disabled (Private)'}
              </Text>
              <Text style={[styles.muted, { color: mutedCol }]}>
                Firewall: {guardianOverview?.networkSummary.firewallStatus || 'unknown'} · Storage: {guardianOverview?.storageSummary.mounted ? 'Mounted' : 'Disconnected'} · Encrypted: {guardianOverview?.storageSummary.encrypted ? 'Yes' : 'No'}
              </Text>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={async () => {
                  try {
                    const res = await mynasClient.remountExternalDrive(true);
                    Alert.alert('External HDD / SSD', res.message || 'Drive detected and mounted!');
                    await refreshData();
                  } catch (err) {
                    Alert.alert('Mount / Remount HDD / SSD', err instanceof Error ? err.message : 'Unable to mount external drive');
                  }
                }}
              >
                <Text style={styles.secondaryBtnTxt}>🔌 Detect &amp; Mount / Remount HDD / SSD</Text>
              </TouchableOpacity>
            </View>

            <View style={[styles.card, { backgroundColor: bgSurface, borderColor: borderCol }]}>
              <Text style={[styles.sectionTitle, { color: textCol }]}>Security Alerts ({guardianNotifs.filter((n) => !n.acknowledged).length} unread)</Text>
              {guardianNotifs.length === 0 ? (
                <Text style={[styles.muted, { color: mutedCol }]}>No security alerts recorded.</Text>
              ) : (
                guardianNotifs.slice(0, 12).map((n) => (
                  <View key={n.id} style={[styles.fileRow, { flexDirection: 'column', gap: 4 }]}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.fileName, { color: textCol }]}>[{n.severity.toUpperCase()}] {n.eventType}</Text>
                      {!n.acknowledged && (
                        <TouchableOpacity
                          style={styles.smallBtn}
                          onPress={async () => {
                            await mynasClient.ackGuardianNotification(n.id);
                            await refreshData();
                          }}
                        >
                          <Text style={styles.smallBtnTxt}>Ack</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text style={[styles.muted, { color: mutedCol }]}>{n.detail}</Text>
                    <Text style={[styles.muted, { color: mutedCol }]}>Action: {n.actionTaken}</Text>
                  </View>
                ))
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
              {user.role === 'ADMIN' && (
                <TouchableOpacity
                  style={styles.secondaryBtn}
                  onPress={() => { setWifiModalMode('admin'); setWifiMsg(''); setShowWifiModal(true); void handleScanBoxWifi(); }}
                >
                  <Text style={styles.secondaryBtnTxt}>📶 Manage / Switch Raspberry Pi Home Wi-Fi</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.dangerBtn} onPress={async () => { await mynasClient.logout(); setUser(null); }}>
                <Text style={styles.dangerBtnTxt}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}
      </View>

      {/* Admin Wi-Fi Switcher Modal */}
      <Modal visible={showWifiModal && wifiModalMode === 'admin'} transparent animationType="slide">
        <SafeAreaView style={styles.lightboxRoot}>
          <ScrollView contentContainerStyle={{ padding: 18 }}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>📶 Switch Raspberry Pi Home Wi-Fi</Text>
              <Text style={styles.muted}>Connect your MyNAS box to any Wi-Fi network — works on any router without changing your remote URL.</Text>
              <TouchableOpacity style={styles.secondaryBtn} onPress={handleScanBoxWifi} disabled={wifiBusy}>
                <Text style={styles.secondaryBtnTxt}>{wifiBusy ? 'Scanning...' : '🔍 Scan Nearby Wi-Fi'}</Text>
              </TouchableOpacity>
              {wifiNetworks.map((n) => (
                <TouchableOpacity key={n.ssid} style={styles.fileRow} onPress={() => setTargetWifiSsid(n.ssid)}>
                  <Text style={styles.fileName}>📶 {n.ssid}{n.inUse ? ' ✓' : ''}</Text>
                  <Text style={styles.muted}>{n.signal}% · {n.security}</Text>
                </TouchableOpacity>
              ))}
              <Text style={styles.label}>Wi-Fi Name (SSID)</Text>
              <TextInput style={styles.input} value={targetWifiSsid} onChangeText={setTargetWifiSsid} placeholder="e.g. Airtel_Home_5G" />
              <Text style={styles.label}>Wi-Fi Password</Text>
              <TextInput style={styles.input} value={targetWifiPass} onChangeText={setTargetWifiPass} secureTextEntry placeholder="Wi-Fi password" />
              {!!wifiMsg && <Text style={styles.hintBox}>{wifiMsg}</Text>}
              <TouchableOpacity style={styles.primaryBtn} onPress={handleConnectBoxWifi} disabled={wifiBusy}>
                <Text style={styles.primaryBtnTxt}>{wifiBusy ? 'Connecting...' : 'Connect Raspberry Pi'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.dangerBtn} onPress={() => setShowWifiModal(false)}>
                <Text style={styles.dangerBtnTxt}>Close</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Admin-Only Storage Drive Unlock Modal */}
      <Modal visible={Boolean(driveLock?.enabled && driveLock.locked)} transparent animationType="slide">
        <SafeAreaView style={styles.lightboxRoot}>
          <View style={[styles.card, { margin: 20 }]}>
            <Text style={styles.sectionTitle}>🔒 {driveLock?.driveLabel || 'Seagate HDD'} Locked</Text>
            {user.role === 'ADMIN' ? (
              <>
                <Text style={styles.muted}>Enter your storage drive password once — all family members will then access MyNAS automatically without re-entering it.</Text>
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
                      await mynasClient.unlockDrive({ password: drivePasswordInput, savePassword: saveDrivePassword, autoUnlockOnBoot: saveDrivePassword });
                      setDrivePasswordInput('');
                      await refreshData();
                    } catch (err) {
                      setDriveUnlockError(err instanceof Error ? err.message : 'Incorrect drive password');
                    }
                  }}
                >
                  <Text style={styles.primaryBtnTxt}>Unlock Drive for Family</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.muted}>Your Family Admin has not unlocked the storage drive yet. You do not need the drive password — ask your Admin to unlock it once, then tap Check Again.</Text>
                <TouchableOpacity style={styles.primaryBtn} onPress={() => void refreshData()}>
                  <Text style={styles.primaryBtnTxt}>↻ Check Again</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={Boolean(lightboxPhoto)} transparent animationType="fade" onRequestClose={() => setLightboxPhoto(null)}>
        <SafeAreaView style={styles.lightboxRoot}>
          <View style={styles.lightboxHead}>
            <Text style={styles.lightboxTitle} numberOfLines={1}>{lightboxPhoto?.name}</Text>
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              {!isGuest && lightboxPhoto && (
                <TouchableOpacity
                  onPress={async () => {
                    try {
                      await mynasClient.familyAlbumAdd(lightboxPhoto.id);
                      Alert.alert('Shared!', `Added "${lightboxPhoto.name}" to the Family Shared Album.`);
                      void refreshData();
                    } catch (err) {
                      Alert.alert('Family Album', err instanceof Error ? err.message : 'Could not add photo');
                    }
                  }}
                >
                  <Text style={{ color: '#8ad4ff', fontSize: 13, fontWeight: '700' }}>🏠 Family</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setLightboxPhoto(null)}>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Close ×</Text>
              </TouchableOpacity>
            </View>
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

      <View style={[styles.bottomNav, { backgroundColor: bgSurface, borderTopColor: borderCol }]}>
        {((isGuest
          ? ['home', 'files', 'photos', 'account']
          : user.role === 'ADMIN'
            ? ['home', 'files', 'photos', 'backup', 'guardian', 'account']
            : ['home', 'files', 'photos', 'backup', 'account']) as Tab[]).map((item) => (
          <TouchableOpacity key={item} style={styles.navItem} onPress={() => setTab(item)}>
            <Text style={[styles.navTxt, { color: mutedCol }, tab === item && styles.navTxtActive]}>
              {item === 'home' ? 'Home' : item === 'files' ? 'Files' : item === 'photos' ? 'Photos' : item === 'backup' ? 'Backup' : item === 'guardian' ? '🛡 Guard' : 'Account'}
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
  gpScroll: { paddingBottom: 24, gap: 10 },
  gpBackupStrip: { marginHorizontal: 12, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#ebf4ff', borderWidth: 1, borderColor: '#bcd7fb', gap: 6 },
  gpBackupTxt: { fontSize: 12, fontWeight: '700', color: '#114c99', flex: 1 },
  gpBackupPct: { fontSize: 12, fontWeight: '800', color: '#1976e9' },
  gpChipsScroll: { paddingHorizontal: 12, paddingTop: 10, gap: 8 },
  gpSugChip: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce6f2', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  gpSugChipBlue: { backgroundColor: '#edf5ff', borderColor: '#a8cdfa' },
  gpSugChipGreen: { backgroundColor: '#e6f9f0', borderColor: '#9ce2bf' },
  gpSugChipWarn: { backgroundColor: '#fff6ea', borderColor: '#f5cfa0' },
  guestCard: { marginHorizontal: 12, marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: '#144272', gap: 4 },
  guestTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  guestSub: { color: '#d4e6ff', fontSize: 12 },
  shieldCard: { borderRadius: 14, padding: 16, backgroundColor: '#0f7f50', gap: 6 },
  shieldCardBlue: { backgroundColor: '#1976e9' },
  shieldTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  shieldSub: { color: '#e6f6ff', fontSize: 12, lineHeight: 18 },
  gpSugChipTxt: { fontSize: 12, fontWeight: '700', color: '#162235' },
  gpFilterRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12 },
  gpFilterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e4ecf5' },
  gpFilterChipActive: { backgroundColor: '#1976e9', borderColor: '#1976e9' },
  gpFilterTxt: { fontSize: 12, fontWeight: '600', color: '#3b4a62' },
  gpFilterTxtActive: { color: '#fff', fontWeight: '700' },
  gpEmptyBox: { margin: 14, padding: 28, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d4e4f8', alignItems: 'center', gap: 10 },
  gpDaySection: { marginTop: 6 },
  gpDayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6 },
  gpDayTitle: { fontSize: 14, fontWeight: '700', color: '#162235' },
  gpGridWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  gpTile: { width: '33.3333%', aspectRatio: 1, padding: 1.5, position: 'relative' },
  gpTileImg: { width: '100%', height: '100%', backgroundColor: '#e4ecf5', borderRadius: 2 },
  gpVideoPill: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(10,18,34,0.72)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
  gpVideoPillTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
