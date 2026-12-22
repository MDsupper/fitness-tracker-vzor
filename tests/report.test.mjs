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

const report = loadReportContext();

function makeSampleRows(days = 14) {
  const rows = [];
  for (let i = 0; i < days; i++) {
    const dt = new Date(Date.UTC(2026, 11, 1 + i, 12, 0, 0));
    const key = dt.toISOString().slice(0, 10);
    const jump = i === 4 || i === 10;
    rows.push({
      key,
      steps: 8000 + (i % 5) * 900,
      weight: Number((80.0 - i * 0.06 + (jump ? 0.8 : 0)).toFixed(1)),
      sleepDurationMin: i === 4 ? 360 : 460,
      sleepQuality: i === 10 ? 2 : 4,
      training: i % 3 === 0 || i === 4,
      activity: (i % 3 === 0 || i === 4) ? 'Silový trening' : 'Relax',
      workoutLabel: i === 3 ? 'Full Body A' : null,
      kcal: 2050 + (i % 4) * 80,
      proteinG: 145 + (i % 3) * 10,
      navelCm: i === 0 ? 87.0 : (i === 13 ? 86.2 : null),
      highSaltCarbs: i === 4,
      alcohol: i === 10,
      menstruation: i === 10
    });
  }
  return rows;
}

test('escapeHtml escapes HTML special characters including script tags and quotes', () => {
  const raw = `<script>alert("x")</script> & 'single'`;
  const escaped = report.escapeHtml(raw);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;single&#39;');
  assert.equal(report.escapeHtml(null), '');
  assert.equal(report.escapeHtml(undefined), '');
});

test('buildReportHtml XSS safety: malicious clientLabel, workoutLabel and notes are escaped', () => {
  const malicious = '<script>alert(1)</script>" onload="x\' & test';
  const rows = makeSampleRows(14);
  rows[2].workoutLabel = malicious;
  rows[5].workoutLabel = '<img src=x onerror=alert(2)>';
  rows[5].key = '2026-12-06';

  const html = report.buildReportHtml({
    clientLabel: malicious,
    periodDays: 14,
    fromDate: rows[0].key,
    toDate: rows[rows.length - 1].key,
    generatedAt: '2026-12-14 08:00',
    goalSteps: 10000,
    goalKcal: 2200,
    rows,
    summary: {
      clientLabel: malicious,
      avgWeightKg: 79.6,
      avgSteps: 9800,
      avgKcal: 2150,
      latestNavelCm: 86.2,
      navelChangeCm: -0.8
    }
  });

  // Raw dangerous tags must never appear
  assert.ok(!html.includes('<script>'), 'Raw <script> must not appear in generated HTML');
  assert.ok(!html.includes('<img '), 'Raw <img> must not appear in generated HTML');
  assert.ok(!html.includes('" onload="'), 'Raw unescaped attribute break must not appear');
  // Escaped content should be preserved as text
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(2)&gt;'));
  assert.ok(html.includes('&quot; onload=&quot;x&#39; &amp; test'));
});

test('buildReportHtml is standalone offline with ZERO external http/https URLs', () => {
  const html = report.buildReportHtml({
    clientLabel: 'Test Klient',
    periodDays: 14,
    goalSteps: 10000,
    goalKcal: 2200,
    rows: makeSampleRows(14)
  });

  assert.ok(!/https?:\/\//i.test(html), 'Generated HTML must contain zero http:// or https:// URLs');
  assert.ok(!/cdn\.|fonts\.googleapis|gstatic\.com/i.test(html), 'No CDN or external font references');
});

test('buildReportHtml never leaks secrets, /exec URLs, or Spreadsheet IDs', () => {
  const dummyToken = 'DUMMY_SECRET_TOKEN_99999999999999999999999999';
  const dummyExec = 'https://script.google.com/macros/s/AKfycbDummyDeployment/exec';
  const dummySheetId = '1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890';

  const html = report.buildReportHtml({
    clientLabel: 'Test Klient',
    periodDays: 14,
    rows: makeSampleRows(14),
    // Pass dummy secrets inside input/config objects to confirm they are ignored
    token: dummyToken,
    STEPS_API_TOKEN: dummyToken,
    webAppUrl: dummyExec,
    spreadsheetId: dummySheetId,
    config: {
      STEPS_API_TOKEN: dummyToken,
      reportFolderId: dummySheetId,
      reportEmail: 'private@example.invalid'
    },
    summary: {
      avgWeightKg: 79.5,
      avgKcal: 2100,
      avgSteps: 9500
    }
  });

  assert.ok(!html.includes(dummyToken), 'Dummy token must never appear in report HTML');
  assert.ok(!html.includes(dummyExec), 'Dummy /exec URL must never appear in report HTML');
  assert.ok(!html.includes(dummySheetId), 'Dummy Spreadsheet/Folder ID must never appear in report HTML');
  assert.ok(!html.includes('private@example.invalid'), 'Private email must never appear in report HTML');
});

test('buildReportHtml structure: @media print, 3 inline SVGs with markers, retention section, weekly table', () => {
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

  const svgMatches = html.match(/<svg\b[^>]*>/g) || [];
  assert.equal(svgMatches.length, 3, 'Must render exactly 3 inline SVG charts');

  // Verify retention code legend and badges appear
  for (const code of ['S', 'C', 'Z', 'A', 'M']) {
    assert.ok(html.includes(`<strong>${code}</strong>`), `Legend must explain retention code ${code}`);
  }
  assert.ok(html.includes('Vysvetlenie skokov na váhe'));
  assert.ok(html.includes('jump-card'), 'Jump explanation cards should be rendered for jumps > +0.4 kg');

  // Verify clean weekly summary table for Gemini Notebook
  assert.ok(html.includes('<table>'));
  assert.ok(html.includes('<thead>'));
  assert.ok(html.includes('<tbody>'));
  assert.ok(html.includes('Gemini Notebook'));
});
