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
  const shortRes = report.estimateTdee(shortRows);
  assert.equal(shortRes.tdeeConfidence, 'none');
  assert.equal(shortRes.estimatedTdeeKcal, null);

  const emptyRes = report.estimateTdee([]);
  assert.equal(emptyRes.tdeeConfidence, 'none');
  assert.equal(emptyRes.estimatedTdeeKcal, null);
  assert.equal(emptyRes.avgKcal, null);
  assert.equal(emptyRes.weightChangeKg, null);

  const fewKcal = makeSequence('2026-12-01', 14, (i) => ({
    weight: 80,
    kcal: i < 5 ? 2000 : null
  }));
  assert.equal(report.estimateTdee(fewKcal).tdeeConfidence, 'none');

  const fewWeights = makeSequence('2026-12-01', 14, (i) => ({
    weight: i < 7 ? 80 : (i === 13 ? 79.5 : null),
    kcal: 2000
  }));
  assert.equal(report.estimateTdee(fewWeights).tdeeConfidence, 'none');

  const zeroChange = makeSequence('2026-12-01', 14, () => ({ weight: 75.0, kcal: 2350 }));
  const zeroRes = report.estimateTdee(zeroChange);
  assert.equal(zeroRes.weightChangeKg, 0);
  assert.equal(zeroRes.estimatedTdeeKcal, 2350);
  assert.equal(zeroRes.tdeeConfidence, 'low');

  for (const val of Object.values(zeroRes)) {
    if (typeof val === 'number') assert.ok(Number.isFinite(val));
  }
});

test('summarizeSets: Working Sets Only (excludes warmup, backoff, drop from workingVolumeLoadKg)', () => {
  const empty = report.summarizeSets([]);
  assert.equal(empty.strengthSessionsCount, 0);
  assert.equal(empty.workingSetsCount, 0);
  assert.equal(empty.workingVolumeLoadKg, 0);
  assert.equal(empty.totalSetsCount, 0);

  const nullSummary = report.summarizeSets(null);
  assert.equal(nullSummary.workingVolumeLoadKg, 0);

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
  // Only working: (62.5*8) + (62.5*8) + (47.5*10) + 0 = 500 + 500 + 475 = 1475
  assert.equal(summary.workingVolumeLoadKg, 1475);
});

test('buildWeeklyTable: ISO week grouping backward-compatible without sets and aggregates working volume with sets', () => {
  const rows = [
    makeDay('2026-12-07', { weight: 80.0, steps: 10000, kcal: 2200, proteinG: 150, training: true, activity: 'Silový trening', highSaltCarbs: true, navelCm: 86.5 }),
    makeDay('2026-12-08', { weight: 79.8, steps: 8000, kcal: 2000, proteinG: 140, sleepDurationMin: 350, alcohol: true, navelCm: 86.0 }),
    makeDay('2026-12-14', { weight: 79.4, steps: 12000, kcal: 2100, proteinG: 160, training: true, activity: 'Kardio', menstruation: true, navelCm: 85.5 }),
    makeDay('2026-12-15', { weight: 79.0, steps: 10000, kcal: 2100, proteinG: 160, sleepQuality: 2 })
  ];

  // Bez parametra sets (spätná kompatibilita)
  const tableNoSets = report.buildWeeklyTable(rows);
  assert.equal(tableNoSets.length, 2);

  const w1 = tableNoSets[0];
  assert.equal(w1.isoWeek, '2026-W50');
  assert.equal(w1.avgWeightKg, 79.9);
  assert.equal(w1.weightDiffKg, null);
  assert.equal(w1.avgSteps, 9000);
  assert.equal(w1.avgKcal, 2100);
  assert.equal(w1.avgProteinG, 145);
  assert.equal(w1.trainingCount, 1);
  assert.equal(w1.flagCounts.S, 1);
  assert.equal(w1.flagCounts.C, 1);
  assert.equal(w1.flagCounts.Z, 1);
  assert.equal(w1.flagCounts.A, 1);
  assert.equal(w1.flagCounts.M, 0);
  assert.equal(w1.latestNavelCm, 86.0);

  const w2 = tableNoSets[1];
  assert.equal(w2.isoWeek, '2026-W51');
  assert.equal(w2.avgWeightKg, 79.2);
  assert.equal(w2.weightDiffKg, -0.7);
  assert.equal(w2.avgSteps, 11000);
  assert.equal(w2.avgKcal, 2100);
  assert.equal(w2.avgProteinG, 160);
  assert.equal(w2.trainingCount, 1);
  assert.equal(w2.flagCounts.S, 0);
  assert.equal(w2.flagCounts.Z, 1);
  assert.equal(w2.flagCounts.M, 1);
  assert.equal(w2.latestNavelCm, 85.5);

  // So sets: Working Sets Only po týždňoch
  const sets = [
    { date: '2026-12-07', sessionId: 's1', setType: 'warmup', loadKg: 100, reps: 10 },
    { date: '2026-12-07', sessionId: 's1', setType: 'working', loadKg: 80, reps: 5 },
    { date: '2026-12-08', sessionId: 's2', setType: 'backoff', loadKg: 60, reps: 10 },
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
    assert.ok(ticks.length >= 2, `Expected at least 2 ticks for [${minV}, ${maxV}]`);
    assert.ok(ticks[0] <= minV + 1e-9, `First tick ${ticks[0]} must be <= minV ${minV}`);
    assert.ok(ticks[ticks.length - 1] >= maxV - 1e-9, `Last tick ${ticks[ticks.length - 1]} must be >= maxV ${maxV}`);
    const step = ticks[1] - ticks[0];
    assert.ok(step > 0 && Number.isFinite(step));
    assert.ok(
      [0.5, 1, 2, 5].some((allowed) => Math.abs(step - allowed) < 1e-6),
      `Expected nice step in {0.5, 1, 2, 5}, got ${step} for [${minV}, ${maxV}]`
    );
    for (let i = 1; i < ticks.length; i++) {
      assert.ok(
        Math.abs((ticks[i] - ticks[i - 1]) - step) < 1e-6,
        `Ticks must be evenly spaced, got ${ticks.join(', ')}`
      );
    }
  }
});
