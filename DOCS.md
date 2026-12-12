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
| `Files` | Logical file/note metadata for Personal & Guest | `FileID`, `DriveFileID`, `OwnerID`, `WorkspaceType`, `ParentFolderID`, `FileName`, `OriginalFileName`, `Description`, `Category`, `MimeType`, `FileSizeBytes`, `FileSize`, `FileLink`, `Tags`, `Visibility`, `IsFavorite`, `IsVault`, `IsEncrypted`, `EncryptionMeta`, `IsTrash`, `TrashDate`, `GuestStatus`, `ChecksumSHA256`, `CurrentVersion`, `NoteContent`, `LastOpenedAt`, `CreatedAt`, `UpdatedAt` |
| `Folders` | Nested folder hierarchy & customization | `FolderID`, `OwnerID`, `WorkspaceType`, `ParentFolderID`, `FolderName`, `Description`, `Color`, `Icon`, `Visibility`, `IsVault`, `IsTrash`, `TrashDate`, `GuestStatus`, `CreatedAt`, `UpdatedAt` |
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
- `upload` `{ sessionToken, vaultToken?, fileData, mimeType, originalFileName, fileName?, description?, tags?, parentFolderId?, duplicatePolicy?, isVault?, isEncrypted?, encryptionMeta? }` — Uploads up to 15 MB, saves `PRIVATE` on Drive, records `FileVersions` & `UploadQueue`.
- `checkDuplicate` `{ sessionToken, vaultToken?, parentFolderId?, fileName?, checksum? }`
- `download` / `preview` `{ sessionToken, vaultToken?, fileId }` — Returns base64 payload (up to 18 MB) or note markdown after ownership & Vault verification.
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

### D. Guest Workspace (Isolated by `guestToken`)
- `createGuestSession` `{ label? }` — Returns `{ guestId, guestToken, recoveryCode, expiresAt, limits }`.
- `recoverGuestSession` `{ guestId?, recoveryCode }` — Issues fresh `guestToken`.
- `guestGetSessionInfo` / `guestList` `{ guestToken }`
- `guestUpload` `{ guestToken, fileData, mimeType, originalFileName, ... }` (5 MB/file, 20 files, 25 MB max, blocked executables).
- `guestDownload` / `guestPreview` `{ guestToken, fileId }`
- `guestCreateFolder` / `guestUpdateFolder` / `guestRenameFolder` / `guestMoveFolder` / `guestDeleteFolder` / `guestRestoreFolder`
- `guestSaveNote` / `guestUpdateNote` / `guestUpdate` / `guestMoveFile` / `guestCopyFile` / `guestTrashFile` / `guestRestoreFile` / `guestDeleteFile`
- `guestBulkTrash` / `guestBulkDelete` / `guestGetFolderArchiveManifest`
- `guestCreateShare` / `guestUpdateShare` / `guestRegenerateShareKey` / `guestListShares` / `guestRevokeShare` — Guests can share their own uploads as Public (listed in Shared Space), Unlisted, or Private (Access Key) with Viewer/Editor permissions and expiry presets (`5m`..`30d`).

### E. Sharing, Access Keys & Shared Workspace
- `createShare` / `share` `{ sessionToken, vaultToken?, resourceType, resourceId, visibility: 'public'|'unlisted'|'private', requiresKey?, expiryPreset: '5m'|'15m'|'20m'|'30m'|'1h'|'24h'|'7d'|'30d'|'never', maxAccessCount?, role: 'viewer'|'editor', permissions?, allowComments? }`
- `listMyShares` / `updateShare` / `revokeShare` / `regenerateShareKey` / `getShareHistory`
- `listPublicShares` `{}` — Public directory of active, non-expired, non-key shares explicitly marked Public by Owner or Guest uploaders.
- `accessShare` `{ shareToken, accessKey?, shareSessionToken? }`
- `verifyShareKey` `{ shareToken, accessKey }`
- `shareListFolder` / `shareGetFolderArchiveManifest` / `shareDownload` / `sharePreview`
- `shareUpload` / `shareEditItem` / `shareCreateFolder` / `shareDeleteItem` / `addShareComment`

### F. Guest Admin, Analytics, Settings, Backup & Productivity (Owner Only)
- `adminListGuests`, `adminPreviewGuestFile`, `adminDownloadGuestFile`, `adminApproveGuestFile`, `adminRejectGuestFile`, `adminMoveGuestToPersonal`, `adminSetGuestVisibility`, `adminDeleteGuestFile`, `adminRevokeGuestShare`, `adminBlockGuestSession`, `adminUnblockGuestSession`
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
   - Click **Deploy**. If you created a new deployment URL instead of updating the existing one, update `API_URL` at the top of `<script>` in [index.html](file:///d:/AKSBytes/AKSFU/index.html).
8. **First Login**:
   - Open [index.html](file:///d:/AKSBytes/AKSFU/index.html), unlock with your existing password (`changeme` if unchanged), and set a strong login password + Vault PIN & recovery question in **Settings**.

---

## 5. Apps Script Architecture Limitations & Practical Alternatives

- **Single-request upload & download ceiling (~15 MB upload / ~18 MB download):** Google Apps Script Web Apps enforce a 50 MB total HTTP request ceiling, 6-minute execution limit, and ~33% Base64 JSON expansion overhead. Files larger than 15 MB cannot be reliably uploaded via `doPost` Base64 JSON and are rejected early with a clear message rather than failing silently. *Alternative:* Split large archives/PDFs or store links in Bookmarks.
- **No per-IP address in `doPost(e)`:** Apps Script Web Apps omit client IP headers in `e`. Rate limiting uses `CacheService` action/share buckets (`owner_login`, `vault_pin`, `share_key_<id>`, `guest_create`).
- **Vault E2E AES-256-GCM encryption requires Web Crypto (`HTTPS` or `localhost`):** If opened over plain `http://` on a LAN IP, browsers disable `crypto.subtle`; AKSFU automatically falls back to server-side PIN-gated protection without falsely claiming encryption.

---

## 6. Testing Checklist

- [ ] **Migration & Backup:** Run `migrateDatabase()` on existing v2 sheets; confirm `aks_database_backup_v2`, `Settings_backup_v2`, and Drive JSON backup are created; verify existing files, notes, tags, favorites, and trash records appear intact; run `migrateDatabase()` a second time and verify `skippedExisting` prevents duplicates.
- [ ] **Auth & Security:** Confirm unauthenticated `POST` calls to `list`, `download`, `delete`, `setPassword`, `adminListGuests` return `AUTH_REQUIRED`; verify brute-force rate limit triggers after 8 bad logins; verify `logout` invalidates `sessionToken`.
- [ ] **Vault Security & Encryption:** Confirm `list` returns zero Vault items while Vault is locked; unlock with PIN; upload an encrypted Vault file & note; verify ciphertext stored in Drive; confirm inactivity auto-lock fires and blocks Vault access.
- [ ] **Folders & Files:** Create nested subfolders, customize color/icon, move folder (verify cycle blocked), copy folder, upload folder via directory picker, test duplicate policy (`skip`, `replace`, `rename`), bulk move/download ZIP/trash, delete folder confirmation counts nested items.
- [ ] **Guest Isolation:** Open Guest Workspace without login; upload files, create folder & note, generate share link; open a second Guest session and verify neither guest can access the other's files or Personal files (`FORBIDDEN`).
- [ ] **Sharing & Expiry:** Create Public share (7d) & Private share with Access Key (`5m`); verify Private share does not appear in `listPublicShares`; test wrong key rate limiting; test Editor permissions (upload/rename/edit vs delete disabled); test `runScheduledCleanup()` expires link without deleting owner's original file.
- [ ] **Guest Admin:** In Personal Workspace → Guest Administration, preview, approve, move guest file to Personal, block abusive session, and verify blocked guest cannot upload or access.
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
