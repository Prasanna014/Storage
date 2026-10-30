# Mobile Client Security

Feature Name: Mobile device binding, secure token storage, TLS policy, and protected drive-unlock behavior.

Risk: A compromised or replayed mobile session could access NAS files or expose unlock secrets.

Severity: HIGH.

Suggested Files: native app secure-storage module, device binding service, mobile authentication contract, remote gateway client policy.

Suggested Database Changes: registered mobile devices, device public keys, refresh token families, revocation and attestation state.

Suggested APIs: device enrollment/revoke, refresh/session rotation, remote authorization, mobile backup status.

Suggested Tests: rooted/jailbroken policy, stolen phone revoke, secure logout, TLS pinning where used, replay, offline queue encryption.

Implementation Notes: Store access/refresh tokens only in Keychain/Keystore. Do not persist drive passwords on mobile. Prefer appliance-side trusted unlock over transmitting drive passwords; if manual mobile unlock is allowed, require fresh reauthentication and TLS.