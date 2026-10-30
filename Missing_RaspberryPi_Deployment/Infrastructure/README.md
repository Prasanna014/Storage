# Infrastructure Gap

Feature: TLS, local discovery, remote gateway, monitoring, and service topology.

Reason: Current HTTP service has no reverse proxy/TLS, mDNS, worker services, monitoring stack, or implemented tunnel binary/gateway.

Required Files: Caddy/Nginx configuration, Avahi configuration, gateway deployment, tunnel client, Prometheus/OpenTelemetry configuration, complete Compose topology.

Required Scripts: Certificate/bootstrap configuration, service health checks, local discovery installation, gateway enrollment.

Required Folders: `/etc/mynas`, `/var/log/mynas`, metrics/state roots.

Required Database Changes: Device enrollment, heartbeats, tunnel sessions, health history.

Required APIs: Device heartbeat/status, remote enrollment/revocation, metrics endpoint with authorization.

Required Testing: LAN discovery, certificate renewal, gateway outage/reconnect, remote access without port forwarding, service liveness.

Priority: CRITICAL.