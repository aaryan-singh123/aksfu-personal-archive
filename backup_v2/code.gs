// ============================================================
//  AKSFU PRO BACKEND — Google Apps Script (v2 — full feature set)
// ============================================================

// ---------- CONFIG ----------
const DOCUMENT_FOLDER_ID = '1Ec0_7WjA-gSmvZannIp5VSzeIkY3bak3'; // AKSFU/Document folder ki ID
const SHEET_NAME = 'aks_database';                               // Sheet tab ka naam
const SETTINGS_SHEET_NAME = 'Settings';                          // Password & Settings sheet
const TRASH_RETENTION_DAYS = 30;
// -------------------------------------------------

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const action = body.action;
    let result;

    switch (action) {
      // --- Original Actions ---
      case 'login':
        result = { success: body.password === getSetting('Password', 'changeme') };
        break;
      case 'list':
        result = listFiles();
        break;
      case 'upload':
        result = uploadFile(body);
        break;
      case 'update':
        result = updateFile(body);
        break;
      case 'delete': // PERMANENT delete (used from Trash -> "Delete Forever")
        result = deleteFile(body);
        break;
      case 'share':
        result = shareFile(body);
        break;
      case 'download':
        result = getFileData(body);
        break;

      // --- Pro Features (existing) ---
      case 'updateMeta':
        result = updateMeta(body);
        break;
      case 'getSettings':
        result = getAllSettings();
        break;
      case 'updateSetting':
        setSetting(body.key, body.value);
        result = { success: true };
        break;
      case 'verifyVaultPin':
        result = { success: body.pin === getSetting('VaultPin', '') };
        break;
      case 'verifySecurity':
        result = verifySecurity(body);
        break;
      case 'setPassword':
        result = setPassword(body);
        break;

      // --- New: Notes ---
      case 'saveNote':
        result = saveNote(body);
        break;
      case 'updateNote':
        result = updateNote(body);
        break;

      // --- New: Tags ---
      case 'updateTags':
        result = updateTags(body);
        break;

      // --- New: Recycle Bin ---
      case 'trashFile':
        result = trashFile(body);
        break;
      case 'restoreFile':
        result = restoreFile(body);
        break;
      case 'bulkTrash':
        result = bulkTrash(body);
        break;
      case 'bulkDeleteForever':
        result = bulkDeleteForever(body);
        break;
      case 'emptyTrash':
        result = emptyTrash();
        break;

      // --- New: Storage analytics ---
      case 'getStorageStats':
        result = getStorageStats();
        break;

      default:
        result = { error: 'Unknown action: ' + action };
    }

    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ error: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({ status: 'AKSFU Pro backend v2 is running ✅' })).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------------------
// DATABASE SHEET MANAGEMENT (Auto-upgrades old sheet)
// ------------------------------------------------------------
// Column layout (1-indexed):
// 1 FileID | 2 FileName | 3 Description | 4 Category | 5 MimeType | 6 FileLink
// 7 UploadDate | 8 FileSize | 9 IsFavorite | 10 IsVault | 11 IsTrash
// 12 Tags | 13 TrashDate | 14 NoteContent
function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  const fullHeaders = ['FileID','FileName','Description','Category','MimeType','FileLink','UploadDate','FileSize','IsFavorite','IsVault','IsTrash','Tags','TrashDate','NoteContent'];

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(fullHeaders);
  } else {
    const lastCol = Math.max(sheet.getLastColumn(), 1);
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    // Auto-add any missing columns at the end, in order
    fullHeaders.forEach((h, idx) => {
      if (headers.indexOf(h) === -1) {
        sheet.getRange(1, idx + 1).setValue(h);
      }
    });
  }
  return sheet;
}

function purgeExpiredTrash() {
  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();
  const now = new Date();
  // iterate bottom-up so row deletion doesn't shift indices we still need
  for (let i = data.length - 1; i >= 1; i--) {
    const row = data[i];
    const isTrash = String(row[10]) === 'true';
    const trashDate = row[12];
    if (isTrash && trashDate) {
      const days = (now - new Date(trashDate)) / (1000 * 60 * 60 * 24);
      if (days >= TRASH_RETENTION_DAYS) {
        try { if (row[0] && String(row[4]) !== 'note') DriveApp.getFileById(row[0]).setTrashed(true); } catch (e) {}
        sheet.deleteRow(i + 1);
      }
    }
  }
}

function listFiles() {
  purgeExpiredTrash();
  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return { files: [] };

  const rows = data.slice(1).filter(row => row[0]).map(row => {
    return {
      FileID: row[0],
      FileName: row[1],
      Description: row[2],
      Category: row[3],
      MimeType: row[4],
      FileLink: row[5],
      UploadDate: row[6],
      FileSize: row[7],
      IsFavorite: String(row[8] || 'false'),
      IsVault: String(row[9] || 'false'),
      IsTrash: String(row[10] || 'false'),
      Tags: row[11] || '',
      TrashDate: row[12] || '',
      NoteContent: row[13] || ''
    };
  });
  return { files: rows };
}

function detectCategory(mimeType) {
  mimeType = mimeType || '';
  if (mimeType.indexOf('audio') !== -1) return 'Voice';
  if (mimeType.indexOf('image') !== -1) return 'Image';
  if (mimeType.indexOf('pdf') !== -1) return 'PDF';
  if (mimeType.indexOf('word') !== -1 || mimeType.indexOf('document') !== -1 ||
      mimeType.indexOf('text') !== -1 || mimeType.indexOf('sheet') !== -1 ||
      mimeType.indexOf('presentation') !== -1) return 'Doc';
  return 'Other';
}

function uploadFile(body) {
  const folder = DriveApp.getFolderById(DOCUMENT_FOLDER_ID);
  const decoded = Utilities.base64Decode(body.fileData);
  const blob = Utilities.newBlob(decoded, body.mimeType, body.originalFileName);
  const file = folder.createFile(blob);

  const finalName = body.fileName || body.originalFileName;
  file.setName(finalName);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const sheet = getSheet();
  const category = body.category || detectCategory(body.mimeType);
  const fileSize = (file.getSize() / 1024).toFixed(1) + ' KB';
  const link = 'https://drive.google.com/file/d/' + file.getId() + '/view';

  sheet.appendRow([
    file.getId(), finalName, body.description || '', category, body.mimeType, link,
    new Date().toISOString(), fileSize, 'false', String(!!body.isVault), 'false',
    body.tags || '', '', ''
  ]);

  return { success: true, fileId: file.getId(), link: link, fileName: finalName, category: category };
}

function findRow(fileId) {
  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === fileId) return i + 1;
  }
  return -1;
}

function updateFile(body) {
  const rowIndex = findRow(body.fileId);
  if (rowIndex === -1) return { error: 'File not found' };
  const sheet = getSheet();

  if (body.fileName) {
    sheet.getRange(rowIndex, 2).setValue(body.fileName);
    try { DriveApp.getFileById(body.fileId).setName(body.fileName); } catch (e) {}
  }
  if (body.description !== undefined) {
    sheet.getRange(rowIndex, 3).setValue(body.description);
  }
  if (body.tags !== undefined) {
    sheet.getRange(rowIndex, 12).setValue(body.tags);
  }
  return { success: true };
}

// Update specific metadata (Favorite, Vault, Trash)
function updateMeta(body) {
  const rowIndex = findRow(body.fileId);
  if (rowIndex === -1) return { error: 'File not found' };
  const sheet = getSheet();

  let colIndex = -1;
  if (body.key === 'IsFavorite') colIndex = 9;
  if (body.key === 'IsVault') colIndex = 10;
  if (body.key === 'IsTrash') colIndex = 11;

  if (colIndex !== -1) {
    sheet.getRange(rowIndex, colIndex).setValue(String(body.value));
    if (body.key === 'IsTrash') {
      sheet.getRange(rowIndex, 13).setValue(body.value === true || body.value === 'true' ? new Date().toISOString() : '');
    }
    return { success: true };
  }
  return { error: 'Invalid meta key' };
}

function updateTags(body) {
  const rowIndex = findRow(body.fileId);
  if (rowIndex === -1) return { error: 'File not found' };
  getSheet().getRange(rowIndex, 12).setValue(body.tags || '');
  return { success: true };
}

function deleteFile(body) {
  const rowIndex = findRow(body.fileId);
  if (rowIndex === -1) return { error: 'File not found' };
  const sheet = getSheet();
  const row = sheet.getRange(rowIndex, 1, 1, 14).getValues()[0];
  if (row[3] !== 'Note') { try { DriveApp.getFileById(body.fileId).setTrashed(true); } catch (e) {} }
  sheet.deleteRow(rowIndex);
  return { success: true };
}

// ------------------------------------------------------------
// NOTES
// ------------------------------------------------------------
function saveNote(body) {
  const sheet = getSheet();
  const noteId = 'note_' + Utilities.getUuid();
  const sizeKb = ((body.content || '').length / 1024).toFixed(2) + ' KB';
  sheet.appendRow([
    noteId, body.title || 'Untitled Note', '', 'Note', 'text/markdown', '',
    new Date().toISOString(), sizeKb, 'false', String(!!body.isVault), 'false',
    body.tags || '', '', body.content || ''
  ]);
  return { success: true, fileId: noteId };
}

function updateNote(body) {
  const rowIndex = findRow(body.fileId);
  if (rowIndex === -1) return { error: 'Note not found' };
  const sheet = getSheet();
  if (body.title !== undefined) sheet.getRange(rowIndex, 2).setValue(body.title);
  if (body.content !== undefined) {
    sheet.getRange(rowIndex, 14).setValue(body.content);
    sheet.getRange(rowIndex, 8).setValue((body.content.length / 1024).toFixed(2) + ' KB');
  }
  if (body.tags !== undefined) sheet.getRange(rowIndex, 12).setValue(body.tags);
  return { success: true };
}

// ------------------------------------------------------------
// RECYCLE BIN
// ------------------------------------------------------------
function trashFile(body) {
  return updateMeta({ fileId: body.fileId, key: 'IsTrash', value: true });
}
function restoreFile(body) {
  return updateMeta({ fileId: body.fileId, key: 'IsTrash', value: false });
}
function bulkTrash(body) {
  (body.fileIds || []).forEach(id => trashFile({ fileId: id }));
  return { success: true };
}
function bulkDeleteForever(body) {
  (body.fileIds || []).forEach(id => deleteFile({ fileId: id }));
  return { success: true };
}
function emptyTrash() {
  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][10]) === 'true') {
      try { if (String(data[i][3]) !== 'Note') DriveApp.getFileById(data[i][0]).setTrashed(true); } catch (e) {}
      sheet.deleteRow(i + 1);
    }
  }
  return { success: true };
}

// ------------------------------------------------------------
// STORAGE ANALYTICS  (sum of what THIS app has uploaded — not Drive's account quota)
// ------------------------------------------------------------
function getStorageStats() {
  const sheet = getSheet();
  const data = sheet.getDataRange().getValues();
  const byCategory = {};
  let totalKb = 0;
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (String(row[10]) === 'true') continue; // skip trashed
    const sizeStr = String(row[7] || '0');
    const kb = parseFloat(sizeStr) || 0;
    const cat = row[3] || 'Other';
    byCategory[cat] = (byCategory[cat] || 0) + kb;
    totalKb += kb;
  }
  return { success: true, totalKb: totalKb, byCategory: byCategory };
}

function getFileData(body) {
  const file = DriveApp.getFileById(body.fileId);
  const blob = file.getBlob();
  return {
    success: true,
    fileData: Utilities.base64Encode(blob.getBytes()),
    mimeType: blob.getContentType(),
    fileName: file.getName()
  };
}

function shareFile(body) {
  const file = DriveApp.getFileById(body.fileId);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { success: true, link: 'https://drive.google.com/file/d/' + body.fileId + '/view?usp=sharing' };
}

// ------------------------------------------------------------
// KEY-VALUE SETTINGS MANAGER
// ------------------------------------------------------------
function getSetting(key, defaultValue) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SETTINGS_SHEET_NAME);
    sheet.appendRow(['Password', 'changeme']);
  }
  const data = sheet.getDataRange().getValues();
  for (let i = 0; i < data.length; i++) {
    if (data[i][0] === key) return String(data[i][1]);
  }
  return defaultValue !== undefined ? defaultValue : "";
}

function setSetting(key, value) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SETTINGS_SHEET_NAME);

  const data = sheet.getDataRange().getValues();
  for (let i = 0; i < data.length; i++) {
    if (data[i][0] === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value]);
}

function getAllSettings() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  const out = { success: true, darkMode: 'false', sortOrder: 'newest', viewMode: 'grid' };
  if (!sheet) return out;
  const data = sheet.getDataRange().getValues();
  data.forEach(row => {
    if (row[0] === 'darkMode') out.darkMode = String(row[1]);
    if (row[0] === 'sortOrder') out.sortOrder = String(row[1]);
    if (row[0] === 'viewMode') out.viewMode = String(row[1]);
  });
  return out;
}

// ------------------------------------------------------------
// SECURITY FUNCTIONS (Passwords & Recovery Question)
// ------------------------------------------------------------
function verifySecurity(body) {
  let savedMovie = "";
  if (body.context === "login") savedMovie = getSetting("LoginMovie", "");
  if (body.context === "vault") savedMovie = getSetting("VaultMovie", "");

  if (savedMovie === "" || savedMovie.toLowerCase() === body.answer.toLowerCase()) {
    return { success: true };
  }
  return { success: false, error: "Incorrect Answer" };
}

function setPassword(body) {
  if (body.context === "login") {
    setSetting("Password", body.password);
    if (body.answer !== undefined) setSetting("LoginMovie", body.answer);
  } else if (body.context === "vault") {
    setSetting("VaultPin", body.password);
    if (body.answer !== undefined) setSetting("VaultMovie", body.answer);
  } else {
    return { error: "Unknown context" };
  }
  return { success: true };
}