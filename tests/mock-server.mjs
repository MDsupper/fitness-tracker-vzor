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

const ALLOWED_PROFILES = new Set(['gym', 'home_light', 'steps_only', 'other_sport']);
const ALLOWED_ACTIVITIES = new Set(['Relax', 'Silový trening', 'Kardio', 'Domáci pohyb', 'Iný šport']);
const ALLOWED_ACTIVITY_TYPES_SAVE = new Set(['Domáci pohyb', 'Kardio', 'Iný šport']);

const RESTAURANT_LUNCH_BASE = { low: 550, high: 750 };
const RESTAURANT_LUNCH_FLAG_ADDONS = {
  soup: { low: 120, high: 220 },
  fried: { low: 200, high: 350 },
  sauce_fat: { low: 120, high: 250 },
  sweet_drink: { low: 140, high: 220 },
  alcohol_drink: { low: 150, high: 280 },
  dessert_snack: { low: 200, high: 350 }
};
const ALLOWED_LUNCH_FLAGS = Object.keys(RESTAURANT_LUNCH_FLAG_ADDONS);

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

function loadEngines() {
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

const reportEngine = loadEngines();

function shiftDateKey(dateKey, delta) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function getIsoWeekday(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay() || 7;
}

function getTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bratislava',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function estimateRestaurantLunchRangeLocal(lunchFlags, hasMenuNote) {
  if (typeof reportEngine.estimateRestaurantLunchRange === 'function') {
    return reportEngine.estimateRestaurantLunchRange(lunchFlags, hasMenuNote);
  }
  const uniqueFlags = [];
  const rawList = Array.isArray(lunchFlags)
    ? lunchFlags
    : String(lunchFlags || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const f of rawList) {
    if (ALLOWED_LUNCH_FLAGS.includes(f) && !uniqueFlags.includes(f)) uniqueFlags.push(f);
  }
  let low = RESTAURANT_LUNCH_BASE.low;
  let high = RESTAURANT_LUNCH_BASE.high;
  for (const f of uniqueFlags) {
    low += RESTAURANT_LUNCH_FLAG_ADDONS[f].low;
    high += RESTAURANT_LUNCH_FLAG_ADDONS[f].high;
  }
  return {
    low,
    high,
    conservativeKcal: Math.round(low + (high - low) * 0.75),
    confidence: 'low',
    flags: uniqueFlags,
    hasMenuNote: Boolean(hasMenuNote),
    isRoughEstimate: true
  };
}

function normalizeLunchFlags(raw) {
  const rawList = Array.isArray(raw)
    ? raw
    : String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const f of rawList) {
    if (ALLOWED_LUNCH_FLAGS.includes(f) && !out.includes(f)) out.push(f);
  }
  return out;
}

const DAYS_SK = ['', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota', 'Nedeľa'];
const DAYS_SHORT_SK = ['', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

function makeDayMeta(dateKey, todayKey, overrides = {}) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const wd = getIsoWeekday(dateKey);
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
    dayKind: wd >= 6 ? 'maintenance' : 'deficit',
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
      warmupRule: 'Full ramp',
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
      warmupRule: '2× aklimatizácia',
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
      warmupRule: 'Full ramp',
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
      warmupRule: '2× aklimatizácia',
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
      warmupRule: '1× aklimatizácia',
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

function buildSeedDays(todayKey, profile, count = 30) {
  const days = {};
  const allFourCodesIdx = count - 6; // v rámci 14d aj 30d okna: skok > +0,4 kg a všetky 4 kódy S, C, Z, A
  const secondaryJumpIdx = count - 12;

  for (let i = count - 1; i >= 0; i--) {
    const k = shiftDateKey(todayKey, -i);
    const idx = count - 1 - i;
    const wd = getIsoWeekday(k);
    const isWeekend = wd >= 6;
    const isAllFourJump = idx === allFourCodesIdx;
    const isSecondaryJump = idx === secondaryJumpIdx;
    const baseWeight = (profile === 'steps_only' ? 88.5 : 81.2) - idx * 0.05;
    const jumpBump = isAllFourJump ? 0.9 : (isSecondaryJump ? 0.7 : 0);

    // 5+2 víkend (sobota/nedeľa maintenance)
    const dayKind = isWeekend ? 'maintenance' : 'deficit';

    // hybrid_anchors + reštauračné obedy (2–3× týždenne)
    const isRestaurantLunch = !isWeekend && (wd === 2 || wd === 4);
    const lunchFlags = isRestaurantLunch
      ? (wd === 4 ? ['soup', 'fried'] : ['soup', 'sauce_fat'])
      : [];
    const lunchNote = isRestaurantLunch
      ? (wd === 4 ? 'Menu: rezeň so zemiakmi' : 'Menu: kuracie na prírodno s ryžou')
      : null;
    const est = isRestaurantLunch
      ? estimateRestaurantLunchRangeLocal(lunchFlags, Boolean(lunchNote))
      : null;

    const baseKcal = isWeekend ? 2350 : 2050 + (idx % 4) * 60;
    const kcal = isRestaurantLunch && est ? Math.min(2400, 1250 + est.conservativeKcal) : baseKcal;

    let training = false;
    let activity = 'Relax';
    let workoutLabel = null;
    let activityDurationMin = null;
    let activityEffort = null;
    let activityPainNote = null;

    if (profile === 'gym') {
      const isStrength = isAllFourJump || idx % 3 === 0;
      training = isStrength;
      activity = isStrength ? 'Silový trening' : (idx % 5 === 0 ? 'Kardio' : 'Relax');
      workoutLabel = isStrength ? `Full Body ${['A', 'B', 'C'][idx % 3]}` : null;
      activityDurationMin = isStrength ? 55 : (activity === 'Kardio' ? 30 : null);
      activityEffort = isStrength ? 4 : (activity === 'Kardio' ? 3 : null);
    } else if (profile === 'home_light' || profile === 'other_sport') {
      const isActive = isAllFourJump || idx % 2 === 0;
      training = isActive;
      activity = isActive
        ? (profile === 'other_sport' ? 'Iný šport' : 'Domáci pohyb')
        : 'Relax';
      activityDurationMin = isActive ? (isAllFourJump ? 45 : 25 + (idx % 3) * 10) : null;
      // Pri dni so všetkými 4 kódmi S/C/Z/A je náročnosť 4 (aktivuje S); inak ľahké 3
      activityEffort = isActive ? (isAllFourJump ? 4 : 3) : null;
      activityPainNote = isActive && idx % 6 === 0 ? 'Mierne stuhnuté rameno' : null;
    } else {
      // steps_only: žiadne gym tréningy ani Silový trening
      training = false;
      activity = isAllFourJump ? 'Domáci pohyb' : 'Relax';
      if (isAllFourJump) {
        training = true;
        activityDurationMin = 40;
        activityEffort = 4; // aby aj v steps_only bol deň s retenčným kódom S pri > +0,4 kg
      }
    }

    days[k] = makeDayMeta(k, todayKey, {
      steps: i === 0 ? 6420 : 8200 + (idx % 5) * 950,
      weight: Number((baseWeight + jumpBump).toFixed(1)),
      sleepDurationMin: i === 0 ? 450 : (isAllFourJump ? 355 : (isSecondaryJump ? 370 : 445 + (idx % 4) * 15)),
      sleepQuality: i === 0 ? 4 : (isAllFourJump ? 2 : (isSecondaryJump ? 3 : 4)),
      restingHr: 56 + (idx % 4),
      training,
      activity,
      workoutLabel,
      kcal,
      proteinG: profile === 'steps_only' ? 105 + (idx % 3) * 8 : 145 + (idx % 4) * 8,
      carbsG: 200 + (idx % 4) * 15,
      fatG: 65 + (idx % 3) * 5,
      mealCodes: idx % 2 === 0 ? 'O1, O2, V1' : 'O1, V2',
      note: isAllFourJump ? 'Náročnejší deň po neskorom jedle a kratšom spánku' : null,
      navelCm: i === 2 || i === 9 || i === 16 || i === 23 ? Number((86.8 - (23 - i) * 0.05).toFixed(1)) : null,
      highSaltCarbs: isAllFourJump || isSecondaryJump,
      alcohol: isAllFourJump,
      menstruation: false,
      dayKind,
      anchorBreakfast: 'anchor',
      anchorDinner: isWeekend ? 'estimate' : 'anchor',
      lunchSource: isRestaurantLunch ? 'restaurant' : 'home_anchor',
      lunchFlags,
      lunchMenuNote: lunchNote,
      kcalLow: est ? est.low : null,
      kcalHigh: est ? est.high : null,
      kcalConfidence: isRestaurantLunch ? 'mixed' : 'high',
      activityDurationMin,
      activityEffort,
      activityPainNote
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
const stateByProfile = new Map();

function createProfileState(profile) {
  const safeProfile = ALLOWED_PROFILES.has(profile) ? profile : 'gym';
  const program = safeProfile === 'gym' ? buildSeedProgram() : [];
  const days = buildSeedDays(todayKey, safeProfile, 30);
  const sets = safeProfile === 'gym' ? buildSeedSets(days, program) : [];
  const isStepsOnly = safeProfile === 'steps_only';
  const isGym = safeProfile === 'gym';

  return {
    version: '10.0.0',
    clientLabel: isGym
      ? 'Ukážka Gym'
      : (safeProfile === 'home_light' ? 'Ukážka Home' : (safeProfile === 'other_sport' ? 'Ukážka Šport' : 'Ukážka Kroky')),
    timezone: 'Europe/Bratislava',
    coachTone: 'kombinovany',
    goalType: 'redukcia',
    activityProfile: safeProfile,
    dietMode: '5_2_maintenance',
    mealStructure: 'hybrid_anchors',
    maintenanceKcal: 2500,
    proteinMinG: isStepsOnly ? 90 : 130,
    proteinMaxG: isStepsOnly ? 120 : 165,
    restaurantLunchMode: 'regular',
    restaurantLunchPerWeek: 3,
    adherenceMinDays14: 11,
    wheyAvailable: isGym,
    plannedWorkoutsPerWeek: isGym ? 3 : (isStepsOnly ? 0 : 2),
    trainingSplit: isGym ? 'Full Body' : '',
    workoutLabels: isGym ? ['Full Body A', 'Full Body B', 'Full Body C'] : [],
    goalSteps: isStepsOnly ? 8000 : 10000,
    maxSteps: 100000,
    goalKcal: 2150,
    goalProteinG: isStepsOnly ? 110 : 150,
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
    moduleOrder: null,
    startWeightKg: null,
    targetWeightKg: null,
    heightCm: null,
    birthYear: null,
    sex: '',
    reportFolderId: '',
    reportEmail: '',
    configPopulated: true,
    days,
    program,
    sets,
    foods: [],
    foodDbConfigured: true,
    settingsHistory: [],
    opIds: new Set()
  };
}

function getProfileState(profile) {
  const safeProfile = ALLOWED_PROFILES.has(profile) ? profile : 'gym';
  if (!stateByProfile.has(safeProfile)) {
    stateByProfile.set(safeProfile, createProfileState(safeProfile));
  }
  return stateByProfile.get(safeProfile);
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function resolveRequestProfile(req, reqUrl) {
  const q = reqUrl.searchParams.get('profile');
  if (q && ALLOWED_PROFILES.has(q)) return { profile: q, fromQuery: true };
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.qa_profile && ALLOWED_PROFILES.has(cookies.qa_profile)) {
    return { profile: cookies.qa_profile, fromQuery: false };
  }
  return { profile: 'gym', fromQuery: false };
}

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

function buildCfgForEngine(state) {
  return {
    clientLabel: state.clientLabel,
    timezone: state.timezone,
    coachTone: state.coachTone,
    goalType: state.goalType,
    activityProfile: state.activityProfile,
    dietMode: state.dietMode,
    mealStructure: state.mealStructure,
    goalSteps: state.goalSteps,
    maxSteps: state.maxSteps,
    goalKcal: state.goalKcal,
    maintenanceKcal: state.maintenanceKcal,
    proteinMinG: state.proteinMinG,
    proteinMaxG: state.proteinMaxG,
    goalProteinG: state.goalProteinG,
    restaurantLunchMode: state.restaurantLunchMode,
    restaurantLunchPerWeek: state.restaurantLunchPerWeek,
    adherenceMinDays14: state.adherenceMinDays14,
    wheyAvailable: state.wheyAvailable,
    plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
    trainingSplit: state.trainingSplit,
    workoutLabels: state.workoutLabels,
    enabledModules: state.enabledModules
  };
}

function buildTrainingPayload(state, historyDaysRaw) {
  const historyDays = Math.max(7, Math.min(180, Number(historyDaysRaw) || 45));
  const minDate = shiftDateKey(todayKey, -(historyDays - 1));

  const programByLabel = {};
  for (const label of state.workoutLabels) {
    programByLabel[label] = [];
  }
  for (const ex of state.program) {
    if (!programByLabel[ex.workoutLabel]) programByLabel[ex.workoutLabel] = [];
    programByLabel[ex.workoutLabel].push({ ...ex });
  }
  for (const label of Object.keys(programByLabel)) {
    programByLabel[label].sort((a, b) => (a.exerciseOrder || 0) - (b.exerciseOrder || 0));
  }

  const filteredSets = state.sets
    .filter((s) => s.date >= minDate && s.date <= todayKey)
    .map((s) => ({ ...s, dateKey: s.date }));

  let recentSessions;
  if (typeof reportEngine.groupSetsIntoSessions === 'function') {
    recentSessions = reportEngine.groupSetsIntoSessions(filteredSets);
  } else {
    const setTypeOrder = { warmup: 0, working: 1, backoff: 2, drop: 3 };
    const sessionsMap = new Map();
    for (const s of filteredSets) {
      const key = `${s.dateKey}|${s.sessionId || s.workoutLabel}`;
      if (!sessionsMap.has(key)) {
        sessionsMap.set(key, {
          sessionId: s.sessionId,
          dateKey: s.dateKey,
          workoutLabel: s.workoutLabel,
          workingSetsCount: 0,
          totalSetsCount: 0,
          workingVolumeKg: 0,
          _exMap: new Map()
        });
      }
      const sess = sessionsMap.get(key);
      sess.totalSetsCount += 1;
      const loadKg = typeof s.loadKg === 'number' && Number.isFinite(s.loadKg) ? s.loadKg : 0;
      const reps = typeof s.reps === 'number' && Number.isFinite(s.reps) ? s.reps : 0;
      if (s.setType === 'working') {
        sess.workingSetsCount += 1;
        sess.workingVolumeKg += loadKg * reps;
      }
      const exOrder = typeof s.exerciseOrder === 'number' && Number.isFinite(s.exerciseOrder) ? s.exerciseOrder : 1;
      const exKey = `${exOrder}|${s.exerciseName}`;
      if (!sess._exMap.has(exKey)) {
        sess._exMap.set(exKey, {
          exerciseOrder: exOrder,
          exerciseName: s.exerciseName,
          muscleGroup: s.muscleGroup || '',
          equipment: s.equipment || '',
          equipmentSetting: s.equipmentSetting || '',
          targetReps: s.targetReps || '',
          restSec: typeof s.restSec === 'number' && Number.isFinite(s.restSec) ? s.restSec : null,
          sets: []
        });
      }
      sess._exMap.get(exKey).sets.push({
        setType: s.setType,
        setNo: s.setNo,
        loadKg,
        reps,
        targetReps: s.targetReps || '',
        rir: typeof s.rir === 'number' && Number.isFinite(s.rir) ? s.rir : null,
        rpe: typeof s.rpe === 'number' && Number.isFinite(s.rpe) ? s.rpe : null,
        restSec: typeof s.restSec === 'number' && Number.isFinite(s.restSec) ? s.restSec : null,
        note: s.note || ''
      });
    }
    recentSessions = Array.from(sessionsMap.values())
      .map((s) => {
        const exercises = Array.from(s._exMap.values()).sort((a, b) => a.exerciseOrder - b.exerciseOrder);
        for (const ex of exercises) {
          ex.sets.sort((a, b) => {
            const oa = setTypeOrder[a.setType] ?? 1;
            const ob = setTypeOrder[b.setType] ?? 1;
            return oa !== ob ? oa - ob : a.setNo - b.setNo;
          });
        }
        return {
          sessionId: s.sessionId,
          dateKey: s.dateKey,
          workoutLabel: s.workoutLabel,
          workingSetsCount: s.workingSetsCount,
          totalSetsCount: s.totalSetsCount,
          workingVolumeKg: Math.round(s.workingVolumeKg * 10) / 10,
          exercises
        };
      })
      .sort((a, b) => (b.dateKey.localeCompare(a.dateKey) || b.sessionId.localeCompare(a.sessionId)));
  }

  const lastByWorkout = {};
  for (const sess of recentSessions) {
    if (sess.workoutLabel && !lastByWorkout[sess.workoutLabel]) {
      lastByWorkout[sess.workoutLabel] = sess;
    }
  }

  return {
    version: state.version,
    todayKey,
    activityProfile: state.activityProfile,
    plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
    trainingSplit: state.trainingSplit,
    workoutLabels: state.workoutLabels,
    program: programByLabel,
    lastByWorkout,
    recentSessions
  };
}

function buildRowsForWindow(state, days) {
  const allRows = [];
  for (let i = days + 5; i >= 0; i--) {
    const k = shiftDateKey(todayKey, -i);
    allRows.push(state.days[k] || makeDayMeta(k, todayKey, { exists: false }));
  }
  const offset = allRows.length - days;
  return { allRows, rows: allRows.slice(offset), offset };
}

function computeMockCoachSummary(state, days = 14) {
  const { rows } = buildRowsForWindow(state, days);
  const fromDate = rows[0].key;
  const toDate = rows[rows.length - 1].key;
  const setsInRange = state.sets.filter((s) => s.date >= fromDate && s.date <= toDate);
  const cfg = buildCfgForEngine(state);

  return reportEngine.computeCoachSummary({
    rows,
    sets: setsInRange,
    cfg,
    settingsHistory: state.settingsHistory,
    todayKey,
    periodDays: days
  });
}

function buildMockReport(state, days) {
  const { allRows, rows, offset } = buildRowsForWindow(state, days);
  const rollingAll = reportEngine.computeRollingWeightAvg(allRows, 7);
  const rollingAvg = rollingAll.slice(offset);
  const fromDate = rows[0].key;
  const toDate = rows[rows.length - 1].key;

  const setsInRange = state.sets.filter((s) => s.date >= fromDate && s.date <= toDate);
  const setsSummary = typeof reportEngine.summarizeSets === 'function'
    ? reportEngine.summarizeSets(setsInRange)
    : summarizeWorkingSetsFallback(setsInRange);

  const jumps = reportEngine.detectRetentionJumps(rows, 0.4);
  const tdee = reportEngine.estimateTdee(rows);
  const weeklyTable = reportEngine.buildWeeklyTable(rows, setsInRange);
  const coachSummary = typeof reportEngine.computeCoachSummary === 'function'
    ? reportEngine.computeCoachSummary({
        rows,
        sets: setsInRange,
        cfg: buildCfgForEngine(state),
        settingsHistory: state.settingsHistory,
        todayKey,
        periodDays: days
      })
    : null;

  const weights = rows.map((r) => r.weight).filter((v) => typeof v === 'number');
  const steps = rows.map((r) => r.steps).filter((v) => typeof v === 'number' && v > 0);
  const navels = rows.map((r) => r.navelCm).filter((v) => typeof v === 'number');
  const summary = {
    clientLabel: state.clientLabel,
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
    plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
    activityProfile: state.activityProfile,
    ...(coachSummary
      ? {
          coachSummary,
          inRegimeDays14: coachSummary.inRegimeDays14,
          adherenceMinDays14: coachSummary.adherenceMinDays14,
          calibrationAllowed: coachSummary.calibrationAllowed,
          deficitDaysOk: coachSummary.deficitDaysOk,
          maintenanceDaysOk: coachSummary.maintenanceDaysOk,
          weekendDaysOk: coachSummary.weekendDaysOk,
          overMaintenanceDays14: coachSummary.overMaintenanceDays14,
          restaurantLunchCount14: coachSummary.restaurantLunchCount14,
          restaurantLunchAvgKcal: coachSummary.restaurantLunchAvgKcal,
          lowConfidenceDays14: coachSummary.lowConfidenceDays14,
          mixedConfidenceDays14: coachSummary.mixedConfidenceDays14,
          homeAnchorsRatio: coachSummary.homeAnchorsRatio,
          suspectedLunchUnderestimation: coachSummary.suspectedLunchUnderestimation,
          avgProteinG: coachSummary.avgProteinG,
          proteinMinG: coachSummary.proteinMinG,
          proteinMaxG: coachSummary.proteinMaxG,
          proteinStatus: coachSummary.proteinStatus,
          activitySessionsCount: coachSummary.activitySessionsCount,
          activityTotalMin: coachSummary.activityTotalMin,
          activityAvgEffort: coachSummary.activityAvgEffort
        }
      : {})
  };

  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const html = reportEngine.buildReportHtml({
    clientLabel: state.clientLabel,
    periodDays: days,
    fromDate,
    toDate,
    generatedAt,
    goalSteps: state.goalSteps,
    goalKcal: state.goalKcal,
    plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
    activityProfile: state.activityProfile,
    rows,
    rollingAvg,
    jumps,
    tdee,
    weeklyTable,
    sets: setsInRange,
    setsSummary,
    coachSummary,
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

function handleMockApi(payload, res, profile) {
  const state = getProfileState(profile);
  const action = payload && typeof payload.action === 'string' ? payload.action : '';

  if (action === 'get') {
    const recentKeys = [];
    const days7 = {};
    for (let i = -6; i <= 0; i++) {
      const k = shiftDateKey(todayKey, i);
      recentKeys.push(k);
      days7[k] = state.days[k] || makeDayMeta(k, todayKey, { exists: false });
    }
    return sendJson(res, 200, {
      ok: true,
      data: {
        version: state.version,
        clientLabel: state.clientLabel,
        timezone: state.timezone,
        coachTone: state.coachTone,
        goalType: state.goalType,
        activityProfile: state.activityProfile,
        dietMode: state.dietMode,
        mealStructure: state.mealStructure,
        maintenanceKcal: state.maintenanceKcal,
        proteinMinG: state.proteinMinG,
        proteinMaxG: state.proteinMaxG,
        restaurantLunchMode: state.restaurantLunchMode,
        restaurantLunchPerWeek: state.restaurantLunchPerWeek,
        adherenceMinDays14: state.adherenceMinDays14,
        wheyAvailable: state.wheyAvailable,
        plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
        trainingSplit: state.trainingSplit,
        workoutLabels: state.workoutLabels,
        goal: state.goalSteps,
        maxSteps: state.maxSteps,
        goals: {
          steps: state.goalSteps,
          kcal: state.goalKcal,
          proteinG: state.goalProteinG
        },
        enabledModules: state.enabledModules,
        moduleOrder: state.moduleOrder,
        startWeightKg: state.startWeightKg,
        targetWeightKg: state.targetWeightKg,
        heightCm: state.heightCm,
        birthYear: state.birthYear,
        sex: state.sex,
        reportFolderId: state.reportFolderId,
        reportEmail: state.reportEmail,
        configPopulated: state.configPopulated,
        todayKey,
        yesterdayKey: shiftDateKey(todayKey, -1),
        recentKeys,
        days: days7,
        defaults: {
          weight: state.days[todayKey]?.weight ?? 79.8,
          sleepDuration: '7:30',
          sleepDurationMin: 450,
          sleepQuality: 4,
          restingHr: 57,
          kcal: state.goalKcal,
          proteinG: state.goalProteinG,
          navelCm: 85.8,
          navelLastDate: shiftDateKey(todayKey, -2)
        }
      }
    });
  }

  if (action === 'getTraining') {
    return sendJson(res, 200, {
      ok: true,
      data: buildTrainingPayload(state, payload.historyDays)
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

    if (opId && state.opIds.has(opId)) {
      const existing = state.sets.filter((s) => s.sessionId === session.sessionId);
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
          day: state.days[dateKey] || makeDayMeta(dateKey, todayKey),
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

    state.sets = state.sets.filter((s) => s.sessionId !== session.sessionId);
    state.sets.push(...normalized);

    const day = { ...(state.days[dateKey] || makeDayMeta(dateKey, todayKey)) };
    day.training = true;
    day.activity = 'Silový trening';
    day.workoutLabel = String(session.workoutLabel || 'Full Body A');
    state.days[dateKey] = day;

    if (opId) state.opIds.add(opId);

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

  if (action === 'saveActivity') {
    const dateKey = payload.dateKey || todayKey;
    const opId = payload.opId || null;
    if (opId && state.opIds.has(opId)) {
      return sendJson(res, 200, {
        ok: true,
        data: { day: state.days[dateKey] || makeDayMeta(dateKey, todayKey), deduplicated: true }
      });
    }
    const act = payload.activity && typeof payload.activity === 'object' ? payload.activity : null;
    const activityType = act ? String(act.activityType || '') : '';
    const durationMin = act ? Number(act.durationMin) : NaN;
    const effort = act ? Number(act.effort) : NaN;
    const painNote = act && act.painNote ? String(act.painNote).slice(0, 200) : null;
    if (
      !ALLOWED_ACTIVITY_TYPES_SAVE.has(activityType) ||
      !Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600 ||
      !Number.isInteger(effort) || effort < 1 || effort > 5
    ) {
      return sendJson(res, 200, {
        ok: false,
        code: 'INVALID_ACTIVITY',
        error: 'Neplatné dáta aktivity.'
      });
    }
    const day = { ...(state.days[dateKey] || makeDayMeta(dateKey, todayKey)) };
    day.training = true;
    day.activity = activityType;
    day.activityDurationMin = durationMin;
    day.activityEffort = effort;
    day.activityPainNote = painNote;
    state.days[dateKey] = day;
    if (opId) state.opIds.add(opId);
    return sendJson(res, 200, { ok: true, data: { day, deduplicated: false } });
  }

  if (action === 'refreshCoachSummary') {
    const days = Number(payload.days) === 30 ? 30 : 14;
    const summary = computeMockCoachSummary(state, days);
    const rowsWritten = summary && Array.isArray(summary.sheetRows) ? summary.sheetRows.length : 0;
    return sendJson(res, 200, {
      ok: true,
      data: {
        summary,
        rowsWritten,
        updatedAt: new Date().toISOString()
      }
    });
  }

  if (action === 'add' || action === 'set' || action === 'setDay') {
    const dateKey = payload.dateKey || todayKey;
    const opId = payload.opId || null;
    if (opId && state.opIds.has(opId)) {
      return sendJson(res, 200, {
        ok: true,
        data: { day: state.days[dateKey] || makeDayMeta(dateKey, todayKey), deduplicated: true }
      });
    }
    const curr = { ...(state.days[dateKey] || makeDayMeta(dateKey, todayKey)) };
    if (action === 'add') {
      curr.steps = Math.max(0, Math.min(state.maxSteps, curr.steps + Number(payload.delta || 0)));
    } else if (action === 'set') {
      curr.steps = Math.max(0, Math.min(state.maxSteps, Number(payload.steps || 0)));
    } else if (action === 'setDay' && payload.day && typeof payload.day === 'object') {
      const patch = payload.day;
      if (patch.activity !== undefined && patch.activity !== null && !ALLOWED_ACTIVITIES.has(patch.activity)) {
        return sendJson(res, 200, { ok: false, code: 'INVALID_VALUE', error: 'Neplatný typ aktivity.' });
      }
      const hadExplicitKcal = Object.prototype.hasOwnProperty.call(patch, 'kcal') && patch.kcal !== undefined && patch.kcal !== null;
      const hadExplicitLow = Object.prototype.hasOwnProperty.call(patch, 'kcalLow') && patch.kcalLow !== undefined;
      const hadExplicitHigh = Object.prototype.hasOwnProperty.call(patch, 'kcalHigh') && patch.kcalHigh !== undefined;
      const hadExplicitConf = Object.prototype.hasOwnProperty.call(patch, 'kcalConfidence') && patch.kcalConfidence !== undefined;
      Object.assign(curr, patch);
      if (patch.lunchFlags !== undefined) {
        curr.lunchFlags = normalizeLunchFlags(patch.lunchFlags);
      }
      if (curr.lunchSource === 'restaurant') {
        const est = estimateRestaurantLunchRangeLocal(curr.lunchFlags, Boolean(curr.lunchMenuNote));
        if (!hadExplicitLow) curr.kcalLow = est.low;
        if (!hadExplicitHigh) curr.kcalHigh = est.high;
        if (!hadExplicitConf) {
          curr.kcalConfidence = (curr.anchorBreakfast === 'anchor' && curr.anchorDinner === 'anchor') ? 'mixed' : 'low';
        }
        if (!hadExplicitKcal && (curr.kcal === null || payload.applyLunchEstimate)) {
          curr.kcal = est.conservativeKcal;
        }
      }
      if (typeof curr.sleepDurationMin === 'number') {
        const m = Math.round(curr.sleepDurationMin);
        curr.sleepDuration = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      }
    }
    state.days[dateKey] = curr;
    if (opId) state.opIds.add(opId);
    return sendJson(res, 200, { ok: true, data: { day: curr, deduplicated: false } });
  }

  if (
    action === 'setConfig' ||
    action === 'saveConfig' ||
    action === 'updateConfig' ||
    action === 'setProfile' ||
    action === 'saveProfile'
  ) {
    const raw = (payload.config || payload.patch) && typeof (payload.config || payload.patch) === 'object'
      ? (payload.config || payload.patch)
      : null;
    if (!raw || Array.isArray(raw)) {
      return sendJson(res, 200, { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný objekt konfigurácie.' });
    }
    const validated = typeof reportEngine.validateConfigPatch === 'function'
      ? reportEngine.validateConfigPatch(raw, { maxSteps: state.maxSteps })
      : { ok: true, configUpdates: {}, moduleOrder: null, ignoredKeys: [] };
    if (!validated.ok) {
      return sendJson(res, 200, { ok: false, code: validated.code || 'INVALID_CONFIG', error: validated.error });
    }
    const u = validated.configUpdates || {};
    if (Object.prototype.hasOwnProperty.call(u, 'client_label')) state.clientLabel = u.client_label;
    if (Object.prototype.hasOwnProperty.call(u, 'goal_type')) state.goalType = u.goal_type;
    if (Object.prototype.hasOwnProperty.call(u, 'start_weight_kg')) state.startWeightKg = u.start_weight_kg === '' ? null : u.start_weight_kg;
    if (Object.prototype.hasOwnProperty.call(u, 'target_weight_kg')) state.targetWeightKg = u.target_weight_kg === '' ? null : u.target_weight_kg;
    if (Object.prototype.hasOwnProperty.call(u, 'height_cm')) state.heightCm = u.height_cm === '' ? null : u.height_cm;
    if (Object.prototype.hasOwnProperty.call(u, 'birth_year')) state.birthYear = u.birth_year === '' ? null : u.birth_year;
    if (Object.prototype.hasOwnProperty.call(u, 'sex')) state.sex = u.sex || '';
    if (Object.prototype.hasOwnProperty.call(u, 'goal_steps')) state.goalSteps = u.goal_steps;
    if (Object.prototype.hasOwnProperty.call(u, 'max_steps')) state.maxSteps = u.max_steps;
    if (Object.prototype.hasOwnProperty.call(u, 'goal_kcal')) state.goalKcal = u.goal_kcal;
    if (Object.prototype.hasOwnProperty.call(u, 'maintenance_kcal')) state.maintenanceKcal = u.maintenance_kcal === '' ? null : u.maintenance_kcal;
    if (Object.prototype.hasOwnProperty.call(u, 'goal_protein_g')) state.goalProteinG = u.goal_protein_g;
    if (Object.prototype.hasOwnProperty.call(u, 'protein_min_g')) state.proteinMinG = u.protein_min_g === '' ? null : u.protein_min_g;
    if (Object.prototype.hasOwnProperty.call(u, 'protein_max_g')) state.proteinMaxG = u.protein_max_g === '' ? null : u.protein_max_g;
    if (Object.prototype.hasOwnProperty.call(u, 'enabled_modules')) state.enabledModules = String(u.enabled_modules).split(',').filter(Boolean);
    if (Object.prototype.hasOwnProperty.call(u, 'meal_structure')) state.mealStructure = u.meal_structure;
    if (Object.prototype.hasOwnProperty.call(u, 'diet_mode')) state.dietMode = u.diet_mode;
    if (Object.prototype.hasOwnProperty.call(u, 'activity_profile')) state.activityProfile = u.activity_profile;
    if (Object.prototype.hasOwnProperty.call(u, 'restaurant_lunch_mode')) state.restaurantLunchMode = u.restaurant_lunch_mode;
    if (Object.prototype.hasOwnProperty.call(u, 'restaurant_lunch_per_week')) state.restaurantLunchPerWeek = u.restaurant_lunch_per_week === '' ? 0 : u.restaurant_lunch_per_week;
    if (Object.prototype.hasOwnProperty.call(u, 'adherence_min_days_14')) state.adherenceMinDays14 = u.adherence_min_days_14;
    if (Object.prototype.hasOwnProperty.call(u, 'whey_available')) state.wheyAvailable = Boolean(u.whey_available);
    if (Object.prototype.hasOwnProperty.call(u, 'planned_workouts_per_week')) state.plannedWorkoutsPerWeek = u.planned_workouts_per_week;
    if (Object.prototype.hasOwnProperty.call(u, 'training_split')) state.trainingSplit = u.training_split || 'Full Body';
    if (Object.prototype.hasOwnProperty.call(u, 'workout_labels')) state.workoutLabels = String(u.workout_labels).split(',').map((s) => s.trim()).filter(Boolean);
    if (Object.prototype.hasOwnProperty.call(u, 'coach_tone')) state.coachTone = u.coach_tone;
    if (Object.prototype.hasOwnProperty.call(u, 'report_folder_id')) state.reportFolderId = u.report_folder_id || '';
    if (Object.prototype.hasOwnProperty.call(u, 'report_email')) state.reportEmail = u.report_email || '';
    if (Array.isArray(validated.moduleOrder)) state.moduleOrder = validated.moduleOrder.slice();
    state.configPopulated = true;

    return sendJson(res, 200, {
      ok: true,
      data: {
        version: state.version,
        clientLabel: state.clientLabel,
        coachTone: state.coachTone,
        goalType: state.goalType,
        startWeightKg: state.startWeightKg,
        targetWeightKg: state.targetWeightKg,
        heightCm: state.heightCm,
        birthYear: state.birthYear,
        sex: state.sex,
        goal: state.goalSteps,
        maxSteps: state.maxSteps,
        goals: { steps: state.goalSteps, kcal: state.goalKcal, proteinG: state.goalProteinG },
        enabledModules: state.enabledModules,
        moduleOrder: state.moduleOrder,
        configPopulated: true,
        activityProfile: state.activityProfile,
        dietMode: state.dietMode,
        mealStructure: state.mealStructure,
        maintenanceKcal: state.maintenanceKcal,
        proteinMinG: state.proteinMinG,
        proteinMaxG: state.proteinMaxG,
        restaurantLunchMode: state.restaurantLunchMode,
        restaurantLunchPerWeek: state.restaurantLunchPerWeek,
        adherenceMinDays14: state.adherenceMinDays14,
        wheyAvailable: state.wheyAvailable,
        plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
        trainingSplit: state.trainingSplit,
        workoutLabels: state.workoutLabels,
        reportFolderId: state.reportFolderId,
        reportEmail: state.reportEmail,
        updatedKeys: Object.keys(u).concat(Array.isArray(validated.moduleOrder) ? ['moduleOrder'] : []),
        ignoredKeys: validated.ignoredKeys || [],
        deduplicated: false
      }
    });
  }

  if (action === 'getFoods') {
    if (!state.foodDbConfigured) {
      return sendJson(res, 200, {
        ok: false,
        code: 'FOOD_DB_NOT_CONFIGURED',
        error: 'Externá databáza potravín (FOOD_DB_SPREADSHEET_ID) nie je nastavená.'
      });
    }
    return sendJson(res, 200, {
      ok: true,
      data: {
        foods: state.foods.slice().reverse(),
        count: state.foods.length
      }
    });
  }

  if (action === 'submitFood') {
    if (!state.foodDbConfigured) {
      return sendJson(res, 200, {
        ok: false,
        code: 'FOOD_DB_NOT_CONFIGURED',
        error: 'Externá databáza potravín (FOOD_DB_SPREADSHEET_ID) nie je nastavená.'
      });
    }
    const raw = payload.food && typeof payload.food === 'object' ? payload.food : null;
    const rawName = raw && typeof raw.name === 'string' ? raw.name.trim() : '';
    const rawUnit = raw && typeof raw.jednotka === 'string' ? raw.jednotka.trim().toLowerCase() : '';
    const allowedStatuses = ['preferujem', 'ok', 'zaloha', 'nejem'];
    const rawStatus = raw && typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
    const toNullNum = (v) => (v === null || v === undefined || v === '') ? null : (Number.isFinite(Number(v)) ? Number(v) : null);
    const packRaw = raw && (raw.velkostBalenia !== undefined ? raw.velkostBalenia : raw.velkost_balenia);
    const packNum = toNullNum(packRaw);
    const packInvalid = (packRaw !== null && packRaw !== undefined && String(packRaw).trim() !== '') && (packNum === null || packNum < 0.1 || packNum > 10000);
    if (
      !raw ||
      rawName.length < 2 ||
      rawName.length > 80 ||
      !['100g', '100ml', '1ks'].includes(rawUnit) ||
      (rawStatus && !allowedStatuses.includes(rawStatus)) ||
      packInvalid
    ) {
      return sendJson(res, 200, {
        ok: false,
        code: 'INVALID_FOOD',
        error: 'Neplatné údaje potraviny.'
      });
    }
    const kcal = toNullNum(raw.kcal);
    const proteinG = toNullNum(raw.proteinG);
    const carbsG = toNullNum(raw.carbsG);
    const fatG = toNullNum(raw.fatG);
    let macroWarning = null;
    if (kcal !== null && proteinG !== null && carbsG !== null && fatG !== null) {
      const estKcal = proteinG * 4 + carbsG * 4 + fatG * 9;
      if (Math.abs(kcal - estKcal) > Math.max(20, estKcal * 0.15)) {
        macroWarning = {
          warning: true,
          estKcal: Math.round(estKcal),
          diffKcal: Math.round(kcal - estKcal),
          message: `Zadané kcal (${kcal}) sa líšia od súčtu makier (~${Math.round(estKcal)} kcal).`
        };
      }
    }
    const normFood = (v) => String(v || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
    const dupKey = `${normFood(rawName)}|${rawUnit}`;
    const opId = payload.opId || null;
    const derivedFoodId = `fd_${opId ? String(opId).slice(0, 12) : Date.now().toString(36)}`;
    if (opId && state.opIds.has(opId)) {
      const match = state.foods.find((f) => f.foodId === derivedFoodId || `${normFood(f.name)}|${f.jednotka}` === dupKey) || null;
      return sendJson(res, 200, {
        ok: true,
        data: { status: 'saved', deduplicated: true, macroWarning, food: match }
      });
    }
    const existing = state.foods.find((f) => `${normFood(f.name)}|${f.jednotka}` === dupKey);
    if (existing) {
      if (opId) state.opIds.add(opId);
      return sendJson(res, 200, {
        ok: true,
        data: { status: 'duplicate', deduplicated: false, food: existing }
      });
    }
    const created = {
      foodId: derivedFoodId,
      name: rawName,
      status: rawStatus,
      jednotka: rawUnit,
      rola: raw.rola ? String(raw.rola).trim().slice(0, 60) : '',
      zeroWastePravidlo: raw.zeroWastePravidlo ? String(raw.zeroWastePravidlo).trim().toLowerCase() : '',
      obchod: raw.obchod ? String(raw.obchod).trim().slice(0, 60) : '',
      kcal,
      proteinG,
      carbsG,
      fatG,
      velkostBalenia: packNum !== null ? Math.round(packNum * 10) / 10 : null,
      submittedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      submittedBy: state.clientLabel || 'Klient',
      source: 'pwa'
    };
    state.foods.push(created);
    if (opId) state.opIds.add(opId);
    return sendJson(res, 200, {
      ok: true,
      data: { status: 'saved', deduplicated: false, macroWarning, food: created }
    });
  }

  if (action === 'updateFood') {
    if (!state.foodDbConfigured) {
      return sendJson(res, 200, {
        ok: false,
        code: 'FOOD_DB_NOT_CONFIGURED',
        error: 'Externá databáza potravín (FOOD_DB_SPREADSHEET_ID) nie je nastavená.'
      });
    }
    const patch = payload.patch && typeof payload.patch === 'object' ? payload.patch : (payload.food && typeof payload.food === 'object' ? payload.food : null);
    if (!patch || Object.keys(patch).length === 0) {
      return sendJson(res, 200, { ok: false, code: 'INVALID_FOOD', error: 'Chýbajú polia na úpravu potraviny.' });
    }
    const allowedStatuses = ['preferujem', 'ok', 'zaloha', 'nejem'];
    const allowedUnits = ['100g', '100ml', '1ks'];
    const toNullNum = (v) => (v === null || v === undefined || v === '') ? null : (Number.isFinite(Number(v)) ? Number(v) : null);
    if (patch.status !== undefined && patch.status !== null && String(patch.status).trim() !== '' && !allowedStatuses.includes(String(patch.status).trim().toLowerCase())) {
      return sendJson(res, 200, { ok: false, code: 'INVALID_FOOD', error: 'Neplatná preferencia (status).' });
    }
    if (patch.jednotka !== undefined && !allowedUnits.includes(String(patch.jednotka).trim().toLowerCase())) {
      return sendJson(res, 200, { ok: false, code: 'INVALID_FOOD', error: 'Neplatná jednotka.' });
    }
    if (patch.name !== undefined && (typeof patch.name !== 'string' || patch.name.trim().length < 2 || patch.name.trim().length > 80)) {
      return sendJson(res, 200, { ok: false, code: 'INVALID_FOOD', error: 'Neplatný názov.' });
    }

    const reqFoodId = String(payload.foodId || payload.food_id || '').trim();
    const matchName = String(payload.matchName || payload.match_name || '').trim();
    const matchUnit = String(payload.matchUnit || payload.match_unit || '').trim().toLowerCase();
    let target = reqFoodId ? state.foods.find((f) => f.foodId === reqFoodId) : null;
    if (!target && matchName && matchUnit) {
      target = state.foods.find((f) => !f.foodId && String(f.name || '').trim() === matchName && String(f.jednotka || '').trim().toLowerCase() === matchUnit)
        || state.foods.find((f) => String(f.name || '').trim() === matchName && String(f.jednotka || '').trim().toLowerCase() === matchUnit)
        || null;
    }
    if (!target) {
      return sendJson(res, 200, { ok: false, code: 'FOOD_NOT_FOUND', error: 'Potravina sa v tabuľke Potraviny nenašla.' });
    }

    const opId = payload.opId || null;
    if (opId && state.opIds.has(opId)) {
      return sendJson(res, 200, { ok: true, data: { status: 'updated', deduplicated: true, backfilledFoodId: false, macroWarning: null, food: target } });
    }

    let backfilledFoodId = false;
    if (!target.foodId) {
      target.foodId = `fd_${opId ? String(opId).slice(0, 12) : Date.now().toString(36)}`;
      backfilledFoodId = true;
    }
    if (patch.name !== undefined) target.name = patch.name.trim();
    if (patch.jednotka !== undefined) target.jednotka = String(patch.jednotka).trim().toLowerCase();
    if (patch.status !== undefined) target.status = String(patch.status || '').trim().toLowerCase();
    if (patch.rola !== undefined) target.rola = String(patch.rola || '').trim().slice(0, 60);
    if (patch.zeroWastePravidlo !== undefined) target.zeroWastePravidlo = String(patch.zeroWastePravidlo || '').trim().toLowerCase();
    if (patch.obchod !== undefined) target.obchod = String(patch.obchod || '').trim().slice(0, 60);
    if (patch.kcal !== undefined) target.kcal = toNullNum(patch.kcal);
    if (patch.proteinG !== undefined) target.proteinG = toNullNum(patch.proteinG);
    if (patch.carbsG !== undefined) target.carbsG = toNullNum(patch.carbsG);
    if (patch.fatG !== undefined) target.fatG = toNullNum(patch.fatG);
    if (patch.velkostBalenia !== undefined) target.velkostBalenia = toNullNum(patch.velkostBalenia);

    let macroWarning = null;
    if (target.kcal !== null && target.proteinG !== null && target.carbsG !== null && target.fatG !== null) {
      const estKcal = target.proteinG * 4 + target.carbsG * 4 + target.fatG * 9;
      if (Math.abs(target.kcal - estKcal) > Math.max(20, estKcal * 0.15)) {
        macroWarning = {
          warning: true,
          estKcal: Math.round(estKcal),
          diffKcal: Math.round(target.kcal - estKcal),
          message: `Zadané kcal (${target.kcal}) sa líšia od súčtu makier (~${Math.round(estKcal)} kcal).`
        };
      }
    }
    if (opId) state.opIds.add(opId);
    return sendJson(res, 200, {
      ok: true,
      data: { status: 'updated', deduplicated: false, backfilledFoodId, macroWarning, food: target }
    });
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
      data: buildMockReport(state, days)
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

    const { profile, fromQuery } = resolveRequestProfile(req, reqUrl);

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
          handleMockApi(payload, res, profile);
        } catch (_) {
          sendJson(res, 400, { ok: false, code: 'BAD_JSON', error: 'Neplatný JSON.' });
        }
      });
      return;
    }

    if (req.method === 'GET' && appPath === '/mock-report-preview') {
      const requested = Number(reqUrl.searchParams.get('days') || '14');
      const days = requested === 30 ? 30 : 14;
      const report = buildMockReport(getProfileState(profile), days);
      const headers = {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      };
      if (fromQuery) headers['Set-Cookie'] = `qa_profile=${profile}; Path=/`;
      res.writeHead(200, headers);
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
      const baseHeaders = {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      };
      if (appPath === '/' && fromQuery) {
        baseHeaders['Set-Cookie'] = `qa_profile=${profile}; Path=/`;
      }
      if (appPath === '/app.js' && process.env.QA_PROXY_MOCK === '1') {
        fs.readFile(fullPath, 'utf8', (readErr, src) => {
          if (readErr) {
            res.writeHead(500);
            res.end('Internal Server Error');
            return;
          }
          const patched = src
            .replace('fetch(cfg.apiUrl, {', "fetch('./mock-api', {")
            .replace("credentials: 'omit',", "credentials: 'same-origin',")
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
      res.writeHead(200, baseHeaders);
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
