# Frontend Deployment Gap

Feature: Appliance first-boot UI and explicit deployment/storage states.

Reason: Current web UI starts at sign-in and assumes configured storage; requirements require onboarding, storage registration, disconnected/read-only/low-space states, and complete functional previews/upload states.

Required Files: `frontend/web/setup/*`, `frontend/web/components/storage-state.*`, upload queue, device health and recovery views.

Required Scripts: None required for static UI; deployment must copy versioned assets.

Required Folders: Static assets under `/opt/mynas/frontend/web` or reverse-proxy build output.

Required Database Changes: Setup state, user onboarding, device configuration.

Required APIs: Setup/discovery, device health, storage state, job status, notification APIs.

Required Testing: Mobile/tablet/desktop onboarding, offline/disconnected state, keyboard and screen-reader tests, upload interruption UX.

Priority: HIGH.