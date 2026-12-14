# MyNAS Mobile App (Android & iOS)

Cross-platform React Native + Expo TypeScript companion app for **MyNAS — Your Private Cloud**.

## Implemented Capabilities
- **Dual-Endpoint Connection:** Configure both your **Home LAN URL** (fast transfer on home Wi-Fi) and your **Remote HTTPS URL** (Cloudflare Tunnel — works anywhere in the world without VPN or port forwarding). Automatically selects the fastest reachable endpoint.
- **Authentication:** Password login + **6-digit Email/Phone OTP** login with JWT stored in OS secure storage (`expo-secure-store` / Keychain & Android Keystore).
- **Automatic Camera Photo & Video Backup:** Scans device camera roll (`expo-media-library`), respects **Wi-Fi Only** and **Include Videos** toggles, uploads via MyNAS resumable chunked API (`/api/uploads`), tracks backed-up & failed items in AsyncStorage, supports manual **Back Up Now** + **Retry Failed**, and registers background fetch (`MYNAS_CAMERA_AUTO_BACKUP`).
- **Files & Photos:** Browse files, search, pick & upload arbitrary documents/files from Android/iOS, view photo thumbnails directly from your Raspberry Pi NAS.

## Run on Android or iOS
```bash
cd mobile
npm install
npx expo start
```
Scan the QR code with **Expo Go** on Android or iOS, or build standalone store/sideload binaries (`.apk` / `.aab` / `.ipa`) using **EAS Build**:
```bash
npx eas build --platform android --profile preview
npx eas build --platform ios --profile preview
```
