# Usage Monitoring, Reconciliation, and Tests

Required Backend Files:

- `backend/src/family/usage.service.ts`
- `backend/src/indexing/usage-reconciliation.job.ts`
- `backend/src/family/usage.controller.ts`

Required Frontend Files:

- `frontend/web/family/usage-meter.ts`
- `frontend/web/family/quota-warning-banner.ts`

Required APIs:

- `GET /api/me/storage`
- `GET /api/users/:id/storage`
- `GET /api/family/storage-summary`

Required Database Tables:

- `user_usage`, upload reservations, reconciliation checkpoints, usage alerts.

Required Services:

- Scheduled usage reconciler and quota alert notifier.

Required Tests:

- One TB five-user automatic allocation, custom 500/200/150/100/50 GB allocation, uploads at threshold, concurrent uploads, delete/trash accounting, restore conflict, index rebuild, restart, low disk, and API permission tests.

Required UI Pages:

- Per-user Used/Available/Remaining cards, owner family allocation summary, quota exceeded upload state.

Priority: HIGH.

Implementation Effort: 2-4 engineer weeks after quota persistence and worker infrastructure exist.