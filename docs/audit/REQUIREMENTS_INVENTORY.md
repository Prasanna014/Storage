# Requirements Inventory

Document read in full: [NAS_Project_Requirements_and_Test_Checklist.md](../../NAS_Project_Requirements_and_Test_Checklist.md). This inventory is document-first; repository status is assigned only in [REQUIREMENTS_COVERAGE_MATRIX.md](REQUIREMENTS_COVERAGE_MATRIX.md).

## Deployment And Appliance

- `0.1` Important architectural requirement; `0.2` target Raspberry Pi deployment; `0.3` two-storage model (system storage and customer data storage); `0.4` complete system architecture; `0.5` private personal cloud definition.
- `0.6` first-boot installation; `0.7` installer, Debian package, Docker, appliance image options; `0.8` logical Pi services; `0.9` configurable directory structure; `0.10` boot/reconnect behavior.
- `0.11` local discovery; `0.12` resource awareness; `0.13` hardware abstraction; `0.14` filesystem support; `0.15` safe formatting; `0.16` local/remote/future access modes; `0.17` cloud access/backup/sync terminology.
- `0.18` device identity; `0.19` onboarding; `0.20` signed update/rollback; `0.21` system health page; `0.22` Pi installation acceptance checklist; `0.23` from-scratch architecture order; `0.24` repository structure; `0.25` three-layer architecture.
- `0.26` remote use from fixed NAS; `0.27` online/offline/degraded state; `0.28` no port forwarding; `0.29` remote authentication; `0.30` remote upload/backup; `0.31` automatic mobile backup; `0.32` remote device discovery; `0.33` remote failure UX; `0.34` interrupted upload; `0.35` remote streaming; `0.36` remote download; `0.37` multiple client devices; `0.38` multiple NAS devices; `0.39` local/remote distinction; `0.40` remote security; `0.41` remote acceptance checklist.

## Platform, Storage, And File Features

- `1` product vision; `2.1` data ownership; `2.2` no silent destruction; `2.3` filesystem source of truth; `2.4` graceful degradation; `2.5` file-type agnostic behavior; `3` high-level architecture; `4.1` authentication.
- `5` RBAC: ADMIN, FAMILY_USER, TEMPORARY_USER; `6` storage metadata, states, reconnect behavior; `7` file/folder lifecycle with rename, move, copy, delete rules.
- `8.1` image formats and thumbnail/preview behavior; `9` video containers, codecs, browser-compatible/unsupported behavior, player expectations; `10` audio; `11` documents; `12` archives; `13` unknown files.
- `14` gallery views and grouping; `15` video library; `16` Drive-like explorer; `17` authorized search; `18` uploads and safe pipeline; `19` downloads; `20` sharing; `21` favorites; `22` trash; `23` duplicates.
- `24` PostgreSQL entities; `25` metadata fields; `26` restartable indexing/reconciliation; `27` recovery manifest; `28` storage safety.

## UX, Security, Operations, And Quality

- `29` commercial UI; `30` adaptive navigation; `31` dashboard; `32` file cards; `33` preview; `34` responsive behavior; `35` UI states; `36` notifications; `37` accessibility; `38` performance at scale.
- `39` mandatory security controls; `40` malware/dangerous-file policy; `41` audit logging; `42` storage health; `43` backup/disaster recovery; `44` LAN/offline operation; `45` outbound remote gateway; `46` mobile readiness.
- `47` REST API; `48` API error contract; `49` concurrency; `50` background jobs; `51` media processing; `52` structured logs; `53` observability; `54` configuration; `55` Docker/deployment; `56` database migrations.
- `57` required test levels; `58` detailed checklists for authentication, RBAC, storage, file operations, images, videos, audio, documents, archives, unknown files, upload, download, search, sharing, trash, indexing, recovery, security, UI, performance, and failure; `59` definition of done; `60` implementation rules; `61` phased delivery; `62` HDD disconnect, large upload, and unknown-file behavior; `63` final commercial quality bar.

## Family, Temporary User, And Credential Requirements

- `10.1` individual identity; `10.2` account types; `10.3` family administrator; `10.4` permanent users; `10.5` permanent-user creation; `10.6` first-password workflow; `10.7` temporary users.
- `10.8` delegated temporary user creation; `10.9` creator ownership; `10.10` granular temporary permissions; `10.11` VIEW/DOWNLOAD/UPLOAD/EDIT/RENAME/MOVE/COPY/DELETE/SHARE/CREATE_FOLDER/FAVORITE/TRASH_ACCESS definitions; `10.12` permission inheritance; `10.13` conflicts.
- `10.14` credential delivery; `10.15` temporary passwords; `10.16` temporary share link; `10.17` links with credentials; `10.18` server-side expiry; `10.19` extension audit; `10.20` admin/email password recovery; `10.21` email OTP; `10.22` phone verification; `10.23` credential notices; `10.24` admin recovery.
- `10.25` account states; `10.26` login audit; `10.27` user activity audit; `10.28` creator/audit hierarchy; `10.29` user-management UI; `10.30` permanent user detail; `10.31` temporary user detail; `10.32` quotas; `10.33` account-type security; `10.34` delegation; `10.35` temporary-user boundary; `10.36` full user-account acceptance checklist.

All paragraphs, diagrams, recommendations, examples, optional/future items, and explicit checkboxes inside these sections were considered during status assignment. No absent repository evidence was inferred as implementation.