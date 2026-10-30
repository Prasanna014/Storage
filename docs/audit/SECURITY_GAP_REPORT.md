# Security Gap Report

## Verdict: PARTIALLY_IMPLEMENTED

**Document sections:** 4.1, 5, 20, 28, 39-41, 48-49, 52-54, 10.10-10.35.

| Requirement | Status | Evidence | Gap |
|---|---|---|---|
| Password hashing and JWT auth | IMPLEMENTED | `backend/src/auth.service.ts`, `backend/src/auth.guard.ts` | Argon2id, expiring JWTs, revocation list, and bootstrap secret guard exist. |
| Brute-force defense | PARTIALLY_IMPLEMENTED | `backend/src/auth.service.ts` | In-memory five-attempt login limiter is lost on restart and not a general API abuse limit. |
| Authorization | PARTIALLY_IMPLEMENTED | `backend/src/auth.decorators.ts`, `backend/src/nas.service.ts`, `backend/src/nas.service.spec.ts` | Private file APIs require ownership or explicit family sharing; administrator role alone no longer grants file-content or upload-session access. Granular folder/action permissions remain incomplete, and Linux root can still read plaintext because client-side encryption is absent. |
| Safe paths/filenames | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts` | Name validation and root resolution exist; no proven symlink/race/mount-escape protection. |
| Secure sharing | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts` | Token hashing, revoke, expiry are present; no password protection or internal share ACLs. |
| Headers/CORS | PARTIALLY_IMPLEMENTED | `backend/src/main.ts` | Helmet exists; default CORS is permissive when environment is absent. |
| HTTPS/remote transport | MISSING | None | No deployed TLS endpoint or operational outbound gateway. |
| Structured security errors/logging | MISSING | None | Nest default error format; JSONL audit files lack request ID/result schema/central logging. |
| Malware handling | PARTIALLY_IMPLEMENTED | `backend/src/nas.service.ts`, `backend/.env.example` | Optional external scanner/quarantine hook exists; no scanner provisioning or policy validation. |