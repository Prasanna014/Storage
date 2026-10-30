# Raspberry Pi Setup Wizard

Feature Name: First-boot appliance onboarding and safe storage registration.

Reason It Is Needed: Sections 0.6 and 0.15 require a customer-safe guided setup without manual Linux commands.

Business Value: A buyer can turn a fresh Pi and external disk into MyNAS without risking data loss.

Suggested Folder: `backend/src/setup/`, `frontend/web/setup/`, `scripts/`.

Suggested Files: `disk-discovery.service.ts`, `setup.controller.ts`, `storage-registration.service.ts`, setup screens, `bootstrap-raspberry-pi.sh`.

Suggested Database Changes: setup state, registered disk identity, device configuration.

Suggested APIs: `GET /api/setup/status`, `GET /api/setup/disks`, `POST /api/setup/storage/register`, explicit format confirmation endpoint.

Suggested Tests: unplugged disk, existing-data disk, unsupported filesystem, explicit format confirmation, idempotent bootstrap.

Dependencies: Linux block-device probing, mount policy, PostgreSQL runtime.

Priority: CRITICAL.