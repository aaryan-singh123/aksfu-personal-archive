# AKSFU Pro v3.0 — Architecture, Schema, API, Deployment & Rollback Guide

## 1. Overview & Original Backup Location

Before upgrading, exact copies of the original v2 files were archived in:
- `backup_v2/index.html`
- `backup_v2/code.gs`

Also note that `migrateDatabase()` automatically snapshots your live legacy Google Sheet tabs (`aks_database` → `aks_database_backup_v2`, `Settings` → `Settings_backup_v2`) and exports a JSON backup file into the `AKSFU_Backups` Drive folder before altering any active table.

---

## 2. Database Schema Documentation (Google Sheets)

All tables use **header-based column mapping** (`readTable_`, `appendRowObj_`, `updateRowObj_`) and plain-text (`@`) formatting with formula-injection sanitization (`sanitizeScalar_`). Column reordering or adding new columns at the end will not break reads or writes.

| Sheet Tab | Purpose | Key Columns |
|---|---|---|
| `Users` | Owner auth credentials & wrapped Vault keys | `UserID`, `Role`, `DisplayName`, `PasswordHash`, `VaultPinHash`, `LoginRecoveryHash`, `VaultRecoveryHash`, `VaultWrappedKeyPin`, `VaultPinSalt`, `VaultWrappedKeyRecovery`, `VaultRecoverySalt`, `SessionTokenHash`, `SessionExpiresAt`, `VaultTokenHash`, `VaultExpiresAt`, `NeedsPasswordSetup`, `Status`, `CreatedAt`, `UpdatedAt` |
| `Files` | Logical file/note metadata for Personal Archive | `FileID`, `DriveFileID`, `OwnerID`, `WorkspaceType`, `ParentFolderID`, `FileName`, `OriginalFileName`, `Description`, `Category`, `MimeType`, `FileSizeBytes`, `FileSize`, `FileLink`, `Tags`, `Visibility`, `IsFavorite`, `IsVault`, `IsEncrypted`, `EncryptionMeta`, `IsTrash`, `TrashDate`, `GuestStatus`, `ChecksumSHA256`, `CurrentVersion`, `NoteContent`, `LastOpenedAt`, `CreatedAt`, `UpdatedAt` |
| `Folders` | Personal nested folder hierarchy & customization | `FolderID`, `OwnerID`, `WorkspaceType`, `ParentFolderID`, `FolderName`, `Description`, `Color`, `Icon`, `Visibility`, `IsVault`, `IsTrash`, `TrashDate`, `GuestStatus`, `CreatedAt`, `UpdatedAt` |
| `GuestFiles` | Dedicated metadata for Guest Mode uploads & notes (stored in `Document/Guest` on Drive) | `FileID`, `DriveFileID`, `ParentFolderID`, `FileName`, `OriginalFileName`, `Description`, `Tags`, `Category`, `MimeType`, `FileSizeBytes`, `FileSize`, `NoteContent`, `Visibility`, `AccessMode`, `TokenHash`, `BatchId`, `TimelineKey`, `ExpiresAt`, `CreatedAt`, `UpdatedAt` |
| `GuestFolders` | Dedicated metadata for Guest Mode uploaded/created folders | `FolderID`, `DriveFolderID`, `ParentFolderID`, `FolderName`, `Description`, `Tags`, `Color`, `Icon`, `Visibility`, `AccessMode`, `TokenHash`, `BatchId`, `TimelineKey`, `ExpiresAt`, `CreatedAt`, `UpdatedAt` |
| `Shares` | Public, Unlisted & Private share links | `ShareID`, `ShareToken`, `ResourceID`, `ResourceType`, `OwnerID`, `OwnerType`, `Title`, `Visibility`, `RequiresKey`, `MaxAccessCount`, `AccessCount`, `ExpiryPreset`, `ExpiryAt`, `Status`, `AllowComments`, `CreatedAt`, `UpdatedAt`, `RevokedAt` |
| `AccessKeys` | Salted, iterated HMAC-SHA256 key hashes | `KeyID`, `ShareID`, `KeyHash`, `KeyHint`, `Status`, `FailedAttempts`, `LastVerifiedAt`, `CreatedAt`, `RevokedAt` |
| `Permissions` | Role & granular permissions per Share | `PermissionID`, `ShareID`, `ResourceID`, `ResourceType`, `Role`, `CanView`, `CanPreview`, `CanDownload`, `CanUpload`, `CanRename`, `CanEdit`, `CanDelete`, `CreatedAt`, `UpdatedAt` |
| `GuestSessions` | Isolated anonymous visitor sessions & quotas | `GuestID`, `TokenHash`, `RecoveryCodeHash`, `Label`, `Status`, `FilesCount`, `StorageBytes`, `MaxFiles`, `MaxStorageBytes`, `MaxFileSizeBytes`, `RetentionHours`, `ExpiresAt`, `LastActiveAt`, `CreatedAt`, `BlockedReason` |
| `ActivityLogs` | Audit trail for auth, file, share & cleanup | `LogID`, `ActorType`, `ActorID`, `Action`, `ResourceID`, `ResourceType`, `ResourceName`, `Details`, `WorkspaceType`, `CreatedAt` |
| `FileVersions` | Non-duplicate file & note version snapshots | `VersionID`, `ResourceID`, `ResourceType`, `VersionNumber`, `DriveFileID`, `FileName`, `MimeType`, `FileSizeBytes`, `ChecksumSHA256`, `NoteContent`, `Summary`, `CreatedBy`, `CreatedAt` |
| `Notes` | Rich note category, checklist & attachments | `NoteID`, `FileID`, `OwnerID`, `WorkspaceType`, `ParentFolderID`, `Title`, `NoteCategory`, `ContentMarkdown`, `ChecklistJSON`, `AttachmentsJSON`, `Tags`, `IsFavorite`, `IsVault`, `IsEncrypted`, `EncryptionMeta`, `IsTrash`, `TrashDate`, `CurrentVersion`, `CreatedAt`, `UpdatedAt` |
| `Settings` | Non-secret app configuration | `Key`, `Value`, `Category`, `UpdatedAt` |
| `UploadQueue` | Server-side upload audit & duplicate checks | `QueueID`, `OwnerID`, `WorkspaceType`, `ParentFolderID`, `FileName`, `MimeType`, `FileSizeBytes`, `Status`, `ChecksumSHA256`, `ErrorMessage`, `CreatedAt`, `UpdatedAt` |
| `Comments` | Visitor & owner comments on shared items | `CommentID`, `ShareID`, `ResourceID`, `AuthorLabel`, `AuthorType`, `Body`, `CreatedAt` |
| `Productivity` | Quick Notes, To-Dos, Reminders, Bookmarks, Snippets | `ItemID`, `OwnerID`, `ItemType`, `Title`, `Content`, `Url`, `Language`, `Tags`, `DueAt`, `IsDone`, `IsPinned`, `CreatedAt`, `UpdatedAt` |

---

## 3. API Action Documentation (`doPost` JSON Actions)

All requests are sent as `POST` with `Content-Type: text/plain;charset=utf-8` (Apps Script CORS-safe) and a JSON body `{ "action": "<name>", ... }`. Tokens (`sessionToken`, `vaultToken`, `guestToken`, `shareSessionToken`) are validated server-side.

### A. Authentication & Vault (Owner)
- `ping` — Health check (`{ status, version, timestamp }`).
- `login` `{ password }` — Rate-limited password check; returns `{ sessionToken, expiresAt, user, settings, initialData }` in a single roundtrip.
- `checkSession` `{ sessionToken, vaultToken?, includeData? }` — Validates active session & vault state (optionally returns `settings` + `initialData`).
- `logout` `{ sessionToken }` — Invalidates session and vault tokens.
- `setPassword` `{ sessionToken, context: 'login'|'vault', currentPassword?/currentPin?, password, wrappedKeyPin?, pinSalt?, wrappedKeyRecovery?, recoverySalt? }` — Updates hashed password/PIN and wrapped AES-256-GCM key material (no web password recovery exists).
- `verifyVaultPin` `{ sessionToken, pin }` — Rate-limited PIN check; issues short-lived `vaultToken` and returns wrapped Vault encryption key.
- `lockVault` `{ sessionToken }` — Clears active `vaultToken`.
- `vaultStatus` `{ sessionToken, vaultToken? }` — Reports Vault status.
- `upgradeVaultEncryption` `{ sessionToken, vaultToken, fileId, fileData?|content?, encryptionMeta }` — Replaces legacy unencrypted Vault item with AES-256-GCM ciphertext and purges unencrypted versions.
- **Apps Script Editor-only Reset Helpers (not callable over HTTP):** `setOwnerPasswordFromEditor(newPassword)` and `setVaultPinFromEditor(newPin)` in `code.gs` allow the owner to reset credentials directly from Google Sheets → Extensions → Apps Script if ever forgotten.

### B. Personal Files & Folders (Owner Authenticated; Vault items additionally require `vaultToken`)
- `list` `{ sessionToken, vaultToken? }` — Returns owned `files` and `folders` (excludes Vault items if Vault is locked).
- `upload` `{ sessionToken, vaultToken?, fileData, mimeType, originalFileName, fileName?, description?, tags?, parentFolderId?, duplicatePolicy?, isVault?, isEncrypted?, encryptionMeta? }` — Single-shot upload for files `<= 12 MB`.
- `initResumableUpload` `{ sessionToken, vaultToken?, originalFileName, fileName?, mimeType, fileSizeBytes, description?, tags?, parentFolderId?, duplicatePolicy?, isVault?, isEncrypted?, encryptionMeta? }` — Initiates a Google Drive API v3 resumable upload session (returns opaque `uploadSessionId` + `8 MB` `chunkSize` without size caps).
- `uploadResumableChunk` `{ uploadSessionId, start, end, total, chunkData, sessionToken?, vaultToken? }` — Pushes an aligned binary slice to Google Drive (`308` resume / `200` finalize).
- `cancelResumableUpload` `{ uploadSessionId, sessionToken? }` — Cancels active Drive resumable session.
- `download` / `preview` `{ sessionToken, vaultToken?, fileId }` — Returns base64 payload (up to 15 MB), note markdown, or `{ chunkedDownload: true, chunkSize, fileSizeBytes }` for larger files.
- `downloadChunk` `{ sessionToken, vaultToken?, fileId, start, end, isGuestAdmin? }` — Streams byte ranges from Google Drive (`alt=media`).
- `update` `{ sessionToken, vaultToken?, fileId, fileName?, description?, tags? }`
- `updateMeta` `{ sessionToken, vaultToken?, fileId, key: 'IsFavorite'|'IsVault'|'IsTrash', value }`
- `updateTags` `{ sessionToken, vaultToken?, fileId, tags }`
- `moveFile` `{ sessionToken, vaultToken?, fileId, targetFolderId }`
- `copyFile` `{ sessionToken, vaultToken?, fileId, targetFolderId? }`
- `trashFile` / `restoreFile` / `delete` `{ sessionToken, vaultToken?, fileId }`
- `bulkTrash` / `bulkDeleteForever` `{ sessionToken, vaultToken?, fileIds, folderIds? }`
- `bulkMove` `{ sessionToken, vaultToken?, fileIds, folderIds?, targetFolderId }`
- `emptyTrash` `{ sessionToken, vaultToken? }`
- `createFolder` `{ sessionToken, vaultToken?, parentFolderId?, folderName, description?, color?, icon?, isVault?, getExisting? }`
- `renameFolder` / `updateFolder` `{ sessionToken, vaultToken?, folderId, folderName?, description?, color?, icon? }`
- `moveFolder` `{ sessionToken, vaultToken?, folderId, targetFolderId }` (cycle-checked)
- `copyFolder` `{ sessionToken, vaultToken?, folderId, targetFolderId? }`
- `deleteFolder` `{ sessionToken, vaultToken?, folderId, mode: 'preview'|'trash'|'delete_forever' }`
- `restoreFolder` `{ sessionToken, vaultToken?, folderId }`
- `getFolderArchiveManifest` `{ sessionToken, vaultToken?, folderId }`

### C. Notes & Versions
- `saveNote` `{ sessionToken, vaultToken?, title, content, noteCategory?, checklist?, attachments?, tags?, parentFolderId?, isVault?, isEncrypted?, encryptionMeta? }`
- `updateNote` `{ sessionToken, vaultToken?, fileId, title?, content?, noteCategory?, checklist?, attachments?, tags? }`
- `listNoteVersions` / `listFileVersions` `{ sessionToken, vaultToken?, fileId }`
- `restoreNoteVersion` / `restoreFileVersion` `{ sessionToken, vaultToken?, fileId, versionId }`
- `uploadFileVersion` `{ sessionToken, vaultToken?, fileId, fileData, mimeType, originalFileName? }`

### D. Guest Sharing Workspace (`guest.html` — Open Public & 4-Digit Token Private Sharing)
Guest uploads live completely separately inside Google Drive folder `Document/Guest` and Google Sheets `GuestFiles` & `GuestFolders`:
- **Timelines allowed (strictly validated on backend):** `5m`, `10m`, `1h`, `24h`, `7d`, `1M`. Once `ExpiresAt` passes, the Drive file/folder AND Sheet row are permanently deleted (`purgeExpiredGuestItems_()` + 5-minute trigger `runScheduledCleanup()`).
- **Visibility & Permissions:** `public` (visible in Guest Directory) vs `private` (hidden behind unique 4-digit numeric token hash `TokenHash`); `view` (view/download/ZIP only) vs `edit` (anyone with access can edit, add to folder, or permanently delete).
- `guestReserveToken` `{}` — Reserves an active-unique 4-digit numeric token (`1000`–`9999`, expanding to 5 digits only if active slots fill).
- `guestList` `{ parentFolderId?, accessToken? }` — Returns non-expired Public folders/files at root, or navigates an authorized Public/Token-unlocked folder.
- `guestUnlockByToken` `{ token, clientId? }` — Rate-limited 4-digit token lookup revealing matching active Private files/folders.
- `guestUpload` / `guestInitResumableUpload` / `uploadResumableChunk` — Upload files & folders of any size within Drive storage (files `> 12 MB` stream in 8 MB resumable chunks; executable extensions remain blocked).
- `guestDownload` / `guestPreview` / `guestDownloadChunk` / `guestGetFolderArchiveManifest`
- `guestDeleteFile` / `guestDeleteFolder` / `guestBulkDelete` (requires `AccessMode === 'edit'` + valid Private token if private; permanently deletes Drive items and Sheet rows).

### E. Separated Frontend Pages & Host Setup
- [index.html](file:///d:/AKSBytes/AKSFU/index.html) — Instant Portal page choosing **Personal Workspace** (`personal.html`) or **Guest Sharing** (`guest.html`).
- [personal.html](file:///d:/AKSBytes/AKSFU/personal.html) — Owner-only Personal Archive (password login, encrypted Vault, Notes, Recycle Bin, Storage Analytics, Tools, Owner Guest Uploads Manager). Never auto-loads Guest content; switching to Guest navigates directly to `guest.html`.
- [guest.html](file:///d:/AKSBytes/AKSFU/guest.html) — Standalone open Guest Public/Private Sharing page with 6 exact timelines, Public vs Private (`4-digit` numeric token + one-time popup), View vs Edit permissions, and `Enter token number` unlock bar. Zero Personal state or API access.

### F. Guest Admin, Analytics, Settings, Backup & Productivity (Owner Only)
- `adminListGuests`, `adminPreviewGuestFile`, `adminDownloadGuestFile`, `adminMoveGuestToPersonal`, `adminSetGuestVisibility`, `adminDeleteGuestFile`, `adminDeleteGuestFolder`
- `getSettings`, `updateSetting`, `getStorageStats`, `listActivityLogs`
- `exportBackupMetadata`, `importBackupMetadata`
- `listProductivity`, `saveProductivityItem`, `updateProductivityItem`, `deleteProductivityItem`
- `runCleanupNow`, `getSchemaStatus`, `runMigration`

---

## 4. Deployment & Setup Instructions

1. **Open your existing Google Sheet** (`aks_database` / `Settings`).
2. Go to **Extensions → Apps Script**.
3. **Back up** your current script code locally if you haven't already (`backup_v2/code.gs`).
4. Replace the Apps Script editor contents with the updated [code.gs](file:///d:/AKSBytes/AKSFU/code.gs).
   - Verify `CONFIG.DOCUMENT_FOLDER_ID` matches your existing `AKSFU/Document` Drive folder ID (`1Ec0_7WjA-gSmvZannIp5VSzeIkY3bak3`).
5. **Run Safe Migration & Initialization** in the Apps Script Editor:
   - First select **`migrateDatabase`** from the function dropdown and click **Run** (this creates Drive JSON + Sheet backups `aks_database_backup_v2` and `Settings_backup_v2`, hashes existing credentials into `Users`, locks Drive sharing on legacy private files, and migrates rows idempotently into `Files` and `Notes`).
   - If starting fresh without legacy data, run **`initializeDatabase`**.
6. **Install the 5-Minute Cleanup Trigger**:
   - Select **`setupTriggers`** from the function dropdown and click **Run**. Grant trigger permissions when prompted.
7. **Deploy Updated Web App**:
   - Click **Deploy → Manage deployments → Edit (pencil icon)** on your existing deployment (or **New deployment → Web app**).
   - Execute as: **Me**, Who has access: **Anyone**.
   - Click **Deploy**. If you created a new deployment URL instead of updating the existing one, update `API_URL` at the top of `<script>` in both [personal.html](file:///d:/AKSBytes/AKSFU/personal.html) and [guest.html](file:///d:/AKSBytes/AKSFU/guest.html).
8. **Host & Open**:
   - Host [index.html](file:///d:/AKSBytes/AKSFU/index.html), [personal.html](file:///d:/AKSBytes/AKSFU/personal.html), and [guest.html](file:///d:/AKSBytes/AKSFU/guest.html) together in the same folder/site root.
   - Open [index.html](file:///d:/AKSBytes/AKSFU/index.html) → choose **Personal Workspace** ([personal.html](file:///d:/AKSBytes/AKSFU/personal.html)) to unlock with your owner password, or choose **Guest Sharing** ([guest.html](file:///d:/AKSBytes/AKSFU/guest.html)).

---

## 5. Apps Script Architecture Notes & Practical Limits

- **No App-Level Upload Size Cap (Resumable Drive Chunking):** Files and folders of any size can be uploaded into both Personal and Guest workspaces. Files up to 12 MB upload in a single `doPost` call, while larger files automatically stream in 8 MB binary slices (`32 × 256 KiB`) through server-side Google Drive v3 resumable sessions (`initResumableUpload` / `guestInitResumableUpload` → `uploadResumableChunk`), and downloads > 15 MB stream via `Range` chunks (`downloadChunk` / `guestDownloadChunk`). Only Google Drive's own storage quota and Google's per-account daily upload limits (750 GB/day) apply.
- **Authorization Scopes:** Because chunked uploads/downloads communicate with Google Drive API v3 via `UrlFetchApp` using `ScriptApp.getOAuthToken()`, Apps Script prompts once upon redeployment to authorize external requests (`script.external_request`). Neither `ScriptApp.getOAuthToken()` nor the Drive upload session URI is ever exposed to the browser or Guest visitors.
- **No per-IP address in `doPost(e)`:** Apps Script Web Apps omit client IP headers in `e`. Rate limiting uses `CacheService` action/token buckets.
- **Vault E2E AES-256-GCM encryption:** Browser Web Crypto encrypts Vault files up to 50 MB end-to-end (`HTTPS` or `localhost`); larger Vault files remain strictly server-PIN gated inside the Vault without exhausting browser RAM.

---

## 6. Testing Checklist

- [ ] **Migration & Backup:** Run `migrateDatabase()` on existing v2 sheets; confirm `aks_database_backup_v2`, `Settings_backup_v2`, and Drive JSON backup are created; verify existing files, notes, tags, favorites, and trash records appear intact; run `migrateDatabase()` a second time and verify `skippedExisting` prevents duplicates.
- [ ] **Auth & Security:** Confirm unauthenticated `POST` calls to `list`, `download`, `delete`, `setPassword`, `adminListGuests` return `AUTH_REQUIRED`; verify brute-force rate limit triggers after 8 bad logins; verify `logout` invalidates `sessionToken`.
- [ ] **Vault Security & Encryption:** Confirm `list` returns zero Vault items while Vault is locked; unlock with PIN; upload an encrypted Vault file & note; verify ciphertext stored in Drive; confirm inactivity auto-lock fires and blocks Vault access.
- [ ] **Folders & Files:** Create nested subfolders, customize color/icon, move folder (verify cycle blocked), copy folder, upload folder via directory picker, test duplicate policy (`skip`, `replace`, `rename`), bulk move/download ZIP/trash, delete folder confirmation counts nested items.
- [ ] **Page Separation & Zero Flash:** Open `index.html` → click Personal → unlock `personal.html`; click Guest → verify `guest.html` loads directly with zero Personal files ever appearing.
- [ ] **Guest Upload & Timelines:** Verify exact 6 timelines (`5m`, `10m`, `1h`, `24h`, `7d`, `1M`), `Document/Guest` Drive folder creation, and metadata saved only inside `GuestFiles` / `GuestFolders` Google Sheets.
- [ ] **Public vs Private Token & View vs Edit:** Upload `Public + View Only` (verify everyone sees & downloads, nobody can edit/delete); upload `Private + Editable` folder/file (verify instant 4-digit token + Copy + One-Time popup, hidden from Public list, revealed only via `Enter token number`, Editable works and View-Only returns `403`).
- [ ] **Auto Permanent Expiry Purge:** Verify expired Guest items are permanently deleted from both Drive and `GuestFiles`/`GuestFolders` on cleanup/access without affecting Personal files.
- [ ] **Owner Guest Moderation:** In `personal.html` → Guest Uploads Manager, preview, move Guest file/folder to Personal, or delete guest uploads cleanly.
- [ ] **Notes & Tools:** Test Markdown toolbar, split preview, checklists, autosave, version restore, `.txt`/`.pdf` export, Image resize/compress/convert, Scanner, PDF Merge/Split/Rotate.
- [ ] **Backup & Restore:** Export metadata JSON & full ZIP; restore backup and verify duplicate detection skips existing records.

---

## 7. Backup & Rollback Instructions

### Automated Pre-Migration Backups
1. **Local source rollback:** Copy `backup_v2/index.html` → `index.html` and `backup_v2/code.gs` → Apps Script `Code.gs`, then redeploy Web App.
2. **Google Sheets database rollback:**
   - Open your Google Spreadsheet.
   - `aks_database_backup_v2` and `Settings_backup_v2` contain exact untouched copies of your pre-migration v2 sheets.
   - Rename `aks_database_backup_v2` → `aks_database` (if removed) and `Settings_backup_v2` → `Settings` before redeploying `backup_v2/code.gs`.
3. **JSON Drive snapshot:** Locate `aksfu-pre-migration-backup-*.json` inside the `AKSFU_Backups` folder in Google Drive.
