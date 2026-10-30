# Local Network Testing Guide

Run these tests only after manual installation. Status indicates current repository evidence, not a passed Pi result.

| Test | Current Status | How To Validate | Limitation |
|---|---|---|---|
| Login/logout/authentication | PARTIAL | Browser sign-in; `POST /api/auth/login`; `POST /api/auth/logout` | No email OTP/reset/MFA. |
| Registration | PARTIAL | Admin creates user using `/api/users` | No public registration/verified email/phone flow. |
| Upload/download | PARTIAL | Web Files view or `/api/files/upload` and `/api/files/:id/download` | No production progress/duplicate/folder upload flow. |
| File preview | PARTIAL | Image thumbnail/gallery | No full image/video/audio/document preview. |
| Search | PARTIAL | Search field and `GET /api/files?q=` | Filename substring only. |
| Sharing | PARTIAL | File action creates external link | No password protection/internal folder share UI. |
| Backup/restore | PARTIAL | Admin backup job API | Metadata snapshot only; restore flow absent. |
| Mobile access | PARTIAL | Mobile browser opens LAN URL | No native app/camera backup. |
| HDD/SSD access | PARTIAL | Mount manually, configure `MYNAS_DATA_ROOT`, check storage health | No device discovery/mount management. |
| Thumbnail generation | PARTIAL | Upload supported image, call thumbnail API | No worker queue or video poster generation. |
| Sync | MISSING | N/A | No sync client/engine. |
| Worker processing | MISSING | N/A | No worker executable. |
| PostgreSQL connectivity | PLANNED_ONLY | `psql` connection check | Runtime does not use PostgreSQL. |
| API/RBAC | PARTIAL | Integration test and protected endpoints | Fine-grained folder ACLs absent. |

Required pre-production Pi tests are listed in the source requirements sections 0.22, 0.41, 58, and 10.36. They are not complete in this repository.