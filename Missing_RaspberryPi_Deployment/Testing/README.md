# Testing Gap

Feature: Raspberry Pi appliance acceptance and failure-injection test suite.

Reason: The source requirements define Pi, storage, remote, security, UI, media, performance, recovery, and failure checklists; only one backend integration suite exists.

Required Files: Pi smoke scripts, storage fixtures, Playwright suites, fault injection scripts, performance/load suite, CI workflows.

Required Scripts: `scripts/test-pi-install.sh`, `scripts/test-storage-reconnect.sh`, `scripts/test-failure-injection.sh`.

Required Folders: `tests/storage`, `tests/performance`, `tests/failure`, populated `tests/e2e`, `tests/security`.

Required Database Changes: Isolated ephemeral test database setup and fixtures.

Required APIs: Test only against production APIs; no debug endpoints in production.

Required Testing: All checkboxes in requirements sections 0.22, 0.41, 58, and 10.36.

Priority: CRITICAL.