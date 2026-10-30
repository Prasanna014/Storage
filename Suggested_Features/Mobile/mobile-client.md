# Mobile Client and Camera Backup

Feature Name: Native mobile application with resumable automatic media backup.

Reason It Is Needed: Section 46 and the remote backup sections require mobile-specific behavior.

Business Value: The primary personal-cloud workflow works while customers travel.

Suggested Folder: `mobile/`.

Suggested Files: iOS/Android client, upload queue, media library adapter, device registration, background task adapters.

Suggested Database Changes: mobile devices, backup jobs/history, duplicate fingerprints, client settings.

Suggested APIs: mobile device registration, resumable upload, backup history, failed queue management.

Suggested Tests: background interruption, Wi-Fi-only, battery policy, duplicate media, network resume.

Dependencies: native build environment, remote gateway, push/notification provider where used.

Priority: CRITICAL.