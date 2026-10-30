# Family Storage and Quota Audit

## Current Verdict: PARTIAL

The repository supports individual users, coarse roles, account disable/delete, temporary-user expiry, file ownership, and administrator bypass. It does not support quotas, automatic/manual allocation, dedicated user directory trees, shared folders, folder ACLs, usage accounting, first-login password change, reset/recovery, ownership transfer, or family member administration by delegated users.

## Feature Evidence

| Requirement | Status | Evidence Files | Explanation / Missing Work |
|---|---|---|---|
| Multi-user individual accounts | IMPLEMENTED | `backend/src/auth.service.ts`, `backend/src/users.controller.ts` | Unique username, Argon2id password hash, role, expiry, enabled state, and session version exist. |
| Owner/admin user creation and disable/delete | PARTIALLY_IMPLEMENTED | `backend/src/users.controller.ts`, `backend/src/auth.service.ts` | ADMIN can create/update/disable/delete users, with last-admin protection. No ownership transfer, re-enable action/UI, user detail, delegated administration, or reset workflow. |
| Family account type | PARTIALLY_IMPLEMENTED | `backend/src/auth.types.ts` | `FAMILY_USER` role exists; no permanent-family lifecycle, creator relationship, email/phone, family grouping, or delegated permission model. |
| Temporary user expiry | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts` | Temporary users require future `expiresAt`; no creator association, assigned folders, granular permissions, credential delivery, extension, revoke workflow, or temporary password policy. |
| User isolation | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts` | `canAccess` allows ADMIN or exact `ownerId`; shared public-link access is separate. No folder hierarchy, shared-folder ACL, or filesystem-per-user directory structure. |
| Private storage directories | MISSING | `backend/src/nas.service.ts` | All content is stored under `MYNAS_DATA_ROOT/files/<random-id>`, not `/storage/users/<username>`. |
| Own upload area / own trash / file history | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts` | File ownership and ownership-filtered trash/upload session exist. Trash is physically global and file history/versioning is absent. |
| Shared storage / shared folders | MISSING | `backend/src/nas.service.ts` | Only external single-file token shares exist; folders cannot be shared and there are no internal ACLs. |
| Role-based access control | PARTIALLY_IMPLEMENTED | `backend/src/auth.guard.ts`, `backend/src/auth.decorators.ts` | Endpoint role gate and owner/admin file check exist; action-level permissions and inherited folder ACLs are absent. |
| Automatic equal quota allocation | MISSING | None | No family pool calculation or account count allocation exists. |
| Custom per-user allocation | MISSING | None | No quota data, validation, UI, API, or server-side enforcement exists. |
| Quota usage monitoring / warnings | MISSING | None | `storage()` reports aggregate NAS capacity only. |
| Quota enforcement during upload | MISSING | `backend/src/nas.service.ts` | Upload checks maximum size and owner filename conflict only. |
| Password complexity | PARTIALLY_IMPLEMENTED | `backend/src/users.controller.ts` | Minimum length 12 is enforced. No composition/breach/password history policy. |
| Force password change at first login | MISSING | None | Users are created immediately active with reusable password. |
| Password expiry | MISSING | None | No password age/expiry metadata. |
| Password reset/recovery | MISSING | None | No reset token, OTP, verified contact, or reset endpoint. |
| Lockout | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts` | In-memory five-attempt login throttle. No durable account lock state or administrator unlock workflow. |
| Session management | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts` | JWT expiration, revocation file, and session version exist. No device sessions, refresh rotation, or session-management UI. |
| Audit logging | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts`, `backend/src/nas.service.ts` | JSONL user/file events exist. No full quota/password/ACL/ownership event model or immutable persistence. |

## Directory Structure Audit

Expected:

```text
/storage/users/prasanna
/storage/users/father
/storage/users/mother
/storage/users/brother
/storage/users/guest
```

Current:

```text
MYNAS_DATA_ROOT/files/<random-file-or-folder-id>
MYNAS_DATA_ROOT/.nas-system/
```

Status: `MISSING` for the expected family directory structure. A production implementation should not use display name as the stable directory identity. Use immutable user IDs, for example `/storage/users/<user-uuid>/`, and expose the display name only through metadata.

## Database Audit

The checked-in Prisma schema is planned only and runtime code does not use it. It has `User`, `Session`, `StorageDevice`, `Folder`, `File`, `Favorite`, `Share`, `UploadSession`, and `AuditLog`; it lacks the family-storage model below.

| Table | Status | Purpose | Missing Columns / Recommended Changes |
|---|---|---|---|
| `users` | PLANNED_ONLY | Account identity | Add account status, owner/family relationship, password setup requirement, password age, quota relation, contact verification. |
| `roles` / `permissions` | MISSING | Granular RBAC | Add permission catalog, role grants, delegated family capabilities. |
| `storage_quotas` | MISSING | Assigned per-user capacity | `user_id`, `storage_id`, `limit_bytes`, `allocated_by`, `effective_at`, timestamps. |
| `user_storage` | MISSING | Private storage root mapping | `user_id`, `storage_id`, `relative_root`, state, created timestamps. |
| `user_usage` | MISSING | Current/reserved usage | `used_bytes`, `reserved_upload_bytes`, recalculation timestamp, version/lock. |
| `user_folders` | MISSING | Private/shared folder ownership | parent, owner, storage, normalized path, state. |
| `shared_folders` | MISSING | Internal family sharing | owner, folder, visibility/status. |
| `folder_permissions` | MISSING | Per-user inherited actions | view/download/upload/rename/move/copy/delete/share/create-folder/favorite/trash. |
| `storage_allocations` | MISSING | Automatic/manual allocation record | allocation mode, family pool, quota policy, audit reference. |
| `password_reset_tokens` | MISSING | Reset/recovery | hashed token, expiry, attempts, consumed timestamp; never token plaintext. |
| `password_history` | MISSING | Reuse policy | user, hash, created/expired; optional policy. |
| `audit_logs` | PLANNED_ONLY | Security/account events | Add quota, ACL, password setup/reset, ownership transfer, and usage events. |

## API Audit

| API | Status | Evidence / Required Endpoint |
|---|---|---|
| Create user | IMPLEMENTED | `POST /api/users` ADMIN only. |
| Update user | IMPLEMENTED | `PATCH /api/users/:id` ADMIN only. |
| Delete user | IMPLEMENTED | `DELETE /api/users/:id` ADMIN only. |
| Disable user | IMPLEMENTED | `POST /api/users/:id/disable` ADMIN only. |
| Assign / update quota | MISSING | `PUT /api/users/:id/quota`. |
| Get quota / usage | MISSING | `GET /api/users/:id/storage`, `GET /api/me/storage`. |
| List family members | PARTIALLY_IMPLEMENTED | `GET /api/users` ADMIN only; no family scope/filter. |
| Member detail | MISSING | `GET /api/users/:id`. |
| Password reset | MISSING | Admin reset and self-service token/OTP endpoints. |
| First-login password set | MISSING | `POST /api/auth/password/setup`. |
| Shared folder permissions | MISSING | Folder ACL create/list/update/remove endpoints. |

## UI Audit

| Screen | Status | Evidence / Missing Work |
|---|---|---|
| Family Members | PARTIALLY_IMPLEMENTED | Users list/create/disable UI in `frontend/web/app.js`; lacks member detail, edit, reset, quotas, ownership/creator, audit. |
| Storage Management | PARTIALLY_IMPLEMENTED | Aggregate storage/device panel exists; no family allocation or usage breakdown. |
| Quota Management | MISSING | No screen. |
| User Creation | PARTIALLY_IMPLEMENTED | Role/password/expiry form exists; no quota, temporary password generator, password setup state, folders, or permissions. |
| Password Reset | MISSING | Login has nonfunctional “Forgot password?” link. |
| Storage / Usage Dashboard | MISSING | Aggregate NAS capacity only; no per-user usage/remaining/quota alerts. |

## Final Scenario Answers

| Owner Action | Status | File-Level Evidence |
|---|---|---|
| Connect 1 TB HDD | PARTIAL | Manual mounted `MYNAS_DATA_ROOT` only; [backend/src/nas.service.ts](../../backend/src/nas.service.ts). |
| Create 5 users | IMPLEMENTED | [backend/src/users.controller.ts](../../backend/src/users.controller.ts), [backend/src/auth.service.ts](../../backend/src/auth.service.ts). |
| Automatically divide storage | MISSING | No allocation code. |
| Manually divide storage | MISSING | No quota or allocation API/model. |
| Assign quotas | MISSING | No `storage_quotas` persistence or enforcement. |
| Generate temporary passwords | PARTIAL | Admin can supply a password to create a temporary user; no generator, secure delivery, or first-login workflow. |
| Force password change | MISSING | No `PASSWORD_SETUP_REQUIRED` state or password setup endpoint. |
| Prevent users accessing each other’s files | PARTIAL | Owner/admin check in [backend/src/nas.service.ts](../../backend/src/nas.service.ts); no private directory/ACL model. |
| Monitor per-user usage | MISSING | Only aggregate `storage()` capacity exists. |
| Modify quotas later | MISSING | No quota data or API. |