# Identity and Administrator Security

Feature Name: MFA, OTP/password reset, step-up authentication, admin action controls, and fine-grained permissions.

Risk: Account takeover or rogue administrator actions can expose or destroy family data.

Severity: HIGH.

Suggested Files: `backend/src/identity/otp.service.ts`, `password-reset.service.ts`, `mfa.service.ts`, `reauth.service.ts`, `permissions/acl.service.ts`.

Suggested Database Changes: verified contacts, OTP hashes/attempts, recovery codes, MFA factors, ACLs, user quotas, delegated privileges, durable sessions.

Suggested APIs: OTP/reset/MFA setup, admin reauth, user permission and device-session management.

Suggested Tests: OTP replay/expiry, MFA bypass, privilege escalation, temporary user expiry/revocation, audit coverage, last-admin recovery.

Implementation Notes: Admin changes to storage credentials, remote access, users, backups, and recovery must require recent reauthentication and generate audit/notification events.