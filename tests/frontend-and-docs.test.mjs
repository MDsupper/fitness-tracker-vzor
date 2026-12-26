import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

function stripJsComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

test('JS syntax check passes for app.js, training.js, and sw.js', () => {
  execFileSync(process.execPath, ['--check', path.join(repoRoot, 'app.js')]);
  execFileSync(process.execPath, ['--check', path.join(repoRoot, 'training.js')]);
  execFileSync(process.execPath, ['--check', path.join(repoRoot, 'sw.js')]);
});

test('Strict CSP static audit on index.html and v10 report/training markup', () => {
  const html = read('index.html');
  const appJs = read('app.js');

  const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMatch, 'CSP meta tag must exist in index.html');
  assert.ok(!cspMatch[1].includes('unsafe-inline'), 'CSP must NOT allow unsafe-inline');

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 2, 'index.html should load app.js and training.js');
  for (const [, attrs, body] of scripts) {
    assert.ok(/\bsrc=/i.test(attrs), 'Every <script> must have external src');
    assert.equal(body.trim(), '', 'No inline <script> body allowed');
  }
  assert.ok(/src=["']\.\/training\.js["']/i.test(html), 'index.html must load ./training.js');

  assert.ok(!/<style\b/i.test(html), 'No <style> tag allowed in index.html');
  assert.ok(!/\sstyle\s*=/i.test(html), 'No style="..." attribute allowed in index.html');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'No inline on*= handler attribute allowed in index.html');
  assert.ok(!/<iframe\b/i.test(html), 'No <iframe> allowed in index.html');
  assert.ok(!/\bsrcdoc\s*=/i.test(html), 'No srcdoc allowed in index.html');

  assert.ok(!html.includes('id="reportOpenBtn"'), '#reportOpenBtn must be removed from index.html');
  assert.ok(!appJs.includes('openReportInNewWindow'), 'openReportInNewWindow must be removed from app.js');
  assert.ok(!appJs.includes('reportOpenBtn'), 'reportOpenBtn reference must be removed from app.js');

  assert.ok(html.includes('id="panelTraining"'), '#panelTraining must exist in index.html');
  assert.ok(html.includes('id="navTraining"'), '#navTraining must exist in index.html');
  assert.ok(html.includes('id="restTimerBar"'), '#restTimerBar must exist in index.html');
});

test('#setup= onboarding hash parser audit in app.js', () => {
  const rawAppJs = read('app.js');
  const code = stripJsComments(rawAppJs);

  assert.ok(code.includes('#setup='), 'app.js must parse #setup= onboarding hash');
  assert.ok(code.includes('replaceState'), 'app.js must clear #setup= hash via history.replaceState');
  assert.ok(code.includes('normalizeApiUrl'), 'app.js must validate URL via normalizeApiUrl');
  assert.ok(
    !/searchParams\.get\s*\(\s*['"]token['"]\s*\)|\?token=/i.test(code),
    'app.js must NEVER read ?token= query parameter'
  );
});

test('CSS guardrail audit on styles.css', () => {
  const rawCss = read('styles.css');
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

test('DOM IDs referenced by document.getElementById in app.js and training.js exist in index.html', () => {
  const html = read('index.html');
  const appJs = read('app.js');
  const trainingJs = read('training.js');

  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const [fileName, src] of [['app.js', appJs], ['training.js', trainingJs]]) {
    const jsIds = [...new Set([...src.matchAll(/document\.getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]))];
    assert.ok(jsIds.length >= 3, `Expected getElementById references in ${fileName}`);
    const missing = jsIds.filter((id) => !htmlIds.has(id));
    assert.deepEqual(missing, [], `Missing DOM IDs referenced in ${fileName}: ${missing.join(', ')}`);
  }
});

test('sw.js cache version, training.js precache, localStorage keys, and hygiene audit', () => {
  const swJs = read('sw.js');
  const appJs = read('app.js');
  const trainingJs = read('training.js');

  assert.ok(swJs.includes("CACHE_NAME = 'kroky-shell-v10'"), 'sw.js must use kroky-shell-v10');
  assert.ok(swJs.includes("'./training.js'"), 'sw.js must precache ./training.js');
  assert.ok(/cache\s*:\s*'reload'/.test(swJs), "sw.js must use { cache: 'reload' }");

  for (const key of [
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1'
  ]) {
    assert.ok(appJs.includes(`'${key}'`), `localStorage key ${key} must be preserved verbatim in app.js`);
  }
  assert.ok(
    trainingJs.includes("'steps_pwa_training_v1'"),
    'localStorage key steps_pwa_training_v1 must exist in training.js'
  );

  assert.equal(fs.existsSync(path.join(repoRoot, '.impeccable')), false, '.impeccable/ must not exist');
  assert.equal(fs.existsSync(path.join(repoRoot, '.nojekyll')), true, '.nojekyll must exist for GitHub Pages');

  const filesToScan = [
    'index.html',
    'styles.css',
    'app.js',
    'training.js',
    'sw.js',
    'manifest.json',
    'AGENTS.md',
    'apps-script/Code.gs',
    'apps-script/Report.gs',
    'config/client-config.example.json',
    'docs/SYSTEM_FEATURES.md',
    'docs/SHEET_SCHEMA.md',
    'docs/CLIENT_SETUP_CHECKLIST.md',
    'tests/mock-server.mjs'
  ];

  for (const rel of filesToScan) {
    const content = read(rel);
    assert.ok(!/macros\/s\/AKfycb[A-Za-z0-9_-]{10,}\/exec/.test(content), `Real /exec URL found in ${rel}`);
    assert.ok(!/spreadsheets\/d\/[A-Za-z0-9_-]{25,}/.test(content), `Real Spreadsheet ID found in ${rel}`);
    assert.ok(!/[CH]:\\/.test(content), `Absolute Windows path found in ${rel}`);
    assert.ok(!/\bmatrix\b/i.test(content), `Forbidden "Matrix" reference found in ${rel}`);
    assert.ok(!/\bmcgill\b/i.test(content), `Forbidden "McGill" reference found in ${rel}`);
    assert.ok(!/lumb[aá]l/i.test(content), `Forbidden "lumbál" reference found in ${rel}`);
  }
});

test('v10.0.1 gym UX guards: AudioContext, wakeLock, Array exercises, restTimerProgress, and strict 5 localStorage keys', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const trainingJs = stripJsComments(read('training.js'));

  assert.ok(trainingJs.includes('AudioContext'), 'training.js must support AudioContext timer tones');
  assert.ok(trainingJs.includes('wakeLock'), 'training.js must support Wake Lock AOD');
  assert.ok(
    /Array\.isArray\(\s*[a-zA-Z0-9_.]*exercises\s*\)/.test(trainingJs),
    'training.js must handle Array.isArray(entry.exercises) from Code.gs'
  );

  assert.ok(/<progress\b/i.test(html), 'index.html must include native <progress> element');
  assert.ok(html.includes('id="restTimerProgress"'), 'index.html must include #restTimerProgress');

  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);

  for (const [fileName, src] of [['app.js', appJs], ['training.js', trainingJs]]) {
    const constMap = new Map();
    for (const m of src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*['"]([^'"]+)['"]/g)) {
      constMap.set(m[1], m[2]);
    }

    const setItemCalls = [...src.matchAll(/localStorage\.setItem\s*\(\s*([^,\)]+)/g)];
    assert.ok(setItemCalls.length >= 1, `Expected localStorage.setItem calls in ${fileName}`);
    for (const m of setItemCalls) {
      const rawArg = m[1].trim();
      const litMatch = rawArg.match(/^['"]([^'"]+)['"]$/);
      const resolvedKey = litMatch ? litMatch[1] : constMap.get(rawArg);
      assert.ok(
        resolvedKey && allowedKeys.has(resolvedKey),
        `Unexpected localStorage.setItem key "${rawArg}" (resolved: "${resolvedKey}") in ${fileName}`
      );
    }

    for (const m of src.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
      assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" found in ${fileName}`);
    }
  }
});

test('docs/SYSTEM_FEATURES.md, SHEET_SCHEMA.md, config example, and AGENTS.md parity audit (v10.0.0 7-sheet)', () => {
  const appJs = read('app.js');
  const trainingJs = read('training.js');
  const codeGs = read('apps-script/Code.gs');
  const indexHtml = read('index.html');
  const features = read('docs/SYSTEM_FEATURES.md');
  const sheetSchema = read('docs/SHEET_SCHEMA.md');
  const agents = read('AGENTS.md');
  const exampleCfgRaw = read('config/client-config.example.json');

  const exampleCfg = JSON.parse(exampleCfgRaw);
  assert.ok(Array.isArray(exampleCfg.enabledModules));
  assert.ok(exampleCfg.api.webAppUrl.includes('<DEPLOYMENT_ID>'));
  assert.equal(exampleCfg.api.spreadsheetId, '<SPREADSHEET_ID>');
  assert.ok('coachTone' in exampleCfg, 'client-config.example.json must include coachTone');
  assert.ok('goalType' in exampleCfg, 'client-config.example.json must include goalType');
  assert.ok('activityProfile' in exampleCfg, 'client-config.example.json must include activityProfile');
  assert.ok('dietMode' in exampleCfg, 'client-config.example.json must include dietMode');
  assert.ok('mealStructure' in exampleCfg, 'client-config.example.json must include mealStructure');
  assert.ok('maintenanceKcal' in exampleCfg, 'client-config.example.json must include maintenanceKcal');
  assert.ok('proteinMinG' in exampleCfg, 'client-config.example.json must include proteinMinG');
  assert.ok('proteinMaxG' in exampleCfg, 'client-config.example.json must include proteinMaxG');
  assert.ok('restaurantLunchMode' in exampleCfg, 'client-config.example.json must include restaurantLunchMode');
  assert.ok('restaurantLunchPerWeek' in exampleCfg, 'client-config.example.json must include restaurantLunchPerWeek');
  assert.equal(exampleCfg.adherenceMinDays14, 11, 'client-config.example.json must include adherenceMinDays14: 11');
  assert.ok('wheyAvailable' in exampleCfg, 'client-config.example.json must include wheyAvailable');
  assert.ok(exampleCfg.training && typeof exampleCfg.training === 'object');
  assert.equal(exampleCfg.report?.enableEmailReport, false, 'report.enableEmailReport must be false');

  assert.ok(agents.includes('docs/SYSTEM_FEATURES.md'));
  assert.ok(agents.includes('training.js'));
  assert.ok(agents.includes('kroky-shell-v10'));
  assert.ok(agents.includes('steps_pwa_training_v1'));

  assert.ok(features.includes('Changelog'));
  assert.ok(features.includes('Bezpečnostné'));
  assert.ok(features.includes('Backlog po freeze 3. 1. 2027'), 'docs/SYSTEM_FEATURES.md must include Backlog po freeze 3. 1. 2027 section');
  assert.ok(/\|\s*F-\d{3}\s*\|/.test(features));

  // 7 kanonických hárkov
  for (const sheet of ['Config', 'Data', 'Sets', 'Program', 'Body_Measures', 'Settings_History', 'Coach_Summary']) {
    assert.ok(codeGs.includes(`'${sheet}'`), `Sheet ${sheet} missing in Code.gs`);
    assert.ok(sheetSchema.includes(sheet), `Sheet ${sheet} missing in docs/SHEET_SCHEMA.md`);
    assert.ok(features.includes(sheet), `Sheet ${sheet} missing in docs/SYSTEM_FEATURES.md`);
    assert.ok(agents.includes(sheet), `Sheet ${sheet} missing in AGENTS.md`);
  }
  assert.ok(sheetSchema.includes('load_kg'), 'docs/SHEET_SCHEMA.md must document load_kg');
  assert.ok(sheetSchema.includes('effective_from'), 'docs/SHEET_SCHEMA.md must document Settings_History.effective_from');

  // 10 modulov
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

  // 9 API akcií
  for (const action of [
    'get',
    'add',
    'set',
    'setDay',
    'getTraining',
    'saveTraining',
    'saveActivity',
    'refreshCoachSummary',
    'report'
  ]) {
    assert.ok(codeGs.includes(`'${action}'`), `Action ${action} missing in Code.gs`);
    assert.ok(
      appJs.includes(`'${action}'`) || trainingJs.includes(`'${action}'`) || action === 'refreshCoachSummary',
      `Action ${action} missing in app.js/training.js`
    );
    assert.ok(features.includes(`action: '${action}'`), `Action ${action} missing in docs/SYSTEM_FEATURES.md`);
  }

  // Hlavné obrazovky a prvky
  for (const id of [
    'setupView',
    'panelSteps',
    'panelDay',
    'panelTraining',
    'daySimpleView',
    'dayDetailedView',
    'simpleEditorSheet',
    'reportModalBackdrop',
    'bottomNav',
    'restTimerBar'
  ]) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Screen/element ${id} missing in index.html`);
    assert.ok(features.includes(id), `Screen/element ${id} missing in docs/SYSTEM_FEATURES.md`);
  }
});
