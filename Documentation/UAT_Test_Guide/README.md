# MyNAS UAT Test Guide

Execute on a dedicated Raspberry Pi test appliance with disposable accounts and data. Do not mark production readiness based on this guide alone; the full requirements test matrix remains broader.

## Test Case 1: Fresh Raspberry Pi Installation

Steps: Flash Raspberry Pi OS 64-bit, mount a test data drive, install dependencies, configure environment, build MyNAS, and install systemd service.

Expected Result: Service starts and `GET /api/health` returns online.

Pass Criteria: The service starts after reboot with no customer data on the system disk.

Current Status: Partial. Installer still needs preinstalled Node and manually mounted storage.

## Test Case 2: Connect HDD

Steps: Attach an ext4 test HDD, confirm it with `lsblk`, mount it at `MYNAS_DATA_ROOT`, start MyNAS, call storage health.

Expected Result: Capacity and health are visible; files can be stored under the mounted root.

Pass Criteria: No formatting occurs automatically; storage manifest is created.

Current Status: Partial. Drive discovery/reconnect is manual.

## Test Case 3: Connect Password-Protected Drive

Steps: Attach a supported test LUKS drive; configure the root-owned helper and enable unlock only in a disposable lab; open Storage as admin and attempt correct/incorrect unlock.

Expected Result: Locked state is shown, failed password is rejected, successful unlock returns mapper state, no plaintext password is logged.

Pass Criteria: Password is never in command arguments, logs, audit payloads, recovery manifests, or backups.

Current Status: Partial. Only LUKS detection/unlock path is implemented; automatic mount/indexing and vendor drive support are incomplete.

## Test Case 4: Create Owner Account

Steps: Configure first-run admin variables and start with empty data root.

Expected Result: Initial admin is created with Argon2id password hash.

Pass Criteria: Password hash is never returned by API.

## Test Case 5: Create Family Members

Steps: Admin creates permanent and temporary users through Users page.

Expected Result: Unique accounts are created; temporary user requires future expiry; user private root is provisioned.

Pass Criteria: Temporary user cannot access normal files after expiry; newly created account must set a new password before file access.

## Test Case 6: Assign 1 TB Across 5 Members

Steps: With a 1 TB test volume and five active permanent members, open Users and select Auto allocate equally.

Expected Result: Each eligible member receives an explicit equal quota.

Pass Criteria: Allocation does not exceed volume capacity and does not set a quota below existing usage.

## Test Case 7: Verify Quotas

Steps: Assign a small quota to a test user, upload until near the limit, then attempt an upload exceeding remaining quota.

Expected Result: Upload reservation/enforcement rejects the excess upload.

Pass Criteria: Used, reserved, and remaining capacity are shown; no partial completed file is exposed.

## Test Case 8: User Isolation

Steps: Create two non-admin users; upload content as each; attempt cross-user list/download/rename/trash through UI and API.

Expected Result: Access is denied except for administrator access or explicit future ACL share.

Pass Criteria: New content resides beneath separate UUID-based user roots and API authorization cannot be bypassed by changing IDs.

## Test Case 9: First Login Password Change

Steps: Create a user; log in with the provided temporary password; attempt Files before completing password setup; then set new password and sign in again.

Expected Result: Normal routes are blocked until password setup; password setup invalidates the old session.

Pass Criteria: Temporary password is never shown in logs or API responses.

## Test Case 10: Backup and Restore

Steps: Create and run metadata backup job; inspect backup manifest.

Expected Result: Metadata snapshot is created without customer file content.

Pass Criteria: Mark as failed until restore and integrity verification are implemented.