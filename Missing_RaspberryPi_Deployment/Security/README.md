# Security Deployment Gap

Feature: Production transport, secrets, security monitoring, and appliance hardening.

Reason: JWT/password controls exist, but plain HTTP LAN deployment, permissive fallback CORS, file-backed metadata, missing TLS, absent secret rotation, and missing remote-gateway controls do not satisfy production requirements.

Required Files: TLS proxy config, secret rotation service, security event policy, scanner provisioning, hardened service policies.

Required Scripts: Secret generation/rotation, certificate lifecycle, security baseline verification.

Required Folders: Root-readable `/etc/mynas`, restricted key/credential store, scanner quarantine root.

Required Database Changes: Session/device revocation, security events, scanner results, secret-version references.

Required APIs: Password reset/OTP, MFA, device revoke, security posture, share-password policy.

Required Testing: TLS/CORS, brute force, symlink/mount escape, malformed archives/media, credential rotation, remote abuse, scanner quarantine.

Priority: CRITICAL.