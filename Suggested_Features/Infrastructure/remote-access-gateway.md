# Remote Access Gateway

Feature Name: Authenticated outbound remote access without router port forwarding.

Reason It Is Needed: Sections 0.26-0.41 and 45 are core product requirements.

Business Value: Customers access their home NAS securely from anywhere.

Suggested Folder: `infrastructure/cloud/`, `backend/src/remote/`, `infrastructure/systemd/`.

Suggested Files: gateway deployment, tunnel client, enrollment service, heartbeat/state service, revocation service.

Suggested Database Changes: registered devices, public keys, tunnel sessions, remote access events, revocations.

Suggested APIs: device enrollment/status/revoke and remote session authorization.

Suggested Tests: NAT/CGNAT, reconnect, revoked device, outage, TLS identity, remote upload/stream/download.

Dependencies: public DNS, TLS certificates, cloud hosting, PostgreSQL, secure tunnel protocol.

Priority: CRITICAL.