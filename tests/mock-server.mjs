import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';
const SUBPATH_PREFIX = '/fitness-vzor';
const MAX_MOCK_BODY_BYTES = 65536;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon'
};

function loadReportEngine() {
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

const reportEngine = loadReportEngine();

function shiftDateKey(dateKey, delta) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function getTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bratislava',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

const DAYS_SK = ['', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota', 'Nedeľa'];
const DAYS_SHORT_SK = ['', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

function makeDayMeta(dateKey, todayKey, overrides = {}) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay() || 7;
  const sleepMin = overrides.sleepDurationMin !== undefined ? overrides.sleepDurationMin : null;
  const sleepStr = sleepMin !== null
    ? `${Math.floor(sleepMin / 60)}:${String(sleepMin % 60).padStart(2, '0')}`
    : null;
  return {
    key: dateKey,
    label: `${DAYS_SK[wd]}, ${d}. ${m}. ${y}`,
    shortDate: `${d}. ${m}.`,
    dayNum: d,
    dayShort: DAYS_SHORT_SK[wd],
    isToday: dateKey === todayKey,
    isYesterday: dateKey === shiftDateKey(todayKey, -1),
    row: 2,
    exists: true,
    steps: 0,
    weight: null,
    sleepDuration: sleepStr,
    sleepDurationMin: sleepMin,
    sleepQuality: null,
    restingHr: null,
    training: false,
    activity: null,
    workoutLabel: null,
    kcal: null,
    proteinG: null,
    carbsG: null,
    fatG: null,
    mealCodes: null,
    note: null,
    navelCm: null,
    highSaltCarbs: false,
    alcohol: false,
    menstruation: false,
    ...overrides
  };
}

function buildSeedProgram() {
  return [
    {
      workoutLabel: 'Full Body A',
      plannedDay: 'Pondelok',
      exerciseOrder: 1,
      exerciseName: 'Drep s činkou',
      muscleGroup: 'Nohy',
      equipment: 'Olympijská činka',
      equipmentSetting: 'Stojan výška 5',
      warmupRule: '2×8 ľahšia záťaž',
      targetSets: 3,
      targetReps: '6-8',
      targetRir: 2,
      targetRpe: 8,
      restSec: 150,
      tempo: '3-1-1-0',
      progressionRule: 'Pri 3×8 pridaj +2,5 kg',
      alternativeExercise: 'Goblet drep',
      note: 'Kontrolovaný zostup'
    },
    {
      workoutLabel: 'Full Body A',
      plannedDay: 'Pondelok',
      exerciseOrder: 2,
      exerciseName: 'Tlak na lavičke',
      muscleGroup: 'Hrudník',
      equipment: 'Lavička + činka',
      equipmentSetting: 'Sklon 0°',
      warmupRule: '1×10 s prázdnou tyčou',
      targetSets: 3,
      targetReps: '8-10',
      targetRir: 2,
      targetRpe: 8,
      restSec: 120,
      tempo: '2-1-1-0',
      progressionRule: 'Pri 3×10 pridaj +2,5 kg',
      alternativeExercise: 'Tlaky s jednoručkami',
      note: 'Lopatky zafixované'
    },
    {
      workoutLabel: 'Full Body B',
      plannedDay: 'Streda',
      exerciseOrder: 1,
      exerciseName: 'Rumunský mŕtvy ťah',
      muscleGroup: 'Zadný reťazec',
      equipment: 'Olympijská činka',
      equipmentSetting: 'Záchyty úroveň 2',
      warmupRule: '1×8 rozcvičovacia séria',
      targetSets: 3,
      targetReps: '8-10',
      targetRir: 2,
      targetRpe: 8,
      restSec: 150,
      tempo: '3-1-1-0',
      progressionRule: 'Pri 3×10 pridaj +2,5 kg',
      alternativeExercise: 'Hyperextenzia',
      note: 'Neutrálna chrbtica'
    },
    {
      workoutLabel: 'Full Body B',
      plannedDay: 'Streda',
      exerciseOrder: 2,
      exerciseName: 'Príťahy kladky v sede',
      muscleGroup: 'Chrbát',
      equipment: 'Spodná kladka',
      equipmentSetting: 'Úzky úchop',
      warmupRule: '1×12 ľahšia váha',
      targetSets: 3,
      targetReps: '10-12',
      targetRir: 1,
      targetRpe: 9,
      restSec: 90,
      tempo: '2-1-1-1',
      progressionRule: 'Pri 3×12 zvýš o 1 tehličku',
      alternativeExercise: 'Príťahy jednoručky',
      note: 'Krátka pauza pri tele'
    },
    {
      workoutLabel: 'Full Body C',
      plannedDay: 'Piatok',
      exerciseOrder: 1,
      exerciseName: 'Výpady vzad',
      muscleGroup: 'Nohy',
      equipment: 'Jednoručky',
      equipmentSetting: 'Voľný priestor',
      warmupRule: '1×10 bez záťaže',
      targetSets: 3,
      targetReps: '10-12',
      targetRir: 2,
      targetRpe: 8,
      restSec: 90,
      tempo: '2-0-1-0',
      progressionRule: 'Pri 3×12 pridaj +2 kg',
      alternativeExercise: 'Bulharský drep',
      note: 'Rovnaký počet na každú nohu'
    }
  ];
}

function buildSeedDays(todayKey, count = 30) {
  const days = {};
  const allFourCodesIdx = count - 6; // v rámci 14d aj 30d okna: skok > +0,4 kg a všetky 4 kódy S, C, Z, A
  const secondaryJumpIdx = count - 12;

  for (let i = count - 1; i >= 0; i--) {
    const k = shiftDateKey(todayKey, -i);
    const idx = count - 1 - i;
    const isAllFourJump = idx === allFourCodesIdx;
    const isSecondaryJump = idx === secondaryJumpIdx;
    const isStrength = isAllFourJump || idx % 3 === 0;
    const workoutLabel = isStrength ? `Full Body ${['A', 'B', 'C'][idx % 3]}` : null;
    const baseWeight = 81.2 - idx * 0.05;
    const jumpBump = isAllFourJump ? 0.9 : (isSecondaryJump ? 0.7 : 0);

    days[k] = makeDayMeta(k, todayKey, {
      steps: i === 0 ? 6420 : 8200 + (idx % 5) * 950,
      weight: Number((baseWeight + jumpBump).toFixed(1)),
      sleepDurationMin: i === 0 ? 450 : (isAllFourJump ? 355 : (isSecondaryJump ? 370 : 445 + (idx % 4) * 15)),
      sleepQuality: i === 0 ? 4 : (isAllFourJump ? 2 : (isSecondaryJump ? 3 : 4)),
      restingHr: 56 + (idx % 4),
      training: isStrength,
      activity: isStrength ? 'Silový trening' : (idx % 5 === 0 ? 'Kardio' : 'Relax'),
      workoutLabel,
      kcal: 2050 + (idx % 5) * 90,
      proteinG: 145 + (idx % 4) * 8,
      carbsG: 210 + (idx % 4) * 15,
      fatG: 65 + (idx % 3) * 5,
      mealCodes: idx % 2 === 0 ? 'O1, O2, V1' : 'O1, V2',
      note: isAllFourJump ? 'Náročnejší deň po neskorom jedle a kratšom spánku' : null,
      navelCm: i === 2 || i === 9 || i === 16 || i === 23 ? Number((86.8 - (23 - i) * 0.05).toFixed(1)) : null,
      highSaltCarbs: isAllFourJump || isSecondaryJump,
      alcohol: isAllFourJump,
      menstruation: false
    });
  }
  return days;
}

function buildSeedSets(daysMap, program) {
  const sets = [];
  const sortedKeys = Object.keys(daysMap).sort();
  const byWorkout = {};
  for (const ex of program) {
    if (!byWorkout[ex.workoutLabel]) byWorkout[ex.workoutLabel] = [];
    byWorkout[ex.workoutLabel].push(ex);
  }

  let sessionNum = 1;
  for (const dateKey of sortedKeys) {
    const d = daysMap[dateKey];
    if (!d.training || d.activity !== 'Silový trening' || !d.workoutLabel) continue;
    const exercises = byWorkout[d.workoutLabel] || byWorkout['Full Body A'] || [];
    const sessionId = `seed-${dateKey}-${sessionNum}`;
    const progression = Math.floor((sessionNum - 1) / 3) * 2.5;
    sessionNum += 1;

    for (const ex of exercises) {
      const baseLoad = ex.workoutLabel === 'Full Body A'
        ? (ex.exerciseOrder === 1 ? 80 : 65)
        : (ex.workoutLabel === 'Full Body B' ? (ex.exerciseOrder === 1 ? 90 : 55) : 20);
      const workingLoad = Number((baseLoad + progression).toFixed(1));

      // Rozcvičovacia séria (warmup) — NESMIE sa započítať do pracovného objemu!
      sets.push({
        date: dateKey,
        sessionId,
        workoutLabel: d.workoutLabel,
        exerciseOrder: ex.exerciseOrder,
        exerciseName: ex.exerciseName,
        muscleGroup: ex.muscleGroup,
        equipment: ex.equipment,
        equipmentSetting: ex.equipmentSetting,
        setType: 'warmup',
        setNo: 1,
        loadKg: Number((workingLoad * 0.5).toFixed(1)),
        reps: 10,
        targetReps: ex.targetReps,
        rir: null,
        rpe: null,
        restSec: 60,
        note: 'Rozcvička'
      });

      // Pracovné série (working)
      for (let s = 1; s <= 2; s++) {
        sets.push({
          date: dateKey,
          sessionId,
          workoutLabel: d.workoutLabel,
          exerciseOrder: ex.exerciseOrder,
          exerciseName: ex.exerciseName,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
          equipmentSetting: ex.equipmentSetting,
          setType: 'working',
          setNo: s + 1,
          loadKg: workingLoad,
          reps: 8,
          targetReps: ex.targetReps,
          rir: ex.targetRir,
          rpe: ex.targetRpe,
          restSec: ex.restSec,
          note: null
        });
      }

      // Jedna backoff séria pri prvom cviku — overenie vylúčenia non-working sérií
      if (ex.exerciseOrder === 1 && sessionNum % 2 === 0) {
        sets.push({
          date: dateKey,
          sessionId,
          workoutLabel: d.workoutLabel,
          exerciseOrder: ex.exerciseOrder,
          exerciseName: ex.exerciseName,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
          equipmentSetting: ex.equipmentSetting,
          setType: 'backoff',
          setNo: 4,
          loadKg: Number((workingLoad * 0.8).toFixed(1)),
          reps: 10,
          targetReps: '10',
          rir: 2,
          rpe: 8,
          restSec: 90,
          note: 'Backoff'
        });
      }
    }
  }
  return sets;
}

const todayKey = getTodayKey();
const seedProgram = buildSeedProgram();
const seedDays = buildSeedDays(todayKey, 30);
const seedSets = buildSeedSets(seedDays, seedProgram);

const mockState = {
  version: '10.0.0',
  clientLabel: 'Ukážka Klient',
  timezone: 'Europe/Bratislava',
  coachTone: 'vecny',
  goalType: 'rekompozicia',
  plannedWorkoutsPerWeek: 3,
  trainingSplit: 'Full Body',
  workoutLabels: ['Full Body A', 'Full Body B', 'Full Body C'],
  goalSteps: 10000,
  maxSteps: 100000,
  goalKcal: 2200,
  goalProteinG: 150,
  enabledModules: [
    'steps',
    'weight',
    'sleep',
    'training',
    'kcal',
    'retention_flags',
    'navel_cm',
    'protein_g'
  ],
  days: seedDays,
  program: seedProgram,
  sets: seedSets,
  opIds: new Set()
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function summarizeWorkingSetsFallback(sets) {
  const list = Array.isArray(sets) ? sets : [];
  const sessionIds = new Set();
  let workingSetsCount = 0;
  let workingVolumeLoadKg = 0;
  let totalSetsCount = 0;
  for (const s of list) {
    if (!s) continue;
    totalSetsCount += 1;
    if (s.sessionId) sessionIds.add(s.sessionId);
    if (s.setType === 'working') {
      workingSetsCount += 1;
      const load = typeof s.loadKg === 'number' && Number.isFinite(s.loadKg) ? s.loadKg : 0;
      const reps = typeof s.reps === 'number' && Number.isFinite(s.reps) ? s.reps : 0;
      workingVolumeLoadKg += load * reps;
    }
  }
  return {
    strengthSessionsCount: sessionIds.size,
    workingSetsCount,
    workingVolumeLoadKg: Math.round(workingVolumeLoadKg * 10) / 10,
    totalSetsCount
  };
}

function buildTrainingPayload(historyDaysRaw) {
  const historyDays = Math.max(7, Math.min(180, Number(historyDaysRaw) || 45));
  const minDate = shiftDateKey(todayKey, -(historyDays - 1));

  const programByLabel = {};
  for (const label of mockState.workoutLabels) {
    programByLabel[label] = [];
  }
  for (const ex of mockState.program) {
    if (!programByLabel[ex.workoutLabel]) programByLabel[ex.workoutLabel] = [];
    programByLabel[ex.workoutLabel].push({ ...ex });
  }
  for (const label of Object.keys(programByLabel)) {
    programByLabel[label].sort((a, b) => (a.exerciseOrder || 0) - (b.exerciseOrder || 0));
  }

  const sessionsMap = new Map();
  for (const s of mockState.sets) {
    if (s.date < minDate || s.date > todayKey) continue;
    const key = s.sessionId || `${s.date}::${s.workoutLabel}`;
    if (!sessionsMap.has(key)) {
      sessionsMap.set(key, {
        sessionId: s.sessionId,
        dateKey: s.date,
        workoutLabel: s.workoutLabel,
        sets: [],
        workingSetsCount: 0,
        totalSetsCount: 0,
        workingVolumeKg: 0
      });
    }
    const sess = sessionsMap.get(key);
    sess.sets.push({ ...s });
    sess.totalSetsCount += 1;
    if (s.setType === 'working') {
      sess.workingSetsCount += 1;
      sess.workingVolumeKg += (Number(s.loadKg) || 0) * (Number(s.reps) || 0);
    }
  }

  const recentSessions = Array.from(sessionsMap.values())
    .map((s) => ({
      ...s,
      workingVolumeKg: Math.round(s.workingVolumeKg * 10) / 10
    }))
    .sort((a, b) => (b.dateKey.localeCompare(a.dateKey) || b.sessionId.localeCompare(a.sessionId)));

  const lastByWorkout = {};
  for (const sess of recentSessions) {
    if (lastByWorkout[sess.workoutLabel]) continue;
    const byExercise = {};
    for (const st of sess.sets) {
      if (!byExercise[st.exerciseName]) byExercise[st.exerciseName] = [];
      byExercise[st.exerciseName].push({ ...st });
    }
    lastByWorkout[sess.workoutLabel] = {
      sessionId: sess.sessionId,
      dateKey: sess.dateKey,
      workoutLabel: sess.workoutLabel,
      exercises: byExercise,
      sets: sess.sets
    };
  }

  return {
    version: mockState.version,
    todayKey,
    plannedWorkoutsPerWeek: mockState.plannedWorkoutsPerWeek,
    trainingSplit: mockState.trainingSplit,
    workoutLabels: mockState.workoutLabels,
    program: programByLabel,
    lastByWorkout,
    recentSessions
  };
}

function buildMockReport(days) {
  const allRows = [];
  for (let i = days + 5; i >= 0; i--) {
    const k = shiftDateKey(todayKey, -i);
    allRows.push(mockState.days[k] || makeDayMeta(k, todayKey, { exists: false }));
  }
  const rollingAll = reportEngine.computeRollingWeightAvg(allRows, 7);
  const offset = allRows.length - days;
  const rows = allRows.slice(offset);
  const rollingAvg = rollingAll.slice(offset);
  const fromDate = rows[0].key;
  const toDate = rows[rows.length - 1].key;

  const setsInRange = mockState.sets.filter((s) => s.date >= fromDate && s.date <= toDate);
  const setsSummary = typeof reportEngine.summarizeSets === 'function'
    ? reportEngine.summarizeSets(setsInRange)
    : summarizeWorkingSetsFallback(setsInRange);

  const jumps = reportEngine.detectRetentionJumps(rows, 0.4);
  const tdee = reportEngine.estimateTdee(rows);
  const weeklyTable = reportEngine.buildWeeklyTable(rows, setsInRange);

  const weights = rows.map((r) => r.weight).filter((v) => typeof v === 'number');
  const steps = rows.map((r) => r.steps).filter((v) => typeof v === 'number' && v > 0);
  const navels = rows.map((r) => r.navelCm).filter((v) => typeof v === 'number');
  const summary = {
    clientLabel: mockState.clientLabel,
    avgWeightKg: weights.length ? Number((weights.reduce((a, b) => a + b, 0) / weights.length).toFixed(2)) : null,
    weightChangeKg: tdee.weightChangeKg,
    first7AvgWeightKg: tdee.first7AvgWeightKg,
    last7AvgWeightKg: tdee.last7AvgWeightKg,
    avgKcal: tdee.avgKcal,
    avgSteps: steps.length ? Math.round(steps.reduce((a, b) => a + b, 0) / steps.length) : null,
    estimatedTdeeKcal: tdee.estimatedTdeeKcal,
    tdeeConfidence: tdee.tdeeConfidence,
    loggedWeightDays: tdee.loggedWeightDays,
    loggedKcalDays: tdee.loggedKcalDays,
    retentionJumpCount: jumps.length,
    latestNavelCm: navels.length ? navels[navels.length - 1] : null,
    navelChangeCm: navels.length >= 2 ? Number((navels[navels.length - 1] - navels[0]).toFixed(1)) : 0,
    strengthSessionsCount: setsSummary.strengthSessionsCount,
    workingSetsCount: setsSummary.workingSetsCount,
    workingVolumeLoadKg: setsSummary.workingVolumeLoadKg,
    plannedWorkoutsPerWeek: mockState.plannedWorkoutsPerWeek
  };

  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const html = reportEngine.buildReportHtml({
    clientLabel: mockState.clientLabel,
    periodDays: days,
    fromDate,
    toDate,
    generatedAt,
    goalSteps: mockState.goalSteps,
    goalKcal: mockState.goalKcal,
    plannedWorkoutsPerWeek: mockState.plannedWorkoutsPerWeek,
    rows,
    rollingAvg,
    jumps,
    tdee,
    weeklyTable,
    sets: setsInRange,
    setsSummary,
    summary
  });

  return {
    periodDays: days,
    fromDate,
    toDate,
    generatedAt,
    filename: `kroky-den-report-${days}d-${toDate}.html`,
    summary,
    html,
    driveFileUrl: null,
    emailSent: false
  };
}

function handleMockApi(payload, res) {
  const action = payload && typeof payload.action === 'string' ? payload.action : '';

  if (action === 'get') {
    const recentKeys = [];
    const days7 = {};
    for (let i = -6; i <= 0; i++) {
      const k = shiftDateKey(todayKey, i);
      recentKeys.push(k);
      days7[k] = mockState.days[k] || makeDayMeta(k, todayKey, { exists: false });
    }
    return sendJson(res, 200, {
      ok: true,
      data: {
        version: mockState.version,
        clientLabel: mockState.clientLabel,
        timezone: mockState.timezone,
        coachTone: mockState.coachTone,
        goalType: mockState.goalType,
        plannedWorkoutsPerWeek: mockState.plannedWorkoutsPerWeek,
        trainingSplit: mockState.trainingSplit,
        workoutLabels: mockState.workoutLabels,
        goal: mockState.goalSteps,
        maxSteps: mockState.maxSteps,
        goals: {
          steps: mockState.goalSteps,
          kcal: mockState.goalKcal,
          proteinG: mockState.goalProteinG
        },
        enabledModules: mockState.enabledModules,
        todayKey,
        yesterdayKey: shiftDateKey(todayKey, -1),
        recentKeys,
        days: days7,
        defaults: {
          weight: mockState.days[todayKey]?.weight ?? 79.8,
          sleepDuration: '7:30',
          sleepDurationMin: 450,
          sleepQuality: 4,
          restingHr: 57,
          kcal: 2150,
          proteinG: 150,
          navelCm: 85.8,
          navelLastDate: shiftDateKey(todayKey, -2)
        }
      }
    });
  }

  if (action === 'getTraining') {
    return sendJson(res, 200, {
      ok: true,
      data: buildTrainingPayload(payload.historyDays)
    });
  }

  if (action === 'saveTraining') {
    const dateKey = payload.dateKey || todayKey;
    const opId = payload.opId || null;
    const session = payload.session && typeof payload.session === 'object' ? payload.session : null;
    if (!session || !session.sessionId || !Array.isArray(session.sets)) {
      return sendJson(res, 200, {
        ok: false,
        code: 'INVALID_TRAINING',
        error: 'Neplatné dáta tréningovej jednotky.'
      });
    }

    if (opId && mockState.opIds.has(opId)) {
      const existing = mockState.sets.filter((s) => s.sessionId === session.sessionId);
      const working = existing.filter((s) => s.setType === 'working');
      const vol = working.reduce((sum, s) => sum + (Number(s.loadKg) || 0) * (Number(s.reps) || 0), 0);
      return sendJson(res, 200, {
        ok: true,
        data: {
          sessionId: session.sessionId,
          dateKey,
          workoutLabel: session.workoutLabel || 'Full Body A',
          savedSetsCount: existing.length,
          workingSetsCount: working.length,
          workingVolumeKg: Math.round(vol * 10) / 10,
          day: mockState.days[dateKey] || makeDayMeta(dateKey, todayKey),
          deduplicated: true
        }
      });
    }

    const allowedTypes = new Set(['working', 'warmup', 'backoff', 'drop']);
    const normalized = [];
    for (const st of session.sets) {
      const setType = st.setType || 'working';
      const loadKg = Number(st.loadKg);
      const reps = Number(st.reps);
      if (!allowedTypes.has(setType) || !Number.isFinite(loadKg) || loadKg < 0 || loadKg > 500 || !Number.isInteger(reps) || reps < 0 || reps > 200) {
        return sendJson(res, 200, {
          ok: false,
          code: 'INVALID_TRAINING',
          error: 'Neplatné hodnoty série.'
        });
      }
      normalized.push({
        date: dateKey,
        sessionId: String(session.sessionId),
        workoutLabel: String(session.workoutLabel || 'Full Body A'),
        exerciseOrder: Number(st.exerciseOrder) || 1,
        exerciseName: String(st.exerciseName || 'Cvik'),
        muscleGroup: st.muscleGroup ? String(st.muscleGroup) : null,
        equipment: st.equipment ? String(st.equipment) : null,
        equipmentSetting: st.equipmentSetting ? String(st.equipmentSetting) : null,
        setType,
        setNo: Number(st.setNo) || 1,
        loadKg: Math.round(loadKg * 10) / 10,
        reps,
        targetReps: st.targetReps ? String(st.targetReps) : null,
        rir: st.rir === null || st.rir === undefined || st.rir === '' ? null : Number(st.rir),
        rpe: st.rpe === null || st.rpe === undefined || st.rpe === '' ? null : Number(st.rpe),
        restSec: st.restSec === null || st.restSec === undefined || st.restSec === '' ? null : Number(st.restSec),
        note: st.note ? String(st.note) : null
      });
    }

    // Idempotentný replace podľa session_id
    mockState.sets = mockState.sets.filter((s) => s.sessionId !== session.sessionId);
    mockState.sets.push(...normalized);

    const day = { ...(mockState.days[dateKey] || makeDayMeta(dateKey, todayKey)) };
    day.training = true;
    day.activity = 'Silový trening';
    day.workoutLabel = String(session.workoutLabel || 'Full Body A');
    mockState.days[dateKey] = day;

    if (opId) mockState.opIds.add(opId);

    const working = normalized.filter((s) => s.setType === 'working');
    const workingVolumeKg = Math.round(
      working.reduce((sum, s) => sum + s.loadKg * s.reps, 0) * 10
    ) / 10;

    return sendJson(res, 200, {
      ok: true,
      data: {
        sessionId: session.sessionId,
        dateKey,
        workoutLabel: day.workoutLabel,
        savedSetsCount: normalized.length,
        workingSetsCount: working.length,
        workingVolumeKg,
        day,
        deduplicated: false
      }
    });
  }

  if (action === 'add' || action === 'set' || action === 'setDay') {
    const dateKey = payload.dateKey || todayKey;
    const opId = payload.opId || null;
    if (opId && mockState.opIds.has(opId)) {
      return sendJson(res, 200, {
        ok: true,
        data: { day: mockState.days[dateKey] || makeDayMeta(dateKey, todayKey), deduplicated: true }
      });
    }
    const curr = { ...(mockState.days[dateKey] || makeDayMeta(dateKey, todayKey)) };
    if (action === 'add') {
      curr.steps = Math.max(0, Math.min(mockState.maxSteps, curr.steps + Number(payload.delta || 0)));
    } else if (action === 'set') {
      curr.steps = Math.max(0, Math.min(mockState.maxSteps, Number(payload.steps || 0)));
    } else if (action === 'setDay' && payload.day && typeof payload.day === 'object') {
      Object.assign(curr, payload.day);
      if (typeof curr.sleepDurationMin === 'number') {
        const m = Math.round(curr.sleepDurationMin);
        curr.sleepDuration = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      }
    }
    mockState.days[dateKey] = curr;
    if (opId) mockState.opIds.add(opId);
    return sendJson(res, 200, { ok: true, data: { day: curr, deduplicated: false } });
  }

  if (action === 'report') {
    const days = payload.days;
    if (days !== 14 && days !== 30) {
      return sendJson(res, 200, {
        ok: false,
        code: 'INVALID_RANGE',
        error: 'Povolený rozsah reportu je iba 14 alebo 30 dní.'
      });
    }
    return sendJson(res, 200, {
      ok: true,
      data: buildMockReport(days)
    });
  }

  return sendJson(res, 200, { ok: false, code: 'UNKNOWN_ACTION', error: 'Neznáma akcia.' });
}

function normalizeRoutePath(rawPathname) {
  if (rawPathname === SUBPATH_PREFIX) {
    return { redirect: `${SUBPATH_PREFIX}/`, appPath: '/' };
  }
  if (rawPathname.startsWith(`${SUBPATH_PREFIX}/`)) {
    return { redirect: null, appPath: rawPathname.slice(SUBPATH_PREFIX.length) || '/' };
  }
  return { redirect: null, appPath: rawPathname };
}

export function createMockServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const { redirect, appPath } = normalizeRoutePath(reqUrl.pathname);

    if (redirect) {
      res.writeHead(302, { Location: redirect });
      res.end();
      return;
    }

    if (req.method === 'POST' && appPath === '/mock-api') {
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_MOCK_BODY_BYTES) {
          aborted = true;
          sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'Požiadavka presahuje 64 KB.' });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const body = Buffer.concat(chunks).toString('utf8');
          const payload = body ? JSON.parse(body) : {};
          handleMockApi(payload, res);
        } catch (_) {
          sendJson(res, 400, { ok: false, code: 'BAD_JSON', error: 'Neplatný JSON.' });
        }
      });
      return;
    }

    if (req.method === 'GET' && appPath === '/mock-report-preview') {
      const requested = Number(reqUrl.searchParams.get('days') || '14');
      const days = requested === 30 ? 30 : 14;
      const report = buildMockReport(days);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(report.html);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    let relPath = decodeURIComponent(appPath === '/' ? '/index.html' : appPath);
    const fullPath = path.resolve(repoRoot, '.' + relPath);
    if (!fullPath.startsWith(repoRoot + path.sep) && fullPath !== repoRoot) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(fullPath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      if (appPath === '/app.js' && process.env.QA_PROXY_MOCK === '1') {
        fs.readFile(fullPath, 'utf8', (readErr, src) => {
          if (readErr) {
            res.writeHead(500);
            res.end('Internal Server Error');
            return;
          }
          const patched = src
            .replace('fetch(cfg.apiUrl, {', "fetch('./mock-api', {")
            .replace("'serviceWorker' in navigator", 'false');
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          res.end(patched);
        });
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createMockServer();
  server.listen(PORT, HOST, () => {
    console.log(
      `Mock server listening on http://${HOST}:${PORT} (subpath: http://${HOST}:${PORT}${SUBPATH_PREFIX}/, API: ./mock-api)`
    );
  });
}
