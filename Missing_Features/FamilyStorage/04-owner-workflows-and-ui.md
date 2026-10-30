# Owner Workflows and Family Administration UI

Required Backend Files:

- `backend/src/family/family-admin.service.ts`
- `backend/src/family/ownership-transfer.service.ts`
- `backend/src/family/member-detail.service.ts`

Required Frontend Files:

- `frontend/web/family/members-view.ts`
- `frontend/web/family/member-detail-view.ts`
- `frontend/web/family/ownership-transfer-dialog.ts`
- `frontend/web/family/usage-dashboard.ts`

Required APIs:

- `GET /api/users/:id`
- `POST /api/users/:id/enable`
- `POST /api/users/:id/transfer-ownership`
- `GET /api/users/:id/audit`
- `GET /api/users/:id/temporary-users`

Required Database Tables:

- `ownership_transfers`, `delegated_capabilities`, `family_memberships`, `user_activity_summary`.

Required Services:

- Step-up reauthentication for ownership, quota, ACL, password reset, and disable/delete operations.

Required Tests:

- Last-owner protection, transfer confirmation, delegated temporary-user limits, audit visibility, quota UI validation, re-enable behavior.

Required UI Pages:

- Family Members table, Member Detail, User Edit, Quota Management, Password Reset, Ownership Transfer, Usage Dashboard.

Priority: HIGH.

Implementation Effort: 3-4 engineer weeks after identity/ACL services exist.