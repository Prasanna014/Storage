# Password Lifecycle and Temporary Credentials

Required Backend Files:

- `backend/src/identity/password-policy.service.ts`
- `backend/src/identity/password-setup.service.ts`
- `backend/src/identity/password-reset.service.ts`
- `backend/src/identity/temporary-credential.service.ts`

Required Frontend Files:

- `frontend/web/auth/password-setup-view.ts`
- `frontend/web/auth/forgot-password-view.ts`
- `frontend/web/family/temporary-credential-dialog.ts`

Required APIs:

- `POST /api/auth/password/setup`
- `POST /api/auth/password/change`
- `POST /api/auth/password/reset/request`
- `POST /api/auth/password/reset/confirm`
- `POST /api/users/:id/reset-password`

Required Database Tables:

- `password_reset_tokens`, `password_history`, `password_setup_tokens`, `verified_contacts`, `account_status_history`.

Required Services:

- Email/SMS adapter, one-time token service, durable login lockout service, session revoke service.

Required Tests:

- First-login mandatory change, password reuse/complexity, token expiry/replay, reset invalidation, temporary password no-log/no-plaintext, lockout and admin reset tests.

Required UI Pages:

- Set Initial Password, Change Password, Forgot Password, Admin Reset Password, Temporary Access Credential Delivery.

Priority: HIGH.

Implementation Effort: 3-5 engineer weeks plus mail/SMS provider integration.

Implementation Notes: Store only Argon2id password hashes and hashed reset tokens. Do not send permanent reusable passwords. User creation should create `PASSWORD_SETUP_REQUIRED` state where configured; temporary users need explicit expiry and creator relationship.