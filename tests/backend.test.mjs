import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const TEST_TOKEN = 'test_token_0123456789abcdef_0123456789abcdef';

function parseA1Range(a1) {
  const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i.exec(String(a1).trim());
  if (!m) throw new Error(`Unsupported A1 range: ${a1}`);
  const colToIdx = (letters) => {
    let n = 0;
    for (const ch of letters.toUpperCase()) {
      n = n * 26 + (ch.charCodeAt(0) - 64);
    }
    return n;
  };
  const c1 = colToIdx(m[1]);
  const r1 = Number(m[2]);
  const c2 = m[3] ? colToIdx(m[3]) : c1;
  const r2 = m[4] ? Number(m[4]) : r1;
  return { row: r1, col: c1, numRows: r2 - r1 + 1, numCols: c2 - c1 + 1 };
}

class MockRange {
  constructor(sheet, row, col, numRows = 1, numCols = 1) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  getValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const rowArr = [];
      const srcRow = this.sheet._rows[this.row - 1 + r] || [];
      for (let c = 0; c < this.numCols; c++) {
        const val = srcRow[this.col - 1 + c];
        rowArr.push(val === undefined ? '' : val);
      }
      out.push(rowArr);
    }
    return out;
  }

  getValue() {
    return this.getValues()[0][0];
  }

  setValues(values) {
    for (let r = 0; r < values.length; r++) {
      const ri = this.row - 1 + r;
      if (!this.sheet._rows[ri]) this.sheet._rows[ri] = [];
      for (let c = 0; c < values[r].length; c++) {
        this.sheet._rows[ri][this.col - 1 + c] = values[r][c];
      }
    }
    return this;
  }

  setValue(value) {
    return this.setValues([[value]]);
  }

  setNumberFormat(fmt) {
    this.sheet._formats.push({ row: this.row, col: this.col, numRows: this.numRows, numCols: this.numCols, fmt });
    return this;
  }

  setFontWeight() {
    return this;
  }

  setBackground() {
    return this;
  }
}

class MockSheet {
  constructor(name, rows = []) {
    this.name = name;
    this._rows = rows.map((r) => r.slice());
    this._formats = [];
  }

  getName() {
    return this.name;
  }

  getLastRow() {
    for (let i = this._rows.length - 1; i >= 0; i--) {
      const r = this._rows[i];
      if (r && r.some((cell) => cell !== '' && cell !== null && cell !== undefined)) {
        return i + 1;
      }
    }
    return 0;
  }

  getLastColumn() {
    let max = 0;
    for (let i = 0; i < this._rows.length; i++) {
      const r = this._rows[i];
      if (!r) continue;
      for (let c = r.length - 1; c >= 0; c--) {
        if (r[c] !== '' && r[c] !== null && r[c] !== undefined) {
          if (c + 1 > max) max = c + 1;
          break;
        }
      }
    }
    return max;
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    if (typeof row === 'string') {
      const parsed = parseA1Range(row);
      return new MockRange(this, parsed.row, parsed.col, parsed.numRows, parsed.numCols);
    }
    return new MockRange(this, row, col, numRows, numCols);
  }

  deleteRow(rowNumber) {
    if (rowNumber < 1 || rowNumber > this._rows.length) {
      throw new Error(`deleteRow out of bounds: ${rowNumber}`);
    }
    this._rows.splice(rowNumber - 1, 1);
  }

  appendRow(values) {
    this._rows.push(values.slice());
    return this;
  }

  setFrozenRows() {
    return this;
  }
}

class MockProperties {
  constructor(initial = {}) {
    this._map = { ...initial };
  }
  getProperty(k) {
    return Object.prototype.hasOwnProperty.call(this._map, k) ? this._map[k] : null;
  }
  setProperty(k, v) {
    this._map[k] = String(v);
  }
  setProperties(obj, deleteAllOthers) {
    if (deleteAllOthers) this._map = {};
    for (const [k, v] of Object.entries(obj)) {
      this._map[k] = String(v);
    }
  }
  deleteProperty(k) {
    delete this._map[k];
  }
  getProperties() {
    return { ...this._map };
  }
}

function createGasEnv({
  dataRows = [],
  configRows = [],
  setsRows = [],
  programRows = [],
  bodyMeasureRows = [],
  propsInit = {},
  includeToken = true
} = {}) {
  const sheets = new Map();
  if (dataRows.length > 0) sheets.set('Data', new MockSheet('Data', dataRows));
  if (configRows.length > 0) sheets.set('Config', new MockSheet('Config', configRows));
  if (setsRows.length > 0) sheets.set('Sets', new MockSheet('Sets', setsRows));
  if (programRows.length > 0) sheets.set('Program', new MockSheet('Program', programRows));
  if (bodyMeasureRows.length > 0) sheets.set('Body_Measures', new MockSheet('Body_Measures', bodyMeasureRows));

  const initialProps = includeToken ? { STEPS_API_TOKEN: TEST_TOKEN, ...propsInit } : { ...propsInit };
  const props = new MockProperties(initialProps);

  const ss = {
    getSheetByName: (name) => sheets.get(name) || null,
    getSheets: () => Array.from(sheets.values()),
    insertSheet: (name) => {
      const sh = new MockSheet(name, []);
      sheets.set(name, sh);
      return sh;
    }
  };

  const uiMenus = [];
  const mailCalls = [];
  const ui = {
    createMenu(title) {
      const menu = { title, items: [] };
      const api = {
        addItem(label, fnName) {
          menu.items.push({ label, fnName });
          return api;
        },
        addSeparator() {
          menu.items.push({ separator: true });
          return api;
        },
        addToUi() {
          uiMenus.push(menu);
        }
      };
      return api;
    },
    alert() {}
  };

  let lockReleased = 0;
  const mockLock = {
    tryLock: () => true,
    releaseLock: () => { lockReleased += 1; }
  };

  const ctx = vm.createContext({
    console,
    Math,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Error,
    Intl,
    parseInt,
    parseFloat,
    isFinite,
    isNaN,
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      newBlob: (content, contentType, name) => ({ content, contentType, name })
    },
    MailApp: {
      sendEmail: (...args) => { mailCalls.push(args); }
    },
    PropertiesService: { getScriptProperties: () => props },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      getUi: () => ui,
      flush: () => {}
    },
    LockService: { getScriptLock: () => mockLock },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({
        _text: text,
        setMimeType() { return this; },
        getContent() { return this._text; }
      })
    },
    __props: props,
    __sheets: sheets,
    __getLockReleased: () => lockReleased
  });

  const codeGs = fs.readFileSync(path.join(repoRoot, 'apps-script', 'Code.gs'), 'utf8');
  const reportGs = fs.readFileSync(path.join(repoRoot, 'apps-script', 'Report.gs'), 'utf8');
  vm.runInContext(codeGs, ctx, { filename: 'apps-script/Code.gs' });
  vm.runInContext(reportGs, ctx, { filename: 'apps-script/Report.gs' });

  return {
    ctx,
    props,
    sheets,
    uiMenus,
    mailCalls,
    post(bodyObj) {
      const raw = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj);
      const out = ctx.doPost({ postData: { contents: raw } });
      return JSON.parse(out.getContent());
    },
    get() {
      return JSON.parse(ctx.doGet().getContent());
    }
  };
}

test('v10.0.0 constants: API_VERSION and MAX_PAYLOAD_BYTES', () => {
  const { ctx } = createGasEnv();
  assert.equal(ctx.API_VERSION, '10.0.0');
  assert.equal(ctx.MAX_PAYLOAD_BYTES, 65536);
});

test('MAX_PAYLOAD_BYTES: 20 KB payload succeeds, > 64 KB returns PAYLOAD_TOO_LARGE', () => {
  const env = createGasEnv();
  const todayKey = env.post({ token: TEST_TOKEN, action: 'get' }).data.todayKey;

  // ~20 KB payload (saveTraining with many valid sets)
  const manySets = [];
  for (let i = 0; i < 85; i++) {
    manySets.push({
      exerciseOrder: (i % 5) + 1,
      exerciseName: `Cvik číslo ${i + 1}`,
      muscleGroup: 'Nohy',
      equipment: 'Činka',
      equipmentSetting: 'Nastavenie štandardné',
      setType: i % 4 === 0 ? 'warmup' : 'working',
      setNo: i + 1,
      loadKg: 60,
      reps: 8,
      targetReps: '8-10',
      rir: 2,
      rpe: 8,
      restSec: 90,
      note: 'A'.repeat(100)
    });
  }
  const payload20k = JSON.stringify({
    token: TEST_TOKEN,
    action: 'saveTraining',
    dateKey: todayKey,
    opId: 'payload20k_op_0000000001',
    session: {
      sessionId: 'sess-20k',
      workoutLabel: 'Full Body A',
      sets: manySets
    }
  });
  const bytes20k = Buffer.byteLength(payload20k, 'utf8');
  assert.ok(bytes20k > 18000 && bytes20k < 65536, `Expected ~20 KB payload, got ${bytes20k} B`);
  const okRes = env.post(payload20k);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.savedSetsCount, manySets.length);

  // > 64 KB payload
  const oversized = JSON.stringify({
    token: TEST_TOKEN,
    action: 'get',
    pad: 'X'.repeat(66000)
  });
  assert.ok(Buffer.byteLength(oversized, 'utf8') > 65536);
  const bigRes = env.post(oversized);
  assert.equal(bigRes.ok, false);
  assert.equal(bigRes.code, 'PAYLOAD_TOO_LARGE');
});

test('serverToken.trim(): accepts padded token in ScriptProperties and rejects padded short token', () => {
  const paddedEnv = createGasEnv({
    propsInit: { STEPS_API_TOKEN: `  \n${TEST_TOKEN}\r\n  ` }
  });
  const okRes = paddedEnv.post({ token: TEST_TOKEN, action: 'get' });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.version, '10.0.0');

  const shortPaddedEnv = createGasEnv({
    propsInit: { STEPS_API_TOKEN: '     short_token     ' }
  });
  const badRes = shortPaddedEnv.post({ token: 'short_token', action: 'get' });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.code, 'UNAUTHORIZED');
});

test('sanitizeTextForSheet: prefixes formula chars, strips control chars, caps at 60', () => {
  const { ctx } = createGasEnv();
  assert.equal(ctx.sanitizeTextForSheet('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(ctx.sanitizeTextForSheet('+cmd|calc'), "'+cmd|calc");
  assert.equal(ctx.sanitizeTextForSheet('-1+2'), "'-1+2");
  assert.equal(ctx.sanitizeTextForSheet('@HYPERLINK("x")'), '\'@HYPERLINK("x")');
  assert.equal(ctx.sanitizeTextForSheet('\tFormula'), "'Formula");
  assert.equal(ctx.sanitizeTextForSheet('\rFormula'), "'Formula");
  assert.equal(ctx.sanitizeTextForSheet('Hello\x00\x07World\nTest'), 'Hello World Test');
  assert.equal(ctx.sanitizeTextForSheet('a'.repeat(100)).length, 60);
  assert.equal(ctx.sanitizeTextForSheet('Full Body A'), 'Full Body A');
});

test('constantTimeEqual: equal, unequal, different lengths, non-strings', () => {
  const { ctx } = createGasEnv();
  assert.equal(ctx.constantTimeEqual('abc123', 'abc123'), true);
  assert.equal(ctx.constantTimeEqual('abc123', 'abc124'), false);
  assert.equal(ctx.constantTimeEqual('abc123', 'abc1234'), false);
  assert.equal(ctx.constantTimeEqual('', ''), true);
  assert.equal(ctx.constantTimeEqual('abc', null), false);
  assert.equal(ctx.constantTimeEqual(123, 123), false);
});

test('resolveHeaderMap: maps all 19 Data headers including carbs_g, fat_g, meal_codes, note', () => {
  const { ctx } = createGasEnv();
  const headers = [
    'Dátum',
    'Kroky',
    'Hmotnosť',
    'Dĺžka spánku',
    'Kvalita spánku',
    'Tréning',
    'Typ aktivity',
    'Typ treningu',
    'Kalórie',
    'Soľ/sacharidy',
    'Alkohol',
    'Obvod pupka',
    'Bielkoviny',
    'Pokojový tep',
    'Menštruácia',
    'carbs_g',
    'fat_g',
    'meal_codes',
    'note',
    'Moja poznámka'
  ];
  const resolved = ctx.resolveHeaderMap(headers);
  assert.equal(resolved.map.date, 0);
  assert.equal(resolved.map.steps, 1);
  assert.equal(resolved.map.weight_kg, 2);
  assert.equal(resolved.map.sleep_duration_min, 3);
  assert.equal(resolved.map.sleep_quality, 4);
  assert.equal(resolved.map.training_done, 5);
  assert.equal(resolved.map.activity_type, 6);
  assert.equal(resolved.map.workout_label, 7);
  assert.equal(resolved.map.kcal, 8);
  assert.equal(resolved.map.high_salt_carbs, 9);
  assert.equal(resolved.map.alcohol, 10);
  assert.equal(resolved.map.navel_cm, 11);
  assert.equal(resolved.map.protein_g, 12);
  assert.equal(resolved.map.resting_hr_bpm, 13);
  assert.equal(resolved.map.menstruation, 14);
  assert.equal(resolved.map.carbs_g, 15);
  assert.equal(resolved.map.fat_g, 16);
  assert.equal(resolved.map.meal_codes, 17);
  assert.equal(resolved.map.note, 18);
  assert.equal(resolved.unknownHeaders.length, 1);
  assert.equal(resolved.unknownHeaders[0].header, 'Moja poznámka');
});

test('parseSleepDuration: integer minutes, H:MM, Sheets Date (1899-12-30), fractional day, invalid', () => {
  const { ctx } = createGasEnv();
  assert.deepEqual({ ...ctx.parseSleepDuration(465) }, { minutes: 465, text: '7:45' });
  assert.deepEqual({ ...ctx.parseSleepDuration('7:45') }, { minutes: 465, text: '7:45' });
  assert.deepEqual({ ...ctx.parseSleepDuration(0) }, { minutes: 0, text: '0:00' });

  const sheetsDate = new Date(1899, 11, 30, 7, 45, 0);
  assert.deepEqual({ ...ctx.parseSleepDuration(sheetsDate) }, { minutes: 465, text: '7:45' });

  assert.deepEqual({ ...ctx.parseSleepDuration(465 / 1440) }, { minutes: 465, text: '7:45' });

  assert.equal(ctx.parseSleepDuration(-1).minutes, null);
  assert.equal(ctx.parseSleepDuration(1440).minutes, null);
  assert.equal(ctx.parseSleepDuration('25:00').minutes, null);
  assert.equal(ctx.parseSleepDuration('abc').minutes, null);
});

test('validateDayPatch: validates all numeric/enum/boolean ranges and v10 Data fields', () => {
  const { ctx } = createGasEnv();

  const valid = ctx.validateDayPatch({
    steps: 12000,
    weight: 79.4,
    sleepDuration: '7:30',
    sleepQuality: 4,
    restingHr: 58,
    kcal: 2200,
    proteinG: 150,
    carbsG: 230,
    fatG: 70,
    mealCodes: '=O1,V2',
    note: '+Dobrý deň',
    navelCm: 84.5,
    activity: 'Silový trening',
    workoutLabel: '=BadLabel',
    highSaltCarbs: true,
    alcohol: false,
    menstruation: true
  }, 100000);
  assert.equal(valid.ok, true);
  assert.equal(valid.patch.sleepDurationMin, 450);
  assert.equal(valid.patch.sleepDuration, '7:30');
  assert.equal(valid.patch.training, true);
  assert.equal(valid.patch.workoutLabel, "'=BadLabel");
  assert.equal(valid.patch.carbsG, 230);
  assert.equal(valid.patch.fatG, 70);
  assert.equal(valid.patch.mealCodes, "'=O1,V2");
  assert.equal(valid.patch.note, "'+Dobrý deň");

  // Out-of-range rejections
  assert.equal(ctx.validateDayPatch({ steps: -5 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ steps: 100001 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ weight: 29.9 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ weight: 250.1 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ sleepQuality: 0 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ sleepQuality: 6 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ restingHr: 29 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ restingHr: 161 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ kcal: -1 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ kcal: 12001 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ proteinG: -1 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ proteinG: 501 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ carbsG: -1 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ carbsG: 1501 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ fatG: -1 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ fatG: 501 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ navelCm: 39.9 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ navelCm: 200.1 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ activity: 'Plávanie' }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ alcohol: 'maybe' }, 100000).ok, false);
});

test('opId deduplication ring buffer: retains newest 300, evicts oldest 20, each chunk < 7500 B', () => {
  const { ctx, props } = createGasEnv();
  const ids = [];
  for (let i = 0; i < 320; i++) {
    ids.push(`opid_${String(i).padStart(3, '0')}_abcdef0123456789`);
  }
  ctx.saveOpIdHistory(props, ids);

  const loaded = Array.from(ctx.loadOpIdHistory(props));
  assert.equal(loaded.length, 300);
  assert.equal(loaded[0], ids[20]);
  assert.equal(loaded[299], ids[319]);

  const allProps = props.getProperties();
  const chunkKeys = Object.keys(allProps).filter((k) => k.startsWith('STEPS_OP_IDS_') && k !== 'STEPS_OP_IDS_COUNT');
  assert.ok(chunkKeys.length >= 1);
  for (const ck of chunkKeys) {
    const bytes = Buffer.byteLength(allProps[ck], 'utf8');
    assert.ok(bytes < 7500, `Chunk ${ck} must be < 7500 bytes, got ${bytes}`);
  }
});

test('setupTemplate() idempotency, 5 canonical sheets, preserves Config col C & data, safe token generation, and onOpen()', () => {
  const env = createGasEnv({ includeToken: false });

  // 1. Prvé spustenie setupTemplate() bez tokenu a hárkov
  const res1 = env.ctx.setupTemplate();
  assert.ok(res1 && typeof res1 === 'object');
  const rawToken = env.props.getProperty('STEPS_API_TOKEN');
  assert.ok(rawToken && rawToken.length === 48, `Expected 48-char token, got length ${rawToken ? rawToken.length : 0}`);
  // NIKDY nevracia surový token
  assert.ok(!JSON.stringify(res1).includes(rawToken), 'setupTemplate() must NEVER return raw STEPS_API_TOKEN');

  // Vytvorených všetkých 5 hárkov so správnymi hlavičkami
  assert.deepEqual(
    ['Config', 'Data', 'Sets', 'Program', 'Body_Measures'].map((n) => env.sheets.has(n)),
    [true, true, true, true, true]
  );

  const configRows = env.sheets.get('Config')._rows;
  assert.deepEqual(configRows[0].slice(0, 3), ['key', 'value', 'description']);
  assert.equal(env.sheets.get('Config').getLastRow(), 20, 'Config must have 1 header + 19 keys');

  assert.equal(env.sheets.get('Data')._rows[0].length, 19);
  assert.ok(env.sheets.get('Data')._rows[0].includes('carbs_g'));
  assert.ok(env.sheets.get('Data')._rows[0].includes('fat_g'));
  assert.ok(env.sheets.get('Data')._rows[0].includes('meal_codes'));
  assert.ok(env.sheets.get('Data')._rows[0].includes('note'));

  const setsHeaders = env.sheets.get('Sets')._rows[0];
  assert.equal(setsHeaders.length, 17);
  assert.ok(setsHeaders.includes('load_kg'));
  assert.ok(!setsHeaders.includes('weight_kg'), 'Sets must use load_kg, NEVER weight_kg');

  assert.equal(env.sheets.get('Program')._rows[0].length, 17);
  assert.equal(env.sheets.get('Body_Measures')._rows[0].length, 8);

  // 2. Zmeň hodnotu v Config, stĺpec C a pridaj riadok do Data
  env.sheets.get('Config').getRange(2, 2).setValue('Vlastný Klient');
  env.sheets.get('Config').getRange(2, 3).setValue('Moja vlastná poznámka C');
  env.sheets.get('Data').appendRow(['2026-12-10', 9500, 80.5]);

  // 3. Druhé spustenie setupTemplate() musí byť idempotentné
  const res2 = env.ctx.setupTemplate();
  assert.equal(env.props.getProperty('STEPS_API_TOKEN'), rawToken, 'Valid existing token must be preserved');
  assert.ok(!JSON.stringify(res2).includes(rawToken), 'setupTemplate() must NEVER leak existing token');
  assert.equal(env.sheets.get('Config').getRange(2, 2).getValue(), 'Vlastný Klient');
  assert.equal(env.sheets.get('Config').getRange(2, 3).getValue(), 'Moja vlastná poznámka C');
  assert.equal(env.sheets.get('Config').getLastRow(), 20);
  assert.equal(env.sheets.get('Data').getLastRow(), 2);
  assert.equal(env.sheets.get('Data').getRange(2, 2).getValue(), 9500);

  // 4. Ak je token príliš krátky (< 32), setupTemplate() vygeneruje nový 48-znakový
  env.props.setProperty('STEPS_API_TOKEN', 'too_short_token');
  const res3 = env.ctx.setupTemplate();
  const rotatedToken = env.props.getProperty('STEPS_API_TOKEN');
  assert.ok(rotatedToken && rotatedToken.length === 48);
  assert.notEqual(rotatedToken, 'too_short_token');
  assert.ok(!JSON.stringify(res3).includes(rotatedToken));

  // 5. onOpen() menu
  env.ctx.onOpen();
  assert.equal(env.uiMenus.length, 1);
  assert.equal(env.uiMenus[0].title, 'Kroky & Deň');
  const fnNames = env.uiMenus[0].items.filter((i) => i.fnName).map((i) => i.fnName);
  assert.ok(fnNames.includes('setupTemplate'));
  assert.ok(fnNames.includes('menuGenerateReport14'));
  assert.ok(fnNames.includes('menuGenerateReport30'));
});

test('doGet returns safe minimal status (v10.0.0) without leaking config, data, or secrets', () => {
  const { get } = createGasEnv({
    configRows: [['key', 'value', 'description'], ['client_label', 'Secret Client', 'desc']],
    propsInit: { report_email: 'hidden@example.invalid' }
  });
  const res = get();
  assert.equal(res.ok, true);
  assert.equal(res.service, 'kroky-den-api');
  assert.equal(res.version, '10.0.0');
  const raw = JSON.stringify(res);
  assert.ok(!raw.includes(TEST_TOKEN));
  assert.ok(!raw.includes('Secret Client'));
  assert.ok(!raw.includes('hidden@example.invalid'));
});

test('doPost auth: missing, short server token, or wrong client token -> UNAUTHORIZED', () => {
  const env = createGasEnv();
  assert.equal(env.post({ action: 'get' }).code, 'UNAUTHORIZED');
  assert.equal(env.post({ token: 'wrong_token_0123456789abcdef_wrong', action: 'get' }).code, 'UNAUTHORIZED');

  const shortEnv = createGasEnv({ propsInit: { STEPS_API_TOKEN: 'too-short' } });
  assert.equal(shortEnv.post({ token: 'too-short', action: 'get' }).code, 'UNAUTHORIZED');
});

test('doPost end-to-end: v10 Config fields, Data extra cols, Body_Measures tolerance, opId dedup, 7-day window, and report', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['client_label', 'Ukážka Test', 'Popis klienta'],
      ['coach_tone', 'priatelsky', 'Tón komunikácie'],
      ['goal_type', 'redukcia', 'Typ cieľa'],
      ['planned_workouts_per_week', 4, 'Počet tréningov'],
      ['training_split', 'Upper/Lower', 'Split'],
      ['workout_labels', 'Upper A, Lower A, Upper B, Lower B', 'Zoznam tréningov'],
      ['goal_steps', 9000, 'Cieľ krokov'],
      ['goal_kcal', 2100, 'Cieľ kcal'],
      ['enabled_modules', 'steps,weight,sleep,training,kcal,retention_flags,navel_cm,protein_g', 'Moduly']
    ],
    bodyMeasureRows: [
      ['date', 'navel_cm', 'waist_narrow_cm', 'chest_cm', 'hips_cm', 'arm_r_cm', 'thigh_r_cm', 'note'],
      ['2026-12-10', 86.0, 81.0, 100.0, 97.0, 36.5, 58.0, 'Ranné meranie']
    ]
  });

  // 1. action: get
  const getRes = env.post({ token: TEST_TOKEN, action: 'get' });
  assert.equal(getRes.ok, true);
  assert.equal(getRes.data.version, '10.0.0');
  assert.equal(getRes.data.clientLabel, 'Ukážka Test');
  assert.equal(getRes.data.coachTone, 'priatelsky');
  assert.equal(getRes.data.goalType, 'redukcia');
  assert.equal(getRes.data.plannedWorkoutsPerWeek, 4);
  assert.equal(getRes.data.trainingSplit, 'Upper/Lower');
  assert.deepEqual(Array.from(getRes.data.workoutLabels), ['Upper A', 'Lower A', 'Upper B', 'Lower B']);
  assert.equal(getRes.data.goals.steps, 9000);
  assert.equal(getRes.data.goals.kcal, 2100);
  assert.ok(getRes.data.enabledModules.includes('protein_g'));
  assert.equal(getRes.data.recentKeys.length, 7);

  // Over, že stĺpec C v Config ostal nedotknutý
  assert.equal(env.sheets.get('Config').getRange(2, 3).getValue(), 'Popis klienta');

  const todayKey = getRes.data.todayKey;

  // 2. action: add + opId deduplication
  const opAdd = '0123456789abcdef01234567';
  const add1 = env.post({ token: TEST_TOKEN, action: 'add', dateKey: todayKey, delta: 1500, opId: opAdd });
  assert.equal(add1.ok, true);
  assert.equal(add1.data.day.steps, 1500);
  assert.equal(add1.data.deduplicated, false);

  const add2 = env.post({ token: TEST_TOKEN, action: 'add', dateKey: todayKey, delta: 1500, opId: opAdd });
  assert.equal(add2.ok, true);
  assert.equal(add2.data.day.steps, 1500);
  assert.equal(add2.data.deduplicated, true);

  // 3. action: setDay s extra stĺpcami (carbs_g, fat_g, meal_codes, note)
  const setDayRes = env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: todayKey,
    opId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    day: {
      weight: 78.6,
      sleepDuration: '7:45',
      sleepQuality: 4,
      kcal: 2050,
      proteinG: 145,
      carbsG: 215,
      fatG: 68,
      mealCodes: 'O1, O2, V1',
      note: 'Vyrovnaný deň',
      navelCm: 84.5,
      activity: 'Silový trening',
      workoutLabel: 'Upper A',
      highSaltCarbs: true,
      alcohol: false
    }
  });
  assert.equal(setDayRes.ok, true);
  assert.equal(setDayRes.data.day.carbsG, 215);
  assert.equal(setDayRes.data.day.fatG, 68);
  assert.equal(setDayRes.data.day.mealCodes, 'O1, O2, V1');
  assert.equal(setDayRes.data.day.note, 'Vyrovnaný deň');

  // 4. 7-day write window check -> DATE_NOT_ALLOWED
  const tooOldKey = env.ctx.shiftDateKey(todayKey, -7);
  const oldRes = env.post({ token: TEST_TOKEN, action: 'add', dateKey: tooOldKey, delta: 100 });
  assert.equal(oldRes.ok, false);
  assert.equal(oldRes.code, 'DATE_NOT_ALLOWED');

  const futureKey = env.ctx.shiftDateKey(todayKey, 1);
  const futRes = env.post({ token: TEST_TOKEN, action: 'add', dateKey: futureKey, delta: 100 });
  assert.equal(futRes.ok, false);
  assert.equal(futRes.code, 'DATE_NOT_ALLOWED');

  // 5. action: report (14 and 30 valid, 7 invalid)
  const rep7 = env.post({ token: TEST_TOKEN, action: 'report', days: 7 });
  assert.equal(rep7.ok, false);
  assert.equal(rep7.code, 'INVALID_RANGE');

  const rep14 = env.post({ token: TEST_TOKEN, action: 'report', days: 14 });
  assert.equal(rep14.ok, true);
  assert.equal(rep14.data.periodDays, 14);
  assert.ok(rep14.data.html.includes('<!DOCTYPE html>'));
  assert.ok(!rep14.data.html.includes(TEST_TOKEN));
  assert.ok('strengthSessionsCount' in rep14.data.summary);
  assert.ok('workingSetsCount' in rep14.data.summary);
  assert.ok('workingVolumeLoadKg' in rep14.data.summary);
  assert.equal(rep14.data.summary.plannedWorkoutsPerWeek, 4);
});

test('getTraining & saveTraining: validation, sanitization, opId dedup, idempotent session replace, Data sync, and no weight_kg->load_kg alias', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['planned_workouts_per_week', 3, 'Plán'],
      ['training_split', 'Full Body', 'Split'],
      ['workout_labels', 'Full Body A, Full Body B', 'Labels']
    ],
    programRows: [
      ['workout_label', 'planned_day', 'exercise_order', 'exercise_name', 'muscle_group', 'equipment', 'equipment_setting', 'warmup_rule', 'target_sets', 'target_reps', 'target_rir', 'target_rpe', 'rest_sec', 'tempo', 'progression_rule', 'alternative_exercise', 'note'],
      ['Full Body A', 'Pondelok', 2, 'Tlak na lavičke', 'Hrudník', 'Činka', 'Sklon 0', '1×10', 3, '8-10', 2, 8, 120, '2-1-1-0', '+2,5 kg', 'Jednoručky', ''],
      ['Full Body A', 'Pondelok', 1, 'Drep', 'Nohy', 'Činka', 'Stojan 5', '2×8', 3, '6-8', 2, 8, 150, '3-1-1-0', '+2,5 kg', 'Goblet drep', '']
    ]
  });

  // 1. getTraining vracia program zoradený podľa exercise_order
  const initTrain = env.post({ token: TEST_TOKEN, action: 'getTraining' });
  assert.equal(initTrain.ok, true);
  assert.equal(initTrain.data.version, '10.0.0');
  assert.equal(initTrain.data.plannedWorkoutsPerWeek, 3);
  assert.equal(initTrain.data.trainingSplit, 'Full Body');
  assert.deepEqual(Array.from(initTrain.data.workoutLabels), ['Full Body A', 'Full Body B']);
  assert.equal(initTrain.data.program['Full Body A'].length, 2);
  assert.equal(initTrain.data.program['Full Body A'][0].exerciseName, 'Drep');
  assert.equal(initTrain.data.program['Full Body A'][1].exerciseName, 'Tlak na lavičke');

  const todayKey = initTrain.data.todayKey;

  // 2. Validácie saveTraining -> INVALID_TRAINING
  const badCases = [
    { setType: 'invalid', loadKg: 60, reps: 8 },
    { setType: 'working', loadKg: -5, reps: 8 },
    { setType: 'working', loadKg: 501, reps: 8 },
    { setType: 'working', loadKg: 60, reps: -1 },
    { setType: 'working', loadKg: 60, reps: 201 },
    { setType: 'working', loadKg: 60, reps: 8.5 },
    { setType: 'working', loadKg: 60, reps: 8, rir: 11 },
    { setType: 'working', loadKg: 60, reps: 8, rpe: 0 },
    { setType: 'working', loadKg: 60, reps: 8, rpe: 10.5 },
    { setType: 'working', loadKg: 60, reps: 8, restSec: 1201 },
    // weight_kg / weightKg namiesto loadKg sa nesmie aliasovať na load_kg
    { setType: 'working', weight_kg: 100, reps: 8 }
  ];
  for (const badSet of badCases) {
    const res = env.post({
      token: TEST_TOKEN,
      action: 'saveTraining',
      dateKey: todayKey,
      session: {
        sessionId: 'bad-sess',
        workoutLabel: 'Full Body A',
        sets: [{ exerciseOrder: 1, exerciseName: 'Drep', setNo: 1, ...badSet }]
      }
    });
    assert.equal(res.ok, false, `Expected failure for bad set: ${JSON.stringify(badSet)}`);
    assert.equal(res.code, 'INVALID_TRAINING');
  }

  // 3. 7-dňové okno -> DATE_NOT_ALLOWED
  const tooOldKey = env.ctx.shiftDateKey(todayKey, -7);
  const oldTrain = env.post({
    token: TEST_TOKEN,
    action: 'saveTraining',
    dateKey: tooOldKey,
    session: {
      sessionId: 'old-sess',
      workoutLabel: 'Full Body A',
      sets: [{ exerciseOrder: 1, exerciseName: 'Drep', setType: 'working', setNo: 1, loadKg: 80, reps: 8 }]
    }
  });
  assert.equal(oldTrain.ok, false);
  assert.equal(oldTrain.code, 'DATE_NOT_ALLOWED');

  // 4. Uloženie tréningu s warmup + working + formula znaky v textových poliach
  const op1 = 'train_op_0000000000000001';
  const save1 = env.post({
    token: TEST_TOKEN,
    action: 'saveTraining',
    dateKey: todayKey,
    opId: op1,
    session: {
      sessionId: 'sess-fb-a-1',
      workoutLabel: 'Full Body A',
      sets: [
        {
          exerciseOrder: 1,
          exerciseName: '=Drep',
          muscleGroup: 'Nohy',
          equipment: 'Činka',
          equipmentSetting: 'Stojan 5',
          setType: 'warmup',
          setNo: 1,
          loadKg: 40,
          reps: 10,
          targetReps: '8-10',
          rir: null,
          rpe: null,
          restSec: 60,
          note: '+Rozcvička'
        },
        {
          exerciseOrder: 1,
          exerciseName: '=Drep',
          muscleGroup: 'Nohy',
          equipment: 'Činka',
          equipmentSetting: 'Stojan 5',
          setType: 'working',
          setNo: 2,
          loadKg: 80,
          reps: 8,
          targetReps: '6-8',
          rir: 2,
          rpe: 8,
          restSec: 150,
          note: 'OK'
        },
        {
          exerciseOrder: 2,
          exerciseName: 'Tlak na lavičke',
          muscleGroup: 'Hrudník',
          equipment: 'Činka',
          equipmentSetting: 'Sklon 0',
          setType: 'backoff',
          setNo: 1,
          loadKg: 50,
          reps: 10,
          targetReps: '10',
          rir: 2,
          rpe: 8,
          restSec: 90,
          note: ''
        }
      ]
    }
  });
  assert.equal(save1.ok, true);
  assert.equal(save1.data.savedSetsCount, 3);
  assert.equal(save1.data.workingSetsCount, 1);
  assert.equal(save1.data.workingVolumeKg, 640); // len 80 * 8 = 640 (nie warmup ani backoff!)
  assert.equal(save1.data.deduplicated, false);
  // Automatická synchronizácia do Data
  assert.equal(save1.data.day.training, true);
  assert.equal(save1.data.day.activity, 'Silový trening');
  assert.equal(save1.data.day.workoutLabel, 'Full Body A');

  // Formula sanitization v Sets hárku
  const setsSheet = env.sheets.get('Sets');
  const setHeaders = setsSheet._rows[0];
  const exNameCol = setHeaders.indexOf('exercise_name');
  const noteCol = setHeaders.indexOf('note');
  assert.equal(setsSheet._rows[1][exNameCol], "'=Drep");
  assert.equal(setsSheet._rows[1][noteCol], "'+Rozcvička");

  // 5. opId deduplikácia
  const dupOp = env.post({
    token: TEST_TOKEN,
    action: 'saveTraining',
    dateKey: todayKey,
    opId: op1,
    session: {
      sessionId: 'sess-fb-a-1',
      workoutLabel: 'Full Body A',
      sets: [{ exerciseOrder: 1, exerciseName: 'Drep', setType: 'working', setNo: 1, loadKg: 100, reps: 5 }]
    }
  });
  assert.equal(dupOp.ok, true);
  assert.equal(dupOp.data.deduplicated, true);
  assert.equal(setsSheet.getLastRow(), 4, '1 header + 3 original sets (no duplicate)');

  // 6. Idempotentný replace rovnakého session_id s NOVÝM opId (3 série -> 2 série)
  const replaceRes = env.post({
    token: TEST_TOKEN,
    action: 'saveTraining',
    dateKey: todayKey,
    opId: 'train_op_0000000000000002',
    session: {
      sessionId: 'sess-fb-a-1',
      workoutLabel: 'Full Body A',
      sets: [
        { exerciseOrder: 1, exerciseName: 'Drep', setType: 'working', setNo: 1, loadKg: 82.5, reps: 8 },
        { exerciseOrder: 1, exerciseName: 'Drep', setType: 'working', setNo: 2, loadKg: 82.5, reps: 8 }
      ]
    }
  });
  assert.equal(replaceRes.ok, true);
  assert.equal(replaceRes.data.deduplicated, false);
  assert.equal(replaceRes.data.savedSetsCount, 2);
  assert.equal(replaceRes.data.workingSetsCount, 2);
  assert.equal(replaceRes.data.workingVolumeKg, 1320); // 2 * 82.5 * 8
  assert.equal(setsSheet.getLastRow(), 3, '1 header + 2 replaced sets (old 3 rows deleted)');

  // 7. getTraining odzrkadlí uložené sedenie v lastByWorkout aj recentSessions
  const afterTrain = env.post({ token: TEST_TOKEN, action: 'getTraining' });
  assert.equal(afterTrain.ok, true);
  assert.equal(afterTrain.data.recentSessions.length, 1);
  assert.equal(afterTrain.data.recentSessions[0].workingSetsCount, 2);
  assert.equal(afterTrain.data.recentSessions[0].workingVolumeKg, 1320);
  assert.ok(afterTrain.data.lastByWorkout['Full Body A']);

  // 8. parseSetsRows NIKDY nealiasuje weight_kg na load_kg
  const parsedNoAlias = env.ctx.parseSetsRows(
    [
      ['2026-12-10', 's-alias', 'Full Body A', 1, 'Drep', 'working', 1, 100, 8]
    ],
    {
      date: 0,
      session_id: 1,
      workout_label: 2,
      exercise_order: 3,
      exercise_name: 4,
      set_type: 5,
      set_no: 6,
      weight_kg: 7,
      reps: 8
    },
    '2026-12-01',
    '2026-12-31',
    'Europe/Bratislava'
  );
  assert.equal(parsedNoAlias.length, 1);
  assert.equal(parsedNoAlias[0].loadKg, null, 'parseSetsRows must NOT alias weight_kg to load_kg');
});
