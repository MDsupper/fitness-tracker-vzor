import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function loadCombinedContext() {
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
    isNaN
  });
  const codeSrc = fs.readFileSync(path.join(repoRoot, 'apps-script', 'Code.gs'), 'utf8');
  const reportSrc = fs.readFileSync(path.join(repoRoot, 'apps-script', 'Report.gs'), 'utf8');
  vm.runInContext(codeSrc, ctx, { filename: 'apps-script/Code.gs' });
  vm.runInContext(reportSrc, ctx, { filename: 'apps-script/Report.gs' });
  return ctx;
}

const report = loadCombinedContext();

function makeDay(key, overrides = {}) {
  return {
    key,
    steps: 0,
    weight: null,
    sleepDurationMin: null,
    sleepQuality: null,
    training: false,
    activity: null,
    workoutLabel: null,
    kcal: null,
    proteinG: null,
    navelCm: null,
    highSaltCarbs: false,
    alcohol: false,
    menstruation: false,
    dayKind: null,
    anchorBreakfast: null,
    anchorDinner: null,
    lunchSource: null,
    lunchFlags: [],
    lunchMenuNote: null,
    kcalLow: null,
    kcalHigh: null,
    kcalConfidence: null,
    activityDurationMin: null,
    activityEffort: null,
    activityPainNote: null,
    ...overrides
  };
}

function makeSequence(startIso, count, fn) {
  const [y, m, d] = startIso.split('-').map(Number);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i, 12, 0, 0));
    const key = dt.toISOString().slice(0, 10);
    rows.push(makeDay(key, fn ? fn(i, key) : {}));
  }
  return rows;
}

test('computeRollingWeightAvg: complete 7-day data', () => {
  const rows = makeSequence('2026-12-01', 8, (i) => ({ weight: 80 + i }));
  const avg = report.computeRollingWeightAvg(rows, 7);
  assert.equal(avg.length, 8);
  assert.equal(avg[0], 80);
  assert.equal(avg[1], 80.5);
  assert.equal(avg[6], 83);
  assert.equal(avg[7], 84);
});

test('computeRollingWeightAvg: handles missing weight gaps gracefully', () => {
  const rows = [
    makeDay('2026-12-01', { weight: 80.0 }),
    makeDay('2026-12-02', { weight: null }),
    makeDay('2026-12-03', { weight: 81.0 }),
    makeDay('2026-12-04', { weight: null }),
    makeDay('2026-12-05', { weight: null }),
    makeDay('2026-12-06', { weight: 82.0 }),
    makeDay('2026-12-07', { weight: null }),
    makeDay('2026-12-08', { weight: null })
  ];
  const avg = report.computeRollingWeightAvg(rows, 7);
  assert.equal(avg[0], 80);
  assert.equal(avg[1], 80);
  assert.equal(avg[2], 80.5);
  assert.equal(avg[5], 81);
  assert.equal(avg[7], 81.5);
});

test('computeRollingWeightAvg: all-null window returns null', () => {
  const rows = makeSequence('2026-12-01', 10, () => ({ weight: null }));
  const avg = report.computeRollingWeightAvg(rows, 7);
  assert.deepEqual(Array.from(avg), new Array(10).fill(null));
});

test('computeRollingWeightAvg: single entry and empty array', () => {
  assert.deepEqual(Array.from(report.computeRollingWeightAvg([], 7)), []);
  assert.deepEqual(
    Array.from(report.computeRollingWeightAvg([makeDay('2026-12-01', { weight: 74.3 })], 7)),
    [74.3]
  );
});

test('detectRetentionJumps: strictly > +0.4 kg (+0.4 not flagged, +0.5 flagged)', () => {
  const rows = [
    makeDay('2026-12-01', { weight: 80.0 }),
    makeDay('2026-12-02', { weight: 80.4 }),
    makeDay('2026-12-03', { weight: 80.9 }),
    makeDay('2026-12-04', { weight: 80.5 }),
    makeDay('2026-12-05', { weight: 80.91 })
  ];
  const jumps = report.detectRetentionJumps(rows, 0.4);
  assert.equal(jumps.length, 2);
  assert.equal(jumps[0].date, '2026-12-03');
  assert.equal(jumps[0].prevDate, '2026-12-02');
  assert.equal(jumps[0].deltaKg, 0.5);
  assert.equal(jumps[1].date, '2026-12-05');
  assert.equal(jumps[1].deltaKg, 0.41);
});

test('detectRetentionJumps: detects all 5 codes S/C/Z/A/M on same-day and prior-day flags', () => {
  const sameDayRows = [
    makeDay('2026-12-01', { weight: 70.0 }),
    makeDay('2026-12-02', {
      weight: 70.7,
      training: true,
      activity: 'Silový trening',
      highSaltCarbs: true,
      sleepDurationMin: 360,
      alcohol: true,
      menstruation: true
    })
  ];
  const sameJumps = report.detectRetentionJumps(sameDayRows, 0.4);
  assert.equal(sameJumps.length, 1);
  assert.deepEqual(Array.from(sameJumps[0].codes), ['S', 'C', 'Z', 'A', 'M']);

  const priorDayRows = [
    makeDay('2026-12-01', {
      weight: 70.0,
      training: true,
      activity: 'Silový trening',
      highSaltCarbs: true,
      sleepDurationMin: 480,
      sleepQuality: 2,
      alcohol: true,
      menstruation: true
    }),
    makeDay('2026-12-02', { weight: 70.8 })
  ];
  const priorJumps = report.detectRetentionJumps(priorDayRows, 0.4);
  assert.equal(priorJumps.length, 1);
  assert.deepEqual(Array.from(priorJumps[0].codes), ['S', 'C', 'Z', 'A', 'M']);

  const nonTriggerRows = [
    makeDay('2026-12-01', {
      weight: 70.0,
      training: true,
      activity: 'Kardio',
      sleepDurationMin: 390,
      sleepQuality: 3
    }),
    makeDay('2026-12-02', { weight: 70.6 })
  ];
  const nonTriggerJumps = report.detectRetentionJumps(nonTriggerRows, 0.4);
  assert.equal(nonTriggerJumps.length, 1);
  assert.deepEqual(Array.from(nonTriggerJumps[0].codes), []);
  assert.ok(nonTriggerJumps[0].explanations.length >= 1);
});

test('estimateTdee: realistic 14-day and 30-day datasets', () => {
  const rows14 = makeSequence('2026-12-01', 14, (i) => ({
    weight: i < 7 ? 80.0 : 79.5,
    kcal: 2000
  }));
  const res14 = report.estimateTdee(rows14);
  assert.equal(res14.estimatedTdeeKcal, 2550);
  assert.equal(res14.tdeeConfidence, 'low');
  assert.equal(res14.avgKcal, 2000);
  assert.equal(res14.weightChangeKg, -0.5);
  assert.equal(res14.loggedWeightDays, 14);
  assert.equal(res14.loggedKcalDays, 14);

  const rows30 = makeSequence('2026-11-20', 30, (i) => ({
    weight: 82.0 - i * 0.05,
    kcal: 2100
  }));
  const res30 = report.estimateTdee(rows30);
  assert.equal(res30.tdeeConfidence, 'high');
  assert.ok(Number.isFinite(res30.estimatedTdeeKcal));
  assert.ok(res30.estimatedTdeeKcal > 2100);
});

test('estimateTdee: handles missing days, insufficient data, zero change, no NaN/Infinity', () => {
  const shortRows = makeSequence('2026-12-01', 13, () => ({ weight: 80, kcal: 2200 }));
  assert.equal(report.estimateTdee(shortRows).tdeeConfidence, 'none');
  assert.equal(report.estimateTdee(shortRows).estimatedTdeeKcal, null);

  const emptyRes = report.estimateTdee([]);
  assert.equal(emptyRes.tdeeConfidence, 'none');
  assert.equal(emptyRes.estimatedTdeeKcal, null);

  const zeroChange = makeSequence('2026-12-01', 14, () => ({ weight: 75.0, kcal: 2350 }));
  const zeroRes = report.estimateTdee(zeroChange);
  assert.equal(zeroRes.weightChangeKg, 0);
  assert.equal(zeroRes.estimatedTdeeKcal, 2350);
  assert.equal(zeroRes.tdeeConfidence, 'low');
});

test('summarizeSets: Working Sets Only (excludes warmup, backoff, drop from workingVolumeLoadKg)', () => {
  const empty = report.summarizeSets([]);
  assert.equal(empty.workingVolumeLoadKg, 0);

  const sets = [
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'warmup', loadKg: 100, reps: 10 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'working', loadKg: 62.5, reps: 8 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'working', loadKg: 62.5, reps: 8 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'backoff', loadKg: 80, reps: 10 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'drop', loadKg: 50, reps: 12 },
    { date: '2026-12-14', sessionId: 's2', workoutLabel: 'Full Body B', exerciseName: 'Tlak', setType: 'working', loadKg: 47.5, reps: 10 },
    { date: '2026-12-14', sessionId: 's2', workoutLabel: 'Full Body B', exerciseName: 'Tlak', setType: 'working', loadKg: null, reps: 10 }
  ];

  const summary = report.summarizeSets(sets);
  assert.equal(summary.strengthSessionsCount, 2);
  assert.equal(summary.workingSetsCount, 4);
  assert.equal(summary.totalSetsCount, 7);
  assert.equal(summary.workingVolumeLoadKg, 1475);
});

test('buildWeeklyTable: ISO week grouping backward-compatible without sets and aggregates working volume with sets', () => {
  const rows = [
    makeDay('2026-12-07', { weight: 80.0, steps: 10000, kcal: 2200, proteinG: 150, training: true, activity: 'Silový trening', highSaltCarbs: true, navelCm: 86.5 }),
    makeDay('2026-12-08', { weight: 79.8, steps: 8000, kcal: 2000, proteinG: 140, sleepDurationMin: 350, alcohol: true, navelCm: 86.0 }),
    makeDay('2026-12-14', { weight: 79.4, steps: 12000, kcal: 2100, proteinG: 160, training: true, activity: 'Kardio', menstruation: true, navelCm: 85.5 }),
    makeDay('2026-12-15', { weight: 79.0, steps: 10000, kcal: 2100, proteinG: 160, sleepQuality: 2 })
  ];

  const tableNoSets = report.buildWeeklyTable(rows);
  assert.equal(tableNoSets.length, 2);
  assert.equal(tableNoSets[0].isoWeek, '2026-W50');
  assert.equal(tableNoSets[0].avgWeightKg, 79.9);
  assert.equal(tableNoSets[1].weightDiffKg, -0.7);

  const sets = [
    { date: '2026-12-07', sessionId: 's1', setType: 'warmup', loadKg: 100, reps: 10 },
    { date: '2026-12-07', sessionId: 's1', setType: 'working', loadKg: 80, reps: 5 },
    { date: '2026-12-14', sessionId: 's3', setType: 'working', loadKg: 50, reps: 10 },
    { date: '2026-12-15', sessionId: 's4', setType: 'drop', loadKg: 40, reps: 15 }
  ];
  const tableWithSets = report.buildWeeklyTable(rows, sets);
  assert.equal(tableWithSets[0].workingSetsCount, 1);
  assert.equal(tableWithSets[0].workingVolumeLoadKg, 400);
  assert.equal(tableWithSets[1].workingSetsCount, 1);
  assert.equal(tableWithSets[1].workingVolumeLoadKg, 500);
});

test('_computeNiceAxisTicks: produces evenly spaced nice steps covering [minV, maxV]', () => {
  const cases = [
    [79.2, 81.4],
    [80.0, 80.0],
    [70.3, 85.7],
    [60.1, 61.9]
  ];
  for (const [minV, maxV] of cases) {
    const axis = report._computeNiceAxisTicks(minV, maxV);
    const ticks = Array.from(Array.isArray(axis) ? axis : axis.ticks);
    assert.ok(ticks.length >= 2);
    assert.ok(ticks[0] <= minV + 1e-9);
    assert.ok(ticks[ticks.length - 1] >= maxV - 1e-9);
    const step = ticks[1] - ticks[0];
    assert.ok([0.5, 1, 2, 5].some((allowed) => Math.abs(step - allowed) < 1e-6));
    for (let i = 1; i < ticks.length; i++) {
      assert.ok(Math.abs((ticks[i] - ticks[i - 1]) - step) < 1e-6);
    }
  }
});

test('resolveSettingsForDate & estimateRestaurantLunchRange: exact v10.2 contract', () => {
  const cfg = { goalKcal: 1900, proteinMinG: 120, activityProfile: 'gym' };
  const history = [
    { effective_from: '2026-12-01', key: 'goal_kcal', value: 2100 },
    { effective_from: '2026-12-10', key: 'goal_kcal', value: 2000 }
  ];
  assert.equal(report.resolveSettingsForDate('2026-12-05', cfg, history).goalKcal, 2100);
  assert.equal(report.resolveSettingsForDate('2026-12-10', cfg, history).goalKcal, 2000);
  assert.equal(report.resolveSettingsForDate('2026-11-30', cfg, history).goalKcal, 1900);

  const lunch = report.estimateRestaurantLunchRange(['soup', 'dessert_snack'], true);
  // 550+120+200 = 870, 750+220+350 = 1320, 75% = 870 + 337.5 -> 1208
  assert.equal(lunch.low, 870);
  assert.equal(lunch.high, 1320);
  assert.equal(lunch.conservativeKcal, Math.round(870 + (1320 - 870) * 0.75));
  assert.equal(lunch.confidence, 'low');
});

test('computeCoachSummary: 11/14 gate (10/14 blocks calibration; 11/14 + 5+2 allows with exact counters)', () => {
  const cfg = {
    activityProfile: 'steps_only',
    dietMode: '5_2_maintenance',
    mealStructure: 'hybrid_anchors',
    goalSteps: 8000,
    goalKcal: 2000,
    maintenanceKcal: 2400,
    proteinMinG: 90,
    proteinMaxG: 120,
    adherenceMinDays14: 11
  };

  // Start on Monday 2026-12-07: days 5,6 (Sat,Sun) and 12,13 (Sat,Sun) are weekends
  const rows10 = makeSequence('2026-12-07', 14, (i) => {
    const isWeekend = i === 5 || i === 6 || i === 12 || i === 13;
    // 4 days over limit -> 10/14 in regime
    const overLimit = i < 4;
    return {
      steps: 8500,
      weight: 85.0 - i * 0.04,
      kcal: overLimit ? 2600 : (isWeekend ? 2350 : 1950),
      proteinG: 100,
      dayKind: isWeekend ? 'maintenance' : 'deficit'
    };
  });
  const res10 = report.computeCoachSummary({
    rows: rows10,
    sets: [],
    cfg,
    settingsHistory: [],
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(res10.inRegimeDays14, 10);
  assert.equal(res10.adherenceMinDays14, 11);
  assert.equal(res10.calibrationAllowed, false, '10/14 must block kcal calibration');
  assert.equal(res10.overMaintenanceDays14, 4);

  // 11/14 with 5+2: 1 weekday over maintenance, 2 weekend maintenance days per week OK
  const rows11 = makeSequence('2026-12-07', 14, (i) => {
    const isWeekend = i === 5 || i === 6 || i === 12 || i === 13;
    const isOver = i === 0 || i === 1 || i === 2;
    return {
      steps: 8600,
      weight: 85.0 - i * 0.05,
      kcal: isOver ? 2550 : (isWeekend ? 2350 : 1950),
      proteinG: 105,
      dayKind: isWeekend ? 'maintenance' : 'deficit'
    };
  });
  const res11 = report.computeCoachSummary({
    rows: rows11,
    sets: [],
    cfg,
    settingsHistory: [],
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(res11.inRegimeDays14, 11);
  assert.equal(res11.calibrationAllowed, true, '11/14 with complete weight/kcal must allow calibration');
  assert.equal(res11.deficitDaysOk, 7);
  assert.equal(res11.maintenanceDaysOk, 4);
  assert.equal(res11.weekendDaysOk, 4);
  assert.equal(res11.overMaintenanceDays14, 3);
});

test('computeCoachSummary: restaurant lunch triggers suspectedLunchUnderestimation after 14d plateau with anchors & steps OK', () => {
  const cfg = {
    activityProfile: 'steps_only',
    dietMode: 'flat',
    mealStructure: 'hybrid_anchors',
    goalSteps: 8000,
    goalKcal: 2000,
    maintenanceKcal: 2400,
    proteinMinG: 90,
    proteinMaxG: 120,
    adherenceMinDays14: 11,
    restaurantLunchMode: 'regular'
  };

  const plateauRows = makeSequence('2026-12-07', 14, (i) => ({
    steps: 9000,
    weight: 84.0, // standing still
    navelCm: i === 0 || i === 13 ? 92.0 : null, // waist standing still
    kcal: 1950,
    proteinG: 105,
    dayKind: 'deficit',
    anchorBreakfast: 'anchor',
    anchorDinner: 'anchor',
    lunchSource: i % 2 === 0 ? 'restaurant' : 'home_anchor',
    lunchFlags: i % 2 === 0 ? ['soup', 'fried'] : [],
    kcalConfidence: i % 2 === 0 ? 'mixed' : 'high'
  }));

  const summary = report.computeCoachSummary({
    rows: plateauRows,
    sets: [],
    cfg,
    settingsHistory: [],
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(summary.calibrationAllowed, true);
  assert.equal(summary.restaurantLunchCount14, 7);
  assert.equal(summary.suspectedLunchUnderestimation, true);

  // If weight is actually dropping -> NOT suspected underestimation
  const droppingRows = makeSequence('2026-12-07', 14, (i) => ({
    steps: 9000,
    weight: 84.0 - i * 0.08,
    navelCm: i === 0 ? 92.0 : (i === 13 ? 90.8 : null),
    kcal: 1950,
    proteinG: 105,
    dayKind: 'deficit',
    anchorBreakfast: 'anchor',
    anchorDinner: 'anchor',
    lunchSource: i % 2 === 0 ? 'restaurant' : 'home_anchor',
    kcalConfidence: i % 2 === 0 ? 'mixed' : 'high'
  }));
  const dropSummary = report.computeCoachSummary({
    rows: droppingRows,
    sets: [],
    cfg,
    settingsHistory: [],
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(dropSummary.suspectedLunchUnderestimation, false);
});

test('computeCoachSummary: protein range status (below_trend_ok when slightly below min with declining trend)', () => {
  const cfg = {
    activityProfile: 'steps_only',
    dietMode: 'flat',
    goalSteps: 8000,
    goalKcal: 2000,
    proteinMinG: 100,
    proteinMaxG: 130,
    adherenceMinDays14: 11
  };

  const rowsBelowDeclining = makeSequence('2026-12-07', 14, (i) => ({
    steps: 8800,
    weight: 82.0 - i * 0.07,
    navelCm: i === 0 ? 90.0 : (i === 13 ? 89.0 : null),
    kcal: 1950,
    proteinG: 90 // slightly below 100, but trend is declining
  }));
  const resDeclining = report.computeCoachSummary({
    rows: rowsBelowDeclining,
    sets: [],
    cfg,
    settingsHistory: [],
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(resDeclining.proteinStatus, 'below_trend_ok');

  const rowsInRange = makeSequence('2026-12-07', 14, () => ({
    steps: 8800,
    weight: 82.0,
    kcal: 1950,
    proteinG: 115
  }));
  assert.equal(
    report.computeCoachSummary({ rows: rowsInRange, sets: [], cfg, settingsHistory: [], todayKey: '2026-12-20', periodDays: 14 }).proteinStatus,
    'in_range'
  );

  const rowsAbove = makeSequence('2026-12-07', 14, () => ({
    steps: 8800,
    weight: 82.0,
    kcal: 1950,
    proteinG: 145
  }));
  assert.equal(
    report.computeCoachSummary({ rows: rowsAbove, sets: [], cfg, settingsHistory: [], todayKey: '2026-12-20', periodDays: 14 }).proteinStatus,
    'above'
  );

  const rowsBelowFlat = makeSequence('2026-12-07', 14, () => ({
    steps: 8800,
    weight: 82.0,
    kcal: 1950,
    proteinG: 80
  }));
  assert.equal(
    report.computeCoachSummary({ rows: rowsBelowFlat, sets: [], cfg, settingsHistory: [], todayKey: '2026-12-20', periodDays: 14 }).proteinStatus,
    'below'
  );
});

test('computeCoachSummary: warmup, backoff, and drop excluded from gym Volume Load', () => {
  const cfg = {
    activityProfile: 'gym',
    dietMode: 'flat',
    goalSteps: 10000,
    goalKcal: 2200,
    proteinMinG: 130,
    proteinMaxG: 165,
    adherenceMinDays14: 11
  };
  const rows = makeSequence('2026-12-07', 14, (i) => ({
    steps: 10000,
    weight: 80.0 - i * 0.03,
    kcal: 2150,
    proteinG: 150,
    training: i % 3 === 0,
    activity: i % 3 === 0 ? 'Silový trening' : 'Relax'
  }));
  const sets = [
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'warmup', loadKg: 60, reps: 10 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'working', loadKg: 100, reps: 5 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'backoff', loadKg: 80, reps: 8 },
    { date: '2026-12-07', sessionId: 's1', workoutLabel: 'Full Body A', exerciseName: 'Drep', setType: 'drop', loadKg: 50, reps: 12 }
  ];
  const summary = report.computeCoachSummary({
    rows,
    sets,
    cfg,
    settingsHistory: [],
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(summary.workingSetsCount, 1);
  assert.equal(summary.workingVolumeLoadKg, 500);
  assert.ok(Array.isArray(summary.sheetRows) && summary.sheetRows.length > 0);
});

test('computeCoachSummary: deficit +50 kcal tolerance (maintenance strict) and historical protein range', () => {
  const cfg = {
    activityProfile: 'steps_only',
    dietMode: '5_2_maintenance',
    mealStructure: 'hybrid_anchors',
    goalSteps: 8000,
    goalKcal: 2000,
    maintenanceKcal: 2400,
    proteinMinG: 120,
    proteinMaxG: 140,
    adherenceMinDays14: 11
  };
  const settingsHistory = [
    { effectiveFrom: '2026-12-07', key: 'protein_min_g', value: '90', note: 'Start' },
    { effectiveFrom: '2026-12-07', key: 'protein_max_g', value: '110', note: 'Start' },
    { effectiveFrom: '2026-12-14', key: 'protein_min_g', value: '120', note: 'Bump' },
    { effectiveFrom: '2026-12-14', key: 'protein_max_g', value: '140', note: 'Bump' }
  ];
  // Days 0..6: 90-110 g, Days 7..13: 120-140 g -> avg effective range = 105-125 g
  // Deficit: 2050 OK (+50 tolerance), 2051 out; Maintenance: 2400 OK (strict), 2401 out
  const rows = makeSequence('2026-12-07', 14, (i) => {
    let dayKind = 'deficit';
    let kcal = 2050;
    if (i === 1) kcal = 2051; // deficit over +50 tolerance
    if (i === 5) { dayKind = 'maintenance'; kcal = 2400; } // strict maintenance OK
    if (i === 6) { dayKind = 'maintenance'; kcal = 2401; } // strict maintenance over
    return {
      steps: 8500,
      weight: 82.0,
      kcal,
      proteinG: 105,
      dayKind
    };
  });
  const summary = report.computeCoachSummary({
    rows,
    sets: [],
    cfg,
    settingsHistory,
    todayKey: '2026-12-20',
    periodDays: 14
  });
  assert.equal(summary.deficitDaysOk, 11);
  assert.equal(summary.maintenanceDaysOk, 1);
  assert.equal(summary.inRegimeDays14, 12);
  assert.equal(summary.overMaintenanceDays14, 1);
  assert.equal(summary.proteinMinG, 120);
  assert.equal(summary.proteinMaxG, 140);
  assert.equal(summary.effectiveProteinMinG, 105);
  assert.equal(summary.effectiveProteinMaxG, 125);
  assert.equal(summary.proteinStatus, 'in_range');

  const deficitRow = summary.sheetRows.find((r) => r.metric === 'deficit_days_ok');
  assert.ok(deficitRow && deficitRow.context.includes('+50 kcal tolerancia'));
  const proteinRangeRow = summary.sheetRows.find((r) => r.metric === 'protein_range_g');
  assert.ok(proteinRangeRow && proteinRangeRow.context.includes('priemer v období: 105-125 g'));
});
