// ============================================================================
//  AKSFU PRO BACKEND — Google Apps Script (v3.0)
//  Secure Personal Archive, Guest Workspace, Public/Private Sharing & Tools
// ============================================================================

// ---------- CONFIGURATION ----------
const CONFIG = {
  DOCUMENT_FOLDER_ID: '1Ec0_7WjA-gSmvZannIp5VSzeIkY3bak3', // Existing AKSFU/Document folder ID
  LEGACY_FILES_SHEET: 'aks_database',
  LEGACY_SETTINGS_SHEET: 'Settings',
  SCHEMA_VERSION: '3.2.0',
  OWNER_ID: 'owner_1',
  TRASH_RETENTION_DAYS: 30,
  SESSION_TTL_HOURS: 12,
  VAULT_TTL_MINUTES: 15,
  GUEST_RETENTION_HOURS: 24,
  SHARE_SESSION_TTL_MINUTES: 120,
  HASH_ITERATIONS: 25,
  INLINE_UPLOAD_THRESHOLD_BYTES: 12 * 1024 * 1024, // Single-shot fast upload up to 12 MB
  RESUMABLE_CHUNK_BYTES: 8 * 1024 * 1024,          // Exact multiple of 256 KiB (32 * 262,144) for Drive resumable uploads
  MAX_SINGLE_REQUEST_BYTES: 34 * 1024 * 1024,      // Safety guard for single-shot non-chunked JSON body
  MAX_INLINE_TRANSFER_BYTES: 15 * 1024 * 1024,     // Files larger than 15 MB stream cleanly via chunked Range downloads
  DOWNLOAD_CHUNK_BYTES: 12 * 1024 * 1024,          // 12 MB Range chunk for large downloads/previews
  MAX_FOLDER_COPY_ITEMS: 50,                       // Guard against GAS timeout on recursive folder copies
  RATE_LIMIT_WINDOW_SEC: 900,
  LOGIN_MAX_ATTEMPTS: 8,
  VAULT_MAX_ATTEMPTS: 5,
  KEY_MAX_ATTEMPTS: 10,
  GUEST_TOKEN_MAX_ATTEMPTS: 10,
  GUEST_CREATE_MAX_PER_WINDOW: 30,
  GUEST_TIMELINES_MS: {
    '5m': 5 * 60 * 1000,
    '10m': 10 * 60 * 1000,
    '1h': 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '1M': 30 * 24 * 60 * 60 * 1000
  },
  BLOCKED_GUEST_EXTENSIONS: [
    'exe', 'bat', 'cmd', 'sh', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'wsf',
    'wsh', 'msi', 'msp', 'dll', 'scr', 'hta', 'com', 'pif', 'lnk', 'cpl', 'reg'
  ],
  BLOCKED_GUEST_MIMES: [
    'application/x-msdownload', 'application/x-msdos-program',
    'application/x-executable', 'application/x-sh', 'application/x-bat',
    'application/x-msi'
  ],
  EXPIRY_PRESETS_MS: {
    '5m': 5 * 60 * 1000,
    '15m': 15 * 60 * 1000,
    '20m': 20 * 60 * 1000,
    '30m': 30 * 60 * 1000,
    '1h': 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000
  }
};

const SHEETS = {
  USERS: 'Users',
  FILES: 'Files',
  FOLDERS: 'Folders',
  GUEST_FILES: 'GuestFiles',
  GUEST_FOLDERS: 'GuestFolders',
  SHARES: 'Shares',
  ACCESS_KEYS: 'AccessKeys',
  PERMISSIONS: 'Permissions',
  GUEST_SESSIONS: 'GuestSessions',
  ACTIVITY_LOGS: 'ActivityLogs',
  FILE_VERSIONS: 'FileVersions',
  NOTES: 'Notes',
  SETTINGS: 'Settings',
  UPLOAD_QUEUE: 'UploadQueue',
  COMMENTS: 'Comments',
  PRODUCTIVITY: 'Productivity'
};

const SCHEMA_DEFINITIONS = {
  Users: [
    'UserID', 'Role', 'DisplayName', 'PasswordHash', 'VaultPinHash',
    'LoginRecoveryHash', 'VaultRecoveryHash', 'VaultWrappedKeyPin',
    'VaultPinSalt', 'VaultWrappedKeyRecovery', 'VaultRecoverySalt',
    'SessionTokenHash', 'SessionExpiresAt', 'VaultTokenHash',
    'VaultExpiresAt', 'NeedsPasswordSetup', 'Status', 'CreatedAt', 'UpdatedAt'
  ],
  Files: [
    'FileID', 'DriveFileID', 'OwnerID', 'WorkspaceType', 'ParentFolderID',
    'FileName', 'OriginalFileName', 'Description', 'Category', 'MimeType',
    'FileSizeBytes', 'FileSize', 'FileLink', 'Tags', 'Visibility',
    'IsFavorite', 'IsVault', 'IsEncrypted', 'EncryptionMeta', 'IsTrash',
    'TrashDate', 'GuestStatus', 'ChecksumSHA256', 'CurrentVersion',
    'NoteContent', 'LastOpenedAt', 'CreatedAt', 'UpdatedAt'
  ],
  Folders: [
    'FolderID', 'OwnerID', 'WorkspaceType', 'ParentFolderID', 'FolderName',
    'Description', 'Color', 'Icon', 'Visibility', 'IsVault', 'IsTrash',
    'TrashDate', 'GuestStatus', 'CreatedAt', 'UpdatedAt'
  ],
  GuestFiles: [
    'FileID', 'DriveFileID', 'ParentFolderID', 'FileName', 'OriginalFileName',
    'Description', 'Tags', 'Category', 'MimeType', 'FileSizeBytes', 'FileSize',
    'NoteContent', 'Visibility', 'AccessMode', 'TokenHash', 'BatchId',
    'TimelineKey', 'ExpiresAt', 'CreatedAt', 'UpdatedAt'
  ],
  GuestFolders: [
    'FolderID', 'DriveFolderID', 'ParentFolderID', 'FolderName', 'Description',
    'Tags', 'Color', 'Icon', 'Visibility', 'AccessMode', 'TokenHash', 'BatchId',
    'TimelineKey', 'ExpiresAt', 'CreatedAt', 'UpdatedAt'
  ],
  Shares: [
    'ShareID', 'ShareToken', 'ResourceID', 'ResourceType', 'OwnerID',
    'OwnerType', 'Title', 'Visibility', 'RequiresKey', 'MaxAccessCount',
    'AccessCount', 'ExpiryPreset', 'ExpiryAt', 'Status', 'AllowComments',
    'CreatedAt', 'UpdatedAt', 'RevokedAt'
  ],
  AccessKeys: [
    'KeyID', 'ShareID', 'KeyHash', 'KeyHint', 'Status',
    'FailedAttempts', 'LastVerifiedAt', 'CreatedAt', 'RevokedAt'
  ],
  Permissions: [
    'PermissionID', 'ShareID', 'ResourceID', 'ResourceType', 'Role',
    'CanView', 'CanPreview', 'CanDownload', 'CanUpload', 'CanRename',
    'CanEdit', 'CanDelete', 'CreatedAt', 'UpdatedAt'
  ],
  GuestSessions: [
    'GuestID', 'TokenHash', 'RecoveryCodeHash', 'Label', 'Status',
    'FilesCount', 'StorageBytes', 'MaxFiles', 'MaxStorageBytes',
    'MaxFileSizeBytes', 'RetentionHours', 'ExpiresAt', 'LastActiveAt',
    'CreatedAt', 'BlockedReason'
  ],
  ActivityLogs: [
    'LogID', 'ActorType', 'ActorID', 'Action', 'ResourceID',
    'ResourceType', 'ResourceName', 'Details', 'WorkspaceType', 'CreatedAt'
  ],
  FileVersions: [
    'VersionID', 'ResourceID', 'ResourceType', 'VersionNumber',
    'DriveFileID', 'FileName', 'MimeType', 'FileSizeBytes',
    'ChecksumSHA256', 'NoteContent', 'Summary', 'CreatedBy', 'CreatedAt'
  ],
  Notes: [
    'NoteID', 'FileID', 'OwnerID', 'WorkspaceType', 'ParentFolderID',
    'Title', 'NoteCategory', 'ContentMarkdown', 'ChecklistJSON',
    'AttachmentsJSON', 'Tags', 'IsFavorite', 'IsVault', 'IsEncrypted',
    'EncryptionMeta', 'IsTrash', 'TrashDate', 'CurrentVersion',
    'CreatedAt', 'UpdatedAt'
  ],
  Settings: [
    'Key', 'Value', 'Category', 'UpdatedAt'
  ],
  UploadQueue: [
    'QueueID', 'OwnerID', 'WorkspaceType', 'ParentFolderID', 'FileName',
    'MimeType', 'FileSizeBytes', 'Status', 'ChecksumSHA256',
    'ErrorMessage', 'CreatedAt', 'UpdatedAt'
  ],
  Comments: [
    'CommentID', 'ShareID', 'ResourceID', 'AuthorLabel', 'AuthorType',
    'Body', 'CreatedAt'
  ],
  Productivity: [
    'ItemID', 'OwnerID', 'ItemType', 'Title', 'Content', 'Url',
    'Language', 'Tags', 'DueAt', 'IsDone', 'IsPinned', 'CreatedAt', 'UpdatedAt'
  ]
};

// ============================================================================
//  ENTRY POINTS
// ============================================================================

let _execTableCache = {};

function resetExecCache_() {
  _execTableCache = {};
}

function invalidateTableCache_(sheetName) {
  delete _execTableCache[sheetName];
  if (sheetName === SHEETS.SHARES || sheetName === SHEETS.PERMISSIONS ||
      sheetName === SHEETS.FILES || sheetName === SHEETS.FOLDERS) {
    try { CacheService.getScriptCache().remove('pub_shares_v3'); } catch (e) {}
  }
  if (sheetName === SHEETS.GUEST_FILES || sheetName === SHEETS.GUEST_FOLDERS) {
    try { CacheService.getScriptCache().remove('pub_guest_root_v3'); } catch (e) {}
  }
}

function doGet(e) {
  resetExecCache_();
  try {
    const params = (e && e.parameter) || {};
    if (params.action === 'health' || params.action === 'ping') {
      return jsonOut({
        status: 'AKSFU Pro backend v3.0 is running',
        version: CONFIG.SCHEMA_VERSION,
        timestamp: new Date().toISOString()
      });
    }
    return jsonOut({
      status: 'AKSFU Pro backend v3.0 is running',
      version: CONFIG.SCHEMA_VERSION,
      note: 'Use POST JSON requests for API actions.'
    });
  } catch (err) {
    return jsonOut({ error: safeErrorMessage_(err) });
  }
}

function doPost(e) {
  resetExecCache_();
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut({ error: 'Empty request body', code: 'BAD_REQUEST' });
    }
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (parseErr) {
      return jsonOut({ error: 'Invalid JSON payload', code: 'BAD_REQUEST' });
    }
    if (!body || typeof body !== 'object' || typeof body.action !== 'string') {
      return jsonOut({ error: 'Missing or invalid action', code: 'BAD_REQUEST' });
    }
    const result = routeAction_(body.action, body);
    return jsonOut(result);
  } catch (err) {
    return jsonOut({
      error: safeErrorMessage_(err),
      code: err && err.code ? err.code : 'INTERNAL_ERROR'
    });
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeErrorMessage_(err) {
  if (!err) return 'Unknown error';
  const msg = err.message ? String(err.message) : String(err);
  return msg.replace(/[\r\n]+/g, ' ').slice(0, 300);
}

function makeError_(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

// ============================================================================
//  ACTION ROUTER & AUTHORIZATION MIDDLEWARE
// ============================================================================

const MUTATING_ACTIONS = new Set([
  'login', 'logout',
  'setPassword', 'verifyVaultPin', 'lockVault', 'updateSetting',
  'upload', 'update', 'updateMeta', 'updateTags', 'trashFile', 'restoreFile',
  'delete', 'bulkTrash', 'bulkDeleteForever', 'bulkMove', 'emptyTrash',
  'moveFile', 'copyFile', 'uploadFileVersion', 'restoreFileVersion',
  'createFolder', 'renameFolder', 'updateFolder', 'moveFolder', 'copyFolder', 'deleteFolder', 'restoreFolder',
  'saveNote', 'updateNote', 'restoreNoteVersion',
  'createShare', 'updateShare', 'revokeShare', 'regenerateShareKey',
  'createGuestSession', 'recoverGuestSession', 'guestUpload', 'guestCreateFolder',
  'guestRenameFolder', 'guestUpdateFolder', 'guestMoveFolder', 'guestDeleteFolder', 'guestRestoreFolder',
  'guestSaveNote', 'guestUpdateNote', 'guestUpdate', 'guestMoveFile', 'guestCopyFile',
  'guestTrashFile', 'guestRestoreFile', 'guestDeleteFile', 'guestCreateShare', 'guestUpdateShare',
  'guestRegenerateShareKey', 'guestRevokeShare',
  'accessShare', 'verifyShareKey', 'shareDownload', 'shareUpload', 'shareEditItem',
  'shareCreateFolder', 'shareDeleteItem', 'addShareComment',
  'adminApproveGuestFile', 'adminRejectGuestFile', 'adminMoveGuestToPersonal',
  'adminSetGuestVisibility', 'adminDeleteGuestFile', 'adminRevokeGuestShare',
  'adminBlockGuestSession', 'adminUnblockGuestSession',
  'upgradeVaultEncryption', 'guestBulkTrash', 'guestBulkDelete',
  'importBackupMetadata', 'saveProductivityItem', 'updateProductivityItem',
  'deleteProductivityItem', 'runCleanupNow', 'runMigration'
]);

function routeAction_(action, body) {
  if (MUTATING_ACTIONS.has(action)) {
    return withScriptLock_(function() {
      return dispatchAction_(action, body);
    });
  }
  return dispatchAction_(action, body);
}

function dispatchAction_(action, body) {
  switch (action) {
    // --- Health & Auth ---
    case 'ping':
      return { success: true, version: CONFIG.SCHEMA_VERSION, timestamp: new Date().toISOString() };
    case 'login':
      return handleLogin_(body);
    case 'logout':
      return handleLogout_(body);
    case 'checkSession':
      return handleCheckSession_(body);

    // --- Public / Shared Workspace (Unauthenticated or Share-Key Authenticated) ---
    case 'listPublicShares':
      return handleListPublicShares_(body);
    case 'accessShare':
      return handleAccessShare_(body);
    case 'verifyShareKey':
      return handleVerifyShareKey_(body);
    case 'sharePreview':
    case 'shareDownload':
      return handleShareDownload_(body, action === 'sharePreview');
    case 'shareListFolder':
      return handleShareListFolder_(body);
    case 'shareGetFolderArchiveManifest':
      return handleShareGetFolderArchiveManifest_(body);
    case 'shareUpload':
      return handleShareUpload_(body);
    case 'shareEditItem':
      return handleShareEditItem_(body);
    case 'shareCreateFolder':
      return handleShareCreateFolder_(body);
    case 'shareDeleteItem':
      return handleShareDeleteItem_(body);
    case 'addShareComment':
      return handleAddShareComment_(body);

    // --- Guest Workspace (Public / Private 4-Digit Token Sharing — No Login Required) ---
    case 'guestReserveToken':
      return handleGuestReserveToken_(body);
    case 'guestList':
      return handleGuestList_(body);
    case 'guestUnlockByToken':
      return handleGuestUnlockByToken_(body);
    case 'guestUpload':
      return handleGuestUpload_(body);
    case 'guestInitResumableUpload':
      return handleGuestInitResumableUpload_(body);
    case 'guestDownload':
    case 'guestPreview':
      return handleGuestDownload_(body, action === 'guestPreview');
    case 'guestDownloadChunk':
      return handleGuestDownloadChunk_(body);
    case 'guestCreateFolder':
      return handleGuestCreateFolder_(body);
    case 'guestRenameFolder':
    case 'guestUpdateFolder':
      return handleGuestUpdateFolder_(body);
    case 'guestDeleteFolder':
      return handleGuestDeleteFolder_(body);
    case 'guestSaveNote':
      return handleGuestSaveNote_(body);
    case 'guestUpdateNote':
      return handleGuestUpdateNote_(body);
    case 'guestUpdate':
      return handleGuestUpdateFile_(body);
    case 'guestDeleteFile':
      return handleGuestDeleteFile_(body);
    case 'guestBulkDelete':
      return handleGuestBulkDelete_(body);
    case 'guestGetFolderArchiveManifest':
      return handleGuestGetFolderArchiveManifest_(body);
    // Compatibility stubs if old client calls session actions
    case 'createGuestSession':
      return { success: true, guestId: 'public_guest', expiresAt: new Date(Date.now() + 24 * 3600000).toISOString() };
    case 'recoverGuestSession':
    case 'guestGetSessionInfo':
      return { success: true, guestId: 'public_guest', status: 'active' };

    // --- Shared Resumable Chunked Upload Protocol (Personal & Guest, unlimited file size!) ---
    case 'initResumableUpload':
      return handleOwnerInitResumableUpload_(body);
    case 'uploadResumableChunk':
      return handleUploadResumableChunk_(body);
    case 'cancelResumableUpload':
      return handleCancelResumableUpload_(body);

    // --- Personal Workspace (Owner Authenticated) ---
    case 'list':
      return handleOwnerList_(body);
    case 'upload':
      return handleOwnerUpload_(body);
    case 'checkDuplicate':
      return handleCheckDuplicate_(body);
    case 'download':
    case 'preview':
      return handleOwnerDownload_(body, action === 'preview');
    case 'downloadChunk':
      return handleOwnerDownloadChunk_(body);
    case 'update':
      return handleOwnerUpdateFile_(body);
    case 'updateMeta':
      return handleOwnerUpdateMeta_(body);
    case 'updateTags':
      return handleOwnerUpdateTags_(body);
    case 'moveFile':
      return handleOwnerMoveFile_(body);
    case 'copyFile':
      return handleOwnerCopyFile_(body);
    case 'trashFile':
      return handleOwnerTrashFile_(body);
    case 'restoreFile':
      return handleOwnerRestoreFile_(body);
    case 'delete':
      return handleOwnerDeleteFile_(body);
    case 'bulkTrash':
      return handleOwnerBulkTrash_(body);
    case 'bulkDeleteForever':
      return handleOwnerBulkDeleteForever_(body);
    case 'bulkMove':
      return handleOwnerBulkMove_(body);
    case 'emptyTrash':
      return handleOwnerEmptyTrash_(body);

    // --- Folders ---
    case 'createFolder':
      return handleOwnerCreateFolder_(body);
    case 'renameFolder':
    case 'updateFolder':
      return handleOwnerUpdateFolder_(body);
    case 'moveFolder':
      return handleOwnerMoveFolder_(body);
    case 'copyFolder':
      return handleOwnerCopyFolder_(body);
    case 'deleteFolder':
      return handleOwnerDeleteFolder_(body);
    case 'restoreFolder':
      return handleOwnerRestoreFolder_(body);
    case 'getFolderArchiveManifest':
      return handleGetFolderArchiveManifest_(body);

    // --- Vault ---
    case 'verifyVaultPin':
      return handleVerifyVaultPin_(body);
    case 'lockVault':
      return handleLockVault_(body);
    case 'vaultStatus':
      return handleVaultStatus_(body);
    case 'upgradeVaultEncryption':
      return handleUpgradeVaultEncryption_(body);

    // --- Notes & Versions ---
    case 'saveNote':
      return handleOwnerSaveNote_(body);
    case 'updateNote':
      return handleOwnerUpdateNote_(body);
    case 'listNoteVersions':
    case 'listFileVersions':
      return handleListVersions_(body);
    case 'restoreNoteVersion':
    case 'restoreFileVersion':
      return handleRestoreVersion_(body);
    case 'uploadFileVersion':
      return handleUploadFileVersion_(body);

    // --- Shares (Owner Management) ---
    case 'share':
    case 'createShare':
      return handleOwnerCreateShare_(body);
    case 'listMyShares':
      return handleOwnerListShares_(body);
    case 'updateShare':
      return handleOwnerUpdateShare_(body);
    case 'revokeShare':
      return handleOwnerRevokeShare_(body);
    case 'regenerateShareKey':
      return handleOwnerRegenerateShareKey_(body);
    case 'getShareHistory':
      return handleGetShareHistory_(body);

    // --- Settings & Account ---
    case 'getSettings':
      return handleGetSettings_(body);
    case 'updateSetting':
      return handleUpdateSetting_(body);
    case 'setPassword':
      return handleSetPassword_(body);

    // --- Analytics, Activity, Backup, Productivity ---
    case 'getStorageStats':
      return handleGetStorageStats_(body);
    case 'listActivityLogs':
      return handleListActivityLogs_(body);
    case 'exportBackupMetadata':
      return handleExportBackupMetadata_(body);
    case 'importBackupMetadata':
      return handleImportBackupMetadata_(body);
    case 'listProductivity':
      return handleListProductivity_(body);
    case 'saveProductivityItem':
      return handleSaveProductivityItem_(body);
    case 'updateProductivityItem':
      return handleUpdateProductivityItem_(body);
    case 'deleteProductivityItem':
      return handleDeleteProductivityItem_(body);

    // --- Guest Admin (Owner Only) ---
    case 'adminListGuests':
      return handleAdminListGuests_(body);
    case 'adminPreviewGuestFile':
    case 'adminDownloadGuestFile':
      return handleAdminDownloadGuestFile_(body);
    case 'adminApproveGuestFile':
      return handleAdminApproveGuestFile_(body);
    case 'adminRejectGuestFile':
      return handleAdminRejectGuestFile_(body);
    case 'adminMoveGuestToPersonal':
      return handleAdminMoveGuestToPersonal_(body);
    case 'adminSetGuestVisibility':
      return handleAdminSetGuestVisibility_(body);
    case 'adminDeleteGuestFile':
      return handleAdminDeleteGuestFile_(body);
    case 'adminDeleteGuestFolder':
      return handleAdminDeleteGuestFolder_(body);
    case 'adminRevokeGuestShare':
      return handleAdminRevokeGuestShare_(body);
    case 'adminBlockGuestSession':
      return handleAdminBlockGuestSession_(body, true);
    case 'adminUnblockGuestSession':
      return handleAdminBlockGuestSession_(body, false);

    // --- Admin Maintenance ---
    case 'runCleanupNow':
      requireOwnerAuth_(body);
      return runScheduledCleanup();
    case 'getSchemaStatus':
      requireOwnerAuth_(body);
      return getSchemaStatus_();
    case 'runMigration':
      requireOwnerAuth_(body);
      return migrateDatabase();

    default:
      return { error: 'Unknown action: ' + String(action), code: 'UNKNOWN_ACTION' };
  }
}

let _scriptLockHeld = false;

function withScriptLock_(fn) {
  if (_scriptLockHeld) return fn();
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(20000);
  if (!acquired) {
    throw makeError_('BUSY', 'Server is busy processing another write. Please retry.');
  }
  _scriptLockHeld = true;
  try {
    return fn();
  } finally {
    _scriptLockHeld = false;
    try { lock.releaseLock(); } catch (e) {}
  }
}

// ============================================================================
//  CRYPTOGRAPHY, HASHING & RATE LIMITING
// ============================================================================

function getServerSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('AKSFU_SERVER_PEPPER');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid() + '-' + Date.now();
    props.setProperty('AKSFU_SERVER_PEPPER', secret);
  }
  return secret;
}

function bytesToHex_(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += ((bytes[i] & 0xff) < 16 ? '0' : '') + (bytes[i] & 0xff).toString(16);
  }
  return out;
}

function sha256Hex_(input) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input || ''),
    Utilities.Charset.UTF_8
  );
  return bytesToHex_(digest);
}

function sha256BytesHex_(bytes) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  return bytesToHex_(digest);
}

function hmacHex_(msg, key) {
  const sig = Utilities.computeHmacSha256Signature(String(msg), String(key));
  return bytesToHex_(sig);
}

function randomHex_(len) {
  const raw = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now() + ':' + Math.random();
  const h1 = hmacHex_(raw, getServerSecret_());
  const h2 = sha256Hex_(h1 + ':' + Math.random() + ':' + Utilities.getUuid());
  return (h1 + h2).slice(0, len || 48);
}

function hashSecret_(plain, iterations) {
  const iter = iterations || CONFIG.HASH_ITERATIONS;
  const salt = randomHex_(24);
  const pepperedKey = getServerSecret_() + ':' + salt;
  let derived = hmacHex_(String(plain || ''), pepperedKey);
  for (let i = 1; i < iter; i++) {
    derived = hmacHex_(derived + ':' + i, pepperedKey);
  }
  return 'v1$' + iter + '$' + salt + '$' + derived;
}

function verifySecret_(plain, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'v1') return false;
  const iter = parseInt(parts[1], 10);
  const salt = parts[2];
  const expected = parts[3];
  if (!iter || !salt || !expected) return false;
  const pepperedKey = getServerSecret_() + ':' + salt;
  let derived = hmacHex_(String(plain || ''), pepperedKey);
  for (let i = 1; i < iter; i++) {
    derived = hmacHex_(derived + ':' + i, pepperedKey);
  }
  return constantTimeEquals_(derived, expected);
}

function hashToken_(token) {
  return sha256Hex_(getServerSecret_() + '|tok|' + String(token || ''));
}

function constantTimeEquals_(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  let diff = s1.length ^ s2.length;
  const maxLen = Math.max(s1.length, s2.length);
  for (let i = 0; i < maxLen; i++) {
    const c1 = i < s1.length ? s1.charCodeAt(i) : 0;
    const c2 = i < s2.length ? s2.charCodeAt(i) : 0;
    diff |= (c1 ^ c2);
  }
  return diff === 0;
}

function generateAccessKey_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seed = randomHex_(32);
  let out = 'AKSFU';
  for (let g = 0; g < 3; g++) {
    out += '-';
    for (let i = 0; i < 4; i++) {
      const hexPair = seed.substr((g * 4 + i) * 2, 2);
      const idx = (parseInt(hexPair, 16) + Math.floor(Math.random() * chars.length)) % chars.length;
      out += chars.charAt(idx);
    }
  }
  return out;
}

function generateRecoveryCode_(prefix) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seed = randomHex_(24);
  let out = (prefix || 'REC');
  for (let g = 0; g < 2; g++) {
    out += '-';
    for (let i = 0; i < 4; i++) {
      const idx = (parseInt(seed.substr((g * 4 + i) * 2, 2), 16) + Math.floor(Math.random() * chars.length)) % chars.length;
      out += chars.charAt(idx);
    }
  }
  return out;
}

function checkRateLimit_(bucket, maxAttempts, windowSec) {
  const cache = CacheService.getScriptCache();
  const raw = cache.get('rl_' + bucket);
  if (!raw) return { allowed: true, remaining: maxAttempts };
  try {
    const rec = JSON.parse(raw);
    const now = Date.now();
    if (rec.lockedUntil && now < rec.lockedUntil) {
      const waitSec = Math.ceil((rec.lockedUntil - now) / 1000);
      return { allowed: false, waitSec: waitSec, remaining: 0 };
    }
    if (rec.count >= maxAttempts) {
      return { allowed: false, waitSec: windowSec || CONFIG.RATE_LIMIT_WINDOW_SEC, remaining: 0 };
    }
    return { allowed: true, remaining: maxAttempts - rec.count };
  } catch (e) {
    return { allowed: true, remaining: maxAttempts };
  }
}

function recordRateFailure_(bucket, maxAttempts, windowSec) {
  const cache = CacheService.getScriptCache();
  const key = 'rl_' + bucket;
  const win = windowSec || CONFIG.RATE_LIMIT_WINDOW_SEC;
  let rec = { count: 0, lockedUntil: 0 };
  const raw = cache.get(key);
  if (raw) {
    try { rec = JSON.parse(raw); } catch (e) {}
  }
  rec.count = (rec.count || 0) + 1;
  if (rec.count >= maxAttempts) {
    rec.lockedUntil = Date.now() + win * 1000;
  }
  cache.put(key, JSON.stringify(rec), win);
  return rec;
}

function clearRateLimit_(bucket) {
  try { CacheService.getScriptCache().remove('rl_' + bucket); } catch (e) {}
}

// ============================================================================
//  SHEET REPOSITORY (HEADER-BASED COLUMN MAPPING) & SCHEMA INITIALIZATION
// ============================================================================

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(sheetName, forceCheck) {
  const ss = getSpreadsheet_();
  const requiredHeaders = SCHEMA_DEFINITIONS[sheetName];
  if (!requiredHeaders) {
    throw makeError_('SCHEMA_ERROR', 'Unknown sheet: ' + sheetName);
  }
  const cache = CacheService.getScriptCache();
  const cacheKey = 'sch_ok_' + sheetName;
  let sheet = ss.getSheetByName(sheetName);
  if (sheet && !forceCheck && cache.get(cacheKey) === CONFIG.SCHEMA_VERSION) {
    return sheet;
  }
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, requiredHeaders.length)
      .setNumberFormat('@')
      .setValues([requiredHeaders]);
    try { cache.put(cacheKey, CONFIG.SCHEMA_VERSION, 3600); } catch (e) {}
    return sheet;
  }
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    sheet.getRange(1, 1, 1, requiredHeaders.length)
      .setNumberFormat('@')
      .setValues([requiredHeaders]);
    try { cache.put(cacheKey, CONFIG.SCHEMA_VERSION, 3600); } catch (e) {}
    return sheet;
  }
  const currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  // Special handling for legacy headerless Settings sheet (do not corrupt until migration)
  if (sheetName === SHEETS.SETTINGS && currentHeaders[0] !== 'Key') {
    return sheet;
  }
  const missing = requiredHeaders.filter(function(h) {
    return currentHeaders.indexOf(h) === -1;
  });
  if (missing.length > 0) {
    const startCol = currentHeaders.length + 1;
    sheet.getRange(1, startCol, 1, missing.length)
      .setNumberFormat('@')
      .setValues([missing]);
  }
  try { cache.put(cacheKey, CONFIG.SCHEMA_VERSION, 3600); } catch (e) {}
  return sheet;
}

function ensureAllSheets_(forceCheck) {
  Object.keys(SCHEMA_DEFINITIONS).forEach(function(name) {
    ensureSheet_(name, forceCheck);
  });
}

function readTable_(sheetName) {
  if (_execTableCache[sheetName]) {
    return _execTableCache[sheetName];
  }
  const sheet = ensureSheet_(sheetName, false);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    const emptyTbl = { sheet: sheet, headers: SCHEMA_DEFINITIONS[sheetName] || [], rows: [] };
    _execTableCache[sheetName] = emptyTbl;
    return emptyTbl;
  }
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(String);
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const rawRow = values[r];
    let hasAny = false;
    const obj = { _rowIndex: r + 1 };
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      const v = rawRow[c];
      if (v !== '' && v !== null && v !== undefined) hasAny = true;
      obj[h] = v === null || v === undefined ? '' : (v instanceof Date ? v.toISOString() : String(v));
    }
    if (hasAny) rows.push(obj);
  }
  const tbl = { sheet: sheet, headers: headers, rows: rows };
  _execTableCache[sheetName] = tbl;
  return tbl;
}

function sanitizeScalar_(val, maxLen) {
  if (val === null || val === undefined) return '';
  let s = String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (maxLen && s.length > maxLen) {
    s = s.slice(0, maxLen);
  }
  return s;
}

function sanitizeTextCell_(val, maxLen) {
  if (val === null || val === undefined) return '';
  let s = String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  if (maxLen && s.length > maxLen) {
    s = s.slice(0, maxLen);
  }
  return s;
}

const MULTILINE_SAFE_COLUMNS = new Set([
  'NoteContent', 'ContentMarkdown', 'ChecklistJSON', 'AttachmentsJSON',
  'EncryptionMeta', 'Content', 'Details', 'Description'
]);

function formatRowForHeaders_(headers, obj) {
  return headers.map(function(h) {
    const raw = obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
    if (MULTILINE_SAFE_COLUMNS.has(h)) {
      return sanitizeTextCell_(raw, 49000);
    }
    return sanitizeScalar_(raw, 2000);
  });
}

function appendRowObj_(sheetName, obj) {
  const sheet = ensureSheet_(sheetName, false);
  const tbl = _execTableCache[sheetName];
  let headers;
  if (tbl && tbl.headers && tbl.headers.length) {
    headers = tbl.headers;
  } else {
    const lastCol = Math.max(sheet.getLastColumn(), 1);
    headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  }
  const rowArr = formatRowForHeaders_(headers, obj);
  const targetRow = sheet.getLastRow() + 1;
  sheet.getRange(targetRow, 1, 1, headers.length)
    .setNumberFormat('@')
    .setValues([rowArr]);
  invalidateTableCache_(sheetName);
  return Object.assign({ _rowIndex: targetRow }, obj);
}

function updateRowObj_(sheetName, rowIndex, headers, currentObj, patchObj) {
  const sheet = ensureSheet_(sheetName, false);
  const merged = Object.assign({}, currentObj, patchObj);
  const rowArr = formatRowForHeaders_(headers, merged);
  sheet.getRange(rowIndex, 1, 1, headers.length)
    .setNumberFormat('@')
    .setValues([rowArr]);
  invalidateTableCache_(sheetName);
  return merged;
}

function deleteRowIndices_(sheet, indices) {
  if (!indices || indices.length === 0) return;
  const sorted = indices.slice().sort(function(a, b) { return b - a; });
  sorted.forEach(function(rowIdx) {
    if (rowIdx >= 2) sheet.deleteRow(rowIdx);
  });
  try { invalidateTableCache_(sheet.getName()); } catch (e) { _execTableCache = {}; }
}

function findOneInTable_(table, colName, val) {
  for (let i = 0; i < table.rows.length; i++) {
    if (table.rows[i][colName] === String(val)) return table.rows[i];
  }
  return null;
}

// ============================================================================
//  DATABASE INITIALIZATION & SAFE NON-DESTRUCTIVE MIGRATION
// ============================================================================

function getDocumentFolderId_() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('AKSFU_DOCUMENT_FOLDER_ID') || CONFIG.DOCUMENT_FOLDER_ID;
}

function getOrCreateAppSubfolder_(name, propKey) {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(propKey);
  if (savedId) {
    try {
      const f = DriveApp.getFolderById(savedId);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  const docFolder = DriveApp.getFolderById(getDocumentFolderId_());
  let parentFolder = docFolder;
  try {
    const parents = docFolder.getParents();
    if (parents.hasNext()) parentFolder = parents.next();
  } catch (e) {}
  const existing = parentFolder.getFoldersByName(name);
  let target;
  if (existing.hasNext()) {
    target = existing.next();
  } else {
    target = parentFolder.createFolder(name);
  }
  props.setProperty(propKey, target.getId());
  return target;
}

function getGuestRootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('AKSFU_GUEST_DOC_SUBFOLDER_ID');
  if (savedId) {
    try {
      const f = DriveApp.getFolderById(savedId);
      if (!f.isTrashed()) return f;
    } catch (e) {}
  }
  const docFolder = DriveApp.getFolderById(getDocumentFolderId_());
  const existing = docFolder.getFoldersByName('Guest');
  let guestFolder;
  if (existing.hasNext()) {
    guestFolder = existing.next();
  } else {
    guestFolder = docFolder.createFolder('Guest');
    try { guestFolder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}
  }
  props.setProperty('AKSFU_GUEST_DOC_SUBFOLDER_ID', guestFolder.getId());
  return guestFolder;
}

function deleteDriveItemPermanently_(driveId, isFolder) {
  if (!driveId) return;
  try {
    if (typeof Drive !== 'undefined' && Drive.Files && Drive.Files.remove) {
      Drive.Files.remove(driveId);
      return;
    }
  } catch (e) {}
  try {
    if (isFolder) DriveApp.getFolderById(driveId).setTrashed(true);
    else DriveApp.getFileById(driveId).setTrashed(true);
  } catch (e) {}
}

function getBackupFolder_() {
  return getOrCreateAppSubfolder_('AKSFU_Backups', 'AKSFU_BACKUP_FOLDER_ID');
}

function ensureBootstrapOwner_() {
  const users = readTable_(SHEETS.USERS);
  let owner = findOneInTable_(users, 'UserID', CONFIG.OWNER_ID);
  if (owner) return owner;

  // Check if legacy Settings exists and needs automatic safe migration
  const ss = getSpreadsheet_();
  const legacyFiles = ss.getSheetByName(CONFIG.LEGACY_FILES_SHEET);
  const legacySettings = ss.getSheetByName(CONFIG.LEGACY_SETTINGS_SHEET);
  if (legacyFiles || (legacySettings && legacySettings.getLastRow() > 0 && String(legacySettings.getRange(1, 1).getValue()) !== 'Key')) {
    migrateDatabase();
    const updatedUsers = readTable_(SHEETS.USERS);
    owner = findOneInTable_(updatedUsers, 'UserID', CONFIG.OWNER_ID);
    if (owner) return owner;
  }

  // Fresh install initialization
  ensureAllSheets_();
  const now = new Date().toISOString();
  const defaultPwHash = hashSecret_('changeme');
  owner = appendRowObj_(SHEETS.USERS, {
    UserID: CONFIG.OWNER_ID,
    Role: 'owner',
    DisplayName: 'Owner',
    PasswordHash: defaultPwHash,
    VaultPinHash: '',
    LoginRecoveryHash: '',
    VaultRecoveryHash: '',
    VaultWrappedKeyPin: '',
    VaultPinSalt: '',
    VaultWrappedKeyRecovery: '',
    VaultRecoverySalt: '',
    SessionTokenHash: '',
    SessionExpiresAt: '',
    VaultTokenHash: '',
    VaultExpiresAt: '',
    NeedsPasswordSetup: 'true',
    Status: 'active',
    CreatedAt: now,
    UpdatedAt: now
  });
  ensureDefaultSettings_();
  return owner;
}

function ensureDefaultSettings_() {
  const tbl = readTable_(SHEETS.SETTINGS);
  const existing = {};
  tbl.rows.forEach(function(r) { existing[r.Key] = r; });
  const defaults = [
    ['darkMode', 'false', 'appearance'],
    ['sortOrder', 'newest', 'appearance'],
    ['viewMode', 'grid', 'appearance'],
    ['vaultAutoLockMinutes', String(CONFIG.VAULT_TTL_MINUTES), 'security'],
    ['guestRetentionHours', String(CONFIG.GUEST_RETENTION_HOURS), 'guest'],
    ['schemaVersion', CONFIG.SCHEMA_VERSION, 'system']
  ];
  const now = new Date().toISOString();
  defaults.forEach(function(d) {
    if (!existing[d[0]]) {
      appendRowObj_(SHEETS.SETTINGS, {
        Key: d[0],
        Value: d[1],
        Category: d[2],
        UpdatedAt: now
      });
    }
  });
}

/**
 * Explicitly initializes all database sheets and triggers-ready defaults without deleting data.
 * Safe to run multiple times from Apps Script Editor.
 */
function initializeDatabase() {
  resetExecCache_();
  return withScriptLock_(function() {
    ensureAllSheets_(true);
    ensureBootstrapOwner_();
    ensureDefaultSettings_();
    try {
      const gf = getGuestRootFolder_();
      setSettingValue_('guestDriveFolderId', gf.getId(), 'guest');
    } catch (e) {}
    logActivity_('system', 'system', 'init_db', '', 'system', 'Database', 'Initialized schema v' + CONFIG.SCHEMA_VERSION, 'personal');
    return { success: true, version: CONFIG.SCHEMA_VERSION };
  });
}

/**
 * Safely backs up legacy sheets (to Drive JSON + Sheet backup tabs) and migrates
 * legacy v2 `aks_database` & `Settings` records into the v3 normalized schema.
 * Idempotent: preserves existing records and skips already-migrated FileIDs.
 */
function migrateDatabase() {
  resetExecCache_();
  return withScriptLock_(function() {
    const ss = getSpreadsheet_();
    const now = new Date().toISOString();
    const stamp = now.replace(/[:.]/g, '-');

    // 1. Read legacy sheets BEFORE modifying anything
    const legacyFilesSheet = ss.getSheetByName(CONFIG.LEGACY_FILES_SHEET);
    const legacySettingsSheet = ss.getSheetByName(CONFIG.LEGACY_SETTINGS_SHEET);

    let legacyFilesRows = [];
    let legacyFilesHeaders = [];
    if (legacyFilesSheet && legacyFilesSheet.getLastRow() >= 1) {
      const vals = legacyFilesSheet.getDataRange().getValues();
      legacyFilesHeaders = vals[0].map(String);
      for (let r = 1; r < vals.length; r++) {
        const obj = {};
        let hasId = false;
        for (let c = 0; c < legacyFilesHeaders.length; c++) {
          const h = legacyFilesHeaders[c];
          if (!h) continue;
          const cell = vals[r][c];
          obj[h] = cell instanceof Date ? cell.toISOString() : (cell === null || cell === undefined ? '' : String(cell));
          if (h === 'FileID' && obj[h]) hasId = true;
        }
        if (hasId) legacyFilesRows.push(obj);
      }
    }

    let legacySettingsMap = {};
    let isLegacySettingsHeaderless = false;
    if (legacySettingsSheet && legacySettingsSheet.getLastRow() >= 1) {
      const sVals = legacySettingsSheet.getDataRange().getValues();
      if (String(sVals[0][0]) !== 'Key') {
        isLegacySettingsHeaderless = true;
        sVals.forEach(function(row) {
          if (row[0]) legacySettingsMap[String(row[0])] = row[1] === null || row[1] === undefined ? '' : String(row[1]);
        });
      } else {
        for (let r = 1; r < sVals.length; r++) {
          if (sVals[r][0]) legacySettingsMap[String(sVals[r][0])] = String(sVals[r][1] || '');
        }
      }
    }

    // 2. Create Drive JSON backup & Sheet backups BEFORE schema changes
    let backupFileId = '';
    try {
      const backupPayload = {
        exportedAt: now,
        reason: 'pre_v3_migration',
        legacyFilesHeaders: legacyFilesHeaders,
        legacyFiles: legacyFilesRows,
        legacySettingsKeys: Object.keys(legacySettingsMap) // redact raw secrets from Drive JSON metadata? Wait: backup is in owner's private Drive folder, keep full recovery copy encrypted/private
      };
      const backupFolder = getBackupFolder_();
      const bFile = backupFolder.createFile(
        Utilities.newBlob(JSON.stringify(backupPayload, null, 2), 'application/json', 'aksfu-pre-migration-backup-' + stamp + '.json')
      );
      bFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
      backupFileId = bFile.getId();
    } catch (e) {
      // Non-fatal if Drive backup folder permission unavailable in mock/restricted test
    }

    const backupSheets = [];
    if (legacyFilesSheet && !ss.getSheetByName('aks_database_backup_v2')) {
      const copyFiles = legacyFilesSheet.copyTo(ss);
      copyFiles.setName('aks_database_backup_v2');
      backupSheets.push('aks_database_backup_v2');
    }
    if (legacySettingsSheet && isLegacySettingsHeaderless && !ss.getSheetByName('Settings_backup_v2')) {
      const copySettings = legacySettingsSheet.copyTo(ss);
      copySettings.setName('Settings_backup_v2');
      backupSheets.push('Settings_backup_v2');
    }

    // 3. Upgrade Settings sheet safely to header-mapped schema (removing plaintext secrets after hashing into Users)
    if (legacySettingsSheet && isLegacySettingsHeaderless) {
      legacySettingsSheet.clear();
      legacySettingsSheet.getRange(1, 1, 1, SCHEMA_DEFINITIONS.Settings.length)
        .setNumberFormat('@')
        .setValues([SCHEMA_DEFINITIONS.Settings]);
    }
    ensureAllSheets_(true);
    resetExecCache_();

    // 4. Create or update Users owner row from legacy credentials
    const usersTable = readTable_(SHEETS.USERS);
    let owner = findOneInTable_(usersTable, 'UserID', CONFIG.OWNER_ID);
    const legacyPw = legacySettingsMap.Password || 'changeme';
    const legacyPin = legacySettingsMap.VaultPin || '';
    const legacyLoginAns = (legacySettingsMap.LoginMovie || '').trim().toLowerCase();
    const legacyVaultAns = (legacySettingsMap.VaultMovie || '').trim().toLowerCase();

    if (!owner) {
      owner = appendRowObj_(SHEETS.USERS, {
        UserID: CONFIG.OWNER_ID,
        Role: 'owner',
        DisplayName: 'Owner',
        PasswordHash: hashSecret_(legacyPw),
        VaultPinHash: legacyPin ? hashSecret_(legacyPin) : '',
        LoginRecoveryHash: legacyLoginAns ? hashSecret_(legacyLoginAns) : '',
        VaultRecoveryHash: legacyVaultAns ? hashSecret_(legacyVaultAns) : '',
        VaultWrappedKeyPin: '',
        VaultPinSalt: '',
        VaultWrappedKeyRecovery: '',
        VaultRecoverySalt: '',
        SessionTokenHash: '',
        SessionExpiresAt: '',
        VaultTokenHash: '',
        VaultExpiresAt: '',
        NeedsPasswordSetup: legacyPw === 'changeme' ? 'true' : 'false',
        Status: 'active',
        CreatedAt: now,
        UpdatedAt: now
      });
    }

    // 5. Re-write non-secret UI settings into new Settings sheet
    const preserveUiKeys = ['darkMode', 'sortOrder', 'viewMode'];
    const settingsTbl = readTable_(SHEETS.SETTINGS);
    const existingSettingsKeys = new Set(settingsTbl.rows.map(function(r) { return r.Key; }));
    preserveUiKeys.forEach(function(k) {
      if (legacySettingsMap[k] !== undefined && !existingSettingsKeys.has(k)) {
        appendRowObj_(SHEETS.SETTINGS, {
          Key: k,
          Value: legacySettingsMap[k],
          Category: 'appearance',
          UpdatedAt: now
        });
      }
    });
    ensureDefaultSettings_();

    // 6. Migrate legacy Files & Notes idempotently using header mapping
    const filesTbl = readTable_(SHEETS.FILES);
    const existingFileIds = new Set(filesTbl.rows.map(function(r) { return r.FileID; }));
    const notesTbl = readTable_(SHEETS.NOTES);
    const existingNoteFileIds = new Set(notesTbl.rows.map(function(r) { return r.FileID; }));

    let migratedFiles = 0;
    let migratedNotes = 0;
    let skippedExisting = 0;
    let securedDriveFiles = 0;

    legacyFilesRows.forEach(function(row) {
      const fileId = row.FileID;
      if (existingFileIds.has(fileId)) {
        skippedExisting++;
        return;
      }
      const isNote = row.Category === 'Note' || String(fileId).indexOf('note_') === 0 || row.MimeType === 'text/markdown';
      const driveFileId = isNote ? '' : fileId;
      let sizeBytes = parseLegacySizeToBytes_(row.FileSize);

      if (!isNote && driveFileId) {
        try {
          const dFile = DriveApp.getFileById(driveFileId);
          if (!sizeBytes) sizeBytes = dFile.getSize();
          // Security fix: revoke automatic public Drive sharing on migrated private files
          dFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
          securedDriveFiles++;
        } catch (e) {}
      }

      const createdAt = row.UploadDate || now;
      const formattedSize = row.FileSize || formatSizeDisplay_(sizeBytes);

      appendRowObj_(SHEETS.FILES, {
        FileID: fileId,
        DriveFileID: driveFileId,
        OwnerID: CONFIG.OWNER_ID,
        WorkspaceType: 'personal',
        ParentFolderID: 'root',
        FileName: row.FileName || 'Untitled',
        OriginalFileName: row.FileName || 'Untitled',
        Description: row.Description || '',
        Category: isNote ? 'Note' : (row.Category || detectCategory_(row.MimeType)),
        MimeType: isNote ? 'text/markdown' : (row.MimeType || 'application/octet-stream'),
        FileSizeBytes: String(sizeBytes),
        FileSize: formattedSize,
        FileLink: '',
        Tags: row.Tags || '',
        Visibility: 'private',
        IsFavorite: String(row.IsFavorite === 'true'),
        IsVault: String(row.IsVault === 'true'),
        IsEncrypted: 'false',
        EncryptionMeta: '',
        IsTrash: String(row.IsTrash === 'true'),
        TrashDate: row.TrashDate || '',
        GuestStatus: '',
        ChecksumSHA256: '',
        CurrentVersion: '1',
        NoteContent: row.NoteContent || '',
        LastOpenedAt: '',
        CreatedAt: createdAt,
        UpdatedAt: createdAt
      });
      migratedFiles++;

      if (isNote && !existingNoteFileIds.has(fileId)) {
        appendRowObj_(SHEETS.NOTES, {
          NoteID: 'nt_' + fileId,
          FileID: fileId,
          OwnerID: CONFIG.OWNER_ID,
          WorkspaceType: 'personal',
          ParentFolderID: 'root',
          Title: row.FileName || 'Untitled Note',
          NoteCategory: 'General',
          ContentMarkdown: row.NoteContent || '',
          ChecklistJSON: '[]',
          AttachmentsJSON: '[]',
          Tags: row.Tags || '',
          IsFavorite: String(row.IsFavorite === 'true'),
          IsVault: String(row.IsVault === 'true'),
          IsEncrypted: 'false',
          EncryptionMeta: '',
          IsTrash: String(row.IsTrash === 'true'),
          TrashDate: row.TrashDate || '',
          CurrentVersion: '1',
          CreatedAt: createdAt,
          UpdatedAt: createdAt
        });
        migratedNotes++;
      }
    });

    // 7. Ensure dedicated Document/Guest Drive folder exists & migrate any legacy WorkspaceType='guest' rows into GuestFiles/GuestFolders
    try {
      const gf = getGuestRootFolder_();
      setSettingValue_('guestDriveFolderId', gf.getId(), 'guest');
    } catch (e) {}

    const guestFilesTbl = readTable_(SHEETS.GUEST_FILES);
    const guestFoldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
    const existingGfIds = new Set(guestFilesTbl.rows.map(function(r) { return r.FileID; }));
    const existingGfldIds = new Set(guestFoldersTbl.rows.map(function(r) { return r.FolderID; }));
    const legacyGuestFolderRowsToDel = [];
    const legacyGuestFileRowsToDel = [];
    const oldFoldersTbl = readTable_(SHEETS.FOLDERS);
    oldFoldersTbl.rows.forEach(function(fr) {
      if (fr.WorkspaceType === 'guest') {
        if (!existingGfldIds.has(fr.FolderID)) {
          appendRowObj_(SHEETS.GUEST_FOLDERS, {
            FolderID: fr.FolderID,
            DriveFolderID: '',
            ParentFolderID: fr.ParentFolderID || 'root',
            FolderName: fr.FolderName || 'Guest Folder',
            Description: fr.Description || '',
            Tags: '',
            Color: fr.Color || '#2F5233',
            Icon: fr.Icon || 'folder',
            Visibility: fr.Visibility === 'private' ? 'private' : 'public',
            AccessMode: 'view',
            TokenHash: '',
            BatchId: '',
            TimelineKey: '24h',
            ExpiresAt: new Date(Date.now() + 24 * 3600000).toISOString(),
            CreatedAt: fr.CreatedAt || now,
            UpdatedAt: fr.UpdatedAt || now
          });
        }
        legacyGuestFolderRowsToDel.push(fr._rowIndex);
      }
    });
    const refreshedFilesTbl = readTable_(SHEETS.FILES);
    refreshedFilesTbl.rows.forEach(function(r) {
      if (r.WorkspaceType === 'guest') {
        if (!existingGfIds.has(r.FileID)) {
          appendRowObj_(SHEETS.GUEST_FILES, {
            FileID: r.FileID,
            DriveFileID: r.DriveFileID || '',
            ParentFolderID: r.ParentFolderID || 'root',
            FileName: r.FileName || 'Untitled',
            OriginalFileName: r.OriginalFileName || r.FileName || 'Untitled',
            Description: r.Description || '',
            Tags: r.Tags || '',
            Category: r.Category || 'Other',
            MimeType: r.MimeType || 'application/octet-stream',
            FileSizeBytes: r.FileSizeBytes || '0',
            FileSize: r.FileSize || '0 B',
            NoteContent: r.NoteContent || '',
            Visibility: r.Visibility === 'private' ? 'private' : 'public',
            AccessMode: 'view',
            TokenHash: '',
            BatchId: '',
            TimelineKey: '24h',
            ExpiresAt: new Date(Date.now() + 24 * 3600000).toISOString(),
            CreatedAt: r.CreatedAt || now,
            UpdatedAt: r.UpdatedAt || now
          });
        }
        legacyGuestFileRowsToDel.push(r._rowIndex);
      }
    });
    deleteRowIndices_(refreshedFilesTbl.sheet, legacyGuestFileRowsToDel);
    deleteRowIndices_(oldFoldersTbl.sheet, legacyGuestFolderRowsToDel);

    logActivity_(
      'system', 'system', 'migrate', '', 'system', 'Migration v3.0',
      'Migrated ' + migratedFiles + ' files, ' + migratedNotes + ' notes, secured ' + securedDriveFiles + ' Drive files',
      'personal'
    );

    return {
      success: true,
      schemaVersion: CONFIG.SCHEMA_VERSION,
      migratedFiles: migratedFiles,
      migratedNotes: migratedNotes,
      skippedExisting: skippedExisting,
      securedDriveFiles: securedDriveFiles,
      backupFileId: backupFileId,
      backupSheets: backupSheets
    };
  });
}

function getSchemaStatus_() {
  const ss = getSpreadsheet_();
  const status = {};
  Object.keys(SCHEMA_DEFINITIONS).forEach(function(name) {
    const sh = ss.getSheetByName(name);
    status[name] = sh ? { exists: true, rows: Math.max(0, sh.getLastRow() - 1) } : { exists: false, rows: 0 };
  });
  return { success: true, version: CONFIG.SCHEMA_VERSION, tables: status };
}

// ============================================================================
//  OWNER AUTHENTICATION, SESSIONS, VAULT & PASSWORD RECOVERY
// ============================================================================

function requireOwnerAuth_(body) {
  const token = body && body.sessionToken ? String(body.sessionToken) : '';
  if (!token) {
    throw makeError_('AUTH_REQUIRED', 'Authentication required. Please log in.');
  }
  const users = readTable_(SHEETS.USERS);
  const owner = findOneInTable_(users, 'UserID', CONFIG.OWNER_ID);
  if (!owner || owner.Status !== 'active' || !owner.SessionTokenHash || !owner.SessionExpiresAt) {
    throw makeError_('AUTH_REQUIRED', 'Session not found. Please log in again.');
  }
  if (new Date(owner.SessionExpiresAt).getTime() <= Date.now()) {
    throw makeError_('AUTH_REQUIRED', 'Session expired. Please log in again.');
  }
  const incomingHash = hashToken_(token);
  if (!constantTimeEquals_(incomingHash, owner.SessionTokenHash)) {
    throw makeError_('AUTH_REQUIRED', 'Invalid session token.');
  }
  return { owner: owner, usersTable: users };
}

function isVaultTokenValid_(owner, vaultToken) {
  if (!vaultToken || !owner || !owner.VaultTokenHash || !owner.VaultExpiresAt) return false;
  if (new Date(owner.VaultExpiresAt).getTime() <= Date.now()) return false;
  return constantTimeEquals_(hashToken_(String(vaultToken)), owner.VaultTokenHash);
}

function requireVaultAuth_(body) {
  const ctx = requireOwnerAuth_(body);
  if (!isVaultTokenValid_(ctx.owner, body.vaultToken)) {
    throw makeError_('VAULT_LOCKED', 'Vault is locked or session timed out. Enter Vault PIN to unlock.');
  }
  // Sliding inactivity refresh
  const mins = parseInt(getSettingValue_('vaultAutoLockMinutes', String(CONFIG.VAULT_TTL_MINUTES)), 10) || CONFIG.VAULT_TTL_MINUTES;
  const nextExp = new Date(Date.now() + mins * 60 * 1000).toISOString();
  updateRowObj_(SHEETS.USERS, ctx.owner._rowIndex, ctx.usersTable.headers, ctx.owner, {
    VaultExpiresAt: nextExp,
    UpdatedAt: new Date().toISOString()
  });
  ctx.owner.VaultExpiresAt = nextExp;
  return ctx;
}

function handleLogin_(body) {
  const rl = checkRateLimit_('owner_login', CONFIG.LOGIN_MAX_ATTEMPTS, CONFIG.RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return {
      success: false,
      error: 'Too many failed login attempts. Try again in ' + rl.waitSec + 's.',
      code: 'RATE_LIMITED'
    };
  }
  const owner = ensureBootstrapOwner_();
  const pw = body.password !== undefined ? String(body.password) : '';
  if (!pw || !verifySecret_(pw, owner.PasswordHash)) {
    recordRateFailure_('owner_login', CONFIG.LOGIN_MAX_ATTEMPTS, CONFIG.RATE_LIMIT_WINDOW_SEC);
    logActivity_('owner', CONFIG.OWNER_ID, 'login_fail', '', 'auth', 'Owner Login', 'Invalid password attempt', 'personal');
    return { success: false, error: 'Incorrect password.' };
  }
  clearRateLimit_('owner_login');
  const token = randomHex_(48);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONFIG.SESSION_TTL_HOURS * 3600 * 1000).toISOString();
  const usersTable = readTable_(SHEETS.USERS);
  const freshOwner = findOneInTable_(usersTable, 'UserID', CONFIG.OWNER_ID);
  updateRowObj_(SHEETS.USERS, freshOwner._rowIndex, usersTable.headers, freshOwner, {
    SessionTokenHash: hashToken_(token),
    SessionExpiresAt: expiresAt,
    VaultTokenHash: '',
    VaultExpiresAt: '',
    UpdatedAt: now.toISOString()
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'login', '', 'auth', 'Owner Login', 'Authenticated session started', 'personal');
  return {
    success: true,
    sessionToken: token,
    expiresAt: expiresAt,
    user: {
      userId: freshOwner.UserID,
      displayName: freshOwner.DisplayName || 'Owner',
      hasVaultPin: Boolean(freshOwner.VaultPinHash),
      needsPasswordSetup: freshOwner.NeedsPasswordSetup === 'true'
    },
    settings: getAllSettingsInternal_(),
    initialData: listWorkspaceItems_('personal', CONFIG.OWNER_ID, false)
  };
}

function handleCheckSession_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const res = {
    success: true,
    authenticated: true,
    vaultUnlocked: vaultUnlocked,
    vaultExpiresAt: vaultUnlocked ? ctx.owner.VaultExpiresAt : '',
    user: {
      userId: ctx.owner.UserID,
      displayName: ctx.owner.DisplayName || 'Owner',
      hasVaultPin: Boolean(ctx.owner.VaultPinHash),
      needsPasswordSetup: ctx.owner.NeedsPasswordSetup === 'true'
    }
  };
  if (body.includeData) {
    res.settings = getAllSettingsInternal_();
    res.initialData = listWorkspaceItems_('personal', CONFIG.OWNER_ID, vaultUnlocked);
  }
  return res;
}

function handleLogout_(body) {
  const ctx = requireOwnerAuth_(body);
  updateRowObj_(SHEETS.USERS, ctx.owner._rowIndex, ctx.usersTable.headers, ctx.owner, {
    SessionTokenHash: '',
    SessionExpiresAt: '',
    VaultTokenHash: '',
    VaultExpiresAt: '',
    UpdatedAt: new Date().toISOString()
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'logout', '', 'auth', 'Owner Logout', 'Session terminated', 'personal');
  return { success: true };
}

function handleVerifyVaultPin_(body) {
  const ctx = requireOwnerAuth_(body);
  const rl = checkRateLimit_('vault_pin', CONFIG.VAULT_MAX_ATTEMPTS, CONFIG.RATE_LIMIT_WINDOW_SEC);
  if (!rl.allowed) {
    return {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Too many Vault PIN attempts. Try again in ' + rl.waitSec + 's.'
    };
  }
  if (!ctx.owner.VaultPinHash) {
    return {
      success: false,
      needsVaultSetup: true,
      error: 'Vault PIN is not configured yet. Set a Vault PIN in Settings.'
    };
  }
  const pin = body.pin !== undefined ? String(body.pin) : '';
  if (!pin || !verifySecret_(pin, ctx.owner.VaultPinHash)) {
    recordRateFailure_('vault_pin', CONFIG.VAULT_MAX_ATTEMPTS, CONFIG.RATE_LIMIT_WINDOW_SEC);
    logActivity_('owner', CONFIG.OWNER_ID, 'vault_fail', '', 'vault', 'Vault Unlock', 'Incorrect Vault PIN', 'personal');
    return { success: false, error: 'Incorrect PIN' };
  }
  clearRateLimit_('vault_pin');
  const vaultToken = randomHex_(48);
  const mins = parseInt(getSettingValue_('vaultAutoLockMinutes', String(CONFIG.VAULT_TTL_MINUTES)), 10) || CONFIG.VAULT_TTL_MINUTES;
  const vaultExpiresAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
  updateRowObj_(SHEETS.USERS, ctx.owner._rowIndex, ctx.usersTable.headers, ctx.owner, {
    VaultTokenHash: hashToken_(vaultToken),
    VaultExpiresAt: vaultExpiresAt,
    UpdatedAt: new Date().toISOString()
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'vault_unlock', '', 'vault', 'Vault Unlock', 'Vault unlocked', 'personal');
  return {
    success: true,
    vaultToken: vaultToken,
    vaultExpiresAt: vaultExpiresAt,
    autoLockMinutes: mins,
    vaultCrypto: {
      wrappedKeyPin: ctx.owner.VaultWrappedKeyPin || '',
      pinSalt: ctx.owner.VaultPinSalt || '',
      wrappedKeyRecovery: ctx.owner.VaultWrappedKeyRecovery || '',
      recoverySalt: ctx.owner.VaultRecoverySalt || ''
    }
  };
}

function handleLockVault_(body) {
  const ctx = requireOwnerAuth_(body);
  updateRowObj_(SHEETS.USERS, ctx.owner._rowIndex, ctx.usersTable.headers, ctx.owner, {
    VaultTokenHash: '',
    VaultExpiresAt: '',
    UpdatedAt: new Date().toISOString()
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'vault_lock', '', 'vault', 'Vault Lock', 'Vault locked', 'personal');
  return { success: true };
}

function handleVaultStatus_(body) {
  const ctx = requireOwnerAuth_(body);
  const unlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  return {
    success: true,
    hasVaultPin: Boolean(ctx.owner.VaultPinHash),
    unlocked: unlocked,
    vaultExpiresAt: unlocked ? ctx.owner.VaultExpiresAt : '',
    hasVaultCrypto: Boolean(ctx.owner.VaultWrappedKeyPin)
  };
}

function handleUpgradeVaultEncryption_(body) {
  requireVaultAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  if (found.row.IsVault !== 'true') {
    throw makeError_('BAD_REQUEST', 'File is not in Vault.');
  }
  const now = new Date().toISOString();
  if (found.row.Category === 'Note') {
    const content = String(body.content || '');
    const checksum = sha256Hex_(found.row.FileName + '\n' + content);
    const encMeta = body.encryptionMeta ? (typeof body.encryptionMeta === 'string' ? body.encryptionMeta : JSON.stringify(body.encryptionMeta)) : '';
    updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, {
      IsEncrypted: 'true', EncryptionMeta: encMeta, NoteContent: content, ChecksumSHA256: checksum, UpdatedAt: now
    });
    const notesTbl = readTable_(SHEETS.NOTES);
    const nRow = findOneInTable_(notesTbl, 'FileID', found.row.FileID);
    if (nRow) {
      updateRowObj_(SHEETS.NOTES, nRow._rowIndex, notesTbl.headers, nRow, {
        IsEncrypted: 'true', EncryptionMeta: encMeta, ContentMarkdown: content, UpdatedAt: now
      });
    }
    // Purge plaintext note versions
    const verTbl = readTable_(SHEETS.FILE_VERSIONS);
    const purgeIdx = verTbl.rows.filter(function(v) { return v.ResourceID === found.row.FileID; }).map(function(v) { return v._rowIndex; });
    deleteRowIndices_(verTbl.sheet, purgeIdx);
    logActivity_('owner', CONFIG.OWNER_ID, 'vault_encrypt', found.row.FileID, 'note', found.row.FileName, 'Upgraded to AES-256-GCM', 'personal');
    return { success: true };
  }

  if (!body.fileData) throw makeError_('BAD_REQUEST', 'Encrypted payload required.');
  const decoded = Utilities.base64Decode(body.fileData);
  if (decoded.length > CONFIG.MAX_SINGLE_REQUEST_BYTES) throw makeError_('FILE_TOO_LARGE', 'Single-request encryption upgrade exceeds safe payload size.');
  const docFolder = DriveApp.getFolderById(getDocumentFolderId_());
  const encBlob = Utilities.newBlob(decoded, 'application/octet-stream', found.row.FileName + '.aksenc');
  const newDriveFile = docFolder.createFile(encBlob);
  try { newDriveFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}

  if (found.row.DriveFileID) {
    try { DriveApp.getFileById(found.row.DriveFileID).setTrashed(true); } catch (e) {}
  }
  // Remove plaintext file versions so no unencrypted copy remains
  const verTbl = readTable_(SHEETS.FILE_VERSIONS);
  const purgeIdx = [];
  verTbl.rows.forEach(function(v) {
    if (v.ResourceID === found.row.FileID) {
      if (v.DriveFileID && v.DriveFileID !== newDriveFile.getId()) {
        try { DriveApp.getFileById(v.DriveFileID).setTrashed(true); } catch (e) {}
      }
      purgeIdx.push(v._rowIndex);
    }
  });
  deleteRowIndices_(verTbl.sheet, purgeIdx);

  const encMeta = body.encryptionMeta ? (typeof body.encryptionMeta === 'string' ? body.encryptionMeta : JSON.stringify(body.encryptionMeta)) : '';
  const updated = updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, {
    DriveFileID: newDriveFile.getId(),
    IsEncrypted: 'true',
    EncryptionMeta: encMeta,
    FileSizeBytes: String(decoded.length),
    FileSize: formatSizeDisplay_(decoded.length),
    ChecksumSHA256: sha256BytesHex_(decoded),
    UpdatedAt: now
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'vault_encrypt', found.row.FileID, 'file', found.row.FileName, 'Upgraded to AES-256-GCM', 'personal');
  return { success: true, file: sanitizeFileDto_(updated, false) };
}

/**
 * Owner-only helper runnable directly from Google Sheets -> Extensions -> Apps Script Editor
 * (never exposed over HTTP API). Use this if you ever forget your login password.
 */
function setOwnerPasswordFromEditor(newPassword) {
  resetExecCache_();
  return withScriptLock_(function() {
    const pw = String(newPassword || '').trim();
    if (pw.length < 4) throw new Error('Password must be at least 4 characters.');
    const owner = ensureBootstrapOwner_();
    const users = readTable_(SHEETS.USERS);
    updateRowObj_(SHEETS.USERS, owner._rowIndex, users.headers, owner, {
      PasswordHash: hashSecret_(pw),
      NeedsPasswordSetup: 'false',
      SessionTokenHash: '',
      SessionExpiresAt: '',
      UpdatedAt: new Date().toISOString()
    });
    return { success: true, message: 'Owner login password updated from Script Editor.' };
  });
}

/**
 * Owner-only helper runnable directly from Apps Script Editor to reset Vault PIN.
 */
function setVaultPinFromEditor(newPin) {
  resetExecCache_();
  return withScriptLock_(function() {
    const pin = String(newPin || '').trim();
    if (!/^\d{4,8}$/.test(pin)) throw new Error('Vault PIN must be 4 to 8 digits.');
    const owner = ensureBootstrapOwner_();
    const users = readTable_(SHEETS.USERS);
    updateRowObj_(SHEETS.USERS, owner._rowIndex, users.headers, owner, {
      VaultPinHash: hashSecret_(pin),
      VaultTokenHash: '',
      VaultExpiresAt: '',
      UpdatedAt: new Date().toISOString()
    });
    return { success: true, message: 'Vault PIN updated from Script Editor.' };
  });
}

function handleSetPassword_(body) {
  const ctx = requireOwnerAuth_(body);
  const now = new Date().toISOString();
  if (body.context === 'login') {
    const pw = body.password !== undefined ? String(body.password) : '';
    if (pw.length < 4) return { error: 'Password must be at least 4 characters.' };
    if (ctx.owner.NeedsPasswordSetup !== 'true') {
      const curr = body.currentPassword !== undefined ? String(body.currentPassword) : '';
      if (!curr || !verifySecret_(curr, ctx.owner.PasswordHash)) {
        return { error: 'Current password is required and must match.' };
      }
    }
    const patch = {
      PasswordHash: hashSecret_(pw),
      NeedsPasswordSetup: 'false',
      UpdatedAt: now
    };
    if (body.answer && body.answer.trim()) {
      patch.LoginRecoveryHash = hashSecret_(body.answer.trim().toLowerCase());
    }
    updateRowObj_(SHEETS.USERS, ctx.owner._rowIndex, ctx.usersTable.headers, ctx.owner, patch);
    logActivity_('owner', CONFIG.OWNER_ID, 'password_change', '', 'auth', 'Login Password', 'Updated login password', 'personal');
    return { success: true };
  }
  if (body.context === 'vault') {
    const pin = body.password !== undefined ? String(body.password).trim() : '';
    if (!/^\d{4,8}$/.test(pin)) return { error: 'Vault PIN must be 4 to 8 digits.' };
    if (ctx.owner.VaultPinHash) {
      const unlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
      const currPinOk = body.currentPin && verifySecret_(String(body.currentPin), ctx.owner.VaultPinHash);
      if (!unlocked && !currPinOk) {
        return { error: 'Unlock the Vault or provide your current Vault PIN first.' };
      }
    }
    const patch = {
      VaultPinHash: hashSecret_(pin),
      UpdatedAt: now
    };
    if (body.answer && body.answer.trim()) {
      patch.VaultRecoveryHash = hashSecret_(body.answer.trim().toLowerCase());
    }
    if (body.wrappedKeyPin !== undefined) patch.VaultWrappedKeyPin = String(body.wrappedKeyPin);
    if (body.pinSalt !== undefined) patch.VaultPinSalt = String(body.pinSalt);
    if (body.wrappedKeyRecovery !== undefined) patch.VaultWrappedKeyRecovery = String(body.wrappedKeyRecovery);
    if (body.recoverySalt !== undefined) patch.VaultRecoverySalt = String(body.recoverySalt);
    updateRowObj_(SHEETS.USERS, ctx.owner._rowIndex, ctx.usersTable.headers, ctx.owner, patch);
    logActivity_('owner', CONFIG.OWNER_ID, 'vault_pin_change', '', 'vault', 'Vault PIN', 'Updated Vault PIN', 'personal');
    return { success: true };
  }
  return { error: 'Unknown context' };
}

// ============================================================================
//  HELPERS: CATEGORIES, SIZES, SANITIZATION, DUPLICATES, FOLDERS
// ============================================================================

function detectCategory_(mimeType, fileName) {
  const m = String(mimeType || '').toLowerCase();
  const n = String(fileName || '').toLowerCase();
  if (m.indexOf('audio') !== -1 || /\.(mp3|wav|ogg|m4a|webm|aac|flac)$/.test(n)) return 'Voice';
  if (m.indexOf('image') !== -1 || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return 'Image';
  if (m.indexOf('pdf') !== -1 || /\.pdf$/.test(n)) return 'PDF';
  if (m.indexOf('word') !== -1 || m.indexOf('document') !== -1 ||
      m.indexOf('text') !== -1 || m.indexOf('sheet') !== -1 ||
      m.indexOf('presentation') !== -1 || m.indexOf('json') !== -1 ||
      m.indexOf('csv') !== -1 ||
      /\.(docx?|xlsx?|pptx?|txt|md|csv|json|rtf|odt)$/.test(n)) return 'Doc';
  return 'Other';
}

function parseLegacySizeToBytes_(sizeStr) {
  if (!sizeStr) return 0;
  const s = String(sizeStr).trim().toUpperCase();
  const num = parseFloat(s);
  if (isNaN(num)) return 0;
  if (s.indexOf('GB') !== -1) return Math.round(num * 1024 * 1024 * 1024);
  if (s.indexOf('MB') !== -1) return Math.round(num * 1024 * 1024);
  if (s.indexOf('KB') !== -1) return Math.round(num * 1024);
  if (s.indexOf('B') !== -1) return Math.round(num);
  return Math.round(num * 1024);
}

function formatSizeDisplay_(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / (1024 * 1024)).toFixed(2) + ' MB';
}

function utf8ByteLength_(str) {
  if (!str) return 0;
  return Utilities.newBlob(String(str), 'text/plain').getBytes().length;
}

function getFileExtension_(name) {
  const s = String(name || '');
  const idx = s.lastIndexOf('.');
  return idx > 0 ? s.slice(idx + 1).toLowerCase() : '';
}

function validateGuestFileSafety_(fileName, mimeType) {
  const ext = getFileExtension_(fileName);
  if (CONFIG.BLOCKED_GUEST_EXTENSIONS.indexOf(ext) !== -1) {
    throw makeError_('BLOCKED_FILE_TYPE', 'Executable or script file type (.' + ext + ') is blocked in Guest Workspace.');
  }
  const m = String(mimeType || '').toLowerCase();
  if (CONFIG.BLOCKED_GUEST_MIMES.indexOf(m) !== -1) {
    throw makeError_('BLOCKED_FILE_TYPE', 'MIME type (' + m + ') is not allowed in Guest Workspace.');
  }
}

function sanitizeFileDto_(row, includeDriveId) {
  return {
    FileID: row.FileID,
    DriveFileID: includeDriveId ? row.DriveFileID : '',
    OwnerID: row.OwnerID,
    WorkspaceType: row.WorkspaceType || 'personal',
    ParentFolderID: row.ParentFolderID || 'root',
    FileName: row.FileName,
    OriginalFileName: row.OriginalFileName || row.FileName,
    Description: row.Description || '',
    Category: row.Category || 'Other',
    MimeType: row.MimeType || 'application/octet-stream',
    FileSizeBytes: parseInt(row.FileSizeBytes, 10) || parseLegacySizeToBytes_(row.FileSize),
    FileSize: row.FileSize || formatSizeDisplay_(parseInt(row.FileSizeBytes, 10) || 0),
    UploadDate: row.CreatedAt || '',
    CreatedAt: row.CreatedAt || '',
    UpdatedAt: row.UpdatedAt || row.CreatedAt || '',
    LastOpenedAt: row.LastOpenedAt || '',
    Tags: row.Tags || '',
    Visibility: row.Visibility || 'private',
    IsFavorite: String(row.IsFavorite === 'true'),
    IsVault: String(row.IsVault === 'true'),
    IsEncrypted: String(row.IsEncrypted === 'true'),
    EncryptionMeta: row.EncryptionMeta || '',
    IsTrash: String(row.IsTrash === 'true'),
    TrashDate: row.TrashDate || '',
    GuestStatus: row.GuestStatus || '',
    ChecksumSHA256: row.ChecksumSHA256 || '',
    CurrentVersion: parseInt(row.CurrentVersion, 10) || 1,
    NoteContent: row.NoteContent || ''
  };
}

function sanitizeFolderDto_(row) {
  return {
    FolderID: row.FolderID,
    OwnerID: row.OwnerID,
    WorkspaceType: row.WorkspaceType || 'personal',
    ParentFolderID: row.ParentFolderID || 'root',
    FolderName: row.FolderName,
    Description: row.Description || '',
    Color: row.Color || '#2F5233',
    Icon: row.Icon || 'folder',
    Visibility: row.Visibility || 'private',
    IsVault: String(row.IsVault === 'true'),
    IsTrash: String(row.IsTrash === 'true'),
    TrashDate: row.TrashDate || '',
    GuestStatus: row.GuestStatus || '',
    CreatedAt: row.CreatedAt || '',
    UpdatedAt: row.UpdatedAt || ''
  };
}

function assertFolderAccessible_(foldersTbl, parentFolderId, workspaceType, ownerId, isVault) {
  const pid = parentFolderId || 'root';
  if (pid === 'root') return 'root';
  const f = findOneInTable_(foldersTbl, 'FolderID', pid);
  if (!f || f.WorkspaceType !== workspaceType || f.OwnerID !== ownerId || f.IsTrash === 'true') {
    throw makeError_('NOT_FOUND', 'Destination folder not found or unavailable.');
  }
  if (isVault !== undefined && String(isVault) === 'true' && f.IsVault !== 'true' && workspaceType === 'personal') {
    // Allow vault items inside root or vault folders; keep consistent
  }
  return pid;
}

function isDescendantFolder_(foldersRows, candidateId, ancestorId) {
  if (!candidateId || candidateId === 'root') return false;
  if (candidateId === ancestorId) return true;
  const byId = {};
  foldersRows.forEach(function(r) { byId[r.FolderID] = r; });
  let cur = byId[candidateId];
  let guard = 0;
  while (cur && cur.ParentFolderID && cur.ParentFolderID !== 'root' && guard < 100) {
    if (cur.ParentFolderID === ancestorId) return true;
    cur = byId[cur.ParentFolderID];
    guard++;
  }
  return false;
}

function collectSubtreeFolderIds_(foldersRows, rootFolderId, workspaceType, ownerId) {
  const ids = [rootFolderId];
  const queue = [rootFolderId];
  let guard = 0;
  while (queue.length > 0 && guard < 500) {
    const cur = queue.shift();
    foldersRows.forEach(function(r) {
      if (r.WorkspaceType === workspaceType && r.OwnerID === ownerId && r.ParentFolderID === cur) {
        if (ids.indexOf(r.FolderID) === -1) {
          ids.push(r.FolderID);
          queue.push(r.FolderID);
        }
      }
    });
    guard++;
  }
  return ids;
}

function logActivity_(actorType, actorId, action, resourceId, resourceType, resourceName, details, workspaceType) {
  try {
    appendRowObj_(SHEETS.ACTIVITY_LOGS, {
      LogID: 'log_' + randomHex_(16),
      ActorType: actorType || 'system',
      ActorID: actorId || '',
      Action: action || '',
      ResourceID: resourceId || '',
      ResourceType: resourceType || '',
      ResourceName: resourceName || '',
      Details: details || '',
      WorkspaceType: workspaceType || 'personal',
      CreatedAt: new Date().toISOString()
    });
  } catch (e) {}
}

// ============================================================================
//  CORE FILE & FOLDER OPERATIONS (SHARED INTERNAL ENGINE + STRICT AUTH)
// ============================================================================

function listWorkspaceItems_(workspaceType, ownerId, vaultUnlocked) {
  const filesTbl = readTable_(SHEETS.FILES);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const sharesTbl = readTable_(SHEETS.SHARES);

  let hasNotes = false;
  for (let i = 0; i < filesTbl.rows.length; i++) {
    const r = filesTbl.rows[i];
    if (r.WorkspaceType === workspaceType && r.OwnerID === ownerId && r.Category === 'Note') {
      hasNotes = true;
      break;
    }
  }
  const noteMetaMap = {};
  if (hasNotes) {
    const notesTbl = readTable_(SHEETS.NOTES);
    notesTbl.rows.forEach(function(n) { noteMetaMap[n.FileID] = n; });
  }

  const activeShareByRes = {};
  const nowMs = Date.now();
  sharesTbl.rows.forEach(function(s) {
    if (s.Status === 'active' && (!s.ExpiryAt || new Date(s.ExpiryAt).getTime() > nowMs)) {
      activeShareByRes[s.ResourceID] = {
        ShareID: s.ShareID,
        ShareToken: s.ShareToken,
        Visibility: s.Visibility,
        RequiresKey: s.RequiresKey === 'true',
        ExpiryAt: s.ExpiryAt
      };
    }
  });

  let vaultHiddenCount = 0;
  const visibleFiles = [];
  filesTbl.rows.forEach(function(row) {
    if (row.WorkspaceType !== workspaceType || row.OwnerID !== ownerId) return;
    if (row.IsVault === 'true' && !vaultUnlocked) {
      if (row.IsTrash !== 'true') vaultHiddenCount++;
      return;
    }
    const dto = sanitizeFileDto_(row, false);
    const nMeta = noteMetaMap[row.FileID];
    if (nMeta) {
      dto.NoteCategory = nMeta.NoteCategory || 'General';
      dto.ChecklistJSON = nMeta.ChecklistJSON || '[]';
      dto.AttachmentsJSON = nMeta.AttachmentsJSON || '[]';
    }
    if (activeShareByRes[row.FileID]) {
      dto.ActiveShare = activeShareByRes[row.FileID];
    }
    visibleFiles.push(dto);
  });

  const visibleFolders = [];
  foldersTbl.rows.forEach(function(row) {
    if (row.WorkspaceType !== workspaceType || row.OwnerID !== ownerId) return;
    if (row.IsVault === 'true' && !vaultUnlocked) return;
    const dto = sanitizeFolderDto_(row);
    if (activeShareByRes[row.FolderID]) {
      dto.ActiveShare = activeShareByRes[row.FolderID];
    }
    visibleFolders.push(dto);
  });

  return {
    success: true,
    files: visibleFiles,
    folders: visibleFolders,
    vaultHiddenCount: vaultHiddenCount
  };
}

function finalizePersonalFileRecord_(p) {
  const now = new Date().toISOString();
  const queueId = 'que_' + randomHex_(14);
  const fileSizeDisplay = formatSizeDisplay_(p.actualBytes);
  const category = p.category || detectCategory_(p.mimeType, p.finalName);

  if (p.existingDup && p.dupPolicy === 'replace') {
    const nextVer = (parseInt(p.existingDup.CurrentVersion, 10) || 1) + 1;
    if (!p.checksum || p.existingDup.ChecksumSHA256 !== p.checksum) {
      appendRowObj_(SHEETS.FILE_VERSIONS, {
        VersionID: 'ver_' + randomHex_(14),
        ResourceID: p.existingDup.FileID,
        ResourceType: 'file',
        VersionNumber: String(p.existingDup.CurrentVersion || '1'),
        DriveFileID: p.existingDup.DriveFileID,
        FileName: p.existingDup.FileName,
        MimeType: p.existingDup.MimeType,
        FileSizeBytes: p.existingDup.FileSizeBytes,
        ChecksumSHA256: p.existingDup.ChecksumSHA256,
        NoteContent: '',
        Summary: 'Replaced by new upload',
        CreatedBy: p.ownerId,
        CreatedAt: p.existingDup.UpdatedAt || p.existingDup.CreatedAt || now
      });
    }
    const updatedRow = updateRowObj_(SHEETS.FILES, p.existingDup._rowIndex, p.filesTbl.headers, p.existingDup, {
      DriveFileID: p.driveFileId,
      MimeType: p.mimeType,
      FileSizeBytes: String(p.actualBytes),
      FileSize: fileSizeDisplay,
      ChecksumSHA256: p.checksum || '',
      CurrentVersion: String(nextVer),
      IsEncrypted: String(p.isEncrypted),
      EncryptionMeta: p.encryptionMeta || '',
      UpdatedAt: now
    });
    appendRowObj_(SHEETS.UPLOAD_QUEUE, {
      QueueID: queueId, OwnerID: p.ownerId, WorkspaceType: p.workspaceType,
      ParentFolderID: p.validatedParent, FileName: p.finalName, MimeType: p.mimeType,
      FileSizeBytes: String(p.actualBytes), Status: 'completed', ChecksumSHA256: p.checksum || '',
      ErrorMessage: '', CreatedAt: now, UpdatedAt: now
    });
    logActivity_(p.actorType, p.ownerId, 'upload_version', p.existingDup.FileID, 'file', p.finalName, 'Uploaded v' + nextVer, p.workspaceType);
    return { success: true, fileId: p.existingDup.FileID, replaced: true, file: sanitizeFileDto_(updatedRow, false) };
  }

  const fileId = 'fil_' + randomHex_(18);
  const created = appendRowObj_(SHEETS.FILES, {
    FileID: fileId,
    DriveFileID: p.driveFileId,
    OwnerID: p.ownerId,
    WorkspaceType: p.workspaceType,
    ParentFolderID: p.validatedParent,
    FileName: p.finalName,
    OriginalFileName: p.origName,
    Description: String(p.description || ''),
    Category: category,
    MimeType: p.mimeType,
    FileSizeBytes: String(p.actualBytes),
    FileSize: fileSizeDisplay,
    FileLink: '',
    Tags: String(p.tags || ''),
    Visibility: 'private',
    IsFavorite: 'false',
    IsVault: String(p.isVault),
    IsEncrypted: String(p.isEncrypted),
    EncryptionMeta: p.encryptionMeta || '',
    IsTrash: 'false',
    TrashDate: '',
    GuestStatus: '',
    ChecksumSHA256: p.checksum || '',
    CurrentVersion: '1',
    NoteContent: '',
    LastOpenedAt: '',
    CreatedAt: now,
    UpdatedAt: now
  });

  appendRowObj_(SHEETS.FILE_VERSIONS, {
    VersionID: 'ver_' + randomHex_(14),
    ResourceID: fileId,
    ResourceType: 'file',
    VersionNumber: '1',
    DriveFileID: p.driveFileId,
    FileName: p.finalName,
    MimeType: p.mimeType,
    FileSizeBytes: String(p.actualBytes),
    ChecksumSHA256: p.checksum || '',
    NoteContent: '',
    Summary: 'Initial upload',
    CreatedBy: p.ownerId,
    CreatedAt: now
  });

  appendRowObj_(SHEETS.UPLOAD_QUEUE, {
    QueueID: queueId, OwnerID: p.ownerId, WorkspaceType: p.workspaceType,
    ParentFolderID: p.validatedParent, FileName: p.finalName, MimeType: p.mimeType,
    FileSizeBytes: String(p.actualBytes), Status: 'completed', ChecksumSHA256: p.checksum || '',
    ErrorMessage: '', CreatedAt: now, UpdatedAt: now
  });

  logActivity_(p.actorType, p.ownerId, 'upload', fileId, 'file', p.finalName, fileSizeDisplay + ' (' + category + ')', p.workspaceType);

  return {
    success: true,
    fileId: fileId,
    fileName: p.finalName,
    category: category,
    file: sanitizeFileDto_(created, false)
  };
}

function performUpload_(opts) {
  const workspaceType = opts.workspaceType;
  const ownerId = opts.ownerId;
  const actorType = opts.actorType;
  const targetFolder = opts.driveFolder;
  const parentFolderId = opts.parentFolderId || 'root';
  const isVault = Boolean(opts.isVault);
  const isEncrypted = Boolean(opts.isEncrypted);
  const encryptionMeta = opts.encryptionMeta ? JSON.stringify(opts.encryptionMeta) : '';
  const body = opts.body || {};

  if (!body.fileData || typeof body.fileData !== 'string') {
    throw makeError_('BAD_REQUEST', 'Missing file data.');
  }
  const origName = String(body.originalFileName || body.fileName || 'unnamed-file').trim();
  const desiredName = String(body.fileName || origName).trim();
  const mimeType = String(body.mimeType || 'application/octet-stream').trim();

  const approxBytes = Math.floor(body.fileData.length * 0.75);
  if (approxBytes > CONFIG.MAX_SINGLE_REQUEST_BYTES) {
    throw makeError_(
      'USE_RESUMABLE_UPLOAD',
      'File exceeds single-shot threshold; use resumable chunked upload.'
    );
  }

  const decoded = Utilities.base64Decode(body.fileData);
  const actualBytes = decoded.length;
  if (workspaceType === 'guest') {
    validateGuestFileSafety_(origName, mimeType);
  }

  const checksum = sha256BytesHex_(decoded);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const validatedParent = assertFolderAccessible_(foldersTbl, parentFolderId, workspaceType, ownerId, isVault);

  // Duplicate check (match both raw and formula-sanitized names)
  const filesTbl = readTable_(SHEETS.FILES);
  const dupPolicy = body.duplicatePolicy || 'allow'; // allow | skip | replace | rename
  const sanitizedDesiredName = sanitizeScalar_(desiredName, 2000);
  let existingDup = null;
  for (let i = 0; i < filesTbl.rows.length; i++) {
    const r = filesTbl.rows[i];
    if (r.WorkspaceType === workspaceType && r.OwnerID === ownerId &&
        r.ParentFolderID === validatedParent && r.IsTrash !== 'true' &&
        (r.FileName === desiredName || r.FileName === sanitizedDesiredName || (r.ChecksumSHA256 && r.ChecksumSHA256 === checksum))) {
      existingDup = r;
      break;
    }
  }

  if (existingDup && dupPolicy === 'skip') {
    return { success: true, skippedDuplicate: true, file: sanitizeFileDto_(existingDup, false) };
  }

  let finalName = desiredName;
  if (existingDup && dupPolicy === 'rename') {
    const dot = desiredName.lastIndexOf('.');
    const suffix = ' (copy ' + new Date().toISOString().slice(11, 19).replace(/:/g, '') + '-' + Math.floor(100 + Math.random() * 900) + ')';
    finalName = dot > 0 ? desiredName.slice(0, dot) + suffix + desiredName.slice(dot) : desiredName + suffix;
  }

  const storedMime = isEncrypted ? 'application/octet-stream' : mimeType;
  const blobName = isEncrypted ? (finalName + '.aksenc') : finalName;
  const blob = Utilities.newBlob(decoded, storedMime, blobName);
  const driveFile = targetFolder.createFile(blob);
  driveFile.setName(blobName);
  try { driveFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}

  return finalizePersonalFileRecord_({
    workspaceType: workspaceType,
    ownerId: ownerId,
    actorType: actorType,
    validatedParent: validatedParent,
    finalName: finalName,
    origName: origName,
    description: String(body.description || ''),
    tags: String(body.tags || ''),
    category: body.category || '',
    mimeType: mimeType,
    actualBytes: actualBytes,
    checksum: checksum,
    driveFileId: driveFile.getId(),
    isVault: isVault,
    isEncrypted: isEncrypted,
    encryptionMeta: encryptionMeta,
    existingDup: existingDup,
    dupPolicy: dupPolicy,
    filesTbl: filesTbl
  });
}

function readDriveBlobAsPayload_(row, isPreview) {
  if (!row.DriveFileID) {
    throw makeError_('NOT_FOUND', 'No binary Drive file attached to this item.');
  }
  const dFile = DriveApp.getFileById(row.DriveFileID);
  const recordedSize = parseInt(row.FileSizeBytes, 10) || dFile.getSize() || 0;
  if (recordedSize > CONFIG.MAX_INLINE_TRANSFER_BYTES) {
    return {
      success: true,
      chunkedDownload: true,
      fileId: row.FileID,
      fileName: row.FileName || dFile.getName(),
      mimeType: row.MimeType || 'application/octet-stream',
      fileSizeBytes: recordedSize,
      chunkSize: CONFIG.DOWNLOAD_CHUNK_BYTES,
      isEncrypted: row.IsEncrypted === 'true',
      encryptionMeta: row.EncryptionMeta || '',
      isPreview: Boolean(isPreview)
    };
  }
  const blob = dFile.getBlob();
  const bytes = blob.getBytes();
  return {
    success: true,
    fileId: row.FileID,
    fileData: Utilities.base64Encode(bytes),
    mimeType: row.MimeType || blob.getContentType() || 'application/octet-stream',
    fileName: row.FileName || dFile.getName(),
    isEncrypted: row.IsEncrypted === 'true',
    encryptionMeta: row.EncryptionMeta || '',
    isPreview: Boolean(isPreview)
  };
}

function readDriveRangeChunk_(row, startByte, endByte) {
  if (!row.DriveFileID) throw makeError_('NOT_FOUND', 'Drive file missing.');
  const start = parseInt(startByte, 10);
  const end = parseInt(endByte, 10);
  if (isNaN(start) || isNaN(end) || start < 0 || end < start || (end - start + 1) > CONFIG.MAX_INLINE_TRANSFER_BYTES) {
    throw makeError_('BAD_REQUEST', 'Invalid download chunk range.');
  }
  const url = 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(row.DriveFileID) + '?alt=media';
  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'Authorization': 'Bearer ' + ScriptApp.getOAuthToken(),
      'Range': 'bytes=' + start + '-' + end
    },
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  if (code !== 206 && code !== 200) {
    throw makeError_('DRIVE_ERROR', 'Failed to read chunk (' + code + '): ' + resp.getContentText());
  }
  return {
    success: true,
    fileId: row.FileID,
    start: start,
    end: end,
    chunkData: Utilities.base64Encode(resp.getContent())
  };
}

function handleOwnerDownloadChunk_(body) {
  requireOwnerAuth_(body);
  if (body.isGuestAdmin) {
    const gfTbl = readTable_(SHEETS.GUEST_FILES);
    const gfRow = findOneInTable_(gfTbl, 'FileID', body.fileId);
    if (!gfRow) throw makeError_('NOT_FOUND', 'Guest file not found.');
    return readDriveRangeChunk_(gfRow, body.start, body.end);
  }
  const found = getOwnedFileOrThrow_(body.fileId, body);
  return readDriveRangeChunk_(found.row, body.start, body.end);
}

// ---------- SHARED RESUMABLE CHUNKED DRIVE UPLOAD ENGINE ----------

function initiateDriveResumableSession_(fileName, mimeType, fileSizeBytes, targetDriveFolderId) {
  const url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable';
  const metadata = {
    name: fileName,
    mimeType: mimeType || 'application/octet-stream',
    parents: [targetDriveFolderId]
  };
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: {
      'Authorization': 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': mimeType || 'application/octet-stream',
      'X-Upload-Content-Length': String(fileSizeBytes)
    },
    payload: JSON.stringify(metadata),
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  if (code !== 200 && code !== 201) {
    throw makeError_('DRIVE_ERROR', 'Failed to initiate large Drive upload (' + code + '): ' + resp.getContentText());
  }
  const headers = resp.getAllHeaders ? resp.getAllHeaders() : resp.getHeaders();
  const sessionUri = headers['Location'] || headers['location'];
  if (!sessionUri) {
    throw makeError_('DRIVE_ERROR', 'Drive resumable session URI missing from response.');
  }
  return sessionUri;
}

function saveResumableSession_(id, obj) {
  CacheService.getScriptCache().put('rus_' + id, JSON.stringify(obj), 21600);
}

function loadResumableSession_(id) {
  if (!id) return null;
  const raw = CacheService.getScriptCache().get('rus_' + String(id));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function deleteResumableSession_(id) {
  if (!id) return;
  try { CacheService.getScriptCache().remove('rus_' + String(id)); } catch (e) {}
}

function handleOwnerInitResumableUpload_(body) {
  const isVault = Boolean(body.isVault);
  const ctx = isVault ? requireVaultAuth_(body) : requireOwnerAuth_(body);
  const origName = String(body.originalFileName || body.fileName || 'unnamed-file').trim();
  const desiredName = String(body.fileName || origName).trim();
  const mimeType = String(body.mimeType || 'application/octet-stream').trim();
  const fileSizeBytes = parseInt(body.fileSizeBytes, 10) || 0;
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const validatedParent = assertFolderAccessible_(foldersTbl, body.parentFolderId || 'root', 'personal', CONFIG.OWNER_ID, isVault);

  const filesTbl = readTable_(SHEETS.FILES);
  const dupPolicy = body.duplicatePolicy || 'allow';
  const sanitizedDesired = sanitizeScalar_(desiredName, 2000);
  let existingDup = null;
  for (let i = 0; i < filesTbl.rows.length; i++) {
    const r = filesTbl.rows[i];
    if (r.WorkspaceType === 'personal' && r.OwnerID === CONFIG.OWNER_ID &&
        r.ParentFolderID === validatedParent && r.IsTrash !== 'true' &&
        (r.FileName === desiredName || r.FileName === sanitizedDesired)) {
      existingDup = r;
      break;
    }
  }
  if (existingDup && dupPolicy === 'skip') {
    return { success: true, skippedDuplicate: true, file: sanitizeFileDto_(existingDup, false) };
  }
  let finalName = desiredName;
  if (existingDup && dupPolicy === 'rename') {
    const dot = desiredName.lastIndexOf('.');
    const suffix = ' (copy ' + new Date().toISOString().slice(11, 19).replace(/:/g, '') + '-' + Math.floor(100 + Math.random() * 900) + ')';
    finalName = dot > 0 ? desiredName.slice(0, dot) + suffix + desiredName.slice(dot) : desiredName + suffix;
  }

  const isEncrypted = Boolean(body.isEncrypted);
  const storedMime = isEncrypted ? 'application/octet-stream' : mimeType;
  const blobName = isEncrypted ? (finalName + '.aksenc') : finalName;
  const sessionUri = initiateDriveResumableSession_(blobName, storedMime, fileSizeBytes, getDocumentFolderId_());
  const uploadSessionId = 'rus_' + randomHex_(24);

  saveResumableSession_(uploadSessionId, {
    uploadSessionId: uploadSessionId,
    sessionUri: sessionUri,
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    parentFolderId: validatedParent,
    finalName: finalName,
    origName: origName,
    description: String(body.description || ''),
    tags: String(body.tags || ''),
    mimeType: mimeType,
    storedMime: storedMime,
    fileSizeBytes: fileSizeBytes,
    dupPolicy: dupPolicy,
    existingDupFileId: existingDup ? existingDup.FileID : '',
    isVault: isVault,
    isEncrypted: isEncrypted,
    encryptionMeta: body.encryptionMeta ? JSON.stringify(body.encryptionMeta) : '',
    uploadedBytes: 0
  });

  return {
    success: true,
    uploadSessionId: uploadSessionId,
    chunkSize: CONFIG.RESUMABLE_CHUNK_BYTES
  };
}

function handleUploadResumableChunk_(body) {
  const uploadSessionId = String((body && body.uploadSessionId) || '').trim();
  const sess = loadResumableSession_(uploadSessionId);
  if (!sess) {
    throw makeError_('SESSION_NOT_FOUND', 'Upload session expired or not found. Please retry upload.');
  }
  if (sess.workspaceType === 'personal') {
    requireOwnerAuth_(body);
    if (sess.isVault) requireVaultAuth_(body);
  } else if (sess.expiresAt && new Date(sess.expiresAt).getTime() <= Date.now()) {
    deleteResumableSession_(uploadSessionId);
    try { UrlFetchApp.fetch(sess.sessionUri, { method: 'delete', muteHttpExceptions: true }); } catch (e) {}
    throw makeError_('EXPIRED', 'Guest upload timeline expired during upload.');
  }

  if (!body.chunkData || typeof body.chunkData !== 'string') {
    throw makeError_('BAD_REQUEST', 'Missing chunk data.');
  }
  const bytes = Utilities.base64Decode(body.chunkData);
  const start = parseInt(body.start, 10);
  const end = parseInt(body.end, 10);
  const total = parseInt(body.total || sess.fileSizeBytes, 10);
  if (isNaN(start) || isNaN(end) || isNaN(total) || start < 0 || end < start || bytes.length !== (end - start + 1)) {
    throw makeError_('BAD_REQUEST', 'Invalid chunk byte range or length.');
  }

  const resp = UrlFetchApp.fetch(sess.sessionUri, {
    method: 'put',
    contentType: sess.storedMime || sess.mimeType || 'application/octet-stream',
    headers: {
      'Authorization': 'Bearer ' + ScriptApp.getOAuthToken(),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + total
    },
    payload: bytes,
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();

  if (code === 308) {
    let nextOffset = end + 1;
    const h = resp.getAllHeaders ? resp.getAllHeaders() : resp.getHeaders();
    const rng = h['Range'] || h['range'];
    if (rng) {
      const m = String(rng).match(/bytes=0-(\d+)/i);
      if (m) nextOffset = parseInt(m[1], 10) + 1;
    }
    sess.uploadedBytes = nextOffset;
    saveResumableSession_(uploadSessionId, sess);
    return { success: true, completed: false, nextOffset: nextOffset };
  }

  if (code === 200 || code === 201) {
    const driveMeta = JSON.parse(resp.getContentText() || '{}');
    const driveFileId = driveMeta.id;
    if (!driveFileId) throw makeError_('DRIVE_ERROR', 'Upload finished without a Drive file ID.');
    try { DriveApp.getFileById(driveFileId).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}

    deleteResumableSession_(uploadSessionId);

    return withScriptLock_(function() {
      let out;
      if (sess.workspaceType === 'personal') {
        const filesTbl = readTable_(SHEETS.FILES);
        const existingDup = sess.existingDupFileId ? findOneInTable_(filesTbl, 'FileID', sess.existingDupFileId) : null;
        out = finalizePersonalFileRecord_({
          workspaceType: 'personal',
          ownerId: CONFIG.OWNER_ID,
          actorType: 'owner',
          validatedParent: sess.parentFolderId || 'root',
          finalName: sess.finalName,
          origName: sess.origName,
          description: sess.description || '',
          tags: sess.tags || '',
          category: '',
          mimeType: sess.mimeType,
          actualBytes: total,
          checksum: '',
          driveFileId: driveFileId,
          isVault: Boolean(sess.isVault),
          isEncrypted: Boolean(sess.isEncrypted),
          encryptionMeta: sess.encryptionMeta || '',
          existingDup: existingDup,
          dupPolicy: sess.dupPolicy || 'allow',
          filesTbl: filesTbl
        });
      } else {
        out = finalizeGuestFileRecord_({
          parentFolderId: sess.parentFolderId || 'root',
          driveFileId: driveFileId,
          finalName: sess.finalName,
          origName: sess.origName,
          description: sess.description || '',
          tags: sess.tags || '',
          mimeType: sess.mimeType,
          actualBytes: total,
          visibility: sess.visibility,
          accessMode: sess.accessMode,
          tokenHash: sess.tokenHash || '',
          tokenNumber: sess.tokenNumber || '',
          batchId: sess.batchId || '',
          timelineKey: sess.timelineKey,
          expiresAt: sess.expiresAt
        });
      }
      out.completed = true;
      return out;
    });
  }

  if (code >= 500 || code === 429) {
    return { error: 'Temporary Drive error (' + code + '). Retry chunk.', code: 'CHUNK_RETRY', retryable: true };
  }
  throw makeError_('DRIVE_ERROR', 'Drive resumable upload error (' + code + '): ' + resp.getContentText());
}

function handleCancelResumableUpload_(body) {
  const uploadSessionId = String((body && body.uploadSessionId) || '').trim();
  const sess = loadResumableSession_(uploadSessionId);
  if (!sess) return { success: true };
  if (sess.workspaceType === 'personal') requireOwnerAuth_(body);
  deleteResumableSession_(uploadSessionId);
  try { UrlFetchApp.fetch(sess.sessionUri, { method: 'delete', headers: { 'Authorization': 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }); } catch (e) {}
  return { success: true };
}

// ============================================================================
//  PERSONAL WORKSPACE HANDLERS (OWNER AUTHENTICATED)
// ============================================================================

function handleOwnerList_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const res = listWorkspaceItems_('personal', CONFIG.OWNER_ID, vaultUnlocked);
  res.vaultUnlocked = vaultUnlocked;
  return res;
}

function handleCheckDuplicate_(body) {
  const ctx = requireOwnerAuth_(body);
  const filesTbl = readTable_(SHEETS.FILES);
  const parentId = body.parentFolderId || 'root';
  const name = String(body.fileName || '').trim();
  const sanitizedName = sanitizeScalar_(name, 2000);
  const checksum = String(body.checksum || '').trim();
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const matches = filesTbl.rows.filter(function(r) {
    if (r.WorkspaceType !== 'personal' || r.OwnerID !== CONFIG.OWNER_ID || r.IsTrash === 'true') return false;
    if (r.IsVault === 'true' && !vaultUnlocked) return false;
    if (checksum && r.ChecksumSHA256 === checksum) return true;
    return r.ParentFolderID === parentId && (r.FileName === name || r.FileName === sanitizedName);
  }).map(function(r) { return sanitizeFileDto_(r, false); });
  return { success: true, duplicate: matches.length > 0, matches: matches };
}

function handleOwnerUpload_(body) {
  const isVault = Boolean(body.isVault);
  const ctx = isVault ? requireVaultAuth_(body) : requireOwnerAuth_(body);
  const docFolder = DriveApp.getFolderById(getDocumentFolderId_());
  return performUpload_({
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    actorType: 'owner',
    driveFolder: docFolder,
    parentFolderId: body.parentFolderId || 'root',
    isVault: isVault,
    isEncrypted: Boolean(body.isEncrypted),
    encryptionMeta: body.encryptionMeta || null,
    body: body
  });
}

function getOwnedFileOrThrow_(fileId, ownerBody) {
  const filesTbl = readTable_(SHEETS.FILES);
  const row = findOneInTable_(filesTbl, 'FileID', fileId);
  if (!row || row.WorkspaceType !== 'personal' || row.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'File not found.');
  }
  if (row.IsVault === 'true') {
    requireVaultAuth_(ownerBody);
  }
  return { row: row, table: filesTbl };
}

function handleOwnerDownload_(body, isPreview) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  if (found.row.Category === 'Note') {
    return {
      success: true,
      fileId: found.row.FileID,
      fileName: found.row.FileName,
      mimeType: 'text/markdown',
      noteContent: found.row.NoteContent || '',
      isEncrypted: found.row.IsEncrypted === 'true',
      encryptionMeta: found.row.EncryptionMeta || ''
    };
  }
  const payload = readDriveBlobAsPayload_(found.row, isPreview);
  updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, {
    LastOpenedAt: new Date().toISOString()
  });
  logActivity_('owner', CONFIG.OWNER_ID, isPreview ? 'preview' : 'download', found.row.FileID, 'file', found.row.FileName, '', 'personal');
  return payload;
}

function handleOwnerUpdateFile_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const now = new Date().toISOString();
  const patch = { UpdatedAt: now };
  if (body.fileName !== undefined && String(body.fileName).trim()) {
    const newName = String(body.fileName).trim();
    patch.FileName = newName;
    if (found.row.DriveFileID) {
      try {
        const dName = found.row.IsEncrypted === 'true' ? newName + '.aksenc' : newName;
        DriveApp.getFileById(found.row.DriveFileID).setName(dName);
      } catch (e) {}
    }
  }
  if (body.description !== undefined) patch.Description = String(body.description);
  if (body.tags !== undefined) patch.Tags = String(body.tags);
  if (body.isEncrypted !== undefined) patch.IsEncrypted = String(Boolean(body.isEncrypted));
  if (body.encryptionMeta !== undefined) patch.EncryptionMeta = typeof body.encryptionMeta === 'string' ? body.encryptionMeta : JSON.stringify(body.encryptionMeta);
  const updated = updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, patch);
  logActivity_('owner', CONFIG.OWNER_ID, patch.FileName && patch.FileName !== found.row.FileName ? 'rename' : 'edit', found.row.FileID, 'file', updated.FileName, '', 'personal');
  return { success: true, file: sanitizeFileDto_(updated, false) };
}

function handleOwnerUpdateMeta_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  if (body.key === 'IsVault' && (body.value === true || body.value === 'true')) {
    requireVaultAuth_(body);
  }
  const allowed = ['IsFavorite', 'IsVault', 'IsTrash'];
  if (allowed.indexOf(body.key) === -1) {
    return { error: 'Invalid metadata key' };
  }
  const boolStr = String(body.value === true || body.value === 'true');
  const now = new Date().toISOString();
  const patch = { UpdatedAt: now };
  patch[body.key] = boolStr;
  if (body.key === 'IsTrash') {
    patch.TrashDate = boolStr === 'true' ? now : '';
  }
  const updated = updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, patch);
  // Sync Notes sheet if Note
  if (found.row.Category === 'Note') {
    const notesTbl = readTable_(SHEETS.NOTES);
    const nRow = findOneInTable_(notesTbl, 'FileID', found.row.FileID);
    if (nRow) {
      const nPatch = { UpdatedAt: now };
      nPatch[body.key] = boolStr;
      if (body.key === 'IsTrash') nPatch.TrashDate = patch.TrashDate;
      updateRowObj_(SHEETS.NOTES, nRow._rowIndex, notesTbl.headers, nRow, nPatch);
    }
  }
  const actName = body.key === 'IsTrash' ? (boolStr === 'true' ? 'trash' : 'restore') : 'edit';
  logActivity_('owner', CONFIG.OWNER_ID, actName, found.row.FileID, 'file', found.row.FileName, body.key + '=' + boolStr, 'personal');
  return { success: true, file: sanitizeFileDto_(updated, false) };
}

function handleOwnerUpdateTags_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const now = new Date().toISOString();
  updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, {
    Tags: String(body.tags || ''),
    UpdatedAt: now
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'edit', found.row.FileID, 'file', found.row.FileName, 'Updated tags', 'personal');
  return { success: true };
}

function handleOwnerMoveFile_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const targetFolderId = assertFolderAccessible_(foldersTbl, body.targetFolderId || 'root', 'personal', CONFIG.OWNER_ID);
  const updated = updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, {
    ParentFolderID: targetFolderId,
    UpdatedAt: new Date().toISOString()
  });
  if (found.row.Category === 'Note') {
    const notesTbl = readTable_(SHEETS.NOTES);
    const nRow = findOneInTable_(notesTbl, 'FileID', found.row.FileID);
    if (nRow) updateRowObj_(SHEETS.NOTES, nRow._rowIndex, notesTbl.headers, nRow, { ParentFolderID: targetFolderId, UpdatedAt: new Date().toISOString() });
  }
  logActivity_('owner', CONFIG.OWNER_ID, 'move', found.row.FileID, 'file', found.row.FileName, 'Moved to folder ' + targetFolderId, 'personal');
  return { success: true, file: sanitizeFileDto_(updated, false) };
}

function handleOwnerCopyFile_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const targetFolderId = assertFolderAccessible_(foldersTbl, body.targetFolderId || found.row.ParentFolderID || 'root', 'personal', CONFIG.OWNER_ID);
  const copied = copySingleFileRecord_(found.row, targetFolderId, 'personal', CONFIG.OWNER_ID);
  logActivity_('owner', CONFIG.OWNER_ID, 'copy', copied.FileID, 'file', copied.FileName, 'Copied from ' + found.row.FileID, 'personal');
  return { success: true, file: sanitizeFileDto_(copied, false) };
}

function copySingleFileRecord_(srcRow, targetFolderId, workspaceType, ownerId) {
  const now = new Date().toISOString();
  const newFileId = srcRow.Category === 'Note' ? ('note_' + randomHex_(16)) : ('fil_' + randomHex_(18));
  const newName = (srcRow.FileName || 'Untitled') + ' (Copy)';
  let newDriveId = '';

  if (srcRow.Category !== 'Note' && srcRow.DriveFileID) {
    const destDriveFolder = workspaceType === 'guest' ? getGuestRootFolder_() : DriveApp.getFolderById(getDocumentFolderId_());
    const dCopy = DriveApp.getFileById(srcRow.DriveFileID).makeCopy(
      srcRow.IsEncrypted === 'true' ? newName + '.aksenc' : newName,
      destDriveFolder
    );
    try { dCopy.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}
    newDriveId = dCopy.getId();
  }

  const created = appendRowObj_(SHEETS.FILES, {
    FileID: newFileId,
    DriveFileID: newDriveId,
    OwnerID: ownerId,
    WorkspaceType: workspaceType,
    ParentFolderID: targetFolderId || 'root',
    FileName: newName,
    OriginalFileName: srcRow.OriginalFileName || newName,
    Description: srcRow.Description || '',
    Category: srcRow.Category,
    MimeType: srcRow.MimeType,
    FileSizeBytes: srcRow.FileSizeBytes,
    FileSize: srcRow.FileSize,
    FileLink: '',
    Tags: srcRow.Tags || '',
    Visibility: 'private',
    IsFavorite: 'false',
    IsVault: srcRow.IsVault || 'false',
    IsEncrypted: srcRow.IsEncrypted || 'false',
    EncryptionMeta: srcRow.EncryptionMeta || '',
    IsTrash: 'false',
    TrashDate: '',
    GuestStatus: workspaceType === 'guest' ? 'pending' : '',
    ChecksumSHA256: srcRow.ChecksumSHA256 || '',
    CurrentVersion: '1',
    NoteContent: srcRow.NoteContent || '',
    LastOpenedAt: '',
    CreatedAt: now,
    UpdatedAt: now
  });

  if (srcRow.Category === 'Note') {
    const notesTbl = readTable_(SHEETS.NOTES);
    const nSrc = findOneInTable_(notesTbl, 'FileID', srcRow.FileID);
    appendRowObj_(SHEETS.NOTES, {
      NoteID: 'nt_' + newFileId,
      FileID: newFileId,
      OwnerID: ownerId,
      WorkspaceType: workspaceType,
      ParentFolderID: targetFolderId || 'root',
      Title: newName,
      NoteCategory: nSrc ? nSrc.NoteCategory : 'General',
      ContentMarkdown: srcRow.NoteContent || '',
      ChecklistJSON: nSrc ? nSrc.ChecklistJSON : '[]',
      AttachmentsJSON: nSrc ? nSrc.AttachmentsJSON : '[]',
      Tags: srcRow.Tags || '',
      IsFavorite: 'false',
      IsVault: srcRow.IsVault || 'false',
      IsEncrypted: srcRow.IsEncrypted || 'false',
      EncryptionMeta: srcRow.EncryptionMeta || '',
      IsTrash: 'false',
      TrashDate: '',
      CurrentVersion: '1',
      CreatedAt: now,
      UpdatedAt: now
    });
  }
  return created;
}

function handleOwnerTrashFile_(body) {
  return handleOwnerUpdateMeta_({ sessionToken: body.sessionToken, vaultToken: body.vaultToken, fileId: body.fileId, key: 'IsTrash', value: true });
}

function handleOwnerRestoreFile_(body) {
  return handleOwnerUpdateMeta_({ sessionToken: body.sessionToken, vaultToken: body.vaultToken, fileId: body.fileId, key: 'IsTrash', value: false });
}

function permanentlyDeleteFileRecord_(filesTbl, row) {
  if (row.Category !== 'Note' && row.DriveFileID) {
    try { DriveApp.getFileById(row.DriveFileID).setTrashed(true); } catch (e) {}
  }
  // Revoke any active shares on this file
  revokeSharesForResource_(row.FileID);
  if (row.Category === 'Note') {
    const notesTbl = readTable_(SHEETS.NOTES);
    const noteRow = findOneInTable_(notesTbl, 'FileID', row.FileID);
    if (noteRow) deleteRowIndices_(notesTbl.sheet, [noteRow._rowIndex]);
  }
  deleteRowIndices_(filesTbl.sheet, [row._rowIndex]);
}

function handleOwnerDeleteFile_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  permanentlyDeleteFileRecord_(found.table, found.row);
  logActivity_('owner', CONFIG.OWNER_ID, 'delete', found.row.FileID, 'file', found.row.FileName, 'Permanently deleted', 'personal');
  return { success: true };
}

function handleOwnerBulkTrash_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const fileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
  const folderIds = Array.isArray(body.folderIds) ? body.folderIds : [];
  const now = new Date().toISOString();

  if (fileIds.length > 0) {
    const filesTbl = readTable_(SHEETS.FILES);
    fileIds.forEach(function(id) {
      const r = findOneInTable_(filesTbl, 'FileID', id);
      if (!r || r.WorkspaceType !== 'personal' || r.OwnerID !== CONFIG.OWNER_ID) return;
      if (r.IsVault === 'true' && !vaultUnlocked) return;
      updateRowObj_(SHEETS.FILES, r._rowIndex, filesTbl.headers, r, { IsTrash: 'true', TrashDate: now, UpdatedAt: now });
    });
  }
  folderIds.forEach(function(fid) {
    try {
      handleOwnerDeleteFolder_({ sessionToken: body.sessionToken, vaultToken: body.vaultToken, folderId: fid, mode: 'trash' });
    } catch (e) {}
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'trash', '', 'bulk', 'Bulk Trash', fileIds.length + ' files, ' + folderIds.length + ' folders', 'personal');
  return { success: true };
}

function handleOwnerBulkDeleteForever_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const fileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
  const filesTbl = readTable_(SHEETS.FILES);
  const notesTbl = readTable_(SHEETS.NOTES);
  const delIndices = [];
  const noteDelIndices = [];
  fileIds.forEach(function(id) {
    const r = findOneInTable_(filesTbl, 'FileID', id);
    if (!r || r.WorkspaceType !== 'personal' || r.OwnerID !== CONFIG.OWNER_ID) return;
    if (r.IsVault === 'true' && !vaultUnlocked) return;
    if (r.Category !== 'Note' && r.DriveFileID) {
      try { DriveApp.getFileById(r.DriveFileID).setTrashed(true); } catch (e) {}
    } else if (r.Category === 'Note') {
      const nr = findOneInTable_(notesTbl, 'FileID', r.FileID);
      if (nr) noteDelIndices.push(nr._rowIndex);
    }
    revokeSharesForResource_(r.FileID);
    delIndices.push(r._rowIndex);
  });
  deleteRowIndices_(filesTbl.sheet, delIndices);
  deleteRowIndices_(notesTbl.sheet, noteDelIndices);
  logActivity_('owner', CONFIG.OWNER_ID, 'delete', '', 'bulk', 'Bulk Delete', delIndices.length + ' files permanently deleted', 'personal');
  return { success: true, deletedCount: delIndices.length };
}

function handleOwnerBulkMove_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const targetFolderId = assertFolderAccessible_(foldersTbl, body.targetFolderId || 'root', 'personal', CONFIG.OWNER_ID);
  const fileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
  const folderIds = Array.isArray(body.folderIds) ? body.folderIds : [];
  const filesTbl = readTable_(SHEETS.FILES);
  const now = new Date().toISOString();

  fileIds.forEach(function(id) {
    const r = findOneInTable_(filesTbl, 'FileID', id);
    if (!r || r.WorkspaceType !== 'personal' || r.OwnerID !== CONFIG.OWNER_ID) return;
    if (r.IsVault === 'true' && !vaultUnlocked) return;
    updateRowObj_(SHEETS.FILES, r._rowIndex, filesTbl.headers, r, { ParentFolderID: targetFolderId, UpdatedAt: now });
  });
  folderIds.forEach(function(fid) {
    if (fid === targetFolderId || isDescendantFolder_(foldersTbl.rows, targetFolderId, fid)) return;
    const f = findOneInTable_(foldersTbl, 'FolderID', fid);
    if (!f || f.WorkspaceType !== 'personal' || f.OwnerID !== CONFIG.OWNER_ID) return;
    if (f.IsVault === 'true' && !vaultUnlocked) return;
    updateRowObj_(SHEETS.FOLDERS, f._rowIndex, foldersTbl.headers, f, { ParentFolderID: targetFolderId, UpdatedAt: now });
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'move', targetFolderId, 'bulk', 'Bulk Move', fileIds.length + ' files, ' + folderIds.length + ' folders', 'personal');
  return { success: true };
}

function handleOwnerEmptyTrash_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const filesTbl = readTable_(SHEETS.FILES);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const notesTbl = readTable_(SHEETS.NOTES);

  const fileIdx = [];
  const noteIdx = [];
  const folderIdx = [];

  filesTbl.rows.forEach(function(r) {
    if (r.WorkspaceType !== 'personal' || r.OwnerID !== CONFIG.OWNER_ID || r.IsTrash !== 'true') return;
    if (r.IsVault === 'true' && !vaultUnlocked) return;
    if (r.Category !== 'Note' && r.DriveFileID) {
      try { DriveApp.getFileById(r.DriveFileID).setTrashed(true); } catch (e) {}
    }
    revokeSharesForResource_(r.FileID);
    fileIdx.push(r._rowIndex);
    if (r.Category === 'Note') {
      const nr = findOneInTable_(notesTbl, 'FileID', r.FileID);
      if (nr) noteIdx.push(nr._rowIndex);
    }
  });
  foldersTbl.rows.forEach(function(f) {
    if (f.WorkspaceType !== 'personal' || f.OwnerID !== CONFIG.OWNER_ID || f.IsTrash !== 'true') return;
    if (f.IsVault === 'true' && !vaultUnlocked) return;
    revokeSharesForResource_(f.FolderID);
    folderIdx.push(f._rowIndex);
  });

  deleteRowIndices_(filesTbl.sheet, fileIdx);
  deleteRowIndices_(notesTbl.sheet, noteIdx);
  deleteRowIndices_(foldersTbl.sheet, folderIdx);

  logActivity_('owner', CONFIG.OWNER_ID, 'empty_trash', '', 'system', 'Trash', 'Emptied ' + fileIdx.length + ' files, ' + folderIdx.length + ' folders', 'personal');
  return { success: true, deletedFiles: fileIdx.length, deletedFolders: folderIdx.length };
}

// ============================================================================
//  FOLDERS CRUD, MOVE, COPY & ARCHIVE MANIFEST
// ============================================================================

function createFolderRecord_(opts) {
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const parentId = assertFolderAccessible_(foldersTbl, opts.parentFolderId || 'root', opts.workspaceType, opts.ownerId);
  const name = String(opts.folderName || '').trim();
  if (!name) throw makeError_('BAD_REQUEST', 'Folder name is required.');

  // Return existing folder with same name inside parent if requested (helpful for webkitdirectory folder upload)
  if (opts.getExisting) {
    for (let i = 0; i < foldersTbl.rows.length; i++) {
      const r = foldersTbl.rows[i];
      if (r.WorkspaceType === opts.workspaceType && r.OwnerID === opts.ownerId &&
          r.ParentFolderID === parentId && r.FolderName === name && r.IsTrash !== 'true' &&
          r.IsVault === String(Boolean(opts.isVault))) {
        return { success: true, folder: sanitizeFolderDto_(r), existed: true };
      }
    }
  }

  const now = new Date().toISOString();
  const folderId = 'fld_' + randomHex_(16);
  const created = appendRowObj_(SHEETS.FOLDERS, {
    FolderID: folderId,
    OwnerID: opts.ownerId,
    WorkspaceType: opts.workspaceType,
    ParentFolderID: parentId,
    FolderName: name,
    Description: String(opts.description || ''),
    Color: String(opts.color || '#2F5233'),
    Icon: String(opts.icon || 'folder'),
    Visibility: 'private',
    IsVault: String(Boolean(opts.isVault)),
    IsTrash: 'false',
    TrashDate: '',
    GuestStatus: opts.workspaceType === 'guest' ? 'pending' : '',
    CreatedAt: now,
    UpdatedAt: now
  });
  logActivity_(opts.actorType, opts.ownerId, 'folder_create', folderId, 'folder', name, 'Parent: ' + parentId, opts.workspaceType);
  return { success: true, folder: sanitizeFolderDto_(created), existed: false };
}

function handleOwnerCreateFolder_(body) {
  const isVault = Boolean(body.isVault);
  if (isVault) requireVaultAuth_(body); else requireOwnerAuth_(body);
  return createFolderRecord_({
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    actorType: 'owner',
    parentFolderId: body.parentFolderId || 'root',
    folderName: body.folderName,
    description: body.description,
    color: body.color,
    icon: body.icon,
    isVault: isVault,
    getExisting: Boolean(body.getExisting)
  });
}

function handleOwnerUpdateFolder_(body) {
  requireOwnerAuth_(body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const folder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  if (!folder || folder.WorkspaceType !== 'personal' || folder.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Folder not found.');
  }
  if (folder.IsVault === 'true') requireVaultAuth_(body);
  const patch = { UpdatedAt: new Date().toISOString() };
  if (body.folderName !== undefined && String(body.folderName).trim()) patch.FolderName = String(body.folderName).trim();
  if (body.description !== undefined) patch.Description = String(body.description);
  if (body.color !== undefined) patch.Color = String(body.color);
  if (body.icon !== undefined) patch.Icon = String(body.icon);
  const updated = updateRowObj_(SHEETS.FOLDERS, folder._rowIndex, foldersTbl.headers, folder, patch);
  logActivity_('owner', CONFIG.OWNER_ID, 'folder_edit', folder.FolderID, 'folder', updated.FolderName, '', 'personal');
  return { success: true, folder: sanitizeFolderDto_(updated) };
}

function handleOwnerMoveFolder_(body) {
  requireOwnerAuth_(body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const folder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  if (!folder || folder.WorkspaceType !== 'personal' || folder.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Folder not found.');
  }
  if (folder.IsVault === 'true') requireVaultAuth_(body);
  const targetParent = assertFolderAccessible_(foldersTbl, body.targetFolderId || 'root', 'personal', CONFIG.OWNER_ID);
  if (targetParent === folder.FolderID || isDescendantFolder_(foldersTbl.rows, targetParent, folder.FolderID)) {
    throw makeError_('INVALID_MOVE', 'Cannot move a folder into itself or one of its subfolders.');
  }
  const updated = updateRowObj_(SHEETS.FOLDERS, folder._rowIndex, foldersTbl.headers, folder, {
    ParentFolderID: targetParent,
    UpdatedAt: new Date().toISOString()
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'folder_move', folder.FolderID, 'folder', folder.FolderName, 'Moved to ' + targetParent, 'personal');
  return { success: true, folder: sanitizeFolderDto_(updated) };
}

function handleOwnerCopyFolder_(body) {
  requireOwnerAuth_(body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const srcFolder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  if (!srcFolder || srcFolder.WorkspaceType !== 'personal' || srcFolder.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Folder not found.');
  }
  if (srcFolder.IsVault === 'true') requireVaultAuth_(body);
  const targetParent = assertFolderAccessible_(foldersTbl, body.targetFolderId || srcFolder.ParentFolderID || 'root', 'personal', CONFIG.OWNER_ID);
  if (isDescendantFolder_(foldersTbl.rows, targetParent, srcFolder.FolderID)) {
    throw makeError_('INVALID_MOVE', 'Cannot copy a folder inside itself.');
  }

  const subtreeIds = collectSubtreeFolderIds_(foldersTbl.rows, srcFolder.FolderID, 'personal', CONFIG.OWNER_ID);
  const filesTbl = readTable_(SHEETS.FILES);
  const filesToCopy = filesTbl.rows.filter(function(r) {
    return r.WorkspaceType === 'personal' && r.OwnerID === CONFIG.OWNER_ID && r.IsTrash !== 'true' && subtreeIds.indexOf(r.ParentFolderID) !== -1;
  });
  if (subtreeIds.length + filesToCopy.length > CONFIG.MAX_FOLDER_COPY_ITEMS) {
    throw makeError_('LIMIT_EXCEEDED', 'Folder contains too many items (' + (subtreeIds.length + filesToCopy.length) + ') for single-request server copy (limit ' + CONFIG.MAX_FOLDER_COPY_ITEMS + ').');
  }

  const now = new Date().toISOString();
  const folderIdMap = {};
  subtreeIds.forEach(function(oldId, idx) {
    const oldF = findOneInTable_(foldersTbl, 'FolderID', oldId);
    if (!oldF || oldF.IsTrash === 'true') return;
    const newId = 'fld_' + randomHex_(16);
    folderIdMap[oldId] = newId;
    const newParent = idx === 0 ? targetParent : (folderIdMap[oldF.ParentFolderID] || targetParent);
    appendRowObj_(SHEETS.FOLDERS, {
      FolderID: newId,
      OwnerID: CONFIG.OWNER_ID,
      WorkspaceType: 'personal',
      ParentFolderID: newParent,
      FolderName: idx === 0 ? (oldF.FolderName + ' (Copy)') : oldF.FolderName,
      Description: oldF.Description,
      Color: oldF.Color,
      Icon: oldF.Icon,
      Visibility: 'private',
      IsVault: oldF.IsVault,
      IsTrash: 'false',
      TrashDate: '',
      GuestStatus: '',
      CreatedAt: now,
      UpdatedAt: now
    });
  });

  filesToCopy.forEach(function(fRow) {
    const destFolderId = folderIdMap[fRow.ParentFolderID] || targetParent;
    copySingleFileRecord_(fRow, destFolderId, 'personal', CONFIG.OWNER_ID);
  });

  logActivity_('owner', CONFIG.OWNER_ID, 'folder_copy', folderIdMap[srcFolder.FolderID], 'folder', srcFolder.FolderName + ' (Copy)', filesToCopy.length + ' files copied', 'personal');
  return { success: true, copiedFolderId: folderIdMap[srcFolder.FolderID], copiedFilesCount: filesToCopy.length };
}

function handleOwnerDeleteFolder_(body) {
  requireOwnerAuth_(body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const folder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  if (!folder || folder.WorkspaceType !== 'personal' || folder.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Folder not found.');
  }
  if (folder.IsVault === 'true') requireVaultAuth_(body);

  const subtreeIds = collectSubtreeFolderIds_(foldersTbl.rows, folder.FolderID, 'personal', CONFIG.OWNER_ID);
  const filesTbl = readTable_(SHEETS.FILES);
  const nestedFiles = filesTbl.rows.filter(function(r) {
    return r.WorkspaceType === 'personal' && r.OwnerID === CONFIG.OWNER_ID && subtreeIds.indexOf(r.ParentFolderID) !== -1 && r.IsTrash !== 'true';
  });
  const nestedAllFiles = filesTbl.rows.filter(function(r) {
    return r.WorkspaceType === 'personal' && r.OwnerID === CONFIG.OWNER_ID && subtreeIds.indexOf(r.ParentFolderID) !== -1;
  });

  if (body.mode === 'preview') {
    let totalBytes = 0;
    nestedFiles.forEach(function(f) { totalBytes += (parseInt(f.FileSizeBytes, 10) || 0); });
    return {
      success: true,
      folderId: folder.FolderID,
      folderName: folder.FolderName,
      subfolderCount: Math.max(0, subtreeIds.length - 1),
      fileCount: nestedFiles.length,
      totalBytes: totalBytes
    };
  }

  const now = new Date().toISOString();
  if (body.mode === 'delete_forever') {
    const fileIdx = [];
    nestedAllFiles.forEach(function(r) {
      if (r.Category !== 'Note' && r.DriveFileID) {
        try { DriveApp.getFileById(r.DriveFileID).setTrashed(true); } catch (e) {}
      }
      revokeSharesForResource_(r.FileID);
      fileIdx.push(r._rowIndex);
    });
    const folderIdx = [];
    subtreeIds.forEach(function(fid) {
      revokeSharesForResource_(fid);
      const fr = findOneInTable_(foldersTbl, 'FolderID', fid);
      if (fr) folderIdx.push(fr._rowIndex);
    });
    deleteRowIndices_(filesTbl.sheet, fileIdx);
    deleteRowIndices_(foldersTbl.sheet, folderIdx);
    logActivity_('owner', CONFIG.OWNER_ID, 'folder_delete', folder.FolderID, 'folder', folder.FolderName, 'Deleted permanently with ' + fileIdx.length + ' files', 'personal');
    return { success: true, deletedFiles: fileIdx.length, deletedFolders: folderIdx.length };
  }

  // Default safe mode: move folder & nested contents to Trash
  subtreeIds.forEach(function(fid) {
    const fr = findOneInTable_(foldersTbl, 'FolderID', fid);
    if (fr && fr.IsTrash !== 'true') {
      updateRowObj_(SHEETS.FOLDERS, fr._rowIndex, foldersTbl.headers, fr, { IsTrash: 'true', TrashDate: now, UpdatedAt: now });
    }
  });
  nestedFiles.forEach(function(r) {
    updateRowObj_(SHEETS.FILES, r._rowIndex, filesTbl.headers, r, { IsTrash: 'true', TrashDate: now, UpdatedAt: now });
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'folder_trash', folder.FolderID, 'folder', folder.FolderName, 'Moved folder and ' + nestedFiles.length + ' files to Trash', 'personal');
  return { success: true, trashedFolders: subtreeIds.length, trashedFiles: nestedFiles.length };
}

function handleOwnerRestoreFolder_(body) {
  requireOwnerAuth_(body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const folder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  if (!folder || folder.WorkspaceType !== 'personal' || folder.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Folder not found.');
  }
  if (folder.IsVault === 'true') requireVaultAuth_(body);
  const now = new Date().toISOString();
  const subtreeIds = collectSubtreeFolderIds_(foldersTbl.rows, folder.FolderID, 'personal', CONFIG.OWNER_ID);
  const parentCheck = findOneInTable_(foldersTbl, 'FolderID', folder.ParentFolderID);
  const restoredParent = (folder.ParentFolderID !== 'root' && (!parentCheck || parentCheck.IsTrash === 'true')) ? 'root' : folder.ParentFolderID;

  subtreeIds.forEach(function(fid, idx) {
    const fr = findOneInTable_(foldersTbl, 'FolderID', fid);
    if (fr) {
      updateRowObj_(SHEETS.FOLDERS, fr._rowIndex, foldersTbl.headers, fr, {
        ParentFolderID: idx === 0 ? restoredParent : fr.ParentFolderID,
        IsTrash: 'false',
        TrashDate: '',
        UpdatedAt: now
      });
    }
  });
  const filesTbl = readTable_(SHEETS.FILES);
  filesTbl.rows.forEach(function(r) {
    if (r.WorkspaceType === 'personal' && r.OwnerID === CONFIG.OWNER_ID && subtreeIds.indexOf(r.ParentFolderID) !== -1 && r.IsTrash === 'true') {
      updateRowObj_(SHEETS.FILES, r._rowIndex, filesTbl.headers, r, { IsTrash: 'false', TrashDate: '', UpdatedAt: now });
    }
  });
  logActivity_('owner', CONFIG.OWNER_ID, 'folder_restore', folder.FolderID, 'folder', folder.FolderName, '', 'personal');
  return { success: true };
}

function handleGetFolderArchiveManifest_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const rootFolder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  if (!rootFolder || rootFolder.WorkspaceType !== 'personal' || rootFolder.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Folder not found.');
  }
  if (rootFolder.IsVault === 'true' && !vaultUnlocked) {
    throw makeError_('VAULT_LOCKED', 'Unlock Vault to download this folder.');
  }

  const byId = {};
  foldersTbl.rows.forEach(function(f) { byId[f.FolderID] = f; });
  const subtreeIds = collectSubtreeFolderIds_(foldersTbl.rows, rootFolder.FolderID, 'personal', CONFIG.OWNER_ID);

  function buildRelPath(fid) {
    const parts = [];
    let cur = byId[fid];
    let guard = 0;
    while (cur && guard < 50) {
      parts.unshift(cur.FolderName);
      if (cur.FolderID === rootFolder.FolderID) break;
      cur = byId[cur.ParentFolderID];
      guard++;
    }
    return parts.join('/');
  }

  const filesTbl = readTable_(SHEETS.FILES);
  const entries = [];
  filesTbl.rows.forEach(function(r) {
    if (r.WorkspaceType !== 'personal' || r.OwnerID !== CONFIG.OWNER_ID || r.IsTrash === 'true') return;
    if (r.IsVault === 'true' && !vaultUnlocked) return;
    if (subtreeIds.indexOf(r.ParentFolderID) === -1) return;
    const prefix = buildRelPath(r.ParentFolderID);
    entries.push({
      fileId: r.FileID,
      fileName: r.FileName,
      category: r.Category,
      isEncrypted: r.IsEncrypted === 'true',
      encryptionMeta: r.EncryptionMeta || '',
      noteContent: r.Category === 'Note' ? (r.NoteContent || '') : '',
      zipPath: prefix + '/' + (r.Category === 'Note' ? (r.FileName + '.md') : r.FileName)
    });
  });

  return {
    success: true,
    folderName: rootFolder.FolderName,
    folders: subtreeIds.map(buildRelPath),
    files: entries
  };
}

// ============================================================================
//  ENHANCED NOTES & FILE VERSION HISTORY
// ============================================================================

function saveOrUpdateNoteRecord_(opts) {
  const now = new Date().toISOString();
  const title = String(opts.title || 'Untitled Note').trim();
  const content = String(opts.content || '');
  if (content.length > 48000) {
    throw makeError_('NOTE_TOO_LARGE', 'Note exceeds Google Sheets 48,000-character cell limit. Split it or upload as a .md file.');
  }
  const noteCategory = String(opts.noteCategory || 'General');
  const checklistJSON = typeof opts.checklistJSON === 'string' ? opts.checklistJSON : JSON.stringify(opts.checklist || []);
  const attachmentsJSON = typeof opts.attachmentsJSON === 'string' ? opts.attachmentsJSON : JSON.stringify(opts.attachments || []);
  const tags = String(opts.tags || '');
  const isVault = Boolean(opts.isVault);
  const isEncrypted = Boolean(opts.isEncrypted);
  const encryptionMeta = opts.encryptionMeta ? (typeof opts.encryptionMeta === 'string' ? opts.encryptionMeta : JSON.stringify(opts.encryptionMeta)) : '';
  const bytes = utf8ByteLength_(content);
  const checksum = sha256Hex_(title + '\n' + content + '\n' + checklistJSON);

  if (opts.fileId) {
    const filesTbl = readTable_(SHEETS.FILES);
    const fRow = findOneInTable_(filesTbl, 'FileID', opts.fileId);
    if (!fRow || fRow.WorkspaceType !== opts.workspaceType || fRow.OwnerID !== opts.ownerId) {
      throw makeError_('NOT_FOUND', 'Note not found.');
    }
    const unchanged = fRow.ChecksumSHA256 === checksum && fRow.FileName === title;
    const nextVer = unchanged ? (parseInt(fRow.CurrentVersion, 10) || 1) : ((parseInt(fRow.CurrentVersion, 10) || 1) + 1);

    if (!unchanged) {
      appendRowObj_(SHEETS.FILE_VERSIONS, {
        VersionID: 'ver_' + randomHex_(14),
        ResourceID: fRow.FileID,
        ResourceType: 'note',
        VersionNumber: String(fRow.CurrentVersion || '1'),
        DriveFileID: '',
        FileName: fRow.FileName,
        MimeType: 'text/markdown',
        FileSizeBytes: fRow.FileSizeBytes,
        ChecksumSHA256: fRow.ChecksumSHA256,
        NoteContent: fRow.NoteContent || '',
        Summary: 'Previous version saved automatically',
        CreatedBy: opts.ownerId,
        CreatedAt: fRow.UpdatedAt || fRow.CreatedAt || now
      });
    }

    const updatedFile = updateRowObj_(SHEETS.FILES, fRow._rowIndex, filesTbl.headers, fRow, {
      FileName: title,
      FileSizeBytes: String(bytes),
      FileSize: formatSizeDisplay_(bytes),
      Tags: tags,
      IsVault: String(isVault),
      IsEncrypted: String(isEncrypted),
      EncryptionMeta: encryptionMeta,
      ChecksumSHA256: checksum,
      CurrentVersion: String(nextVer),
      NoteContent: content,
      UpdatedAt: now
    });

    const notesTbl = readTable_(SHEETS.NOTES);
    const nRow = findOneInTable_(notesTbl, 'FileID', fRow.FileID);
    if (nRow) {
      updateRowObj_(SHEETS.NOTES, nRow._rowIndex, notesTbl.headers, nRow, {
        Title: title,
        NoteCategory: noteCategory,
        ContentMarkdown: content,
        ChecklistJSON: checklistJSON,
        AttachmentsJSON: attachmentsJSON,
        Tags: tags,
        IsVault: String(isVault),
        IsEncrypted: String(isEncrypted),
        EncryptionMeta: encryptionMeta,
        CurrentVersion: String(nextVer),
        UpdatedAt: now
      });
    }

    if (!unchanged) {
      logActivity_(opts.actorType, opts.ownerId, 'edit', fRow.FileID, 'note', title, 'Updated to v' + nextVer, opts.workspaceType);
    }
    const dto = sanitizeFileDto_(updatedFile, false);
    dto.NoteCategory = noteCategory;
    dto.ChecklistJSON = checklistJSON;
    dto.AttachmentsJSON = attachmentsJSON;
    return { success: true, fileId: fRow.FileID, file: dto, versionCreated: !unchanged };
  }

  // Create new note
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const parentFolderId = assertFolderAccessible_(foldersTbl, opts.parentFolderId || 'root', opts.workspaceType, opts.ownerId);
  const fileId = 'note_' + randomHex_(16);
  const createdFile = appendRowObj_(SHEETS.FILES, {
    FileID: fileId,
    DriveFileID: '',
    OwnerID: opts.ownerId,
    WorkspaceType: opts.workspaceType,
    ParentFolderID: parentFolderId,
    FileName: title,
    OriginalFileName: title + '.md',
    Description: '',
    Category: 'Note',
    MimeType: 'text/markdown',
    FileSizeBytes: String(bytes),
    FileSize: formatSizeDisplay_(bytes),
    FileLink: '',
    Tags: tags,
    Visibility: 'private',
    IsFavorite: 'false',
    IsVault: String(isVault),
    IsEncrypted: String(isEncrypted),
    EncryptionMeta: encryptionMeta,
    IsTrash: 'false',
    TrashDate: '',
    GuestStatus: opts.workspaceType === 'guest' ? 'pending' : '',
    ChecksumSHA256: checksum,
    CurrentVersion: '1',
    NoteContent: content,
    LastOpenedAt: '',
    CreatedAt: now,
    UpdatedAt: now
  });

  appendRowObj_(SHEETS.NOTES, {
    NoteID: 'nt_' + fileId,
    FileID: fileId,
    OwnerID: opts.ownerId,
    WorkspaceType: opts.workspaceType,
    ParentFolderID: parentFolderId,
    Title: title,
    NoteCategory: noteCategory,
    ContentMarkdown: content,
    ChecklistJSON: checklistJSON,
    AttachmentsJSON: attachmentsJSON,
    Tags: tags,
    IsFavorite: 'false',
    IsVault: String(isVault),
    IsEncrypted: String(isEncrypted),
    EncryptionMeta: encryptionMeta,
    IsTrash: 'false',
    TrashDate: '',
    CurrentVersion: '1',
    CreatedAt: now,
    UpdatedAt: now
  });

  appendRowObj_(SHEETS.FILE_VERSIONS, {
    VersionID: 'ver_' + randomHex_(14),
    ResourceID: fileId,
    ResourceType: 'note',
    VersionNumber: '1',
    DriveFileID: '',
    FileName: title,
    MimeType: 'text/markdown',
    FileSizeBytes: String(bytes),
    ChecksumSHA256: checksum,
    NoteContent: content,
    Summary: 'Initial note',
    CreatedBy: opts.ownerId,
    CreatedAt: now
  });

  logActivity_(opts.actorType, opts.ownerId, 'create', fileId, 'note', title, noteCategory, opts.workspaceType);
  const dto = sanitizeFileDto_(createdFile, false);
  dto.NoteCategory = noteCategory;
  dto.ChecklistJSON = checklistJSON;
  dto.AttachmentsJSON = attachmentsJSON;
  return { success: true, fileId: fileId, file: dto };
}

function handleOwnerSaveNote_(body) {
  const isVault = Boolean(body.isVault);
  if (isVault) requireVaultAuth_(body); else requireOwnerAuth_(body);
  return saveOrUpdateNoteRecord_({
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    actorType: 'owner',
    parentFolderId: body.parentFolderId || 'root',
    title: body.title,
    content: body.content,
    noteCategory: body.noteCategory,
    checklist: body.checklist,
    attachments: body.attachments,
    tags: body.tags,
    isVault: isVault,
    isEncrypted: body.isEncrypted,
    encryptionMeta: body.encryptionMeta
  });
}

function handleOwnerUpdateNote_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const isVault = body.isVault !== undefined ? Boolean(body.isVault) : (found.row.IsVault === 'true');
  if (isVault) requireVaultAuth_(body);
  return saveOrUpdateNoteRecord_({
    fileId: body.fileId,
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    actorType: 'owner',
    title: body.title !== undefined ? body.title : found.row.FileName,
    content: body.content !== undefined ? body.content : found.row.NoteContent,
    noteCategory: body.noteCategory || 'General',
    checklist: body.checklist || [],
    attachments: body.attachments || [],
    tags: body.tags !== undefined ? body.tags : found.row.Tags,
    isVault: isVault,
    isEncrypted: body.isEncrypted !== undefined ? body.isEncrypted : (found.row.IsEncrypted === 'true'),
    encryptionMeta: body.encryptionMeta !== undefined ? body.encryptionMeta : found.row.EncryptionMeta
  });
}

function handleListVersions_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const verTbl = readTable_(SHEETS.FILE_VERSIONS);
  const versions = verTbl.rows.filter(function(v) {
    return v.ResourceID === found.row.FileID;
  }).sort(function(a, b) {
    return (parseInt(b.VersionNumber, 10) || 0) - (parseInt(a.VersionNumber, 10) || 0);
  }).map(function(v) {
    return {
      VersionID: v.VersionID,
      VersionNumber: parseInt(v.VersionNumber, 10) || 1,
      FileName: v.FileName,
      FileSizeBytes: parseInt(v.FileSizeBytes, 10) || 0,
      FileSize: formatSizeDisplay_(parseInt(v.FileSizeBytes, 10) || 0),
      Summary: v.Summary || '',
      NoteContent: v.ResourceType === 'note' ? (v.NoteContent || '') : '',
      CreatedAt: v.CreatedAt
    };
  });
  return { success: true, currentVersion: parseInt(found.row.CurrentVersion, 10) || 1, versions: versions };
}

function handleUploadFileVersion_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  if (found.row.Category === 'Note') {
    throw makeError_('BAD_REQUEST', 'Use updateNote to save note versions.');
  }
  return performUpload_({
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    actorType: 'owner',
    driveFolder: DriveApp.getFolderById(getDocumentFolderId_()),
    parentFolderId: found.row.ParentFolderID,
    isVault: found.row.IsVault === 'true',
    isEncrypted: Boolean(body.isEncrypted),
    encryptionMeta: body.encryptionMeta || null,
    body: Object.assign({}, body, {
      fileName: found.row.FileName,
      originalFileName: body.originalFileName || found.row.OriginalFileName,
      duplicatePolicy: 'replace'
    })
  });
}

function handleRestoreVersion_(body) {
  requireOwnerAuth_(body);
  const found = getOwnedFileOrThrow_(body.fileId, body);
  const verTbl = readTable_(SHEETS.FILE_VERSIONS);
  const targetVer = findOneInTable_(verTbl, 'VersionID', body.versionId);
  if (!targetVer || targetVer.ResourceID !== found.row.FileID) {
    throw makeError_('NOT_FOUND', 'Version not found.');
  }
  const now = new Date().toISOString();
  const nextVerNum = (parseInt(found.row.CurrentVersion, 10) || 1) + 1;

  // Snapshot current state first if distinct
  if (found.row.ChecksumSHA256 !== targetVer.ChecksumSHA256) {
    appendRowObj_(SHEETS.FILE_VERSIONS, {
      VersionID: 'ver_' + randomHex_(14),
      ResourceID: found.row.FileID,
      ResourceType: found.row.Category === 'Note' ? 'note' : 'file',
      VersionNumber: String(found.row.CurrentVersion || '1'),
      DriveFileID: found.row.DriveFileID,
      FileName: found.row.FileName,
      MimeType: found.row.MimeType,
      FileSizeBytes: found.row.FileSizeBytes,
      ChecksumSHA256: found.row.ChecksumSHA256,
      NoteContent: found.row.NoteContent || '',
      Summary: 'Before restoring v' + targetVer.VersionNumber,
      CreatedBy: CONFIG.OWNER_ID,
      CreatedAt: now
    });
  }

  const patch = {
    FileName: targetVer.FileName || found.row.FileName,
    FileSizeBytes: targetVer.FileSizeBytes,
    FileSize: formatSizeDisplay_(parseInt(targetVer.FileSizeBytes, 10) || 0),
    ChecksumSHA256: targetVer.ChecksumSHA256,
    CurrentVersion: String(nextVerNum),
    UpdatedAt: now
  };
  if (found.row.Category === 'Note') {
    patch.NoteContent = targetVer.NoteContent || '';
  } else if (targetVer.DriveFileID) {
    patch.DriveFileID = targetVer.DriveFileID;
    patch.MimeType = targetVer.MimeType || found.row.MimeType;
  }
  const updated = updateRowObj_(SHEETS.FILES, found.row._rowIndex, found.table.headers, found.row, patch);

  if (found.row.Category === 'Note') {
    const notesTbl = readTable_(SHEETS.NOTES);
    const nRow = findOneInTable_(notesTbl, 'FileID', found.row.FileID);
    if (nRow) {
      updateRowObj_(SHEETS.NOTES, nRow._rowIndex, notesTbl.headers, nRow, {
        Title: patch.FileName,
        ContentMarkdown: patch.NoteContent,
        CurrentVersion: String(nextVerNum),
        UpdatedAt: now
      });
    }
  }
  logActivity_('owner', CONFIG.OWNER_ID, 'restore_version', found.row.FileID, found.row.Category === 'Note' ? 'note' : 'file', patch.FileName, 'Restored from v' + targetVer.VersionNumber, 'personal');
  return { success: true, file: sanitizeFileDto_(updated, false) };
}

// ============================================================================
//  GUEST WORKSPACE (OPEN PUBLIC & 4-DIGIT TOKEN PRIVATE SHARING)
// ============================================================================

function isOwnerSessionValid_(body) {
  if (!body || !body.sessionToken) return false;
  try {
    const users = readTable_(SHEETS.USERS);
    const owner = findOneInTable_(users, 'UserID', CONFIG.OWNER_ID);
    if (!owner || !owner.SessionTokenHash || !owner.SessionExpiresAt) return false;
    if (new Date(owner.SessionExpiresAt).getTime() <= Date.now()) return false;
    return constantTimeEquals_(hashToken_(String(body.sessionToken)), owner.SessionTokenHash);
  } catch (e) {
    return false;
  }
}

function computeGuestTokenHash_(digits) {
  return hashToken_('guest_tok_' + String(digits || '').trim());
}

function computeGuestBatchAuth_(batchId) {
  if (!batchId) return '';
  return hmacHex_('gbatch|' + String(batchId), getServerSecret_());
}

function isGuestRowExpired_(row, nowMs) {
  if (!row || !row.ExpiresAt) return true;
  const exp = new Date(row.ExpiresAt).getTime();
  return isNaN(exp) || exp <= nowMs;
}

function parseGuestTimelineMs_(timelineKey) {
  const key = String(timelineKey || '').trim();
  const ms = CONFIG.GUEST_TIMELINES_MS[key];
  if (!ms) {
    throw makeError_('BAD_REQUEST', 'Invalid timeline selected. Allowed options: 5m, 10m, 1h, 24h, 7d, 1M.');
  }
  return { key: key, ms: ms };
}

function collectActiveGuestTokenHashes_(filesTbl, foldersTbl, nowMs) {
  const set = new Set();
  foldersTbl.rows.forEach(function(r) {
    if (r.TokenHash && !isGuestRowExpired_(r, nowMs)) set.add(r.TokenHash);
  });
  filesTbl.rows.forEach(function(r) {
    if (r.TokenHash && !isGuestRowExpired_(r, nowMs)) set.add(r.TokenHash);
  });
  return set;
}

function generateUniqueGuestNumericToken_(filesTbl, foldersTbl, nowMs, preferredBatchId) {
  const activeHashes = collectActiveGuestTokenHashes_(filesTbl, foldersTbl, nowMs);
  for (let i = 0; i < 250; i++) {
    const n = (parseInt(randomHex_(8), 16) % 9000) + 1000;
    const tok = String(n);
    if (!activeHashes.has(computeGuestTokenHash_(tok))) return tok;
  }
  for (let j = 0; j < 250; j++) {
    const n5 = (parseInt(randomHex_(8), 16) % 90000) + 10000;
    const tok5 = String(n5);
    if (!activeHashes.has(computeGuestTokenHash_(tok5))) return tok5;
  }
  return String((parseInt(randomHex_(8), 16) % 90000) + 10000);
}

function resolvePrivateTokenForCreate_(body, filesTbl, foldersTbl, nowMs) {
  const reqTok = String(body.requestedToken || '').trim();
  const batchId = String(body.batchId || '').trim().slice(0, 64);
  if (/^\d{4,5}$/.test(reqTok)) {
    const candidateHash = computeGuestTokenHash_(reqTok);
    let collisionOther = false;
    foldersTbl.rows.forEach(function(r) {
      if (!isGuestRowExpired_(r, nowMs) && r.TokenHash === candidateHash) {
        if (!batchId || r.BatchId !== batchId) collisionOther = true;
      }
    });
    if (!collisionOther) {
      filesTbl.rows.forEach(function(r) {
        if (!isGuestRowExpired_(r, nowMs) && r.TokenHash === candidateHash) {
          if (!batchId || r.BatchId !== batchId) collisionOther = true;
        }
      });
    }
    if (!collisionOther) {
      return { tokenNumber: reqTok, tokenHash: candidateHash, batchId: batchId };
    }
  }
  const freshTok = generateUniqueGuestNumericToken_(filesTbl, foldersTbl, nowMs);
  return { tokenNumber: freshTok, tokenHash: computeGuestTokenHash_(freshTok), batchId: batchId };
}

function collectGuestSubtreeFolderIds_(folderRows, rootFolderId) {
  const ids = [rootFolderId];
  const queue = [rootFolderId];
  const seen = {};
  seen[rootFolderId] = true;
  while (queue.length > 0) {
    const cur = queue.shift();
    for (let i = 0; i < folderRows.length; i++) {
      const f = folderRows[i];
      if (f.ParentFolderID === cur && !seen[f.FolderID]) {
        seen[f.FolderID] = true;
        ids.push(f.FolderID);
        queue.push(f.FolderID);
      }
    }
  }
  return ids;
}

function sanitizeGuestFileDto_(row) {
  return {
    FileID: row.FileID,
    WorkspaceType: 'guest',
    ParentFolderID: row.ParentFolderID || 'root',
    FileName: row.FileName,
    OriginalFileName: row.OriginalFileName || row.FileName,
    Description: row.Description || '',
    Tags: row.Tags || '',
    Category: row.Category || 'Other',
    MimeType: row.MimeType || 'application/octet-stream',
    FileSizeBytes: parseInt(row.FileSizeBytes, 10) || 0,
    FileSize: row.FileSize || formatSizeDisplay_(parseInt(row.FileSizeBytes, 10) || 0),
    NoteContent: row.NoteContent || '',
    Visibility: row.Visibility === 'private' ? 'private' : 'public',
    AccessMode: row.AccessMode === 'edit' ? 'edit' : 'view',
    CanEdit: row.AccessMode === 'edit',
    TimelineKey: row.TimelineKey || '',
    ExpiresAt: row.ExpiresAt || '',
    CreatedAt: row.CreatedAt || '',
    UpdatedAt: row.UpdatedAt || row.CreatedAt || '',
    UploadDate: row.CreatedAt || ''
  };
}

function sanitizeGuestFolderDto_(row) {
  return {
    FolderID: row.FolderID,
    WorkspaceType: 'guest',
    ParentFolderID: row.ParentFolderID || 'root',
    FolderName: row.FolderName,
    Description: row.Description || '',
    Tags: row.Tags || '',
    Color: row.Color || '#2F5233',
    Icon: row.Icon || 'folder',
    Visibility: row.Visibility === 'private' ? 'private' : 'public',
    AccessMode: row.AccessMode === 'edit' ? 'edit' : 'view',
    CanEdit: row.AccessMode === 'edit',
    TimelineKey: row.TimelineKey || '',
    ExpiresAt: row.ExpiresAt || '',
    CreatedAt: row.CreatedAt || '',
    UpdatedAt: row.UpdatedAt || row.CreatedAt || ''
  };
}

function purgeExpiredGuestItems_() {
  const nowMs = Date.now();
  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);

  const expiredFolderIds = new Set();
  foldersTbl.rows.forEach(function(fr) {
    if (isGuestRowExpired_(fr, nowMs)) expiredFolderIds.add(fr.FolderID);
  });

  // Cascade expiry to nested subfolders inside expired parent folders
  let added = true;
  while (added) {
    added = false;
    foldersTbl.rows.forEach(function(fr) {
      if (!expiredFolderIds.has(fr.FolderID) && fr.ParentFolderID && fr.ParentFolderID !== 'root' && expiredFolderIds.has(fr.ParentFolderID)) {
        expiredFolderIds.add(fr.FolderID);
        added = true;
      }
    });
  }

  const fileRowIndices = [];
  let purgedFiles = 0;
  filesTbl.rows.forEach(function(r) {
    if (isGuestRowExpired_(r, nowMs) || (r.ParentFolderID && r.ParentFolderID !== 'root' && expiredFolderIds.has(r.ParentFolderID))) {
      if (r.DriveFileID) deleteDriveItemPermanently_(r.DriveFileID, false);
      fileRowIndices.push(r._rowIndex);
      purgedFiles++;
    }
  });

  const folderRowIndices = [];
  const expiredDriveFolderIds = [];
  foldersTbl.rows.forEach(function(fr) {
    if (expiredFolderIds.has(fr.FolderID)) {
      if (fr.DriveFolderID) expiredDriveFolderIds.push(fr.DriveFolderID);
      folderRowIndices.push(fr._rowIndex);
    }
  });
  // Delete children folders bottom-up before parent folder
  expiredDriveFolderIds.slice().reverse().forEach(function(dId) {
    deleteDriveItemPermanently_(dId, true);
  });

  if (fileRowIndices.length) deleteRowIndices_(filesTbl.sheet, fileRowIndices);
  if (folderRowIndices.length) deleteRowIndices_(foldersTbl.sheet, folderRowIndices);

  if (purgedFiles || folderRowIndices.length) {
    try { CacheService.getScriptCache().remove('pub_guest_root_v3'); } catch (e) {}
    logActivity_('system', 'guest_cleanup', 'guest_purge_expired', '', 'guest', 'Expired Guest Purge', 'files=' + purgedFiles + ', folders=' + folderRowIndices.length, 'guest');
  }
  return { purgedFiles: purgedFiles, purgedFolders: folderRowIndices.length };
}

function purgeExpiredGuestItemsIfAny_() {
  const nowMs = Date.now();
  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const hasExpiredFolder = foldersTbl.rows.some(function(fr) { return isGuestRowExpired_(fr, nowMs); });
  const hasExpiredFile = filesTbl.rows.some(function(r) { return isGuestRowExpired_(r, nowMs); });
  if (!hasExpiredFolder && !hasExpiredFile) return { purgedFiles: 0, purgedFolders: 0 };
  return withScriptLock_(function() {
    return purgeExpiredGuestItems_();
  });
}

function resolveGuestTokenAuthorized_(row, body) {
  if (!row) throw makeError_('NOT_FOUND', 'Guest item not found or expired.');
  if (isGuestRowExpired_(row, Date.now())) {
    purgeExpiredGuestItemsIfAny_();
    throw makeError_('EXPIRED', 'This item has expired and was permanently deleted.');
  }
  if (row.Visibility !== 'private') return true;
  if (isOwnerSessionValid_(body)) return true;
  const rawTok = String((body && (body.accessToken || body.token)) || '').trim();
  if (!rawTok || !constantTimeEquals_(row.TokenHash, computeGuestTokenHash_(rawTok))) {
    throw makeError_('PRIVATE_TOKEN_REQUIRED', 'Valid 4-digit private token is required to access this item.');
  }
  return true;
}

function verifyGuestWriteAllowed_(row, body, allowBatchCreate) {
  resolveGuestTokenAuthorized_(row, body);
  if (isOwnerSessionValid_(body)) return true;
  if (allowBatchCreate && body && body.batchId && row.BatchId && String(body.batchId) === row.BatchId) {
    const expectedBatchAuth = computeGuestBatchAuth_(row.BatchId);
    if (expectedBatchAuth && constantTimeEquals_(String(body.batchAuth || ''), expectedBatchAuth)) {
      return true;
    }
  }
  if (row.AccessMode === 'edit') return true;
  throw makeError_('FORBIDDEN', 'This item is set to View-Only and cannot be edited or deleted.');
}

function resolveTargetGuestDriveFolder_(foldersTbl, parentFolderId) {
  if (!parentFolderId || parentFolderId === 'root') {
    return getGuestRootFolder_();
  }
  const parent = findOneInTable_(foldersTbl, 'FolderID', parentFolderId);
  if (parent && parent.DriveFolderID) {
    try {
      const df = DriveApp.getFolderById(parent.DriveFolderID);
      if (!df.isTrashed()) return df;
    } catch (e) {}
  }
  return getGuestRootFolder_();
}

function handleGuestReserveToken_(body) {
  purgeExpiredGuestItemsIfAny_();
  const nowMs = Date.now();
  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const tok = generateUniqueGuestNumericToken_(filesTbl, foldersTbl, nowMs);
  return { success: true, token: tok };
}

function handleGuestList_(body) {
  purgeExpiredGuestItemsIfAny_();
  const parentFolderId = String((body && body.parentFolderId) || 'root').trim() || 'root';
  const nowMs = Date.now();

  if (parentFolderId === 'root') {
    try {
      const cached = CacheService.getScriptCache().get('pub_guest_root_v3');
      if (cached) {
        const parsed = JSON.parse(cached);
        // Double check nothing in cache has expired right now
        const stillFresh = !(parsed.files || []).some(function(f) { return isGuestRowExpired_(f, nowMs); }) &&
                           !(parsed.folders || []).some(function(fl) { return isGuestRowExpired_(fl, nowMs); });
        if (stillFresh) return parsed;
      }
    } catch (e) {}

    const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
    const filesTbl = readTable_(SHEETS.GUEST_FILES);

    const folders = foldersTbl.rows.filter(function(fl) {
      return (fl.ParentFolderID || 'root') === 'root' && fl.Visibility !== 'private' && !isGuestRowExpired_(fl, nowMs);
    }).map(sanitizeGuestFolderDto_);

    const files = filesTbl.rows.filter(function(f) {
      return (f.ParentFolderID || 'root') === 'root' && f.Visibility !== 'private' && !isGuestRowExpired_(f, nowMs);
    }).sort(function(a, b) {
      return new Date(b.CreatedAt) - new Date(a.CreatedAt);
    }).map(sanitizeGuestFileDto_);

    const payload = { success: true, parentFolderId: 'root', folders: folders, files: files, breadcrumbs: [] };
    try { CacheService.getScriptCache().put('pub_guest_root_v3', JSON.stringify(payload), 15); } catch (e) {}
    return payload;
  }

  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const parentFolder = findOneInTable_(foldersTbl, 'FolderID', parentFolderId);
  if (!parentFolder || isGuestRowExpired_(parentFolder, nowMs)) {
    throw makeError_('NOT_FOUND', 'Folder not found or expired.');
  }
  resolveGuestTokenAuthorized_(parentFolder, body);

  // Build breadcrumbs within Guest tree
  const byId = {};
  foldersTbl.rows.forEach(function(fl) { byId[fl.FolderID] = fl; });
  const breadcrumbs = [];
  let cur = parentFolder;
  let guard = 0;
  while (cur && guard < 40) {
    breadcrumbs.unshift({ FolderID: cur.FolderID, FolderName: cur.FolderName });
    cur = (cur.ParentFolderID && cur.ParentFolderID !== 'root') ? byId[cur.ParentFolderID] : null;
    guard++;
  }

  const childFolders = foldersTbl.rows.filter(function(fl) {
    return fl.ParentFolderID === parentFolderId && !isGuestRowExpired_(fl, nowMs) &&
           (fl.Visibility !== 'private' || isOwnerSessionValid_(body) ||
            (parentFolder.Visibility === 'private' && fl.TokenHash === parentFolder.TokenHash));
  }).map(sanitizeGuestFolderDto_);

  const childFiles = filesTbl.rows.filter(function(f) {
    return f.ParentFolderID === parentFolderId && !isGuestRowExpired_(f, nowMs) &&
           (f.Visibility !== 'private' || isOwnerSessionValid_(body) ||
            (parentFolder.Visibility === 'private' && f.TokenHash === parentFolder.TokenHash));
  }).sort(function(a, b) {
    return new Date(b.CreatedAt) - new Date(a.CreatedAt);
  }).map(sanitizeGuestFileDto_);

  return {
    success: true,
    parentFolderId: parentFolderId,
    folder: sanitizeGuestFolderDto_(parentFolder),
    breadcrumbs: breadcrumbs,
    folders: childFolders,
    files: childFiles
  };
}

function handleGuestUnlockByToken_(body) {
  purgeExpiredGuestItemsIfAny_();
  const token = String((body && body.token) || '').trim();
  const clientBucket = 'gtok_' + String((body && body.clientId) || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const rlClient = checkRateLimit_(clientBucket, CONFIG.GUEST_TOKEN_MAX_ATTEMPTS, 300);
  if (!rlClient.allowed) {
    throw makeError_('RATE_LIMITED', 'Too many wrong token attempts. Please wait ' + rlClient.waitSec + 's.');
  }
  const rlGlobal = checkRateLimit_('gtok_global', 60, 120);
  if (!rlGlobal.allowed) {
    throw makeError_('RATE_LIMITED', 'Rate limit active. Please wait a moment and try again.');
  }

  if (!/^\d{4,5}$/.test(token)) {
    recordRateFailure_(clientBucket, CONFIG.GUEST_TOKEN_MAX_ATTEMPTS, 300);
    recordRateFailure_('gtok_global', 60, 120);
    throw makeError_('INVALID_TOKEN', 'Enter a valid 4-digit token number.');
  }

  const targetHash = computeGuestTokenHash_(token);
  const nowMs = Date.now();
  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);

  const matchedFolders = foldersTbl.rows.filter(function(fl) {
    return fl.Visibility === 'private' && !isGuestRowExpired_(fl, nowMs) && constantTimeEquals_(fl.TokenHash, targetHash);
  });
  const matchedFolderIdSet = new Set(matchedFolders.map(function(fl) { return fl.FolderID; }));

  // Top-most unlocked folders (hide nested subfolders on landing unlock; user opens parent folder to see them)
  const topFolders = matchedFolders.filter(function(fl) {
    return !matchedFolderIdSet.has(fl.ParentFolderID);
  }).map(sanitizeGuestFolderDto_);

  // Unlocked files whose parent folder is NOT already represented in matchedFolders
  const topFiles = filesTbl.rows.filter(function(f) {
    return f.Visibility === 'private' && !isGuestRowExpired_(f, nowMs) &&
           constantTimeEquals_(f.TokenHash, targetHash) && !matchedFolderIdSet.has(f.ParentFolderID);
  }).map(sanitizeGuestFileDto_);

  if (topFolders.length === 0 && topFiles.length === 0) {
    recordRateFailure_(clientBucket, CONFIG.GUEST_TOKEN_MAX_ATTEMPTS, 300);
    recordRateFailure_('gtok_global', 60, 120);
    throw makeError_('INVALID_TOKEN', 'Invalid or expired token number.');
  }

  clearRateLimit_(clientBucket);
  return {
    success: true,
    tokenNumber: token,
    folders: topFolders,
    files: topFiles
  };
}

function prepareGuestUploadParams_(body, nowMs) {
  const origName = String(body.originalFileName || body.fileName || 'guest_upload');
  const mimeType = String(body.mimeType || 'application/octet-stream');
  validateGuestFileSafety_(origName, mimeType);

  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const parentFolderId = String(body.parentFolderId || 'root').trim() || 'root';

  let visibility = body.visibility === 'private' ? 'private' : 'public';
  let accessMode = body.accessMode === 'edit' ? 'edit' : 'view';
  let timelineKey = '';
  let expiresAt = '';
  let tokenHash = '';
  let tokenNumber = '';
  let batchId = String(body.batchId || '').trim().slice(0, 64);

  if (parentFolderId !== 'root') {
    const parent = findOneInTable_(foldersTbl, 'FolderID', parentFolderId);
    if (!parent || isGuestRowExpired_(parent, nowMs)) {
      throw makeError_('NOT_FOUND', 'Destination folder not found or expired.');
    }
    verifyGuestWriteAllowed_(parent, body, true);
    visibility = parent.Visibility === 'private' ? 'private' : 'public';
    accessMode = parent.AccessMode === 'edit' ? 'edit' : 'view';
    timelineKey = parent.TimelineKey;
    expiresAt = parent.ExpiresAt;
    tokenHash = parent.TokenHash || '';
    if (parent.BatchId && !batchId) batchId = parent.BatchId;
    if (visibility === 'private' && body.accessToken) tokenNumber = String(body.accessToken).trim();
  } else {
    const parsedT = parseGuestTimelineMs_(body.timeline || body.timelineKey);
    timelineKey = parsedT.key;
    expiresAt = new Date(nowMs + parsedT.ms).toISOString();
    if (visibility === 'private') {
      const tokInfo = resolvePrivateTokenForCreate_(body, filesTbl, foldersTbl, nowMs);
      tokenNumber = tokInfo.tokenNumber;
      tokenHash = tokInfo.tokenHash;
    }
  }

  return {
    origName: origName,
    mimeType: mimeType,
    finalName: String(body.fileName || origName).trim().slice(0, 180) || origName,
    parentFolderId: parentFolderId,
    foldersTbl: foldersTbl,
    visibility: visibility,
    accessMode: accessMode,
    timelineKey: timelineKey,
    expiresAt: expiresAt,
    tokenHash: tokenHash,
    tokenNumber: tokenNumber,
    batchId: batchId
  };
}

function finalizeGuestFileRecord_(p) {
  const nowIso = new Date().toISOString();
  const fileId = 'gfil_' + randomHex_(16);
  const category = detectCategory_(p.mimeType, p.finalName);
  const fileSizeDisplay = formatSizeDisplay_(p.actualBytes);

  const created = appendRowObj_(SHEETS.GUEST_FILES, {
    FileID: fileId,
    DriveFileID: p.driveFileId,
    ParentFolderID: p.parentFolderId,
    FileName: p.finalName,
    OriginalFileName: p.origName,
    Description: String(p.description || ''),
    Tags: String(p.tags || ''),
    Category: category,
    MimeType: p.mimeType,
    FileSizeBytes: String(p.actualBytes),
    FileSize: fileSizeDisplay,
    NoteContent: '',
    Visibility: p.visibility,
    AccessMode: p.accessMode,
    TokenHash: p.tokenHash || '',
    BatchId: p.batchId || '',
    TimelineKey: p.timelineKey,
    ExpiresAt: p.expiresAt,
    CreatedAt: nowIso,
    UpdatedAt: nowIso
  });

  logActivity_('guest', 'public_guest', 'guest_upload', fileId, 'file', p.finalName, p.visibility + '/' + p.accessMode + ' (' + p.timelineKey + ')', 'guest');

  const res = {
    success: true,
    fileId: fileId,
    fileName: p.finalName,
    file: sanitizeGuestFileDto_(created)
  };
  if (p.visibility === 'private' && p.tokenNumber && p.parentFolderId === 'root') {
    res.tokenNumber = p.tokenNumber;
  }
  return res;
}

function handleGuestUpload_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    if (!body || !body.fileData) {
      throw makeError_('BAD_REQUEST', 'No file data provided.');
    }
    const base64Str = String(body.fileData);
    if (Math.floor(base64Str.length * 0.75) > CONFIG.MAX_SINGLE_REQUEST_BYTES) {
      throw makeError_('USE_RESUMABLE_UPLOAD', 'File exceeds single-shot threshold; use resumable chunked upload.');
    }
    const nowMs = Date.now();
    const prep = prepareGuestUploadParams_(body, nowMs);
    const bytes = Utilities.base64Decode(base64Str);
    const actualBytes = bytes.length;

    const driveFolder = resolveTargetGuestDriveFolder_(prep.foldersTbl, prep.parentFolderId);
    const blob = Utilities.newBlob(bytes, prep.mimeType, prep.finalName);
    const driveFile = driveFolder.createFile(blob);
    try { driveFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}

    return finalizeGuestFileRecord_({
      parentFolderId: prep.parentFolderId,
      driveFileId: driveFile.getId(),
      finalName: prep.finalName,
      origName: prep.origName,
      description: String(body.description || ''),
      tags: String(body.tags || ''),
      mimeType: prep.mimeType,
      actualBytes: actualBytes,
      visibility: prep.visibility,
      accessMode: prep.accessMode,
      tokenHash: prep.tokenHash,
      tokenNumber: prep.tokenNumber,
      batchId: prep.batchId,
      timelineKey: prep.timelineKey,
      expiresAt: prep.expiresAt
    });
  });
}

function handleGuestInitResumableUpload_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const nowMs = Date.now();
    const prep = prepareGuestUploadParams_(body, nowMs);
    const fileSizeBytes = parseInt(body.fileSizeBytes, 10) || 0;
    const driveFolder = resolveTargetGuestDriveFolder_(prep.foldersTbl, prep.parentFolderId);
    const sessionUri = initiateDriveResumableSession_(prep.finalName, prep.mimeType, fileSizeBytes, driveFolder.getId());
    const uploadSessionId = 'rus_' + randomHex_(24);

    saveResumableSession_(uploadSessionId, {
      uploadSessionId: uploadSessionId,
      sessionUri: sessionUri,
      workspaceType: 'guest',
      parentFolderId: prep.parentFolderId,
      finalName: prep.finalName,
      origName: prep.origName,
      description: String(body.description || ''),
      tags: String(body.tags || ''),
      mimeType: prep.mimeType,
      storedMime: prep.mimeType,
      fileSizeBytes: fileSizeBytes,
      visibility: prep.visibility,
      accessMode: prep.accessMode,
      tokenHash: prep.tokenHash,
      tokenNumber: prep.tokenNumber,
      batchId: prep.batchId,
      timelineKey: prep.timelineKey,
      expiresAt: prep.expiresAt,
      uploadedBytes: 0
    });

    const out = {
      success: true,
      uploadSessionId: uploadSessionId,
      chunkSize: CONFIG.RESUMABLE_CHUNK_BYTES
    };
    if (prep.visibility === 'private' && prep.tokenNumber && prep.parentFolderId === 'root') {
      out.tokenNumber = prep.tokenNumber;
    }
    return out;
  });
}

function handleGuestDownloadChunk_(body) {
  purgeExpiredGuestItemsIfAny_();
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const row = findOneInTable_(filesTbl, 'FileID', body.fileId);
  resolveGuestTokenAuthorized_(row, body);
  return readDriveRangeChunk_(row, body.start, body.end);
}

function handleGuestCreateFolder_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const folderName = String((body && body.folderName) || '').trim().slice(0, 120);
    if (!folderName) {
      throw makeError_('BAD_REQUEST', 'Folder name is required.');
    }
    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const parentFolderId = String(body.parentFolderId || 'root').trim() || 'root';

    let parentRow = null;
    if (parentFolderId !== 'root') {
      parentRow = findOneInTable_(foldersTbl, 'FolderID', parentFolderId);
      if (!parentRow || isGuestRowExpired_(parentRow, nowMs)) {
        throw makeError_('NOT_FOUND', 'Parent folder not found or expired.');
      }
      verifyGuestWriteAllowed_(parentRow, body, true);
    }

    // Reuse existing subfolder inside batch upload / relative folder upload when getExisting=true
    if (body.getExisting) {
      for (let i = 0; i < foldersTbl.rows.length; i++) {
        const cand = foldersTbl.rows[i];
        if (cand.ParentFolderID === parentFolderId &&
            cand.FolderName.toLowerCase() === folderName.toLowerCase() &&
            !isGuestRowExpired_(cand, nowMs) &&
            (!body.batchId || cand.BatchId === String(body.batchId) || cand.AccessMode === 'edit')) {
          return {
            success: true,
            folder: sanitizeGuestFolderDto_(cand),
            batchAuth: body.batchId ? computeGuestBatchAuth_(body.batchId) : ''
          };
        }
      }
    }

    let visibility = body.visibility === 'private' ? 'private' : 'public';
    let accessMode = body.accessMode === 'edit' ? 'edit' : 'view';
    let timelineKey = '';
    let expiresAt = '';
    let tokenHash = '';
    let tokenNumber = '';
    let batchId = String(body.batchId || ('gb_' + randomHex_(10))).trim().slice(0, 64);

    if (parentRow) {
      visibility = parentRow.Visibility === 'private' ? 'private' : 'public';
      accessMode = parentRow.AccessMode === 'edit' ? 'edit' : 'view';
      timelineKey = parentRow.TimelineKey;
      expiresAt = parentRow.ExpiresAt;
      tokenHash = parentRow.TokenHash || '';
      if (parentRow.BatchId && !body.batchId) batchId = parentRow.BatchId;
    } else {
      const parsedT = parseGuestTimelineMs_(body.timeline || body.timelineKey);
      timelineKey = parsedT.key;
      expiresAt = new Date(nowMs + parsedT.ms).toISOString();
      if (visibility === 'private') {
        const tokInfo = resolvePrivateTokenForCreate_(body, filesTbl, foldersTbl, nowMs);
        tokenNumber = tokInfo.tokenNumber;
        tokenHash = tokInfo.tokenHash;
      }
    }

    const parentDriveFolder = resolveTargetGuestDriveFolder_(foldersTbl, parentFolderId);
    const createdDriveFolder = parentDriveFolder.createFolder(folderName);
    try { createdDriveFolder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}

    const folderId = 'gfld_' + randomHex_(14);
    const created = appendRowObj_(SHEETS.GUEST_FOLDERS, {
      FolderID: folderId,
      DriveFolderID: createdDriveFolder.getId(),
      ParentFolderID: parentFolderId,
      FolderName: folderName,
      Description: String(body.description || ''),
      Tags: String(body.tags || ''),
      Color: String(body.color || '#2F5233'),
      Icon: String(body.icon || 'folder'),
      Visibility: visibility,
      AccessMode: accessMode,
      TokenHash: tokenHash,
      BatchId: batchId,
      TimelineKey: timelineKey,
      ExpiresAt: expiresAt,
      CreatedAt: nowIso,
      UpdatedAt: nowIso
    });

    logActivity_('guest', 'public_guest', 'guest_folder_create', folderId, 'folder', folderName, visibility + '/' + accessMode + ' (' + timelineKey + ')', 'guest');

    const res = {
      success: true,
      folder: sanitizeGuestFolderDto_(created),
      batchId: batchId,
      batchAuth: computeGuestBatchAuth_(batchId)
    };
    if (visibility === 'private' && tokenNumber && parentFolderId === 'root') {
      res.tokenNumber = tokenNumber;
    }
    return res;
  });
}

function handleGuestSaveNote_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const title = String((body && body.title) || '').trim().slice(0, 180);
    if (!title) throw makeError_('BAD_REQUEST', 'Note title is required.');
    const content = String((body && body.content) || '');
    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();
    const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const parentFolderId = String(body.parentFolderId || 'root').trim() || 'root';

    let visibility = body.visibility === 'private' ? 'private' : 'public';
    let accessMode = body.accessMode === 'edit' ? 'edit' : 'view';
    let timelineKey = '';
    let expiresAt = '';
    let tokenHash = '';
    let tokenNumber = '';

    if (parentFolderId !== 'root') {
      const parent = findOneInTable_(foldersTbl, 'FolderID', parentFolderId);
      if (!parent || isGuestRowExpired_(parent, nowMs)) {
        throw makeError_('NOT_FOUND', 'Destination folder not found or expired.');
      }
      verifyGuestWriteAllowed_(parent, body, true);
      visibility = parent.Visibility === 'private' ? 'private' : 'public';
      accessMode = parent.AccessMode === 'edit' ? 'edit' : 'view';
      timelineKey = parent.TimelineKey;
      expiresAt = parent.ExpiresAt;
      tokenHash = parent.TokenHash || '';
    } else {
      const parsedT = parseGuestTimelineMs_(body.timeline || body.timelineKey);
      timelineKey = parsedT.key;
      expiresAt = new Date(nowMs + parsedT.ms).toISOString();
      if (visibility === 'private') {
        const tokInfo = resolvePrivateTokenForCreate_(body, filesTbl, foldersTbl, nowMs);
        tokenNumber = tokInfo.tokenNumber;
        tokenHash = tokInfo.tokenHash;
      }
    }

    const fileId = 'gnt_' + randomHex_(14);
    const bytes = utf8ByteLength_(content);
    const created = appendRowObj_(SHEETS.GUEST_FILES, {
      FileID: fileId,
      DriveFileID: '',
      ParentFolderID: parentFolderId,
      FileName: title,
      OriginalFileName: title + '.md',
      Description: String(body.description || ''),
      Tags: String(body.tags || ''),
      Category: 'Note',
      MimeType: 'text/markdown',
      FileSizeBytes: String(bytes),
      FileSize: formatSizeDisplay_(bytes),
      NoteContent: content,
      Visibility: visibility,
      AccessMode: accessMode,
      TokenHash: tokenHash,
      BatchId: '',
      TimelineKey: timelineKey,
      ExpiresAt: expiresAt,
      CreatedAt: nowIso,
      UpdatedAt: nowIso
    });

    logActivity_('guest', 'public_guest', 'guest_note_create', fileId, 'note', title, visibility + '/' + accessMode + ' (' + timelineKey + ')', 'guest');

    const res = { success: true, fileId: fileId, file: sanitizeGuestFileDto_(created) };
    if (visibility === 'private' && tokenNumber && parentFolderId === 'root') {
      res.tokenNumber = tokenNumber;
    }
    return res;
  });
}

function handleGuestDownload_(body, isPreview) {
  purgeExpiredGuestItemsIfAny_();
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const row = findOneInTable_(filesTbl, 'FileID', body.fileId);
  resolveGuestTokenAuthorized_(row, body);
  if (row.Category === 'Note') {
    return {
      success: true,
      fileId: row.FileID,
      fileName: row.FileName,
      mimeType: 'text/markdown',
      noteContent: row.NoteContent || '',
      isPreview: Boolean(isPreview)
    };
  }
  return readDriveBlobAsPayload_(row, isPreview);
}

function handleGuestUpdateFile_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const row = findOneInTable_(filesTbl, 'FileID', body.fileId);
    verifyGuestWriteAllowed_(row, body, false);
    const patch = { UpdatedAt: new Date().toISOString() };
    if (body.fileName !== undefined && String(body.fileName).trim()) {
      patch.FileName = String(body.fileName).trim().slice(0, 180);
      if (row.DriveFileID) {
        try { DriveApp.getFileById(row.DriveFileID).setName(patch.FileName); } catch (e) {}
      }
    }
    if (body.description !== undefined) patch.Description = String(body.description);
    if (body.tags !== undefined) patch.Tags = String(body.tags);
    const updated = updateRowObj_(SHEETS.GUEST_FILES, row._rowIndex, filesTbl.headers, row, patch);
    logActivity_('guest', 'public_guest', 'guest_file_edit', row.FileID, 'file', updated.FileName, '', 'guest');
    return { success: true, file: sanitizeGuestFileDto_(updated) };
  });
}

function handleGuestUpdateNote_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const row = findOneInTable_(filesTbl, 'FileID', body.fileId);
    verifyGuestWriteAllowed_(row, body, false);
    const content = body.content !== undefined ? String(body.content) : (row.NoteContent || '');
    const title = (body.title !== undefined && String(body.title).trim()) ? String(body.title).trim().slice(0, 180) : row.FileName;
    const bytes = utf8ByteLength_(content);
    const updated = updateRowObj_(SHEETS.GUEST_FILES, row._rowIndex, filesTbl.headers, row, {
      FileName: title,
      NoteContent: content,
      Description: body.description !== undefined ? String(body.description) : row.Description,
      Tags: body.tags !== undefined ? String(body.tags) : row.Tags,
      FileSizeBytes: String(bytes),
      FileSize: formatSizeDisplay_(bytes),
      UpdatedAt: new Date().toISOString()
    });
    logActivity_('guest', 'public_guest', 'guest_note_edit', row.FileID, 'note', updated.FileName, '', 'guest');
    return { success: true, file: sanitizeGuestFileDto_(updated) };
  });
}

function handleGuestUpdateFolder_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
    const folder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
    verifyGuestWriteAllowed_(folder, body, false);
    const patch = { UpdatedAt: new Date().toISOString() };
    if (body.folderName !== undefined && String(body.folderName).trim()) {
      patch.FolderName = String(body.folderName).trim().slice(0, 120);
      if (folder.DriveFolderID) {
        try { DriveApp.getFolderById(folder.DriveFolderID).setName(patch.FolderName); } catch (e) {}
      }
    }
    if (body.description !== undefined) patch.Description = String(body.description);
    if (body.tags !== undefined) patch.Tags = String(body.tags);
    if (body.color !== undefined) patch.Color = String(body.color);
    const updated = updateRowObj_(SHEETS.GUEST_FOLDERS, folder._rowIndex, foldersTbl.headers, folder, patch);
    logActivity_('guest', 'public_guest', 'guest_folder_edit', folder.FolderID, 'folder', updated.FolderName, '', 'guest');
    return { success: true, folder: sanitizeGuestFolderDto_(updated) };
  });
}

function handleGuestDeleteFile_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const row = findOneInTable_(filesTbl, 'FileID', body.fileId);
    verifyGuestWriteAllowed_(row, body, false);
    if (row.DriveFileID) deleteDriveItemPermanently_(row.DriveFileID, false);
    deleteRowIndices_(filesTbl.sheet, [row._rowIndex]);
    logActivity_('guest', 'public_guest', 'guest_file_delete', row.FileID, 'file', row.FileName, 'Permanently deleted', 'guest');
    return { success: true };
  });
}

function handleGuestDeleteFolder_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
    const folder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
    verifyGuestWriteAllowed_(folder, body, false);
    const subtreeIds = collectGuestSubtreeFolderIds_(foldersTbl.rows, folder.FolderID);
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const nestedFiles = filesTbl.rows.filter(function(r) {
      return subtreeIds.indexOf(r.ParentFolderID) !== -1;
    });
    if (body.mode === 'preview') {
      return { success: true, folderName: folder.FolderName, subfolderCount: Math.max(0, subtreeIds.length - 1), fileCount: nestedFiles.length };
    }
    const fileIdx = [];
    nestedFiles.forEach(function(r) {
      if (r.DriveFileID) deleteDriveItemPermanently_(r.DriveFileID, false);
      fileIdx.push(r._rowIndex);
    });
    const folderIdx = [];
    const driveFolders = [];
    subtreeIds.forEach(function(fid) {
      const fr = findOneInTable_(foldersTbl, 'FolderID', fid);
      if (fr) {
        if (fr.DriveFolderID) driveFolders.push(fr.DriveFolderID);
        folderIdx.push(fr._rowIndex);
      }
    });
    driveFolders.reverse().forEach(function(dfId) { deleteDriveItemPermanently_(dfId, true); });
    deleteRowIndices_(filesTbl.sheet, fileIdx);
    deleteRowIndices_(foldersTbl.sheet, folderIdx);
    logActivity_('guest', 'public_guest', 'guest_folder_delete', folder.FolderID, 'folder', folder.FolderName, 'Deleted ' + fileIdx.length + ' files', 'guest');
    return { success: true };
  });
}

function handleGuestBulkDelete_(body) {
  return withScriptLock_(function() {
    purgeExpiredGuestItems_();
    const fileIds = Array.isArray(body.fileIds) ? body.fileIds : [];
    const filesTbl = readTable_(SHEETS.GUEST_FILES);
    const delIdx = [];
    fileIds.forEach(function(id) {
      const r = findOneInTable_(filesTbl, 'FileID', id);
      if (!r) return;
      try {
        verifyGuestWriteAllowed_(r, body, false);
      } catch (e) {
        return; // skip unauthorized View-Only or Private items silently in bulk
      }
      if (r.DriveFileID) deleteDriveItemPermanently_(r.DriveFileID, false);
      delIdx.push(r._rowIndex);
    });
    deleteRowIndices_(filesTbl.sheet, delIdx);
    return { success: true, deletedCount: delIdx.length };
  });
}

function handleGuestGetFolderArchiveManifest_(body) {
  purgeExpiredGuestItemsIfAny_();
  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const rootFolder = findOneInTable_(foldersTbl, 'FolderID', body.folderId);
  resolveGuestTokenAuthorized_(rootFolder, body);
  const byId = {};
  foldersTbl.rows.forEach(function(f) { byId[f.FolderID] = f; });
  const subtreeIds = collectGuestSubtreeFolderIds_(foldersTbl.rows, rootFolder.FolderID);
  function buildRelPath(fid) {
    const parts = [];
    let cur = byId[fid];
    let guard = 0;
    while (cur && guard < 50) {
      parts.unshift(cur.FolderName);
      if (cur.FolderID === rootFolder.FolderID) break;
      cur = byId[cur.ParentFolderID];
      guard++;
    }
    return parts.join('/');
  }
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const entries = [];
  filesTbl.rows.forEach(function(r) {
    if (subtreeIds.indexOf(r.ParentFolderID) === -1) return;
    const prefix = buildRelPath(r.ParentFolderID);
    entries.push({
      fileId: r.FileID,
      fileName: r.FileName,
      category: r.Category,
      noteContent: r.Category === 'Note' ? (r.NoteContent || '') : '',
      zipPath: prefix + '/' + (r.Category === 'Note' ? (r.FileName + '.md') : r.FileName)
    });
  });
  return { success: true, folderName: rootFolder.FolderName, folders: subtreeIds.map(buildRelPath), files: entries };
}

// ============================================================================
//  SHARING, ACCESS KEYS, GRANULAR PERMISSIONS & SHARED WORKSPACE
// ============================================================================

function computeExpiryAt_(preset, isOwner) {
  if (!preset || preset === 'never') {
    if (!isOwner) return new Date(Date.now() + CONFIG.EXPIRY_PRESETS_MS['24h']).toISOString();
    return '';
  }
  const ms = CONFIG.EXPIRY_PRESETS_MS[preset];
  if (!ms) {
    throw makeError_('BAD_REQUEST', 'Invalid expiry preset. Allowed: 5m, 15m, 20m, 30m, 1h, 24h, 7d, 30d.');
  }
  return new Date(Date.now() + ms).toISOString();
}

function normalizeSharePermissions_(rawPerms, role) {
  const r = role === 'editor' ? 'editor' : 'viewer';
  const p = rawPerms || {};
  if (r === 'viewer') {
    return {
      Role: 'viewer',
      CanView: 'true',
      CanPreview: String(p.canPreview !== false),
      CanDownload: String(p.canDownload !== false),
      CanUpload: 'false',
      CanRename: 'false',
      CanEdit: 'false',
      CanDelete: 'false'
    };
  }
  return {
    Role: 'editor',
    CanView: 'true',
    CanPreview: String(p.canPreview !== false),
    CanDownload: String(p.canDownload !== false),
    CanUpload: String(p.canUpload !== false),
    CanRename: String(p.canRename !== false),
    CanEdit: String(p.canEdit !== false),
    CanDelete: String(Boolean(p.canDelete)) // Delete explicitly opt-in
  };
}

function createShareRecord_(opts) {
  const resourceType = opts.resourceType === 'folder' ? 'folder' : 'file';
  const resourceId = String(opts.resourceId || '');
  if (!resourceId) throw makeError_('BAD_REQUEST', 'Resource ID required.');

  let resTitle = '';
  if (resourceType === 'file') {
    const filesTbl = readTable_(SHEETS.FILES);
    const fRow = findOneInTable_(filesTbl, 'FileID', resourceId);
    if (!fRow || fRow.WorkspaceType !== opts.workspaceType || fRow.OwnerID !== opts.ownerId || fRow.IsTrash === 'true') {
      throw makeError_('NOT_FOUND', 'File not found or trashed.');
    }
    if (fRow.IsEncrypted === 'true') {
      throw makeError_('ENCRYPTED_VAULT_ITEM', 'End-to-end encrypted Vault items cannot be shared directly. Decrypt/copy to Personal Archive first.');
    }
    resTitle = fRow.FileName;
  } else {
    const foldersTbl = readTable_(SHEETS.FOLDERS);
    const dRow = findOneInTable_(foldersTbl, 'FolderID', resourceId);
    if (!dRow || dRow.WorkspaceType !== opts.workspaceType || dRow.OwnerID !== opts.ownerId || dRow.IsTrash === 'true') {
      throw makeError_('NOT_FOUND', 'Folder not found or trashed.');
    }
    resTitle = dRow.FolderName;
  }

  // Guests and Owner both explicitly choose public, unlisted, or private visibility.
  // Default remains private/unlisted unless uploader explicitly chooses public.
  let visibility = String(opts.visibility || 'unlisted').toLowerCase();
  if (['public', 'unlisted', 'private'].indexOf(visibility) === -1) {
    visibility = 'private';
  }

  const requiresKey = visibility === 'private' || Boolean(opts.requiresKey);
  const expiryPreset = opts.expiryPreset || (opts.ownerType === 'guest' ? '24h' : '7d');
  const expiryAt = computeExpiryAt_(expiryPreset, opts.ownerType === 'owner');
  const maxAccess = parseInt(opts.maxAccessCount, 10) || 0;
  const now = new Date().toISOString();
  const shareId = 'shr_' + randomHex_(14);
  const shareToken = randomHex_(24);

  const shareRow = appendRowObj_(SHEETS.SHARES, {
    ShareID: shareId,
    ShareToken: shareToken,
    ResourceID: resourceId,
    ResourceType: resourceType,
    OwnerID: opts.ownerId,
    OwnerType: opts.ownerType,
    Title: String(opts.title || resTitle),
    Visibility: visibility,
    RequiresKey: String(requiresKey),
    MaxAccessCount: String(Math.max(0, maxAccess)),
    AccessCount: '0',
    ExpiryPreset: expiryPreset,
    ExpiryAt: expiryAt,
    Status: 'active',
    AllowComments: String(opts.allowComments !== false),
    CreatedAt: now,
    UpdatedAt: now,
    RevokedAt: ''
  });

  const permObj = normalizeSharePermissions_(opts.permissions, opts.role);
  appendRowObj_(SHEETS.PERMISSIONS, Object.assign({
    PermissionID: 'prm_' + randomHex_(14),
    ShareID: shareId,
    ResourceID: resourceId,
    ResourceType: resourceType,
    CreatedAt: now,
    UpdatedAt: now
  }, permObj));

  let rawAccessKey = '';
  let keyHint = '';
  if (requiresKey) {
    rawAccessKey = generateAccessKey_();
    keyHint = '••••-' + rawAccessKey.slice(-4);
    appendRowObj_(SHEETS.ACCESS_KEYS, {
      KeyID: 'key_' + randomHex_(14),
      ShareID: shareId,
      KeyHash: hashSecret_(rawAccessKey),
      KeyHint: keyHint,
      Status: 'active',
      FailedAttempts: '0',
      LastVerifiedAt: '',
      CreatedAt: now,
      RevokedAt: ''
    });
  }

  // Update resource Visibility marker when explicitly shared as public
  if (visibility === 'public') {
    if (resourceType === 'file') {
      const filesTbl = readTable_(SHEETS.FILES);
      const fRow = findOneInTable_(filesTbl, 'FileID', resourceId);
      if (fRow) updateRowObj_(SHEETS.FILES, fRow._rowIndex, filesTbl.headers, fRow, { Visibility: 'public', UpdatedAt: now });
    } else {
      const foldersTbl = readTable_(SHEETS.FOLDERS);
      const dRow = findOneInTable_(foldersTbl, 'FolderID', resourceId);
      if (dRow) updateRowObj_(SHEETS.FOLDERS, dRow._rowIndex, foldersTbl.headers, dRow, { Visibility: 'public', UpdatedAt: now });
    }
  }

  logActivity_(opts.ownerType, opts.ownerId, 'share_create', shareId, resourceType, resTitle, visibility + ' (' + expiryPreset + ')', opts.workspaceType);

  return {
    success: true,
    share: formatShareSummary_(shareRow, permObj, keyHint),
    accessKey: rawAccessKey // Returned ONCE on creation; only hash stored in sheet
  };
}

function formatShareSummary_(shareRow, permRow, keyHint) {
  return {
    ShareID: shareRow.ShareID,
    ShareToken: shareRow.ShareToken,
    ResourceID: shareRow.ResourceID,
    ResourceType: shareRow.ResourceType,
    OwnerType: shareRow.OwnerType,
    Title: shareRow.Title,
    Visibility: shareRow.Visibility,
    RequiresKey: shareRow.RequiresKey === 'true',
    KeyHint: keyHint || '',
    MaxAccessCount: parseInt(shareRow.MaxAccessCount, 10) || 0,
    AccessCount: parseInt(shareRow.AccessCount, 10) || 0,
    ExpiryPreset: shareRow.ExpiryPreset,
    ExpiryAt: shareRow.ExpiryAt,
    Status: shareRow.Status,
    AllowComments: shareRow.AllowComments === 'true',
    CreatedAt: shareRow.CreatedAt,
    Permissions: permRow ? {
      Role: permRow.Role,
      CanView: permRow.CanView === 'true',
      CanPreview: permRow.CanPreview === 'true',
      CanDownload: permRow.CanDownload === 'true',
      CanUpload: permRow.CanUpload === 'true',
      CanRename: permRow.CanRename === 'true',
      CanEdit: permRow.CanEdit === 'true',
      CanDelete: permRow.CanDelete === 'true'
    } : null
  };
}

function handleOwnerCreateShare_(body) {
  requireOwnerAuth_(body);
  const resourceType = body.resourceType || 'file';
  const resourceId = body.resourceId || body.fileId;
  if (resourceType === 'file') getOwnedFileOrThrow_(resourceId, body);
  return createShareRecord_({
    resourceType: resourceType,
    resourceId: resourceId,
    workspaceType: 'personal',
    ownerId: CONFIG.OWNER_ID,
    ownerType: 'owner',
    title: body.title,
    visibility: body.visibility || (body.requiresKey ? 'private' : 'public'),
    requiresKey: body.requiresKey,
    expiryPreset: body.expiryPreset || '7d',
    maxAccessCount: body.maxAccessCount || 0,
    allowComments: body.allowComments !== false,
    role: body.role || 'viewer',
    permissions: body.permissions || {}
  });
}

function handleGuestCreateShare_(body) {
  const ctx = requireGuestAuth_(body);
  return createShareRecord_({
    resourceType: body.resourceType || 'file',
    resourceId: body.resourceId || body.fileId,
    workspaceType: 'guest',
    ownerId: ctx.guest.GuestID,
    ownerType: 'guest',
    title: body.title,
    visibility: body.visibility || (body.requiresKey ? 'private' : 'unlisted'),
    requiresKey: body.requiresKey,
    expiryPreset: body.expiryPreset || '24h',
    maxAccessCount: body.maxAccessCount || 0,
    allowComments: body.allowComments !== false,
    role: body.role || 'viewer',
    permissions: body.permissions || { canPreview: true, canDownload: body.canDownload !== false }
  });
}

function handleOwnerListShares_(body) {
  requireOwnerAuth_(body);
  return listOwnerSharesInternal_(CONFIG.OWNER_ID, 'owner');
}

function handleGuestListShares_(body) {
  const ctx = requireGuestAuth_(body);
  return listOwnerSharesInternal_(ctx.guest.GuestID, 'guest');
}

function listOwnerSharesInternal_(ownerId, ownerType) {
  const sharesTbl = readTable_(SHEETS.SHARES);
  const permsTbl = readTable_(SHEETS.PERMISSIONS);
  const keysTbl = readTable_(SHEETS.ACCESS_KEYS);
  const permByShare = {};
  permsTbl.rows.forEach(function(p) { permByShare[p.ShareID] = p; });
  const hintByShare = {};
  keysTbl.rows.forEach(function(k) { if (k.Status === 'active') hintByShare[k.ShareID] = k.KeyHint; });

  const nowMs = Date.now();
  const list = [];
  sharesTbl.rows.forEach(function(s) {
    if (s.OwnerID !== ownerId || s.OwnerType !== ownerType) return;
    let status = s.Status;
    if (status === 'active' && s.ExpiryAt && new Date(s.ExpiryAt).getTime() <= nowMs) {
      status = 'expired';
    }
    const copy = Object.assign({}, s, { Status: status });
    list.push(formatShareSummary_(copy, permByShare[s.ShareID], hintByShare[s.ShareID]));
  });
  list.sort(function(a, b) { return new Date(b.CreatedAt) - new Date(a.CreatedAt); });
  return { success: true, shares: list };
}

function updateShareInternal_(ownerId, ownerType, body) {
  const sharesTbl = readTable_(SHEETS.SHARES);
  const share = findOneInTable_(sharesTbl, 'ShareID', body.shareId);
  if (!share || share.OwnerID !== ownerId || share.OwnerType !== ownerType) {
    throw makeError_('NOT_FOUND', 'Share not found.');
  }
  const now = new Date().toISOString();
  const patch = { UpdatedAt: now };
  if (body.visibility && ['public', 'unlisted', 'private'].indexOf(body.visibility) !== -1) {
    patch.Visibility = body.visibility;
  }
  if (body.expiryPreset) {
    patch.ExpiryPreset = body.expiryPreset;
    patch.ExpiryAt = computeExpiryAt_(body.expiryPreset, ownerType === 'owner');
    if (share.Status === 'expired') patch.Status = 'active';
  }
  if (body.maxAccessCount !== undefined) patch.MaxAccessCount = String(Math.max(0, parseInt(body.maxAccessCount, 10) || 0));
  if (body.allowComments !== undefined) patch.AllowComments = String(Boolean(body.allowComments));
  const updatedShare = updateRowObj_(SHEETS.SHARES, share._rowIndex, sharesTbl.headers, share, patch);

  if (body.role || body.permissions) {
    const permsTbl = readTable_(SHEETS.PERMISSIONS);
    const pRow = findOneInTable_(permsTbl, 'ShareID', share.ShareID);
    const norm = normalizeSharePermissions_(body.permissions, body.role || (pRow ? pRow.Role : 'viewer'));
    if (pRow) {
      updateRowObj_(SHEETS.PERMISSIONS, pRow._rowIndex, permsTbl.headers, pRow, Object.assign(norm, { UpdatedAt: now }));
    }
    logActivity_(ownerType, ownerId, 'permission_change', share.ShareID, share.ResourceType, share.Title, 'Role=' + norm.Role, ownerType === 'guest' ? 'guest' : 'personal');
  }
  return { success: true, share: updatedShare };
}

function handleOwnerUpdateShare_(body) {
  requireOwnerAuth_(body);
  return updateShareInternal_(CONFIG.OWNER_ID, 'owner', body);
}

function handleGuestUpdateShare_(body) {
  const ctx = requireGuestAuth_(body);
  return updateShareInternal_(ctx.guest.GuestID, 'guest', body);
}

function revokeShareByRow_(sharesTbl, shareRow, actorType, actorId) {
  const now = new Date().toISOString();
  updateRowObj_(SHEETS.SHARES, shareRow._rowIndex, sharesTbl.headers, shareRow, {
    Status: 'revoked',
    RevokedAt: now,
    UpdatedAt: now
  });
  // Revoke any active access keys for this share
  const keysTbl = readTable_(SHEETS.ACCESS_KEYS);
  keysTbl.rows.forEach(function(k) {
    if (k.ShareID === shareRow.ShareID && k.Status === 'active') {
      updateRowObj_(SHEETS.ACCESS_KEYS, k._rowIndex, keysTbl.headers, k, { Status: 'revoked', RevokedAt: now });
    }
  });
  // Ensure Drive file is private if no other active public share exists
  ensureDriveFilePrivateIfUnshared_(shareRow.ResourceID, shareRow.ResourceType, sharesTbl.rows);
  logActivity_(actorType, actorId, 'share_revoke', shareRow.ShareID, shareRow.ResourceType, shareRow.Title, '', shareRow.OwnerType === 'guest' ? 'guest' : 'personal');
}

function revokeSharesForResource_(resourceId) {
  const sharesTbl = readTable_(SHEETS.SHARES);
  sharesTbl.rows.forEach(function(s) {
    if (s.ResourceID === resourceId && s.Status === 'active') {
      revokeShareByRow_(sharesTbl, s, 'system', 'system');
    }
  });
}

function ensureDriveFilePrivateIfUnshared_(resourceId, resourceType, shareRows) {
  if (resourceType !== 'file') return;
  const filesTbl = readTable_(SHEETS.FILES);
  const fRow = findOneInTable_(filesTbl, 'FileID', resourceId);
  if (!fRow) return;
  const nowMs = Date.now();
  const stillPublic = shareRows.some(function(s) {
    return s.ResourceID === resourceId && s.Status === 'active' && s.Visibility === 'public' &&
      (!s.ExpiryAt || new Date(s.ExpiryAt).getTime() > nowMs);
  });
  if (!stillPublic) {
    updateRowObj_(SHEETS.FILES, fRow._rowIndex, filesTbl.headers, fRow, { Visibility: 'private' });
    if (fRow.DriveFileID) {
      try { DriveApp.getFileById(fRow.DriveFileID).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); } catch (e) {}
    }
  }
}

function handleOwnerRevokeShare_(body) {
  requireOwnerAuth_(body);
  const sharesTbl = readTable_(SHEETS.SHARES);
  const share = findOneInTable_(sharesTbl, 'ShareID', body.shareId);
  if (!share || share.OwnerID !== CONFIG.OWNER_ID || share.OwnerType !== 'owner') {
    throw makeError_('NOT_FOUND', 'Share not found.');
  }
  revokeShareByRow_(sharesTbl, share, 'owner', CONFIG.OWNER_ID);
  return { success: true };
}

function handleGuestRevokeShare_(body) {
  const ctx = requireGuestAuth_(body);
  const sharesTbl = readTable_(SHEETS.SHARES);
  const share = findOneInTable_(sharesTbl, 'ShareID', body.shareId);
  if (!share || share.OwnerID !== ctx.guest.GuestID || share.OwnerType !== 'guest') {
    throw makeError_('FORBIDDEN', 'Share not found in your guest session.');
  }
  revokeShareByRow_(sharesTbl, share, 'guest', ctx.guest.GuestID);
  return { success: true };
}

function regenerateShareKeyInternal_(ownerId, ownerType, shareId) {
  const sharesTbl = readTable_(SHEETS.SHARES);
  const share = findOneInTable_(sharesTbl, 'ShareID', shareId);
  if (!share || share.OwnerID !== ownerId || share.OwnerType !== ownerType) {
    throw makeError_('NOT_FOUND', 'Share not found.');
  }
  const now = new Date().toISOString();
  const keysTbl = readTable_(SHEETS.ACCESS_KEYS);
  keysTbl.rows.forEach(function(k) {
    if (k.ShareID === share.ShareID && k.Status === 'active') {
      updateRowObj_(SHEETS.ACCESS_KEYS, k._rowIndex, keysTbl.headers, k, { Status: 'rotated', RevokedAt: now });
    }
  });
  const newKey = generateAccessKey_();
  const hint = '••••-' + newKey.slice(-4);
  appendRowObj_(SHEETS.ACCESS_KEYS, {
    KeyID: 'key_' + randomHex_(14),
    ShareID: share.ShareID,
    KeyHash: hashSecret_(newKey),
    KeyHint: hint,
    Status: 'active',
    FailedAttempts: '0',
    LastVerifiedAt: '',
    CreatedAt: now,
    RevokedAt: ''
  });
  updateRowObj_(SHEETS.SHARES, share._rowIndex, sharesTbl.headers, share, { RequiresKey: 'true', UpdatedAt: now });
  logActivity_(ownerType, ownerId, 'key_rotate', share.ShareID, share.ResourceType, share.Title, 'Regenerated access key', ownerType === 'guest' ? 'guest' : 'personal');
  return { success: true, accessKey: newKey, keyHint: hint };
}

function handleOwnerRegenerateShareKey_(body) {
  requireOwnerAuth_(body);
  return regenerateShareKeyInternal_(CONFIG.OWNER_ID, 'owner', body.shareId);
}

function handleGuestRegenerateShareKey_(body) {
  const ctx = requireGuestAuth_(body);
  return regenerateShareKeyInternal_(ctx.guest.GuestID, 'guest', body.shareId);
}

function handleGetShareHistory_(body) {
  requireOwnerAuth_(body);
  const sharesTbl = readTable_(SHEETS.SHARES);
  const share = findOneInTable_(sharesTbl, 'ShareID', body.shareId);
  if (!share || share.OwnerID !== CONFIG.OWNER_ID) {
    throw makeError_('NOT_FOUND', 'Share not found.');
  }
  const logsTbl = readTable_(SHEETS.ACTIVITY_LOGS);
  const logs = logsTbl.rows.filter(function(l) {
    return l.ResourceID === share.ShareID || (l.Details && l.Details.indexOf(share.ShareID) !== -1);
  }).slice(-50).reverse();
  return { success: true, history: logs };
}

// ---------- SHARED WORKSPACE RESOLUTION & VALIDATION ----------

function handleListPublicShares_() {
  const nowMs = Date.now();
  const cache = CacheService.getScriptCache();
  try {
    const cachedRaw = cache.get('pub_shares_v3');
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      const valid = (parsed || []).filter(function(s) {
        return !s.ExpiryAt || new Date(s.ExpiryAt).getTime() > nowMs;
      });
      return { success: true, shares: valid };
    }
  } catch (e) {}

  const sharesTbl = readTable_(SHEETS.SHARES);
  const permsTbl = readTable_(SHEETS.PERMISSIONS);
  const filesTbl = readTable_(SHEETS.FILES);
  const foldersTbl = readTable_(SHEETS.FOLDERS);

  const permByShare = {};
  permsTbl.rows.forEach(function(p) { permByShare[p.ShareID] = p; });
  const fileById = {};
  filesTbl.rows.forEach(function(f) { fileById[f.FileID] = f; });
  const folderById = {};
  foldersTbl.rows.forEach(function(f) { folderById[f.FolderID] = f; });

  const out = [];
  sharesTbl.rows.forEach(function(s) {
    // Public directory includes active, non-key, explicitly public shares from Owner or Guest uploaders
    if (s.Status !== 'active') return;
    if (s.Visibility !== 'public' || s.RequiresKey === 'true') return;
    if (s.ExpiryAt && new Date(s.ExpiryAt).getTime() <= nowMs) return;
    const maxAcc = parseInt(s.MaxAccessCount, 10) || 0;
    const acc = parseInt(s.AccessCount, 10) || 0;
    if (maxAcc > 0 && acc >= maxAcc) return;

    const resObj = s.ResourceType === 'file' ? fileById[s.ResourceID] : folderById[s.ResourceID];
    if (!resObj || resObj.IsTrash === 'true' || resObj.IsVault === 'true') return;

    const summary = formatShareSummary_(s, permByShare[s.ShareID], '');
    summary.Category = s.ResourceType === 'folder' ? 'Folder' : (resObj.Category || 'Other');
    summary.FileSize = s.ResourceType === 'folder' ? '' : (resObj.FileSize || '');
    summary.MimeType = s.ResourceType === 'folder' ? '' : (resObj.MimeType || '');
    summary.Description = resObj.Description || '';
    out.push(summary);
  });
  out.sort(function(a, b) { return new Date(b.CreatedAt) - new Date(a.CreatedAt); });
  try { cache.put('pub_shares_v3', JSON.stringify(out), 60); } catch (e) {}
  return { success: true, shares: out };
}

function resolveAndValidateShare_(body, requireVerifiedKey, incrementAccess) {
  const tokenOrId = String(body.shareToken || body.shareId || '').trim();
  if (!tokenOrId) throw makeError_('BAD_REQUEST', 'Share link or token is required.');

  const sharesTbl = readTable_(SHEETS.SHARES);
  let share = null;
  for (let i = 0; i < sharesTbl.rows.length; i++) {
    const s = sharesTbl.rows[i];
    if (s.ShareToken === tokenOrId || s.ShareID === tokenOrId) {
      share = s;
      break;
    }
  }
  if (!share) throw makeError_('NOT_FOUND', 'Share link not found.');
  if (share.Status === 'revoked') throw makeError_('SHARE_REVOKED', 'This share link has been revoked.');

  const nowMs = Date.now();
  if (share.Status === 'expired' || (share.ExpiryAt && new Date(share.ExpiryAt).getTime() <= nowMs)) {
    if (share.Status !== 'expired') {
      updateRowObj_(SHEETS.SHARES, share._rowIndex, sharesTbl.headers, share, { Status: 'expired', UpdatedAt: new Date().toISOString() });
      ensureDriveFilePrivateIfUnshared_(share.ResourceID, share.ResourceType, sharesTbl.rows);
    }
    throw makeError_('SHARE_EXPIRED', 'This share link has expired.');
  }

  const maxAcc = parseInt(share.MaxAccessCount, 10) || 0;
  const currAcc = parseInt(share.AccessCount, 10) || 0;
  if (share.Status === 'exhausted' || (maxAcc > 0 && currAcc >= maxAcc)) {
    if (share.Status !== 'exhausted') {
      updateRowObj_(SHEETS.SHARES, share._rowIndex, sharesTbl.headers, share, { Status: 'exhausted', UpdatedAt: new Date().toISOString() });
    }
    throw makeError_('SHARE_EXHAUSTED', 'This share link has reached its maximum access limit.');
  }

  const permsTbl = readTable_(SHEETS.PERMISSIONS);
  const permRow = findOneInTable_(permsTbl, 'ShareID', share.ShareID);
  if (!permRow || permRow.CanView !== 'true') {
    throw makeError_('FORBIDDEN', 'Access denied for this share.');
  }

  let verifiedShareSession = false;
  if (share.RequiresKey === 'true' && requireVerifiedKey) {
    // Check signed shareSessionToken from CacheService first
    const cache = CacheService.getScriptCache();
    const sTok = body.shareSessionToken ? String(body.shareSessionToken) : '';
    if (sTok && cache.get('shs_' + share.ShareID + '_' + hashToken_(sTok)) === '1') {
      verifiedShareSession = true;
    } else if (body.accessKey) {
      const bucket = 'share_key_' + share.ShareID;
      const rl = checkRateLimit_(bucket, CONFIG.KEY_MAX_ATTEMPTS, CONFIG.RATE_LIMIT_WINDOW_SEC);
      if (!rl.allowed) {
        throw makeError_('RATE_LIMITED', 'Too many invalid access key attempts. Wait ' + rl.waitSec + 's.');
      }
      const keysTbl = readTable_(SHEETS.ACCESS_KEYS);
      let activeKey = null;
      for (let i = 0; i < keysTbl.rows.length; i++) {
        if (keysTbl.rows[i].ShareID === share.ShareID && keysTbl.rows[i].Status === 'active') {
          activeKey = keysTbl.rows[i];
          break;
        }
      }
      if (!activeKey || !verifySecret_(String(body.accessKey).trim(), activeKey.KeyHash)) {
        recordRateFailure_(bucket, CONFIG.KEY_MAX_ATTEMPTS, CONFIG.RATE_LIMIT_WINDOW_SEC);
        if (activeKey) {
          updateRowObj_(SHEETS.ACCESS_KEYS, activeKey._rowIndex, keysTbl.headers, activeKey, {
            FailedAttempts: String((parseInt(activeKey.FailedAttempts, 10) || 0) + 1)
          });
        }
        throw makeError_('INVALID_ACCESS_KEY', 'Incorrect access key.');
      }
      clearRateLimit_(bucket);
      updateRowObj_(SHEETS.ACCESS_KEYS, activeKey._rowIndex, keysTbl.headers, activeKey, {
        LastVerifiedAt: new Date().toISOString()
      });
      verifiedShareSession = true;
    } else {
      return {
        needsKey: true,
        share: formatShareSummary_(share, permRow, ''),
        sharesTbl: sharesTbl,
        shareRow: share,
        permRow: permRow
      };
    }
  }

  if (incrementAccess) {
    const nextAcc = currAcc + 1;
    const nextStatus = (maxAcc > 0 && nextAcc >= maxAcc) ? 'exhausted' : 'active';
    updateRowObj_(SHEETS.SHARES, share._rowIndex, sharesTbl.headers, share, {
      AccessCount: String(nextAcc),
      Status: nextStatus,
      UpdatedAt: new Date().toISOString()
    });
    share.AccessCount = String(nextAcc);
  }

  let newShareSessionToken = '';
  if (verifiedShareSession && !body.shareSessionToken) {
    newShareSessionToken = randomHex_(36);
    CacheService.getScriptCache().put(
      'shs_' + share.ShareID + '_' + hashToken_(newShareSessionToken),
      '1',
      CONFIG.SHARE_SESSION_TTL_MINUTES * 60
    );
  }

  return {
    needsKey: false,
    shareRow: share,
    sharesTbl: sharesTbl,
    permRow: permRow,
    shareSessionToken: newShareSessionToken || (body.shareSessionToken || '')
  };
}

function buildSharedResourceView_(resolved) {
  const share = resolved.shareRow;
  const perm = resolved.permRow;
  const summary = formatShareSummary_(share, perm, '');
  const commentsTbl = readTable_(SHEETS.COMMENTS);
  const comments = share.AllowComments === 'true'
    ? commentsTbl.rows.filter(function(c) { return c.ShareID === share.ShareID; })
    : [];

  if (share.ResourceType === 'file') {
    const filesTbl = readTable_(SHEETS.FILES);
    const fRow = findOneInTable_(filesTbl, 'FileID', share.ResourceID);
    if (!fRow || fRow.IsTrash === 'true' || fRow.IsVault === 'true') {
      throw makeError_('NOT_FOUND', 'Shared file is no longer available.');
    }
    return {
      success: true,
      needsKey: false,
      shareSessionToken: resolved.shareSessionToken,
      share: summary,
      file: sanitizeFileDto_(fRow, false),
      comments: comments
    };
  }

  // Folder share
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const rootFolder = findOneInTable_(foldersTbl, 'FolderID', share.ResourceID);
  if (!rootFolder || rootFolder.IsTrash === 'true' || rootFolder.IsVault === 'true') {
    throw makeError_('NOT_FOUND', 'Shared folder is no longer available.');
  }
  const subtreeIds = collectSubtreeFolderIds_(foldersTbl.rows, rootFolder.FolderID, rootFolder.WorkspaceType, rootFolder.OwnerID);
  const subFolders = foldersTbl.rows.filter(function(f) {
    return subtreeIds.indexOf(f.FolderID) !== -1 && f.IsTrash !== 'true';
  }).map(sanitizeFolderDto_);
  const filesTbl = readTable_(SHEETS.FILES);
  const subFiles = filesTbl.rows.filter(function(r) {
    return r.WorkspaceType === rootFolder.WorkspaceType && r.OwnerID === rootFolder.OwnerID &&
      r.IsTrash !== 'true' && r.IsVault !== 'true' && subtreeIds.indexOf(r.ParentFolderID) !== -1;
  }).map(function(r) { return sanitizeFileDto_(r, false); });

  return {
    success: true,
    needsKey: false,
    shareSessionToken: resolved.shareSessionToken,
    share: summary,
    rootFolder: sanitizeFolderDto_(rootFolder),
    folders: subFolders,
    files: subFiles,
    comments: comments
  };
}

function handleAccessShare_(body) {
  const res = resolveAndValidateShare_(body, true, true);
  if (res.needsKey) {
    return { success: true, needsKey: true, share: res.share };
  }
  logActivity_('share_visitor', 'visitor', 'share_access', res.shareRow.ShareID, res.shareRow.ResourceType, res.shareRow.Title, 'Access #' + res.shareRow.AccessCount, 'shared');
  return buildSharedResourceView_(res);
}

function handleVerifyShareKey_(body) {
  const res = resolveAndValidateShare_(body, true, true);
  if (res.needsKey) {
    return { success: false, needsKey: true, error: 'Access key required.' };
  }
  logActivity_('share_visitor', 'visitor', 'key_verify', res.shareRow.ShareID, res.shareRow.ResourceType, res.shareRow.Title, 'Key verified', 'shared');
  return buildSharedResourceView_(res);
}

function handleShareListFolder_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) return { success: false, needsKey: true, error: 'Access key required.' };
  return buildSharedResourceView_(res);
}

function handleShareGetFolderArchiveManifest_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  if (res.permRow.CanDownload !== 'true') throw makeError_('FORBIDDEN', 'Download is disabled for this share.');
  if (res.shareRow.ResourceType !== 'folder') throw makeError_('BAD_REQUEST', 'Share is not a folder.');
  const view = buildSharedResourceView_(res);
  const byId = {};
  (view.folders || []).forEach(function(f) { byId[f.FolderID] = f; });
  function buildRelPath(fid) {
    const parts = [];
    let cur = byId[fid];
    let guard = 0;
    while (cur && guard < 50) {
      parts.unshift(cur.FolderName);
      if (cur.FolderID === view.rootFolder.FolderID) break;
      cur = byId[cur.ParentFolderID];
      guard++;
    }
    return parts.join('/');
  }
  const entries = (view.files || []).map(function(r) {
    const prefix = buildRelPath(r.ParentFolderID) || view.rootFolder.FolderName;
    return {
      fileId: r.FileID, fileName: r.FileName, category: r.Category,
      noteContent: r.Category === 'Note' ? (r.NoteContent || '') : '',
      zipPath: prefix + '/' + (r.Category === 'Note' ? (r.FileName + '.md') : r.FileName)
    };
  });
  return {
    success: true,
    folderName: view.rootFolder.FolderName,
    folders: (view.folders || []).map(function(f) { return buildRelPath(f.FolderID); }),
    files: entries
  };
}

function assertItemInsideShare_(shareRow, targetFileId, targetFolderId) {
  if (shareRow.ResourceType === 'file') {
    if (targetFileId && targetFileId === shareRow.ResourceID) {
      const filesTbl = readTable_(SHEETS.FILES);
      const fRow = findOneInTable_(filesTbl, 'FileID', targetFileId);
      if (!fRow || fRow.IsTrash === 'true' || fRow.IsVault === 'true') throw makeError_('NOT_FOUND', 'File not found.');
      return { fileRow: fRow, filesTbl: filesTbl };
    }
    throw makeError_('FORBIDDEN', 'Target item is outside the shared scope.');
  }
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const rootFolder = findOneInTable_(foldersTbl, 'FolderID', shareRow.ResourceID);
  if (!rootFolder || rootFolder.IsTrash === 'true' || rootFolder.IsVault === 'true') throw makeError_('NOT_FOUND', 'Shared folder unavailable.');
  const subtreeIds = collectSubtreeFolderIds_(foldersTbl.rows, rootFolder.FolderID, rootFolder.WorkspaceType, rootFolder.OwnerID);

  if (targetFolderId && subtreeIds.indexOf(targetFolderId) === -1) {
    throw makeError_('FORBIDDEN', 'Folder is outside the shared folder.');
  }
  if (targetFileId) {
    const filesTbl = readTable_(SHEETS.FILES);
    const fRow = findOneInTable_(filesTbl, 'FileID', targetFileId);
    if (!fRow || fRow.IsTrash === 'true' || fRow.IsVault === 'true' ||
        fRow.WorkspaceType !== rootFolder.WorkspaceType || fRow.OwnerID !== rootFolder.OwnerID ||
        subtreeIds.indexOf(fRow.ParentFolderID) === -1) {
      throw makeError_('FORBIDDEN', 'File is outside the shared folder.');
    }
    return { fileRow: fRow, filesTbl: filesTbl, rootFolder: rootFolder, subtreeIds: subtreeIds, foldersTbl: foldersTbl };
  }
  return { rootFolder: rootFolder, subtreeIds: subtreeIds, foldersTbl: foldersTbl };
}

function handleShareDownload_(body, isPreview) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  const perm = res.permRow;
  if (isPreview && perm.CanPreview !== 'true') throw makeError_('FORBIDDEN', 'Preview not permitted by share owner.');
  if (!isPreview && perm.CanDownload !== 'true') throw makeError_('FORBIDDEN', 'Download is disabled for this share.');

  const targetId = body.fileId || res.shareRow.ResourceID;
  const scoped = assertItemInsideShare_(res.shareRow, targetId, null);
  const fRow = scoped.fileRow;
  if (fRow.Category === 'Note') {
    return {
      success: true,
      fileId: fRow.FileID,
      fileName: fRow.FileName,
      mimeType: 'text/markdown',
      noteContent: fRow.NoteContent || ''
    };
  }
  const payload = readDriveBlobAsPayload_(fRow, isPreview);
  logActivity_('share_visitor', 'visitor', isPreview ? 'preview' : 'download', fRow.FileID, 'file', fRow.FileName, 'Via share ' + res.shareRow.ShareID, 'shared');
  return payload;
}

function handleShareUpload_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  const perm = res.permRow;
  if (perm.Role !== 'editor' || perm.CanUpload !== 'true') {
    throw makeError_('FORBIDDEN', 'Upload permission is not granted on this share.');
  }
  if (res.shareRow.ResourceType !== 'folder') {
    throw makeError_('BAD_REQUEST', 'Can only upload into a shared folder.');
  }
  const targetFolderId = body.parentFolderId || res.shareRow.ResourceID;
  const scoped = assertItemInsideShare_(res.shareRow, null, targetFolderId);
  const driveFolder = scoped.rootFolder.WorkspaceType === 'guest'
    ? getGuestRootFolder_()
    : DriveApp.getFolderById(getDocumentFolderId_());
  const up = performUpload_({
    workspaceType: scoped.rootFolder.WorkspaceType,
    ownerId: scoped.rootFolder.OwnerID,
    actorType: 'share_visitor',
    driveFolder: driveFolder,
    parentFolderId: targetFolderId,
    isVault: false,
    isEncrypted: false,
    body: body
  });
  logActivity_('share_visitor', 'visitor', 'share_upload', up.fileId, 'file', up.fileName, 'Uploaded into share ' + res.shareRow.ShareID, 'shared');
  return up;
}

function handleShareEditItem_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  const perm = res.permRow;
  if (perm.Role !== 'editor') throw makeError_('FORBIDDEN', 'Editor permission required.');

  const isRename = body.fileName !== undefined || body.folderName !== undefined;
  const isDescEdit = body.description !== undefined || body.tags !== undefined || body.noteContent !== undefined;
  if (isRename && perm.CanRename !== 'true') throw makeError_('FORBIDDEN', 'Rename permission denied.');
  if (isDescEdit && perm.CanEdit !== 'true') throw makeError_('FORBIDDEN', 'Edit permission denied.');

  const now = new Date().toISOString();
  if (body.resourceType === 'folder') {
    const scoped = assertItemInsideShare_(res.shareRow, null, body.folderId);
    const fRow = findOneInTable_(scoped.foldersTbl, 'FolderID', body.folderId);
    const patch = { UpdatedAt: now };
    if (body.folderName !== undefined && String(body.folderName).trim()) patch.FolderName = String(body.folderName).trim();
    if (body.description !== undefined) patch.Description = String(body.description);
    const updated = updateRowObj_(SHEETS.FOLDERS, fRow._rowIndex, scoped.foldersTbl.headers, fRow, patch);
    logActivity_('share_visitor', 'visitor', 'share_edit', fRow.FolderID, 'folder', updated.FolderName, 'Share ' + res.shareRow.ShareID, 'shared');
    return { success: true, folder: sanitizeFolderDto_(updated) };
  }

  const targetFileId = body.fileId || res.shareRow.ResourceID;
  const scoped = assertItemInsideShare_(res.shareRow, targetFileId, null);
  const patch = { UpdatedAt: now };
  if (body.fileName !== undefined && String(body.fileName).trim()) {
    patch.FileName = String(body.fileName).trim();
    if (scoped.fileRow.DriveFileID) {
      try { DriveApp.getFileById(scoped.fileRow.DriveFileID).setName(patch.FileName); } catch (e) {}
    }
  }
  if (body.description !== undefined) patch.Description = String(body.description);
  if (body.tags !== undefined) patch.Tags = String(body.tags);
  if (body.noteContent !== undefined && scoped.fileRow.Category === 'Note') patch.NoteContent = String(body.noteContent);
  const updated = updateRowObj_(SHEETS.FILES, scoped.fileRow._rowIndex, scoped.filesTbl.headers, scoped.fileRow, patch);
  logActivity_('share_visitor', 'visitor', 'share_edit', scoped.fileRow.FileID, 'file', updated.FileName, 'Share ' + res.shareRow.ShareID, 'shared');
  return { success: true, file: sanitizeFileDto_(updated, false) };
}

function handleShareCreateFolder_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  if (res.permRow.Role !== 'editor' || res.permRow.CanUpload !== 'true') {
    throw makeError_('FORBIDDEN', 'Folder creation requires Editor upload permission.');
  }
  if (res.shareRow.ResourceType !== 'folder') throw makeError_('BAD_REQUEST', 'Not a folder share.');
  const parentId = body.parentFolderId || res.shareRow.ResourceID;
  const scoped = assertItemInsideShare_(res.shareRow, null, parentId);
  return createFolderRecord_({
    workspaceType: scoped.rootFolder.WorkspaceType,
    ownerId: scoped.rootFolder.OwnerID,
    actorType: 'share_visitor',
    parentFolderId: parentId,
    folderName: body.folderName,
    description: body.description,
    color: body.color,
    icon: body.icon,
    isVault: false
  });
}

function handleShareDeleteItem_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  if (res.permRow.Role !== 'editor' || res.permRow.CanDelete !== 'true') {
    throw makeError_('FORBIDDEN', 'Delete permission is not enabled on this share.');
  }
  if (body.fileId === res.shareRow.ResourceID || body.folderId === res.shareRow.ResourceID) {
    throw makeError_('FORBIDDEN', 'Cannot delete the shared root resource itself.');
  }
  const now = new Date().toISOString();
  if (body.folderId && res.shareRow.ResourceType === 'folder') {
    const scoped = assertItemInsideShare_(res.shareRow, null, body.folderId);
    const subIds = collectSubtreeFolderIds_(scoped.foldersTbl.rows, body.folderId, scoped.rootFolder.WorkspaceType, scoped.rootFolder.OwnerID);
    subIds.forEach(function(fid) {
      const fr = findOneInTable_(scoped.foldersTbl, 'FolderID', fid);
      if (fr) updateRowObj_(SHEETS.FOLDERS, fr._rowIndex, scoped.foldersTbl.headers, fr, { IsTrash: 'true', TrashDate: now, UpdatedAt: now });
    });
    const filesTbl = readTable_(SHEETS.FILES);
    filesTbl.rows.forEach(function(r) {
      if (r.WorkspaceType === scoped.rootFolder.WorkspaceType && r.OwnerID === scoped.rootFolder.OwnerID && subIds.indexOf(r.ParentFolderID) !== -1) {
        updateRowObj_(SHEETS.FILES, r._rowIndex, filesTbl.headers, r, { IsTrash: 'true', TrashDate: now, UpdatedAt: now });
      }
    });
    logActivity_('share_visitor', 'visitor', 'share_delete', body.folderId, 'folder', body.folderId, 'Moved subfolder to Trash via share ' + res.shareRow.ShareID, 'shared');
    return { success: true };
  }
  const scoped = assertItemInsideShare_(res.shareRow, body.fileId, null);
  updateRowObj_(SHEETS.FILES, scoped.fileRow._rowIndex, scoped.filesTbl.headers, scoped.fileRow, {
    IsTrash: 'true', TrashDate: now, UpdatedAt: now
  });
  logActivity_('share_visitor', 'visitor', 'share_delete', scoped.fileRow.FileID, 'file', scoped.fileRow.FileName, 'Moved to Trash via share ' + res.shareRow.ShareID, 'shared');
  return { success: true };
}

function handleAddShareComment_(body) {
  const res = resolveAndValidateShare_(body, true, false);
  if (res.needsKey) throw makeError_('KEY_REQUIRED', 'Access key required.');
  if (res.shareRow.AllowComments !== 'true') {
    throw makeError_('FORBIDDEN', 'Comments are disabled on this share.');
  }
  const text = String(body.body || '').trim();
  if (!text) throw makeError_('BAD_REQUEST', 'Comment text is required.');
  const comment = appendRowObj_(SHEETS.COMMENTS, {
    CommentID: 'cmt_' + randomHex_(14),
    ShareID: res.shareRow.ShareID,
    ResourceID: body.resourceId || res.shareRow.ResourceID,
    AuthorLabel: String(body.authorLabel || 'Visitor').trim().slice(0, 40),
    AuthorType: body.sessionToken ? 'owner' : 'visitor',
    Body: text.slice(0, 1000),
    CreatedAt: new Date().toISOString()
  });
  logActivity_('share_visitor', comment.AuthorLabel, 'comment', res.shareRow.ShareID, res.shareRow.ResourceType, res.shareRow.Title, text.slice(0, 80), 'shared');
  return { success: true, comment: comment };
}

// ============================================================================
//  GUEST ADMINISTRATION (OWNER ONLY)
// ============================================================================

function handleAdminListGuests_(body) {
  requireOwnerAuth_(body);
  purgeExpiredGuestItemsIfAny_();
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const foldersTbl = readTable_(SHEETS.GUEST_FOLDERS);

  const guestFiles = filesTbl.rows.map(sanitizeGuestFileDto_).sort(function(a, b) {
    return new Date(b.CreatedAt) - new Date(a.CreatedAt);
  });
  const guestFolders = foldersTbl.rows.map(sanitizeGuestFolderDto_).sort(function(a, b) {
    return new Date(b.CreatedAt) - new Date(a.CreatedAt);
  });

  return {
    success: true,
    sessions: [],
    files: guestFiles,
    folders: guestFolders,
    shares: []
  };
}

function handleAdminDownloadGuestFile_(body) {
  requireOwnerAuth_(body);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const fRow = findOneInTable_(filesTbl, 'FileID', body.fileId);
  if (!fRow) throw makeError_('NOT_FOUND', 'Guest file not found.');
  if (fRow.Category === 'Note') {
    return { success: true, fileId: fRow.FileID, fileName: fRow.FileName, mimeType: 'text/markdown', noteContent: fRow.NoteContent || '' };
  }
  return readDriveBlobAsPayload_(fRow, true);
}

function handleAdminApproveGuestFile_(body) {
  requireOwnerAuth_(body);
  return { success: true };
}

function handleAdminRejectGuestFile_(body) {
  requireOwnerAuth_(body);
  return handleAdminDeleteGuestFile_(body);
}

function handleAdminMoveGuestToPersonal_(body) {
  requireOwnerAuth_(body);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const targetFolderId = assertFolderAccessible_(foldersTbl, body.targetFolderId || 'root', 'personal', CONFIG.OWNER_ID);
  const guestFilesTbl = readTable_(SHEETS.GUEST_FILES);
  const guestFoldersTbl = readTable_(SHEETS.GUEST_FOLDERS);
  const notesTbl = readTable_(SHEETS.NOTES);
  const now = new Date().toISOString();

  if (body.resourceType === 'folder' || body.folderId) {
    const gFolder = findOneInTable_(guestFoldersTbl, 'FolderID', body.folderId);
    if (!gFolder) throw makeError_('NOT_FOUND', 'Guest folder not found.');
    const subtreeIds = collectGuestSubtreeFolderIds_(guestFoldersTbl.rows, gFolder.FolderID);
    const oldFolderRows = [];
    const createdMap = {};
    subtreeIds.forEach(function(fid, idx) {
      const fr = findOneInTable_(guestFoldersTbl, 'FolderID', fid);
      if (fr) {
        const newPid = idx === 0 ? targetFolderId : (createdMap[fr.ParentFolderID] || targetFolderId);
        const createdF = appendRowObj_(SHEETS.FOLDERS, {
          FolderID: fr.FolderID, OwnerID: CONFIG.OWNER_ID, WorkspaceType: 'personal',
          ParentFolderID: newPid, FolderName: fr.FolderName, Description: fr.Description || '',
          Color: fr.Color || '#2F5233', Icon: fr.Icon || 'folder', Visibility: 'private',
          IsVault: 'false', IsTrash: 'false', TrashDate: '', GuestStatus: 'approved',
          CreatedAt: fr.CreatedAt || now, UpdatedAt: now
        });
        createdMap[fr.FolderID] = createdF.FolderID;
        oldFolderRows.push(fr._rowIndex);
      }
    });
    const oldFileRows = [];
    let movedFiles = 0;
    guestFilesTbl.rows.forEach(function(r) {
      if (subtreeIds.indexOf(r.ParentFolderID) !== -1) {
        if (r.DriveFileID) {
          try { DriveApp.getFileById(r.DriveFileID).moveTo(DriveApp.getFolderById(getDocumentFolderId_())); } catch (e) {}
        }
        appendRowObj_(SHEETS.FILES, {
          FileID: r.FileID, DriveFileID: r.DriveFileID || '', OwnerID: CONFIG.OWNER_ID, WorkspaceType: 'personal',
          ParentFolderID: r.ParentFolderID, FileName: r.FileName, OriginalFileName: r.OriginalFileName || r.FileName,
          Description: r.Description || '', Category: r.Category || 'Other', MimeType: r.MimeType || 'application/octet-stream',
          FileSizeBytes: r.FileSizeBytes || '0', FileSize: r.FileSize || '0 B', FileLink: '', Tags: r.Tags || '',
          Visibility: 'private', IsFavorite: 'false', IsVault: 'false', IsEncrypted: 'false', EncryptionMeta: '',
          IsTrash: 'false', TrashDate: '', GuestStatus: 'approved', ChecksumSHA256: '', CurrentVersion: '1',
          NoteContent: r.NoteContent || '', LastOpenedAt: '', CreatedAt: r.CreatedAt || now, UpdatedAt: now
        });
        if (r.Category === 'Note') {
          appendRowObj_(SHEETS.NOTES, {
            NoteID: 'nt_' + r.FileID, FileID: r.FileID, OwnerID: CONFIG.OWNER_ID, WorkspaceType: 'personal',
            ParentFolderID: r.ParentFolderID, Title: r.FileName, NoteCategory: 'General',
            ContentMarkdown: r.NoteContent || '', ChecklistJSON: '[]', AttachmentsJSON: '[]',
            Tags: r.Tags || '', IsFavorite: 'false', IsVault: 'false', IsEncrypted: 'false',
            EncryptionMeta: '', IsTrash: 'false', TrashDate: '', CurrentVersion: '1', CreatedAt: r.CreatedAt || now, UpdatedAt: now
          });
        }
        oldFileRows.push(r._rowIndex);
        movedFiles++;
      }
    });
    deleteRowIndices_(guestFilesTbl.sheet, oldFileRows);
    deleteRowIndices_(guestFoldersTbl.sheet, oldFolderRows);
    logActivity_('owner', CONFIG.OWNER_ID, 'guest_promote', gFolder.FolderID, 'folder', gFolder.FolderName, 'Moved folder + ' + movedFiles + ' files to Personal', 'personal');
    return { success: true, movedFiles: movedFiles };
  }

  const fRow = findOneInTable_(guestFilesTbl, 'FileID', body.fileId);
  if (!fRow) throw makeError_('NOT_FOUND', 'Guest file not found.');

  if (fRow.DriveFileID) {
    try {
      DriveApp.getFileById(fRow.DriveFileID).moveTo(DriveApp.getFolderById(getDocumentFolderId_()));
    } catch (e) {}
  }
  appendRowObj_(SHEETS.FILES, {
    FileID: fRow.FileID, DriveFileID: fRow.DriveFileID || '', OwnerID: CONFIG.OWNER_ID, WorkspaceType: 'personal',
    ParentFolderID: targetFolderId, FileName: fRow.FileName, OriginalFileName: fRow.OriginalFileName || fRow.FileName,
    Description: fRow.Description || '', Category: fRow.Category || 'Other', MimeType: fRow.MimeType || 'application/octet-stream',
    FileSizeBytes: fRow.FileSizeBytes || '0', FileSize: fRow.FileSize || '0 B', FileLink: '', Tags: fRow.Tags || '',
    Visibility: 'private', IsFavorite: 'false', IsVault: 'false', IsEncrypted: 'false', EncryptionMeta: '',
    IsTrash: 'false', TrashDate: '', GuestStatus: 'approved', ChecksumSHA256: '', CurrentVersion: '1',
    NoteContent: fRow.NoteContent || '', LastOpenedAt: '', CreatedAt: fRow.CreatedAt || now, UpdatedAt: now
  });
  if (fRow.Category === 'Note') {
    appendRowObj_(SHEETS.NOTES, {
      NoteID: 'nt_' + fRow.FileID, FileID: fRow.FileID, OwnerID: CONFIG.OWNER_ID, WorkspaceType: 'personal',
      ParentFolderID: targetFolderId, Title: fRow.FileName, NoteCategory: 'General',
      ContentMarkdown: fRow.NoteContent || '', ChecklistJSON: '[]', AttachmentsJSON: '[]',
      Tags: fRow.Tags || '', IsFavorite: 'false', IsVault: 'false', IsEncrypted: 'false',
      EncryptionMeta: '', IsTrash: 'false', TrashDate: '', CurrentVersion: '1', CreatedAt: fRow.CreatedAt || now, UpdatedAt: now
    });
  }
  deleteRowIndices_(guestFilesTbl.sheet, [fRow._rowIndex]);
  logActivity_('owner', CONFIG.OWNER_ID, 'guest_promote', fRow.FileID, 'file', fRow.FileName, 'Moved Guest upload to Personal', 'personal');
  return { success: true };
}

function handleAdminSetGuestVisibility_(body) {
  requireOwnerAuth_(body);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const fRow = findOneInTable_(filesTbl, 'FileID', body.fileId);
  if (!fRow) throw makeError_('NOT_FOUND', 'Guest file not found.');
  const vis = body.visibility === 'private' ? 'private' : 'public';
  const patch = { Visibility: vis, UpdatedAt: new Date().toISOString() };
  let tok = '';
  if (vis === 'private' && !fRow.TokenHash) {
    tok = generateUniqueGuestNumericToken_(filesTbl, readTable_(SHEETS.GUEST_FOLDERS), Date.now());
    patch.TokenHash = computeGuestTokenHash_(tok);
  }
  updateRowObj_(SHEETS.GUEST_FILES, fRow._rowIndex, filesTbl.headers, fRow, patch);
  return { success: true, tokenNumber: tok };
}

function handleAdminDeleteGuestFile_(body) {
  requireOwnerAuth_(body);
  const filesTbl = readTable_(SHEETS.GUEST_FILES);
  const fRow = findOneInTable_(filesTbl, 'FileID', body.fileId);
  if (!fRow) throw makeError_('NOT_FOUND', 'Guest file not found.');
  if (fRow.DriveFileID) deleteDriveItemPermanently_(fRow.DriveFileID, false);
  deleteRowIndices_(filesTbl.sheet, [fRow._rowIndex]);
  logActivity_('owner', CONFIG.OWNER_ID, 'guest_delete', fRow.FileID, 'file', fRow.FileName, 'Admin deleted guest file', 'guest');
  return { success: true };
}

function handleAdminDeleteGuestFolder_(body) {
  requireOwnerAuth_(body);
  body._ownerOverride = true;
  return handleGuestDeleteFolder_(body);
}

function handleAdminRevokeGuestShare_(body) {
  requireOwnerAuth_(body);
  return { success: true };
}

function handleAdminBlockGuestSession_(body, block) {
  requireOwnerAuth_(body);
  return { success: true };
}

// ============================================================================
//  SETTINGS, ANALYTICS, ACTIVITY LOGS, BACKUP & PRODUCTIVITY
// ============================================================================

function getSettingValue_(key, defaultValue) {
  const tbl = readTable_(SHEETS.SETTINGS);
  const row = findOneInTable_(tbl, 'Key', key);
  return row ? row.Value : (defaultValue !== undefined ? defaultValue : '');
}

function setSettingValue_(key, value, category) {
  const tbl = readTable_(SHEETS.SETTINGS);
  const row = findOneInTable_(tbl, 'Key', key);
  const now = new Date().toISOString();
  if (row) {
    updateRowObj_(SHEETS.SETTINGS, row._rowIndex, tbl.headers, row, { Value: String(value), UpdatedAt: now });
  } else {
    appendRowObj_(SHEETS.SETTINGS, { Key: key, Value: String(value), Category: category || 'general', UpdatedAt: now });
  }
}

function getAllSettingsInternal_() {
  const tbl = readTable_(SHEETS.SETTINGS);
  const out = {
    success: true,
    darkMode: 'false',
    sortOrder: 'newest',
    viewMode: 'grid',
    vaultAutoLockMinutes: String(CONFIG.VAULT_TTL_MINUTES),
    guestRetentionHours: String(CONFIG.GUEST_RETENTION_HOURS)
  };
  const protectedKeys = new Set(['Password', 'VaultPin', 'LoginMovie', 'VaultMovie']);
  tbl.rows.forEach(function(r) {
    if (r.Key && !protectedKeys.has(r.Key)) out[r.Key] = r.Value;
  });
  return out;
}

function handleGetSettings_(body) {
  requireOwnerAuth_(body);
  return getAllSettingsInternal_();
}

function handleUpdateSetting_(body) {
  requireOwnerAuth_(body);
  const allowed = ['darkMode', 'sortOrder', 'viewMode', 'vaultAutoLockMinutes', 'guestRetentionHours'];
  if (allowed.indexOf(body.key) === -1) {
    throw makeError_('BAD_REQUEST', 'Unknown or protected setting key.');
  }
  setSettingValue_(body.key, body.value, body.key === 'vaultAutoLockMinutes' ? 'security' : 'appearance');
  return { success: true };
}

function handleGetStorageStats_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const filesTbl = readTable_(SHEETS.FILES);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const sharesTbl = readTable_(SHEETS.SHARES);

  const byCategoryBytes = {};
  let personalActiveBytes = 0;
  let personalFilesCount = 0;
  let trashBytes = 0;
  let trashCount = 0;
  let guestBytes = 0;
  let guestCount = 0;
  let vaultBytes = 0;
  let vaultCount = 0;

  const activeSharedIds = new Set();
  const nowMs = Date.now();
  sharesTbl.rows.forEach(function(s) {
    if (s.Status === 'active' && (!s.ExpiryAt || new Date(s.ExpiryAt).getTime() > nowMs)) {
      activeSharedIds.add(s.ResourceID);
    }
  });
  let sharedBytes = 0;
  let sharedCount = 0;

  const personalActiveList = [];
  filesTbl.rows.forEach(function(r) {
    const b = parseInt(r.FileSizeBytes, 10) || parseLegacySizeToBytes_(r.FileSize);
    if (r.WorkspaceType === 'guest') {
      return;
    }
    if (r.IsTrash === 'true') {
      trashBytes += b;
      trashCount++;
      return;
    }
    if (r.IsVault === 'true') {
      vaultBytes += b;
      vaultCount++;
    }
    personalFilesCount++;
    personalActiveBytes += b;
    const cat = r.Category || 'Other';
    byCategoryBytes[cat] = (byCategoryBytes[cat] || 0) + b;
    if (activeSharedIds.has(r.FileID)) {
      sharedBytes += b;
      sharedCount++;
    }
    if (r.IsVault !== 'true' || vaultUnlocked) {
      personalActiveList.push({
        FileID: r.FileID,
        FileName: r.FileName,
        Category: cat,
        FileSizeBytes: b,
        FileSize: formatSizeDisplay_(b),
        CreatedAt: r.CreatedAt
      });
    }
  });

  // Read Guest usage from separate GuestFiles table
  const guestFilesTbl = readTable_(SHEETS.GUEST_FILES);
  const nowCheckMs = Date.now();
  guestFilesTbl.rows.forEach(function(gf) {
    if (!isGuestRowExpired_(gf, nowCheckMs)) {
      guestBytes += (parseInt(gf.FileSizeBytes, 10) || 0);
      guestCount++;
    }
  });

  const personalFoldersCount = foldersTbl.rows.filter(function(f) {
    return f.WorkspaceType === 'personal' && f.IsTrash !== 'true';
  }).length;

  const byCategoryKb = {};
  Object.keys(byCategoryBytes).forEach(function(c) {
    byCategoryKb[c] = +(byCategoryBytes[c] / 1024).toFixed(2);
  });

  const largestFiles = personalActiveList.slice().sort(function(a, b) { return b.FileSizeBytes - a.FileSizeBytes; }).slice(0, 8);
  const recentUploads = personalActiveList.slice().sort(function(a, b) { return new Date(b.CreatedAt) - new Date(a.CreatedAt); }).slice(0, 8);

  let driveQuota = { available: false, limitBytes: 0, usedBytes: 0 };
  try {
    driveQuota = {
      available: true,
      limitBytes: DriveApp.getStorageLimit(),
      usedBytes: DriveApp.getStorageUsed()
    };
  } catch (e) {}

  return {
    success: true,
    totalKb: +(personalActiveBytes / 1024).toFixed(2),
    totalBytes: personalActiveBytes,
    byCategory: byCategoryKb,
    byCategoryBytes: byCategoryBytes,
    counts: {
      files: personalFilesCount,
      folders: personalFoldersCount,
      vaultFiles: vaultCount,
      trashFiles: trashCount,
      guestFiles: guestCount,
      sharedResources: activeSharedIds.size
    },
    breakdownBytes: {
      personalActive: personalActiveBytes,
      vault: vaultBytes,
      trash: trashBytes,
      guest: guestBytes,
      shared: sharedBytes,
      sharedFilesCount: sharedCount
    },
    largestFiles: largestFiles,
    recentUploads: recentUploads,
    driveAccountQuota: driveQuota
  };
}

function handleListActivityLogs_(body) {
  requireOwnerAuth_(body);
  const tbl = readTable_(SHEETS.ACTIVITY_LOGS);
  let rows = tbl.rows;
  if (body.workspaceType) rows = rows.filter(function(r) { return r.WorkspaceType === body.workspaceType; });
  if (body.resourceId) rows = rows.filter(function(r) { return r.ResourceID === body.resourceId; });
  if (body.actionFilter) rows = rows.filter(function(r) { return r.Action === body.actionFilter; });
  const limit = Math.min(200, parseInt(body.limit, 10) || 100);
  const result = rows.slice(-limit).reverse();
  return { success: true, logs: result };
}

function handleExportBackupMetadata_(body) {
  const ctx = requireOwnerAuth_(body);
  const vaultUnlocked = isVaultTokenValid_(ctx.owner, body.vaultToken);
  const filesTbl = readTable_(SHEETS.FILES);
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const prodTbl = readTable_(SHEETS.PRODUCTIVITY);

  const exportFiles = filesTbl.rows.filter(function(r) {
    return r.WorkspaceType === 'personal' && (r.IsVault !== 'true' || vaultUnlocked);
  }).map(function(r) { return sanitizeFileDto_(r, false); });

  const exportFolders = foldersTbl.rows.filter(function(f) {
    return f.WorkspaceType === 'personal' && (f.IsVault !== 'true' || vaultUnlocked);
  }).map(sanitizeFolderDto_);

  return {
    success: true,
    backup: {
      format: 'aksfu-metadata-v3',
      exportedAt: new Date().toISOString(),
      schemaVersion: CONFIG.SCHEMA_VERSION,
      folders: exportFolders,
      files: exportFiles,
      productivity: prodTbl.rows
    }
  };
}

function handleImportBackupMetadata_(body) {
  requireOwnerAuth_(body);
  const backup = body.backup;
  if (!backup || typeof backup !== 'object') {
    throw makeError_('BAD_REQUEST', 'Invalid backup payload.');
  }
  const foldersTbl = readTable_(SHEETS.FOLDERS);
  const filesTbl = readTable_(SHEETS.FILES);
  const prodTbl = readTable_(SHEETS.PRODUCTIVITY);

  const existingFolderIds = new Set(foldersTbl.rows.map(function(f) { return f.FolderID; }));
  const existingFileIds = new Set(filesTbl.rows.map(function(f) { return f.FileID; }));
  const existingProdIds = new Set(prodTbl.rows.map(function(p) { return p.ItemID; }));
  const now = new Date().toISOString();

  let restoredFolders = 0, restoredNotes = 0, restoredProd = 0, skippedDuplicates = 0;
  const errors = [];

  (Array.isArray(backup.folders) ? backup.folders : []).forEach(function(f) {
    try {
      if (!f.FolderID || existingFolderIds.has(f.FolderID)) { skippedDuplicates++; return; }
      appendRowObj_(SHEETS.FOLDERS, {
        FolderID: f.FolderID, OwnerID: CONFIG.OWNER_ID, WorkspaceType: 'personal',
        ParentFolderID: f.ParentFolderID || 'root', FolderName: f.FolderName || 'Restored Folder',
        Description: f.Description || '', Color: f.Color || '#2F5233', Icon: f.Icon || 'folder',
        Visibility: 'private', IsVault: 'false', IsTrash: 'false', TrashDate: '', GuestStatus: '',
        CreatedAt: f.CreatedAt || now, UpdatedAt: now
      });
      existingFolderIds.add(f.FolderID);
      restoredFolders++;
    } catch (e) { errors.push('Folder ' + f.FolderName + ': ' + e.message); }
  });

  (Array.isArray(backup.files) ? backup.files : []).forEach(function(r) {
    try {
      if (r.Category !== 'Note') return; // Binary files are restored via ZIP upload with fileData
      if (!r.FileID || existingFileIds.has(r.FileID)) { skippedDuplicates++; return; }
      saveOrUpdateNoteRecord_({
        workspaceType: 'personal', ownerId: CONFIG.OWNER_ID, actorType: 'owner',
        parentFolderId: existingFolderIds.has(r.ParentFolderID) ? r.ParentFolderID : 'root',
        title: r.FileName, content: r.NoteContent || '', noteCategory: r.NoteCategory || 'General',
        tags: r.Tags || '', isVault: false
      });
      restoredNotes++;
    } catch (e) { errors.push('Note ' + r.FileName + ': ' + e.message); }
  });

  (Array.isArray(backup.productivity) ? backup.productivity : []).forEach(function(p) {
    try {
      if (!p.ItemID || existingProdIds.has(p.ItemID)) { skippedDuplicates++; return; }
      appendRowObj_(SHEETS.PRODUCTIVITY, Object.assign({}, p, { OwnerID: CONFIG.OWNER_ID, UpdatedAt: now }));
      restoredProd++;
    } catch (e) { errors.push('Productivity ' + p.Title + ': ' + e.message); }
  });

  logActivity_('owner', CONFIG.OWNER_ID, 'backup_restore', '', 'system', 'Backup Restore', 'Restored ' + restoredFolders + ' folders, ' + restoredNotes + ' notes, ' + restoredProd + ' items', 'personal');
  return {
    success: true,
    restoredFolders: restoredFolders,
    restoredNotes: restoredNotes,
    restoredProductivity: restoredProd,
    skippedDuplicates: skippedDuplicates,
    errors: errors
  };
}

// ---------- PRODUCTIVITY (Quick Notes, Bookmarks, Snippets, To-Dos, Reminders, Expiring Shares) ----------

function handleListProductivity_(body) {
  requireOwnerAuth_(body);
  const tbl = readTable_(SHEETS.PRODUCTIVITY);
  const items = tbl.rows.filter(function(r) { return r.OwnerID === CONFIG.OWNER_ID; });

  // Also gather shares expiring within 24 hours for Expiry Reminders
  const sharesTbl = readTable_(SHEETS.SHARES);
  const nowMs = Date.now();
  const soonMs = nowMs + 24 * 3600 * 1000;
  const expiringShares = sharesTbl.rows.filter(function(s) {
    if (s.OwnerID !== CONFIG.OWNER_ID || s.Status !== 'active' || !s.ExpiryAt) return false;
    const t = new Date(s.ExpiryAt).getTime();
    return t > nowMs && t <= soonMs;
  }).map(function(s) {
    return { ShareID: s.ShareID, Title: s.Title, ResourceType: s.ResourceType, ExpiryAt: s.ExpiryAt };
  });

  return { success: true, items: items, expiringShares: expiringShares };
}

function handleSaveProductivityItem_(body) {
  requireOwnerAuth_(body);
  const validTypes = ['quick_note', 'bookmark', 'snippet', 'todo', 'reminder'];
  const itemType = validTypes.indexOf(body.itemType) !== -1 ? body.itemType : 'quick_note';
  const title = String(body.title || '').trim();
  if (!title && !body.content) throw makeError_('BAD_REQUEST', 'Title or content is required.');
  const now = new Date().toISOString();
  const item = appendRowObj_(SHEETS.PRODUCTIVITY, {
    ItemID: 'prd_' + randomHex_(14),
    OwnerID: CONFIG.OWNER_ID,
    ItemType: itemType,
    Title: title || 'Untitled',
    Content: String(body.content || ''),
    Url: String(body.url || ''),
    Language: String(body.language || ''),
    Tags: String(body.tags || ''),
    DueAt: String(body.dueAt || ''),
    IsDone: String(Boolean(body.isDone)),
    IsPinned: String(Boolean(body.isPinned)),
    CreatedAt: now,
    UpdatedAt: now
  });
  return { success: true, item: item };
}

function handleUpdateProductivityItem_(body) {
  requireOwnerAuth_(body);
  const tbl = readTable_(SHEETS.PRODUCTIVITY);
  const row = findOneInTable_(tbl, 'ItemID', body.itemId);
  if (!row || row.OwnerID !== CONFIG.OWNER_ID) throw makeError_('NOT_FOUND', 'Item not found.');
  const patch = { UpdatedAt: new Date().toISOString() };
  ['Title', 'Content', 'Url', 'Language', 'Tags', 'DueAt'].forEach(function(k) {
    const lk = k.charAt(0).toLowerCase() + k.slice(1);
    if (body[lk] !== undefined) patch[k] = String(body[lk]);
  });
  if (body.isDone !== undefined) patch.IsDone = String(Boolean(body.isDone));
  if (body.isPinned !== undefined) patch.IsPinned = String(Boolean(body.isPinned));
  const updated = updateRowObj_(SHEETS.PRODUCTIVITY, row._rowIndex, tbl.headers, row, patch);
  return { success: true, item: updated };
}

function handleDeleteProductivityItem_(body) {
  requireOwnerAuth_(body);
  const tbl = readTable_(SHEETS.PRODUCTIVITY);
  const row = findOneInTable_(tbl, 'ItemID', body.itemId);
  if (!row || row.OwnerID !== CONFIG.OWNER_ID) throw makeError_('NOT_FOUND', 'Item not found.');
  deleteRowIndices_(tbl.sheet, [row._rowIndex]);
  return { success: true };
}

// ============================================================================
//  AUTOMATIC EXPIRY CLEANUP & TIME-DRIVEN TRIGGER SETUP
// ============================================================================

/**
 * Installs a 5-minute time-driven trigger for runScheduledCleanup.
 * Safe to re-run: removes existing triggers for runScheduledCleanup first.
 */
function setupTriggers() {
  const existing = ScriptApp.getProjectTriggers();
  existing.forEach(function(trig) {
    if (trig.getHandlerFunction() === 'runScheduledCleanup') {
      ScriptApp.deleteTrigger(trig);
    }
  });
  ScriptApp.newTrigger('runScheduledCleanup')
    .timeBased()
    .everyMinutes(5)
    .create();
  return { success: true, message: '5-minute cleanup trigger installed for runScheduledCleanup.' };
}

function removeTriggers() {
  const existing = ScriptApp.getProjectTriggers();
  let removed = 0;
  existing.forEach(function(trig) {
    if (trig.getHandlerFunction() === 'runScheduledCleanup') {
      ScriptApp.deleteTrigger(trig);
      removed++;
    }
  });
  return { success: true, removed: removed };
}

/**
 * Runs every 5 minutes via time-driven trigger (and on demand by Owner).
 * 1. Expires shares past ExpiryAt and revokes public Drive permissions (never deletes owner files).
 * 2. Marks exhausted shares when AccessCount >= MaxAccessCount.
 * 3. Expires guest sessions and cleans expired temporary guest files per retention policy.
 * 4. Purges personal Trash files older than TRASH_RETENTION_DAYS (with fixed Note check).
 */
function runScheduledCleanup() {
  resetExecCache_();
  return withScriptLock_(function() {
    ensureAllSheets_(false);
    const now = new Date();
    const nowMs = now.getTime();
    const nowIso = now.toISOString();

    let expiredShares = 0;
    let revokedKeys = 0;
    let expiredGuests = 0;
    let cleanedGuestFiles = 0;
    let purgedTrashFiles = 0;

    // 1. Expire active shares (NEVER deletes owner original content!)
    const sharesTbl = readTable_(SHEETS.SHARES);
    const keysTbl = readTable_(SHEETS.ACCESS_KEYS);
    const touchedShareResources = [];

    sharesTbl.rows.forEach(function(s) {
      if (s.Status !== 'active') return;
      const isTimeExpired = Boolean(s.ExpiryAt) && new Date(s.ExpiryAt).getTime() <= nowMs;
      const maxAcc = parseInt(s.MaxAccessCount, 10) || 0;
      const currAcc = parseInt(s.AccessCount, 10) || 0;
      const isExhausted = maxAcc > 0 && currAcc >= maxAcc;

      if (isTimeExpired || isExhausted) {
        const nextStatus = isTimeExpired ? 'expired' : 'exhausted';
        updateRowObj_(SHEETS.SHARES, s._rowIndex, sharesTbl.headers, s, {
          Status: nextStatus,
          UpdatedAt: nowIso
        });
        s.Status = nextStatus;
        touchedShareResources.push({ id: s.ResourceID, type: s.ResourceType });
        expiredShares++;

        keysTbl.rows.forEach(function(k) {
          if (k.ShareID === s.ShareID && k.Status === 'active') {
            updateRowObj_(SHEETS.ACCESS_KEYS, k._rowIndex, keysTbl.headers, k, {
              Status: 'revoked',
              RevokedAt: nowIso
            });
            revokedKeys++;
          }
        });
      }
    });

    touchedShareResources.forEach(function(res) {
      ensureDriveFilePrivateIfUnshared_(res.id, res.type, sharesTbl.rows);
    });

    // 2. Clean expired GuestFiles & GuestFolders (permanently delete Drive files/folders + Sheet rows!)
    const guestPurge = purgeExpiredGuestItems_();
    cleanedGuestFiles = guestPurge.purgedFiles || 0;
    expiredGuests = guestPurge.purgedFolders || 0;

    // 3. Personal trash auto-purge after TRASH_RETENTION_DAYS (FIXED v2 Note category check!)
    const filesTbl = readTable_(SHEETS.FILES);
    const notesTbl = readTable_(SHEETS.NOTES);
    const filesToDelete = [];
    const notesToDelete = [];

    filesTbl.rows.forEach(function(r) {
      if (r.WorkspaceType === 'personal' && r.IsTrash === 'true' && r.TrashDate) {
        const ageDays = (nowMs - new Date(r.TrashDate).getTime()) / (1000 * 60 * 60 * 24);
        if (ageDays >= CONFIG.TRASH_RETENTION_DAYS) {
          if (r.Category !== 'Note' && r.DriveFileID) {
            deleteDriveItemPermanently_(r.DriveFileID, false);
          }
          filesToDelete.push(r._rowIndex);
          if (r.Category === 'Note') {
            const nr = findOneInTable_(notesTbl, 'FileID', r.FileID);
            if (nr) notesToDelete.push(nr._rowIndex);
          }
          purgedTrashFiles++;
        }
      }
    });

    deleteRowIndices_(filesTbl.sheet, filesToDelete);
    deleteRowIndices_(notesTbl.sheet, notesToDelete);

    const foldersTbl = readTable_(SHEETS.FOLDERS);
    const foldersToDelete = [];
    foldersTbl.rows.forEach(function(f) {
      if (f.WorkspaceType === 'personal' && f.IsTrash === 'true' && f.TrashDate) {
        const ageDays = (nowMs - new Date(f.TrashDate).getTime()) / (1000 * 60 * 60 * 24);
        if (ageDays >= CONFIG.TRASH_RETENTION_DAYS) {
          foldersToDelete.push(f._rowIndex);
        }
      }
    });
    deleteRowIndices_(foldersTbl.sheet, foldersToDelete);

    if (expiredShares || expiredGuests || cleanedGuestFiles || purgedTrashFiles) {
      logActivity_(
        'system', 'cleanup_trigger', 'cleanup', '', 'system', 'Scheduled Cleanup',
        'expiredShares=' + expiredShares + ', revokedKeys=' + revokedKeys +
        ', expiredGuestFolders=' + expiredGuests + ', purgedGuestFiles=' + cleanedGuestFiles +
        ', purgedTrash=' + purgedTrashFiles,
        'personal'
      );
    }

    return {
      success: true,
      timestamp: nowIso,
      expiredShares: expiredShares,
      revokedKeys: revokedKeys,
      expiredGuestFolders: expiredGuests,
      cleanedGuestFiles: cleanedGuestFiles,
      purgedTrashFiles: purgedTrashFiles
    };
  });
}
