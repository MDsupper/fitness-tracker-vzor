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
        setNumberFormat: () => {}
      };
    }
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
      menstruation: jumpSecond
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
  assert.equal(mailCalls.length, 0, 'generateReportData must NEVER call MailApp.sendEmail when ENABLE_EMAIL_REPORT is false');

  if (typeof ctx.generateWeeklyReport === 'function') {
    const rw = ctx.generateWeeklyReport();
    assert.equal(mailCalls.length, 0, 'generateWeeklyReport must NEVER call MailApp.sendEmail when ENABLE_EMAIL_REPORT is false');
    if (rw && typeof rw === 'object' && 'emailSent' in rw) {
      assert.equal(rw.emailSent, false);
    }
  }
});

test('escapeHtml escapes HTML special characters including script tags and quotes', () => {
  const raw = `<script>alert("x")</script> & 'single'`;
  const escaped = report.escapeHtml(raw);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;single&#39;');
  assert.equal(report.escapeHtml(null), '');
  assert.equal(report.escapeHtml(undefined), '');
});

test('buildReportHtml XSS safety: malicious clientLabel, workoutLabel, and Sets fields are strictly escaped', () => {
  const malicious = '<script>alert(1)</script>" onload="x\' & test';
  const rows = makeSampleRows(14);
  rows[2].workoutLabel = malicious;
  rows[5].workoutLabel = '<img src=x onerror=alert(2)>';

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

  const html = report.buildReportHtml({
    clientLabel: malicious,
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows,
    sets,
    summary: {
      clientLabel: malicious,
      avgWeightKg: 79.6,
      avgSteps: 9800,
      avgKcal: 2150,
      latestNavelCm: 86.2,
      navelChangeCm: -0.8
    }
  });

  assert.ok(!html.includes('<script>'), 'Raw <script> must not appear in generated HTML');
  assert.ok(!html.includes('<img '), 'Raw <img> must not appear in generated HTML');
  assert.ok(!html.includes('" onload="'), 'Raw unescaped onload attribute break must not appear');
  assert.ok(!html.includes('" onclick="'), 'Raw unescaped onclick attribute break must not appear');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(3)&gt;'));
  assert.ok(html.includes('&lt;script&gt;w()&lt;/script&gt;'));
  assert.ok(html.includes('&lt;b&gt;Činka&lt;/b&gt;&quot; onclick=&quot;x'));
  assert.ok(html.includes('&lt;script&gt;n()&lt;/script&gt;'));
});

test('weight SVG renders all 4 retention codes (S, C, Z, A) below X-axis, even Y-axis ticks, and no X-axis collision', () => {
  for (const days of [14, 30]) {
    const rows = makeSampleRows(days);
    const html = report.buildReportHtml({
      clientLabel: 'Test Klient',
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

    // 1. Všetky 4 kódy S, C, Z, A na dni jumpAllFour (index 6) musia byť vykreslené bez orezania na 3
    const badgeTexts = texts.filter((t) => ['S', 'C', 'Z', 'A'].includes(t.text));
    const dateTexts = texts.filter((t) => /^\d{1,2}\.\s*\d{1,2}\.?$/.test(t.text));
    assert.ok(dateTexts.length >= 2, 'Weight SVG must render X-axis date labels');
    const maxDateY = Math.max(...dateTexts.map((t) => t.y));

    for (const code of ['S', 'C', 'Z', 'A']) {
      const found = badgeTexts.filter((t) => t.text === code);
      assert.ok(found.length >= 1, `Weight SVG must render retention code ${code} (${days}d)`);
    }
    // Nájdeme X-súradnicu s najväčším počtom kódov (jumpAllFour) a overíme, že má >= 4 kódy
    const byX = new Map();
    for (const b of badgeTexts) {
      const bucket = Math.round(b.x);
      if (!byX.has(bucket)) byX.set(bucket, new Set());
      byX.get(bucket).add(b.text);
    }
    const maxCodesOnSingleDay = Math.max(...Array.from(byX.values()).map((s) => s.size));
    assert.equal(maxCodesOnSingleDay, 4, `All 4 codes (S, C, Z, A) must appear on one jump day (${days}d), got ${maxCodesOnSingleDay}`);

    // Každý retenčný badge musí byť POD osou X (mimo plot zóny)
    for (const b of badgeTexts) {
      assert.ok(
        b.y > maxDateY,
        `Retention badge ${b.text} (y=${b.y}) must be placed below X-axis dates (maxDateY=${maxDateY})`
      );
    }

    // 2. Rovnomerné ticky osi Y
    const yTickTexts = texts.filter((t) => /^\d+(?:[.,]\d+)?$/.test(t.text));
    assert.ok(yTickTexts.length >= 3, 'Weight SVG must have >= 3 Y-axis numeric ticks');
    const yVals = yTickTexts
      .map((t) => Number(t.text.replace(',', '.')))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
    const step = yVals[1] - yVals[0];
    assert.ok(step > 0);
    for (let i = 1; i < yVals.length; i++) {
      assert.ok(
        Math.abs((yVals[i] - yVals[i - 1]) - step) < 0.01,
        `Y-axis ticks must have equal spacing, got: ${yVals.join(', ')}`
      );
    }

    // 3. Guard proti kolízii posledných dvoch dátumov na osi X vo všetkých 3 grafoch
    for (const [svgIdx, svg] of svgs.entries()) {
      const dLabels = parseSvgTexts(svg)
        .filter((t) => /^\d{1,2}\.\s*\d{1,2}\.?$/.test(t.text))
        .sort((a, b) => a.x - b.x);
      assert.ok(dLabels.length >= 2, `SVG #${svgIdx + 1} (${days}d) must have >= 2 date labels`);
      for (let i = 1; i < dLabels.length; i++) {
        const gap = dLabels[i].x - dLabels[i - 1].x;
        assert.ok(
          gap >= 36,
          `SVG #${svgIdx + 1} (${days}d) date labels overlap: "${dLabels[i - 1].text}" (x=${dLabels[i - 1].x}) vs "${dLabels[i].text}" (x=${dLabels[i].x}), gap=${gap}`
        );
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
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows,
    sets
  });

  assert.ok(html.includes('Silový tréning'), 'HTML must contain Silový tréning section');
  assert.ok(html.includes('600'), 'Working volume (75 * 8 = 600) must appear in Silový tréning section');
  assert.ok(!/3[\s\u00a0]?000\s*kg/.test(html), 'Combined warmup+backoff+drop+working (3000 kg) must NOT appear as working volume');
});

test('buildReportHtml is standalone offline with ZERO external URLs and zero leaked secrets', () => {
  const dummyToken = 'DUMMY_SECRET_TOKEN_99999999999999999999999999';
  const dummyExec = 'https://script.google.com/macros/s/AKfycbDummyDeployment/exec';
  const dummySheetId = '1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890';

  const html = report.buildReportHtml({
    clientLabel: 'Test Klient',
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

  assert.ok(!/https?:\/\//i.test(html), 'Generated HTML must contain zero http:// or https:// URLs');
  assert.ok(!/cdn\.|fonts\.googleapis|gstatic\.com/i.test(html), 'No CDN or external font references');
  assert.ok(!html.includes(dummyToken));
  assert.ok(!html.includes(dummyExec));
  assert.ok(!html.includes(dummySheetId));
  assert.ok(!html.includes('private@example.invalid'));
});

test('buildReportHtml structure: @media print, Slovak data-backed verdict, single date on jump card, weekly table', () => {
  const rows = makeSampleRows(14);
  const html = report.buildReportHtml({
    clientLabel: 'Ukážkový Klient',
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows
  });

  assert.match(html, /^<!DOCTYPE html>/i);
  assert.ok(html.includes('@media print'), 'Must include @media print CSS');
  assert.ok(html.includes('v10.0.0'), 'Footer must mention v10.0.0');

  for (const code of ['S', 'C', 'Z', 'A', 'M']) {
    assert.ok(html.includes(`<strong>${code}</strong>`), `Legend must explain retention code ${code}`);
  }
  assert.ok(html.includes('Rýchly verdikt obdobia'));
  assert.ok(html.includes('Vysvetlenie skokov na váhe'));
  assert.ok(html.includes('jump-card'));

  // Jump karta má jeden dátum (bez zdvojeného formátu typu "7. 12. (2026-12-07)")
  const jumpCards = html.match(/<div\s+class="jump-card"[\s\S]*?<\/div>\s*<\/div>/g) || [];
  for (const card of jumpCards) {
    assert.ok(
      !/\d{1,2}\.\s*\d{1,2}\.\s*\(\d{4}-\d{2}-\d{2}\)/.test(card),
      `Jump card must show single date, not duplicated ISO format: ${card}`
    );
  }

  // Dátovo podložená slovenská veta pod verdiktom
  assert.ok(/7-dňov|priemer|TDEE|retenčn/i.test(html), 'Report must contain Slovak data-backed verdict sentence');

  assert.ok(html.includes('<table>'));
  assert.ok(html.includes('<thead>'));
  assert.ok(html.includes('<tbody>'));
  assert.ok(html.includes('Gemini Notebook'));
});
