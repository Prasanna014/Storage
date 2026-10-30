# Background Workers

Feature Name: Durable indexing, media, cleanup, and reconciliation workers.

Reason It Is Needed: The source requirements require non-blocking processing and restartable background jobs.

Business Value: Large uploads and media files do not freeze the customer-facing NAS API.

Suggested Folder: `backend/src/jobs/`.

Suggested Files: `queue.service.ts`, `worker.ts`, `indexer.job.ts`, `media.job.ts`, `cleanup.job.ts`.

Suggested Database Changes: `jobs`, `job_attempts`, `media_metadata`, `media_derivatives` with retry and state indexes.

Suggested APIs: `GET /api/jobs`, `POST /api/jobs/:id/retry`, `POST /api/jobs/:id/cancel`.

Suggested Tests: restart, idempotency, cancellation, low-resource, and worker-crash recovery tests.

Dependencies: PostgreSQL runtime and a durable queue.

Priority: CRITICAL.