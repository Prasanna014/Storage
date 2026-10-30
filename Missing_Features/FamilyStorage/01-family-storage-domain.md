# Family Storage Domain and Quota Enforcement

Required Backend Files:

- `backend/src/family/family-storage.service.ts`
- `backend/src/family/quota.service.ts`
- `backend/src/family/quota.controller.ts`
- `backend/src/family/allocation.service.ts`
- transactional repository interfaces backed by PostgreSQL.

Required Frontend Files:

- `frontend/web/family/quota-management-view.ts`
- `frontend/web/family/allocation-dialog.ts`

Required APIs:

- `PUT /api/users/:id/quota`
- `GET /api/users/:id/storage`
- `GET /api/family/storage-summary`
- `POST /api/family/allocations/automatic`
- `POST /api/family/allocations/custom`

Required Database Tables:

- `storage_quotas`, `user_usage`, `storage_allocations`, `family_groups`, `family_memberships`.

Required Services:

- Quota reservation service invoked before multipart/resumable upload writes.
- Usage reconciliation worker to safely correct metadata after restart/storage recovery.

Required Tests:

- Exact quota, concurrent upload reservation, quota decrease below used capacity, disabled user, temporary user, and admin override tests.

Required UI Pages:

- Family Storage Dashboard, Per-Member Quota Editor, Automatic Equal Allocation confirmation, Custom Allocation validation.

Priority: CRITICAL.

Implementation Effort: 4-6 engineer weeks after PostgreSQL runtime/migrations exist.

Architecture: A family owner selects an allocation policy. Automatic division computes `availableAllocatableBytes / eligibleMemberCount`, stores the result as explicit quota rows, and never silently changes existing quotas when members are added. Custom allocation validates that sum of active quotas plus reserved family/shared capacity does not exceed the allocatable pool. Uploads reserve bytes transactionally, finalize into usage only after storage commit, and release reservations on cancel/failure.