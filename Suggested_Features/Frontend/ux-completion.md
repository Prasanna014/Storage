# UI Completion

Feature Name: Complete Drive/Photos-style workflows and accessible application states.

Reason It Is Needed: Sections 29-38 require a functional premium UI beyond static page layouts.

Business Value: Customers can confidently manage storage, files, shares, media, and errors on desktop and mobile.

Suggested Folder: `frontend/web/src/` after a component build structure is introduced.

Suggested Files: `FileContextMenu`, `PreviewModal`, `UploadQueue`, `ToastCenter`, `OfflineBanner`, `VirtualFileList`, `ShareDialog`.

Suggested Database Changes: None directly; relies on file/share/job APIs.

Suggested APIs: paginated files/search, preview/media, share lifecycle, upload job status.

Suggested Tests: Playwright desktop/tablet/mobile screenshots, keyboard, screen reader, and no-horizontal-scroll checks.

Dependencies: API pagination, media preview, share policy, upload queue.

Priority: HIGH.