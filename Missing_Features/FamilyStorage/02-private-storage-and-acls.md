# Private Storage and Shared Folder ACLs

Required Backend Files:

- `backend/src/storage/private-root.service.ts`
- `backend/src/permissions/folder-acl.service.ts`
- `backend/src/permissions/effective-permissions.service.ts`
- `backend/src/folders/folder-tree.service.ts`

Required Frontend Files:

- `frontend/web/files/private-root-browser.ts`
- `frontend/web/family/shared-folder-permissions-dialog.ts`

Required APIs:

- `GET /api/folders/:id/children`
- `POST /api/folders/:id/shares`
- `PUT /api/folders/:id/permissions/:userId`
- `DELETE /api/folders/:id/permissions/:userId`
- `GET /api/me/roots`

Required Database Tables:

- `user_storage`, `folders`, `shared_folders`, `folder_permissions`, `folder_permission_inheritance`.

Required Services:

- Filesystem mapper from immutable user UUID to `/storage/users/<uuid>`.
- ACL evaluator called by every list/read/download/upload/move/copy/delete operation.

Required Tests:

- Private root isolation, inherited permission, explicit deny/allow conflict, temporary user folder scope, move across roots, and API ID manipulation tests.

Required UI Pages:

- My Files, Shared with Me, Shared Folder Members, Permission Editor, Folder Details.

Priority: CRITICAL.

Implementation Effort: 5-8 engineer weeks after database/runtime migration.

Implementation Notes: Use UUID-based paths, not usernames/display names. ADMIN access must be auditable. Do not treat public share links as internal family ACLs.