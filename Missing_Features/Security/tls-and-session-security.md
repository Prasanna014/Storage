# TLS and Session Security

Feature Name: Production TLS, session lifecycle, CSRF/XSS defense, and API abuse controls.

Risk: Plain HTTP exposes credentials, session tokens, files, and drive secrets to LAN attackers.

Severity: CRITICAL.

Suggested Files: reverse-proxy configuration, `backend/src/security/request-context.middleware.ts`, rate-limit configuration, CSP configuration, session/device service.

Suggested Database Changes: durable sessions, refresh token families, device sessions, security events, rate-limit/audit records.

Suggested APIs: session list/revoke, reauthentication, security posture, password reset/MFA; versioned error responses.

Suggested Tests: TLS only, HSTS remote policy, CORS allowlist, XSS/CSP, token replay, refresh rotation, rate limit, CSRF if cookies are introduced.

Implementation Notes: Do not serve production auth over plain HTTP. Keep bearer tokens out of persistent browser storage where feasible; if cookie auth is used, use Secure/HttpOnly/SameSite plus CSRF defenses.