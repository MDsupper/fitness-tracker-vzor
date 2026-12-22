import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

test('JS syntax check passes for app.js and sw.js', () => {
  execFileSync(process.execPath, ['--check', path.join(repoRoot, 'app.js')]);
  execFileSync(process.execPath, ['--check', path.join(repoRoot, 'sw.js')]);
});

test('Strict CSP static audit on index.html', () => {
  const html = read('index.html');

  const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMatch, 'CSP meta tag must exist in index.html');
  assert.ok(!cspMatch[1].includes('unsafe-inline'), 'CSP must NOT allow unsafe-inline');

  // No inline script body
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1, 'index.html should load app.js');
  for (const [, attrs, body] of scripts) {
    assert.ok(/\bsrc=/i.test(attrs), 'Every <script> must have external src');
    assert.equal(body.trim(), '', 'No inline <script> body allowed');
  }

  // No <style> tags, no style="..." attrs, no on*= handlers, no iframe/srcdoc
  assert.ok(!/<style\b/i.test(html), 'No <style> tag allowed in index.html');
  assert.ok(!/\sstyle\s*=/i.test(html), 'No style="..." attribute allowed in index.html');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'No inline on*= handler attribute allowed in index.html');
  assert.ok(!/<iframe\b/i.test(html), 'No <iframe> allowed in index.html');
  assert.ok(!/\bsrcdoc\s*=/i.test(html), 'No srcdoc allowed in index.html');
});

test('CSS guardrail audit on styles.css', () => {
  const rawCss = read('styles.css');
  // Strip CSS comments so comments explaining forbidden rules do not false-positive
  const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

  assert.ok(!/column-reverse/i.test(css), 'column-reverse is forbidden');
  assert.ok(!/row-reverse/i.test(css), 'row-reverse is forbidden');
  assert.ok(!/100dvh/i.test(css), '100dvh is forbidden');
  assert.ok(!/100vh/i.test(css), '100vh is forbidden');
  assert.ok(!/\bitalic\b/i.test(css), 'italic is forbidden');
  assert.ok(!/(?:^|[;{\s])order\s*:/im.test(css), 'CSS order property is forbidden');
  assert.ok(
    !/margin(?:-(?:top|right|bottom|left))?\s*:\s*[^;]*-[0-9]/i.test(css),
    'Negative margins are forbidden'
  );
});

test('DOM IDs referenced by document.getElementById in app.js exist in index.html', () => {
  const html = read('index.html');
  const appJs = read('app.js');

  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const jsIds = [...new Set([...appJs.matchAll(/document\.getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]))];

  assert.ok(jsIds.length > 20, 'Expected many getElementById references');
  const missing = jsIds.filter((id) => !htmlIds.has(id));
  assert.deepEqual(missing, [], `Missing DOM IDs in index.html: ${missing.join(', ')}`);
});

test('sw.js cache version and reload option, localStorage keys, and no real secrets', () => {
  const swJs = read('sw.js');
  const appJs = read('app.js');

  assert.ok(swJs.includes("CACHE_NAME = 'kroky-shell-v9'"), 'sw.js must use kroky-shell-v9');
  assert.ok(/cache\s*:\s*'reload'/.test(swJs), "sw.js must use { cache: 'reload' }");

  for (const key of [
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1'
  ]) {
    assert.ok(appJs.includes(`'${key}'`), `localStorage key ${key} must be preserved verbatim`);
  }

  // Scan repo text files (excluding tests/ and scratch/) for real deployment URLs or Spreadsheet IDs
  const filesToScan = [
    'index.html',
    'styles.css',
    'app.js',
    'sw.js',
    'manifest.json',
    'AGENTS.md',
    'apps-script/Code.gs',
    'apps-script/Report.gs',
    'config/client-config.example.json',
    'docs/SYSTEM_FEATURES.md',
    'docs/SHEET_SCHEMA.md',
    'docs/CLIENT_SETUP_CHECKLIST.md'
  ];

  for (const rel of filesToScan) {
    const content = read(rel);
    // Real Apps Script deployment URLs start with AKfycb...
    assert.ok(!/macros\/s\/AKfycb[A-Za-z0-9_-]{10,}\/exec/.test(content), `Real /exec URL found in ${rel}`);
    // Real Spreadsheet IDs in /spreadsheets/d/...
    assert.ok(!/spreadsheets\/d\/[A-Za-z0-9_-]{25,}/.test(content), `Real Spreadsheet ID found in ${rel}`);
  }
});

test('docs/SYSTEM_FEATURES.md parity audit (modules, API actions, screens, config, AGENTS.md)', () => {
  const appJs = read('app.js');
  const codeGs = read('apps-script/Code.gs');
  const indexHtml = read('index.html');
  const features = read('docs/SYSTEM_FEATURES.md');
  const agents = read('AGENTS.md');
  const exampleCfgRaw = read('config/client-config.example.json');

  // Valid JSON example config
  const exampleCfg = JSON.parse(exampleCfgRaw);
  assert.ok(Array.isArray(exampleCfg.enabledModules));
  assert.ok(exampleCfg.api.webAppUrl.includes('<DEPLOYMENT_ID>'));
  assert.equal(exampleCfg.api.spreadsheetId, '<SPREADSHEET_ID>');

  // AGENTS.md references docs/SYSTEM_FEATURES.md
  assert.ok(agents.includes('docs/SYSTEM_FEATURES.md'));

  // Required sections & F- IDs in docs/SYSTEM_FEATURES.md
  assert.ok(features.includes('Changelog'));
  assert.ok(features.includes('Bezpečnostné'));
  assert.ok(/\|\s*F-\d{3}\s*\|/.test(features));

  // All 10 module IDs across app.js, Code.gs, and docs/SYSTEM_FEATURES.md
  const modules = [
    'steps',
    'weight',
    'sleep',
    'training',
    'kcal',
    'retention_flags',
    'navel_cm',
    'protein_g',
    'resting_hr',
    'menstruation'
  ];
  for (const mod of modules) {
    assert.ok(appJs.includes(`${mod}:`), `Module ${mod} missing in app.js`);
    assert.ok(codeGs.includes(`'${mod}'`), `Module ${mod} missing in Code.gs`);
    assert.ok(features.includes(`\`${mod}\``), `Module ${mod} missing in docs/SYSTEM_FEATURES.md`);
  }

  // All 5 API actions across Code.gs, app.js, and docs/SYSTEM_FEATURES.md
  for (const action of ['get', 'add', 'set', 'setDay', 'report']) {
    assert.ok(codeGs.includes(`'${action}'`), `Action ${action} missing in Code.gs`);
    assert.ok(appJs.includes(`'${action}'`) || appJs.includes(`action: '${action}'`), `Action ${action} missing in app.js`);
    assert.ok(features.includes(`action: '${action}'`), `Action ${action} missing in docs/SYSTEM_FEATURES.md`);
  }

  // Main screens/modes across index.html and docs/SYSTEM_FEATURES.md
  for (const id of [
    'setupView',
    'panelSteps',
    'panelDay',
    'daySimpleView',
    'dayDetailedView',
    'simpleEditorSheet',
    'reportModalBackdrop',
    'bottomNav'
  ]) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Screen/element ${id} missing in index.html`);
    assert.ok(features.includes(id), `Screen/element ${id} missing in docs/SYSTEM_FEATURES.md`);
  }
});
