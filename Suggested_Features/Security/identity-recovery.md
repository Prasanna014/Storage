# Identity Recovery and Fine-Grained Access

Feature Name: OTP/password reset, verified contact methods, quotas, ACLs, and temporary-user delegation.

Reason It Is Needed: Section 10 requires secure account lifecycle and granular folder permissions beyond current coarse roles.

Business Value: Family administration is safe and temporary users receive only intended access.

Suggested Folder: `backend/src/identity/`, `backend/src/permissions/`.

Suggested Files: `otp.service.ts`, `password-reset.service.ts`, `acl.service.ts`, delivery adapters, permission evaluator.

Suggested Database Changes: contacts, verification tokens, user permissions, folder ACLs, user quotas, temporary-user creator relation.

Suggested APIs: OTP/reset, user detail, delegated temporary users, ACL and quota APIs.

Suggested Tests: token replay, expiry, permission inheritance/conflicts, revocation, no privilege escalation.

Dependencies: PostgreSQL and email/SMS provider configuration.

Priority: CRITICAL.