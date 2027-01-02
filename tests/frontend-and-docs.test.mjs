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

  assert.ok(swJs.includes("CACHE_NAME = 'kroky-shell-v21'"), 'sw.js must use kroky-shell-v21');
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

test('Bottom-up module selection: 5 localStorage keys, all 10 modules in index.html/app.js, hasUserModuleOverride, reset-to-sheet, and training guard', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const trainingJs = stripJsComments(read('training.js'));

  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const [fileName, src] of [['app.js', appJs], ['training.js', trainingJs]]) {
    for (const m of src.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
      assert.ok(allowedKeys.has(m[0]), `Unexpected localStorage key "${m[0]}" in ${fileName}`);
    }
  }
  assert.equal(allowedKeys.size, 5, 'Exactly 5 localStorage keys must be preserved');

  const modules = [
    'steps',
    'weight',
    'sleep',
    'kcal',
    'protein_g',
    'resting_hr',
    'navel_cm',
    'retention_flags',
    'training',
    'menstruation'
  ];
  for (const mod of modules) {
    assert.ok(appJs.includes(`${mod}:`), `Module ${mod} missing in MODULE_REGISTRY in app.js`);
    assert.ok(html.includes(`data-module-toggle="${mod}"`), `Module toggle ${mod} missing in index.html`);
    assert.ok(html.includes(`data-track-module="${mod}"`), `Module item ${mod} missing in index.html`);
  }

  for (const id of [
    'modulesModalBackdrop',
    'dayModulesBtn',
    'setupModulesBtn',
    'modulesPresetMinBtn',
    'modulesPresetStandardBtn',
    'modulesPresetAllBtn',
    'modulesResetBtn',
    'modulesStatusNote'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing module selector element #${id} in index.html`);
  }

  assert.ok(appJs.includes('hasUserModuleOverride'), 'app.js must track hasUserModuleOverride');
  assert.ok(appJs.includes('userEnabledModules'), 'app.js must persist userEnabledModules');
  assert.ok(appJs.includes('serverEnabledModules'), 'app.js must keep serverEnabledModules for reset');
  assert.ok(appJs.includes('resetModulesToServer'), 'app.js must expose resetModulesToServer');
  assert.ok(
    /applyServerSnapshot[\s\S]*?state\.hasUserModuleOverride/.test(appJs),
    'applyServerSnapshot must respect hasUserModuleOverride'
  );
  assert.ok(
    /setUserEnabledModules[\s\S]*?onProfileUpdated/.test(appJs),
    'setUserEnabledModules must notify KrokyTraining.onProfileUpdated when training changes'
  );
  assert.ok(
    /resetModulesToServer[\s\S]*?onProfileUpdated/.test(appJs),
    'resetModulesToServer must notify KrokyTraining.onProfileUpdated when training changes'
  );

  assert.ok(trainingJs.includes('isTrainingModuleEnabled'), 'training.js must check isModuleEnabled("training")');
  assert.ok(
    /isTrainingModuleEnabled[\s\S]*?stopRestTimer[\s\S]*?releaseWakeLock/.test(trainingJs),
    'training.js must stop timer and release wake lock when training module is disabled'
  );
});

test('batch_exact meal slots (R/O/S/V) and optional macros (Kcal, B, S, T) audit', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const codeGs = read('apps-script/Code.gs');

  assert.ok(appJs.includes('batch_exact'), 'app.js must support batch_exact mealStructure');
  assert.ok(appJs.includes('mealCodes'), 'app.js must support mealCodes');
  assert.ok(appJs.includes('carbsG'), 'app.js must support carbsG');
  assert.ok(appJs.includes('fatG'), 'app.js must support fatG');
  assert.ok(codeGs.includes('carbs_g'), 'Code.gs must support carbs_g');
  assert.ok(codeGs.includes('fat_g'), 'Code.gs must support fat_g');
  assert.ok(codeGs.includes('meal_codes'), 'Code.gs must support meal_codes');

  assert.ok(appJs.includes('serializeMealSlots'), 'app.js must serialize R/O/S/V slots into mealCodes');
  assert.ok(appJs.includes('parseMealCodesToSlots'), 'app.js must parse mealCodes back into R/O/S/V slots');

  const optionalInputIds = [
    'mealSlotR',
    'mealSlotO',
    'mealSlotS',
    'mealSlotV',
    'mealCodesRawInput',
    'batchKcalInput',
    'batchProteinInput',
    'batchCarbsInput',
    'batchFatInput',
    'optCarbsInput',
    'optFatInput'
  ];

  for (const id of optionalInputIds) {
    assert.ok(html.includes(`id="${id}"`), `Optional field #${id} must exist in index.html`);
    const tagMatch = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
    assert.ok(tagMatch, `<input id="${id}"> tag must exist in index.html`);
    assert.ok(!/\brequired\b/i.test(tagMatch[0]), `Optional field #${id} must NOT have required attribute`);
  }

  for (const id of ['batchExactCard', 'optionalMacrosCard', 'mealCodesFallbackWrap', 'mealStructureSwitch']) {
    assert.ok(html.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }

  const kcalPos = html.indexOf('id="batchKcalInput"');
  const proteinPos = html.indexOf('id="batchProteinInput"');
  const carbsPos = html.indexOf('id="batchCarbsInput"');
  const fatPos = html.indexOf('id="batchFatInput"');
  assert.ok(
    kcalPos < proteinPos && proteinPos < carbsPos && carbsPos < fatPos,
    'batch_exact macro inputs must appear in order: Kcal, Bielkoviny, Sacharidy, Tuky'
  );
});

test('Module ordering (moduleOrder) and protein_g vs macros deduplication audit with strict 5 localStorage keys', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const m of appJs.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
    assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" in app.js`);
  }

  assert.ok(appJs.includes('moduleOrder'), 'app.js must persist moduleOrder inside steps_pwa_snapshot_v2');
  assert.ok(appJs.includes('DEFAULT_MODULE_ORDER'), 'app.js must define DEFAULT_MODULE_ORDER');
  assert.ok(appJs.includes('moveModuleOrder'), 'app.js must expose moveModuleOrder');
  assert.ok(appJs.includes('applyModuleOrderToDom'), 'app.js must reorder Deň DOM nodes via JS');
  assert.ok(!/(?:^|[;{\s])order\s*:/im.test(css), 'CSS order property remains strictly forbidden');

  assert.ok(appJs.includes('isStandaloneProteinHidden'), 'app.js must deduplicate standalone protein_g in batch_exact');
  assert.ok(appJs.includes('buildUnifiedMacroDayPatch'), 'app.js must unify protein_g and macros in setDay patch');

  const modules = [
    'steps',
    'weight',
    'kcal',
    'sleep',
    'protein_g',
    'resting_hr',
    'navel_cm',
    'retention_flags',
    'training',
    'menstruation'
  ];
  for (const mod of modules) {
    assert.ok(html.includes(`data-module-move="${mod}"`), `Order controls missing for module ${mod} in index.html`);
  }
  assert.ok(html.includes('id="activityCard"'), '#activityCard must exist for Deň reordering');
  assert.ok(html.includes('id="dayModulesBar"'), '#dayModulesBar must exist as anchor for Deň reordering');
});

test('kcal vs batch_exact macros deduplication, unified setDay patch, no required, and strict 5 localStorage keys', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));

  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const m of appJs.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
    assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" in app.js`);
  }

  assert.ok(appJs.includes('isStandaloneKcalHidden'), 'app.js must deduplicate standalone kcal in batch_exact');
  assert.ok(html.includes('id="moduleSub_kcal"'), '#moduleSub_kcal must exist in index.html');
  assert.ok(
    /isStandaloneKcalHidden[\s\S]*?simpleKcalCard\.hidden\s*=\s*true/.test(appJs),
    'applyModuleVisibility must hide duplicate simpleKcalCard in batch_exact'
  );
  assert.ok(
    /isStandaloneKcalHidden[\s\S]*?detailedKcalCard\.hidden\s*=\s*true/.test(appJs) &&
    appJs.includes('#dayDetailedView > [data-module="kcal"]'),
    'applyModuleVisibility must hide duplicate detailed kcal card in batch_exact'
  );

  for (const id of ['batchKcalInput', 'batchProteinInput', 'batchCarbsInput', 'batchFatInput', 'optCarbsInput', 'optFatInput']) {
    const tagMatch = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
    assert.ok(tagMatch, `<input id="${id}"> must exist`);
    assert.ok(!/\brequired\b/i.test(tagMatch[0]), `Optional macro/kcal field #${id} must NOT have required`);
  }

  // Behaviorálny test buildUnifiedMacroDayPatch priamo z app.js
  const fnStart = appJs.indexOf('function buildUnifiedMacroDayPatch(');
  const fnEnd = appJs.indexOf('function normalizeWorkoutLabels(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart, 'buildUnifiedMacroDayPatch must be extractable from app.js');
  const ctx = {
    toFiniteOrNull: (v) => (v === null || v === undefined || v === '') ? null : (isFinite(Number(v)) ? Number(v) : null)
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(fnStart, fnEnd), ctx);

  // Čiastočné uloženie sacharidov zachová kcal aj proteinG
  const p1 = ctx.buildUnifiedMacroDayPatch({ carbsG: 180 }, { kcal: 2150, proteinG: 155 });
  assert.equal(p1.carbsG, 180);
  assert.equal(p1.kcal, 2150);
  assert.equal(p1.proteinG, 155);

  // Čiastočné uloženie proteinG zachová kcal (neprepíše ho na null)
  const p2 = ctx.buildUnifiedMacroDayPatch({ proteinG: 160 }, { kcal: 2150, proteinG: 155 });
  assert.equal(p2.proteinG, 160);
  assert.equal(p2.kcal, 2150);

  // Čiastočné uloženie kcal zachová proteinG
  const p3 = ctx.buildUnifiedMacroDayPatch({ kcal: 2200 }, { kcal: 2150, proteinG: 155 });
  assert.equal(p3.kcal, 2200);
  assert.equal(p3.proteinG, 155);

  // Explicitné vymazanie kcal alebo proteinG na null musí zostať null
  const p4 = ctx.buildUnifiedMacroDayPatch({ kcal: null }, { kcal: 2150, proteinG: 155 });
  assert.equal(p4.kcal, null);
  assert.equal(p4.proteinG, 155);

  const p5 = ctx.buildUnifiedMacroDayPatch({ proteinG: null }, { kcal: 2150, proteinG: 155 });
  assert.equal(p5.proteinG, null);
  assert.equal(p5.kcal, 2150);

  // Prázdne hodnoty sa nevkladajú a nemakro zmena sa neovplyvní
  const p6 = ctx.buildUnifiedMacroDayPatch({ carbsG: 120 }, { kcal: null, proteinG: null });
  assert.equal('kcal' in p6, false);
  assert.equal('proteinG' in p6, false);

  const p7 = ctx.buildUnifiedMacroDayPatch({ weight: 88.5 }, { kcal: 2150, proteinG: 155 });
  assert.equal('kcal' in p7, false);
  assert.equal('proteinG' in p7, false);
});

test('Unified Deň moduleOrder rendering and batch_exact visibility linked to enabled kcal/protein_g modules', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  for (const id of [
    'batchGoalSummary',
    'batchPrimaryMacrosGrid',
    'batchKcalField',
    'batchProteinField',
    'batchExtraMacrosDetails',
    'batchExtraMacrosGrid',
    'batchCarbsField',
    'batchFatField'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }

  assert.ok(/<details\b[^>]*id="batchExtraMacrosDetails"/i.test(html), 'Sacharidy a tuky must be collapsible via <details>');
  assert.ok(
    /batchKcalField\.hidden\s*=\s*!kcalEnabled/.test(appJs),
    'batchKcalField must be hidden when kcal module is disabled'
  );
  assert.ok(
    /batchProteinField\.hidden\s*=\s*!proteinEnabled/.test(appJs),
    'batchProteinField must be hidden when protein_g module is disabled'
  );
  assert.ok(
    /applyModuleOrderToDom[\s\S]*?batchPrimaryMacrosGrid[\s\S]*?batchExactCard/.test(appJs),
    'applyModuleOrderToDom must order batchPrimaryMacrosGrid and batchExactCard according to moduleOrder'
  );
  assert.ok(!/(?:^|[;{\s])order\s*:/im.test(css), 'CSS order property must remain forbidden');
  for (const id of ['batchKcalInput', 'batchProteinInput', 'batchCarbsInput', 'batchFatInput', 'mealSlotR', 'mealSlotO', 'mealSlotS', 'mealSlotV']) {
    const tagMatch = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
    assert.ok(tagMatch && !/\brequired\b/i.test(tagMatch[0]), `#${id} must exist without required attribute`);
  }
});

test('Deň exact 1:1 moduleOrder interleaving for training (AKTIVITA) and navel_cm in both simple and detailed modes', () => {
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  assert.ok(
    /\.simple-grid\s*>\s*\.day-card\s*\{[\s\S]*?grid-column:\s*1\s*\/\s*-1/.test(css),
    '.simple-grid > .day-card must span full row so activityCard/retentionCard/batchExactCard can interleave with navel_cm'
  );
  assert.ok(appJs.includes('function buildDayNodes('), 'applyModuleOrderToDom must use buildDayNodes for exact 1:1 Deň order');
  assert.ok(appJs.includes('detailedNavelCard'), 'app.js must track detailedNavelCard explicitly');
  assert.ok(appJs.includes("modId === 'training'"), 'buildDayNodes must place training/activityCard according to state.moduleOrder');
  assert.ok(appJs.includes("modId === 'navel_cm'"), 'buildDayNodes must place navel_cm according to state.moduleOrder');
  assert.ok(
    /function switchDayMode[\s\S]*?render\(\);/.test(appJs),
    'switchDayMode must re-run render() so shared cards move to active mode container'
  );
});

test('Unified 3-step onboarding/profile questionnaire: Settings accessibility, strict 5 localStorage keys, no required, safe setConfig patch, and visible sync error state', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const trainingJs = stripJsComments(read('training.js'));

  // 1. Settings entry point ("Upraviť dotazník / profil") and shared 3-step modal
  const setupViewMatch = html.match(/<section[^>]*id="setupView"[\s\S]*?<\/section>/i);
  assert.ok(setupViewMatch, '#setupView must exist in index.html');
  assert.ok(
    setupViewMatch[0].includes('id="setupOnboardingBtn"') &&
    setupViewMatch[0].includes('Upraviť dotazník / profil') &&
    setupViewMatch[0].includes('aria-controls="onboardingModalBackdrop"'),
    '#setupView (Nastavenia) must expose #setupOnboardingBtn ("Upraviť dotazník / profil") linked to #onboardingModalBackdrop'
  );

  for (const id of [
    'onboardingModalBackdrop',
    'onboardingForm',
    'onboardingStepTab1',
    'onboardingStepTab2',
    'onboardingStepTab3',
    'onboardingStep1',
    'onboardingStep2',
    'onboardingStep3',
    'onbClientLabel',
    'onbGoalTypeGroup',
    'onbGoalSteps',
    'onbGoalKcal',
    'onbGoalProtein',
    'onbMaintenanceKcal',
    'onbStartWeight',
    'onbTargetWeight',
    'onbHeightCm',
    'onbModulesList',
    'onbMealModeGroup',
    'onbDietModeGroup',
    'onbActivityProfileGroup',
    'onbPlannedWorkouts',
    'onbCoachToneGroup',
    'onboardingValidationSummary',
    'onboardingSyncStatus',
    'onboardingBackBtn',
    'onboardingNextBtn',
    'onboardingSaveBtn'
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing onboarding element #${id} in index.html`);
  }

  // 2. Zero required attributes inside the onboarding questionnaire
  const modalStart = html.indexOf('id="onboardingModalBackdrop"');
  const nextModalStart = html.indexOf('id="modalBackdrop"');
  assert.ok(modalStart !== -1 && nextModalStart > modalStart, 'onboardingModalBackdrop block must be extractable');
  const onboardingHtml = html.slice(modalStart, nextModalStart);
  assert.ok(/<form\b[^>]*id="onboardingForm"[^>]*\bnovalidate\b/i.test(onboardingHtml), '#onboardingForm must have novalidate');
  const onboardingInputs = [...onboardingHtml.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)];
  assert.ok(onboardingInputs.length >= 18, 'Expected onboarding text/number and module checkbox inputs');
  for (const [tag] of onboardingInputs) {
    assert.ok(!/\brequired\b/i.test(tag), `Onboarding field must NOT have required attribute: ${tag}`);
  }

  // 3. Strict preservation of exactly 5 localStorage keys
  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const [fileName, src] of [['app.js', appJs], ['training.js', trainingJs]]) {
    for (const m of src.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
      assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" in ${fileName}`);
    }
  }
  assert.equal(allowedKeys.size, 5, 'Exactly 5 localStorage keys must be preserved');

  // 4. Wiring checks: auto-open, Settings open, setConfig call, non-silent error handling, immediate render()
  assert.ok(
    /setupOnboardingBtn[\s\S]*?openOnboardingModal\s*\(\s*'settings'\s*\)/.test(appJs),
    '#setupOnboardingBtn must open shared onboarding modal in settings mode'
  );
  assert.ok(
    /isConfigUnpopulated[\s\S]*?openOnboardingModal\s*\(\s*'onboarding'\s*\)/.test(appJs),
    'Unpopulated Config / first connection must auto-open onboarding modal'
  );
  assert.ok(
    /action:\s*'setConfig'/.test(appJs),
    'saveOnboardingProfile must send action: setConfig'
  );
  assert.ok(
    /applyOnboardingPatchLocally[\s\S]*?render\(\);/.test(appJs),
    'applyOnboardingPatchLocally must immediately re-render Deň after saving'
  );
  assert.ok(
    /setOnboardingSyncStatus\s*\(\s*'error'/.test(appJs),
    'Sync failure must display an explicit error state (never fail silently)'
  );

  // 5. Behavioral vm test of validateOnboardingField, buildSafeSetConfigPatch, and isConfigUnpopulated
  const fnStart = appJs.indexOf('function validateOnboardingField(');
  const fnEnd = appJs.indexOf('function parseLunchFlags(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart, 'Onboarding pure helpers must be extractable from app.js');

  const ALLOWED_CLIENT_CONFIG_KEYS = [
    'client_label', 'goal_type', 'start_weight_kg', 'target_weight_kg', 'height_cm', 'birth_year', 'sex',
    'goal_steps', 'max_steps', 'goal_kcal', 'maintenance_kcal', 'goal_protein_g', 'protein_min_g', 'protein_max_g',
    'enabled_modules', 'moduleOrder', 'meal_structure', 'meal_mode', 'diet_mode', 'activity_profile',
    'restaurant_lunch_mode', 'restaurant_lunch_per_week', 'adherence_min_days_14', 'whey_available',
    'planned_workouts_per_week', 'training_split', 'workout_labels', 'coach_tone', 'report_folder_id', 'report_email'
  ];
  const FORBIDDEN_CONFIG_KEYS = [
    'token', 'STEPS_API_TOKEN', 'api_token', 'schema_version', 'api_version', 'version',
    'cycle_start', 'timezone'
  ];
  const DEFAULT_MODULE_ORDER = [
    'steps', 'weight', 'kcal', 'sleep', 'protein_g', 'resting_hr', 'navel_cm', 'retention_flags', 'training', 'menstruation'
  ];
  const ctx = {
    ALLOWED_CLIENT_CONFIG_KEYS,
    FORBIDDEN_CONFIG_KEYS,
    ALLOWED_GOAL_TYPES: ['redukcia', 'rekompozicia', 'objem', 'udrzanie'],
    ALLOWED_COACH_TONES: ['kombinovany', 'podporny', 'analyticky', 'ultra_prisny'],
    ALLOWED_MEAL_STRUCTURES: ['batch_exact', 'hybrid_anchors', 'family_flexible'],
    ALLOWED_DIET_MODES: ['flat', 'carb_cycling', '5_2_maintenance'],
    ALLOWED_ACTIVITY_PROFILES: ['steps_only', 'home_light', 'other_sport', 'gym'],
    formatNum: (n) => String(Math.round(n)),
    toFiniteOrNull: (v) => (v === null || v === undefined || v === '') ? null : (isFinite(Number(v)) ? Number(v) : null),
    normalizeEnumOrNull: (raw, allowed) => {
      const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      return allowed.indexOf(v) !== -1 ? v : null;
    },
    sanitizeEnabledModulesStrict: (list) => {
      const validSet = new Set(DEFAULT_MODULE_ORDER);
      return Array.isArray(list) ? list.filter((x) => validSet.has(x)) : [];
    },
    normalizeModuleOrder: (raw) => {
      const out = [];
      if (Array.isArray(raw)) {
        for (const x of raw) if (DEFAULT_MODULE_ORDER.includes(x) && !out.includes(x)) out.push(x);
      }
      for (const x of DEFAULT_MODULE_ORDER) if (!out.includes(x)) out.push(x);
      return out;
    }
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(fnStart, fnEnd), ctx);

  // Empty values never block saving
  for (const field of ['client_label', 'goal_steps', 'goal_kcal', 'maintenance_kcal', 'goal_protein_g', 'start_weight_kg', 'target_weight_kg', 'height_cm', 'planned_workouts_per_week']) {
    const emptyRes = ctx.validateOnboardingField(field, '', 100000);
    assert.equal(emptyRes.valid, true, `Empty value for ${field} must be valid`);
    assert.equal(emptyRes.value, null);
  }
  assert.equal(ctx.validateOnboardingField('goal_steps', 'abc', 100000).valid, false);
  assert.equal(ctx.validateOnboardingField('goal_steps', '9500', 100000).value, 9500);

  // Safe setConfig patch strips all technical keys and maps all profile keys
  const patch = ctx.buildSafeSetConfigPatch({
    client_label: 'Alex',
    goal_type: 'redukcia',
    goal_steps: '9000',
    goal_kcal: '2100',
    goal_protein_g: '200',
    enabled_modules: ['steps', 'weight', 'kcal'],
    moduleOrder: ['kcal', 'steps', 'weight'],
    meal_mode: 'batch_exact',
    diet_mode: '5_2_maintenance',
    activity_profile: 'gym',
    coach_tone: 'analyticky',
    token: 'attacker_token_should_never_pass',
    STEPS_API_TOKEN: 'attacker_secret',
    schema_version: '999',
    cycle_start: '2020-01-01',
    timezone: 'UTC'
  }, 100000);

  assert.equal(patch.client_label, 'Alex');
  assert.equal(patch.goal_type, 'redukcia');
  assert.equal(patch.goal_steps, 9000);
  assert.equal(patch.goal_kcal, 2100);
  assert.equal(patch.goal_protein_g, 200);
  assert.deepEqual(Array.from(patch.enabled_modules), ['steps', 'weight', 'kcal']);
  assert.equal(patch.moduleOrder[0], 'kcal');
  assert.equal(patch.meal_structure, 'batch_exact');
  assert.equal(patch.coach_tone, 'analyticky');
  for (const forbidden of ['token', 'STEPS_API_TOKEN', 'schema_version', 'cycle_start', 'timezone']) {
    assert.equal(forbidden in patch, false, `Technical field "${forbidden}" must NEVER be included in setConfig patch`);
  }

  assert.equal(ctx.isConfigUnpopulated({ configPopulated: false }), true);
  assert.equal(ctx.isConfigUnpopulated({ configPopulated: true }), false);
  assert.equal(ctx.isConfigUnpopulated({ clientLabel: 'Klient' }), true);
  assert.equal(ctx.isConfigUnpopulated({ clientLabel: 'Alex' }), false);
});

test('Training screen ergonomics: single ← Kroky return pill, no duplicate bars, secondary modal (KROKY_PROGRAM_V1/split/timer), and strict 5 localStorage keys', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const trainingJs = stripJsComments(read('training.js'));

  // 1. Extract #panelTraining section and verify single return pill (← Kroky)
  const panelStart = html.indexOf('id="panelTraining"');
  const editorStart = html.indexOf('id="simpleEditorBackdrop"');
  assert.ok(panelStart !== -1 && editorStart > panelStart, '#panelTraining block must exist');
  const panelHtml = html.slice(panelStart, editorStart);

  const backPills = [...panelHtml.matchAll(/class="[^"]*\btraining-back-pill\b[^"]*"/g)];
  assert.equal(backPills.length, 1, 'Training mode must have EXACTLY ONE return pill (.training-back-pill)');
  assert.ok(panelHtml.includes('id="trainingTopbar"'), '#trainingTopbar must exist inside #panelTraining');
  assert.ok(panelHtml.includes('id="trainingBackPill"'), '#trainingBackPill must exist inside #panelTraining');
  assert.ok(panelHtml.includes('← Kroky'), 'Training return pill must show "← Kroky"');
  assert.ok(panelHtml.includes('id="trainingManageBtn"'), '#trainingManageBtn must open secondary management modal');

  // 2. Duplicate global chrome hidden in training mode; distracting tools moved out of #gymTrainingWrap
  assert.ok(
    /appTopbar\.hidden\s*=\s*isTraining/.test(appJs) && /dateSegmented\.hidden\s*=\s*isTraining/.test(appJs),
    'app.js must hide #appTopbar and #dateSegmented when in training mode to prevent duplicate bars'
  );
  assert.ok(!panelHtml.includes('id="trainingToolsPanel"'), '#trainingToolsPanel must NOT clutter #panelTraining');
  assert.ok(!panelHtml.includes('id="trainingViewToggleBtn"'), '#trainingViewToggleBtn must be moved to secondary modal');
  assert.ok(!panelHtml.includes('id="trainingCustomRow"'), '#trainingCustomRow must be moved to secondary modal');

  // 3. Secondary modal contains KROKY_PROGRAM_V1 import, split editor, and timer settings (zero required)
  const modalStart = html.indexOf('id="trainingManageModalBackdrop"');
  const nextModalStart = html.indexOf('id="onboardingModalBackdrop"');
  assert.ok(modalStart !== -1 && nextModalStart > modalStart, '#trainingManageModalBackdrop must exist');
  const manageModalHtml = html.slice(modalStart, nextModalStart);
  for (const id of [
    'trainingManageCloseBtn',
    'trainingImportInput',
    'trainingImportApplyBtn',
    'trainingImportExampleBtn',
    'trainingImportStatus',
    'trainingSplitInput',
    'trainingLabelsInput',
    'trainingSplitSaveBtn',
    'trainingCustomRow',
    'trainingCustomInput',
    'trainingCustomApplyBtn',
    'trainingViewToggleBtn',
    'trainingToolsPanel',
    'trainingSoundToggleBtn',
    'trainingVolumeInput',
    'trainingAodAutoBtn',
    'trainingExportCsvBtn'
  ]) {
    assert.ok(manageModalHtml.includes(`id="${id}"`), `Secondary training modal must contain #${id}`);
  }
  assert.ok(manageModalHtml.includes('KROKY_PROGRAM_V1'), 'Secondary modal must document KROKY_PROGRAM_V1 import');
  for (const [tag] of manageModalHtml.matchAll(/<(?:input|textarea|select)\b[^>]*>/gi)) {
    assert.ok(!/\brequired\b/i.test(tag), `Secondary training modal input must NOT have required: ${tag}`);
  }

  // 4. Collapsible optional warmup/ramping and preserved Sets save/history
  assert.ok(trainingJs.includes('warmup-details'), 'Warmup/ramping must be collapsible (.warmup-details)');
  assert.ok(trainingJs.includes("action: 'getTraining'"), 'training.js must keep getTraining Sets history');
  assert.ok(trainingJs.includes('enqueueTrainingOp'), 'training.js must keep saveTraining back-write via enqueueTrainingOp');

  // 5. Behavioral check of parseKrokyProgramV1 (JSON + line format)
  const fnStart = trainingJs.indexOf('function parseKrokyProgramV1(');
  const fnEnd = trainingJs.indexOf('function selectWorkoutLabel(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart, 'parseKrokyProgramV1 must be extractable from training.js');
  const ctx = {
    parseIntValue: (raw) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const n = parseInt(String(raw).trim(), 10);
      return Number.isFinite(n) ? n : null;
    },
    parseDecimal: (raw) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const n = Number(String(raw).trim().replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    },
    round1: (n) => Math.round(n * 10) / 10,
    normalizeLabels: (raw) => {
      const arr = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(',') : []);
      return arr.map((s) => String(s || '').trim()).filter(Boolean);
    }
  };
  vm.createContext(ctx);
  vm.runInContext(trainingJs.slice(fnStart, fnEnd), ctx);

  const lineRes = ctx.parseKrokyProgramV1([
    'KROKY_PROGRAM_V1',
    'SPLIT: Upper/Lower',
    'Upper A | Tlak na lavičke | 3 | 8-10 | 120 | Full ramp',
    'Lower A | Drep s činkou | 3 | 6-8 | 150 | 2x aklim'
  ].join('\n'));
  assert.equal(lineRes.ok, true);
  assert.equal(lineRes.split, 'Upper/Lower');
  assert.equal(lineRes.exerciseCount, 2);
  assert.deepEqual(Array.from(lineRes.workoutLabels), ['Upper A', 'Lower A']);

  const jsonRes = ctx.parseKrokyProgramV1(JSON.stringify({
    format: 'KROKY_PROGRAM_V1',
    split: 'Full Body',
    program: {
      'Full Body A': [{ exerciseName: 'Príťahy kladky', targetSets: 3, targetReps: '10-12', restSec: 90 }]
    }
  }));
  assert.equal(jsonRes.ok, true);
  assert.equal(jsonRes.exerciseCount, 1);

  assert.equal(ctx.parseKrokyProgramV1('nahodny text bez hlavicky').ok, false);

  // 6. Strict preservation of exactly 5 localStorage keys
  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const [fileName, src] of [['app.js', appJs], ['training.js', trainingJs]]) {
    for (const m of src.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
      assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" in ${fileName}`);
    }
  }
  assert.equal(allowedKeys.size, 5, 'Exactly 5 localStorage keys must be preserved');
});

test('Training mode hides global bottomNav completely, preserves ← Kroky return, and enforces 1:1 reference section order', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. Global bottomNav hidden and marked aria-hidden in training mode (both render() and showApp())
  assert.ok(
    /if\s*\(el\.bottomNav\)\s*\{[\s\S]*?el\.bottomNav\.hidden\s*=\s*isTraining[\s\S]*?aria-hidden/.test(appJs),
    'render() must hide el.bottomNav and set aria-hidden in training mode'
  );
  assert.ok(
    /function showApp\(\)[\s\S]*?el\.bottomNav\.hidden\s*=\s*inTraining/.test(appJs),
    'showApp() must keep el.bottomNav hidden when starting in training mode'
  );
  assert.ok(
    /body\.is-training-mode\s+\.bottom-nav\s*\{[\s\S]*?display\s*:\s*none/.test(css),
    'styles.css must enforce display: none on .bottom-nav when body.is-training-mode is active'
  );

  // 2. Topbar has ← Kroky on left, date/title in middle, and Správa on right
  const topbarMatch = html.match(/<header[^>]*id="trainingTopbar"[\s\S]*?<\/header>/i);
  assert.ok(topbarMatch, '#trainingTopbar must exist');
  const topbarHtml = topbarMatch[0];
  const backIdx = topbarHtml.indexOf('id="trainingBackPill"');
  const metaIdx = topbarHtml.indexOf('id="trainingDateLabel"');
  const manageIdx = topbarHtml.indexOf('id="trainingManageBtn"');
  assert.ok(backIdx !== -1 && metaIdx > backIdx && manageIdx > metaIdx, 'Topbar order must be: ← Kroky | title/date | Správa');
  assert.ok(topbarHtml.includes('>← Kroky<'), 'Return pill text must be ← Kroky');
  assert.ok(topbarHtml.includes('>Správa<'), 'Right secondary action text must be Správa');

  // 3. Exact 1:1 vertical section order in #gymTrainingWrap
  const gymStart = html.indexOf('id="gymTrainingWrap"');
  const gymEnd = html.indexOf('id="simpleEditorBackdrop"');
  assert.ok(gymStart !== -1 && gymEnd > gymStart, '#gymTrainingWrap block must exist');
  const gymHtml = html.slice(gymStart, gymEnd);

  const orderedIds = [
    'trainingWorkoutChips',
    'trainingStepNav',
    'trainingExercises',
    'trainingStepBar',
    'trainingAddExerciseBtn',
    'trainingSummaryCard',
    'trainingSaveBtn',
    'trainingHistory'
  ];
  let lastPos = -1;
  for (const id of orderedIds) {
    const pos = gymHtml.indexOf(`id="${id}"`);
    assert.ok(pos > lastPos, `Expected #${id} in reference order inside #gymTrainingWrap`);
    lastPos = pos;
  }
  assert.ok(gymHtml.includes('PRAC. SÉRIE') && gymHtml.includes('OBJEM (KG)') && gymHtml.includes('DOKONČENÉ'), 'Summary cards must render PRAC. SÉRIE, OBJEM (KG), DOKONČENÉ');
});

test('KROKY_PROGRAM_V1 importer: START/END envelope, surrounding prose, day: vs - exercise separation, and Sets history preservation', async () => {
  const vm = await import('node:vm');
  const trainingJs = stripJsComments(read('training.js'));

  const fnStart = trainingJs.indexOf('function parseKrokyProgramV1(');
  const fnEnd = trainingJs.indexOf('function selectWorkoutLabel(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart, 'parseKrokyProgramV1 and applyProgramImportToStore must be extractable');

  const ctx = {
    parseIntValue: (raw) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const n = parseInt(String(raw).trim(), 10);
      return Number.isFinite(n) ? n : null;
    },
    parseDecimal: (raw) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const n = Number(String(raw).trim().replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    },
    round1: (n) => Math.round(n * 10) / 10,
    normalizeLabels: (raw) => {
      const arr = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(',') : []);
      return arr.map((s) => String(s || '').trim()).filter(Boolean);
    }
  };
  vm.createContext(ctx);
  vm.runInContext(trainingJs.slice(fnStart, fnEnd), ctx);

  // 1. Obálka KROKY_PROGRAM_V1_START ... KROKY_PROGRAM_V1_END s textom pred/za a riadkami day: / -
  const wrappedInput = [
    'Ahoj, tu je tvoj nový plán vo formáte KROKY_PROGRAM_V1:',
    '',
    'KROKY_PROGRAM_V1_START',
    'KROKY_PROGRAM_V1',
    'split: Upper/Lower',
    'day: Upper A',
    '- Tlak na lavičke | 3 | 8-10 | 120 | Full ramp',
    '- Príťahy kladky v sede | 3 | 10-12 | 90 | 1x aklim',
    'day: Lower A',
    '- Drep s činkou | 3 | 6-8 | 150 | Full ramp',
    '- Rumunský mŕtvy ťah | 3 | 8-10 | 120 | 2x aklim',
    'KROKY_PROGRAM_V1_END',
    '',
    'Daj vedieť po prvom týždni, ako ti plán sedí!'
  ].join('\n');

  const resWrapped = ctx.parseKrokyProgramV1(wrappedInput);
  assert.equal(resWrapped.ok, true);
  assert.equal(resWrapped.split, 'Upper/Lower');
  assert.equal(resWrapped.exerciseCount, 4);
  assert.deepEqual(Array.from(resWrapped.workoutLabels), ['Upper A', 'Lower A']);
  assert.deepEqual(Object.keys(resWrapped.program), ['Upper A', 'Lower A']);
  assert.deepEqual(
    Array.from(resWrapped.program['Upper A'], (e) => e.exerciseName),
    ['Tlak na lavičke', 'Príťahy kladky v sede']
  );
  assert.deepEqual(
    Array.from(resWrapped.program['Lower A'], (e) => e.exerciseName),
    ['Drep s činkou', 'Rumunský mŕtvy ťah']
  );
  assert.equal(resWrapped.program['Upper A'][0].targetSets, 3);
  assert.equal(resWrapped.program['Upper A'][0].targetReps, '8-10');
  assert.equal(resWrapped.program['Upper A'][0].restSec, 120);
  assert.equal(resWrapped.program['Upper A'][0].warmupRule, 'Full ramp');

  // 2. Obálka KROKY_PROGRAM_V1_START ... KROKY_PROGRAM_V1_END bez opakovania hlavičky KROKY_PROGRAM_V1 vnútri
  const envelopeOnly = [
    'KROKY_PROGRAM_V1_START',
    'split: Full Body',
    'day: Full Body A',
    '- Drep s činkou | 3x6-8 | 150s | Full ramp',
    '- Tlak jednoručkami | 3x8-10 | 120s | 2x aklim',
    'day: Full Body B',
    '- Mŕtvy ťah | 3x5 | 180s | Full ramp',
    'KROKY_PROGRAM_V1_END'
  ].join('\n');

  const resEnvelopeOnly = ctx.parseKrokyProgramV1(envelopeOnly);
  assert.equal(resEnvelopeOnly.ok, true);
  assert.equal(resEnvelopeOnly.split, 'Full Body');
  assert.equal(resEnvelopeOnly.exerciseCount, 3);
  assert.deepEqual(Array.from(resEnvelopeOnly.workoutLabels), ['Full Body A', 'Full Body B']);
  assert.equal(resEnvelopeOnly.program['Full Body A'][0].targetSets, 3);
  assert.equal(resEnvelopeOnly.program['Full Body A'][0].targetReps, '6-8');
  assert.equal(resEnvelopeOnly.program['Full Body A'][0].restSec, 150);

  // 3. Čistý blok KROKY_PROGRAM_V1 bez _START/_END s textom pred aj za blokom (vrátane "|" v sprievodnom texte)
  const cleanHeaderInput = [
    'Posielam aktualizovaný plán:',
    '',
    'KROKY_PROGRAM_V1',
    'split: Push Pull Legs',
    'day: Push',
    '- Tlak na šikmej lavičke | 3 | 8-10 | 120 | 2x aklim',
    '- Upažovanie s jednoručkami | 3 | 12-15 | 60',
    'day: Pull',
    '- Zhyby | 3 | 6-10 | 120 | 1x aklim',
    'day: Legs',
    '- Leg Press | 4 | 10-12 | 120 | Full ramp',
    '',
    'Poznámka po bloku: sleduj techniku | nepridávaj váhu nasilu.'
  ].join('\n');

  const resClean = ctx.parseKrokyProgramV1(cleanHeaderInput);
  assert.equal(resClean.ok, true);
  assert.equal(resClean.split, 'Push Pull Legs');
  assert.equal(resClean.exerciseCount, 4);
  assert.deepEqual(Array.from(resClean.workoutLabels), ['Push', 'Pull', 'Legs']);
  for (const lbl of resClean.workoutLabels) {
    assert.ok(!lbl.startsWith('-'), `Exercise bullet leaked into workoutLabels: ${lbl}`);
    assert.ok(!/Tlak|Upažovanie|Zhyby|Leg Press/i.test(lbl), `Exercise name leaked into workoutLabels: ${lbl}`);
  }

  // 4. Riadky "- " bez predchádzajúceho day: sa nikdy nesmú dostať do workoutLabels
  const bulletsWithoutDay = [
    'KROKY_PROGRAM_V1',
    '- Drep s činkou | 3 | 6-8 | 150',
    '- Tlak na lavičke | 3 | 8-10 | 120'
  ].join('\n');
  assert.equal(ctx.parseKrokyProgramV1(bulletsWithoutDay).ok, false);

  // 5. JSON v obálke KROKY_PROGRAM_V1_START ... KROKY_PROGRAM_V1_END aj s textom pred/za
  const wrappedJson = [
    'Tu je JSON verzia:',
    'KROKY_PROGRAM_V1_START',
    JSON.stringify({
      split: 'Upper/Lower',
      program: {
        'Upper A': [{ exerciseName: 'Tlak na lavičke', targetSets: 3, targetReps: '8-10', restSec: 120 }]
      }
    }),
    'KROKY_PROGRAM_V1_END',
    'Hotovo.'
  ].join('\n');
  const resWrappedJson = ctx.parseKrokyProgramV1(wrappedJson);
  assert.equal(resWrappedJson.ok, true);
  assert.deepEqual(Array.from(resWrappedJson.workoutLabels), ['Upper A']);

  // 6. Import aktualizuje iba Program (split/dni/cviky) a nikdy neprepíše ani nevymaže históriu Sets
  const existingLastByWorkout = {
    'Full Body A': {
      dateKey: '2026-12-20',
      exercises: [{ exerciseName: 'Drep s činkou', sets: [{ setType: 'working', loadKg: 100, reps: 8 }] }]
    }
  };
  const existingRecentSessions = [
    { dateKey: '2026-12-20', sessionId: 'tr_20261220_abc', workoutLabel: 'Full Body A', workingSetsCount: 9, workingVolumeKg: 4200 }
  ];
  const mockStore = {
    trainingSplit: 'Full Body',
    workoutLabels: ['Full Body A', 'Full Body B'],
    hasCustomLabels: false,
    program: { 'Full Body A': [{ exerciseName: 'Starý cvik' }] },
    lastByWorkout: JSON.parse(JSON.stringify(existingLastByWorkout)),
    recentSessions: JSON.parse(JSON.stringify(existingRecentSessions))
  };

  assert.equal(ctx.applyProgramImportToStore(mockStore, resWrapped), true);
  assert.equal(mockStore.trainingSplit, 'Upper/Lower');
  assert.deepEqual(Array.from(mockStore.workoutLabels), ['Upper A', 'Lower A']);
  assert.deepEqual(Object.keys(mockStore.program), ['Upper A', 'Lower A']);
  assert.deepEqual(mockStore.lastByWorkout, existingLastByWorkout, 'Import must NEVER overwrite or clear lastByWorkout (Sets history)');
  assert.deepEqual(mockStore.recentSessions, existingRecentSessions, 'Import must NEVER overwrite or clear recentSessions (Sets history)');

  // 7. Statická kontrola handleImportProgram: žiadny zápis ani mazanie Sets histórie
  const handleStart = trainingJs.indexOf('function handleImportProgram(');
  const handleEnd = trainingJs.indexOf('function handleSaveSplitConfig(');
  assert.ok(handleStart !== -1 && handleEnd > handleStart);
  const handleBody = trainingJs.slice(handleStart, handleEnd);
  assert.ok(handleBody.includes('applyProgramImportToStore('), 'handleImportProgram must delegate to applyProgramImportToStore');
  assert.ok(!handleBody.includes('lastByWorkout'), 'handleImportProgram must NOT touch lastByWorkout');
  assert.ok(!handleBody.includes('recentSessions'), 'handleImportProgram must NOT touch recentSessions');
  assert.ok(!handleBody.includes('enqueueTrainingOp'), 'handleImportProgram must NOT write to Sets via enqueueTrainingOp');
});

test('Full Config profile mapping, unified setConfig action, goal_protein_g=200, optional sex, and legacy profile backward compatibility', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const codeGs = read('apps-script/Code.gs');
  const mockServerJs = read('tests/mock-server.mjs');

  // 1. Unified action name across frontend, Apps Script backend, and mock server
  assert.ok(/action:\s*'setConfig'/.test(appJs), 'app.js must send action: setConfig');
  assert.ok(/action === 'setConfig'/.test(codeGs), 'Code.gs must route action === setConfig');
  assert.ok(/action === 'setConfig'/.test(mockServerJs), 'mock-server.mjs must route action === setConfig');

  // 2. All newly added profile UI fields exist in #onboardingModalBackdrop without required
  const modalStart = html.indexOf('id="onboardingModalBackdrop"');
  const modalEnd = html.indexOf('id="modalBackdrop"');
  assert.ok(modalStart !== -1 && modalEnd > modalStart);
  const onbHtml = html.slice(modalStart, modalEnd);

  for (const id of [
    'onbStartWeight', 'onbTargetWeight', 'onbHeightCm', 'onbBirthYear', 'onbSexGroup',
    'onbGoalTypeGroup', 'onbGoalSteps', 'onbMaxSteps', 'onbGoalKcal', 'onbMaintenanceKcal',
    'onbGoalProtein', 'onbProteinMin', 'onbProteinMax',
    'onbModulesList', 'onbPlannedWorkouts', 'onbTrainingSplit', 'onbWorkoutLabels',
    'onbReportFolderId', 'onbReportEmail', 'onbActivityProfileGroup', 'onbDietModeGroup',
    'onbMealModeGroup', 'onbRestaurantLunchModeGroup', 'onbRestaurantLunchPerWeek',
    'onbAdherenceMinDays14', 'onbWheyAvailable'
  ]) {
    assert.ok(onbHtml.includes(`id="${id}"`), `Onboarding modal must include #${id}`);
  }
  for (const [tag] of onbHtml.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)) {
    assert.ok(!/\brequired\b/i.test(tag), `Onboarding field must remain optional (no required): ${tag}`);
  }

  // 3. Backend whitelist includes all 26+ client-editable Config keys
  const requiredBackendKeys = [
    'start_weight_kg', 'target_weight_kg', 'height_cm', 'birth_year', 'sex',
    'goal_type', 'goal_steps', 'max_steps', 'goal_kcal', 'maintenance_kcal',
    'goal_protein_g', 'protein_min_g', 'protein_max_g',
    'enabled_modules', 'planned_workouts_per_week', 'training_split', 'workout_labels',
    'report_folder_id', 'report_email', 'activity_profile', 'diet_mode', 'meal_structure',
    'restaurant_lunch_mode', 'restaurant_lunch_per_week', 'adherence_min_days_14', 'whey_available'
  ];
  const cwStart = codeGs.indexOf('var CLIENT_WRITABLE_CONFIG_KEYS = [');
  const cwEnd = codeGs.indexOf('];', cwStart);
  assert.ok(cwStart !== -1 && cwEnd > cwStart);
  const cwBlock = codeGs.slice(cwStart, cwEnd);
  for (const k of requiredBackendKeys) {
    assert.ok(cwBlock.includes(`'${k}'`), `CLIENT_WRITABLE_CONFIG_KEYS in Code.gs must include '${k}'`);
  }

  // 4. Behavioral check of buildSafeSetConfigPatch & validateOnboardingField for ALL keys + sex fallback + goal_protein_g=200
  const fnStart = appJs.indexOf('function validateOnboardingField(');
  const fnEnd = appJs.indexOf('function parseLunchFlags(');
  const ALLOWED_CLIENT_CONFIG_KEYS = [
    'client_label', 'goal_type', 'start_weight_kg', 'target_weight_kg', 'height_cm', 'birth_year', 'sex',
    'goal_steps', 'max_steps', 'goal_kcal', 'maintenance_kcal', 'goal_protein_g', 'protein_min_g', 'protein_max_g',
    'enabled_modules', 'moduleOrder', 'meal_structure', 'meal_mode', 'diet_mode', 'activity_profile',
    'restaurant_lunch_mode', 'restaurant_lunch_per_week', 'adherence_min_days_14', 'whey_available',
    'planned_workouts_per_week', 'training_split', 'workout_labels', 'coach_tone', 'report_folder_id', 'report_email'
  ];
  const FORBIDDEN_CONFIG_KEYS = ['token', 'STEPS_API_TOKEN', 'api_token', 'schema_version', 'api_version', 'version', 'cycle_start', 'timezone'];
  const DEFAULT_MODULE_ORDER = ['steps', 'weight', 'kcal', 'sleep', 'protein_g', 'resting_hr', 'navel_cm', 'retention_flags', 'training', 'menstruation'];
  const ctx = {
    ALLOWED_CLIENT_CONFIG_KEYS,
    FORBIDDEN_CONFIG_KEYS,
    ALLOWED_GOAL_TYPES: ['redukcia', 'rekompozicia', 'objem', 'udrzanie'],
    ALLOWED_COACH_TONES: ['kombinovany', 'podporny', 'analyticky', 'ultra_prisny'],
    ALLOWED_MEAL_STRUCTURES: ['batch_exact', 'hybrid_anchors', 'family_flexible'],
    ALLOWED_DIET_MODES: ['flat', 'carb_cycling', '5_2_maintenance'],
    ALLOWED_ACTIVITY_PROFILES: ['steps_only', 'home_light', 'other_sport', 'gym'],
    formatNum: (n) => String(Math.round(n)),
    toFiniteOrNull: (v) => (v === null || v === undefined || v === '') ? null : (isFinite(Number(v)) ? Number(v) : null),
    normalizeEnumOrNull: (raw, allowed) => {
      const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      return allowed.indexOf(v) !== -1 ? v : null;
    },
    sanitizeEnabledModulesStrict: (list) => {
      const validSet = new Set(DEFAULT_MODULE_ORDER);
      return Array.isArray(list) ? list.filter((x) => validSet.has(x)) : [];
    },
    normalizeModuleOrder: (raw) => {
      const out = [];
      if (Array.isArray(raw)) {
        for (const x of raw) if (DEFAULT_MODULE_ORDER.includes(x) && !out.includes(x)) out.push(x);
      }
      for (const x of DEFAULT_MODULE_ORDER) if (!out.includes(x)) out.push(x);
      return out;
    }
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(fnStart, fnEnd), ctx);

  // Full profile mapping including aliases (goal, steps) and goal_protein_g = 200
  const fullPatch = ctx.buildSafeSetConfigPatch({
    start_weight_kg: '88,4',
    target_weight_kg: '80,0',
    height_cm: '182',
    birth_year: '1989',
    sex: 'Muž',
    goal: 'redukcia',
    steps: '12000',
    max_steps: '150000',
    goal_kcal: '2300',
    maintenance_kcal: '2750',
    goal_protein_g: '200',
    protein_min_g: '180',
    protein_max_g: '220',
    enabled_modules: ['steps', 'weight', 'kcal', 'protein_g', 'training'],
    planned_workouts_per_week: '4',
    training_split: 'Upper/Lower',
    workout_labels: 'Upper A, Lower A, Upper B, Lower B',
    report_folder_id: 'DriveFolderDemo12345',
    report_email: 'client@example.invalid',
    activity_profile: 'gym',
    diet_mode: '5_2_maintenance',
    meal_structure: 'batch_exact',
    restaurant_lunch_mode: 'occasional',
    restaurant_lunch_per_week: '2',
    adherence_min_days_14: '12',
    whey_available: true
  }, 100000);

  assert.equal(fullPatch.start_weight_kg, 88.4);
  assert.equal(fullPatch.target_weight_kg, 80);
  assert.equal(fullPatch.height_cm, 182);
  assert.equal(fullPatch.birth_year, 1989);
  assert.equal(fullPatch.sex, 'male');
  assert.equal(fullPatch.goal_type, 'redukcia');
  assert.equal(fullPatch.goal_steps, 12000);
  assert.equal(fullPatch.max_steps, 150000);
  assert.equal(fullPatch.goal_kcal, 2300);
  assert.equal(fullPatch.maintenance_kcal, 2750);
  assert.equal(fullPatch.goal_protein_g, 200);
  assert.equal(fullPatch.protein_min_g, 180);
  assert.equal(fullPatch.protein_max_g, 220);
  assert.equal(fullPatch.planned_workouts_per_week, 4);
  assert.equal(fullPatch.training_split, 'Upper/Lower');
  assert.equal(fullPatch.workout_labels, 'Upper A, Lower A, Upper B, Lower B');
  assert.equal(fullPatch.report_folder_id, 'DriveFolderDemo12345');
  assert.equal(fullPatch.report_email, 'client@example.invalid');
  assert.equal(fullPatch.activity_profile, 'gym');
  assert.equal(fullPatch.diet_mode, '5_2_maintenance');
  assert.equal(fullPatch.meal_structure, 'batch_exact');
  assert.equal(fullPatch.restaurant_lunch_mode, 'occasional');
  assert.equal(fullPatch.restaurant_lunch_per_week, 2);
  assert.equal(fullPatch.adherence_min_days_14, 12);
  assert.equal(fullPatch.whey_available, true);

  // Optional sex & legacy profile backward compatibility (missing/empty sex never blocks)
  assert.equal(ctx.validateOnboardingField('sex', '', 100000).valid, true);
  assert.equal(ctx.validateOnboardingField('sex', '', 100000).value, '');
  assert.equal(ctx.validateOnboardingField('sex', null, 100000).valid, true);
  assert.equal(ctx.normalizeSex(undefined), '');
  assert.equal(ctx.normalizeSex('žena'), 'female');
  assert.equal(ctx.normalizeSex('neznama_hodnota'), '');

  const legacyPatch = ctx.buildSafeSetConfigPatch({
    client_label: 'Starší profil',
    goal_steps: '10000',
    goal_protein_g: '200',
    sex: '',
    birth_year: '',
    report_folder_id: '',
    report_email: ''
  }, 100000);
  assert.equal(legacyPatch.goal_protein_g, 200);
  assert.equal(legacyPatch.sex, '');
  assert.equal(legacyPatch.birth_year, null);
  assert.equal(legacyPatch.report_folder_id, '');
  assert.equal(legacyPatch.report_email, '');
  assert.equal(ctx.isConfigUnpopulated({ clientLabel: 'Starší profil' }), false);
});

test('Config JSON snapshot Export/Import in Nastavenia: excludes secrets/history, ignores unknown keys, preserves enabled_modules and goals when missing', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const trainingJs = stripJsComments(read('training.js'));

  // 1. UI controls in #setupView (Nastavenia), zero required on backup inputs, strict 5 localStorage keys
  const setupStart = html.indexOf('id="setupView"');
  const appViewStart = html.indexOf('id="appView"');
  assert.ok(setupStart !== -1 && appViewStart > setupStart);
  const setupHtml = html.slice(setupStart, appViewStart);

  for (const id of [
    'setupConfigBackupSection',
    'configExportBtn',
    'configCopyBtn',
    'configImportFileInput',
    'configImportFileBtn',
    'configImportPasteDetails',
    'configImportTextarea',
    'configImportApplyBtn',
    'configBackupStatus'
  ]) {
    assert.ok(setupHtml.includes(`id="${id}"`), `Nastavenia (#setupView) must contain #${id}`);
  }
  assert.ok(setupHtml.includes('Exportovať konfiguráciu'), 'Export button label must be present');
  assert.ok(setupHtml.includes('Obnoviť konfiguráciu'), 'Restore button label must be present');

  const backupStart = setupHtml.indexOf('id="setupConfigBackupSection"');
  const backupHtml = setupHtml.slice(backupStart);
  for (const [tag] of backupHtml.matchAll(/<(?:input|textarea|select)\b[^>]*>/gi)) {
    assert.ok(!/\brequired\b/i.test(tag), `Backup/restore input must NOT have required: ${tag}`);
  }

  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const [fileName, src] of [['app.js', appJs], ['training.js', trainingJs]]) {
    for (const m of src.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
      assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" in ${fileName}`);
    }
  }

  // 2. Wiring check: restore triggers local update, UI render, training profile update, and setConfig sync
  assert.ok(/handleRestoreConfigSnapshot[\s\S]*?applyOnboardingPatchLocally\(patch\)/.test(appJs));
  assert.ok(/handleRestoreConfigSnapshot[\s\S]*?action:\s*'setConfig'/.test(appJs));
  assert.ok(/handleRestoreConfigSnapshot[\s\S]*?onProfileUpdated/.test(appJs));

  // 3. Extract and run buildConfigSnapshotExport + parseConfigSnapshotImport in vm
  const fnStart = appJs.indexOf('function validateOnboardingField(');
  const fnEnd = appJs.indexOf('function parseLunchFlags(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart);

  const ALLOWED_CLIENT_CONFIG_KEYS = [
    'client_label', 'goal_type', 'start_weight_kg', 'target_weight_kg', 'height_cm', 'birth_year', 'sex',
    'goal_steps', 'max_steps', 'goal_kcal', 'maintenance_kcal', 'goal_protein_g', 'protein_min_g', 'protein_max_g',
    'enabled_modules', 'moduleOrder', 'meal_structure', 'meal_mode', 'diet_mode', 'activity_profile',
    'restaurant_lunch_mode', 'restaurant_lunch_per_week', 'adherence_min_days_14', 'whey_available',
    'planned_workouts_per_week', 'training_split', 'workout_labels', 'coach_tone', 'report_folder_id', 'report_email'
  ];
  const FORBIDDEN_CONFIG_KEYS = ['token', 'STEPS_API_TOKEN', 'api_token', 'schema_version', 'api_version', 'version', 'cycle_start', 'timezone'];
  const DEFAULT_MODULE_ORDER = ['steps', 'weight', 'kcal', 'sleep', 'protein_g', 'resting_hr', 'navel_cm', 'retention_flags', 'training', 'menstruation'];
  const ctx = {
    ALLOWED_CLIENT_CONFIG_KEYS,
    FORBIDDEN_CONFIG_KEYS,
    ALLOWED_GOAL_TYPES: ['redukcia', 'rekompozicia', 'objem', 'udrzanie'],
    ALLOWED_COACH_TONES: ['kombinovany', 'podporny', 'analyticky', 'ultra_prisny'],
    ALLOWED_MEAL_STRUCTURES: ['batch_exact', 'hybrid_anchors', 'family_flexible'],
    ALLOWED_DIET_MODES: ['flat', 'carb_cycling', '5_2_maintenance'],
    ALLOWED_ACTIVITY_PROFILES: ['steps_only', 'home_light', 'other_sport', 'gym'],
    formatNum: (n) => String(Math.round(n)),
    toFiniteOrNull: (v) => (v === null || v === undefined || v === '') ? null : (isFinite(Number(v)) ? Number(v) : null),
    normalizeEnumOrNull: (raw, allowed) => {
      const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      return allowed.indexOf(v) !== -1 ? v : null;
    },
    sanitizeEnabledModulesStrict: (list) => {
      const validSet = new Set(DEFAULT_MODULE_ORDER);
      return Array.isArray(list) ? list.filter((x) => validSet.has(x)) : [];
    },
    normalizeModuleOrder: (raw) => {
      const out = [];
      if (Array.isArray(raw)) {
        for (const x of raw) if (DEFAULT_MODULE_ORDER.includes(x) && !out.includes(x)) out.push(x);
      }
      for (const x of DEFAULT_MODULE_ORDER) if (!out.includes(x)) out.push(x);
      return out;
    }
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(fnStart, fnEnd), ctx);

  // 4. Export excludes apiUrl, token, Data, Sets, Body_Measures even when present on state
  const sensitiveState = {
    config: { apiUrl: 'https://script.google.com/macros/s/demo/exec', token: 'SUPER_SECRET_TOKEN_0123456789abcdef' },
    apiUrl: 'https://script.google.com/macros/s/demo/exec',
    token: 'SUPER_SECRET_TOKEN_0123456789abcdef',
    serverDays: { '2026-12-27': { steps: 9500, weight: 82.1 } },
    Data: [{ date: '2026-12-27', steps: 9500 }],
    Sets: [{ date: '2026-12-27', exerciseName: 'Drep', loadKg: 100, reps: 8 }],
    Body_Measures: [{ date: '2026-12-27', navel_cm: 85 }],
    clientLabel: 'Alex',
    goalType: 'redukcia',
    startWeightKg: 88.5,
    targetWeightKg: 80.0,
    heightCm: 182,
    birthYear: 1991,
    sex: 'male',
    goal: 11000,
    maxSteps: 120000,
    goals: { steps: 11000, kcal: 2200, proteinG: 200 },
    maintenanceKcal: 2650,
    proteinMinG: 180,
    proteinMaxG: 220,
    enabledModules: ['steps', 'weight', 'kcal', 'protein_g', 'training'],
    moduleOrder: ['training', 'steps', 'weight', 'kcal', 'protein_g'],
    mealStructure: 'batch_exact',
    dietMode: '5_2_maintenance',
    activityProfile: 'gym',
    restaurantLunchMode: 'occasional',
    restaurantLunchPerWeek: 2,
    adherenceMinDays14: 12,
    wheyAvailable: true,
    plannedWorkoutsPerWeek: 4,
    trainingSplit: 'Upper/Lower',
    workoutLabels: ['Upper A', 'Lower A'],
    coachTone: 'analyticky',
    reportFolderId: 'DriveFolderDemo12345',
    reportEmail: 'client@example.invalid'
  };

  const exported = ctx.buildConfigSnapshotExport(sensitiveState);
  const exportedJson = JSON.stringify(exported);

  assert.equal(exported.schema_version, 'kroky_config_v1');
  assert.ok(typeof exported.saved_at === 'string' && exported.saved_at.length >= 20);
  assert.equal(exported.config.goal_protein_g, 200);
  assert.equal(exported.config.sex, 'male');
  assert.equal(exported.config.birth_year, 1991);
  assert.equal(exported.config.training_split, 'Upper/Lower');
  assert.equal(exported.config.workout_labels, 'Upper A, Lower A');
  assert.deepEqual(Array.from(exported.config.enabled_modules), ['steps', 'weight', 'kcal', 'protein_g', 'training']);

  // Security check: ZERO secrets or Data/Sets/Body_Measures anywhere in serialized export
  for (const forbiddenNeedle of ['SUPER_SECRET_TOKEN', 'script.google.com', '"apiUrl"', '"token"', '"Data"', '"Sets"', '"Body_Measures"', '"serverDays"']) {
    assert.equal(exportedJson.includes(forbiddenNeedle), false, `Exported JSON must NEVER contain ${forbiddenNeedle}`);
  }
  for (const forbiddenKey of ['apiUrl', 'token', 'STEPS_API_TOKEN', 'Data', 'Sets', 'Body_Measures', 'serverDays', 'days', 'sets']) {
    assert.equal(forbiddenKey in exported, false, `Top-level export must not contain ${forbiddenKey}`);
    assert.equal(forbiddenKey in exported.config, false, `Export config must not contain ${forbiddenKey}`);
  }

  // Round-trip import of our own export succeeds cleanly
  const roundTrip = ctx.parseConfigSnapshotImport(exportedJson, 100000);
  assert.equal(roundTrip.ok, true);
  assert.equal(roundTrip.patch.goal_protein_g, 200);
  assert.equal(roundTrip.patch.sex, 'male');
  assert.equal(roundTrip.patch.activity_profile, 'gym');
  assert.equal(roundTrip.ignoredKeys.length, 0);

  // 5. Import ignores unknown/forbidden keys without throwing an error
  const withUnknowns = ctx.parseConfigSnapshotImport(JSON.stringify({
    schema_version: 'kroky_config_v1',
    saved_at: '2026-12-27T10:00:00.000Z',
    config: {
      goal_protein_g: 200,
      sex: 'female',
      unknown_custom_field: 'should_be_ignored',
      another_future_key: { nested: true },
      token: 'hijack_token_value',
      apiUrl: 'https://evil.example.invalid/exec',
      Sets: [{ exerciseName: 'Evil' }],
      Data: [{ steps: 99999 }]
    }
  }), 100000);

  assert.equal(withUnknowns.ok, true);
  assert.equal(withUnknowns.appliedCount, 2);
  assert.equal(withUnknowns.patch.goal_protein_g, 200);
  assert.equal(withUnknowns.patch.sex, 'female');
  assert.equal('unknown_custom_field' in withUnknowns.patch, false);
  assert.equal('token' in withUnknowns.patch, false);
  assert.equal('apiUrl' in withUnknowns.patch, false);
  assert.equal('Sets' in withUnknowns.patch, false);
  assert.equal('Data' in withUnknowns.patch, false);
  assert.ok(Array.from(withUnknowns.ignoredKeys).includes('unknown_custom_field'));
  assert.ok(Array.from(withUnknowns.ignoredKeys).includes('token'));

  // 6. Missing or empty enabled_modules and goals in imported JSON MUST NOT disable existing modules or wipe existing goals
  const partialImport = ctx.parseConfigSnapshotImport(JSON.stringify({
    schema_version: 'kroky_config_v1',
    config: {
      client_label: 'Obnovený klient',
      sex: 'male',
      enabled_modules: [],
      moduleOrder: [],
      goal_steps: '',
      goal_kcal: null,
      goal_protein_g: '',
      maintenance_kcal: null,
      protein_min_g: '',
      protein_max_g: null
    }
  }), 100000);

  assert.equal(partialImport.ok, true);
  assert.equal(partialImport.patch.client_label, 'Obnovený klient');
  assert.equal(partialImport.patch.sex, 'male');
  assert.equal('enabled_modules' in partialImport.patch, false, 'Empty/missing enabled_modules must NOT enter patch or disable active modules');
  assert.equal('moduleOrder' in partialImport.patch, false, 'Empty/missing moduleOrder must NOT overwrite user module order');
  assert.equal('goal_steps' in partialImport.patch, false, 'Empty goal_steps must NOT wipe existing steps goal');
  assert.equal('goal_kcal' in partialImport.patch, false, 'Null goal_kcal must NOT wipe existing kcal goal');
  assert.equal('goal_protein_g' in partialImport.patch, false, 'Empty goal_protein_g must NOT wipe existing protein goal');
  assert.equal('maintenance_kcal' in partialImport.patch, false, 'Null maintenance_kcal must NOT wipe existing maintenance kcal');

  // Invalid JSON / empty / unknown-only rejected gracefully
  assert.equal(ctx.parseConfigSnapshotImport('{invalid json', 100000).ok, false);
  assert.equal(ctx.parseConfigSnapshotImport('', 100000).ok, false);
  assert.equal(ctx.parseConfigSnapshotImport(JSON.stringify({ token: 'secret', foo: 'bar' }), 100000).ok, false);
});

test('Training Sets memory (working-only), exercise_name normalization, workout_label fallback, last-weight button, and RPE selector', async () => {
  const vm = await import('node:vm');
  const trainingJs = stripJsComments(read('training.js'));

  // Extract pure history, last-weight, RPE, and save-sets helpers from training.js
  const fnStart = trainingJs.indexOf('function normalizeExerciseName(');
  const fnEnd = trainingJs.indexOf('function isSetBeatingPr(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart, 'Training memory and RPE helpers must be extractable from training.js');

  const ctx = {
    SET_TYPES: ['working', 'warmup', 'backoff', 'drop'],
    RPE_OPTIONS: ['', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'],
    store: { lastByWorkout: {}, recentSessions: [] },
    parseDecimal: (raw) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const n = Number(String(raw).trim().replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    },
    parseIntValue: (raw) => {
      if (raw === null || raw === undefined || String(raw).trim() === '') return null;
      const s = String(raw).trim();
      if (!/^-?\d+$/.test(s)) return null;
      const n = parseInt(s, 10);
      return Number.isFinite(n) ? n : null;
    },
    round1: (n) => Math.round(n * 10) / 10,
    formatLoad: (n) => (Number(n) % 1 === 0 ? String(Math.round(n)) : Number(n).toFixed(1).replace('.', ','))
  };
  vm.createContext(ctx);
  vm.runInContext(trainingJs.slice(fnStart, fnEnd), ctx);

  // 1. Exercise name normalization (trim, lowercase, dashes, whitespace)
  assert.equal(ctx.normalizeExerciseName('  Leg Press – šikmý  '), 'leg press - šikmý');
  assert.equal(ctx.normalizeExerciseName('Leg Press—šikmý'), 'leg press - šikmý');
  assert.equal(ctx.normalizeExerciseName('leg   press -   šikmý'), 'leg press - šikmý');
  assert.equal(ctx.normalizeExerciseName('RDL−činka'), 'rdl - činka');

  // 2. Working-only filtering (strictly ignores warmup, backoff, drop) + workout_label preference & cross-workout fallback
  const historySource = {
    lastByWorkout: {
      'Full Body A': {
        dateKey: '2026-12-20',
        workoutLabel: 'Full Body A',
        exercises: [
          {
            exerciseName: 'Leg Press – šikmý',
            sets: [
              { setType: 'warmup', loadKg: 200, reps: 5 },
              { setType: 'working', loadKg: 144, reps: 10 },
              { setType: 'backoff', loadKg: 120, reps: 12 },
              { setType: 'drop', loadKg: 100, reps: 15 }
            ]
          }
        ]
      },
      'Lower A': {
        dateKey: '2026-12-24',
        workoutLabel: 'Lower A',
        exercises: [
          {
            exerciseName: '  leg  press - šikmý ',
            sets: [
              { setType: 'warmup', loadKg: 180, reps: 4 },
              { setType: 'working', loadKg: 150, reps: 8 }
            ]
          }
        ]
      }
    },
    recentSessions: [
      {
        dateKey: '2026-12-18',
        workoutLabel: 'Full Body A',
        exercises: [
          {
            exerciseName: 'Leg Press-šikmý',
            sets: [
              { setType: 'working', loadKg: 140, reps: 10 }
            ]
          }
        ]
      }
    ]
  };

  // Prefers matching workout_label ('Full Body A' -> 144 kg × 10), PR across all working sets (150 kg × 8, NOT 200 kg warmup!)
  const hSame = ctx.computeExerciseHistory('Full Body A', 'Leg Press - šikmý', historySource);
  assert.equal(hSame.lastSet.loadKg, 144);
  assert.equal(hSame.lastSet.reps, 10);
  assert.equal(hSame.lastSet.date, '2026-12-20');
  assert.equal(hSame.pr.loadKg, 150);
  assert.equal(hSame.pr.reps, 8);
  assert.equal(hSame.pr.volumeKg, 1440); // max single-set volume: 144 × 10 = 1440 > 150 × 8 = 1200

  // Fallback to newest working record from ANY workout when new Program uses a different workout_label ('Legs Day')
  const hFallback = ctx.computeExerciseHistory('Legs Day', 'LEG PRESS — šikmý', historySource);
  assert.equal(hFallback.lastSet.loadKg, 150);
  assert.equal(hFallback.lastSet.reps, 8);
  assert.equal(hFallback.lastSet.date, '2026-12-24');
  assert.equal(hFallback.pr.loadKg, 150);

  // Warmup-only exercise must report NO history (lastSet: null, pr: null)
  const warmupOnlySource = {
    sets: [
      { date: '2026-12-25', workoutLabel: 'Push', exerciseName: 'Bench Press', set_type: 'warmup', load_kg: 60, reps: 8 }
    ]
  };
  const hNone = ctx.computeExerciseHistory('Push', 'Bench Press', warmupOnlySource);
  assert.equal(hNone.lastSet, null);
  assert.equal(hNone.pr, null);

  // 3. Apply last weight button fills ONLY draft working sets, never mutates historySource
  const draftSets = [
    { setType: 'warmup', loadKg: '', reps: '' },
    { setType: 'working', loadKg: '', reps: '' },
    { setType: 'working', loadKg: '', reps: '' }
  ];
  assert.equal(ctx.applyLastWeightToDraftSets(draftSets, hSame.lastSet), 2);
  assert.equal(draftSets[0].loadKg, '');
  assert.equal(draftSets[1].loadKg, '144');
  assert.equal(draftSets[2].loadKg, '144');
  assert.equal(ctx.applyLastWeightToDraftSets(draftSets, null), 0);

  // 4. RPE snapping, target_rir -> RPE fallback, and priority order (range 6-10)
  assert.equal(ctx.snapRpeToOption(7.5), '7.5');
  assert.equal(ctx.snapRpeToOption(7.0), '7');
  assert.equal(ctx.snapRpeToOption(7.7), '7.5'); // snapped to nearest 0.5
  assert.equal(ctx.snapRpeToOption(5), '6');     // clamped to 6
  assert.equal(ctx.snapRpeToOption(11), '10');   // clamped to 10
  assert.equal(ctx.snapRpeToOption(''), '');
  assert.equal(ctx.snapRpeToOption(null), '');

  assert.equal(ctx.convertTargetRirToRpe(2.5), '7.5');
  assert.equal(ctx.convertTargetRirToRpe(3), '7');
  assert.equal(ctx.convertTargetRirToRpe(0), '10');
  assert.equal(ctx.convertTargetRirToRpe(5), '6'); // 10 - 5 = 5 -> clamped to 6
  assert.equal(ctx.convertTargetRirToRpe(''), '');
  assert.equal(ctx.convertTargetRirToRpe(null), '');

  // Priority: 1. existing rpe -> 2. target_rpe (direct, no conversion) -> 3. target_rir (10 - rir) -> 4. empty
  assert.equal(ctx.resolveDefaultSetRpe('8.5', 7.5, 2, false), '8.5');
  assert.equal(ctx.resolveDefaultSetRpe('', 7.5, 1, false), '7.5');
  assert.equal(ctx.resolveDefaultSetRpe('', 7.0, null, false), '7');
  assert.equal(ctx.resolveDefaultSetRpe('', null, 2.5, false), '7.5');
  assert.equal(ctx.resolveDefaultSetRpe('', null, 2, false), '8');
  assert.equal(ctx.resolveDefaultSetRpe('', 5, null, false), '6');
  assert.equal(ctx.resolveDefaultSetRpe('', 11, null, false), '10');
  assert.equal(ctx.resolveDefaultSetRpe('', null, null, false), '');
  assert.equal(ctx.resolveDefaultSetRpe('', 7.5, 2, true), ''); // user explicitly cleared RPE

  // 5. Empty RPE never blocks saving a training session; non-empty RPE saves into rpe column
  const saveRes = ctx.buildTrainingSaveSets({
    exercises: [
      {
        exerciseName: 'Leg Press - šikmý',
        targetReps: '8-10',
        sets: [
          { setType: 'working', loadKg: '144', reps: '10', rir: '', rpe: '', note: '' },
          { setType: 'working', loadKg: '144', reps: '9', rir: '', rpe: '7.5', note: '' }
        ]
      }
    ]
  });
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.sets.length, 2);
  assert.equal(saveRes.sets[0].rpe, null);
  assert.equal(saveRes.sets[1].rpe, 7.5);
  assert.equal(saveRes.workingVolumeKg, 2736);

  // 6. UI markup checks in training.js: Posledné, Bez histórie, Použiť poslednú váhu, set-rpe-select (and NO set-rir-select)
  assert.ok(trainingJs.includes('Posledné:'), 'training.js must render Posledné: reference');
  assert.ok(trainingJs.includes('Bez histórie'), 'training.js must render neutral Bez histórie when empty');
  assert.ok(trainingJs.includes('Použiť poslednú váhu'), 'training.js must render Použiť poslednú váhu button');
  assert.ok(trainingJs.includes('set-rpe-select'), 'training.js must render RPE dropdown (.set-rpe-select)');
  assert.ok(!trainingJs.includes('set-rir-select'), 'training.js must replace .set-rir-select with .set-rpe-select');
});

test('Daily note (Data.note): UI in Deň, optional empty note, 400-char limit, load/save normalization, and preserving all other day metrics', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const codeGs = read('apps-script/Code.gs');

  // 1. UI check inside #panelDay (no required attribute, strict CSP, maxlength=400)
  const dayStart = html.indexOf('id="panelDay"');
  const trainStart = html.indexOf('id="panelTraining"');
  assert.ok(dayStart !== -1 && trainStart > dayStart);
  const dayHtml = html.slice(dayStart, trainStart);
  assert.ok(dayHtml.includes('id="dayNoteCard"'), '#dayNoteCard must exist inside #panelDay');
  assert.ok(dayHtml.includes('id="dayNoteInput"'), '#dayNoteInput must exist inside #panelDay');
  assert.ok(dayHtml.includes('id="dayNoteCounter"'), '#dayNoteCounter must exist inside #panelDay');
  const textareaMatch = dayHtml.match(/<textarea\b[^>]*\bid="dayNoteInput"[^>]*>/i);
  assert.ok(textareaMatch, '<textarea id="dayNoteInput"> must exist');
  assert.ok(!/\brequired\b/i.test(textareaMatch[0]), '#dayNoteInput must NOT have required attribute');
  assert.ok(/maxlength="400"/i.test(textareaMatch[0]), '#dayNoteInput must enforce maxlength="400"');

  // 2. Wiring check in app.js and Code.gs (no new localStorage keys, note auto-append helper)
  assert.ok(appJs.includes('DAY_NOTE_MAX_LEN = 400'));
  assert.ok(appJs.includes('normalizeDayNoteText('));
  assert.ok(appJs.includes('buildDayNotePatch('));
  assert.ok(/el\.dayNoteInput\.value\s*=\s*day\.note\s*\|\|\s*''/.test(appJs), 'renderDayPanel must load existing note or empty string');
  assert.ok(codeGs.includes('function ensureDataNoteHeader('), 'Code.gs must auto-append missing note header to Data without shifting columns');

  const allowedKeys = new Set([
    'steps_pwa_config_v1',
    'steps_pwa_snapshot_v2',
    'steps_pwa_queue_v2',
    'steps_pwa_day_mode_v1',
    'steps_pwa_training_v1'
  ]);
  for (const m of appJs.matchAll(/\bsteps_pwa_[a-z0-9_]+/gi)) {
    assert.ok(allowedKeys.has(m[0]), `Forbidden localStorage key literal "${m[0]}" in app.js`);
  }

  // 3. Behavioral vm test of normalizeDayNoteText, buildDayNotePatch, and buildUnifiedMacroDayPatch
  const macroStart = appJs.indexOf('function buildUnifiedMacroDayPatch(');
  const macroEnd = appJs.indexOf('function normalizeWorkoutLabels(');
  const noteStart = appJs.indexOf('function normalizeDayNoteText(');
  const noteEnd = appJs.indexOf('function normalizeWorkoutLabels(');
  assert.ok(macroStart !== -1 && noteStart !== -1 && noteEnd > noteStart);

  const ctx = {
    DAY_NOTE_MAX_LEN: 400,
    toFiniteOrNull: (v) => (v === null || v === undefined || v === '') ? null : (isFinite(Number(v)) ? Number(v) : null)
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(macroStart, macroEnd), ctx);

  // Normalization & 400-char cap
  assert.equal(ctx.normalizeDayNoteText(''), null);
  assert.equal(ctx.normalizeDayNoteText('   \n  '), null);
  assert.equal(ctx.normalizeDayNoteText(null), null);
  assert.equal(ctx.normalizeDayNoteText(undefined), null);
  assert.equal(ctx.normalizeDayNoteText('  Dobrý spánok a energia  '), 'Dobrý spánok a energia');
  assert.equal(ctx.normalizeDayNoteText('A'.repeat(450)).length, 400);

  // Existing day with full metrics
  const existingDay = {
    steps: 11200,
    weight: 82.4,
    kcal: 2250,
    navelCm: 85.0,
    sleepDuration: '7:45',
    sleepDurationMin: 465,
    sleepQuality: 4,
    training: true,
    note: null
  };

  // Saving a note produces ONLY { note } patch and preserves every other metric when merged
  const patch1 = ctx.buildDayNotePatch('  Skvelý pocit po tréningu  ', existingDay);
  assert.deepEqual(Object.assign({}, patch1), { note: 'Skvelý pocit po tréningu' });
  const unified1 = ctx.buildUnifiedMacroDayPatch(patch1, existingDay);
  assert.deepEqual(Array.from(Object.keys(unified1)), ['note']);
  const merged1 = Object.assign({}, existingDay, unified1);
  assert.equal(merged1.note, 'Skvelý pocit po tréningu');
  assert.equal(merged1.steps, 11200);
  assert.equal(merged1.weight, 82.4);
  assert.equal(merged1.kcal, 2250);
  assert.equal(merged1.navelCm, 85.0);
  assert.equal(merged1.sleepDurationMin, 465);
  assert.equal(merged1.sleepQuality, 4);
  assert.equal(merged1.training, true);

  // No-op when unchanged
  assert.equal(ctx.buildDayNotePatch('Skvelý pocit po tréningu', merged1), null);
  assert.equal(ctx.buildDayNotePatch('', existingDay), null);
  assert.equal(ctx.buildDayNotePatch('   ', existingDay), null);

  // Clearing an existing note emits { note: null } without touching any other metric
  const clearPatch = ctx.buildDayNotePatch('   ', merged1);
  assert.deepEqual(Object.assign({}, clearPatch), { note: null });
  const mergedCleared = Object.assign({}, merged1, ctx.buildUnifiedMacroDayPatch(clearPatch, merged1));
  assert.equal(mergedCleared.note, null);
  assert.equal(mergedCleared.steps, 11200);
  assert.equal(mergedCleared.weight, 82.4);
  assert.equal(mergedCleared.kcal, 2250);
  assert.equal(mergedCleared.navelCm, 85.0);
  assert.equal(mergedCleared.sleepDurationMin, 465);
  assert.equal(mergedCleared.training, true);
});

test('Bottom nav includes #navSettings as 4th always-visible item and removes #settingsBtn from #appTopbar', () => {
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  const topbarMatch = html.match(/<header[^>]*id="appTopbar"[\s\S]*?<\/header>/i);
  assert.ok(topbarMatch, '#appTopbar must exist');
  assert.ok(!topbarMatch[0].includes('id="settingsBtn"'), '#settingsBtn must be removed from #appTopbar');
  assert.ok(topbarMatch[0].includes('id="topbarTitle"'), '#topbarTitle must exist in #appTopbar');
  assert.ok(topbarMatch[0].includes('id="topbarSubtitle"'), '#topbarSubtitle must exist in #appTopbar');
  assert.ok(topbarMatch[0].includes('id="statusWrap"') && topbarMatch[0].includes('status-pill'), '#statusWrap must be styled as status-pill');
  assert.ok(topbarMatch[0].includes('id="reportBtn"'), '#reportBtn must remain in #appTopbar');
  assert.ok(topbarMatch[0].includes('id="refreshBtn"') && topbarMatch[0].includes('<svg'), '#refreshBtn must render inline SVG icon');

  const navMatch = html.match(/<nav[^>]*id="bottomNav"[\s\S]*?<\/nav>/i);
  assert.ok(navMatch, '#bottomNav must exist');
  const navHtml = navMatch[0];
  const idxSteps = navHtml.indexOf('id="navSteps"');
  const idxDay = navHtml.indexOf('id="navDay"');
  const idxTraining = navHtml.indexOf('id="navTraining"');
  const idxSettings = navHtml.indexOf('id="navSettings"');
  assert.ok(
    idxSteps !== -1 && idxDay > idxSteps && idxTraining > idxDay && idxSettings > idxTraining,
    '#bottomNav order must be #navSteps, #navDay, #navTraining, #navSettings'
  );
  const navSettingsBtn = navHtml.slice(idxSettings, navHtml.indexOf('</button>', idxSettings));
  assert.ok(!/data-module=/.test(navSettingsBtn), '#navSettings must NOT be gated by data-module / enabled_modules');
  assert.ok(navSettingsBtn.includes('Nastavenia'), '#navSettings must show Nastavenia label');
  assert.ok(navSettingsBtn.includes('<svg'), '#navSettings must include inline SVG gear icon');

  assert.ok(/navSettings\s*:\s*document\.getElementById\('navSettings'\)/.test(appJs), 'app.js must bind el.navSettings');
  assert.ok(!appJs.includes("getElementById('settingsBtn')"), 'app.js must not reference removed settingsBtn');
  assert.ok(
    /el\.navSettings\.addEventListener\('click',\s*\(\)\s*=>\s*showSetup\('',\s*true\)\)/.test(appJs),
    '#navSettings must reuse showSetup("", true)'
  );
  assert.ok(
    /visibleNavCount\s*=\s*\(stepsEnabled\s*\?\s*1\s*:\s*0\)\s*\+\s*1\s*\+\s*\(trainingEnabled\s*\?\s*1\s*:\s*0\)\s*\+\s*1/.test(appJs),
    'visibleNavCount must always include Nastavenia (+1) independently of enabled_modules'
  );
  assert.ok(
    /\.bottom-nav-inner\.is-cols-4\s*\{[\s\S]*?repeat\(4,/.test(css),
    'styles.css must define 4-column grid for .bottom-nav-inner.is-cols-4'
  );
  assert.ok(
    /\.bottom-nav-inner\.is-cols-4\s+\.nav-btn\s*\{[\s\S]*?min-height:\s*(?:4[4-9]|[5-9]\d)px/.test(css),
    '4-item #bottomNav buttons must preserve >= 44px touch target height'
  );
});

test('Training planned layer: reload persistence, template-switch survival, flushSaveStore, and strict isolation from Sets/PR/stats', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const trainingJs = stripJsComments(read('training.js'));

  // 1. UI & lifecycle wiring checks
  assert.ok(html.includes('id="trainingPlannedSummary"'), '#trainingPlannedSummary must exist in index.html');
  assert.ok(html.includes('id="trainingClearPlannedBtn"'), '#trainingClearPlannedBtn must exist in index.html');
  assert.ok(trainingJs.includes('function flushSaveStore('), 'training.js must define flushSaveStore');
  assert.ok(
    /visibilityState === 'hidden'[\s\S]*?flushSaveStore\(\)/.test(trainingJs),
    'visibilitychange (hidden) must call flushSaveStore()'
  );
  assert.ok(
    /addEventListener\('pagehide',\s*flushSaveStore\)/.test(trainingJs),
    'pagehide must call flushSaveStore'
  );
  // Single-row default in renderPlannedBox (must NOT pre-expand ex.targetSets to 3 rows)
  const renderPlannedBody = trainingJs.slice(
    trainingJs.indexOf('function renderPlannedBox('),
    trainingJs.indexOf('function renderManagePlannedSummary(')
  );
  assert.ok(
    /if\s*\(localState\.sets\.length === 0\)\s*\{\s*localState\.sets\.push\(\{\s*setType:\s*'working',\s*loadKg:\s*'',\s*reps:\s*'',\s*rpe:\s*''\s*\}\);\s*\}/.test(renderPlannedBody),
    'renderPlannedBox must default to a single P1 row when empty'
  );
  // Uložiť tréning safely positioned below #trainingSummaryCard
  const stepBarPos = html.indexOf('id="trainingStepBar"');
  const summaryPos = html.indexOf('id="trainingSummaryCard"');
  const saveBtnPos = html.indexOf('id="trainingSaveBtn"');
  assert.ok(stepBarPos < summaryPos && summaryPos < saveBtnPos, '#trainingSaveBtn must appear below #trainingSummaryCard');

  // 2. Structural isolation: forbidden functions must NEVER reference .planned
  const functionBounds = [
    ['computeExerciseHistory', 'function computeExerciseHistory(', 'function applyLastWeightToDraftSets('],
    ['buildTrainingSaveSets', 'function buildTrainingSaveSets(', 'function isSetBeatingPr('],
    ['isSetBeatingPr', 'function isSetBeatingPr(', 'function exerciseHasNewPr('],
    ['exerciseHasNewPr', 'function exerciseHasNewPr(', 'function getWarmupSpec('],
    ['isExerciseComplete', 'function isExerciseComplete(', 'function computeProgressStats('],
    ['computeProgressStats', 'function computeProgressStats(', 'function sanitizePlannedSets('],
    ['computeSummary', 'function computeSummary(', 'function updateSummaryDom('],
    ['exportGymCsv', 'function exportGymCsv(', 'async function fetchTraining('],
    ['fetchTraining', 'async function fetchTraining(', 'function handleSaveTraining('],
    ['applyProgramImportToStore', 'function applyProgramImportToStore(', 'function selectWorkoutLabel(']
  ];
  for (const [name, startMarker, endMarker] of functionBounds) {
    const sIdx = trainingJs.indexOf(startMarker);
    const eIdx = trainingJs.indexOf(endMarker);
    assert.ok(sIdx !== -1 && eIdx > sIdx, `Function ${name} must be extractable for isolation check`);
    const body = trainingJs.slice(sIdx, eIdx);
    assert.equal(/\.planned\b/.test(body), false, `${name} must NEVER read or overwrite .planned`);
  }
  // handleTrainingSavedEvent must clear the consumed planned workout on DB save success
  const savedEvBody = trainingJs.slice(
    trainingJs.indexOf('function handleTrainingSavedEvent('),
    trainingJs.indexOf('function onTabActivated(')
  );
  assert.ok(
    savedEvBody.includes('clearPlannedWorkout(store, workoutLabel)'),
    'handleTrainingSavedEvent must clear the submitted workout plan after DB save'
  );

  // 3. Extract pure helpers + store persistence into a VM with mocked localStorage & timers
  const sliceBetween = (startStr, endStr) => {
    const a = trainingJs.indexOf(startStr);
    const b = trainingJs.indexOf(endStr);
    assert.ok(a !== -1 && b > a, `Expected slice ${startStr} .. ${endStr}`);
    return trainingJs.slice(a, b);
  };

  const memStorage = new Map();
  let timerSeq = 1;
  const timers = new Map();
  const ctx = {
    STORAGE_TRAINING_KEY: 'steps_pwa_training_v1',
    DEFAULT_WORKOUT_LABELS: ['Full Body A', 'Full Body B', 'Full Body C'],
    SET_TYPES: ['working', 'warmup', 'backoff', 'drop'],
    RPE_OPTIONS: ['', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'],
    WEIGHT_STEPS: [2.5, 1, 5, 0.5],
    saveTimer: null,
    store: null,
    localStorage: {
      getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
      setItem: (k, v) => { memStorage.set(k, String(v)); },
      removeItem: (k) => { memStorage.delete(k); }
    },
    setTimeout: (fn) => {
      const id = timerSeq++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    parseInt,
    isFinite
  };
  vm.createContext(ctx);
  vm.runInContext([
    sliceBetween('function defaultPrefs(', 'function getPrefs('),
    sliceBetween('function defaultStore(', 'function parseDecimal('),
    'function parseDecimal(raw) { if (raw === null || raw === undefined) return null; if (typeof raw === "number") return isFinite(raw) ? raw : null; const s = String(raw).trim().replace(",", "."); if (!s) return null; const n = Number(s); return isFinite(n) ? n : null; }',
    'function parseIntValue(raw) { if (raw === null || raw === undefined) return null; if (typeof raw === "number") return isFinite(raw) ? Math.round(raw) : null; const s = String(raw).trim(); if (!/^-?\\d+$/.test(s)) return null; const n = parseInt(s, 10); return isFinite(n) ? n : null; }',
    'function round1(n) { return Math.round(n * 10) / 10; }',
    'function formatLoad(n) { if (n === null || n === undefined || !isFinite(n)) return ""; return Number(n) % 1 === 0 ? String(Math.round(n)) : Number(n).toFixed(1).replace(".", ","); }',
    sliceBetween('function normalizeExerciseName(', 'function getWarmupSpec('),
    sliceBetween('function isExerciseComplete(', 'function renderPlannedBox('),
    sliceBetween('function sanitizeEquipmentSettingsMap(', 'function buildExercisesFromProgram('),
    sliceBetween('function applyProgramImportToStore(', 'function selectWorkoutLabel('),
    sliceBetween('function computeSummary(', 'function updateSummaryDom(')
  ].join('\n'), ctx);

  // 4. Backward compatibility: legacy snapshot without planned -> planned: {}
  memStorage.set('steps_pwa_training_v1', JSON.stringify({
    version: 1,
    fetchedAt: 12345,
    workoutLabels: ['Full Body A', 'Full Body B'],
    program: {},
    lastByWorkout: {},
    recentSessions: [],
    drafts: {}
  }));
  ctx.store = ctx.loadStore();
  assert.deepEqual(Object.keys(ctx.store.planned), []);

  // 5. Save planned entry for tomorrow's Full Body A with unnormalized name + debounced flush
  const ok = ctx.setPlannedExercise(ctx.store, 'Full Body A', '  Drep – s činkou  ', {
    targetDate: '2026-12-29',
    note: 'Skúsiť +2,5 kg',
    sets: [
      { setType: 'working', loadKg: '120', reps: '8', rpe: '8' },
      { setType: 'working', loadKg: '120', reps: '8', rpe: '8.5' },
      { setType: 'working', loadKg: '120', reps: '7', rpe: '9' }
    ]
  });
  assert.equal(ok, true);

  // Simulate debounced edit followed by immediate visibilitychange/pagehide flush
  const writesBefore = memStorage.get('steps_pwa_training_v1');
  ctx.scheduleSaveStore();
  assert.equal(timers.size, 1, 'scheduleSaveStore must queue a pending timeout');
  ctx.flushSaveStore();
  assert.equal(timers.size, 0, 'flushSaveStore must clear pending timer');
  assert.notEqual(memStorage.get('steps_pwa_training_v1'), writesBefore, 'flushSaveStore must persist synchronously');

  // 6. Simulate page reload + date rollover + Program import + template switch
  const reloaded = ctx.loadStore();
  ctx.applyProgramImportToStore(reloaded, {
    ok: true,
    split: 'Upper/Lower',
    workoutLabels: ['Upper A', 'Lower A'],
    program: { 'Upper A': [{ exerciseName: 'Bench', targetSets: 3 }] }
  });
  const savedAfterReload = ctx.getPlannedExercise(reloaded, 'Full Body A', 'drep - s činkou');
  assert.ok(savedAfterReload, 'planned entry must survive reload and Program import');
  assert.equal(savedAfterReload.targetDate, '2026-12-29');
  assert.equal(savedAfterReload.note, 'Skúsiť +2,5 kg');
  assert.equal(savedAfterReload.sets.length, 3);
  assert.equal(savedAfterReload.sets[0].loadKg, '120');
  assert.equal(savedAfterReload.sets[0].reps, '8');
  assert.equal(savedAfterReload.sets[0].rpe, '8');
  assert.ok(ctx.formatPlannedSummary(savedAfterReload).includes('29.12.'));

  // 7. Complete isolation: empty draft with populated store.planned yields zero Sets, zero PRs, zero volume, 0% progress
  const emptyDraft = {
    sessionId: 'tr_20261229_test',
    workoutLabel: 'Full Body A',
    exercises: [
      {
        exerciseName: 'Drep - s činkou',
        targetSets: 3,
        targetReps: '8',
        sets: [
          { setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
          { setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
          { setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false }
        ]
      }
    ]
  };
  const fakeHistSource = {
    lastByWorkout: {
      'Full Body A': {
        dateKey: '2026-12-20',
        exercises: [{ exerciseName: 'Drep - s činkou', sets: [{ setType: 'working', loadKg: 100, reps: 8 }] }]
      }
    },
    recentSessions: [],
    planned: reloaded.planned
  };
  const hist = ctx.computeExerciseHistory('Full Body A', 'Drep - s činkou', fakeHistSource);
  assert.equal(hist.lastSet.loadKg, 100, 'computeExerciseHistory must ignore planned 120 kg');
  assert.equal(hist.pr.loadKg, 100, 'PR must stay 100 kg, never planned 120 kg');

  const summaryBefore = ctx.computeSummary(emptyDraft);
  assert.equal(summaryBefore.workingSetsCount, 0);
  assert.equal(summaryBefore.workingVolumeKg, 0);
  assert.equal(summaryBefore.doneSetsCount, 0);

  const progBefore = ctx.computeProgressStats(emptyDraft);
  assert.equal(progBefore.completedEx, 0);
  assert.equal(progBefore.pct, 0);

  assert.equal(ctx.isExerciseComplete(emptyDraft.exercises[0]), false);
  assert.equal(ctx.exerciseHasNewPr(emptyDraft.exercises[0], hist), false);
  assert.equal(ctx.isSetBeatingPr(emptyDraft.exercises[0].sets[0], hist), false);
  assert.equal(ctx.buildTrainingSaveSets(emptyDraft).ok, false, 'Empty draft with only planned data must not save to Sets');

  // 8. Applying planned on demand fills draft sets with isPlannedPrefill: true, done: false
  const appliedCount = ctx.applyPlannedToDraftSets(emptyDraft.exercises[0].sets, savedAfterReload);
  assert.equal(appliedCount, 3);
  assert.equal(emptyDraft.exercises[0].sets[0].loadKg, '120');
  assert.equal(emptyDraft.exercises[0].sets[0].reps, '8');
  assert.equal(emptyDraft.exercises[0].sets[0].rpe, '8');
  assert.equal(emptyDraft.exercises[0].sets[0].done, false);
  assert.equal(emptyDraft.exercises[0].sets[0].isPlannedPrefill, true);
  assert.equal(emptyDraft.exercises[0].sets[1].done, false);
  assert.equal(emptyDraft.exercises[0].sets[2].done, false);

  // Even WITH 120 kg × 8 prefilled on all working sets, uncommitted prefills remain strictly isolated
  assert.equal(ctx.computeSummary(emptyDraft).workingSetsCount, 0);
  assert.equal(ctx.computeSummary(emptyDraft).workingVolumeKg, 0);
  assert.equal(ctx.computeProgressStats(emptyDraft).pct, 0);
  assert.equal(ctx.isExerciseComplete(emptyDraft.exercises[0]), false);
  assert.equal(ctx.isSetBeatingPr(emptyDraft.exercises[0].sets[0], hist), false);
  assert.equal(ctx.exerciseHasNewPr(emptyDraft.exercises[0], hist), false);
  assert.equal(ctx.buildTrainingSaveSets(emptyDraft).ok, false);

  // 9. Single planned/estimate weight prefills ALL working sets (done: false)
  const singlePlan = {
    targetDate: '2026-12-29',
    note: '',
    sets: [{ setType: 'working', loadKg: '115', reps: '8', rpe: '8' }]
  };
  const freshDraftSets = [
    { setType: 'warmup', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
    { setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
    { setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
    { setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false }
  ];
  assert.equal(ctx.applyPlannedToDraftSets(freshDraftSets, singlePlan, { onlyUncommitted: true }), 3);
  assert.equal(freshDraftSets[0].loadKg, '', 'warmup set must NOT be prefilled');
  for (let i = 1; i <= 3; i++) {
    assert.equal(freshDraftSets[i].loadKg, '115');
    assert.equal(freshDraftSets[i].reps, '8');
    assert.equal(freshDraftSets[i].done, false);
    assert.equal(freshDraftSets[i].isPlannedPrefill, true);
  }
  // Promoting one set to lifted (done: true, isPlannedPrefill: false) includes ONLY that set
  freshDraftSets[1].done = true;
  freshDraftSets[1].isPlannedPrefill = false;
  const promotedDraft = {
    exercises: [{ exerciseName: 'Drep - s činkou', targetSets: 3, targetReps: '8', sets: freshDraftSets }]
  };
  const promotedSave = ctx.buildTrainingSaveSets(promotedDraft);
  assert.equal(promotedSave.ok, true);
  assert.equal(promotedSave.workingSetsCount, 1);
  assert.equal(promotedSave.workingVolumeKg, 920);
  assert.equal(ctx.computeSummary(promotedDraft).workingSetsCount, 1);

  // Clear only Full Body A without deleting Full Body B
  ctx.setPlannedExercise(reloaded, 'Full Body B', 'RDL', {
    targetDate: null,
    note: '',
    sets: [{ setType: 'working', loadKg: '90', reps: '10', rpe: '7.5' }]
  });
  assert.equal(ctx.clearPlannedExercise(reloaded, 'Full Body A', 'Drep - s činkou'), true);
  assert.equal(ctx.getPlannedExercise(reloaded, 'Full Body A', 'Drep - s činkou'), null);
  assert.ok(ctx.getPlannedExercise(reloaded, 'Full Body B', 'RDL'), 'Full Body B plan must remain intact');
  assert.equal(ctx.clearPlannedWorkout(reloaded, 'Full Body B'), true);
  assert.equal(Object.keys(reloaded.planned).length, 0);
});

test('Kroky screen: Stitch-aligned 7d steps bars and compact 7d weight moving-average card (strictly raw weights, no 7d/14d/30d toggles)', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. Markup placement inside #panelSteps: #weightTrendCard strictly BELOW #recentGrid, NO 7d/14d/30d toggles
  const stepsStart = html.indexOf('id="panelSteps"');
  const dayStart = html.indexOf('id="panelDay"');
  assert.ok(stepsStart !== -1 && dayStart > stepsStart);
  const stepsHtml = html.slice(stepsStart, dayStart);
  const recentIdx = stepsHtml.indexOf('id="recentGrid"');
  const weightIdx = stepsHtml.indexOf('id="weightTrendCard"');
  const controlsIdx = stepsHtml.indexOf('class="steps-controls"');
  assert.ok(recentIdx !== -1 && weightIdx > recentIdx && controlsIdx > weightIdx, '#weightTrendCard must sit below #recentGrid and above .steps-controls');
  assert.ok(stepsHtml.includes('data-module="weight"'), '#weightTrendCard must respect weight module visibility');
  for (const id of ['weightAvgValue', 'weightAvgMeta', 'weightSparkWrap', 'weightMinVal', 'weightMaxVal', 'weightDeltaVal']) {
    assert.ok(stepsHtml.includes(`id="${id}"`), `Missing #${id} inside #panelSteps`);
  }
  assert.ok(!/data-tf=|14d|30d/i.test(stepsHtml), '#panelSteps must NOT include 7d/14d/30d toggles');

  // 2. Stitch bar density & card CSS checks (no forbidden properties)
  assert.ok(/\.bar-fill\s*\{[\s\S]*?max-width:\s*34px/.test(css), '.bar-fill must use wider Stitch bar max-width');
  assert.ok(/\.recent-bars-band\s*\{[\s\S]*?height:\s*78px/.test(css), '.recent-bars-band must use compact height for single-viewport fit');
  assert.ok(/\.weight-trend-card\s*\{[\s\S]*?border-radius:\s*16px/.test(css), '.weight-trend-card must use 16px border radius');
  assert.ok(/\.weight-spark-svg\s*\{[\s\S]*?height:\s*44px/.test(css), '.weight-spark-svg must stay compact');
  assert.ok(/\.step-btn\.primary\s*\{[\s\S]*?min-height:\s*4[4-9]px/.test(css), '.step-btn.primary must preserve >= 44px touch target');
  assert.ok(/\.step-btn\.secondary\s*\{[\s\S]*?min-height:\s*4[4-9]px/.test(css), '.step-btn.secondary must preserve >= 44px touch target');
  assert.ok(/\.weight-trend-hero\s*\{[\s\S]*?tabular-nums/.test(css), '.weight-trend-hero must use tabular-nums');

  // 3. Strictly CSP-safe SVG DOM construction in renderWeightTrendCard
  const renderFnStart = appJs.indexOf('function renderWeightTrendCard(');
  const renderFnEnd = appJs.indexOf('function renderRecentChart(');
  assert.ok(renderFnStart !== -1 && renderFnEnd > renderFnStart);
  const renderFnBody = appJs.slice(renderFnStart, renderFnEnd);
  assert.ok(renderFnBody.includes('createElementNS'), 'renderWeightTrendCard must build SVG via createElementNS');
  assert.ok(!renderFnBody.includes('innerHTML'), 'renderWeightTrendCard must not use innerHTML');

  // 4. Behavioral VM test of computeStepsTabWeightSeries (derives from raw day.weight only, ignores null gaps & derived fields)
  const fnStart = appJs.indexOf('function computeStepsTabWeightSeries(');
  const fnEnd = appJs.indexOf('function renderWeightTrendCard(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart);
  const ctx = {
    Math,
    Number,
    Array,
    isFinite,
    shiftDateKey: (iso, delta) => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
      return dt.toISOString().slice(0, 10);
    }
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(fnStart, fnEnd), ctx);

  const daysMap = {
    '2026-12-22': { key: '2026-12-22', dayShort: 'Ut', weight: 83.0, movingAvg7: 999 },
    '2026-12-23': { key: '2026-12-23', dayShort: 'St', weight: null, movingAvg7: 999 },
    '2026-12-24': { key: '2026-12-24', dayShort: 'Št', weight: 82.6, movingAvg7: 999 },
    '2026-12-25': { key: '2026-12-25', dayShort: 'Pi', weight: 82.2, movingAvg7: 999 },
    '2026-12-26': { key: '2026-12-26', dayShort: 'So', weight: null, movingAvg7: 999 },
    '2026-12-27': { key: '2026-12-27', dayShort: 'Ne', weight: 82.0, movingAvg7: 999 },
    '2026-12-28': { key: '2026-12-28', dayShort: 'Po', weight: 81.7, movingAvg7: 999 }
  };
  const keys = Object.keys(daysMap);
  const series = ctx.computeStepsTabWeightSeries(keys, (k) => daysMap[k] || null, 7);
  assert.equal(series.loggedDays, 5);
  assert.equal(series.minKg, 81.7);
  assert.equal(series.maxKg, 83.0);
  assert.equal(series.deltaKg, -1.3);
  // (83.0 + 82.6 + 82.2 + 82.0 + 81.7) / 5 = 82.3 (must ignore fake movingAvg7: 999)
  assert.equal(series.latestAvgKg, 82.3);
  assert.equal(series.points[1].rawWeight, null);
  assert.equal(series.points[1].movingAvg, 83.0);

  // Empty 7d window -> clean nulls (never 0)
  const emptySeries = ctx.computeStepsTabWeightSeries(keys, () => ({ weight: null }), 7);
  assert.equal(emptySeries.hasData, false);
  assert.equal(emptySeries.latestAvgKg, null);
  assert.equal(emptySeries.minKg, null);
  assert.equal(emptySeries.maxKg, null);
  assert.equal(emptySeries.deltaKg, null);
  assert.equal(emptySeries.loggedDays, 0);
});

test('Training equipmentSettings: backward-compatible loadStore, cross-workout carryover, Sets history fallback, and refresh survival', async () => {
  const vm = await import('node:vm');
  const trainingJs = stripJsComments(read('training.js'));

  const sliceBetween = (startStr, endStr) => {
    const a = trainingJs.indexOf(startStr);
    const b = trainingJs.indexOf(endStr);
    assert.ok(a !== -1 && b > a, `Expected slice ${startStr} .. ${endStr}`);
    return trainingJs.slice(a, b);
  };

  // Structural guards: fetchTraining, applyProgramImportToStore, and handleTrainingSavedEvent must never overwrite equipmentSettings
  for (const [name, s, e] of [
    ['applyProgramImportToStore', 'function applyProgramImportToStore(', 'function selectWorkoutLabel('],
    ['handleTrainingSavedEvent', 'function handleTrainingSavedEvent(', 'function onTabActivated('],
    ['fetchTraining', 'async function fetchTraining(', 'function handleSaveTraining(']
  ]) {
    const body = sliceBetween(s, e);
    assert.equal(/\.equipmentSettings\b/.test(body), false, `${name} must NEVER overwrite store.equipmentSettings`);
  }

  // Write-through check in settingInput handler
  assert.ok(
    /setEquipmentSettingOverride\(\s*store,\s*ex\.exerciseName,\s*val\s*\)/.test(trainingJs),
    'settingInput handler must write through to store.equipmentSettings via setEquipmentSettingOverride'
  );

  const memStorage = new Map();
  const ctx = {
    STORAGE_TRAINING_KEY: 'steps_pwa_training_v1',
    DEFAULT_WORKOUT_LABELS: ['Full Body A', 'Full Body B', 'Full Body C'],
    SET_TYPES: ['working', 'warmup', 'backoff', 'drop'],
    RPE_OPTIONS: ['', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'],
    WEIGHT_STEPS: [2.5, 1, 5, 0.5],
    store: null,
    localStorage: {
      getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
      setItem: (k, v) => { memStorage.set(k, String(v)); },
      removeItem: (k) => { memStorage.delete(k); }
    },
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    parseInt,
    isFinite
  };
  vm.createContext(ctx);
  vm.runInContext([
    sliceBetween('function defaultPrefs(', 'function getPrefs('),
    sliceBetween('function defaultStore(', 'function parseDecimal('),
    'function parseDecimal(raw) { if (raw === null || raw === undefined) return null; const s = String(raw).trim().replace(",", "."); if (!s) return null; const n = Number(s); return isFinite(n) ? n : null; }',
    'function parseIntValue(raw) { if (raw === null || raw === undefined) return null; const s = String(raw).trim(); if (!/^-?\\d+$/.test(s)) return null; const n = parseInt(s, 10); return isFinite(n) ? n : null; }',
    'function genUid() { return "u_" + Math.random().toString(36).slice(2, 7); }',
    sliceBetween('function normalizeExerciseName(', 'function extractWorkingSetsFromSession('),
    sliceBetween('function sanitizePlannedSets(', 'function plannedEntryHasContent('),
    sliceBetween('function sanitizeEquipmentSettingsMap(', 'function buildExercisesFromProgram('),
    sliceBetween('function applyProgramImportToStore(', 'function selectWorkoutLabel(')
  ].join('\n'), ctx);

  // 1. Backward compatibility: legacy store without equipmentSettings -> {}
  memStorage.set('steps_pwa_training_v1', JSON.stringify({
    version: 1,
    program: {},
    lastByWorkout: {},
    recentSessions: [],
    drafts: {}
  }));
  ctx.store = ctx.loadStore();
  assert.deepEqual(Object.keys(ctx.store.equipmentSettings), []);

  // 2. Sanitization: trims, normalizes keys, caps at 60 chars, drops empty values
  memStorage.set('steps_pwa_training_v1', JSON.stringify({
    version: 1,
    equipmentSettings: {
      '  Leg Press – šikmý  ': '  Sedadlo 4, ' + 'x'.repeat(80),
      'Bench Press': '   '
    }
  }));
  const sanitized = ctx.loadStore();
  assert.equal(sanitized.equipmentSettings['leg press - šikmý'].length, 60);
  assert.equal('bench press' in sanitized.equipmentSettings, false);

  // 3. Priority order: Program < latest server Sets < local equipmentSettings override
  const s = ctx.defaultStore();
  s.lastByWorkout = {
    'Full Body A': {
      dateKey: '2026-12-20',
      exercises: [
        {
          exerciseName: 'Leg Press - šikmý',
          equipmentSetting: 'Opierka 2',
          sets: [{ setType: 'working', loadKg: 140, reps: 10, equipmentSetting: 'Opierka 2' }]
        }
      ]
    }
  };
  s.recentSessions = [
    {
      dateKey: '2026-12-24',
      workoutLabel: 'Full Body B',
      exercises: [
        {
          exerciseName: '  leg press – šikmý ',
          equipmentSetting: 'Opierka 3, doraz 1',
          sets: []
        }
      ]
    }
  ];
  // No local override -> picks latest server Sets value (2026-12-24 beats 2026-12-20 and Program)
  assert.equal(ctx.resolveEquipmentSetting(s, 'LEG PRESS — šikmý', 'Program default'), 'Opierka 3, doraz 1');
  // No history & no override -> falls back to Program
  assert.equal(ctx.resolveEquipmentSetting(s, 'Chest Press', 'Sedadlo 5'), 'Sedadlo 5');

  // 4. Write-through carryover from Full Body A to Full Body B & survival across Program import + reload
  assert.equal(ctx.setEquipmentSettingOverride(s, 'Leg Press – šikmý', 'Sedadlo 4, úzky postoj'), true);
  assert.equal(ctx.resolveEquipmentSetting(s, 'leg press - šikmý', 'Program default'), 'Sedadlo 4, úzky postoj');

  ctx.store = s;
  ctx.saveStore();
  const reloaded = ctx.loadStore();
  ctx.applyProgramImportToStore(reloaded, {
    ok: true,
    split: 'Full Body',
    workoutLabels: ['Full Body A', 'Full Body B'],
    program: {
      'Full Body B': [{ exerciseName: 'Leg Press - šikmý', equipmentSetting: 'Starý program' }]
    }
  });
  assert.equal(ctx.resolveEquipmentSetting(reloaded, 'Leg Press - šikmý', 'Starý program'), 'Sedadlo 4, úzky postoj');

  // 5. Clearing deletes local override key and reverts to latest server Sets fallback
  assert.equal(ctx.setEquipmentSettingOverride(reloaded, 'Leg Press - šikmý', '   '), true);
  assert.equal('leg press - šikmý' in reloaded.equipmentSettings, false);
  assert.equal(ctx.resolveEquipmentSetting(reloaded, 'Leg Press - šikmý', 'Starý program'), 'Opierka 3, doraz 1');
});

test('Stats view (#reportModalBackdrop): 7d/14d/30d toggle, CSP-safe SVG charts, raw-only moving average, and null-safe recovery/days', async () => {
  const vm = await import('node:vm');
  const html = read('index.html');
  const appJs = stripJsComments(read('app.js'));
  const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. Markup checks inside #reportModalBackdrop
  const startIdx = html.indexOf('id="reportModalBackdrop"');
  const endIdx = html.indexOf('id="modulesModalBackdrop"');
  assert.ok(startIdx !== -1 && endIdx > startIdx);
  const modalHtml = html.slice(startIdx, endIdx);
  for (const id of [
    'reportPeriod7Btn', 'reportPeriod14Btn', 'reportPeriod30Btn',
    'reportSummary', 'statsWeightCard', 'statsWeightChart',
    'statsWeightMin', 'statsWeightMax', 'statsWeightDelta',
    'statsStepsCard', 'statsStepsChart',
    'statsRecoveryCard', 'statsRecoveryGrid',
    'statsRecentDaysCard', 'statsRecentDaysList',
    'reportDownloadBtn'
  ]) {
    assert.ok(modalHtml.includes(`id="${id}"`), `Missing #${id} inside #reportModalBackdrop`);
  }

  // 2. CSS checks: 3-column period toggle, 16px cards, 44px controls, no forbidden properties
  assert.ok(/\.report-period-segmented\s*\{[\s\S]*?repeat\(3,/.test(css), '.report-period-segmented must have 3 columns');
  assert.ok(/\.stats-card\s*\{[\s\S]*?border-radius:\s*16px/.test(css), '.stats-card must use 16px radius');
  assert.ok(/\.report-close-btn\s*\{[\s\S]*?min-height:\s*44px/.test(css), '.report-close-btn must be >= 44px');

  // 3. CSP-safe rendering checks (createElementNS SVG, zero innerHTML)
  for (const [fnName, s, e] of [
    ['renderStatsWeightChart', 'function renderStatsWeightChart(', 'function renderStatsStepsChart('],
    ['renderStatsStepsChart', 'function renderStatsStepsChart(', 'function renderStatsRecovery('],
    ['renderStatsRecovery', 'function renderStatsRecovery(', 'function renderStatsRecentDays('],
    ['renderStatsRecentDays', 'function renderStatsRecentDays(', 'function formatConfidenceLabel(']
  ]) {
    const a = appJs.indexOf(s);
    const b = appJs.indexOf(e);
    assert.ok(a !== -1 && b > a, `${fnName} must be extractable`);
    const body = appJs.slice(a, b);
    assert.ok(!body.includes('innerHTML'), `${fnName} must NOT use innerHTML`);
    if (fnName.includes('Chart')) {
      assert.ok(body.includes('createElementNS'), `${fnName} must render SVG via createElementNS`);
    }
  }

  // 4. Behavioral VM test of normalizeStatsDailyRow, buildStatsWeightModel, and buildStatsSummaryFromRows
  const fnStart = appJs.indexOf('function normalizeStatsDailyRow(');
  const fnEnd = appJs.indexOf('function getLocal7DayRows(');
  assert.ok(fnStart !== -1 && fnEnd > fnStart);
  const ctx = {
    Math, Number, Array, Object, String, Boolean, RegExp, isFinite,
    shiftDateKey: (iso, delta) => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
      return dt.toISOString().slice(0, 10);
    }
  };
  vm.createContext(ctx);
  vm.runInContext(appJs.slice(fnStart, fnEnd), ctx);

  const sampleRows = [
    { dateKey: '2026-12-22', weight: 84.0, movingAvg7: 999, steps: 8000, kcal: 2100, training: true, workoutLabel: 'Full Body A', sleepDurationMin: 450, restingHr: 58, navelCm: 86.0, note: 'OK' },
    { dateKey: '2026-12-23', weight: null, movingAvg7: 999, steps: 10500, kcal: null, training: false, sleepDurationMin: null, restingHr: null, navelCm: null },
    { dateKey: '2026-12-24', weight: 83.6, movingAvg7: 999, steps: 9500, kcal: 2050, training: true, workoutLabel: 'Full Body B', sleepDurationMin: 480, restingHr: 56, navelCm: null }
  ];
  const stats = ctx.buildStatsSummaryFromRows(sampleRows);
  assert.equal(stats.loggedWeightDays, 2);
  assert.equal(stats.weightModel.minKg, 83.6);
  assert.equal(stats.weightModel.maxKg, 84.0);
  assert.equal(stats.weightModel.deltaKg, -0.4);
  // Ignores fake movingAvg7: 999 and null weight day -> (84.0 + 83.6) / 2 = 83.8
  assert.equal(stats.weightModel.latestAvgKg, 83.8);
  assert.equal(stats.weightModel.points[1].weight, null);
  assert.equal(stats.weightModel.points[1].ma7, 84.0);
  assert.equal(stats.loggedKcalDays, 2);
  assert.equal(stats.avgKcal, 2075);
  assert.equal(stats.workoutsCount, 2);
  assert.equal(stats.avgSleepMin, 465);
  assert.equal(stats.loggedSleepDays, 2);
  assert.equal(stats.avgRestingHr, 57);
  assert.equal(stats.loggedHrDays, 2);
  assert.equal(stats.latestNavelCm, 86.0);
  assert.equal(stats.loggedNavelDays, 1);

  // Empty/null row stays null (never 0)
  const emptyStats = ctx.buildStatsSummaryFromRows([{ dateKey: '2026-12-28', weight: null, steps: 0, kcal: null, sleepDurationMin: null, restingHr: null, navelCm: null }]);
  assert.equal(emptyStats.avgWeightKg, null);
  assert.equal(emptyStats.avgKcal, null);
  assert.equal(emptyStats.loggedKcalDays, 0);
  assert.equal(emptyStats.avgSleepMin, null);
  assert.equal(emptyStats.avgRestingHr, null);
  assert.equal(emptyStats.latestNavelCm, null);
});

test('Rest timer gym-audible Web Audio synthesis: 1.8-2.6 kHz harmonic/dual-tone, anti-clipping gain mix, mute/volume respect, and vibration fallback', async () => {
  const vm = await import('node:vm');
  const trainingJs = stripJsComments(read('training.js'));

  const sliceBetween = (startMarker, endMarker) => {
    const a = trainingJs.indexOf(startMarker);
    const b = trainingJs.indexOf(endMarker);
    assert.ok(a !== -1 && b > a, `Could not slice between "${startMarker}" and "${endMarker}"`);
    return trainingJs.slice(a, b);
  };

  assert.ok(trainingJs.includes('TIMER_AUDIO_SPEC'), 'training.js must define TIMER_AUDIO_SPEC');
  assert.ok(trainingJs.includes("primaryWave: 'triangle'"), 'training.js must use triangle primary waveform');
  assert.ok(trainingJs.includes("harmonicWave: 'sawtooth'"), 'training.js must use sawtooth harmonic waveform');
  assert.ok(trainingJs.includes('createBiquadFilter'), 'training.js should gently filter harmonic fizz via BiquadFilter');

  const oscEvents = [];
  const gainEvents = [];
  const vibCalls = [];
  const toasts = [];
  let prefs = { soundOn: true, vibrateOn: true, timerVolume: 85 };
  let audioSupported = true;
  let resumeCalled = 0;

  const makeAudioParam = (kind, bag) => ({
    setValueAtTime: (v, t) => bag.push({ kind, op: 'set', v, t }),
    linearRampToValueAtTime: (v, t) => bag.push({ kind, op: 'lin', v, t }),
    exponentialRampToValueAtTime: (v, t) => bag.push({ kind, op: 'exp', v, t })
  });

  function FakeAudioContext() {
    this.currentTime = 1.0;
    this.state = 'suspended';
    this.destination = { id: 'dest' };
    this.resume = () => { resumeCalled += 1; this.state = 'running'; return Promise.resolve(); };
    this.createGain = () => ({
      gain: makeAudioParam('gain', gainEvents),
      connect: () => {}
    });
    this.createBiquadFilter = () => ({
      type: '',
      frequency: makeAudioParam('filterFreq', gainEvents),
      Q: makeAudioParam('filterQ', gainEvents),
      connect: () => {}
    });
    this.createOscillator = () => {
      const rec = { type: '', freq: null, started: null, stopped: null };
      oscEvents.push(rec);
      return {
        set type(v) { rec.type = v; },
        get type() { return rec.type; },
        frequency: { setValueAtTime: (v) => { rec.freq = v; } },
        connect: () => {},
        start: (t) => { rec.started = t; },
        stop: (t) => { rec.stopped = t; }
      };
    };
  }

  const ctx = {
    Math,
    Number,
    Boolean,
    Promise,
    isFinite,
    audioCtx: null,
    window: {
      get AudioContext() { return audioSupported ? FakeAudioContext : undefined; },
      webkitAudioContext: undefined
    },
    navigator: {
      vibrate: (p) => { vibCalls.push(Array.isArray(p) ? Array.from(p) : p); return true; }
    },
    getPrefs: () => prefs,
    getApp: () => ({
      vibrate: (p) => vibCalls.push(Array.isArray(p) ? Array.from(p) : p),
      showToast: (msg) => toasts.push(msg)
    })
  };
  vm.createContext(ctx);
  vm.runInContext([
    sliceBetween('function vibrateIfAllowed(', 'function getActivityProfile('),
    sliceBetween('function ensureAudioContext(', 'function shouldHoldWakeLock('),
    'this.__spec = TIMER_AUDIO_SPEC;'
  ].join('\n'), ctx);

  const spec = ctx.__spec;
  for (const key of ['warningFreqHz', 'finishFreqHz', 'finishHighFreqHz', 'testFreqHz', 'testHighFreqHz']) {
    assert.ok(spec[key] >= 1800 && spec[key] <= 2600, `${key} (${spec[key]} Hz) must be in 1.8–2.6 kHz range`);
  }
  assert.ok(spec.primaryMix + spec.harmonicMix <= 1.0, 'Waveform mix sum must stay <= 1.0 to avoid clipping');

  // 1. Warning beep: resumes AudioContext, fires double-tick harmonic burst at 1960 Hz + subtle vibration
  ctx.playWarningBeep();
  assert.equal(resumeCalled, 1);
  assert.equal(oscEvents.length, 4, 'Warning double-tick should create 2 oscillators per tick');
  assert.ok(oscEvents.every((o) => o.freq === spec.warningFreqHz));
  assert.ok(oscEvents.some((o) => o.type === 'triangle') && oscEvents.some((o) => o.type === 'sawtooth'));
  assert.deepEqual(vibCalls, [35]);

  // 2. Finish beep: 4-burst pattern ending in dual-tone chord (2200 + 2580 Hz)
  oscEvents.length = 0;
  ctx.playFinishBeep();
  assert.equal(oscEvents.length, 9, 'Finish beep: 3x2 + final dual-tone accent 3 oscillators');
  assert.ok(oscEvents.some((o) => o.freq === spec.finishFreqHz));
  assert.ok(oscEvents.some((o) => o.freq === spec.finishHighFreqHz));

  // 3. Muted sound: plays zero oscillators and falls back to subtle non-intrusive vibration on warning
  oscEvents.length = 0;
  vibCalls.length = 0;
  prefs = { soundOn: false, vibrateOn: true, timerVolume: 85 };
  ctx.playWarningBeep();
  ctx.playFinishBeep();
  assert.equal(oscEvents.length, 0, 'Muted timer must NOT synthesize oscillators');
  assert.deepEqual(vibCalls, [[30, 40, 30]]);

  // 4. Test tone at 0% volume respects volume control and shows toast
  prefs = { soundOn: true, vibrateOn: true, timerVolume: 0 };
  ctx.playTestTone();
  assert.equal(oscEvents.length, 0);
  assert.ok(toasts.some((t) => t.includes('0 %')));

  // 5. Unsupported AudioContext falls back gracefully to vibration
  audioSupported = false;
  ctx.audioCtx = null;
  vibCalls.length = 0;
  prefs = { soundOn: true, vibrateOn: true, timerVolume: 85 };
  ctx.playWarningBeep();
  assert.deepEqual(vibCalls, [[30, 40, 30]]);

  // 6. Anti-clipping envelope bounds check at 100% volume
  audioSupported = true;
  ctx.audioCtx = null;
  gainEvents.length = 0;
  prefs = { soundOn: true, vibrateOn: true, timerVolume: 100 };
  ctx.playFinishBeep();
  const envPeaks = gainEvents.filter((e) => e.kind === 'gain' && e.op === 'lin').map((e) => e.v);
  assert.ok(envPeaks.length >= 4 && envPeaks.every((v) => v > 0.8 && v < 1.0), 'Peak envelope gain must be loud yet strictly < 1.0');
  const releases = gainEvents.filter((e) => e.kind === 'gain' && e.op === 'exp').map((e) => e.v);
  assert.ok(releases.every((v) => v >= 0.0001), 'Exponential ramps must stay strictly positive');
});

test('custom food submission modal markup, guardrails, queue safety, and reconcileCustomFoods lifecycle', async () => {
  const vm = await import('node:vm');
  const indexHtml = read('index.html');
  const appJs = read('app.js');
  const css = read('styles.css');
  const features = read('docs/SYSTEM_FEATURES.md');
  const sheetSchema = read('docs/SHEET_SCHEMA.md');

  // 1. Markup & zero required attributes inside #foodSubmitModalBackdrop
  for (const id of [
    'dayFoodSubmitBtn',
    'dayFoodPendingMeta',
    'foodSubmitModalBackdrop',
    'foodModalTitle',
    'foodModalCloseBtn',
    'foodSubmitForm',
    'foodEditBanner',
    'foodEditBannerText',
    'foodCancelEditBtn',
    'foodNameInput',
    'foodUnitSelect',
    'foodKcalInput',
    'foodProteinInput',
    'foodCarbsInput',
    'foodFatInput',
    'foodPackSizeInput',
    'foodStatusSelect',
    'foodMacroWarning',
    'foodExtraDetails',
    'foodRoleInput',
    'foodZeroWasteSelect',
    'foodShopInput',
    'foodFormStatus',
    'foodSubmitBtn',
    'foodRefreshBtn',
    'foodSearchInput',
    'foodPendingList'
  ]) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }

  const modalStart = indexHtml.indexOf('id="foodSubmitModalBackdrop"');
  const modalEnd = indexHtml.indexOf('id="celebrationLayer"');
  assert.ok(modalStart > 0 && modalEnd > modalStart, '#foodSubmitModalBackdrop must sit before #celebrationLayer');
  const modalSlice = indexHtml.slice(modalStart, modalEnd);
  assert.ok(!/\brequired\b/i.test(modalSlice), '#foodSubmitModalBackdrop must not use native required attributes');

  // 2. PermanentApiError codes & queue safety (dateKey + eviction)
  for (const code of ['INVALID_FOOD', 'FOOD_NOT_FOUND', 'FOOD_DB_NOT_CONFIGURED', 'INVALID_FOOD_DB_ID', 'FOOD_DB_ACCESS_DENIED']) {
    assert.ok(appJs.includes(`'${code}'`), `PermanentApiError handling must include ${code}`);
  }
  assert.ok(appJs.includes('payload.food = op.food'), 'flushQueue must forward payload.food for submitFood');
  assert.ok(appJs.includes('handleFoodSubmittedResult(op.opId, res)'), 'flushQueue must reconcile submitFood success');
  assert.ok(appJs.includes('handleFoodUpdatedResult(op.opId, res)'), 'flushQueue must reconcile updateFood success');
  assert.ok(appJs.includes('handleFoodSubmitError(op.opId, err.message)'), 'flushQueue must record PermanentApiError for submitFood/updateFood');
  assert.ok(appJs.includes("enterFoodEditMode") && appJs.includes("enqueueFoodUpdateOp"), 'Edit mode handlers must exist');
  assert.ok(appJs.includes("food-quick-status-select") && appJs.includes("food-item-edit-btn"), 'Inline quick status select & edit button must exist');
  const enqueueStart = appJs.indexOf('function enqueueFoodOp(');
  const enqueueEnd = appJs.indexOf('function handleFoodSubmittedResult(');
  const enqueueSlice = appJs.slice(enqueueStart, enqueueEnd);
  assert.ok(enqueueSlice.includes('dateKey:'), 'enqueueFoodOp must include dateKey so loadQueue() keeps submitFood ops');

  // 3. overlayStack / Escape / popstate / showSetup wiring
  assert.ok(appJs.includes('closeFoodModal(false)'), 'showSetup/popstate/Escape must close food modal');
  assert.ok(appJs.includes("pushHistoryOverlay('food')"), 'openFoodModal must push overlay state');

  // 4. Docs parity for getFoods / submitFood / updateFood & FOOD_DB_SPREADSHEET_ID
  assert.ok(
    features.includes("action: 'getFoods'") &&
    features.includes("action: 'submitFood'") &&
    features.includes("action: 'updateFood'")
  );
  assert.ok(features.includes('FOOD_DB_SPREADSHEET_ID'));
  assert.ok(sheetSchema.includes('FOOD_DB_SPREADSHEET_ID'));

  // 5. Calorie/macro isolation: customFoods must never feed day calorie/macro/weight calculators
  for (const fnName of ['getEffectiveDay', 'buildUnifiedMacroDayPatch', 'computeStepsTabWeightSeries']) {
    const start = appJs.indexOf(`function ${fnName}(`);
    assert.ok(start > 0, `Expected ${fnName} in app.js`);
    const nextFn = appJs.indexOf('\nfunction ', start + 1);
    const body = appJs.slice(start, nextFn > start ? nextFn : start + 2500);
    assert.ok(!body.includes('customFoods'), `${fnName} must NOT read customFoods`);
  }

  // 6. Stitch CSS hygiene for new .food-* rules
  const foodCssStart = css.indexOf('.food-');
  assert.ok(foodCssStart > 0, 'Expected .food-* styles in styles.css');
  const foodCss = css.slice(foodCssStart);
  assert.ok(!/100d?vh/i.test(foodCss));
  assert.ok(!/\border\s*:/i.test(foodCss));
  assert.ok(!/\bitalic\b/i.test(foodCss));

  // 7. VM lifecycle test for pure food helpers + computeFoodMacroWarning + reconcileCustomFoods
  const helperStart = appJs.indexOf('const ALLOWED_FOOD_UNITS =');
  const helperEnd = appJs.indexOf('function getPendingFoodOpIds(');
  assert.ok(helperStart > 0 && helperEnd > helperStart, 'Food helper slice not found in app.js');
  const ctx = vm.createContext({
    Set, Map, Array, Object, String, Number, Date, Math, JSON, RegExp, isFinite
  });
  vm.runInContext(
    appJs.slice(helperStart, helperEnd) +
      '\nthis.__api = { normalizeFoodKeyText, buildFoodDuplicateKey, parseOptionalFoodMacro, computeFoodMacroWarning, sanitizeCustomFoodsList, validateCustomFoodInput, filterCustomFoodsList, mapServerFoodStatusToLocal, reconcileCustomFoods };',
    ctx
  );
  const api = ctx.__api;

  assert.equal(api.normalizeFoodKeyText("  '=Šošovica   červená "), '=sosovica cervena');
  assert.equal(api.normalizeFoodKeyText('  Šošovica   červená '), 'sosovica cervena');
  assert.equal(api.buildFoodDuplicateKey('Kuracie prsia', '100g'), 'kuracie prsia|100g');
  const pEmpty = api.parseOptionalFoodMacro('', 0, 2000, true);
  assert.equal(pEmpty.ok, true);
  assert.equal(pEmpty.value, null);
  const pComma = api.parseOptionalFoodMacro('12,46', 0, 200, false);
  assert.equal(pComma.ok, true);
  assert.equal(pComma.value, 12.5);

  // Macro math check (non-blocking)
  assert.equal(api.computeFoodMacroWarning(200, 10, 20, null).warning, false, 'Missing field -> no warning');
  const withinTol = api.computeFoodMacroWarning(140, 10, 10, 5); // est=125, diff=15 <= max(20, 18.75)
  assert.equal(withinTol.warning, false);
  assert.equal(withinTol.estKcal, 125);
  const exceedsLow = api.computeFoodMacroWarning(400, 10, 10, 5); // est=125, diff=275 > 20
  assert.equal(exceedsLow.warning, true);
  assert.equal(exceedsLow.estKcal, 125);
  const exceedsPct = api.computeFoodMacroWarning(700, 30, 60, 20); // est=540, 15%=81, diff=160 > 81
  assert.equal(exceedsPct.warning, true);
  assert.equal(exceedsPct.estKcal, 540);

  // Offline add + reload JSON round-trip preserves local_pending, velkostBalenia, preference, and null macros
  const vBadPack = api.validateCustomFoodInput({ name: 'Tvaroh', jednotka: '100g', velkostBalenia: '0' });
  assert.equal(vBadPack.ok, false);
  const vBadStatus = api.validateCustomFoodInput({ name: 'Tvaroh', jednotka: '100g', status: 'pending' });
  assert.equal(vBadStatus.ok, false);

  const vOk = api.validateCustomFoodInput({
    name: '  Ovsená kaša  ',
    jednotka: '100g',
    status: 'preferujem',
    kcal: '365',
    proteinG: '',
    carbsG: '60,5',
    fatG: '',
    velkostBalenia: '140,5'
  });
  assert.equal(vOk.ok, true);
  assert.equal(vOk.food.kcal, 365);
  assert.equal(vOk.food.proteinG, null);
  assert.equal(vOk.food.carbsG, 60.5);
  assert.equal(vOk.food.fatG, null);
  assert.equal(vOk.food.velkostBalenia, 140.5);
  assert.equal(vOk.food.status, 'preferujem');

  const initialList = api.sanitizeCustomFoodsList(JSON.parse(JSON.stringify([{
    ...vOk.food,
    clientOpId: 'op_offline_1',
    status: 'local_pending',
    serverStatus: vOk.food.status,
    createdAt: 1000,
    updatedAt: 1000
  }])));
  assert.equal(initialList.length, 1);
  assert.equal(initialList[0].status, 'local_pending');
  assert.equal(initialList[0].serverStatus, 'preferujem');
  assert.equal(initialList[0].velkostBalenia, 140.5);
  assert.equal(initialList[0].proteinG, null);

  // submit_result -> saved preserving preference & velkostBalenia
  const afterSaved = api.reconcileCustomFoods(initialList, {
    type: 'submit_result',
    opId: 'op_offline_1',
    res: {
      status: 'saved',
      food: { foodId: 'fd_abc', name: 'Ovsená kaša', jednotka: '100g', status: 'preferujem', velkostBalenia: 140.5 }
    }
  }, new Set());
  assert.equal(afterSaved[0].status, 'saved');
  assert.equal(afterSaved[0].serverStatus, 'preferujem');
  assert.equal(afterSaved[0].velkostBalenia, 140.5);
  assert.equal(afterSaved[0].foodId, 'fd_abc');

  // submit_result -> duplicate preserves serverStatus
  const afterDup = api.reconcileCustomFoods([{
    clientOpId: 'op_dup_1',
    name: 'Skyr',
    jednotka: '100g',
    status: 'local_pending'
  }], {
    type: 'submit_result',
    opId: 'op_dup_1',
    res: {
      status: 'duplicate',
      food: { foodId: 'fd_skyr', name: 'Skyr', jednotka: '100g', status: 'ok' }
    }
  }, new Set());
  assert.equal(afterDup[0].status, 'duplicate');
  assert.equal(afterDup[0].serverStatus, 'ok');

  // server_list syncs saved items while preserving unrelated queued local_pending
  const combined = [
    ...afterSaved,
    { clientOpId: 'op_still_queued', name: 'Mandle', jednotka: '100g', status: 'local_pending', kcal: null, proteinG: null, carbsG: null, fatG: null, velkostBalenia: null }
  ];
  const afterServer = api.reconcileCustomFoods(combined, {
    type: 'server_list',
    foods: [
      { foodId: 'fd_abc', name: 'Ovsená kaša', jednotka: '100g', status: 'zaloha', kcal: 365, proteinG: 13, velkostBalenia: 500 }
    ]
  }, new Set(['op_still_queued']));
  const oat = afterServer.find((f) => f.foodId === 'fd_abc');
  const almond = afterServer.find((f) => f.clientOpId === 'op_still_queued');
  assert.equal(oat.status, 'saved');
  assert.equal(oat.serverStatus, 'zaloha');
  assert.equal(oat.proteinG, 13);
  assert.equal(oat.velkostBalenia, 500);
  assert.ok(almond && almond.status === 'local_pending', 'Queued local_pending item must be preserved across server_list');

  // submit_error sets error state without losing entered fields
  const afterErr = api.reconcileCustomFoods([{
    clientOpId: 'op_err_1',
    name: 'Avokádo',
    jednotka: '1ks',
    kcal: 240,
    velkostBalenia: 1,
    status: 'local_pending'
  }], {
    type: 'submit_error',
    opId: 'op_err_1',
    message: 'FOOD_DB_NOT_CONFIGURED'
  }, new Set());
  assert.equal(afterErr[0].status, 'error');
  assert.equal(afterErr[0].name, 'Avokádo');
  assert.equal(afterErr[0].kcal, 240);
  assert.equal(afterErr[0].velkostBalenia, 1);
  assert.equal(afterErr[0].errorMessage, 'FOOD_DB_NOT_CONFIGURED');

  // Legacy snapshot migration (approved/pending/rejected -> saved)
  const migrated = api.sanitizeCustomFoodsList([
    { name: 'Legacy A', jednotka: '100g', status: 'approved', serverStatus: 'preferujem' },
    { name: 'Legacy B', jednotka: '100g', status: 'pending', serverStatus: 'pending' }
  ]);
  assert.equal(migrated[0].status, 'saved');
  assert.equal(migrated[0].serverStatus, 'preferujem');
  assert.equal(migrated[1].status, 'saved');
  assert.equal(migrated[1].serverStatus, null);

  // filterCustomFoodsList matches normalized diacritics across name/shop/role/status
  const filtered = api.filterCustomFoodsList([
    { name: 'Šošovica červená', jednotka: '100g', obchod: 'Lidl', rola: 'sacharid', serverStatus: 'preferujem' },
    { name: 'Tvaroh jemný', jednotka: '100g', obchod: 'Kaufland', rola: 'bielkovina', serverStatus: 'ok' }
  ], 'sosovica');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Šošovica červená');
  assert.equal(api.filterCustomFoodsList(filtered, '').length, 1);

  // reconcileCustomFoods update_result backfills food_id and updates fields
  const afterUpdate = api.reconcileCustomFoods([
    { clientOpId: 'op_upd_1', foodId: null, name: 'Stará potravina', jednotka: '100g', kcal: 150, status: 'local_pending', serverStatus: 'ok' }
  ], {
    type: 'update_result',
    opId: 'op_upd_1',
    res: {
      status: 'updated',
      backfilledFoodId: true,
      food: { foodId: 'fd_backfilled', name: 'Stará potravina', jednotka: '100g', kcal: 180, status: 'preferujem', velkostBalenia: 250 }
    }
  }, new Set());
  assert.equal(afterUpdate[0].status, 'saved');
  assert.equal(afterUpdate[0].foodId, 'fd_backfilled');
  assert.equal(afterUpdate[0].kcal, 180);
  assert.equal(afterUpdate[0].serverStatus, 'preferujem');
  assert.equal(afterUpdate[0].velkostBalenia, 250);
});
