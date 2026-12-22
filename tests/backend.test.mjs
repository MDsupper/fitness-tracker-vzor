import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const TEST_TOKEN = 'test_token_0123456789abcdef_0123456789abcdef';

function colToA1(c) {
  return c;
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

  setNumberFormat() {
    return this;
  }
}

class MockSheet {
  constructor(name, rows = []) {
    this.name = name;
    this._rows = rows.map((r) => r.slice());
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
    return new MockRange(this, row, col, numRows, numCols);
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

function createGasEnv({ dataRows = [], configRows = [], propsInit = {} } = {}) {
  const sheets = new Map();
  if (dataRows.length > 0) sheets.set('Data', new MockSheet('Data', dataRows));
  if (configRows.length > 0) sheets.set('Config', new MockSheet('Config', configRows));

  const props = new MockProperties({
    STEPS_API_TOKEN: TEST_TOKEN,
    ...propsInit
  });

  const ss = {
    getSheetByName: (name) => sheets.get(name) || null,
    insertSheet: (name) => {
      const sh = new MockSheet(name, []);
      sheets.set(name, sh);
      return sh;
    }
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
    PropertiesService: { getScriptProperties: () => props },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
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

test('resolveHeaderMap: case/diacritic-insensitive Slovak and v8 aliases', () => {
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

  // 465 / 1440 = 0.322916666...
  assert.deepEqual({ ...ctx.parseSleepDuration(465 / 1440) }, { minutes: 465, text: '7:45' });

  // Out of range / invalid
  assert.equal(ctx.parseSleepDuration(-1).minutes, null);
  assert.equal(ctx.parseSleepDuration(1440).minutes, null);
  assert.equal(ctx.parseSleepDuration('25:00').minutes, null);
  assert.equal(ctx.parseSleepDuration('abc').minutes, null);
});

test('validateDayPatch: validates all numeric/enum/boolean ranges cleanly', () => {
  const { ctx } = createGasEnv();

  const valid = ctx.validateDayPatch({
    steps: 12000,
    weight: 79.4,
    sleepDuration: '7:30',
    sleepQuality: 4,
    restingHr: 58,
    kcal: 2200,
    proteinG: 150,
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
  assert.equal(loaded[0], ids[20]); // oldest 20 evicted
  assert.equal(loaded[299], ids[319]); // newest retained

  const allProps = props.getProperties();
  const chunkKeys = Object.keys(allProps).filter((k) => k.startsWith('STEPS_OP_IDS_') && k !== 'STEPS_OP_IDS_COUNT');
  assert.ok(chunkKeys.length >= 1);
  for (const ck of chunkKeys) {
    const bytes = Buffer.byteLength(allProps[ck], 'utf8');
    assert.ok(bytes < 7500, `Chunk ${ck} must be < 7500 bytes, got ${bytes}`);
  }
});

test('doGet returns safe minimal status without leaking config, data, or secrets', () => {
  const { get } = createGasEnv({
    configRows: [['key', 'value'], ['client_label', 'Secret Client']],
    propsInit: { report_email: 'hidden@example.invalid' }
  });
  const res = get();
  assert.equal(res.ok, true);
  assert.equal(res.service, 'kroky-den-api');
  assert.equal(res.version, '9.0.0');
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

test('doPost end-to-end: get, add, set, setDay, opId dedup, 7-day window, and report', () => {
  const env = createGasEnv({
    configRows: [
      ['key', 'value'],
      ['client_label', 'Ukážka Test'],
      ['goal_steps', 9000],
      ['goal_kcal', 2100],
      ['enabled_modules', 'steps,weight,sleep,training,kcal,retention_flags,navel_cm,protein_g']
    ]
  });

  // 1. action: get
  const getRes = env.post({ token: TEST_TOKEN, action: 'get' });
  assert.equal(getRes.ok, true);
  assert.equal(getRes.data.version, '9.0.0');
  assert.equal(getRes.data.clientLabel, 'Ukážka Test');
  assert.equal(getRes.data.goals.steps, 9000);
  assert.equal(getRes.data.goals.kcal, 2100);
  assert.ok(getRes.data.enabledModules.includes('protein_g'));
  assert.equal(getRes.data.recentKeys.length, 7);

  const todayKey = getRes.data.todayKey;
  assert.ok(todayKey in getRes.data.days);
  assert.ok('sleepDuration' in getRes.data.days[todayKey]);
  assert.ok('sleepDurationMin' in getRes.data.days[todayKey]);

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

  // 3. action: set
  const setRes = env.post({ token: TEST_TOKEN, action: 'set', dateKey: todayKey, steps: 8400, opId: 'aaaaaaaaaaaaaaaaaaaaaaaa' });
  assert.equal(setRes.ok, true);
  assert.equal(setRes.data.day.steps, 8400);

  // 4. action: setDay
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
      navelCm: 84.5,
      activity: 'Silový trening',
      workoutLabel: 'Full Body B',
      highSaltCarbs: true,
      alcohol: false
    }
  });
  assert.equal(setDayRes.ok, true);
  assert.equal(setDayRes.data.day.weight, 78.6);
  assert.equal(setDayRes.data.day.sleepDuration, '7:45');
  assert.equal(setDayRes.data.day.sleepDurationMin, 465);
  assert.equal(setDayRes.data.day.kcal, 2050);
  assert.equal(setDayRes.data.day.highSaltCarbs, true);
  assert.equal(setDayRes.data.day.training, true);

  // 5. 7-day write window check -> DATE_NOT_ALLOWED
  const tooOldKey = env.ctx.shiftDateKey(todayKey, -7);
  const oldRes = env.post({ token: TEST_TOKEN, action: 'add', dateKey: tooOldKey, delta: 100 });
  assert.equal(oldRes.ok, false);
  assert.equal(oldRes.code, 'DATE_NOT_ALLOWED');

  const futureKey = env.ctx.shiftDateKey(todayKey, 1);
  const futRes = env.post({ token: TEST_TOKEN, action: 'add', dateKey: futureKey, delta: 100 });
  assert.equal(futRes.ok, false);
  assert.equal(futRes.code, 'DATE_NOT_ALLOWED');

  // 6. action: report (14 and 30 valid, 7 invalid)
  const rep7 = env.post({ token: TEST_TOKEN, action: 'report', days: 7 });
  assert.equal(rep7.ok, false);
  assert.equal(rep7.code, 'INVALID_RANGE');

  const rep14 = env.post({ token: TEST_TOKEN, action: 'report', days: 14 });
  assert.equal(rep14.ok, true);
  assert.equal(rep14.data.periodDays, 14);
  assert.ok(rep14.data.html.includes('<!DOCTYPE html>'));
  assert.ok(!rep14.data.html.includes(TEST_TOKEN));

  const rep30 = env.post({ token: TEST_TOKEN, action: 'report', days: 30 });
  assert.equal(rep30.ok, true);
  assert.equal(rep30.data.periodDays, 30);
});
