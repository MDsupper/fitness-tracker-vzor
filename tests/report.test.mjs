import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function loadReportContext() {
  const code = fs.readFileSync(path.join(repoRoot, 'apps-script', 'Report.gs'), 'utf8');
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
    parseInt,
    parseFloat,
    isFinite,
    isNaN
  });
  vm.runInContext(code, ctx, { filename: 'apps-script/Report.gs' });
  return ctx;
}

function createFullGasEnv({ configRows = [], dataRows = [], setsRows = [] } = {}) {
  const sheets = new Map();
  const makeMockSheet = (rows) => ({
    _rows: rows.map((r) => r.slice()),
    getLastRow() {
      for (let i = this._rows.length - 1; i >= 0; i--) {
        if (this._rows[i] && this._rows[i].some((c) => c !== '' && c !== null && c !== undefined)) return i + 1;
      }
      return 0;
    },
    getLastColumn() {
      let max = 0;
      for (const r of this._rows) {
        if (!r) continue;
        for (let c = r.length - 1; c >= 0; c--) {
          if (r[c] !== '' && r[c] !== null && r[c] !== undefined) {
            if (c + 1 > max) max = c + 1;
            break;
          }
        }
      }
      return max;
    },
    getRange(row, col, numRows = 1, numCols = 1) {
      return {
        getValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const src = this._rows[row - 1 + r] || [];
            const line = [];
            for (let c = 0; c < numCols; c++) line.push(src[col - 1 + c] === undefined ? '' : src[col - 1 + c]);
            out.push(line);
          }
          return out;
        },
        setValues: () => {},
        setValue: () => {},
        setNumberFormat: () => {},
        clearContent: () => {}
      };
    },
    clearContents: () => {},
    getMaxRows: () => 100,
    getMaxColumns: () => 40
  });
  if (configRows.length) sheets.set('Config', makeMockSheet(configRows));
  if (dataRows.length) sheets.set('Data', makeMockSheet(dataRows));
  if (setsRows.length) sheets.set('Sets', makeMockSheet(setsRows));

  const mailCalls = [];
  const propsMap = { STEPS_API_TOKEN: 'dummy_token_0123456789abcdef_0123456789abcdef' };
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
    MailApp: {
      sendEmail: (...args) => { mailCalls.push(args); }
    },
    DriveApp: {
      getFolderById: () => { throw new Error('Should not be called in email test'); }
    },
    Utilities: {
      newBlob: (content, contentType, name) => ({ content, contentType, name }),
      getUuid: () => '00000000-0000-4000-8000-000000000000'
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => propsMap[k] || null,
        setProperty: (k, v) => { propsMap[k] = String(v); },
        getProperties: () => ({ ...propsMap })
      })
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name) => sheets.get(name) || null,
        insertSheet: (name) => {
          const sh = makeMockSheet([]);
          sheets.set(name, sh);
          return sh;
        }
      }),
      flush: () => {}
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ setMimeType() { return this; }, getContent() { return text; } })
    }
  });

  vm.runInContext(fs.readFileSync(path.join(repoRoot, 'apps-script', 'Code.gs'), 'utf8'), ctx, { filename: 'apps-script/Code.gs' });
  vm.runInContext(fs.readFileSync(path.join(repoRoot, 'apps-script', 'Report.gs'), 'utf8'), ctx, { filename: 'apps-script/Report.gs' });
  return { ctx, mailCalls };
}

const report = loadReportContext();

function makeSampleRows(days = 14) {
  const rows = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(2026, 11, 1 + i, 12, 0, 0));
    const key = dt.toISOString().slice(0, 10);
    const jumpAllFour = i === 6; // S, C, Z, A naraz na jednom dni
    const jumpSecond = i === 10;
    rows.push({
      key,
      steps: 8000 + (i % 5) * 900,
      weight: Number((80.0 - i * 0.06 + (jumpAllFour ? 0.9 : (jumpSecond ? 0.8 : 0))).toFixed(1)),
      sleepDurationMin: jumpAllFour ? 350 : 460,
      sleepQuality: jumpSecond ? 2 : 4,
      training: i % 3 === 0 || jumpAllFour,
      activity: (i % 3 === 0 || jumpAllFour) ? 'Silový trening' : 'Relax',
      workoutLabel: i === 3 ? 'Full Body A' : null,
      kcal: 2050 + (i % 4) * 80,
      proteinG: 145 + (i % 3) * 10,
      navelCm: i === 0 ? 87.0 : (i === days - 1 ? 86.2 : null),
      highSaltCarbs: jumpAllFour,
      alcohol: jumpAllFour || jumpSecond,
      menstruation: jumpSecond,
      lunchSource: null,
      lunchMenuNote: null,
      activityDurationMin: null,
      activityEffort: null,
      activityPainNote: null
    });
  }
  return rows;
}

function parseSvgTexts(svgHtml) {
  const texts = [];
  const re = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = re.exec(svgHtml)) !== null) {
    const attrs = m[1];
    const xM = /\bx="([^"]+)"/.exec(attrs);
    const yM = /\by="([^"]+)"/.exec(attrs);
    texts.push({
      x: xM ? Number(xM[1]) : NaN,
      y: yM ? Number(yM[1]) : NaN,
      text: m[2].replace(/<[^>]+>/g, '').trim()
    });
  }
  return texts;
}

test('ENABLE_EMAIL_REPORT === false: MailApp.sendEmail is NEVER called even with report_email and sendEmail: true', () => {
  const { ctx, mailCalls } = createFullGasEnv({
    configRows: [
      ['key', 'value', 'description'],
      ['client_label', 'Klient Test', 'Popis'],
      ['report_email', 'client@example.invalid', 'E-mail pre report']
    ]
  });

  assert.equal(ctx.ENABLE_EMAIL_REPORT, false);

  const r14 = ctx.generateReportData({ days: 14, sendEmail: true });
  assert.equal(r14.emailSent, false);
  assert.equal(mailCalls.length, 0);

  if (typeof ctx.generateWeeklyReport === 'function') {
    const rw = ctx.generateWeeklyReport();
    assert.equal(mailCalls.length, 0);
    if (rw && typeof rw === 'object' && 'emailSent' in rw) {
      assert.equal(rw.emailSent, false);
    }
  }
});

test('escapeHtml escapes HTML special characters including script tags and quotes', () => {
  const raw = `<script>alert("x")</script> & 'single'`;
  assert.equal(report.escapeHtml(raw), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;single&#39;');
  assert.equal(report.escapeHtml(null), '');
  assert.equal(report.escapeHtml(undefined), '');
});

test('Retention code S respects activityEffort: effort 3 home movement does NOT trigger S; effort 4 triggers S', () => {
  const lightRows = [
    { key: '2026-12-01', weight: 80.0, training: true, activity: 'Domáci pohyb', activityEffort: 3 },
    { key: '2026-12-02', weight: 80.7, training: false, activity: 'Relax', activityEffort: null }
  ];
  const lightJumps = report.detectRetentionJumps(lightRows, 0.4);
  assert.equal(lightJumps.length, 1);
  assert.ok(!lightJumps[0].codes.includes('S'), 'Domáci pohyb with activityEffort 3 must NOT activate retention code S');

  const hardRows = [
    { key: '2026-12-01', weight: 80.0, training: true, activity: 'Domáci pohyb', activityEffort: 4 },
    { key: '2026-12-02', weight: 80.7, training: false, activity: 'Relax', activityEffort: null }
  ];
  const hardJumps = report.detectRetentionJumps(hardRows, 0.4);
  assert.equal(hardJumps.length, 1);
  assert.ok(hardJumps[0].codes.includes('S'), 'Domáci pohyb with activityEffort 4 MUST activate retention code S');
});

test('buildReportHtml XSS safety: escapes clientLabel, workoutLabel, Sets fields, lunchMenuNote, and activityPainNote', () => {
  const malicious = '<script>alert(1)</script>" onload="x\' & test';
  const rows = makeSampleRows(14);
  rows[2].workoutLabel = malicious;
  rows[5].workoutLabel = '<img src=x onerror=alert(2)>';
  rows[4].lunchSource = 'restaurant';
  rows[4].lunchMenuNote = '<script>lunchXss()</script>';
  rows[7].activity = 'Domáci pohyb';
  rows[7].training = true;
  rows[7].activityDurationMin = 30;
  rows[7].activityEffort = 3;
  rows[7].activityPainNote = '<img src=x onerror=painXss()>';

  const sets = [
    {
      date: '2026-12-06',
      sessionId: 's-xss',
      workoutLabel: '<script>w()</script>',
      exerciseOrder: 1,
      exerciseName: '<img src=x onerror=alert(3)>',
      muscleGroup: 'Nohy',
      equipment: '<b>Činka</b>" onclick="x',
      equipmentSetting: 'Stojan 1',
      setType: 'working',
      setNo: 1,
      loadKg: 70,
      reps: 8,
      targetReps: '8-10',
      rir: 2,
      rpe: 8,
      restSec: 90,
      note: '<script>n()</script>'
    }
  ];

  const htmlGym = report.buildReportHtml({
    clientLabel: malicious,
    activityProfile: 'gym',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows,
    sets,
    coachSummary: {
      activityProfile: 'gym',
      restaurantLunchCount14: 1,
      restaurantLunchAvgKcal: 900,
      activityPainNotes: ['<img src=x onerror=painXss()>']
    },
    summary: { clientLabel: malicious, activityProfile: 'gym', avgWeightKg: 79.6, avgSteps: 9800, avgKcal: 2150 }
  });

  const htmlHome = report.buildReportHtml({
    clientLabel: malicious,
    activityProfile: 'home_light',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 8000,
    goalKcal: 2000,
    rows,
    sets: [],
    coachSummary: {
      activityProfile: 'home_light',
      activitySessionsCount: 1,
      activityTotalMin: 30,
      activityAvgEffort: 3,
      activityPainNotes: ['<img src=x onerror=painXss()>']
    },
    summary: { clientLabel: malicious, activityProfile: 'home_light', avgWeightKg: 79.6, avgSteps: 9800, avgKcal: 2150 }
  });

  for (const html of [htmlGym, htmlHome]) {
    assert.ok(!html.includes('<script>'), 'Raw <script> must not appear in generated HTML');
    assert.ok(!html.includes('<img '), 'Raw <img> must not appear in generated HTML');
    assert.ok(!html.includes('" onload="'));
    assert.ok(!html.includes('" onclick="'));
    assert.ok(!html.includes('lunchXss()</script>'));
    assert.ok(!html.includes('onerror=painXss()>'));
  }
  assert.ok(htmlGym.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(htmlGym.includes('&lt;img src=x onerror=alert(3)&gt;'));
  assert.ok(htmlGym.includes('&lt;b&gt;Činka&lt;/b&gt;&quot; onclick=&quot;x'));
  assert.ok(htmlGym.includes('&lt;script&gt;n()&lt;/script&gt;'));
});

test('Profile-aware HTML report: steps_only omits Silový tréning; home_light renders Pohyb section', () => {
  const rows = makeSampleRows(14);
  rows[3].activity = 'Domáci pohyb';
  rows[3].training = true;
  rows[3].activityDurationMin = 30;
  rows[3].activityEffort = 3;

  const htmlStepsOnly = report.buildReportHtml({
    clientLabel: 'Kroky Klient',
    activityProfile: 'steps_only',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 8000,
    goalKcal: 2000,
    rows,
    sets: [],
    coachSummary: { activityProfile: 'steps_only', inRegimeDays14: 12, adherenceMinDays14: 11, calibrationAllowed: true },
    summary: { activityProfile: 'steps_only' }
  });
  assert.ok(
    !/<h[1-3][^>]*>\s*Silový tréning/i.test(htmlStepsOnly),
    'steps_only HTML report must omit Silový tréning section'
  );

  const htmlHomeLight = report.buildReportHtml({
    clientLabel: 'Home Klient',
    activityProfile: 'home_light',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 8000,
    goalKcal: 2000,
    rows,
    sets: [],
    coachSummary: {
      activityProfile: 'home_light',
      activitySessionsCount: 4,
      activityTotalMin: 120,
      activityAvgEffort: 3,
      activityPainNotes: []
    },
    summary: { activityProfile: 'home_light' }
  });
  assert.ok(
    !/<h[1-3][^>]*>\s*Silový tréning/i.test(htmlHomeLight),
    'home_light HTML report must omit gym Silový tréning section'
  );
  assert.ok(/<h[1-3][^>]*>[^<]*Pohyb/i.test(htmlHomeLight), 'home_light HTML report must display Pohyb section');
});

test('calibrationAllowed === false: verdict and HTML report do NOT suggest reducing calories', () => {
  const rows = makeSampleRows(14);
  const coachSummary = {
    activityProfile: 'steps_only',
    inRegimeDays14: 9,
    adherenceMinDays14: 11,
    calibrationAllowed: false,
    overMaintenanceDays14: 5
  };

  const verdict = report.buildVerdictSentence({
    rows,
    tdee: { tdeeConfidence: 'low', weightChangeKg: 0.1 },
    jumps: [],
    coachSummary
  });
  assert.ok(
    !/zníž(iť|enie|uj)?\s+(kalór|kcal|príjem)|uber\s+kalór/i.test(verdict),
    `Verdict must NOT suggest reducing calories when calibrationAllowed === false: ${verdict}`
  );

  const html = report.buildReportHtml({
    clientLabel: 'Test 9/14',
    activityProfile: 'steps_only',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 8000,
    goalKcal: 2000,
    rows,
    coachSummary,
    summary: { activityProfile: 'steps_only', ...coachSummary }
  });
  assert.ok(
    !/zníž(iť|enie|uj)?\s+(kalór|kcal|príjem)|uber\s+kalór/i.test(html),
    'HTML report must NOT suggest reducing calories when calibrationAllowed === false'
  );
});

test('weight SVG renders all 4 retention codes (S, C, Z, A) below X-axis, even Y-axis ticks, and no X-axis collision', () => {
  for (const days of [14, 30]) {
    const rows = makeSampleRows(days);
    const html = report.buildReportHtml({
      clientLabel: 'Test Klient',
      activityProfile: 'gym',
      periodDays: days,
      fromDate: rows[0].key,
      toDate: rows[rows.length - 1].key,
      generatedAt: '2026-12-14 08:00',
      goalSteps: 10000,
      goalKcal: 2200,
      rows
    });

    const svgs = html.match(/<svg\b[\s\S]*?<\/svg>/g) || [];
    assert.equal(svgs.length, 3, 'Must render exactly 3 inline SVG charts');

    const weightSvg = svgs[0];
    const texts = parseSvgTexts(weightSvg);

    const badgeTexts = texts.filter((t) => ['S', 'C', 'Z', 'A'].includes(t.text));
    const dateTexts = texts.filter((t) => /^\d{1,2}\.\s*\d{1,2}\.?$/.test(t.text));
    assert.ok(dateTexts.length >= 2);
    const maxDateY = Math.max(...dateTexts.map((t) => t.y));

    for (const code of ['S', 'C', 'Z', 'A']) {
      assert.ok(badgeTexts.some((t) => t.text === code), `Weight SVG must render ${code} (${days}d)`);
    }
    const byX = new Map();
    for (const b of badgeTexts) {
      const bucket = Math.round(b.x);
      if (!byX.has(bucket)) byX.set(bucket, new Set());
      byX.get(bucket).add(b.text);
    }
    assert.equal(Math.max(...Array.from(byX.values()).map((s) => s.size)), 4);

    for (const b of badgeTexts) {
      assert.ok(b.y > maxDateY, `Badge ${b.text} (y=${b.y}) must be below X-axis (maxDateY=${maxDateY})`);
    }

    const yTickTexts = texts.filter((t) => /^\d+(?:[.,]\d+)?$/.test(t.text));
    assert.ok(yTickTexts.length >= 3);
    const yVals = yTickTexts.map((t) => Number(t.text.replace(',', '.'))).sort((a, b) => a - b);
    const step = yVals[1] - yVals[0];
    for (let i = 1; i < yVals.length; i++) {
      assert.ok(Math.abs((yVals[i] - yVals[i - 1]) - step) < 0.01);
    }

    for (const [svgIdx, svg] of svgs.entries()) {
      const dLabels = parseSvgTexts(svg)
        .filter((t) => /^\d{1,2}\.\s*\d{1,2}\.?$/.test(t.text))
        .sort((a, b) => a.x - b.x);
      assert.ok(dLabels.length >= 2);
      for (let i = 1; i < dLabels.length; i++) {
        const gap = dLabels[i].x - dLabels[i - 1].x;
        assert.ok(gap >= 36, `SVG #${svgIdx + 1} (${days}d) date overlap gap=${gap}`);
      }
    }
  }
});

test('Silový tréning HTML section excludes warmup, backoff, and drop from workingVolumeLoadKg', () => {
  const rows = makeSampleRows(14);
  const sets = [
    { date: '2026-12-03', sessionId: 's1', workoutLabel: 'Full Body A', exerciseOrder: 1, exerciseName: 'Drep', equipment: 'Činka', setType: 'warmup', setNo: 1, loadKg: 100, reps: 10, note: '' },
    { date: '2026-12-03', sessionId: 's1', workoutLabel: 'Full Body A', exerciseOrder: 1, exerciseName: 'Drep', equipment: 'Činka', setType: 'backoff', setNo: 2, loadKg: 80, reps: 10, note: '' },
    { date: '2026-12-03', sessionId: 's1', workoutLabel: 'Full Body A', exerciseOrder: 1, exerciseName: 'Drep', equipment: 'Činka', setType: 'drop', setNo: 3, loadKg: 60, reps: 10, note: '' },
    { date: '2026-12-03', sessionId: 's1', workoutLabel: 'Full Body A', exerciseOrder: 1, exerciseName: 'Drep', equipment: 'Činka', setType: 'working', setNo: 4, loadKg: 75, reps: 8, note: '' }
  ];

  const html = report.buildReportHtml({
    clientLabel: 'Test Klient',
    activityProfile: 'gym',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows,
    sets,
    coachSummary: { activityProfile: 'gym' },
    summary: { activityProfile: 'gym' }
  });

  assert.ok(html.includes('Silový tréning'));
  assert.ok(html.includes('600'));
  assert.ok(!/3[\s\u00a0]?000\s*kg/.test(html));
});

test('buildReportHtml is standalone offline with ZERO external URLs and zero leaked secrets', () => {
  const dummyToken = 'DUMMY_SECRET_TOKEN_99999999999999999999999999';
  const dummyExec = 'https://script.google.com/macros/s/AKfycbDummyDeployment/exec';
  const dummySheetId = '1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890';

  const html = report.buildReportHtml({
    clientLabel: 'Test Klient',
    activityProfile: 'gym',
    periodDays: 14,
    goalSteps: 10000,
    goalKcal: 2200,
    rows: makeSampleRows(14),
    token: dummyToken,
    STEPS_API_TOKEN: dummyToken,
    webAppUrl: dummyExec,
    spreadsheetId: dummySheetId,
    config: {
      STEPS_API_TOKEN: dummyToken,
      reportFolderId: dummySheetId,
      reportEmail: 'private@example.invalid'
    }
  });

  assert.ok(!/https?:\/\//i.test(html));
  assert.ok(!/cdn\.|fonts\.googleapis|gstatic\.com/i.test(html));
  assert.ok(!html.includes(dummyToken));
  assert.ok(!html.includes(dummyExec));
  assert.ok(!html.includes(dummySheetId));
  assert.ok(!html.includes('private@example.invalid'));
});

test('buildReportHtml structure: @media print, Slovak data-backed verdict, single date on jump card, weekly table', () => {
  const rows = makeSampleRows(14);
  const html = report.buildReportHtml({
    clientLabel: 'Ukážkový Klient',
    activityProfile: 'gym',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows
  });

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('v10.0.0'));
  for (const code of ['S', 'C', 'Z', 'A', 'M']) {
    assert.ok(html.includes(`<strong>${code}</strong>`));
  }
  assert.ok(html.includes('Rýchly verdikt obdobia'));
  assert.ok(html.includes('Vysvetlenie skokov na váhe'));
  assert.ok(html.includes('jump-card'));

  const jumpCards = html.match(/<div\s+class="jump-card"[\s\S]*?<\/div>\s*<\/div>/g) || [];
  for (const card of jumpCards) {
    assert.ok(!/\d{1,2}\.\s*\d{1,2}\.\s*\(\d{4}-\d{2}-\d{2}\)/.test(card));
  }

  assert.ok(/7-dňov|priemer|TDEE|retenčn/i.test(html));
  assert.ok(html.includes('<table>'));
  assert.ok(html.includes('<th>Týždeň / obdobie</th>'));
  assert.ok(!html.includes('<th>ISO týždeň</th>'));
  assert.ok(html.includes('<thead>'));
  assert.ok(html.includes('<tbody>'));
  assert.ok(html.includes('Gemini Notebook'));
});
