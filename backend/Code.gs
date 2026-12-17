/**
 * ============================================================================
 * RFE FOAM PRO - UNIFIED GOOGLE APPS SCRIPT BACKEND (Code.gs)
 * ============================================================================
 * Combines Auth + Data operations into ONE easy-to-deploy Web App.
 *
 * SETUP:
 *   1. Go to https://script.google.com and create a New Project.
 *   2. Paste this entire file into Code.gs and save.
 *   3. Click Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   4. Authorize Drive & Sheets permissions when prompted.
 *   5. Paste the single Web App (/exec) URL into constants.ts for both
 *      AUTH_API_URL and DATA_API_URL.
 *
 * No Script Properties or manual Google Sheets setup required.
 * ============================================================================
 */

var CONFIG = {
  ROOT_FOLDER_NAME: 'RFE App Data',
  MASTER_DB_NAME: 'RFE Master Login DB',
  TOKEN_TTL_MS: 1000 * 60 * 60 * 24 * 30, // 30 days
  LOCK_WAIT_MS: 15000
};

var TAB_NAMES = {
  USERS: 'Users_DB',
  TRIALS: 'Trial_Memberships',
  EST: 'Estimates_DB',
  CUST: 'Customers_DB',
  INV: 'Inventory_DB',
  EQ: 'Equipment_DB',
  SET: 'Settings_DB',
  PNL: 'Profit_Loss_DB',
  LOG: 'Material_Log_DB'
};

var COL_MAPS = {
  ESTIMATES: { ID: 0, DATE: 1, CUSTOMER: 2, VALUE: 3, STATUS: 4, INVOICE: 5, COST: 6, PDF: 7, JSON: 8 },
  CUSTOMERS: { ID: 0, NAME: 1, ADDR: 2, CITY: 3, STATE: 4, ZIP: 5, PHONE: 6, EMAIL: 7, STATUS: 8, JSON: 9 },
  INVENTORY: { ID: 0, NAME: 1, QTY: 2, UNIT: 3, COST: 4, JSON: 5 },
  EQUIPMENT: { ID: 0, NAME: 1, STATUS: 2, JSON: 3 }
};

var READ_ONLY_ACTIONS = {
  PING: true,
  HEALTH: true,
  SYNC_DOWN: true
};

// ============================================================================
// 1. WEB APP ENTRYPOINTS
// ============================================================================

function doGet(e) {
  return sendResponse('success', {
    ok: true,
    service: 'RFE Foam Pro Unified Backend',
    version: '2.0-unified',
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  var lock = null;
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return sendResponse('error', 'Empty request body.');
    }

    var req = safeParse(e.postData.contents);
    if (!req || typeof req !== 'object') {
      return sendResponse('error', 'Invalid JSON request.');
    }

    var action = String(req.action || '').trim().toUpperCase();
    var payload = (req.payload && typeof req.payload === 'object') ? req.payload : req;

    if (!action) {
      return sendResponse('error', 'Missing action.');
    }

    if (!READ_ONLY_ACTIONS[action]) {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) {
        return sendResponse('error', 'Server is busy saving another update. Please retry in a moment.');
      }
    }

    var result;
    switch (action) {
      // --- Health ---
      case 'PING':
      case 'HEALTH':
        result = { ok: true, timestamp: new Date().toISOString() };
        break;

      // --- Auth Operations ---
      case 'LOGIN':
        result = handleLogin(payload);
        break;
      case 'SIGNUP':
        result = handleSignup(payload);
        break;
      case 'CREW_LOGIN':
        result = handleCrewLogin(payload);
        break;
      case 'UPDATE_PASSWORD':
        result = handleUpdatePassword(payload);
        break;
      case 'SUBMIT_TRIAL':
        result = handleSubmitTrial(payload);
        break;

      // --- Data Operations ---
      case 'SYNC_DOWN':
        result = handleSyncDown(openAuthorizedSheet(payload), payload.lastSyncTimestamp);
        break;
      case 'SYNC_UP':
        result = handleSyncUp(openAuthorizedSheet(payload), payload);
        break;
      case 'START_JOB':
        result = handleStartJob(openAuthorizedSheet(payload), payload);
        break;
      case 'COMPLETE_JOB':
        result = handleCompleteJob(openAuthorizedSheet(payload), payload);
        break;
      case 'MARK_JOB_PAID':
        result = handleMarkJobPaid(openAuthorizedSheet(payload), payload);
        break;
      case 'DELETE_ESTIMATE':
        result = handleDeleteEstimate(openAuthorizedSheet(payload), payload);
        break;
      case 'SAVE_PDF':
        result = handleSavePdf(openAuthorizedSheet(payload), payload);
        break;
      case 'UPLOAD_IMAGE':
        result = handleUploadImage(openAuthorizedSheet(payload), payload);
        break;
      case 'CREATE_WORK_ORDER':
        result = handleCreateWorkOrder(openAuthorizedSheet(payload), payload);
        break;
      case 'LOG_TIME':
        validateToken(payload.token, payload.spreadsheetId);
        result = handleLogTime(payload);
        break;

      default:
        return sendResponse('error', 'Unknown action: ' + action);
    }

    return sendResponse('success', result);
  } catch (err) {
    console.error('API Error:', err);
    return sendResponse('error', err && err.message ? err.message : String(err));
  } finally {
    if (lock) {
      try { lock.releaseLock(); } catch (ignore) {}
    }
  }
}

function sendResponse(status, data) {
  var out = { status: status };
  if (status === 'success') {
    out.data = data;
  } else {
    out.message = String(data || 'Unknown error');
  }
  return ContentService
    .createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================================
// 2. SECURITY & HELPERS
// ============================================================================

function getSecret() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SECRET_SALT');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('SECRET_SALT', secret);
  }
  return secret;
}

function hashPassword(password) {
  var raw = String(password || '') + getSecret();
  return Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw)
  );
}

function generateToken(username, role, companySheetId) {
  var expiry = new Date().getTime() + CONFIG.TOKEN_TTL_MS;
  var data = [
    String(username || '').trim(),
    String(role || 'admin').trim(),
    String(companySheetId || '').trim(),
    String(expiry)
  ].join('|');

  var signature = Utilities.base64Encode(
    Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, data, getSecret())
  );
  return Utilities.base64Encode(data + '::' + signature);
}

function validateToken(token, requestedSheetId) {
  if (!token) {
    throw new Error('Session missing. Please log in again.');
  }

  var decoded;
  try {
    decoded = Utilities.newBlob(Utilities.base64Decode(String(token))).getDataAsString();
  } catch (e) {
    throw new Error('Invalid session token. Please log in again.');
  }

  var parts = decoded.split('::');
  if (parts.length !== 2) {
    throw new Error('Malformed session token. Please log in again.');
  }

  var data = parts[0];
  var signature = parts[1];
  var expectedSig = Utilities.base64Encode(
    Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, data, getSecret())
  );

  if (signature !== expectedSig) {
    throw new Error('Session signature mismatch. Please log in again.');
  }

  // Support both '|' (v2) and ':' (v1) token delimiters
  var sep = data.indexOf('|') !== -1 ? '|' : ':';
  var fields = data.split(sep);
  var user = fields[0];
  var role = fields[1];
  var companyId = fields[2];
  var expiry = parseInt(fields[3], 10);

  if (!expiry || new Date().getTime() > expiry) {
    throw new Error('Session expired. Please log in again.');
  }

  if (companyId && requestedSheetId && String(companyId).trim() !== String(requestedSheetId).trim()) {
    throw new Error('Session does not match this company.');
  }

  return { username: user, role: role, spreadsheetId: companyId };
}

function openAuthorizedSheet(payload) {
  var ssId = String(payload && payload.spreadsheetId ? payload.spreadsheetId : '').trim();
  if (!ssId) {
    throw new Error('Missing Spreadsheet ID.');
  }
  validateToken(payload.token, ssId);
  return SpreadsheetApp.openById(ssId);
}

function safeParse(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(String(val));
  } catch (e) {
    return null;
  }
}

function round2(num) {
  var n = Number(num) || 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toIsoDate(val) {
  if (!val) return new Date().toISOString();
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return isNaN(val.getTime()) ? new Date().toISOString() : val.toISOString();
  }
  return String(val);
}

function cleanPin(val) {
  return String(val === null || val === undefined ? '' : val).replace(/^'/, '').trim();
}

function findUserRow(usersSheet, username) {
  var target = String(username || '').trim().toLowerCase();
  if (!target) return null;

  var lastRow = usersSheet.getLastRow();
  if (lastRow < 2) return null;

  var rows = usersSheet.getRange(2, 1, lastRow - 1, 8).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toLowerCase() === target) {
      return { rowNumber: i + 2, values: rows[i] };
    }
  }
  return null;
}

// ============================================================================
// 3. MASTER DATABASE & PROVISIONING
// ============================================================================

function getRootFolder() {
  var folders = DriveApp.getFoldersByName(CONFIG.ROOT_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(CONFIG.ROOT_FOLDER_NAME);
}

function ensureSheetTab(ss, tabName, headers) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    if (headers && headers.length) {
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    }
  } else if (sheet.getLastRow() === 0 && headers && headers.length) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getMasterSpreadsheet() {
  var root = getRootFolder();
  var files = root.getFilesByName(CONFIG.MASTER_DB_NAME);
  var ss;

  if (files.hasNext()) {
    ss = SpreadsheetApp.open(files.next());
  } else {
    ss = SpreadsheetApp.create(CONFIG.MASTER_DB_NAME);
    try { DriveApp.getFileById(ss.getId()).moveTo(root); } catch (ignore) {}
  }

  ensureSheetTab(ss, TAB_NAMES.USERS, [
    'Username', 'PasswordHash', 'CompanyName', 'SpreadsheetID',
    'FolderID', 'CreatedAt', 'CrewCode', 'Email'
  ]);
  ensureSheetTab(ss, TAB_NAMES.TRIALS, ['Name', 'Email', 'Phone', 'Timestamp']);

  // Safely clean up default Sheet1 if other sheets exist
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) {
    try { ss.deleteSheet(s1); } catch (ignore) {}
  }

  return ss;
}

function setupSchemaIfNeeded(ss) {
  ensureSheetTab(ss, TAB_NAMES.SET, ['Config_Key', 'JSON_Value']);
  ensureSheetTab(ss, TAB_NAMES.CUST, ['ID', 'Name', 'Address', 'City', 'State', 'Zip', 'Phone', 'Email', 'Status', 'JSON']);
  ensureSheetTab(ss, TAB_NAMES.EST, ['ID', 'Date', 'Customer', 'Value', 'Status', 'Inv #', 'Cost', 'PDF', 'JSON']);
  ensureSheetTab(ss, TAB_NAMES.INV, ['ID', 'Name', 'Qty', 'Unit', 'Cost', 'JSON']);
  ensureSheetTab(ss, TAB_NAMES.EQ, ['ID', 'Name', 'Status', 'JSON']);
  ensureSheetTab(ss, TAB_NAMES.LOG, ['Date', 'JobId', 'Cust', 'Item', 'Qty', 'Unit', 'User', 'JSON']);
  ensureSheetTab(ss, TAB_NAMES.PNL, ['Date', 'JobId', 'Cust', 'Inv', 'Rev', 'Chem', 'Lab', 'InvCost', 'Misc', 'COGS', 'Profit', 'Margin']);

  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1) {
    try { ss.deleteSheet(s1); } catch (ignore) {}
  }
}

function createCompanyResources(companyName, crewPin, email) {
  var root = getRootFolder();
  var safeName = String(companyName || 'Company').replace(/[^a-zA-Z0-9 ]/g, '').trim() || 'Company';
  var companyFolder = root.createFolder(safeName + ' Data');

  var ss = SpreadsheetApp.create(String(companyName || safeName) + ' - Master Data');
  try { DriveApp.getFileById(ss.getId()).moveTo(companyFolder); } catch (ignore) {}

  setupSchemaIfNeeded(ss);

  var setSheet = ss.getSheetByName(TAB_NAMES.SET);
  var initialProfile = {
    companyName: String(companyName || safeName),
    crewAccessPin: cleanPin(crewPin),
    email: String(email || ''),
    logoUrl: '',
    phone: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    zip: '',
    website: ''
  };

  setSheet.appendRow(['companyProfile', JSON.stringify(initialProfile)]);
  setSheet.appendRow(['costs', JSON.stringify({ openCell: 2000, closedCell: 2600, laborRate: 85 })]);
  setSheet.appendRow(['warehouse_counts', JSON.stringify({ openCellSets: 0, closedCellSets: 0 })]);
  setSheet.appendRow(['lifetime_usage', JSON.stringify({ openCell: 0, closedCell: 0 })]);

  return { ssId: ss.getId(), folderId: companyFolder.getId() };
}

// ============================================================================
// 4. AUTH HANDLERS
// ============================================================================

function handleLogin(p) {
  var username = String(p.username || '').trim();
  var password = String(p.password || '');
  if (!username || !password) throw new Error('Username and password are required.');

  var ss = getMasterSpreadsheet();
  var sh = ss.getSheetByName(TAB_NAMES.USERS);
  var match = findUserRow(sh, username);

  if (!match) throw new Error('Account not found.');

  var userData = match.values;
  if (String(userData[1]) !== hashPassword(password)) {
    throw new Error('Incorrect password.');
  }

  return {
    username: String(userData[0]),
    companyName: String(userData[2]),
    spreadsheetId: String(userData[3]),
    folderId: String(userData[4] || ''),
    role: 'admin',
    token: generateToken(userData[0], 'admin', userData[3])
  };
}

function handleSignup(p) {
  var username = String(p.username || '').trim();
  var password = String(p.password || '');
  var companyName = String(p.companyName || '').trim();
  var email = String(p.email || '').trim();

  if (!username) throw new Error('Username is required.');
  if (!password) throw new Error('Password is required.');
  if (!companyName) throw new Error('Company Name is required.');

  var ss = getMasterSpreadsheet();
  var sh = ss.getSheetByName(TAB_NAMES.USERS);

  if (findUserRow(sh, username)) {
    throw new Error('Username is already taken.');
  }

  var crewPin = String(Math.floor(1000 + Math.random() * 9000));
  var resources = createCompanyResources(companyName, crewPin, email);

  sh.appendRow([
    username,
    hashPassword(password),
    companyName,
    resources.ssId,
    resources.folderId,
    new Date(),
    "'" + crewPin, // Force plain text so leading zeros are never lost
    email
  ]);

  return {
    username: username,
    companyName: companyName,
    spreadsheetId: resources.ssId,
    folderId: resources.folderId,
    role: 'admin',
    token: generateToken(username, 'admin', resources.ssId),
    crewPin: crewPin
  };
}

function handleCrewLogin(p) {
  var username = String(p.username || '').trim();
  var pin = cleanPin(p.pin);
  if (!username || !pin) throw new Error('Company username and Crew PIN are required.');

  var ss = getMasterSpreadsheet();
  var sh = ss.getSheetByName(TAB_NAMES.USERS);
  var match = findUserRow(sh, username);

  if (!match) throw new Error('Company ID not found.');

  var rowData = match.values;
  var masterPin = cleanPin(rowData[6]);
  var companySheetId = String(rowData[3] || '').trim();

  // Check company Settings_DB too so PIN updates in Profile take effect immediately
  var settingsPin = '';
  if (companySheetId) {
    try {
      var companySS = SpreadsheetApp.openById(companySheetId);
      var setSheet = companySS.getSheetByName(TAB_NAMES.SET);
      if (setSheet && setSheet.getLastRow() > 1) {
        var rows = setSheet.getRange(2, 1, setSheet.getLastRow() - 1, 2).getValues();
        for (var i = 0; i < rows.length; i++) {
          if (rows[i][0] === 'companyProfile') {
            var prof = safeParse(rows[i][1]);
            if (prof && prof.crewAccessPin) {
              settingsPin = cleanPin(prof.crewAccessPin);
            }
            break;
          }
        }
      }
    } catch (ignore) {}
  }

  var activePin = settingsPin || masterPin;
  if (!activePin || activePin !== pin) {
    throw new Error('Invalid Crew PIN.');
  }

  return {
    username: String(rowData[0]),
    companyName: String(rowData[2]),
    spreadsheetId: companySheetId,
    folderId: String(rowData[4] || ''),
    role: 'crew',
    token: generateToken(rowData[0], 'crew', companySheetId)
  };
}

function handleUpdatePassword(p) {
  var username = String(p.username || '').trim();
  var currentPassword = String(p.currentPassword || '');
  var newPassword = String(p.newPassword || '');
  if (!username || !currentPassword || !newPassword) {
    throw new Error('Username, current password, and new password are required.');
  }

  var ss = getMasterSpreadsheet();
  var sh = ss.getSheetByName(TAB_NAMES.USERS);
  var match = findUserRow(sh, username);

  if (!match) throw new Error('User not found.');
  if (String(match.values[1]) !== hashPassword(currentPassword)) {
    throw new Error('Incorrect current password.');
  }

  sh.getRange(match.rowNumber, 2).setValue(hashPassword(newPassword));
  return { success: true };
}

function handleSubmitTrial(p) {
  var ss = getMasterSpreadsheet();
  var sh = ensureSheetTab(ss, TAB_NAMES.TRIALS, ['Name', 'Email', 'Phone', 'Timestamp']);
  sh.appendRow([
    String(p.name || ''),
    String(p.email || ''),
    String(p.phone || ''),
    new Date()
  ]);
  return { success: true };
}

// ============================================================================
// 5. DATA SYNC & JOB OPERATIONS
// ============================================================================

function handleSyncDown(ss, lastSyncTimestamp) {
  var since = Number(lastSyncTimestamp) || 0;
  setupSchemaIfNeeded(ss);

  var getChanged = function (sheetName, jsonColIdx) {
    var s = ss.getSheetByName(sheetName);
    if (!s || s.getLastRow() <= 1) return [];
    var vals = s.getRange(2, jsonColIdx + 1, s.getLastRow() - 1, 1).getValues();
    var out = [];
    for (var i = 0; i < vals.length; i++) {
      var item = safeParse(vals[i][0]);
      if (!item) continue;
      if (since === 0 || !item.lastModified) {
        out.push(item);
      } else {
        var mod = new Date(item.lastModified).getTime();
        if (isNaN(mod) || mod > since) out.push(item);
      }
    }
    return out;
  };

  // Settings
  var settings = {};
  var sSheet = ss.getSheetByName(TAB_NAMES.SET);
  if (sSheet && sSheet.getLastRow() > 1) {
    var sRows = sSheet.getRange(2, 1, sSheet.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < sRows.length; i++) {
      if (sRows[i][0]) {
        settings[sRows[i][0]] = safeParse(sRows[i][1]);
      }
    }
  }

  // Material Logs
  var materialLogs = [];
  var logSheet = ss.getSheetByName(TAB_NAMES.LOG);
  if (logSheet && logSheet.getLastRow() > 1) {
    var rawLogs = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 7).getValues();
    for (var j = 0; j < rawLogs.length; j++) {
      var r = rawLogs[j];
      if (!r[0] && !r[2]) continue;
      materialLogs.push({
        id: String(r[1] || 'log') + '-' + j,
        date: toIsoDate(r[0]),
        jobId: String(r[1] || ''),
        customerName: String(r[2] || ''),
        materialName: String(r[3] || ''),
        quantity: Number(r[4]) || 0,
        unit: String(r[5] || ''),
        loggedBy: String(r[6] || '')
      });
    }
  }

  var whCounts = settings.warehouse_counts || {};
  var warehouse = {
    openCellSets: Number(whCounts.openCellSets) || 0,
    closedCellSets: Number(whCounts.closedCellSets) || 0,
    items: getChanged(TAB_NAMES.INV, COL_MAPS.INVENTORY.JSON)
  };

  var lifetimeUsage = settings.lifetime_usage || settings.lifetimeUsage || { openCell: 0, closedCell: 0 };

  return {
    companyProfile: settings.companyProfile,
    yields: settings.yields,
    costs: settings.costs,
    expenses: settings.expenses,
    jobNotes: settings.jobNotes,
    sqFtRates: settings.sqFtRates,
    pricingMode: settings.pricingMode,
    purchaseOrders: settings.purchaseOrders,
    warehouse: warehouse,
    materialLogs: materialLogs,
    lifetimeUsage: lifetimeUsage,
    equipment: getChanged(TAB_NAMES.EQ, COL_MAPS.EQUIPMENT.JSON),
    savedEstimates: getChanged(TAB_NAMES.EST, COL_MAPS.ESTIMATES.JSON),
    customers: getChanged(TAB_NAMES.CUST, COL_MAPS.CUSTOMERS.JSON),
    serverTimestamp: new Date().getTime()
  };
}

function handleSyncUp(ss, payload) {
  var state = payload && payload.state ? payload.state : {};
  setupSchemaIfNeeded(ss);

  // 1. Settings
  var sSheet = ss.getSheetByName(TAB_NAMES.SET);
  var setMap = {};
  if (sSheet.getLastRow() > 1) {
    var existing = sSheet.getRange(2, 1, sSheet.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < existing.length; i++) {
      if (existing[i][0]) setMap[existing[i][0]] = existing[i][1];
    }
  }

  var settingKeys = [
    'companyProfile', 'yields', 'costs', 'expenses',
    'jobNotes', 'sqFtRates', 'pricingMode', 'purchaseOrders'
  ];
  for (var k = 0; k < settingKeys.length; k++) {
    var key = settingKeys[k];
    if (state[key] !== undefined) {
      setMap[key] = JSON.stringify(state[key]);
    }
  }

  if (state.warehouse) {
    setMap.warehouse_counts = JSON.stringify({
      openCellSets: Number(state.warehouse.openCellSets) || 0,
      closedCellSets: Number(state.warehouse.closedCellSets) || 0
    });
  }

  if (state.lifetimeUsage) {
    setMap.lifetime_usage = JSON.stringify(state.lifetimeUsage);
  }

  var outRows = [];
  for (var prop in setMap) {
    if (Object.prototype.hasOwnProperty.call(setMap, prop) && prop !== 'Config_Key') {
      outRows.push([prop, setMap[prop]]);
    }
  }

  if (sSheet.getLastRow() > 1) {
    sSheet.getRange(2, 1, sSheet.getLastRow() - 1, 2).clearContent();
  }
  if (outRows.length > 0) {
    sSheet.getRange(2, 1, outRows.length, 2).setValues(outRows);
  }

  // Keep Crew PIN synced to Users_DB if updated in Profile
  if (state.companyProfile && state.companyProfile.crewAccessPin && payload.spreadsheetId) {
    syncCrewPinToMaster(payload.spreadsheetId, state.companyProfile.crewAccessPin);
  }

  // 2. Data Tables
  if (state.warehouse && Array.isArray(state.warehouse.items)) {
    replaceSheetRows(ss, TAB_NAMES.INV, state.warehouse.items, function (item) {
      return [item.id, item.name, Number(item.quantity) || 0, item.unit || '', Number(item.unitCost) || 0, JSON.stringify(item)];
    });
  }

  if (Array.isArray(state.equipment)) {
    replaceSheetRows(ss, TAB_NAMES.EQ, state.equipment, function (eq) {
      return [eq.id, eq.name, eq.status || 'Available', JSON.stringify(eq)];
    });
  }

  if (Array.isArray(state.customers)) {
    replaceSheetRows(ss, TAB_NAMES.CUST, state.customers, function (c) {
      return [
        c.id, c.name || '', c.address || '', c.city || '', c.state || '',
        c.zip || '', c.phone || '', c.email || '', c.status || 'Active', JSON.stringify(c)
      ];
    });
  }

  if (Array.isArray(state.savedEstimates)) {
    syncEstimates(ss, state.savedEstimates);
  }

  return { synced: true, timestamp: new Date().getTime() };
}

function syncCrewPinToMaster(spreadsheetId, newPin) {
  try {
    var pin = cleanPin(newPin);
    if (!pin) return;
    var master = getMasterSpreadsheet();
    var users = master.getSheetByName(TAB_NAMES.USERS);
    if (users.getLastRow() < 2) return;
    var rows = users.getRange(2, 4, users.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(spreadsheetId).trim()) {
        users.getRange(i + 2, 7).setValue("'" + pin);
        break;
      }
    }
  } catch (ignore) {}
}

function replaceSheetRows(ss, tabName, items, rowMapper) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) return;
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(1, sheet.getLastColumn());
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
  }
  if (!items || items.length === 0) return;

  var rows = items.map(rowMapper);
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

function syncEstimates(ss, incoming) {
  var sheet = ss.getSheetByName(TAB_NAMES.EST);
  var dbMap = {};
  var lastRow = sheet.getLastRow();

  if (lastRow > 1) {
    var existingRows = sheet.getRange(2, COL_MAPS.ESTIMATES.JSON + 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingRows.length; i++) {
      var obj = safeParse(existingRows[i][0]);
      if (obj && obj.id) dbMap[obj.id] = obj;
    }
  }

  for (var j = 0; j < incoming.length; j++) {
    var inc = incoming[j];
    if (!inc || !inc.id) continue;
    var exist = dbMap[inc.id];
    if (exist) {
      if (exist.executionStatus === 'Completed') {
        inc.executionStatus = 'Completed';
        inc.actuals = exist.actuals;
        inc.inventoryProcessed = exist.inventoryProcessed;
      }
      if (exist.status === 'Paid') {
        inc.status = 'Paid';
        if (exist.financials && !inc.financials) inc.financials = exist.financials;
      }
      if (exist.pdfLink && !inc.pdfLink) inc.pdfLink = exist.pdfLink;
      if (exist.workOrderSheetUrl && !inc.workOrderSheetUrl) inc.workOrderSheetUrl = exist.workOrderSheetUrl;
    }
    dbMap[inc.id] = inc;
  }

  var merged = [];
  for (var id in dbMap) {
    if (Object.prototype.hasOwnProperty.call(dbMap, id)) {
      merged.push(dbMap[id]);
    }
  }

  replaceSheetRows(ss, TAB_NAMES.EST, merged, function (e) {
    return [
      e.id,
      e.date || '',
      e.customer && e.customer.name ? e.customer.name : '',
      Number(e.totalValue) || 0,
      e.status || 'Draft',
      e.invoiceNumber || '',
      e.results && e.results.materialCost ? Number(e.results.materialCost) : 0,
      e.pdfLink || '',
      JSON.stringify(e)
    ];
  });
}

function findEstimateRow(estSheet, estimateId) {
  var target = String(estimateId || '').trim();
  if (!target || estSheet.getLastRow() < 2) return null;
  var finder = estSheet
    .getRange(2, 1, estSheet.getLastRow() - 1, 1)
    .createTextFinder(target)
    .matchEntireCell(true)
    .findNext();
  if (!finder) return null;
  var rowIdx = finder.getRow();
  var est = safeParse(estSheet.getRange(rowIdx, COL_MAPS.ESTIMATES.JSON + 1).getValue());
  return { rowIdx: rowIdx, estimate: est };
}

function handleStartJob(ss, p) {
  setupSchemaIfNeeded(ss);
  var estSheet = ss.getSheetByName(TAB_NAMES.EST);
  var found = findEstimateRow(estSheet, p.estimateId);
  if (!found || !found.estimate) throw new Error('Job not found.');

  found.estimate.executionStatus = 'In Progress';
  found.estimate.lastModified = new Date().toISOString();
  estSheet.getRange(found.rowIdx, COL_MAPS.ESTIMATES.JSON + 1).setValue(JSON.stringify(found.estimate));
  return { success: true };
}

function handleCompleteJob(ss, payload) {
  setupSchemaIfNeeded(ss);
  var estimateId = payload.estimateId;
  var actuals = payload.actuals || {};
  var estSheet = ss.getSheetByName(TAB_NAMES.EST);
  var found = findEstimateRow(estSheet, estimateId);

  if (!found || !found.estimate) throw new Error('Estimate not found.');

  var rowIdx = found.rowIdx;
  var est = found.estimate;

  if (est.executionStatus === 'Completed' && est.inventoryProcessed) {
    return { success: true, message: 'Job already completed.' };
  }

  // Update Settings_DB counts and lifetime usage safely
  var setSheet = ss.getSheetByName(TAB_NAMES.SET);
  var counts = { openCellSets: 0, closedCellSets: 0 };
  var lifetime = { openCell: 0, closedCell: 0 };
  var rCounts = -1;
  var rLife = -1;

  if (setSheet.getLastRow() > 1) {
    var setsData = setSheet.getRange(2, 1, setSheet.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < setsData.length; i++) {
      if (setsData[i][0] === 'warehouse_counts') {
        counts = safeParse(setsData[i][1]) || counts;
        rCounts = i + 2;
      }
      if (setsData[i][0] === 'lifetime_usage') {
        lifetime = safeParse(setsData[i][1]) || lifetime;
        rLife = i + 2;
      }
    }
  }

  var actOc = Number(actuals.openCellSets) || 0;
  var actCc = Number(actuals.closedCellSets) || 0;
  var estOc = Number(est.materials && est.materials.openCellSets) || 0;
  var estCc = Number(est.materials && est.materials.closedCellSets) || 0;

  counts.openCellSets = round2((Number(counts.openCellSets) || 0) - (actOc - estOc));
  counts.closedCellSets = round2((Number(counts.closedCellSets) || 0) - (actCc - estCc));

  lifetime.openCell = round2((Number(lifetime.openCell) || 0) + actOc);
  lifetime.closedCell = round2((Number(lifetime.closedCell) || 0) + actCc);

  if (rCounts > 0) setSheet.getRange(rCounts, 2).setValue(JSON.stringify(counts));
  else setSheet.appendRow(['warehouse_counts', JSON.stringify(counts)]);

  if (rLife > 0) setSheet.getRange(rLife, 2).setValue(JSON.stringify(lifetime));
  else setSheet.appendRow(['lifetime_usage', JSON.stringify(lifetime)]);

  // Adjust General Inventory deltas
  if (Array.isArray(actuals.inventory) && actuals.inventory.length > 0) {
    var invSheet = ss.getSheetByName(TAB_NAMES.INV);
    if (invSheet.getLastRow() > 1) {
      var invData = invSheet.getRange(2, 1, invSheet.getLastRow() - 1, 6).getValues();
      var itemMap = {};
      for (var m = 0; m < invData.length; m++) {
        if (invData[m][0]) itemMap[invData[m][0]] = m + 2;
      }

      for (var k = 0; k < actuals.inventory.length; k++) {
        var actItem = actuals.inventory[k];
        var invRow = itemMap[actItem.id];
        if (!invRow) continue;

        var cur = safeParse(invData[invRow - 2][COL_MAPS.INVENTORY.JSON]);
        if (!cur) continue;

        var estInvList = (est.materials && est.materials.inventory) ? est.materials.inventory : [];
        var estQty = 0;
        for (var eIdx = 0; eIdx < estInvList.length; eIdx++) {
          if (estInvList[eIdx].id === actItem.id) {
            estQty = Number(estInvList[eIdx].quantity) || 0;
            break;
          }
        }

        cur.quantity = round2((Number(cur.quantity) || 0) - ((Number(actItem.quantity) || 0) - estQty));
        invSheet.getRange(invRow, COL_MAPS.INVENTORY.QTY + 1).setValue(cur.quantity);
        invSheet.getRange(invRow, COL_MAPS.INVENTORY.JSON + 1).setValue(JSON.stringify(cur));
      }
    }
  }

  // Update Estimate record
  est.executionStatus = 'Completed';
  est.actuals = actuals;
  est.inventoryProcessed = true;
  est.lastModified = new Date().toISOString();
  estSheet.getRange(rowIdx, COL_MAPS.ESTIMATES.JSON + 1).setValue(JSON.stringify(est));

  // Append Material Usage Logs
  var logSheet = ss.getSheetByName(TAB_NAMES.LOG);
  var logDate = toIsoDate(actuals.completionDate);
  var custName = est.customer && est.customer.name ? est.customer.name : 'Unknown';
  var techName = actuals.completedBy || 'Crew';
  var logRows = [];

  if (actOc > 0) logRows.push([logDate, estimateId, custName, 'Open Cell', actOc, 'Sets', techName, '{}']);
  if (actCc > 0) logRows.push([logDate, estimateId, custName, 'Closed Cell', actCc, 'Sets', techName, '{}']);

  if (Array.isArray(actuals.inventory)) {
    for (var n = 0; n < actuals.inventory.length; n++) {
      var used = actuals.inventory[n];
      if ((Number(used.quantity) || 0) > 0) {
        logRows.push([logDate, estimateId, custName, used.name || 'Item', Number(used.quantity), used.unit || 'pcs', techName, '{}']);
      }
    }
  }

  if (logRows.length > 0) {
    logSheet.getRange(logSheet.getLastRow() + 1, 1, logRows.length, logRows[0].length).setValues(logRows);
  }

  SpreadsheetApp.flush();
  return { success: true };
}

function handleMarkJobPaid(ss, payload) {
  setupSchemaIfNeeded(ss);
  var sheet = ss.getSheetByName(TAB_NAMES.EST);
  var found = findEstimateRow(sheet, payload.estimateId);
  if (!found || !found.estimate) throw new Error('Estimate not found.');

  var r = found.rowIdx;
  var est = found.estimate;

  // Read company unit costs from Settings_DB as fallback
  var defaultCosts = { openCell: 2000, closedCell: 2600, laborRate: 85 };
  var setSheet = ss.getSheetByName(TAB_NAMES.SET);
  if (setSheet.getLastRow() > 1) {
    var sRows = setSheet.getRange(2, 1, setSheet.getLastRow() - 1, 2).getValues();
    for (var i = 0; i < sRows.length; i++) {
      if (sRows[i][0] === 'costs') {
        defaultCosts = safeParse(sRows[i][1]) || defaultCosts;
        break;
      }
    }
  }

  var revenue = round2(Number(est.totalValue) || 0);

  // Use actual chemical sets if crew completed job, else estimated sets
  var ocSets = est.actuals && est.actuals.openCellSets !== undefined
    ? Number(est.actuals.openCellSets) || 0
    : Number(est.results && est.results.openCellSets) || 0;
  var ccSets = est.actuals && est.actuals.closedCellSets !== undefined
    ? Number(est.actuals.closedCellSets) || 0
    : Number(est.results && est.results.closedCellSets) || 0;

  var chemicalCost = round2(
    ocSets * (Number(defaultCosts.openCell) || 0) +
    ccSets * (Number(defaultCosts.closedCell) || 0)
  );
  // If results already had chemical costs and sets were untouched, preserve exact snapshot
  if (!est.actuals && est.results && (est.results.openCellCost || est.results.closedCellCost)) {
    chemicalCost = round2((Number(est.results.openCellCost) || 0) + (Number(est.results.closedCellCost) || 0));
  }

  var invItems = (est.actuals && Array.isArray(est.actuals.inventory))
    ? est.actuals.inventory
    : (est.materials && Array.isArray(est.materials.inventory) ? est.materials.inventory : []);
  var inventoryCost = 0;
  for (var idx = 0; idx < invItems.length; idx++) {
    inventoryCost += (Number(invItems[idx].quantity) || 0) * (Number(invItems[idx].unitCost) || 0);
  }
  inventoryCost = round2(inventoryCost || (est.results && est.results.inventoryCost) || 0);

  var laborHours = (est.actuals && est.actuals.laborHours !== undefined)
    ? (Number(est.actuals.laborHours) || 0)
    : (Number(est.expenses && est.expenses.manHours) || 0);
  var laborRate = (est.expenses && est.expenses.laborRate !== undefined && est.expenses.laborRate !== null)
    ? (Number(est.expenses.laborRate) || 0)
    : (Number(defaultCosts.laborRate) || 0);
  var laborCost = round2(laborHours * laborRate);

  var miscCost = round2(
    (Number(est.expenses && est.expenses.tripCharge) || 0) +
    (Number(est.expenses && est.expenses.fuelSurcharge) || 0) +
    (Number(est.expenses && est.expenses.other && est.expenses.other.amount) || 0)
  );

  var totalCOGS = round2(chemicalCost + inventoryCost + laborCost + miscCost);
  var netProfit = round2(revenue - totalCOGS);
  var margin = revenue > 0 ? round2((netProfit / revenue) * 10000) / 10000 : 0; // decimal ratio matching Dashboard.tsx

  est.status = 'Paid';
  est.lastModified = new Date().toISOString();
  est.financials = {
    revenue: revenue,
    totalCOGS: totalCOGS,
    chemicalCost: chemicalCost,
    laborCost: laborCost,
    inventoryCost: inventoryCost,
    miscCost: miscCost,
    netProfit: netProfit,
    margin: margin
  };

  sheet.getRange(r, COL_MAPS.ESTIMATES.STATUS + 1).setValue('Paid');
  sheet.getRange(r, COL_MAPS.ESTIMATES.JSON + 1).setValue(JSON.stringify(est));

  var pnl = ss.getSheetByName(TAB_NAMES.PNL);
  pnl.appendRow([
    new Date(),
    est.id,
    est.customer ? est.customer.name : '',
    est.invoiceNumber || '',
    revenue,
    chemicalCost,
    laborCost,
    inventoryCost,
    miscCost,
    totalCOGS,
    netProfit,
    round2(margin * 100) + '%'
  ]);

  return { success: true, estimate: est };
}

function handleDeleteEstimate(ss, p) {
  setupSchemaIfNeeded(ss);
  var s = ss.getSheetByName(TAB_NAMES.EST);
  var found = findEstimateRow(s, p.estimateId);
  if (found) s.deleteRow(found.rowIdx);
  return { success: true };
}

function handleSavePdf(ss, p) {
  setupSchemaIfNeeded(ss);
  var parentFolder;
  try {
    parentFolder = p.folderId ? DriveApp.getFolderById(p.folderId) : DriveApp.getRootFolder();
  } catch (e) {
    parentFolder = DriveApp.getRootFolder();
  }

  var rawB64 = String(p.base64Data || '');
  var encoded = rawB64.indexOf(',') !== -1 ? rawB64.split(',')[1] : rawB64;
  var blob = Utilities.newBlob(Utilities.base64Decode(encoded), MimeType.PDF, p.fileName || 'Document.pdf');
  var file = parentFolder.createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}

  if (p.estimateId) {
    var s = ss.getSheetByName(TAB_NAMES.EST);
    var found = findEstimateRow(s, p.estimateId);
    if (found && found.estimate) {
      found.estimate.pdfLink = file.getUrl();
      found.estimate.lastModified = new Date().toISOString();
      s.getRange(found.rowIdx, COL_MAPS.ESTIMATES.PDF + 1).setValue(file.getUrl());
      s.getRange(found.rowIdx, COL_MAPS.ESTIMATES.JSON + 1).setValue(JSON.stringify(found.estimate));
    }
  }

  return { success: true, url: file.getUrl() };
}

function handleUploadImage(ss, p) {
  var base64Data = String(p.base64Data || '');
  var fileName = String(p.fileName || 'image.jpg');

  var targetFolder;
  try {
    var parents = DriveApp.getFileById(ss.getId()).getParents();
    if (parents.hasNext()) {
      var companyDir = parents.next();
      var photoFolders = companyDir.getFoldersByName('Job Photos');
      targetFolder = photoFolders.hasNext() ? photoFolders.next() : companyDir;
    } else {
      targetFolder = DriveApp.getRootFolder();
    }
  } catch (e) {
    targetFolder = DriveApp.getRootFolder();
  }

  var encoded = base64Data.indexOf(',') !== -1 ? base64Data.split(',')[1] : base64Data;
  var mime = fileName.toLowerCase().indexOf('.png') !== -1 ? MimeType.PNG : MimeType.JPEG;
  var blob = Utilities.newBlob(Utilities.base64Decode(encoded), mime, fileName);
  var file = targetFolder.createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}

  return {
    url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000',
    fileId: file.getId()
  };
}

function handleCreateWorkOrder(ss, p) {
  var est = p.estimateData || {};
  var parentFolder;
  try {
    parentFolder = p.folderId ? DriveApp.getFolderById(p.folderId) : DriveApp.getRootFolder();
  } catch (e) {
    parentFolder = DriveApp.getRootFolder();
  }

  var safeName = (est.customer && est.customer.name)
    ? String(est.customer.name).replace(/[^a-zA-Z0-9 ]/g, '').trim()
    : 'Unknown';
  var shortId = est.id ? String(est.id).slice(0, 8).toUpperCase() : 'JOB';
  var newSheet = SpreadsheetApp.create('WO-' + shortId + ' - ' + safeName);

  try { DriveApp.getFileById(newSheet.getId()).moveTo(parentFolder); } catch (ignore) {}

  var infoSheet = newSheet.getSheetByName('Sheet1') || newSheet.insertSheet('Job Details');
  infoSheet.setName('Job Details');

  var addKV = function (row, label, val) {
    infoSheet.getRange(row, 1).setValue(label).setFontWeight('bold');
    infoSheet.getRange(row, 2).setValue(val || '');
  };

  infoSheet.getRange('A1')
    .setValue('JOB SHEET')
    .setFontSize(14)
    .setFontWeight('bold')
    .setBackground('#E30613')
    .setFontColor('white');

  addKV(3, 'Customer', est.customer ? est.customer.name : '');
  addKV(4, 'Address', est.customer ? ((est.customer.address || '') + ' ' + (est.customer.city || '')).trim() : '');

  var r = 6;
  if (est.materials && est.materials.openCellSets) {
    addKV(r++, 'Open Cell Sets', Number(est.materials.openCellSets).toFixed(2));
  }
  if (est.materials && est.materials.closedCellSets) {
    addKV(r++, 'Closed Cell Sets', Number(est.materials.closedCellSets).toFixed(2));
  }
  if (est.materials && Array.isArray(est.materials.inventory) && est.materials.inventory.length) {
    r++;
    infoSheet.getRange(r++, 1).setValue('ADDITIONAL ITEMS').setFontWeight('bold');
    for (var i = 0; i < est.materials.inventory.length; i++) {
      var inv = est.materials.inventory[i];
      addKV(r++, inv.name, (inv.quantity || 0) + ' ' + (inv.unit || ''));
    }
  }

  r++;
  infoSheet.getRange(r++, 1).setValue('NOTES').setFontWeight('bold');
  infoSheet.getRange(r, 1).setValue(est.notes || 'No notes.');

  var logTab = newSheet.insertSheet('Daily Crew Log');
  logTab.appendRow(['Date', 'Tech Name', 'Start', 'End', 'Duration', 'Sets Used', 'Notes']);
  logTab.setFrozenRows(1);

  return { url: newSheet.getUrl() };
}

function handleLogTime(p) {
  if (!p.workOrderUrl) throw new Error('Work Order URL missing.');
  var ss = SpreadsheetApp.openByUrl(p.workOrderUrl);
  var s = ensureSheetTab(ss, 'Daily Crew Log', ['Date', 'Tech Name', 'Start', 'End', 'Duration', 'Sets Used', 'Notes']);
  s.appendRow([
    new Date().toLocaleDateString(),
    p.user || 'Crew',
    p.startTime || '',
    p.endTime || '',
    '',
    '',
    ''
  ]);
  return { success: true };
}
