import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

function createGasSandbox() {
  const scriptProps = new Map<string, string>();
  const spreadsheets = new Map<string, any>();
  const folders = new Map<string, any>();
  const files = new Map<string, any>();
  let idSeq = 1;
  const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

  const makeSheet = (name: string) => {
    const grid: any[][] = [];
    const sheet: any = {
      _name: name,
      _grid: grid,
      getName: () => sheet._name,
      setName: (n: string) => { sheet._name = n; },
      setFrozenRows: () => {},
      getLastRow: () => grid.length,
      getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
      appendRow: (row: any[]) => {
        grid.push([...row]);
      },
      deleteRow: (rowNum: number) => {
        grid.splice(rowNum - 1, 1);
      },
      getRange: (rOrA1: number | string, c?: number, numRows = 1, numCols = 1) => {
        if (typeof rOrA1 === 'string') {
          const rangeObj: any = {
            setValue: (v: any) => rangeObj,
            setFontSize: () => rangeObj,
            setFontWeight: () => rangeObj,
            setBackground: () => rangeObj,
            setFontColor: () => rangeObj
          };
          return rangeObj;
        }
        const r = rOrA1;
        const col = c || 1;
        const rangeObj: any = {
          getValue: () => (grid[r - 1] && grid[r - 1][col - 1] !== undefined ? grid[r - 1][col - 1] : ''),
          getValues: () => {
            const out: any[][] = [];
            for (let ri = 0; ri < numRows; ri++) {
              const row = grid[r - 1 + ri] || [];
              const sliced: any[] = [];
              for (let ci = 0; ci < numCols; ci++) {
                sliced.push(row[col - 1 + ci] !== undefined ? row[col - 1 + ci] : '');
              }
              out.push(sliced);
            }
            return out;
          },
          setValue: (val: any) => {
            while (grid.length < r) grid.push([]);
            while (grid[r - 1].length < col) grid[r - 1].push('');
            grid[r - 1][col - 1] = val;
            return rangeObj;
          },
          setValues: (vals: any[][]) => {
            for (let ri = 0; ri < vals.length; ri++) {
              const targetRow = r - 1 + ri;
              while (grid.length <= targetRow) grid.push([]);
              for (let ci = 0; ci < vals[ri].length; ci++) {
                const targetCol = col - 1 + ci;
                while (grid[targetRow].length <= targetCol) grid[targetRow].push('');
                grid[targetRow][targetCol] = vals[ri][ci];
              }
            }
            return rangeObj;
          },
          clearContent: () => {
            for (let ri = 0; ri < numRows; ri++) {
              const targetRow = r - 1 + ri;
              if (!grid[targetRow]) continue;
              for (let ci = 0; ci < numCols; ci++) {
                grid[targetRow][col - 1 + ci] = '';
              }
            }
            // Trim trailing empty rows to mirror Sheets getLastRow behavior
            while (grid.length > 0 && grid[grid.length - 1].every((cell) => cell === '' || cell === undefined)) {
              grid.pop();
            }
            return rangeObj;
          },
          setFontWeight: () => rangeObj,
          createTextFinder: (query: string) => {
            let exact = false;
            const finder: any = {
              matchEntireCell: (flag: boolean) => { exact = flag; return finder; },
              findNext: () => {
                for (let ri = 0; ri < numRows; ri++) {
                  const rowIdx = r - 1 + ri;
                  const cell = grid[rowIdx]?.[col - 1];
                  const cellStr = cell === undefined || cell === null ? '' : String(cell);
                  const matched = exact ? cellStr === query : cellStr.includes(query);
                  if (matched) {
                    return { getRow: () => rowIdx + 1 };
                  }
                }
                return null;
              }
            };
            return finder;
          }
        };
        return rangeObj;
      }
    };
    return sheet;
  };

  const makeSpreadsheet = (name: string) => {
    const id = nextId('ss');
    const url = `https://docs.google.com/spreadsheets/d/${id}`;
    const sheets: any[] = [makeSheet('Sheet1')];
    const ss: any = {
      getId: () => id,
      getUrl: () => url,
      getSheets: () => sheets,
      getSheetByName: (n: string) => sheets.find((s) => s.getName() === n) || null,
      insertSheet: (n: string) => {
        const s = makeSheet(n);
        sheets.push(s);
        return s;
      },
      deleteSheet: (s: any) => {
        const idx = sheets.indexOf(s);
        if (idx >= 0) sheets.splice(idx, 1);
      }
    };
    spreadsheets.set(id, ss);
    spreadsheets.set(url, ss);
    files.set(id, { id, name, getId: () => id, getName: () => name, moveTo: () => {}, getParents: () => makeIter([]) });
    return ss;
  };

  const makeIter = (arr: any[]) => {
    let i = 0;
    return {
      hasNext: () => i < arr.length,
      next: () => arr[i++]
    };
  };

  const makeFolder = (name: string) => {
    const id = nextId('fld');
    const folder: any = {
      getId: () => id,
      getName: () => name,
      createFolder: (sub: string) => {
        const f = makeFolder(sub);
        folders.set(sub, f);
        return f;
      },
      getFoldersByName: (n: string) => makeIter(folders.has(n) ? [folders.get(n)] : []),
      getFilesByName: (n: string) => {
        const matched = Array.from(files.values()).filter((f) => f.name === n);
        return makeIter(matched);
      },
      createFile: (blob: any) => {
        const fid = nextId('file');
        const fileObj = {
          getId: () => fid,
          getUrl: () => `https://drive.google.com/file/d/${fid}/view`,
          setSharing: () => {}
        };
        return fileObj;
      }
    };
    folders.set(id, folder);
    folders.set(name, folder);
    return folder;
  };

  const rootFolder = makeFolder('ROOT');

  const sandbox: any = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => scriptProps.get(k) ?? null,
        setProperty: (k: string, v: string) => { scriptProps.set(k, v); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt: string) => ({
        _txt: txt,
        setMimeType: () => ({ getContent: () => txt })
      })
    },
    MimeType: { PDF: 'application/pdf', JPEG: 'image/jpeg', PNG: 'image/png' },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      base64Encode: (input: any) => {
        if (Buffer.isBuffer(input)) return input.toString('base64');
        return Buffer.from(String(input), 'utf8').toString('base64');
      },
      base64Decode: (b64: string) => Buffer.from(b64, 'base64'),
      newBlob: (buf: Buffer) => ({ getDataAsString: () => buf.toString('utf8') }),
      DigestAlgorithm: { SHA_256: 'sha256' },
      MacAlgorithm: { HMAC_SHA_256: 'sha256' },
      computeDigest: (_alg: string, val: string) => crypto.createHash('sha256').update(val).digest(),
      computeHmacSignature: (_alg: string, val: string, key: string) =>
        crypto.createHmac('sha256', key).update(val).digest()
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
      Permission: { VIEW: 'VIEW' },
      getRootFolder: () => rootFolder,
      getFolderById: (id: string) => folders.get(id) || rootFolder,
      getFoldersByName: (n: string) => makeIter(folders.has(n) ? [folders.get(n)] : []),
      createFolder: (n: string) => makeFolder(n),
      getFileById: (id: string) => files.get(id) || { moveTo: () => {}, getParents: () => makeIter([]) }
    },
    SpreadsheetApp: {
      create: (name: string) => makeSpreadsheet(name),
      open: (file: any) => spreadsheets.get(file.getId()),
      openById: (id: string) => {
        const s = spreadsheets.get(id);
        if (!s) throw new Error(`Spreadsheet not found: ${id}`);
        return s;
      },
      openByUrl: (url: string) => {
        const s = spreadsheets.get(url);
        if (!s) throw new Error(`Spreadsheet not found: ${url}`);
        return s;
      },
      flush: () => {}
    }
  };

  const code = fs.readFileSync(path.resolve(process.cwd(), 'backend/Code.gs'), 'utf8');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  const post = (action: string, payload: any = {}) => {
    const res = sandbox.doPost({ postData: { contents: JSON.stringify({ action, payload }) } });
    return JSON.parse(res.getContent());
  };

  return { sandbox, post, spreadsheets };
}

test('doGet returns online health check', () => {
  const { sandbox } = createGasSandbox();
  const res = JSON.parse(sandbox.doGet({}).getContent());
  assert.equal(res.status, 'success');
  assert.equal(res.data.ok, true);
});

test('signup, case-insensitive login, crew login with updated PIN, sync up/down, complete & mark paid', () => {
  const { post } = createGasSandbox();

  // 1. Signup
  const signup = post('SIGNUP', {
    username: 'AcmeFoam',
    password: 'secret123',
    companyName: 'Acme Insulation'
  });
  assert.equal(signup.status, 'success');
  assert.ok(signup.data.token);
  assert.ok(signup.data.spreadsheetId);
  assert.equal(signup.data.crewPin.length, 4);

  // 2. Case-insensitive Admin Login
  const login = post('LOGIN', { username: '  acmefoam ', password: 'secret123' });
  assert.equal(login.status, 'success');
  assert.equal(login.data.spreadsheetId, signup.data.spreadsheetId);

  const { token, spreadsheetId } = login.data;

  // 3. Initial Sync Down
  const initialDown = post('SYNC_DOWN', { token, spreadsheetId, lastSyncTimestamp: 0 });
  assert.equal(initialDown.status, 'success');
  assert.equal(initialDown.data.companyProfile.companyName, 'Acme Insulation');

  // 4. Crew login with initial PIN
  const crew1 = post('CREW_LOGIN', { username: 'acmefoam', pin: signup.data.crewPin });
  assert.equal(crew1.status, 'success');
  assert.equal(crew1.data.role, 'crew');

  // 5. Sync Up with leading-zero Crew PIN and a Work Order estimate
  const est = {
    id: 'job-1001',
    customerId: 'cust-1',
    date: '2026-11-18T10:00:00.000Z',
    customer: { id: 'cust-1', name: 'John Doe', address: '123 Main', city: 'Austin', state: 'TX', zip: '78701', status: 'Active' },
    status: 'Work Order',
    executionStatus: 'Not Started',
    results: { openCellSets: 2, closedCellSets: 1, openCellCost: 4000, closedCellCost: 2600, inventoryCost: 0, laborCost: 425, miscExpenses: 100, materialCost: 6600, totalCost: 7125 },
    materials: { openCellSets: 2, closedCellSets: 1, inventory: [], equipment: [] },
    expenses: { manHours: 5, laborRate: 85, tripCharge: 100, fuelSurcharge: 0, other: { description: '', amount: 0 } },
    totalValue: 9500
  };

  const syncUp = post('SYNC_UP', {
    token,
    spreadsheetId,
    state: {
      companyProfile: { companyName: 'Acme Insulation', crewAccessPin: '0420' },
      warehouse: { openCellSets: 8, closedCellSets: 4, items: [] },
      customers: [est.customer],
      equipment: [],
      savedEstimates: [est]
    }
  });
  assert.equal(syncUp.status, 'success');

  // 6. Crew login using updated leading-zero PIN "0420"
  const crew2 = post('CREW_LOGIN', { username: 'ACMEFOAM', pin: '0420' });
  assert.equal(crew2.status, 'success');

  // 7. Complete job as crew
  const complete = post('COMPLETE_JOB', {
    token: crew2.data.token,
    spreadsheetId,
    estimateId: 'job-1001',
    actuals: {
      openCellSets: 2.5,
      closedCellSets: 1,
      laborHours: 6,
      inventory: [],
      notes: 'All done',
      completedBy: 'CrewLead',
      completionDate: '2026-11-18T15:00:00.000Z'
    }
  });
  assert.equal(complete.status, 'success');

  // 8. Mark job paid as admin & verify accurate financials
  const paid = post('MARK_JOB_PAID', { token, spreadsheetId, estimateId: 'job-1001' });
  assert.equal(paid.status, 'success');
  assert.equal(paid.data.estimate.status, 'Paid');
  assert.equal(paid.data.estimate.financials.revenue, 9500);
  // 2.5 * 2000 + 1 * 2600 = 7600 chem, 6 * 85 = 510 labor, 100 misc => 8210 COGS => 1290 profit
  assert.equal(paid.data.estimate.financials.chemicalCost, 7600);
  assert.equal(paid.data.estimate.financials.laborCost, 510);
  assert.equal(paid.data.estimate.financials.totalCOGS, 8210);
  assert.equal(paid.data.estimate.financials.netProfit, 1290);

  // 9. Deleting all customers/estimates via SYNC_UP clears rows properly
  const clearSync = post('SYNC_UP', {
    token,
    spreadsheetId,
    state: { customers: [] }
  });
  assert.equal(clearSync.status, 'success');

  const downAfter = post('SYNC_DOWN', { token, spreadsheetId, lastSyncTimestamp: 0 });
  assert.equal(downAfter.status, 'success');
  assert.equal(downAfter.data.customers.length, 0);
  assert.equal(downAfter.data.materialLogs.length, 2);
  assert.equal(downAfter.data.warehouse.openCellSets, 7.5);
  assert.equal(downAfter.data.lifetimeUsage.openCell, 2.5);
});

test('work order creation, time logging, pdf/image upload, password update, trial, and delete estimate', () => {
  const { post } = createGasSandbox();

  const signup = post('SIGNUP', {
    username: 'BuilderOne',
    password: 'pw1',
    companyName: 'Builder Co',
    email: 'ops@builder.co'
  });
  assert.equal(signup.status, 'success');
  const { token, spreadsheetId, folderId } = signup.data;

  // Duplicate signup rejected cleanly
  const dup = post('SIGNUP', { username: 'builderone', password: 'pw1', companyName: 'Builder Co' });
  assert.equal(dup.status, 'error');

  // Trial submission works without prior setup
  const trial = post('SUBMIT_TRIAL', { name: 'Jane', email: 'jane@test.com', phone: '555-0100' });
  assert.equal(trial.status, 'success');

  // Seed an estimate
  const est = {
    id: 'wo-200',
    date: '2026-11-18T12:00:00.000Z',
    customer: { id: 'c2', name: 'Sarah Connor', address: '456 Oak', city: 'Dallas' },
    status: 'Work Order',
    materials: { openCellSets: 1, closedCellSets: 0, inventory: [{ id: 'i1', name: 'Tape', quantity: 2, unit: 'rolls' }] },
    totalValue: 2500
  };
  assert.equal(post('SYNC_UP', { token, spreadsheetId, state: { savedEstimates: [est] } }).status, 'success');

  // Start job
  assert.equal(post('START_JOB', { token, spreadsheetId, estimateId: 'wo-200' }).status, 'success');

  // Create work order sheet & log crew time
  const wo = post('CREATE_WORK_ORDER', { token, spreadsheetId, folderId, estimateData: est });
  assert.equal(wo.status, 'success');
  assert.ok(wo.data.url.startsWith('https://docs.google.com/spreadsheets/d/'));

  const log = post('LOG_TIME', {
    token,
    spreadsheetId,
    workOrderUrl: wo.data.url,
    startTime: '2026-11-18T08:00:00Z',
    endTime: '2026-11-18T12:00:00Z',
    user: 'tech1'
  });
  assert.equal(log.status, 'success');

  // Save PDF and upload image
  const pdf = post('SAVE_PDF', {
    token,
    spreadsheetId,
    folderId,
    estimateId: 'wo-200',
    fileName: 'quote.pdf',
    base64Data: 'data:application/pdf;base64,JVBERi0xLjQ='
  });
  assert.equal(pdf.status, 'success');
  assert.ok(pdf.data.url);

  const img = post('UPLOAD_IMAGE', {
    token,
    spreadsheetId,
    fileName: 'logo.png',
    base64Data: 'data:image/png;base64,iVBORw0KGgo='
  });
  assert.equal(img.status, 'success');
  assert.ok(img.data.url.includes('drive.google.com/thumbnail'));

  // Update password and verify login with new password
  assert.equal(
    post('UPDATE_PASSWORD', { username: 'builderone', currentPassword: 'pw1', newPassword: 'pw2' }).status,
    'success'
  );
  assert.equal(post('LOGIN', { username: 'BuilderOne', password: 'pw1' }).status, 'error');
  assert.equal(post('LOGIN', { username: 'BuilderOne', password: 'pw2' }).status, 'success');

  // Delete estimate
  assert.equal(post('DELETE_ESTIMATE', { token, spreadsheetId, estimateId: 'wo-200' }).status, 'success');
  const down = post('SYNC_DOWN', { token, spreadsheetId, lastSyncTimestamp: 0 });
  assert.equal(down.data.savedEstimates.length, 0);
});
