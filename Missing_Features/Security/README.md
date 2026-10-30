# Missing Security Features

This roadmap contains production-security controls absent from the repository. It supplements, but does not replace, the source requirements and [CYBERSECURITY_REVIEW.md](../../docs/audit/CYBERSECURITY_REVIEW.md).

| Feature Name | Risk | Severity | Suggested File | Priority |
|---|---|---|---|---|
| Drive credential vault | Drive password theft / unlock compromise | CRITICAL | [drive-credential-vault.md](drive-credential-vault.md) | CRITICAL |
| TLS and secure session transport | Network interception/session theft | CRITICAL | [tls-and-session-security.md](tls-and-session-security.md) | CRITICAL |
| Storage-device trust boundary | Malicious/wrong drive or mount escape | CRITICAL | [storage-device-trust.md](storage-device-trust.md) | CRITICAL |
| Production identity hardening | Account takeover / rogue admin | HIGH | [identity-and-admin-security.md](identity-and-admin-security.md) | HIGH |
| Security observability and audit integrity | Undetected compromise | HIGH | [security-observability.md](security-observability.md) | HIGH |
| Mobile client security | Mobile credential/token compromise | HIGH | [mobile-security.md](mobile-security.md) | HIGH |
| Malware/ransomware controls | Customer data destruction | HIGH | [malware-and-ransomware.md](malware-and-ransomware.md) | HIGH |

Each feature document specifies the required files, database changes, APIs, tests, and implementation notes.