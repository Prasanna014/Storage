# Backend Deployment Gap

Feature: Worker, indexer, media, and controlled background-job execution.

Reason: Current code has inline/local media and reconciliation behavior but no independent process that can restart, retry, throttle CPU, or survive API restart.

Required Files: `backend/src/worker.ts`, `backend/src/jobs/*`, `backend/src/indexing/*`, `backend/src/media/*`.

Required Scripts: `scripts/start-worker.sh`, job cleanup/reconciliation scripts.

Required Folders: `/opt/mynas/cache`, `/opt/mynas/tmp`, customer `.nas-system/media-cache` and `.nas-system/thumbnails`.

Required Database Changes: Job state, attempts, leases, media metadata, derivatives, index checkpoints.

Required APIs: Job status/retry/cancel, media capability/status, indexing status.

Required Testing: Worker crash/restart, duplicate job idempotency, low-memory behavior, 4K processing resource controls, interrupted indexing.

Priority: CRITICAL.