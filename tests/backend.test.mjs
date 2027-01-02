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

  clearContent() {
    for (let r = 0; r < this.numRows; r++) {
      const ri = this.row - 1 + r;
      if (!this.sheet._rows[ri]) continue;
      for (let c = 0; c < this.numCols; c++) {
        this.sheet._rows[ri][this.col - 1 + c] = '';
      }
    }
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

  getMaxRows() {
    return Math.max(this._rows.length, 100);
  }

  getMaxColumns() {
    return Math.max(this.getLastColumn(), 40);
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    if (typeof row === 'string') {
      const parsed = parseA1Range(row);
      return new MockRange(this, parsed.row, parsed.col, parsed.numRows, parsed.numCols);
    }
    return new MockRange(this, row, col, numRows, numCols);
  }

  clearContents() {
    this._rows = [];
    return this;
  }

  clear() {
    this._rows = [];
    this._formats = [];
    return this;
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
  settingsHistoryRows = [],
  coachSummaryRows = [],
  propsInit = {},
  includeToken = true,
  externalSpreadsheets = {}
} = {}) {
  const sheets = new Map();
  if (dataRows.length > 0) sheets.set('Data', new MockSheet('Data', dataRows));
  if (configRows.length > 0) sheets.set('Config', new MockSheet('Config', configRows));
  if (setsRows.length > 0) sheets.set('Sets', new MockSheet('Sets', setsRows));
  if (programRows.length > 0) sheets.set('Program', new MockSheet('Program', programRows));
  if (bodyMeasureRows.length > 0) sheets.set('Body_Measures', new MockSheet('Body_Measures', bodyMeasureRows));
  if (settingsHistoryRows.length > 0) sheets.set('Settings_History', new MockSheet('Settings_History', settingsHistoryRows));
  if (coachSummaryRows.length > 0) sheets.set('Coach_Summary', new MockSheet('Coach_Summary', coachSummaryRows));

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
      openById: (id) => {
        if (externalSpreadsheets && Object.prototype.hasOwnProperty.call(externalSpreadsheets, id)) {
          return externalSpreadsheets[id];
        }
        throw new Error('Access denied');
      },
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

test('v10.0.0 constants: API_VERSION, MAX_PAYLOAD_BYTES, and restaurant lunch constants', () => {
  const { ctx } = createGasEnv();
  assert.equal(ctx.API_VERSION, '10.0.0');
  assert.equal(ctx.MAX_PAYLOAD_BYTES, 65536);
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_BASE }, { low: 550, high: 750 });
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_FLAG_ADDONS.soup }, { low: 120, high: 220 });
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_FLAG_ADDONS.fried }, { low: 200, high: 350 });
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_FLAG_ADDONS.sauce_fat }, { low: 120, high: 250 });
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_FLAG_ADDONS.sweet_drink }, { low: 140, high: 220 });
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_FLAG_ADDONS.alcohol_drink }, { low: 150, high: 280 });
  assert.deepEqual({ ...ctx.RESTAURANT_LUNCH_FLAG_ADDONS.dessert_snack }, { low: 200, high: 350 });
});

test('MAX_PAYLOAD_BYTES: 20 KB payload succeeds, > 64 KB returns PAYLOAD_TOO_LARGE', () => {
  const env = createGasEnv();
  const todayKey = env.post({ token: TEST_TOKEN, action: 'get' }).data.todayKey;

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

test('resolveHeaderMap: maps all 31 Data headers including v10.2 anchor, lunch, kcal range, and activity fields', () => {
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
    'day_kind',
    'anchor_breakfast',
    'anchor_dinner',
    'lunch_source',
    'lunch_flags',
    'lunch_menu_note',
    'kcal_low',
    'kcal_high',
    'kcal_confidence',
    'activity_duration_min',
    'activity_effort',
    'activity_pain_note',
    'Moja poznámka'
  ];
  const resolved = ctx.resolveHeaderMap(headers);
  assert.equal(resolved.map.date, 0);
  assert.equal(resolved.map.carbs_g, 15);
  assert.equal(resolved.map.fat_g, 16);
  assert.equal(resolved.map.meal_codes, 17);
  assert.equal(resolved.map.note, 18);
  assert.equal(resolved.map.day_kind, 19);
  assert.equal(resolved.map.anchor_breakfast, 20);
  assert.equal(resolved.map.anchor_dinner, 21);
  assert.equal(resolved.map.lunch_source, 22);
  assert.equal(resolved.map.lunch_flags, 23);
  assert.equal(resolved.map.lunch_menu_note, 24);
  assert.equal(resolved.map.kcal_low, 25);
  assert.equal(resolved.map.kcal_high, 26);
  assert.equal(resolved.map.kcal_confidence, 27);
  assert.equal(resolved.map.activity_duration_min, 28);
  assert.equal(resolved.map.activity_effort, 29);
  assert.equal(resolved.map.activity_pain_note, 30);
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

test('validateDayPatch: validates existing + v10.2 fields (day_kind, anchors, lunch, activity)', () => {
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
    activity: 'Domáci pohyb',
    workoutLabel: '=BadLabel',
    highSaltCarbs: true,
    alcohol: false,
    menstruation: true,
    dayKind: 'maintenance',
    anchorBreakfast: 'anchor',
    anchorDinner: 'estimate',
    lunchSource: 'restaurant',
    lunchFlags: ['soup', 'fried'],
    lunchMenuNote: '=Menu dnes',
    kcalLow: 870,
    kcalHigh: 1320,
    kcalConfidence: 'low',
    activityDurationMin: 35,
    activityEffort: 3,
    activityPainNote: '+Koleno mierne'
  }, 100000);
  assert.equal(valid.ok, true);
  assert.equal(valid.patch.sleepDurationMin, 450);
  assert.equal(valid.patch.workoutLabel, "'=BadLabel");
  assert.equal(valid.patch.mealCodes, "'=O1,V2");
  assert.equal(valid.patch.note, "'+Dobrý deň");
  assert.equal(valid.patch.dayKind, 'maintenance');
  assert.equal(valid.patch.anchorBreakfast, 'anchor');
  assert.equal(valid.patch.anchorDinner, 'estimate');
  assert.equal(valid.patch.lunchSource, 'restaurant');
  assert.equal(valid.patch.lunchMenuNote, "'=Menu dnes");
  assert.equal(valid.patch.kcalLow, 870);
  assert.equal(valid.patch.kcalHigh, 1320);
  assert.equal(valid.patch.kcalConfidence, 'low');
  assert.equal(valid.patch.activityDurationMin, 35);
  assert.equal(valid.patch.activityEffort, 3);
  assert.equal(valid.patch.activityPainNote, "'+Koleno mierne");

  assert.equal(ctx.validateDayPatch({ steps: -5 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ weight: 29.9 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ sleepQuality: 6 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ restingHr: 29 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ kcal: 12001 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ carbsG: 1501 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ fatG: 501 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ activity: 'Plávanie' }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ activityDurationMin: 0 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ activityDurationMin: 601 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ activityEffort: 0 }, 100000).ok, false);
  assert.equal(ctx.validateDayPatch({ activityEffort: 6 }, 100000).ok, false);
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

test('setupTemplate() idempotency for ALL 7 sheets, Config 29 keys + col C preservation, Data 31 headers, safe token, and onOpen() menu', () => {
  const env = createGasEnv({ includeToken: false });

  const res1 = env.ctx.setupTemplate();
  assert.ok(res1 && typeof res1 === 'object');
  const rawToken = env.props.getProperty('STEPS_API_TOKEN');
  assert.ok(rawToken && rawToken.length === 48, `Expected 48-char token, got length ${rawToken ? rawToken.length : 0}`);
  assert.ok(!JSON.stringify(res1).includes(rawToken), 'setupTemplate() must NEVER return raw STEPS_API_TOKEN');

  const expectedSheets = ['Config', 'Data', 'Sets', 'Program', 'Body_Measures', 'Settings_History', 'Coach_Summary'];
  for (const shName of expectedSheets) {
    assert.equal(env.sheets.has(shName), true, `Sheet ${shName} must be created by setupTemplate()`);
  }

  const configRows = env.sheets.get('Config')._rows;
  assert.deepEqual(configRows[0].slice(0, 3), ['key', 'value', 'description']);
  assert.equal(env.sheets.get('Config').getLastRow(), 30, 'Config must have 1 header + 29 keys');

  const dataHeaders = env.sheets.get('Data')._rows[0];
  assert.equal(dataHeaders.length, 31, `Data must have 31 canonical headers, got ${dataHeaders.length}`);
  for (const col of [
    'carbs_g', 'fat_g', 'meal_codes', 'note',
    'day_kind', 'anchor_breakfast', 'anchor_dinner', 'lunch_source',
    'lunch_flags', 'lunch_menu_note', 'kcal_low', 'kcal_high',
    'kcal_confidence', 'activity_duration_min', 'activity_effort', 'activity_pain_note'
  ]) {
    assert.ok(dataHeaders.includes(col), `Data header ${col} missing`);
  }

  const setsHeaders = env.sheets.get('Sets')._rows[0];
  assert.equal(setsHeaders.length, 17);
  assert.ok(setsHeaders.includes('load_kg'));
  assert.ok(!setsHeaders.includes('weight_kg'), 'Sets must use load_kg, NEVER weight_kg');

  assert.equal(env.sheets.get('Program')._rows[0].length, 17);
  assert.equal(env.sheets.get('Body_Measures')._rows[0].length, 8);
  assert.deepEqual(env.sheets.get('Settings_History')._rows[0], ['effective_from', 'key', 'value', 'note']);
  assert.deepEqual(env.sheets.get('Coach_Summary')._rows[0], ['section', 'metric', 'value', 'context']);

  // Modify Config value + col C + Data row and re-run setupTemplate()
  env.sheets.get('Config').getRange(2, 2).setValue('Vlastný Klient');
  env.sheets.get('Config').getRange(2, 3).setValue('Moja vlastná poznámka C');
  env.sheets.get('Data').appendRow(['2026-12-10', 9500, 80.5]);

  const res2 = env.ctx.setupTemplate();
  assert.equal(env.props.getProperty('STEPS_API_TOKEN'), rawToken);
  assert.ok(!JSON.stringify(res2).includes(rawToken));
  assert.equal(env.sheets.get('Config').getRange(2, 2).getValue(), 'Vlastný Klient');
  assert.equal(env.sheets.get('Config').getRange(2, 3).getValue(), 'Moja vlastná poznámka C');
  assert.equal(env.sheets.get('Config').getLastRow(), 30);
  assert.equal(env.sheets.get('Data').getLastRow(), 2);
  assert.equal(env.sheets.get('Data').getRange(2, 2).getValue(), 9500);

  // Rotate short token
  env.props.setProperty('STEPS_API_TOKEN', 'too_short_token');
  const res3 = env.ctx.setupTemplate();
  const rotatedToken = env.props.getProperty('STEPS_API_TOKEN');
  assert.ok(rotatedToken && rotatedToken.length === 48);
  assert.notEqual(rotatedToken, 'too_short_token');
  assert.ok(!JSON.stringify(res3).includes(rotatedToken));

  // onOpen() menu includes menuRefreshCoachSummary
  env.ctx.onOpen();
  assert.equal(env.uiMenus.length, 1);
  assert.equal(env.uiMenus[0].title, 'Kroky & Deň');
  const fnNames = env.uiMenus[0].items.filter((i) => i.fnName).map((i) => i.fnName);
  assert.ok(fnNames.includes('setupTemplate'));
  assert.ok(fnNames.includes('menuGenerateReport14'));
  assert.ok(fnNames.includes('menuGenerateReport30'));
  assert.ok(fnNames.includes('menuRefreshCoachSummary'), 'onOpen menu must include menuRefreshCoachSummary');
});

test('resolveSettingsForDate: Settings_History preserves historical settings when config changes today', () => {
  const { ctx } = createGasEnv();
  const baseCfg = {
    goalKcal: 1850,
    proteinMinG: 130,
    proteinMaxG: 160,
    activityProfile: 'gym',
    dietMode: '5_2_maintenance',
    maintenanceKcal: 2400,
    adherenceMinDays14: 11,
    enabledModules: ['steps', 'weight', 'kcal', 'training']
  };
  const historyRows = [
    { effective_from: '2026-12-01', key: 'goal_kcal', value: '2100', note: 'Štart' },
    { effective_from: '2026-12-01', key: 'protein_min_g', value: '95', note: 'Štart' },
    { effective_from: '2026-12-01', key: 'activity_profile', value: 'steps_only', note: 'Štart' },
    { effective_from: '2026-12-01', key: 'diet_mode', value: 'flat', note: 'Štart' },
    { effective_from: '2026-12-15', key: 'goal_kcal', value: '1950', note: 'Úprava' },
    { effective_from: '2026-12-15', key: 'activity_profile', value: 'home_light', note: 'Úprava' }
  ];

  const dec10 = ctx.resolveSettingsForDate('2026-12-10', baseCfg, historyRows);
  assert.equal(dec10.goalKcal, 2100);
  assert.equal(dec10.proteinMinG, 95);
  assert.equal(dec10.activityProfile, 'steps_only');
  assert.equal(dec10.dietMode, 'flat');

  const dec20 = ctx.resolveSettingsForDate('2026-12-20', baseCfg, historyRows);
  assert.equal(dec20.goalKcal, 1950);
  assert.equal(dec20.proteinMinG, 95);
  assert.equal(dec20.activityProfile, 'home_light');
  assert.equal(dec20.dietMode, 'flat');

  // Before any history entry -> falls back to baseCfg
  const nov20 = ctx.resolveSettingsForDate('2026-11-20', baseCfg, historyRows);
  assert.equal(nov20.goalKcal, 1850);
  assert.equal(nov20.proteinMinG, 130);
  assert.equal(nov20.activityProfile, 'gym');
  assert.equal(nov20.dietMode, '5_2_maintenance');
});

test('estimateRestaurantLunchRange: base + all 6 flags + 75th percentile conservativeKcal + low confidence', () => {
  const { ctx } = createGasEnv();

  const baseOnly = ctx.estimateRestaurantLunchRange([], false);
  assert.equal(baseOnly.low, 550);
  assert.equal(baseOnly.high, 750);
  assert.equal(baseOnly.conservativeKcal, 700); // 550 + 200 * 0.75 = 700
  assert.equal(baseOnly.confidence, 'low');
  assert.equal(baseOnly.hasMenuNote, false);
  assert.equal(baseOnly.isRoughEstimate, true);

  const allFlags = ctx.estimateRestaurantLunchRange(
    ['soup', 'fried', 'sauce_fat', 'sweet_drink', 'alcohol_drink', 'dessert_snack'],
    true
  );
  // low: 550 + 120 + 200 + 120 + 140 + 150 + 200 = 1480
  // high: 750 + 220 + 350 + 250 + 220 + 280 + 350 = 2420
  // conservative: Math.round(1480 + (2420 - 1480) * 0.75) = 1480 + 705 = 2185
  assert.equal(allFlags.low, 1480);
  assert.equal(allFlags.high, 2420);
  assert.equal(allFlags.conservativeKcal, Math.round(1480 + (2420 - 1480) * 0.75));
  assert.equal(allFlags.confidence, 'low');
  assert.equal(allFlags.hasMenuNote, true);
  assert.equal(allFlags.isRoughEstimate, true);

  // Deduplicates flags and ignores unknown flags
  const dedup = ctx.estimateRestaurantLunchRange(['soup', 'soup', 'unknown_flag'], false);
  assert.equal(dedup.low, 670);
  assert.equal(dedup.high, 970);
  assert.equal(dedup.conservativeKcal, Math.round(670 + (970 - 670) * 0.75));
});

test('setDay with hybrid_anchors + lunchSource: restaurant auto-fills kcalLow, kcalHigh, kcalConfidence, and kcal', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['meal_structure', 'hybrid_anchors', 'Štruktúra jedál'],
      ['restaurant_lunch_mode', 'regular', 'Reštauračné obedy']
    ]
  });
  const todayKey = env.post({ token: TEST_TOKEN, action: 'get' }).data.todayKey;

  // Both anchors === 'anchor' -> kcalConfidence = 'mixed'
  const resMixed = env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: todayKey,
    opId: 'rest_mixed_000000000001',
    day: {
      anchorBreakfast: 'anchor',
      anchorDinner: 'anchor',
      lunchSource: 'restaurant',
      lunchFlags: ['soup', 'fried'],
      lunchMenuNote: 'Denné menu'
    }
  });
  assert.equal(resMixed.ok, true);
  // soup (120..220) + fried (200..350) + base (550..750) = 870..1320
  const expectedLow = 870;
  const expectedHigh = 1320;
  const expectedCons = Math.round(expectedLow + (expectedHigh - expectedLow) * 0.75);
  assert.equal(resMixed.data.day.kcalLow, expectedLow);
  assert.equal(resMixed.data.day.kcalHigh, expectedHigh);
  assert.equal(resMixed.data.day.kcalConfidence, 'mixed');
  assert.equal(resMixed.data.day.kcal, expectedCons);

  // One anchor missing/estimate -> kcalConfidence = 'low'
  const yKey = env.ctx.shiftDateKey(todayKey, -1);
  const resLow = env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: yKey,
    opId: 'rest_low_00000000000002',
    day: {
      anchorBreakfast: 'estimate',
      anchorDinner: 'anchor',
      lunchSource: 'restaurant',
      lunchFlags: ['sauce_fat']
    }
  });
  assert.equal(resLow.ok, true);
  assert.equal(resLow.data.day.kcalLow, 670);
  assert.equal(resLow.data.day.kcalHigh, 1000);
  assert.equal(resLow.data.day.kcalConfidence, 'low');
  assert.equal(resLow.data.day.kcal, Math.round(670 + (1000 - 670) * 0.75));

  // Switching lunchSource back from 'restaurant' to 'home_anchor' clears lunch metadata & range,
  // recomputes kcalConfidence to 'high' (both anchors === 'anchor'), and keeps existing kcal intact.
  const resHome = env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: todayKey,
    opId: 'rest_home_00000000000003',
    day: {
      lunchSource: 'home_anchor'
    }
  });
  assert.equal(resHome.ok, true);
  assert.equal(resHome.data.day.kcalLow, null);
  assert.equal(resHome.data.day.kcalHigh, null);
  assert.deepEqual(Array.from(resHome.data.day.lunchFlags), []);
  assert.equal(resHome.data.day.lunchMenuNote, null);
  assert.equal(resHome.data.day.kcalConfidence, 'high');
  assert.equal(resHome.data.day.kcal, expectedCons);
});

test('saveActivity: validates home_light/other_sport, opId dedup, 7-day window, sanitizes painNote, and NEVER writes to Sets', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['activity_profile', 'home_light', 'Profil']
    ]
  });
  const todayKey = env.post({ token: TEST_TOKEN, action: 'get' }).data.todayKey;

  // Invalid cases -> INVALID_ACTIVITY
  for (const bad of [
    { activityType: 'Silový trening', durationMin: 30, effort: 3 },
    { activityType: 'Domáci pohyb', durationMin: 0, effort: 3 },
    { activityType: 'Domáci pohyb', durationMin: 601, effort: 3 },
    { activityType: 'Iný šport', durationMin: 45, effort: 0 },
    { activityType: 'Iný šport', durationMin: 45, effort: 6 },
    { activityType: 'Kardio', durationMin: 30.5, effort: 3 }
  ]) {
    const res = env.post({
      token: TEST_TOKEN,
      action: 'saveActivity',
      dateKey: todayKey,
      activity: bad
    });
    assert.equal(res.ok, false, `Expected failure for ${JSON.stringify(bad)}`);
    assert.equal(res.code, 'INVALID_ACTIVITY');
  }

  // Outside 7-day window
  const tooOldKey = env.ctx.shiftDateKey(todayKey, -7);
  const oldAct = env.post({
    token: TEST_TOKEN,
    action: 'saveActivity',
    dateKey: tooOldKey,
    activity: { activityType: 'Domáci pohyb', durationMin: 25, effort: 3 }
  });
  assert.equal(oldAct.ok, false);
  assert.equal(oldAct.code, 'DATE_NOT_ALLOWED');

  // Valid saveActivity
  const opId = 'act_op_0000000000000001';
  const saved = env.post({
    token: TEST_TOKEN,
    action: 'saveActivity',
    dateKey: todayKey,
    opId,
    activity: {
      activityType: 'Domáci pohyb',
      durationMin: 35,
      effort: 3,
      painNote: '=Mierne rameno'
    }
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.data.deduplicated, false);
  assert.equal(saved.data.day.training, true);
  assert.equal(saved.data.day.activity, 'Domáci pohyb');
  assert.equal(saved.data.day.activityDurationMin, 35);
  assert.equal(saved.data.day.activityEffort, 3);
  assert.equal(saved.data.day.activityPainNote, "'=Mierne rameno");

  // MUST NOT create/write to Sets
  const setsSheet = env.sheets.get('Sets');
  assert.ok(!setsSheet || setsSheet.getLastRow() <= 1, 'saveActivity must NEVER write rows to Sets');

  // opId dedup
  const dup = env.post({
    token: TEST_TOKEN,
    action: 'saveActivity',
    dateKey: todayKey,
    opId,
    activity: {
      activityType: 'Iný šport',
      durationMin: 60,
      effort: 5
    }
  });
  assert.equal(dup.ok, true);
  assert.equal(dup.data.deduplicated, true);
  assert.equal(dup.data.day.activity, 'Domáci pohyb');
});

test('refreshCoachSummary: creates/refreshes Coach_Summary sheet with section | metric | value | context', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['client_label', 'Test Summary', 'Klient'],
      ['activity_profile', 'steps_only', 'Profil'],
      ['diet_mode', '5_2_maintenance', 'Diéta'],
      ['goal_kcal', 2000, 'Cieľ'],
      ['maintenance_kcal', 2400, 'Údržba']
    ]
  });
  const todayKey = env.post({ token: TEST_TOKEN, action: 'get' }).data.todayKey;
  env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: todayKey,
    opId: 'sum_seed_00000000000001',
    day: { steps: 9200, weight: 80.2, kcal: 1980, proteinG: 110, dayKind: 'deficit' }
  });

  const res = env.post({ token: TEST_TOKEN, action: 'refreshCoachSummary', days: 14 });
  assert.equal(res.ok, true);
  assert.ok(res.data.summary && typeof res.data.summary === 'object');
  assert.ok(res.data.rowsWritten > 0);
  assert.ok(typeof res.data.updatedAt === 'string' && res.data.updatedAt.length > 0);

  const summarySheet = env.sheets.get('Coach_Summary');
  assert.ok(summarySheet, 'Coach_Summary sheet must exist');
  assert.deepEqual(summarySheet._rows[0], ['section', 'metric', 'value', 'context']);
  assert.equal(summarySheet.getLastRow(), res.data.rowsWritten + 1);
  // Config remains untouched
  assert.equal(env.sheets.get('Config').getRange(2, 3).getValue(), 'Klient');
});

test('Legacy v9 sheet compatibility: missing new columns/sheets and empty numeric cells parse as null, NOT 0', () => {
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bratislava',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  // Legacy Data with only 12 v9 columns, NO Settings_History, NO Coach_Summary
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['client_label', 'Legacy v9', 'Starý klient'],
      ['goal_steps', 8000, 'Cieľ']
    ],
    dataRows: [
      ['date', 'steps', 'weight_kg', 'sleep_duration_min', 'sleep_quality', 'training_done', 'activity_type', 'workout_label', 'kcal', 'high_salt_carbs', 'alcohol', 'navel_cm'],
      [todayKey, 7500, '', '', '', false, 'Relax', '', '', false, false, '']
    ]
  });

  const getRes = env.post({ token: TEST_TOKEN, action: 'get' });
  assert.equal(getRes.ok, true);
  assert.equal(getRes.data.activityProfile, 'steps_only');
  assert.equal(getRes.data.dietMode, 'flat');
  assert.equal(getRes.data.mealStructure, 'hybrid_anchors');
  assert.equal(getRes.data.adherenceMinDays14, 11);

  const day = getRes.data.days[todayKey];
  assert.equal(day.steps, 7500);
  assert.equal(day.weight, null, 'Empty weight_kg must parse as null, NOT 0');
  assert.equal(day.kcal, null, 'Empty kcal must parse as null, NOT 0');
  assert.equal(day.sleepDurationMin, null, 'Empty sleep_duration_min must parse as null, NOT 0');
  assert.equal(day.navelCm, null, 'Empty navel_cm must parse as null, NOT 0');
  assert.equal(day.kcalLow, null);
  assert.equal(day.kcalHigh, null);
  assert.equal(day.activityDurationMin, null);
  assert.equal(day.activityEffort, null);

  // Report still succeeds without Settings_History or Coach_Summary
  const rep = env.post({ token: TEST_TOKEN, action: 'report', days: 14 });
  assert.equal(rep.ok, true);
  assert.ok(rep.data.html.includes('<!DOCTYPE html>'));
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

test('doPost end-to-end: v10.2 Config fields, Data extra cols, Body_Measures tolerance, opId dedup, 7-day window, and report summary', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['client_label', 'Ukážka Test', 'Popis klienta'],
      ['coach_tone', 'analyticky', 'Tón komunikácie'],
      ['goal_type', 'redukcia', 'Typ cieľa'],
      ['activity_profile', 'gym', 'Profil aktivity'],
      ['diet_mode', '5_2_maintenance', 'Režim stravy'],
      ['meal_structure', 'hybrid_anchors', 'Štruktúra jedál'],
      ['maintenance_kcal', 2500, 'Údržbové kcal'],
      ['protein_min_g', 130, 'Bielkoviny min'],
      ['protein_max_g', 165, 'Bielkoviny max'],
      ['restaurant_lunch_mode', 'regular', 'Reštauračné obedy'],
      ['restaurant_lunch_per_week', 3, 'Počet reštauračných obedov'],
      ['adherence_min_days_14', 11, 'Brána 11/14'],
      ['whey_available', true, 'Dostupnosť whey'],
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

  const getRes = env.post({ token: TEST_TOKEN, action: 'get' });
  assert.equal(getRes.ok, true);
  assert.equal(getRes.data.version, '10.0.0');
  assert.equal(getRes.data.clientLabel, 'Ukážka Test');
  assert.equal(getRes.data.coachTone, 'analyticky');
  assert.equal(getRes.data.goalType, 'redukcia');
  assert.equal(getRes.data.activityProfile, 'gym');
  assert.equal(getRes.data.dietMode, '5_2_maintenance');
  assert.equal(getRes.data.mealStructure, 'hybrid_anchors');
  assert.equal(getRes.data.maintenanceKcal, 2500);
  assert.equal(getRes.data.proteinMinG, 130);
  assert.equal(getRes.data.proteinMaxG, 165);
  assert.equal(getRes.data.restaurantLunchMode, 'regular');
  assert.equal(getRes.data.restaurantLunchPerWeek, 3);
  assert.equal(getRes.data.adherenceMinDays14, 11);
  assert.equal(getRes.data.wheyAvailable, true);
  assert.equal(getRes.data.plannedWorkoutsPerWeek, 4);
  assert.equal(getRes.data.trainingSplit, 'Upper/Lower');
  assert.deepEqual(Array.from(getRes.data.workoutLabels), ['Upper A', 'Lower A', 'Upper B', 'Lower B']);
  assert.equal(env.sheets.get('Config').getRange(2, 3).getValue(), 'Popis klienta');

  const todayKey = getRes.data.todayKey;

  const opAdd = '0123456789abcdef01234567';
  const add1 = env.post({ token: TEST_TOKEN, action: 'add', dateKey: todayKey, delta: 1500, opId: opAdd });
  assert.equal(add1.ok, true);
  assert.equal(add1.data.day.steps, 1500);
  assert.equal(add1.data.deduplicated, false);

  const add2 = env.post({ token: TEST_TOKEN, action: 'add', dateKey: todayKey, delta: 1500, opId: opAdd });
  assert.equal(add2.ok, true);
  assert.equal(add2.data.day.steps, 1500);
  assert.equal(add2.data.deduplicated, true);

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

  const tooOldKey = env.ctx.shiftDateKey(todayKey, -7);
  assert.equal(env.post({ token: TEST_TOKEN, action: 'add', dateKey: tooOldKey, delta: 100 }).code, 'DATE_NOT_ALLOWED');
  const futureKey = env.ctx.shiftDateKey(todayKey, 1);
  assert.equal(env.post({ token: TEST_TOKEN, action: 'add', dateKey: futureKey, delta: 100 }).code, 'DATE_NOT_ALLOWED');

  assert.equal(env.post({ token: TEST_TOKEN, action: 'report', days: 7 }).code, 'INVALID_RANGE');

  const rep14 = env.post({ token: TEST_TOKEN, action: 'report', days: 14 });
  assert.equal(rep14.ok, true);
  assert.equal(rep14.data.periodDays, 14);
  assert.ok(Array.isArray(rep14.data.dailyRows) && rep14.data.dailyRows.length === 14, 'report must return 14 read-only dailyRows');
  const firstDaily = rep14.data.dailyRows[0];
  for (const k of ['dateKey', 'weight', 'steps', 'kcal', 'training', 'workoutLabel', 'activity', 'sleepDurationMin', 'restingHr', 'navelCm', 'note']) {
    assert.ok(k in firstDaily, `report.dailyRows item missing ${k}`);
  }
  assert.equal('movingAvg' in firstDaily || 'movingAvg7' in firstDaily, false, 'dailyRows must NOT include derived moving-average fields');
  assert.ok(rep14.data.html.includes('<!DOCTYPE html>'));
  assert.ok(!rep14.data.html.includes(TEST_TOKEN));
  for (const field of [
    'strengthSessionsCount',
    'workingSetsCount',
    'workingVolumeLoadKg',
    'plannedWorkoutsPerWeek',
    'coachSummary',
    'inRegimeDays14',
    'adherenceMinDays14',
    'calibrationAllowed',
    'deficitDaysOk',
    'maintenanceDaysOk',
    'weekendDaysOk',
    'overMaintenanceDays14',
    'restaurantLunchCount14',
    'restaurantLunchAvgKcal',
    'lowConfidenceDays14',
    'mixedConfidenceDays14',
    'homeAnchorsRatio',
    'suspectedLunchUnderestimation',
    'avgProteinG',
    'proteinMinG',
    'proteinMaxG',
    'proteinStatus',
    'activityProfile',
    'activitySessionsCount',
    'activityTotalMin',
    'activityAvgEffort'
  ]) {
    assert.ok(field in rep14.data.summary, `report.summary missing ${field}`);
  }
});

test('getTraining & saveTraining: validation, sanitization, opId dedup, idempotent session replace, Data sync, and no weight_kg->load_kg alias', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['activity_profile', 'gym', 'Profil'],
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

  const initTrain = env.post({ token: TEST_TOKEN, action: 'getTraining' });
  assert.equal(initTrain.ok, true);
  assert.equal(initTrain.data.program['Full Body A'][0].exerciseName, 'Drep');
  assert.equal(initTrain.data.program['Full Body A'][1].exerciseName, 'Tlak na lavičke');

  const todayKey = initTrain.data.todayKey;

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
    assert.equal(res.ok, false);
    assert.equal(res.code, 'INVALID_TRAINING');
  }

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
  assert.equal(oldTrain.code, 'DATE_NOT_ALLOWED');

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
        { exerciseOrder: 1, exerciseName: '=Drep', muscleGroup: 'Nohy', equipment: 'Činka', equipmentSetting: 'Stojan 5', setType: 'warmup', setNo: 1, loadKg: 40, reps: 10, targetReps: '8-10', rir: null, rpe: null, restSec: 60, note: '+Rozcvička' },
        { exerciseOrder: 1, exerciseName: '=Drep', muscleGroup: 'Nohy', equipment: 'Činka', equipmentSetting: 'Stojan 5', setType: 'working', setNo: 2, loadKg: 80, reps: 8, targetReps: '6-8', rir: 2, rpe: 8, restSec: 150, note: 'OK' },
        { exerciseOrder: 2, exerciseName: 'Tlak na lavičke', muscleGroup: 'Hrudník', equipment: 'Činka', equipmentSetting: 'Sklon 0', setType: 'backoff', setNo: 1, loadKg: 50, reps: 10, targetReps: '10', rir: 2, rpe: 8, restSec: 90, note: '' }
      ]
    }
  });
  assert.equal(save1.ok, true);
  assert.equal(save1.data.savedSetsCount, 3);
  assert.equal(save1.data.workingSetsCount, 1);
  assert.equal(save1.data.workingVolumeKg, 640);
  assert.equal(save1.data.day.training, true);
  assert.equal(save1.data.day.activity, 'Silový trening');
  assert.equal(save1.data.day.workoutLabel, 'Full Body A');

  const setsSheet = env.sheets.get('Sets');
  const setHeaders = setsSheet._rows[0];
  assert.equal(setsSheet._rows[1][setHeaders.indexOf('exercise_name')], "'=Drep");
  assert.equal(setsSheet._rows[1][setHeaders.indexOf('note')], "'+Rozcvička");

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
  assert.equal(dupOp.data.deduplicated, true);
  assert.equal(setsSheet.getLastRow(), 4);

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
  assert.equal(replaceRes.data.savedSetsCount, 2);
  assert.equal(replaceRes.data.workingSetsCount, 2);
  assert.equal(replaceRes.data.workingVolumeKg, 1320);
  assert.equal(setsSheet.getLastRow(), 3);

  const parsedNoAlias = env.ctx.parseSetsRows(
    [['2026-12-10', 's-alias', 'Full Body A', 1, 'Drep', 'working', 1, 100, 8]],
    { date: 0, session_id: 1, workout_label: 2, exercise_order: 3, exercise_name: 4, set_type: 5, set_no: 6, weight_kg: 7, reps: 8 },
    '2026-12-01',
    '2026-12-31',
    'Europe/Bratislava'
  );
  assert.equal(parsedNoAlias.length, 1);
  assert.equal(parsedNoAlias[0].loadKg, null, 'parseSetsRows must NOT alias weight_kg to load_kg');

  // Per-type setNo numbering and session ordering: warmup(1), working(1), working(2)
  const perTypeSave = env.post({
    token: TEST_TOKEN,
    action: 'saveTraining',
    dateKey: todayKey,
    opId: 'train_op_0000000000000003',
    session: {
      sessionId: 'sess-per-type',
      workoutLabel: 'Full Body A',
      sets: [
        { exerciseOrder: 1, exerciseName: 'Drep', setType: 'working', loadKg: 80, reps: 8 },
        { exerciseOrder: 1, exerciseName: 'Drep', setType: 'warmup', loadKg: 40, reps: 10 },
        { exerciseOrder: 1, exerciseName: 'Drep', setType: 'working', loadKg: 85, reps: 6 }
      ]
    }
  });
  assert.equal(perTypeSave.ok, true);
  assert.equal(perTypeSave.data.savedSetsCount, 3);
  const trAfter = env.post({ token: TEST_TOKEN, action: 'getTraining', historyDays: 45 });
  const perTypeSess = trAfter.data.recentSessions.find((s) => s.sessionId === 'sess-per-type');
  assert.ok(perTypeSess, 'Expected sess-per-type in recentSessions');
  const orderPairs = perTypeSess.exercises[0].sets.map((s) => [s.setType, s.setNo]);
  assert.deepEqual(orderPairs, [['warmup', 1], ['working', 1], ['working', 2]]);
});

test('setConfig: updates allowed client keys, preserves col C and 29 Config rows, ignores technical keys, logs Settings_History, and toggles configPopulated', () => {
  const env = createGasEnv({ includeToken: false });
  env.ctx.setupTemplate();
  const rawToken = env.props.getProperty('STEPS_API_TOKEN');

  // Fresh template config must report configPopulated === false
  const initialGet = env.post({ token: rawToken, action: 'get' });
  assert.equal(initialGet.ok, true);
  assert.equal(initialGet.data.configPopulated, false);

  // Preserve custom column C description before setConfig
  const cfgSheet = env.sheets.get('Config');
  cfgSheet.getRange(2, 3).setValue('Vlastný popis C nedotknutý');

  const opId = 'cfg_op_0000000000000001';
  const res = env.post({
    token: rawToken,
    action: 'setConfig',
    opId,
    config: {
      client_label: 'Alex',
      goal: 'redukcia',
      start_weight_kg: 86.5,
      target_weight_kg: 78.0,
      height_cm: 181,
      birth_year: 1991,
      sex: 'male',
      steps: 9500,
      max_steps: 120000,
      goal_kcal: 2050,
      maintenance_kcal: 2550,
      goal_protein_g: 200,
      protein_min_g: 180,
      protein_max_g: 220,
      enabled_modules: ['steps', 'weight', 'kcal', 'protein_g'],
      moduleOrder: ['kcal', 'protein_g', 'steps', 'weight'],
      meal_structure: 'batch_exact',
      diet_mode: '5_2_maintenance',
      activity_profile: 'gym',
      restaurant_lunch_mode: 'occasional',
      restaurant_lunch_per_week: 2,
      adherence_min_days_14: 12,
      whey_available: true,
      planned_workouts_per_week: 4,
      training_split: 'Upper/Lower',
      workout_labels: 'Upper A, Lower A, Upper B, Lower B',
      coach_tone: 'analyticky',
      report_folder_id: 'DriveFolderDemo12345',
      report_email: 'client@example.invalid',
      // Forbidden technical keys that MUST be ignored
      token: 'hijacked_token_000000000000000000000000',
      STEPS_API_TOKEN: 'hijacked_secret',
      schema_version: '999',
      cycle_start: '2020-01-01',
      timezone: 'UTC'
    }
  });

  assert.equal(res.ok, true);
  assert.equal(res.data.deduplicated, false);
  assert.equal(res.data.configPopulated, true);
  assert.equal(res.data.clientLabel, 'Alex');
  assert.equal(res.data.goalType, 'redukcia');
  assert.equal(res.data.startWeightKg, 86.5);
  assert.equal(res.data.targetWeightKg, 78);
  assert.equal(res.data.heightCm, 181);
  assert.equal(res.data.birthYear, 1991);
  assert.equal(res.data.sex, 'male');
  assert.equal(res.data.goal, 9500);
  assert.equal(res.data.maxSteps, 120000);
  assert.equal(res.data.goals.kcal, 2050);
  assert.equal(res.data.maintenanceKcal, 2550);
  assert.equal(res.data.goals.proteinG, 200);
  assert.equal(res.data.proteinMinG, 180);
  assert.equal(res.data.proteinMaxG, 220);
  assert.deepEqual(Array.from(res.data.enabledModules), ['steps', 'weight', 'kcal', 'protein_g']);
  assert.equal(res.data.moduleOrder[0], 'kcal');
  assert.equal(res.data.mealStructure, 'batch_exact');
  assert.equal(res.data.dietMode, '5_2_maintenance');
  assert.equal(res.data.activityProfile, 'gym');
  assert.equal(res.data.restaurantLunchMode, 'occasional');
  assert.equal(res.data.restaurantLunchPerWeek, 2);
  assert.equal(res.data.adherenceMinDays14, 12);
  assert.equal(res.data.wheyAvailable, true);
  assert.equal(res.data.plannedWorkoutsPerWeek, 4);
  assert.equal(res.data.trainingSplit, 'Upper/Lower');
  assert.deepEqual(Array.from(res.data.workoutLabels), ['Upper A', 'Lower A', 'Upper B', 'Lower B']);
  assert.equal(res.data.coachTone, 'analyticky');
  assert.equal(res.data.reportFolderId, 'DriveFolderDemo12345');
  assert.equal(res.data.reportEmail, 'client@example.invalid');
  assert.ok(res.data.ignoredKeys.includes('token'));
  assert.ok(res.data.ignoredKeys.includes('schema_version'));
  assert.ok(res.data.ignoredKeys.includes('cycle_start'));
  assert.ok(res.data.ignoredKeys.includes('timezone'));

  // Technical fields & col C & 29-row Config structure remain completely intact
  assert.equal(env.props.getProperty('STEPS_API_TOKEN'), rawToken);
  assert.equal(cfgSheet.getLastRow(), 30, 'Config must stay strictly 1 header + 29 keys');
  assert.equal(cfgSheet.getRange(2, 3).getValue(), 'Vlastný popis C nedotknutý');

  const afterGet = env.post({ token: rawToken, action: 'get' });
  assert.equal(afterGet.ok, true);
  assert.equal(afterGet.data.configPopulated, true);
  assert.equal(afterGet.data.timezone, 'Europe/Bratislava');
  assert.equal(afterGet.data.maxSteps, 120000);
  assert.equal(afterGet.data.goals.proteinG, 200);
  assert.equal(afterGet.data.sex, 'male');
  assert.equal(afterGet.data.birthYear, 1991);
  assert.equal(afterGet.data.reportFolderId, 'DriveFolderDemo12345');
  assert.equal(afterGet.data.reportEmail, 'client@example.invalid');
  assert.equal(afterGet.data.moduleOrder[0], 'kcal');

  // Action alias compatibility (saveConfig / updateConfig / setProfile) never returns UNKNOWN_ACTION
  const aliasRes = env.post({
    token: rawToken,
    action: 'saveConfig',
    config: { sex: '', goal_protein_g: 200 }
  });
  assert.equal(aliasRes.ok, true);
  assert.equal(aliasRes.data.sex, '');
  assert.equal(aliasRes.data.goals.proteinG, 200);

  // Settings_History records changed historical keys with effective_from
  const histSheet = env.sheets.get('Settings_History');
  assert.ok(histSheet.getLastRow() >= 2, 'Settings_History must record profile changes');

  // opId deduplication
  const dup = env.post({
    token: rawToken,
    action: 'setConfig',
    opId,
    config: { goal_steps: 5000 }
  });
  assert.equal(dup.ok, true);
  assert.equal(dup.data.deduplicated, true);
  assert.equal(dup.data.goal, 9500);
});

test('Data.note: auto-appends missing note column without shifting existing headers, supports 400 chars, clears empty, and preserves all other day fields', () => {
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bratislava',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  const legacyHeaders = [
    'date', 'steps', 'weight_kg', 'sleep_duration_min', 'sleep_quality',
    'training_done', 'activity_type', 'workout_label', 'kcal', 'navel_cm'
  ];
  const env = createGasEnv({
    dataRows: [
      legacyHeaders.slice(),
      [todayKey, 9100, 81.2, 465, 4, true, 'Silový trening', 'Full Body A', 2150, 84.5]
    ]
  });

  // 1. Writing note on legacy Data appends 'note' at the END without shifting existing columns
  const longNote = 'Dobrý tréning, energia stabilná. ' + 'x'.repeat(420);
  const saveRes = env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: todayKey,
    day: { note: longNote }
  });
  assert.equal(saveRes.ok, true);

  const dataSheet = env.sheets.get('Data');
  const headerRow = dataSheet._rows[0];
  assert.deepEqual(headerRow.slice(0, legacyHeaders.length), legacyHeaders, 'Existing headers must NOT shift');
  assert.equal(headerRow[legacyHeaders.length], 'note', 'Missing note column must be appended at the end');

  // Verify saved note capped at 400 chars and ALL other metrics preserved verbatim
  assert.equal(saveRes.data.day.note.length, 400);
  assert.equal(saveRes.data.day.steps, 9100);
  assert.equal(saveRes.data.day.weight, 81.2);
  assert.equal(saveRes.data.day.sleepDurationMin, 465);
  assert.equal(saveRes.data.day.sleepQuality, 4);
  assert.equal(saveRes.data.day.training, true);
  assert.equal(saveRes.data.day.kcal, 2150);
  assert.equal(saveRes.data.day.navelCm, 84.5);

  // 2. Empty/whitespace note clears note to null without blocking or touching other fields
  const clearRes = env.post({
    token: TEST_TOKEN,
    action: 'setDay',
    dateKey: todayKey,
    day: { note: '   ' }
  });
  assert.equal(clearRes.ok, true);
  assert.equal(clearRes.data.day.note, null);
  assert.equal(clearRes.data.day.steps, 9100);
  assert.equal(clearRes.data.day.weight, 81.2);
  assert.equal(clearRes.data.day.kcal, 2150);
  assert.equal(clearRes.data.day.navelCm, 84.5);

  // 3. setupTemplate() is idempotent and does not duplicate 'note'
  const headerCountBefore = dataSheet._rows[0].length;
  env.ctx.setupTemplate();
  assert.equal(dataSheet._rows[0].length, headerCountBefore);
  assert.equal(dataSheet._rows[0].filter((h) => h === 'note').length, 1);
});

test('custom food routes (getFoods / submitFood) write directly from row 78, preserve col H formula, validate velkost_balenia/status, and emit non-blocking macroWarning', () => {
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bratislava',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
  const foodDbId = 'FoodDbTestSheetId_1234567890abcdef';
  const missingDbId = 'MissingFoodDbId_1234567890abcdef';
  const headers18 = [
    'kategoria', 'potravina', 'bielkoviny', 'sacharidy', 'tuky', 'kcal',
    'velkost_balenia', 'kcal_balenie', 'status', 'jednotka', 'rola',
    'zero_waste_pravidlo', 'obchod', 'poznamka', 'food_id', 'submitted_at',
    'submitted_by', 'source'
  ];

  // Realistic 18-col Potraviny sheet: rows 2..77 populated (row 77 has blank food_id for legacy backfill test), rows 78..201 empty col B with col H formula
  const buildRealisticRows = () => {
    const rows = [headers18.slice()];
    for (let r = 2; r <= 77; r++) {
      const isLegacy = r === 77;
      rows.push([
        'Zaklad', isLegacy ? 'Stará potravina bez ID' : `Existujuca potravina ${r}`, 10, 20, 5, 165,
        200, `=IF(G${r}="","",F${r}*G${r}/100)`, 'ok', '100g', 'zaklad',
        'cele_balenie', 'Lidl', '', isLegacy ? '' : `fd_seed_${r}`, '2026-12-01 10:00', 'Klient', 'seed'
      ]);
    }
    for (let r = 78; r <= 201; r++) {
      rows.push([
        '', '', '', '', '', '',
        '', `=IF(G${r}="","",F${r}*G${r}/100)`, '', '', '',
        '', '', '', '', '', '', ''
      ]);
    }
    return rows;
  };

  const createExternalFoodDb = (initialRows = buildRealisticRows()) => {
    const extSheets = new Map();
    if (initialRows) extSheets.set('Potraviny', new MockSheet('Potraviny', initialRows));
    return {
      _sheets: extSheets,
      getSheetByName: (name) => extSheets.get(name) || null,
      getSheets: () => Array.from(extSheets.values()),
      insertSheet: (name) => {
        const sh = new MockSheet(name, []);
        extSheets.set(name, sh);
        return sh;
      }
    };
  };

  // 1. Missing FOOD_DB_SPREADSHEET_ID -> FOOD_DB_NOT_CONFIGURED (never falls back to Data)
  const envNoDb = createGasEnv({
    dataRows: [
      ['date', 'steps', 'weight_kg', 'kcal'],
      [todayKey, 8000, 80.5, 2000]
    ]
  });
  const noDbGet = envNoDb.post({ token: TEST_TOKEN, action: 'getFoods' });
  assert.equal(noDbGet.ok, false);
  assert.equal(noDbGet.code, 'FOOD_DB_NOT_CONFIGURED');

  const noDbSubmit = envNoDb.post({
    token: TEST_TOKEN,
    action: 'submitFood',
    opId: 'aaaa1111bbbb2222cccc3333',
    food: { name: 'Tvaroh', jednotka: '100g' }
  });
  assert.equal(noDbSubmit.ok, false);
  assert.equal(noDbSubmit.code, 'FOOD_DB_NOT_CONFIGURED');
  assert.equal(envNoDb.sheets.get('Potraviny'), undefined, 'Must NOT create Potraviny in tracker spreadsheet');
  assert.equal(envNoDb.sheets.get('Data')._rows.length, 2, 'Tracker Data must stay untouched');

  // 2. Invalid format and unreachable external spreadsheet ID -> INVALID_FOOD_DB_ID / FOOD_DB_ACCESS_DENIED (no ID leak)
  const envBadId = createGasEnv({ propsInit: { FOOD_DB_SPREADSHEET_ID: 'bad' } });
  const badIdRes = envBadId.post({ token: TEST_TOKEN, action: 'getFoods' });
  assert.equal(badIdRes.ok, false);
  assert.equal(badIdRes.code, 'INVALID_FOOD_DB_ID');

  const envDenied = createGasEnv({
    propsInit: { FOOD_DB_SPREADSHEET_ID: missingDbId },
    externalSpreadsheets: {}
  });
  const deniedRes = envDenied.post({ token: TEST_TOKEN, action: 'getFoods' });
  assert.equal(deniedRes.ok, false);
  assert.equal(deniedRes.code, 'FOOD_DB_ACCESS_DENIED');
  assert.ok(!String(deniedRes.error).includes(missingDbId), 'Error must not leak spreadsheet ID');

  // 3. Valid external food DB setup (getLastRow() === 201 due to col H formulas)
  const foodDb = createExternalFoodDb();
  const potSheet = foodDb.getSheetByName('Potraviny');
  assert.equal(potSheet.getLastRow(), 201, 'Pre-formatted sheet must simulate lastRow === 201');

  const env = createGasEnv({
    dataRows: [
      ['date', 'steps', 'weight_kg', 'kcal'],
      [todayKey, 8500, 80.2, 2100]
    ],
    coachSummaryRows: [
      ['section', 'metric', 'value', 'context'],
      ['summary', 'kcal_avg', '2100', 'baseline']
    ],
    propsInit: { FOOD_DB_SPREADSHEET_ID: foodDbId },
    externalSpreadsheets: { [foodDbId]: foodDb }
  });

  // 4. Malformed inputs -> INVALID_FOOD (including velkostBalenia bounds and disallowed status='pending')
  for (const badFood of [
    { name: 'a', jednotka: '100g' },
    { name: 'Jogurt', jednotka: '250g' },
    { name: 'Jogurt', jednotka: '100g', kcal: -10 },
    { name: 'Jogurt', jednotka: '100g', kcal: 2500 },
    { name: 'Jogurt', jednotka: '100g', proteinG: 250 },
    { name: 'Jogurt', jednotka: '100g', carbsG: -1 },
    { name: 'Jogurt', jednotka: '100g', fatG: 300 },
    { name: 'Jogurt', jednotka: '100g', velkostBalenia: 0 },
    { name: 'Jogurt', jednotka: '100g', velkostBalenia: 20000 },
    { name: 'Jogurt', jednotka: '100g', status: 'pending' },
    { name: 'Jogurt', jednotka: '100g', status: 'invalid' },
    { name: 'Jogurt', jednotka: '100g', zeroWastePravidlo: 'invalid_rule' }
  ]) {
    const res = env.post({
      token: TEST_TOKEN,
      action: 'submitFood',
      food: badFood
    });
    assert.equal(res.ok, false, `Expected INVALID_FOOD for ${JSON.stringify(badFood)}`);
    assert.equal(res.code, 'INVALID_FOOD');
  }

  // 5. First valid submitFood writes directly to ROW 78 (NOT 202), preserves col H formula, leaves col I empty when unset
  const op1 = '111122223333444455556666';
  const submitRes = env.post({
    token: TEST_TOKEN,
    action: 'submitFood',
    opId: op1,
    food: {
      name: '=Kuracie prsia',
      jednotka: '100g',
      rola: 'Bielkovina',
      zeroWastePravidlo: 'cele_balenie',
      obchod: 'Lidl',
      kcal: 110,
      proteinG: 23.4,
      carbsG: '',
      fatG: null,
      velkostBalenia: 500
    }
  });
  assert.equal(submitRes.ok, true);
  assert.equal(submitRes.data.status, 'saved');
  assert.equal(submitRes.data.deduplicated, false);
  assert.equal(submitRes.data.macroWarning, null, 'Partial macros must NOT trigger macroWarning');
  assert.equal(submitRes.data.food.rowNumber, 78, 'Must write directly into first empty row 78');
  assert.equal(submitRes.data.food.status, '', 'Unset preference status must remain empty');
  assert.equal(submitRes.data.food.name, "'=Kuracie prsia", 'Formula-leading name must be escaped with single quote');
  assert.equal(submitRes.data.food.kcal, 110);
  assert.equal(submitRes.data.food.proteinG, 23.4);
  assert.equal(submitRes.data.food.carbsG, null, 'Blank carbsG must remain null');
  assert.equal(submitRes.data.food.fatG, null, 'Blank fatG must remain null');
  assert.equal(submitRes.data.food.velkostBalenia, 500);

  // Verify exact column placement in row 78 (index 77)
  const r78 = potSheet._rows[77];
  assert.equal(r78[1], "'=Kuracie prsia", 'col B potravina');
  assert.equal(r78[2], 23.4, 'col C bielkoviny');
  assert.equal(r78[3], '', 'col D sacharidy stays empty');
  assert.equal(r78[4], '', 'col E tuky stays empty');
  assert.equal(r78[5], 110, 'col F kcal');
  assert.equal(r78[6], 500, 'col G velkost_balenia');
  assert.equal(r78[7], '=IF(G78="","",F78*G78/100)', 'col H kcal_balenie formula MUST remain untouched');
  assert.equal(r78[8], '', 'col I status stays empty when unset');
  assert.equal(r78[9], '100g', 'col J jednotka');
  assert.equal(r78[17], 'pwa', 'col R source');
  assert.equal(env.sheets.get('Data')._rows.length, 2, 'Tracker Data must remain untouched');
  assert.equal(env.sheets.get('Coach_Summary')._rows.length, 2, 'Coach_Summary must remain untouched');

  // Verify '@' text format applied on written text columns of row 78
  const headerRow = potSheet._rows[0];
  for (const textCol of ['food_id', 'potravina', 'jednotka', 'rola', 'zero_waste_pravidlo', 'obchod', 'submitted_at', 'submitted_by', 'source']) {
    const colIdx = headerRow.indexOf(textCol);
    assert.ok(colIdx >= 0, `Header ${textCol} must exist`);
    assert.ok(
      potSheet._formats.some((f) => f.row === 78 && f.col === colIdx + 1 && f.fmt === '@'),
      `Column ${textCol} must use '@' format on row 78`
    );
  }

  // 6. Second submit with preference 'preferujem' and mismatched macros -> row 79, non-blocking save + macroWarning
  const submitWarn = env.post({
    token: TEST_TOKEN,
    action: 'submitFood',
    opId: '222233334444555566667777',
    food: {
      name: 'Šošovica červená',
      jednotka: '100g',
      status: 'preferujem',
      kcal: 500,
      proteinG: 10,
      carbsG: 10,
      fatG: 5,
      velkostBalenia: 400
    }
  });
  assert.equal(submitWarn.ok, true);
  assert.equal(submitWarn.data.status, 'saved');
  assert.equal(submitWarn.data.food.rowNumber, 79);
  assert.equal(submitWarn.data.food.status, 'preferujem');
  assert.ok(submitWarn.data.macroWarning && submitWarn.data.macroWarning.warning === true);
  assert.equal(submitWarn.data.macroWarning.estKcal, 125);
  assert.equal(potSheet._rows[78][7], '=IF(G79="","",F79*G79/100)', 'row 79 col H formula MUST remain untouched');
  assert.equal(potSheet._rows[78][8], 'preferujem', 'row 79 col I status must be preferujem');

  // 7. opId replay -> deduplicated: true, row 80 stays empty
  const replayRes = env.post({
    token: TEST_TOKEN,
    action: 'submitFood',
    opId: op1,
    food: { name: '=Kuracie prsia', jednotka: '100g', kcal: 110 }
  });
  assert.equal(replayRes.ok, true);
  assert.equal(replayRes.data.status, 'saved');
  assert.equal(replayRes.data.deduplicated, true);
  assert.equal(potSheet._rows[79][1], '', 'Row 80 col B must stay empty after opId replay');

  // 8. Normalized duplicate check (case + diacritics + extra spaces) -> row 80 stays empty
  const dupRes = env.post({
    token: TEST_TOKEN,
    action: 'submitFood',
    opId: '333344445555666677778888',
    food: { name: '  sosovica   CERVENA ', jednotka: '100g', kcal: 360 }
  });
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.data.status, 'duplicate');
  assert.equal(dupRes.data.deduplicated, false);
  assert.equal(potSheet._rows[79][1], '', 'Row 80 col B must stay empty after duplicate detection');

  // 9. getFoods skips empty pre-formatted rows 80..201 (despite col H formulas) and returns velkostBalenia + status
  const getRes = env.post({ token: TEST_TOKEN, action: 'getFoods' });
  assert.equal(getRes.ok, true);
  assert.equal(getRes.data.count, 78, '76 seeded rows (2..77) + 2 added rows (78..79) = 78; empty rows 80..201 skipped');
  const sosovica = getRes.data.foods.find((f) => f.name.includes('Šošovica'));
  assert.ok(sosovica);
  assert.equal(sosovica.status, 'preferujem');
  assert.equal(sosovica.velkostBalenia, 400);

  // 10. updateFood by food_id updates provided cells, clears obchod, preserves col H formula and col A kategoria
  const updOp = '444455556666777788889999';
  const updRes = env.post({
    token: TEST_TOKEN,
    action: 'updateFood',
    opId: updOp,
    foodId: submitRes.data.food.foodId,
    patch: {
      status: 'zaloha',
      kcal: 450,
      proteinG: 20,
      carbsG: 10,
      fatG: 5,
      velkostBalenia: 750,
      obchod: ''
    }
  });
  assert.equal(updRes.ok, true);
  assert.equal(updRes.data.status, 'updated');
  assert.equal(updRes.data.deduplicated, false);
  assert.equal(updRes.data.backfilledFoodId, false);
  assert.equal(updRes.data.food.rowNumber, 78);
  assert.equal(updRes.data.food.status, 'zaloha');
  assert.equal(updRes.data.food.velkostBalenia, 750);
  assert.equal(updRes.data.food.obchod, '');
  assert.ok(updRes.data.macroWarning && updRes.data.macroWarning.warning === true, 'Mismatched macros on updateFood must emit non-blocking macroWarning');
  assert.equal(updRes.data.macroWarning.estKcal, 165);
  assert.equal(potSheet._rows[77][7], '=IF(G78="","",F78*G78/100)', 'updateFood MUST preserve row 78 col H formula');
  assert.equal(potSheet._rows[77][8], 'zaloha', 'col I updated to zaloha');
  assert.equal(potSheet._rows[77][12], '', 'col M obchod cleared');
  assert.ok(
    potSheet._formats.some((f) => f.row === 78 && f.col === 9 && f.fmt === '@'),
    'Updated status cell must use @ format'
  );

  // opId replay on updateFood -> deduplicated: true
  const updReplay = env.post({
    token: TEST_TOKEN,
    action: 'updateFood',
    opId: updOp,
    foodId: submitRes.data.food.foodId,
    patch: { status: 'nejem' }
  });
  assert.equal(updReplay.ok, true);
  assert.equal(updReplay.data.deduplicated, true);
  assert.equal(potSheet._rows[77][8], 'zaloha', 'Replay must NOT overwrite row');

  // 11. updateFood fallback on legacy row 77 (blank food_id) matches potravina+jednotka and backfills food_id
  const legOp = '55556666777788889999aaaa';
  const legRes = env.post({
    token: TEST_TOKEN,
    action: 'updateFood',
    opId: legOp,
    foodId: '',
    matchName: 'Stará potravina bez ID',
    matchUnit: '100g',
    patch: { status: 'preferujem' }
  });
  assert.equal(legRes.ok, true);
  assert.equal(legRes.data.status, 'updated');
  assert.equal(legRes.data.backfilledFoodId, true, 'Legacy row without food_id must backfill col O');
  assert.ok(legRes.data.food.foodId.startsWith('fd_'), 'Backfilled food_id must have fd_ prefix');
  assert.equal(potSheet._rows[76][0], 'Zaklad', 'col A kategoria MUST stay untouched');
  assert.equal(potSheet._rows[76][7], '=IF(G77="","",F77*G77/100)', 'row 77 col H formula MUST stay untouched');
  assert.equal(potSheet._rows[76][8], 'preferujem', 'row 77 col I updated');
  assert.equal(potSheet._rows[76][14], legRes.data.food.foodId, 'row 77 col O food_id backfilled');

  // 12. updateFood validation & error codes
  const badStatusUpd = env.post({
    token: TEST_TOKEN,
    action: 'updateFood',
    foodId: submitRes.data.food.foodId,
    patch: { status: 'pending' }
  });
  assert.equal(badStatusUpd.ok, false);
  assert.equal(badStatusUpd.code, 'INVALID_FOOD');

  const notFoundUpd = env.post({
    token: TEST_TOKEN,
    action: 'updateFood',
    foodId: 'fd_does_not_exist',
    patch: { status: 'ok' }
  });
  assert.equal(notFoundUpd.ok, false);
  assert.equal(notFoundUpd.code, 'FOOD_NOT_FOUND');

  const dupRenameUpd = env.post({
    token: TEST_TOKEN,
    action: 'updateFood',
    foodId: submitRes.data.food.foodId,
    patch: { name: 'Šošovica červená', jednotka: '100g' }
  });
  assert.equal(dupRenameUpd.ok, false);
  assert.equal(dupRenameUpd.code, 'INVALID_FOOD');
});
