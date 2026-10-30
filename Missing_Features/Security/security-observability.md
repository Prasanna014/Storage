# Security Observability and Audit Integrity

Feature Name: Structured, tamper-evident security telemetry and alerting.

Risk: Compromise, failed unlocks, storage tampering, and abuse may be invisible or uninvestigable.

Severity: HIGH.

Suggested Files: structured logger, request ID middleware, audit-chain/export service, metrics/alert configuration.

Suggested Database Changes: immutable audit event store, security alerts, key event hashes, retention policies.

Suggested APIs: health/metrics with authorization, audit export, security alerts acknowledgement.

Suggested Tests: log redaction, event-chain integrity, clock drift, alert delivery failure, audit export integrity.

Implementation Notes: Never include passwords, OTPs, JWTs, share tokens, plaintext paths, or unlock secrets in logs. Correlate authentication, unlock, mount, share, backup, and admin events by request/session/device IDs.