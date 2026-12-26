'use strict';

const STORAGE_CONFIG_KEY = 'steps_pwa_config_v1';
const STORAGE_SNAPSHOT_KEY = 'steps_pwa_snapshot_v2';
const STORAGE_QUEUE_KEY = 'steps_pwa_queue_v2';
const STORAGE_DAY_MODE_KEY = 'steps_pwa_day_mode_v1';

const MIN_TOKEN_LENGTH = 32;
const AUTO_REFRESH_MS = 60000;
const REQUEST_TIMEOUT_MS = 20000;
const UNDO_WINDOW_MS = 6000;
const DAY_CONFIRM_MS = 2600;
const TIMEZONE = 'Europe/Bratislava';

const DAYS_SK = ['', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota', 'Nedeľa'];
const DAYS_SHORT_SK = ['', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

const DEFAULT_ENABLED_MODULES = [
  'steps',
  'weight',
  'sleep',
  'training',
  'kcal',
  'retention_flags',
  'navel_cm'
];

const DEFAULT_WORKOUT_LABELS = ['Full Body A', 'Full Body B', 'Full Body C'];

const MODULE_REGISTRY = {
  steps: { id: 'steps', label: 'Kroky', dailyCore: true },
  weight: { id: 'weight', label: 'Hmotnosť', dailyCore: true },
  sleep: { id: 'sleep', label: 'Spánok', dailyCore: true },
  training: { id: 'training', label: 'Aktivita', dailyCore: true },
  kcal: { id: 'kcal', label: 'Kalórie', dailyCore: true },
  retention_flags: { id: 'retention_flags', label: 'Príznaky retencie', dailyCore: false },
  navel_cm: { id: 'navel_cm', label: 'Obvod pupka', dailyCore: false },
  protein_g: { id: 'protein_g', label: 'Bielkoviny', dailyCore: false },
  resting_hr: { id: 'resting_hr', label: 'Pokojový tep', dailyCore: false },
  menstruation: { id: 'menstruation', label: 'Cyklus', dailyCore: false }
};

class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
  }
}

class PermanentApiError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'PermanentApiError';
    this.code = code || 'BAD_REQUEST';
  }
}

const state = {
  config: null,
  clientLabel: '',
  coachTone: 'vecny',
  goalType: 'rekompozicia',
  plannedWorkoutsPerWeek: 3,
  trainingSplit: 'Full Body',
  workoutLabels: DEFAULT_WORKOUT_LABELS.slice(),
  goal: 10000,
  maxSteps: 100000,
  goals: { steps: 10000, kcal: null, proteinG: null },
  enabledModules: DEFAULT_ENABLED_MODULES.slice(),
  todayKey: null,
  yesterdayKey: null,
  recentKeys: [],
  activeKey: null,
  activeTab: 'steps',
  dayMode: 'simple',
  serverDays: {},
  defaults: {
    weight: null,
    sleepDuration: '8:00',
    sleepDurationMin: 480,
    sleepQuality: null,
    restingHr: null,
    kcal: null,
    proteinG: null,
    navelCm: null,
    navelLastDate: null
  },
  queue: [],
  inFlightOpId: null,
  processing: false,
  retryTimer: null,
  retryAttempt: 0,
  hasSnapshot: false,
  lastLoadedAt: 0,
  syncText: 'Načítavam…',
  syncKind: 'idle',
  daySaveFlashText: '',
  daySaveFlashTimer: null,
  editorField: null,
  editorTriggerEl: null,
  modalMode: null,
  reportPeriodDays: 14,
  reportLoading: false,
  reportData: null,
  overlayStack: [],
  ignoringPopState: false,
  lastWeightBurstAt: 0
};

const el = {
  setupView: document.getElementById('setupView'),
  setupForm: document.getElementById('setupForm'),
  apiUrlInput: document.getElementById('apiUrlInput'),
  tokenInput: document.getElementById('tokenInput'),
  setupError: document.getElementById('setupError'),
  setupSaveBtn: document.getElementById('setupSaveBtn'),
  setupCancelBtn: document.getElementById('setupCancelBtn'),
  setupClearBtn: document.getElementById('setupClearBtn'),

  appScroll: document.getElementById('appScroll'),
  appView: document.getElementById('appView'),
  statusDot: document.getElementById('statusDot'),
  statusText: document.getElementById('statusText'),
  clientLabel: document.getElementById('clientLabel'),
  reportBtn: document.getElementById('reportBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  refreshBtn: document.getElementById('refreshBtn'),

  dateSegmented: document.getElementById('dateSegmented'),
  tabToday: document.getElementById('tabToday'),
  tabYesterday: document.getElementById('tabYesterday'),
  yesterdayDot: document.getElementById('yesterdayDot'),
  tabOther: document.getElementById('tabOther'),

  missingBanner: document.getElementById('missingBanner'),
  missingBannerText: document.getElementById('missingBannerText'),

  panelSteps: document.getElementById('panelSteps'),
  dateLabel: document.getElementById('dateLabel'),
  stepCountBtn: document.getElementById('stepCountBtn'),
  stepCount: document.getElementById('stepCount'),
  progressFill: document.getElementById('progressFill'),
  progressStatus: document.getElementById('progressStatus'),
  progressPct: document.getElementById('progressPct'),
  recentGrid: document.getElementById('recentGrid'),
  chartGoalLabel: document.getElementById('chartGoalLabel'),
  stepButtons: Array.from(document.querySelectorAll('.step-btn')),

  panelDay: document.getElementById('panelDay'),
  dayStripGrid: document.getElementById('dayStripGrid'),
  modeSimpleBtn: document.getElementById('modeSimpleBtn'),
  modeDetailedBtn: document.getElementById('modeDetailedBtn'),
  daySimpleView: document.getElementById('daySimpleView'),
  daySimpleGrid: document.getElementById('daySimpleGrid'),
  dayDetailedView: document.getElementById('dayDetailedView'),

  simpleCards: Array.from(document.querySelectorAll('.simple-metric-card')),
  simpleWeightCard: document.getElementById('simpleWeightCard'),
  simpleWeightHint: document.getElementById('simpleWeightHint'),
  simpleWeightValue: document.getElementById('simpleWeightValue'),
  simpleKcalCard: document.getElementById('simpleKcalCard'),
  simpleKcalHint: document.getElementById('simpleKcalHint'),
  simpleKcalValue: document.getElementById('simpleKcalValue'),
  simpleSleepCard: document.getElementById('simpleSleepCard'),
  simpleSleepHint: document.getElementById('simpleSleepHint'),
  simpleSleepValue: document.getElementById('simpleSleepValue'),
  simpleQualityCard: document.getElementById('simpleQualityCard'),
  simpleQualityHint: document.getElementById('simpleQualityHint'),
  simpleQualityValue: document.getElementById('simpleQualityValue'),
  simpleProteinCard: document.getElementById('simpleProteinCard'),
  simpleProteinHint: document.getElementById('simpleProteinHint'),
  simpleProteinValue: document.getElementById('simpleProteinValue'),
  simpleHrCard: document.getElementById('simpleHrCard'),
  simpleHrHint: document.getElementById('simpleHrHint'),
  simpleHrValue: document.getElementById('simpleHrValue'),
  simpleNavelCard: document.getElementById('simpleNavelCard'),
  simpleNavelHint: document.getElementById('simpleNavelHint'),
  simpleNavelValue: document.getElementById('simpleNavelValue'),

  weightHint: document.getElementById('weightHint'),
  weightValueBtn: document.getElementById('weightValueBtn'),
  weightValue: document.getElementById('weightValue'),
  kcalHint: document.getElementById('kcalHint'),
  kcalValueBtn: document.getElementById('kcalValueBtn'),
  kcalValue: document.getElementById('kcalValue'),
  sleepHint: document.getElementById('sleepHint'),
  sleepValueBtn: document.getElementById('sleepValueBtn'),
  sleepValue: document.getElementById('sleepValue'),
  qualityHint: document.getElementById('qualityHint'),
  ratingBtns: Array.from(document.querySelectorAll('.rating-btn')),
  proteinHint: document.getElementById('proteinHint'),
  proteinValueBtn: document.getElementById('proteinValueBtn'),
  proteinValue: document.getElementById('proteinValue'),
  hrHint: document.getElementById('hrHint'),
  hrValueBtn: document.getElementById('hrValueBtn'),
  hrValue: document.getElementById('hrValue'),
  navelHint: document.getElementById('navelHint'),
  navelValueBtn: document.getElementById('navelValueBtn'),
  navelValue: document.getElementById('navelValue'),

  retentionCard: document.getElementById('retentionCard'),
  retentionHint: document.getElementById('retentionHint'),
  retentionRow: document.getElementById('retentionRow'),
  flagBtns: Array.from(document.querySelectorAll('.flag-chip')),

  dayDateLabel: document.getElementById('dayDateLabel'),
  activityBtns: Array.from(document.querySelectorAll('#activityRow .seg-btn')),
  workoutRow: document.getElementById('workoutRow'),

  panelTraining: document.getElementById('panelTraining'),

  daySaveStatus: document.getElementById('daySaveStatus'),
  daySaveDot: document.getElementById('daySaveDot'),
  daySaveText: document.getElementById('daySaveText'),

  simpleEditorBackdrop: document.getElementById('simpleEditorBackdrop'),
  simpleEditorSheet: document.getElementById('simpleEditorSheet'),
  editorTitle: document.getElementById('editorTitle'),
  editorHint: document.getElementById('editorHint'),
  editorValueBtn: document.getElementById('editorValueBtn'),
  editorValue: document.getElementById('editorValue'),
  editorUnit: document.getElementById('editorUnit'),
  editorControls: document.getElementById('editorControls'),
  editorDoneBtn: document.getElementById('editorDoneBtn'),

  bottomNav: document.getElementById('bottomNav'),
  bottomNavInner: document.getElementById('bottomNavInner'),
  navSteps: document.getElementById('navSteps'),
  navDay: document.getElementById('navDay'),
  navDayDot: document.getElementById('navDayDot'),
  navTraining: document.getElementById('navTraining'),

  reportModalBackdrop: document.getElementById('reportModalBackdrop'),
  reportCloseBtn: document.getElementById('reportCloseBtn'),
  reportPeriod14Btn: document.getElementById('reportPeriod14Btn'),
  reportPeriod30Btn: document.getElementById('reportPeriod30Btn'),
  reportLoadBtn: document.getElementById('reportLoadBtn'),
  reportMeta: document.getElementById('reportMeta'),
  reportSummary: document.getElementById('reportSummary'),
  reportNote: document.getElementById('reportNote'),
  reportActions: document.getElementById('reportActions'),
  reportDownloadBtn: document.getElementById('reportDownloadBtn'),
  reportDownloadHint: document.getElementById('reportDownloadHint'),

  modalBackdrop: document.getElementById('modalBackdrop'),
  modalTitle: document.getElementById('modalTitle'),
  modalForm: document.getElementById('modalForm'),
  modalInput: document.getElementById('modalInput'),
  modalHint: document.getElementById('modalHint'),
  modalClearBtn: document.getElementById('modalClearBtn'),
  modalCancelBtn: document.getElementById('modalCancelBtn'),
  modalConfirmBtn: document.getElementById('modalConfirmBtn'),

  toast: document.getElementById('toast'),
  toastText: document.getElementById('toastText'),
  toastUndoBtn: document.getElementById('toastUndoBtn'),
  celebrationLayer: document.getElementById('celebrationLayer'),
  heroCard: document.querySelector('.hero-card')
};

let toastTimer = null;
let lastUndo = null;

function vibrate(pattern) {
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch (_) {}
}

function genOpId() {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function formatNum(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
}

function formatCompact(n) {
  if (n <= 0) return '0';
  if (n >= 1000) {
    return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  }
  return String(n);
}

function formatWeight(val) {
  if (val === null || val === undefined || !isFinite(val)) return '—';
  return Number(val).toFixed(1).replace('.', ',');
}

function formatSignedDecimal(val, unit) {
  if (val === null || val === undefined || !isFinite(val)) return '—';
  const num = Number(val);
  const abs = Math.abs(num).toFixed(1).replace('.', ',');
  const sign = num > 0 ? '+' : (num < 0 ? '−' : '');
  return sign + abs + (unit ? ' ' + unit : '');
}

function normalizeEnabledModules(list) {
  if (!Array.isArray(list)) return DEFAULT_ENABLED_MODULES.slice();
  const valid = [];
  for (let i = 0; i < list.length; i++) {
    const id = typeof list[i] === 'string' ? list[i].trim() : '';
    if (id && Object.prototype.hasOwnProperty.call(MODULE_REGISTRY, id) && valid.indexOf(id) === -1) {
      valid.push(id);
    }
  }
  return valid.length > 0 ? valid : DEFAULT_ENABLED_MODULES.slice();
}

function normalizeWorkoutLabels(raw) {
  let arr = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    arr = raw.split(',');
  }
  const clean = [];
  for (let i = 0; i < arr.length; i++) {
    const val = typeof arr[i] === 'string' ? arr[i].trim().slice(0, 60) : '';
    if (val && clean.indexOf(val) === -1) {
      clean.push(val);
    }
  }
  return clean.length > 0 ? clean : DEFAULT_WORKOUT_LABELS.slice();
}

function getWorkoutLabels() {
  return normalizeWorkoutLabels(state.workoutLabels);
}

function normalizePlannedWorkouts(raw) {
  const num = toFiniteOrNull(raw);
  if (num === null) return 3;
  return Math.max(0, Math.min(14, Math.round(num)));
}

function isModuleEnabled(id) {
  if (!Array.isArray(state.enabledModules)) {
    return DEFAULT_ENABLED_MODULES.indexOf(id) !== -1;
  }
  return state.enabledModules.indexOf(id) !== -1;
}

function toFiniteOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return isFinite(num) ? num : null;
}

function normalizeDefaults(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let sleepDuration = typeof src.sleepDuration === 'string' && src.sleepDuration.trim() ? src.sleepDuration.trim() : null;
  let sleepDurationMin = toFiniteOrNull(src.sleepDurationMin);
  if (sleepDurationMin !== null) {
    sleepDurationMin = Math.max(0, Math.min(23 * 60 + 59, Math.round(sleepDurationMin)));
    if (!sleepDuration) sleepDuration = minutesToSleep(sleepDurationMin);
  } else if (sleepDuration) {
    sleepDurationMin = sleepToMinutes(sleepDuration);
  }
  if (!sleepDuration) {
    sleepDuration = '8:00';
    sleepDurationMin = 480;
  }
  return {
    weight: toFiniteOrNull(src.weight),
    sleepDuration: sleepDuration,
    sleepDurationMin: sleepDurationMin,
    sleepQuality: toFiniteOrNull(src.sleepQuality),
    restingHr: toFiniteOrNull(src.restingHr),
    kcal: toFiniteOrNull(src.kcal),
    proteinG: toFiniteOrNull(src.proteinG),
    navelCm: toFiniteOrNull(src.navelCm),
    navelLastDate: typeof src.navelLastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.navelLastDate.trim())
      ? src.navelLastDate.trim()
      : null
  };
}

function syncSleepFields(dayObj) {
  if (!dayObj) return dayObj;
  const hasStr = typeof dayObj.sleepDuration === 'string' && dayObj.sleepDuration.trim() !== '';
  const rawMin = toFiniteOrNull(dayObj.sleepDurationMin);
  if (hasStr) {
    const parsedMin = sleepToMinutes(dayObj.sleepDuration);
    if (parsedMin !== null) {
      dayObj.sleepDuration = minutesToSleep(parsedMin);
      dayObj.sleepDurationMin = parsedMin;
    } else if (rawMin !== null) {
      dayObj.sleepDurationMin = Math.max(0, Math.min(23 * 60 + 59, Math.round(rawMin)));
      dayObj.sleepDuration = minutesToSleep(dayObj.sleepDurationMin);
    }
  } else if (rawMin !== null) {
    dayObj.sleepDurationMin = Math.max(0, Math.min(23 * 60 + 59, Math.round(rawMin)));
    dayObj.sleepDuration = minutesToSleep(dayObj.sleepDurationMin);
  } else {
    dayObj.sleepDuration = null;
    dayObj.sleepDurationMin = null;
  }
  return dayObj;
}

function normalizeDayObject(raw, key, todayKey) {
  const k = key || (raw && raw.key);
  const empty = makeEmptyDay(k, todayKey || getLocalTodayKey());
  if (!raw || typeof raw !== 'object') return empty;
  const out = Object.assign({}, empty, raw, {
    key: k,
    label: formatDisplayDate(k),
    shortDate: formatShortDate(k),
    dayNum: parseInt(k.split('-')[2], 10),
    dayShort: DAYS_SHORT_SK[getIsoWeekday(k)],
    isToday: k === (todayKey || getLocalTodayKey()),
    isYesterday: k === shiftDateKey(todayKey || getLocalTodayKey(), -1),
    steps: toFiniteOrNull(raw.steps) || 0,
    weight: toFiniteOrNull(raw.weight),
    sleepQuality: toFiniteOrNull(raw.sleepQuality),
    restingHr: toFiniteOrNull(raw.restingHr),
    kcal: toFiniteOrNull(raw.kcal),
    proteinG: toFiniteOrNull(raw.proteinG),
    navelCm: toFiniteOrNull(raw.navelCm),
    highSaltCarbs: Boolean(raw.highSaltCarbs),
    alcohol: Boolean(raw.alcohol),
    menstruation: Boolean(raw.menstruation)
  });
  return syncSleepFields(out);
}

function getLocalTodayKey() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch (_) {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
}

function shiftDateKey(dateKey, offsetDays) {
  const p = dateKey.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + offsetDays, 12, 0, 0));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

function getIsoWeekday(dateKey) {
  const p = dateKey.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
  const jsDay = d.getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

function formatDisplayDate(dateKey) {
  const p = dateKey.split('-').map(Number);
  return DAYS_SK[getIsoWeekday(dateKey)] + ', ' + p[2] + '. ' + p[1] + '. ' + p[0];
}

function formatShortDate(dateKey) {
  const p = dateKey.split('-').map(Number);
  return p[2] + '. ' + p[1] + '.';
}

function defaultWorkoutForDate(dateKey) {
  const labels = getWorkoutLabels();
  const wd = getIsoWeekday(dateKey);
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return (wd === 6 || wd === 7) ? labels[1] : labels[0];
  if (wd === 3) return labels[0];
  if (wd === 6) return labels[1 % labels.length];
  if (wd === 7) return labels[2 % labels.length];
  return labels[0];
}

function makeEmptyDay(key, todayKey) {
  const p = key.split('-').map(Number);
  return {
    key: key,
    label: formatDisplayDate(key),
    shortDate: formatShortDate(key),
    dayNum: p[2],
    dayShort: DAYS_SHORT_SK[getIsoWeekday(key)],
    isToday: key === todayKey,
    isYesterday: key === shiftDateKey(todayKey, -1),
    row: null,
    exists: false,
    steps: 0,
    weight: null,
    sleepDuration: null,
    sleepDurationMin: null,
    sleepQuality: null,
    restingHr: null,
    training: false,
    activity: null,
    workoutLabel: null,
    kcal: null,
    proteinG: null,
    navelCm: null,
    highSaltCarbs: false,
    alcohol: false,
    menstruation: false
  };
}

function minutesToSleep(mins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return h + ':' + String(m).padStart(2, '0');
}

function sleepToMinutes(str) {
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  if (h < 0 || h > 23) return null;
  return h * 60 + mins;
}

function getMissingFields(day) {
  if (!day) return [];
  const missing = [];
  if (isModuleEnabled('steps') && (!day.steps || day.steps <= 0)) missing.push('kroky');
  if (isModuleEnabled('weight') && (day.weight === null || day.weight === undefined)) missing.push('váha');
  if (isModuleEnabled('sleep')) {
    if (!day.sleepDuration) missing.push('spánok');
    if (day.sleepQuality === null || day.sleepQuality === undefined) missing.push('kvalita');
  }
  if (isModuleEnabled('training') && !day.activity) missing.push('aktivita');
  if (isModuleEnabled('kcal') && (day.kcal === null || day.kcal === undefined)) missing.push('kalórie');
  return missing;
}

function showToast(msg, undoInfo) {
  el.toastText.textContent = msg;
  if (undoInfo) {
    lastUndo = undoInfo;
    el.toastUndoBtn.hidden = false;
  } else {
    lastUndo = null;
    el.toastUndoBtn.hidden = true;
  }
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.remove('show');
    lastUndo = null;
  }, undoInfo ? UNDO_WINDOW_MS : 2400);
}

function flashDaySaved(msg) {
  state.daySaveFlashText = msg || 'Zmena uložená';
  clearTimeout(state.daySaveFlashTimer);
  state.daySaveFlashTimer = setTimeout(() => {
    state.daySaveFlashText = '';
    renderDaySaveStatus();
  }, DAY_CONFIRM_MS);
}

function normalizeApiUrl(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return null;
    if (u.hostname !== 'script.google.com') return null;
    if (!u.pathname.startsWith('/macros/s/') || !u.pathname.endsWith('/exec')) return null;
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch (_) {
    return null;
  }
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const apiUrl = normalizeApiUrl(parsed && parsed.apiUrl);
    const token = parsed && typeof parsed.token === 'string' ? parsed.token.trim() : '';
    if (!apiUrl || token.length < MIN_TOKEN_LENGTH) return null;
    return { apiUrl: apiUrl, token: token };
  } catch (_) {
    return null;
  }
}

function saveConfig(cfg) {
  localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify({
    apiUrl: cfg.apiUrl,
    token: cfg.token
  }));
}

function loadDayMode() {
  try {
    const raw = localStorage.getItem(STORAGE_DAY_MODE_KEY);
    return raw === 'detailed' ? 'detailed' : 'simple';
  } catch (_) {
    return 'simple';
  }
}

function saveDayMode(mode) {
  try {
    localStorage.setItem(STORAGE_DAY_MODE_KEY, mode === 'detailed' ? 'detailed' : 'simple');
  } catch (_) {}
}

function loadQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_QUEUE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(op => op && op.opId && op.action && op.dateKey) : [];
  } catch (_) {
    return [];
  }
}

function saveQueue() {
  try {
    localStorage.setItem(STORAGE_QUEUE_KEY, JSON.stringify(state.queue));
  } catch (_) {}
}

function loadSnapshot() {
  try {
    const raw = localStorage.getItem(STORAGE_SNAPSHOT_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (!snap || !snap.days || !snap.todayKey) return null;
    return snap;
  } catch (_) {
    return null;
  }
}

function saveSnapshot() {
  try {
    localStorage.setItem(STORAGE_SNAPSHOT_KEY, JSON.stringify({
      clientLabel: state.clientLabel,
      coachTone: state.coachTone,
      goalType: state.goalType,
      plannedWorkoutsPerWeek: state.plannedWorkoutsPerWeek,
      trainingSplit: state.trainingSplit,
      workoutLabels: state.workoutLabels,
      goal: state.goal,
      maxSteps: state.maxSteps,
      goals: state.goals,
      enabledModules: state.enabledModules,
      todayKey: state.todayKey,
      yesterdayKey: state.yesterdayKey,
      recentKeys: state.recentKeys,
      days: state.serverDays,
      defaults: state.defaults,
      savedAt: state.lastLoadedAt
    }));
  } catch (_) {}
}

function clearConfig() {
  localStorage.removeItem(STORAGE_CONFIG_KEY);
  state.config = null;
  state.reportData = null;
  el.apiUrlInput.value = '';
  el.tokenInput.value = '';
  if (window.KrokyTraining && typeof window.KrokyTraining.onConfigCleared === 'function') {
    window.KrokyTraining.onConfigCleared();
  }
}

function rebuildDateWindow(serverTodayKey) {
  const localToday = getLocalTodayKey();
  const baseToday = serverTodayKey && serverTodayKey >= localToday ? serverTodayKey : localToday;
  state.todayKey = baseToday;
  state.yesterdayKey = shiftDateKey(baseToday, -1);
  state.recentKeys = [];
  for (let i = -6; i <= 0; i++) {
    const k = shiftDateKey(baseToday, i);
    state.recentKeys.push(k);
    if (!state.serverDays[k]) {
      state.serverDays[k] = makeEmptyDay(k, baseToday);
    } else {
      state.serverDays[k] = normalizeDayObject(state.serverDays[k], k, baseToday);
    }
  }
  if (!state.activeKey || state.recentKeys.indexOf(state.activeKey) === -1) {
    state.activeKey = baseToday;
  }
}

function getEffectiveDay(dateKey) {
  const base = state.serverDays[dateKey]
    ? Object.assign({}, state.serverDays[dateKey])
    : makeEmptyDay(dateKey, state.todayKey || getLocalTodayKey());

  for (let i = 0; i < state.queue.length; i++) {
    const op = state.queue[i];
    if (op.dateKey !== dateKey) continue;
    if (op.action === 'add') {
      base.steps = Math.max(0, Math.min(state.maxSteps, (base.steps || 0) + op.delta));
      base.exists = true;
    } else if (op.action === 'set') {
      base.steps = Math.max(0, Math.min(state.maxSteps, op.steps));
      base.exists = true;
    } else if (op.action === 'setDay' && op.day) {
      Object.assign(base, op.day);
      if (Object.prototype.hasOwnProperty.call(op.day, 'sleepDuration') || Object.prototype.hasOwnProperty.call(op.day, 'sleepDurationMin')) {
        if (op.day.sleepDuration === null && (op.day.sleepDurationMin === null || op.day.sleepDurationMin === undefined)) {
          base.sleepDuration = null;
          base.sleepDurationMin = null;
        } else if (op.day.sleepDuration && !Object.prototype.hasOwnProperty.call(op.day, 'sleepDurationMin')) {
          const parsedMin = sleepToMinutes(op.day.sleepDuration);
          base.sleepDuration = parsedMin !== null ? minutesToSleep(parsedMin) : op.day.sleepDuration;
          base.sleepDurationMin = parsedMin;
        } else if (Object.prototype.hasOwnProperty.call(op.day, 'sleepDurationMin') && !Object.prototype.hasOwnProperty.call(op.day, 'sleepDuration')) {
          const m = toFiniteOrNull(op.day.sleepDurationMin);
          base.sleepDurationMin = m;
          base.sleepDuration = m !== null ? minutesToSleep(m) : null;
        } else {
          syncSleepFields(base);
        }
      }
      base.highSaltCarbs = Boolean(base.highSaltCarbs);
      base.alcohol = Boolean(base.alcohol);
      base.menstruation = Boolean(base.menstruation);
      base.exists = true;
    } else if (op.action === 'saveTraining') {
      base.training = true;
      base.activity = 'Silový trening';
      if (op.session && typeof op.session.workoutLabel === 'string' && op.session.workoutLabel.trim()) {
        base.workoutLabel = op.session.workoutLabel.trim();
      }
      base.exists = true;
    }
  }
  return base;
}

function getPreviousValue(field) {
  if (!state.activeKey) return state.defaults[field] ?? null;
  const idx = state.recentKeys.indexOf(state.activeKey);
  if (idx > 0) {
    for (let i = idx - 1; i >= 0; i--) {
      const d = getEffectiveDay(state.recentKeys[i]);
      if (d[field] !== null && d[field] !== undefined && d[field] !== '') {
        return d[field];
      }
    }
  }
  return state.defaults[field] ?? null;
}

function getNavelLastDate() {
  for (let i = state.recentKeys.length - 1; i >= 0; i--) {
    const k = state.recentKeys[i];
    const d = getEffectiveDay(k);
    if (d.navelCm !== null && d.navelCm !== undefined && isFinite(d.navelCm)) {
      return k;
    }
  }
  return state.defaults.navelLastDate || null;
}

// Hľadá poslednú zaznamenanú váhu striktne PRED zadaným dňom (bez fallbacku na dnešný default)
function getPreviousWeightBefore(dateKey) {
  if (!dateKey) return null;
  const idx = state.recentKeys.indexOf(dateKey);
  if (idx > 0) {
    for (let i = idx - 1; i >= 0; i--) {
      const d = getEffectiveDay(state.recentKeys[i]);
      if (d.weight !== null && d.weight !== undefined && isFinite(d.weight)) {
        return d.weight;
      }
    }
  }
  return null;
}

function showSetup(errorMessage, canCancel) {
  closeReportModal(false);
  closeSimpleEditor(false);
  closeModal(false);
  el.appView.hidden = true;
  el.bottomNav.hidden = true;
  el.setupView.hidden = false;
  document.body.classList.add('setup-open');

  el.apiUrlInput.value = state.config ? state.config.apiUrl : el.apiUrlInput.value;
  el.tokenInput.value = '';

  const hasSaved = Boolean(state.config);
  el.setupCancelBtn.hidden = !(canCancel && hasSaved);
  el.setupClearBtn.hidden = !hasSaved;

  if (errorMessage) {
    el.setupError.textContent = errorMessage;
    el.setupError.hidden = false;
  } else {
    el.setupError.hidden = true;
    el.setupError.textContent = '';
  }
}

function showApp() {
  el.setupView.hidden = true;
  el.appView.hidden = false;
  el.bottomNav.hidden = false;
  document.body.classList.remove('setup-open');
}

function setSync(text, kind) {
  state.syncText = text;
  state.syncKind = kind;
  el.statusText.textContent = text;
  el.statusDot.className = 'dot ' + (kind === 'idle' ? '' : kind);
}

function updateSyncIndicator() {
  if (state.queue.length > 0) {
    if (!navigator.onLine) {
      setSync('Offline · ' + state.queue.length + ' čaká', 'saving');
    } else if (state.processing) {
      setSync('Ukladám (' + state.queue.length + ')…', 'saving');
    } else {
      setSync('Čaká na signál (' + state.queue.length + ')', 'saving');
    }
    return;
  }
  if (!navigator.onLine) {
    setSync('Offline režim', 'saving');
    return;
  }
  if (state.syncKind === 'error') return;
  if (state.hasSnapshot) {
    setSync('Uložené', 'ok');
  }
}

// Jednotný spodný pás na obrazovke Deň: zobrazuje sa len ako zhodný stav pri synchronizácii/chybe
// alebo ako krátke potvrdenie hneď po zmene (nikdy nekonkuruje hornému indikátoru).
function renderDaySaveStatus() {
  if (state.activeTab !== 'day') return;

  if (state.queue.length > 0 || !navigator.onLine || state.syncKind === 'error') {
    el.daySaveStatus.hidden = false;
    el.daySaveText.textContent = state.syncText;
    const isErr = state.syncKind === 'error';
    el.daySaveDot.className = 'dot ' + (isErr ? 'error' : 'saving');
    el.daySaveStatus.className = 'day-save-status ' + (isErr ? 'is-error' : 'is-saving');
    return;
  }

  if (state.daySaveFlashText) {
    el.daySaveStatus.hidden = false;
    el.daySaveText.textContent = state.daySaveFlashText;
    el.daySaveDot.className = 'dot ok';
    el.daySaveStatus.className = 'day-save-status is-confirmed';
    return;
  }

  el.daySaveStatus.hidden = true;
}

function applyModuleVisibility() {
  document.querySelectorAll('[data-module]').forEach(node => {
    const mod = node.getAttribute('data-module');
    if (!mod) return;
    node.hidden = !isModuleEnabled(mod);
  });

  if (el.retentionCard) {
    const anyFlagVisible = isModuleEnabled('retention_flags') || isModuleEnabled('menstruation');
    el.retentionCard.hidden = !anyFlagVisible;
  }

  if (el.retentionRow) {
    const visibleFlags = el.flagBtns.filter(btn => !btn.hidden).length;
    el.retentionRow.classList.toggle('is-cols-2', visibleFlags === 2);
    el.retentionRow.classList.toggle('is-cols-1', visibleFlags === 1);
  }

  const visibleSimpleCards = el.simpleCards.filter(card => !card.hidden);
  visibleSimpleCards.forEach((card, idx) => {
    card.classList.toggle('is-wide', visibleSimpleCards.length % 2 === 1 && idx === visibleSimpleCards.length - 1);
  });
}

function render() {
  if (!state.activeKey) return;

  applyModuleVisibility();

  if (el.clientLabel) {
    if (state.clientLabel) {
      el.clientLabel.textContent = state.clientLabel;
      el.clientLabel.hidden = false;
    } else {
      el.clientLabel.textContent = '';
      el.clientLabel.hidden = true;
    }
  }

  const stepsEnabled = isModuleEnabled('steps');
  const trainingEnabled = isModuleEnabled('training');
  if (!stepsEnabled && state.activeTab === 'steps') {
    state.activeTab = 'day';
  }
  if (!trainingEnabled && state.activeTab === 'training') {
    state.activeTab = 'day';
  }

  const visibleNavCount = (stepsEnabled ? 1 : 0) + 1 + (trainingEnabled ? 1 : 0);
  if (el.bottomNavInner) {
    el.bottomNavInner.classList.remove('is-cols-1', 'is-cols-2', 'is-cols-3', 'is-single');
    el.bottomNavInner.classList.add('is-cols-' + visibleNavCount);
  }

  const isSteps = stepsEnabled && state.activeTab === 'steps';
  const isTraining = trainingEnabled && state.activeTab === 'training';
  const isDay = !isSteps && !isTraining;

  el.panelSteps.hidden = !isSteps;
  el.panelDay.hidden = !isDay;
  if (el.panelTraining) el.panelTraining.hidden = !isTraining;

  el.navSteps.classList.toggle('active', isSteps);
  el.navDay.classList.toggle('active', isDay);
  if (el.navTraining) el.navTraining.classList.toggle('active', isTraining);

  if (isSteps) el.navSteps.setAttribute('aria-current', 'page');
  else el.navSteps.removeAttribute('aria-current');

  if (isDay) el.navDay.setAttribute('aria-current', 'page');
  else el.navDay.removeAttribute('aria-current');

  if (el.navTraining) {
    if (isTraining) el.navTraining.setAttribute('aria-current', 'page');
    else el.navTraining.removeAttribute('aria-current');
  }

  const isToday = state.activeKey === state.todayKey;
  const isYesterday = state.activeKey === state.yesterdayKey;
  const isOther = !isToday && !isYesterday;

  el.tabToday.classList.toggle('active', isToday);
  el.tabToday.setAttribute('aria-pressed', isToday ? 'true' : 'false');
  el.tabYesterday.classList.toggle('active', isYesterday);
  el.tabYesterday.setAttribute('aria-pressed', isYesterday ? 'true' : 'false');
  el.dateSegmented.classList.toggle('has-other', isOther);
  el.tabOther.hidden = !isOther;

  const activeDay = getEffectiveDay(state.activeKey);
  if (isOther) {
    el.tabOther.classList.add('active');
    el.tabOther.setAttribute('aria-pressed', 'true');
    el.tabOther.textContent = activeDay.dayShort + ' ' + activeDay.shortDate;
  } else {
    el.tabOther.setAttribute('aria-pressed', 'false');
  }

  const yesterdayDay = state.yesterdayKey ? getEffectiveDay(state.yesterdayKey) : null;
  const yMissing = yesterdayDay ? getMissingFields(yesterdayDay) : [];
  const hasYesterdayMissing = yMissing.length > 0;
  el.yesterdayDot.hidden = !hasYesterdayMissing;
  el.navDayDot.hidden = !hasYesterdayMissing;

  if (isSteps && hasYesterdayMissing && (isToday || (isYesterday && yMissing.some(f => f !== 'kroky')))) {
    el.missingBanner.hidden = false;
    el.missingBannerText.textContent = 'Včera chýba: ' + yMissing.join(', ');
  } else {
    el.missingBanner.hidden = true;
  }

  updateSyncIndicator();

  if (isSteps) {
    renderStepsPanel(activeDay);
  } else if (isDay) {
    renderDayPanel(activeDay);
  }

  if (state.editorField && !el.simpleEditorSheet.hidden) {
    renderSimpleEditorContent(activeDay);
  }
}

function renderStepsPanel(day) {
  el.dateLabel.textContent = day.label;
  el.stepCount.textContent = formatNum(day.steps);

  const pct = Math.round((day.steps / state.goal) * 100);
  const clampedPct = Math.min(100, Math.max(0, pct));
  const isDone = day.steps >= state.goal;

  el.progressFill.style.width = clampedPct + '%';
  el.progressFill.classList.toggle('done', isDone);
  el.progressPct.textContent = pct + ' %';

  if (isDone) {
    const extra = day.steps - state.goal;
    el.progressStatus.className = 'done-text';
    el.progressStatus.textContent = extra > 0
      ? 'Cieľ splnený (+' + formatNum(extra) + ')'
      : 'Cieľ splnený';
  } else {
    const missing = state.goal - day.steps;
    el.progressStatus.className = '';
    el.progressStatus.textContent = 'z cieľa ' + formatNum(state.goal) + ' · chýba ' + formatNum(missing);
  }

  const controlsReady = state.hasSnapshot;
  el.stepButtons.forEach(b => { b.disabled = !controlsReady; });
  el.stepCountBtn.disabled = !controlsReady;

  renderRecentChart();
}

function renderRecentChart() {
  el.recentGrid.innerHTML = '';
  const goalVal = Math.max(1, state.goal || 10000);
  if (el.chartGoalLabel) {
    el.chartGoalLabel.textContent = formatNum(goalVal);
  }
  if (!state.recentKeys.length) return;

  const items = state.recentKeys.map(k => getEffectiveDay(k));
  const maxSteps = Math.max(0, ...items.map(d => d.steps || 0));
  const hasBonus = maxSteps > goalVal;

  // Pás má 100px: spodný okraj stĺpcov je 4px.
  // Ak žiadny deň neprekročí 10k, zóna 0..10k využije 88px (linka na bottom: 92px).
  // Ak je aspoň jeden deň nad 10k, zóna 0..10k je 68px (linka na bottom: 72px) a nad ňou je 24px pre presah nad cieľ.
  const BASE_BOTTOM = 4;
  const GOAL_TRACK_H = hasBonus ? 68 : 88;
  const BONUS_MAX_H = hasBonus ? 24 : 0;
  const BONUS_SCALE_MAX = Math.max(Math.round(goalVal * 0.25), maxSteps - goalVal, 1);

  const valsRow = document.createElement('div');
  valsRow.className = 'recent-vals-row';
  valsRow.setAttribute('aria-hidden', 'true');

  const barsBand = document.createElement('div');
  barsBand.className = 'recent-bars-band';

  const goalLine = document.createElement('div');
  goalLine.className = 'chart-goal-line';
  goalLine.style.bottom = (BASE_BOTTOM + GOAL_TRACK_H) + 'px';
  goalLine.setAttribute('aria-hidden', 'true');
  barsBand.appendChild(goalLine);

  const daysRow = document.createElement('div');
  daysRow.className = 'recent-days-row';

  items.forEach(item => {
    const isSelected = item.key === state.activeKey;
    const isGoalMet = item.steps >= goalVal;

    const valEl = document.createElement('div');
    valEl.className = 'bar-val' + (isSelected ? ' selected' : '');
    valEl.textContent = formatCompact(item.steps);
    valsRow.appendChild(valEl);

    const slotBtn = document.createElement('button');
    slotBtn.type = 'button';
    slotBtn.className = 'bar-slot-btn' + (isSelected ? ' selected' : '');
    slotBtn.setAttribute('aria-label', item.label + ': ' + formatNum(item.steps) + ' krokov');
    slotBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

    const track = document.createElement('span');
    track.className = 'bar-track';
    track.style.bottom = BASE_BOTTOM + 'px';
    track.style.height = GOAL_TRACK_H + 'px';

    const fill = document.createElement('span');
    let fillCls = 'bar-fill';
    if (item.steps > 0) fillCls += ' has-steps';
    if (isGoalMet) fillCls += ' goal-met';
    fill.className = fillCls;
    fill.style.bottom = BASE_BOTTOM + 'px';

    let hPx = 0;
    if (item.steps > 0) {
      if (isGoalMet) {
        const extra = Math.max(0, item.steps - goalVal);
        const bonusPx = (hasBonus && extra > 0)
          ? Math.max(3, Math.min(BONUS_MAX_H, Math.round((extra / BONUS_SCALE_MAX) * BONUS_MAX_H)))
          : 0;
        hPx = GOAL_TRACK_H + bonusPx;
      } else {
        // 6 500 -> presne 65 % výšky pásma 0..10 000 (pod cieľom max 99 %)
        const ratioPct = Math.min(99, Math.round((item.steps / goalVal) * 100));
        hPx = Math.max(4, Math.round((ratioPct / 100) * GOAL_TRACK_H));
      }
    }
    fill.style.height = hPx + 'px';

    slotBtn.appendChild(track);
    slotBtn.appendChild(fill);
    slotBtn.addEventListener('click', () => {
      switchActiveDate(item.key);
      vibrate(8);
    });
    barsBand.appendChild(slotBtn);

    const dayBtn = document.createElement('button');
    dayBtn.type = 'button';
    dayBtn.className = 'bar-day-btn' + (item.isToday ? ' today' : '') + (isSelected ? ' selected' : '');
    dayBtn.textContent = item.dayShort;
    dayBtn.setAttribute('aria-label', 'Vybrať ' + item.label);
    dayBtn.addEventListener('click', () => {
      switchActiveDate(item.key);
      vibrate(8);
    });
    daysRow.appendChild(dayBtn);
  });

  el.recentGrid.appendChild(valsRow);
  el.recentGrid.appendChild(barsBand);
  el.recentGrid.appendChild(daysRow);
}

function renderWorkoutButtons(selectedLabel) {
  if (!el.workoutRow) return;
  const labels = getWorkoutLabels().slice();
  if (selectedLabel && labels.indexOf(selectedLabel) === -1) {
    labels.push(selectedLabel);
  }
  el.workoutRow.textContent = '';
  labels.forEach(wLabel => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip-btn' + (selectedLabel === wLabel ? ' active' : '');
    btn.setAttribute('data-workout', wLabel);
    btn.setAttribute('aria-pressed', selectedLabel === wLabel ? 'true' : 'false');
    btn.disabled = !state.hasSnapshot;
    btn.textContent = wLabel;
    btn.addEventListener('click', () => {
      if (!state.hasSnapshot) return;
      vibrate(8);
      applyDayPatch(
        { activity: 'Silový trening', training: true, workoutLabel: wLabel },
        'Tréning: ' + wLabel,
        'Uložené · tréning'
      );
    });
    el.workoutRow.appendChild(btn);
  });
}

function renderDayPanel(activeDay) {
  const day = activeDay || getEffectiveDay(state.activeKey);
  const isSimple = state.dayMode === 'simple';

  el.modeSimpleBtn.classList.toggle('active', isSimple);
  el.modeSimpleBtn.setAttribute('aria-pressed', isSimple ? 'true' : 'false');
  el.modeDetailedBtn.classList.toggle('active', !isSimple);
  el.modeDetailedBtn.setAttribute('aria-pressed', !isSimple ? 'true' : 'false');

  el.daySimpleView.hidden = !isSimple;
  el.dayDetailedView.hidden = isSimple;

  // 7-dňový výber dňa v týždni
  el.dayStripGrid.innerHTML = '';
  state.recentKeys.forEach(k => {
    const d = getEffectiveDay(k);
    const missing = getMissingFields(d);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'strip-btn' + (k === state.activeKey ? ' active' : '');
    btn.setAttribute('aria-label', d.label + (missing.length === 0 ? ', kompletné' : ', chýba: ' + missing.join(', ')));
    btn.setAttribute('aria-pressed', k === state.activeKey ? 'true' : 'false');

    const daySpan = document.createElement('span');
    daySpan.className = 'strip-day';
    daySpan.textContent = d.dayShort;

    const numSpan = document.createElement('span');
    numSpan.className = 'strip-num';
    numSpan.textContent = String(d.dayNum);

    const dotSpan = document.createElement('span');
    dotSpan.className = 'strip-dot ' + (missing.length === 0 ? 'complete' : 'incomplete');
    dotSpan.setAttribute('aria-hidden', 'true');

    btn.appendChild(daySpan);
    btn.appendChild(numSpan);
    btn.appendChild(dotSpan);
    btn.addEventListener('click', () => {
      switchActiveDate(k);
      vibrate(8);
    });
    el.dayStripGrid.appendChild(btn);
  });

  // Hmotnosť
  const wPrev = getPreviousValue('weight');
  const wSaved = day.weight !== null && day.weight !== undefined;
  const wShown = wSaved ? day.weight : wPrev;
  const wIsSug = !wSaved && wPrev !== null;

  // Kalórie
  const kPrev = getPreviousValue('kcal');
  const kSaved = day.kcal !== null && day.kcal !== undefined;
  const kShown = kSaved ? day.kcal : kPrev;
  const kIsSug = !kSaved && kPrev !== null;
  const kGoal = toFiniteOrNull(state.goals && state.goals.kcal);

  // Spánok
  const sPrev = getPreviousValue('sleepDuration') || '8:00';
  const sSaved = Boolean(day.sleepDuration);
  const sShown = sSaved ? day.sleepDuration : sPrev;
  const sIsSug = !sSaved;

  // Kvalita spánku
  const qSaved = day.sleepQuality !== null && day.sleepQuality !== undefined;

  // Bielkoviny
  const pPrev = getPreviousValue('proteinG');
  const pSaved = day.proteinG !== null && day.proteinG !== undefined;
  const pShown = pSaved ? day.proteinG : pPrev;
  const pIsSug = !pSaved && pPrev !== null;
  const pGoal = toFiniteOrNull(state.goals && state.goals.proteinG);

  // Pokojový tep
  const hrPrev = getPreviousValue('restingHr');
  const hrSaved = day.restingHr !== null && day.restingHr !== undefined;
  const hrShown = hrSaved ? day.restingHr : hrPrev;
  const hrIsSug = !hrSaved && hrPrev !== null;

  // Obvod pupka (týždenné meranie)
  const nPrev = getPreviousValue('navelCm');
  const nSaved = day.navelCm !== null && day.navelCm !== undefined;
  const nShown = nSaved ? day.navelCm : nPrev;
  const nIsSug = !nSaved && nPrev !== null;
  const navelLastDate = getNavelLastDate();
  const navelDateLabel = navelLastDate ? formatShortDate(navelLastDate) : '';

  // Režim Jednoduché — kompaktná 2-stĺpcová mriežka
  el.simpleWeightValue.textContent = formatWeight(wShown);
  el.simpleWeightValue.classList.toggle('is-suggestion', wIsSug);
  el.simpleWeightHint.textContent = wIsSug ? 'Návrh · upraviť' : 'Upraviť klepnutím';
  el.simpleWeightHint.classList.toggle('is-suggestion', wIsSug);

  el.simpleKcalValue.textContent = kShown !== null && kShown !== undefined ? formatNum(kShown) : '—';
  el.simpleKcalValue.classList.toggle('is-suggestion', kIsSug);
  if (kIsSug) {
    el.simpleKcalHint.textContent = kGoal ? 'Návrh · cieľ ' + formatNum(kGoal) : 'Návrh · upraviť';
  } else {
    el.simpleKcalHint.textContent = kGoal ? 'Cieľ ' + formatNum(kGoal) + ' kcal' : 'Upraviť klepnutím';
  }
  el.simpleKcalHint.classList.toggle('is-suggestion', kIsSug);

  el.simpleSleepValue.textContent = sShown;
  el.simpleSleepValue.classList.toggle('is-suggestion', sIsSug);
  el.simpleSleepHint.textContent = sIsSug ? 'Návrh · upraviť' : 'Upraviť klepnutím';
  el.simpleSleepHint.classList.toggle('is-suggestion', sIsSug);

  el.simpleQualityValue.textContent = qSaved ? day.sleepQuality + '/5' : '—';
  el.simpleQualityValue.classList.toggle('is-suggestion', !qSaved);
  el.simpleQualityHint.textContent = qSaved ? 'Upraviť klepnutím' : 'Nevyplnené';
  el.simpleQualityHint.classList.toggle('is-suggestion', !qSaved);

  el.simpleProteinValue.textContent = pShown !== null && pShown !== undefined ? formatNum(pShown) : '—';
  el.simpleProteinValue.classList.toggle('is-suggestion', pIsSug);
  if (pIsSug) {
    el.simpleProteinHint.textContent = pGoal ? 'Návrh · cieľ ' + formatNum(pGoal) + ' g' : 'Návrh · upraviť';
  } else {
    el.simpleProteinHint.textContent = pGoal ? 'Cieľ ' + formatNum(pGoal) + ' g' : 'Upraviť klepnutím';
  }
  el.simpleProteinHint.classList.toggle('is-suggestion', pIsSug);

  el.simpleHrValue.textContent = hrShown !== null && hrShown !== undefined ? String(hrShown) : '—';
  el.simpleHrValue.classList.toggle('is-suggestion', hrIsSug);
  el.simpleHrHint.textContent = hrIsSug ? 'Návrh · upraviť' : 'Upraviť klepnutím';
  el.simpleHrHint.classList.toggle('is-suggestion', hrIsSug);

  el.simpleNavelValue.textContent = formatWeight(nShown);
  el.simpleNavelValue.classList.toggle('is-suggestion', nIsSug);
  if (nSaved) {
    el.simpleNavelHint.textContent = 'Týždenne · ' + day.shortDate;
  } else if (navelDateLabel) {
    el.simpleNavelHint.textContent = 'Týždenne · ' + navelDateLabel;
  } else {
    el.simpleNavelHint.textContent = 'Týždenne · bez merania';
  }
  el.simpleNavelHint.classList.toggle('is-suggestion', nIsSug);

  el.simpleCards.forEach(card => {
    card.classList.toggle('is-active', state.editorField === card.dataset.editor);
    card.disabled = !state.hasSnapshot;
  });

  // Režim Podrobné — stepper karty
  el.weightValue.textContent = formatWeight(wShown);
  el.weightValueBtn.classList.toggle('is-suggestion', wIsSug);
  el.weightHint.hidden = !wIsSug;
  el.weightHint.textContent = wIsSug ? 'návrh · ' + formatWeight(wPrev) + ' kg' : '';

  el.kcalValue.textContent = kShown !== null && kShown !== undefined ? formatNum(kShown) : '—';
  el.kcalValueBtn.classList.toggle('is-suggestion', kIsSug);
  if (kIsSug) {
    el.kcalHint.hidden = false;
    el.kcalHint.textContent = 'návrh · ' + formatNum(kPrev) + ' kcal';
  } else if (kGoal) {
    el.kcalHint.hidden = false;
    el.kcalHint.textContent = 'cieľ · ' + formatNum(kGoal) + ' kcal';
  } else {
    el.kcalHint.hidden = true;
    el.kcalHint.textContent = '';
  }

  el.sleepValue.textContent = sShown;
  el.sleepValueBtn.classList.toggle('is-suggestion', sIsSug);
  el.sleepHint.hidden = !sIsSug;
  el.sleepHint.textContent = sIsSug ? 'návrh · ' + sPrev : '';

  el.ratingBtns.forEach(btn => {
    const r = parseInt(btn.dataset.rating, 10);
    const active = day.sleepQuality === r;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.disabled = !state.hasSnapshot;
  });
  el.qualityHint.textContent = qSaved ? day.sleepQuality + '/5' : 'nevyplnené';

  el.proteinValue.textContent = pShown !== null && pShown !== undefined ? formatNum(pShown) : '—';
  el.proteinValueBtn.classList.toggle('is-suggestion', pIsSug);
  if (pIsSug) {
    el.proteinHint.hidden = false;
    el.proteinHint.textContent = 'návrh · ' + formatNum(pPrev) + ' g';
  } else if (pGoal) {
    el.proteinHint.hidden = false;
    el.proteinHint.textContent = 'cieľ · ' + formatNum(pGoal) + ' g';
  } else {
    el.proteinHint.hidden = true;
    el.proteinHint.textContent = '';
  }

  el.hrValue.textContent = hrShown !== null && hrShown !== undefined ? String(hrShown) : '—';
  el.hrValueBtn.classList.toggle('is-suggestion', hrIsSug);
  el.hrHint.hidden = !hrIsSug;
  el.hrHint.textContent = hrIsSug ? 'návrh · ' + hrPrev + ' bpm' : '';

  el.navelValue.textContent = formatWeight(nShown);
  el.navelValueBtn.classList.toggle('is-suggestion', nIsSug);
  if (nSaved) {
    el.navelHint.hidden = false;
    el.navelHint.textContent = 'týždenne · ' + day.shortDate;
  } else if (navelDateLabel) {
    el.navelHint.hidden = false;
    el.navelHint.textContent = 'týždenne · ' + navelDateLabel;
  } else {
    el.navelHint.hidden = false;
    el.navelHint.textContent = 'týždenne';
  }

  document.querySelectorAll('#dayDetailedView .mini-step-btn, #dayDetailedView .value-btn').forEach(btn => {
    btn.disabled = !state.hasSnapshot;
  });

  // Príznaky retencie (spoločná karta pre oba režimy)
  const activeFlagsCount = el.flagBtns.filter(btn => !btn.hidden && Boolean(day[btn.dataset.flag])).length;
  el.retentionHint.textContent = activeFlagsCount > 0 ? activeFlagsCount + ' akt.' : 'voliteľné';
  el.flagBtns.forEach(btn => {
    const flagKey = btn.dataset.flag;
    const active = Boolean(day[flagKey]);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.disabled = !state.hasSnapshot;
  });

  // Aktivita (spoločná pre oba režimy; dynamické štítky jednotiek len pri silovom tréningu)
  el.dayDateLabel.textContent = day.shortDate + ' · ' + day.dayShort;
  el.activityBtns.forEach(btn => {
    const active = day.activity === btn.dataset.activity;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.disabled = !state.hasSnapshot;
  });

  const isStrength = day.activity === 'Silový trening';
  el.workoutRow.hidden = !isStrength;
  if (isStrength) {
    renderWorkoutButtons(day.workoutLabel);
  }

  renderDaySaveStatus();
}

// ---------------------------------------------------------------------------
// Auto-save pre hodnoty dňa (okamžite uloží cez offline frontu)
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Oslavy (10 000 krokov a pokles hmotnosti)
// ---------------------------------------------------------------------------
function restartAnimClass(node, className) {
  if (!node) return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
  setTimeout(() => node.classList.remove(className), 750);
}

function prefersReducedMotion() {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
}

function spawnCelebration(options) {
  const layer = el.celebrationLayer;
  if (!layer) return;

  const pill = document.createElement('div');
  pill.className = 'celebration-pill' + (options.isWeight ? ' is-weight' : '');
  pill.textContent = options.text;
  layer.appendChild(pill);
  setTimeout(() => pill.remove(), 2400);

  if (prefersReducedMotion()) return;

  const originX = options.originX || '50%';
  const originY = options.originY || '36%';
  const emojis = options.emojis || ['🎉', '🎊', '🥳'];
  const emojiCount = options.emojiCount || 8;
  const confettiCount = options.confettiCount || 20;
  const palette = options.palette || ['#186A4B', '#2EA06D', '#E0A030', '#141413', '#E87A5D'];

  for (let i = 0; i < emojiCount; i++) {
    const node = document.createElement('span');
    node.className = 'celebration-emoji';
    node.textContent = emojis[i % emojis.length];
    const spread = emojiCount > 1 ? (i / (emojiCount - 1)) * 2 - 1 : 0;
    const tx = Math.round(spread * 135 + (Math.random() * 28 - 14));
    const ty = Math.round(-(65 + Math.random() * 90));
    const rot = Math.round((Math.random() * 80 - 40) + spread * 25);
    const sz = Math.round(22 + Math.random() * 10);
    const dur = (1.35 + Math.random() * 0.45).toFixed(2);
    const delay = (Math.random() * 0.14).toFixed(2);

    node.style.setProperty('--ox', originX);
    node.style.setProperty('--oy', originY);
    node.style.setProperty('--tx', tx + 'px');
    node.style.setProperty('--ty', ty + 'px');
    node.style.setProperty('--rot', rot + 'deg');
    node.style.setProperty('--sz', sz + 'px');
    node.style.setProperty('--dur', dur + 's');
    node.style.setProperty('--delay', delay + 's');

    layer.appendChild(node);
    setTimeout(() => node.remove(), 2200);
  }

  for (let i = 0; i < confettiCount; i++) {
    const piece = document.createElement('span');
    piece.className = 'celebration-confetti' + (i % 3 === 0 ? ' is-dot' : '');
    const tx = Math.round((Math.random() - 0.5) * 280);
    const ty = Math.round(-(55 + Math.random() * 115));
    const rot = Math.round((Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 320));
    const cw = i % 3 === 0 ? 7 : 6;
    const ch = i % 3 === 0 ? 7 : Math.round(9 + Math.random() * 5);
    const dur = (1.45 + Math.random() * 0.55).toFixed(2);
    const delay = (Math.random() * 0.18).toFixed(2);

    piece.style.setProperty('--ox', originX);
    piece.style.setProperty('--oy', originY);
    piece.style.setProperty('--tx', tx + 'px');
    piece.style.setProperty('--ty', ty + 'px');
    piece.style.setProperty('--rot', rot + 'deg');
    piece.style.setProperty('--cw', cw + 'px');
    piece.style.setProperty('--ch', ch + 'px');
    piece.style.setProperty('--cc', palette[i % palette.length]);
    piece.style.setProperty('--dur', dur + 's');
    piece.style.setProperty('--delay', delay + 's');

    layer.appendChild(piece);
    setTimeout(() => piece.remove(), 2400);
  }
}

function triggerStepsCelebration() {
  restartAnimClass(el.heroCard, 'celebrate-pop');
  spawnCelebration({
    text: '🥳 Cieľ ' + formatNum(state.goal) + ' splnený! 🎉',
    isWeight: false,
    originX: '50%',
    originY: '32%',
    emojis: ['🥳', '🎉', '🎊'],
    emojiCount: 9,
    confettiCount: 24,
    palette: ['#186A4B', '#2EA06D', '#E0A030', '#141413', '#E87A5D']
  });
}

function triggerWeightCelebration(diffKg, fullBurst) {
  restartAnimClass(el.simpleWeightCard, 'celebrate-weight-pulse');
  restartAnimClass(el.weightValueBtn, 'celebrate-weight-pulse');
  restartAnimClass(el.editorValueBtn, 'celebrate-weight-pulse');

  if (!fullBurst) return;

  const now = Date.now();
  if (now - state.lastWeightBurstAt < 2500) return;
  state.lastWeightBurstAt = now;

  vibrate([12, 35, 22]);
  spawnCelebration({
    text: '🎉 −' + formatWeight(diffKg) + ' kg oproti minulej! 🥳',
    isWeight: true,
    originX: '50%',
    originY: '40%',
    emojis: ['🎉', '🥳', '✨', '📉'],
    emojiCount: 7,
    confettiCount: 16,
    palette: ['#186A4B', '#2EA06D', '#76D4A6', '#E0A030']
  });
}

function applyDayPatch(patch, toastLabel, flashLabel) {
  if (!state.hasSnapshot || !state.activeKey) return;
  const targetKey = state.activeKey;
  const current = getEffectiveDay(targetKey);
  const prevFields = {};
  const keys = Object.keys(patch);
  let changed = false;

  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const prevVal = current[k] !== undefined ? current[k] : null;
    prevFields[k] = prevVal;
    if (prevVal !== patch[k]) {
      changed = true;
    }
  }
  if (!changed) return;

  const hasWeight = Object.prototype.hasOwnProperty.call(patch, 'weight');
  const prevDayWeight = hasWeight ? getPreviousWeightBefore(targetKey) : null;

  flashDaySaved(flashLabel || 'Uložené');
  enqueueDayOp(targetKey, patch, prevFields, toastLabel);

  if (hasWeight && patch.weight !== null && prevDayWeight !== null && patch.weight < prevDayWeight) {
    const diffKg = Math.round((prevDayWeight - patch.weight) * 10) / 10;
    const prevToday = prevFields.weight;
    const crossedBelow = prevToday === null || prevToday >= prevDayWeight;
    const wentLower = prevToday !== null && patch.weight < prevToday;
    if (crossedBelow || wentLower) {
      triggerWeightCelebration(diffKg, crossedBelow);
    }
  }
}

function adjustWeight(delta) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const base = day.weight !== null && day.weight !== undefined
    ? day.weight
    : (getPreviousValue('weight') ?? 100);
  const next = Math.max(30, Math.min(250, Math.round((base + delta) * 10) / 10));
  vibrate(8);
  applyDayPatch({ weight: next }, 'Hmotnosť: ' + formatWeight(next) + ' kg', 'Uložené · hmotnosť');
}

function adjustSleepDuration(deltaMinutes) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const baseStr = day.sleepDuration || getPreviousValue('sleepDuration') || '8:00';
  const baseMins = sleepToMinutes(baseStr) ?? 480;
  const nextMins = Math.max(0, Math.min(23 * 60 + 59, Math.round(baseMins + deltaMinutes)));
  const next = minutesToSleep(nextMins);
  vibrate(8);
  applyDayPatch({ sleepDuration: next, sleepDurationMin: nextMins }, 'Spánok: ' + next, 'Uložené · spánok');
}

function toggleSleepQuality(rating) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const next = (day.sleepQuality === rating) ? null : rating;
  vibrate(8);
  applyDayPatch(
    { sleepQuality: next },
    next ? 'Kvalita spánku: ' + next + '/5' : 'Kvalita spánku vymazaná',
    'Uložené · kvalita'
  );
}

function adjustRestingHr(delta) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const base = day.restingHr !== null && day.restingHr !== undefined
    ? day.restingHr
    : (getPreviousValue('restingHr') ?? 55);
  const next = Math.max(30, Math.min(160, base + delta));
  vibrate(8);
  applyDayPatch({ restingHr: next }, 'Pokojový tep: ' + next + ' bpm', 'Uložené · tep');
}

function adjustKcal(delta) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const goalKcal = toFiniteOrNull(state.goals && state.goals.kcal);
  const base = day.kcal !== null && day.kcal !== undefined
    ? day.kcal
    : (getPreviousValue('kcal') ?? goalKcal ?? 2000);
  const next = Math.max(0, Math.min(12000, Math.round(base + delta)));
  vibrate(8);
  applyDayPatch({ kcal: next }, 'Kalórie: ' + formatNum(next) + ' kcal', 'Uložené · kalórie');
}

function adjustProtein(delta) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const goalProtein = toFiniteOrNull(state.goals && state.goals.proteinG);
  const base = day.proteinG !== null && day.proteinG !== undefined
    ? day.proteinG
    : (getPreviousValue('proteinG') ?? goalProtein ?? 140);
  const next = Math.max(0, Math.min(500, Math.round(base + delta)));
  vibrate(8);
  applyDayPatch({ proteinG: next }, 'Bielkoviny: ' + formatNum(next) + ' g', 'Uložené · bielkoviny');
}

function adjustNavel(delta) {
  if (!state.hasSnapshot) return;
  const day = getEffectiveDay(state.activeKey);
  const base = day.navelCm !== null && day.navelCm !== undefined
    ? day.navelCm
    : (getPreviousValue('navelCm') ?? 90);
  const next = Math.max(40, Math.min(200, Math.round((base + delta) * 10) / 10));
  vibrate(8);
  applyDayPatch({ navelCm: next }, 'Obvod pupka: ' + formatWeight(next) + ' cm', 'Uložené · pupok');
}

function toggleRetentionFlag(flagKey) {
  if (!state.hasSnapshot) return;
  const labels = {
    highSaltCarbs: 'Soľ/sacharidy',
    alcohol: 'Alkohol',
    menstruation: 'Cyklus'
  };
  if (!Object.prototype.hasOwnProperty.call(labels, flagKey)) return;
  const day = getEffectiveDay(state.activeKey);
  const next = !Boolean(day[flagKey]);
  const patch = {};
  patch[flagKey] = next;
  vibrate(8);
  applyDayPatch(
    patch,
    labels[flagKey] + (next ? ': áno' : ': nie'),
    'Uložené · ' + labels[flagKey].toLowerCase()
  );
}

// ---------------------------------------------------------------------------
// Bottom Sheet Editor pre režim Jednoduché
// ---------------------------------------------------------------------------
function openSimpleEditor(field, triggerEl) {
  if (!state.hasSnapshot || state.dayMode !== 'simple') return;
  state.editorField = field;
  state.editorTriggerEl = triggerEl || document.activeElement;

  el.simpleEditorBackdrop.hidden = false;
  el.simpleEditorSheet.hidden = false;
  document.body.classList.add('editor-open');
  renderSimpleEditorContent(getEffectiveDay(state.activeKey));
  renderDayPanel(getEffectiveDay(state.activeKey));

  pushHistoryOverlay('editor');

  setTimeout(() => {
    const firstBtn = el.editorControls.querySelector('button');
    if (firstBtn && typeof firstBtn.focus === 'function') {
      firstBtn.focus({ preventScroll: true });
    }
  }, 30);
}

function closeSimpleEditor(fromPopState) {
  if (!state.editorField && el.simpleEditorSheet.hidden) return;
  const prevTrigger = state.editorTriggerEl;
  state.editorField = null;
  state.editorTriggerEl = null;

  el.simpleEditorBackdrop.hidden = true;
  el.simpleEditorSheet.hidden = true;
  document.body.classList.remove('editor-open');
  el.editorControls.innerHTML = '';

  if (state.activeTab === 'day') {
    renderDayPanel(getEffectiveDay(state.activeKey));
  }

  if (fromPopState) {
    removeOverlayFromStack('editor');
  } else {
    popHistoryOverlay('editor');
  }

  if (prevTrigger && typeof prevTrigger.focus === 'function') {
    prevTrigger.focus({ preventScroll: true });
  }
}

function renderSimpleEditorContent(day) {
  const field = state.editorField;
  if (!field) return;

  el.editorControls.innerHTML = '';
  el.editorControls.className = 'editor-controls';
  el.editorHint.hidden = true;
  el.editorValue.classList.remove('is-suggestion');
  el.editorUnit.textContent = '';
  el.editorValueBtn.disabled = (field === 'sleepQuality');

  if (field === 'weight') {
    const prev = getPreviousValue('weight');
    const saved = day.weight !== null && day.weight !== undefined;
    const shown = saved ? day.weight : prev;
    el.editorTitle.textContent = 'Hmotnosť';
    el.editorValue.textContent = formatWeight(shown);
    el.editorValue.classList.toggle('is-suggestion', !saved && prev !== null);
    el.editorUnit.textContent = 'kg';
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presnú hmotnosť');
    if (!saved && prev !== null) {
      el.editorHint.textContent = 'Návrh ' + formatWeight(prev) + ' kg';
      el.editorHint.hidden = false;
    }
    [
      { label: '−0,5', delta: -0.5, pos: false },
      { label: '−0,1', delta: -0.1, pos: false },
      { label: '+0,1', delta: 0.1, pos: true },
      { label: '+0,5', delta: 0.5, pos: true }
    ].forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-action-btn' + (item.pos ? ' is-positive' : '');
      btn.textContent = item.label;
      btn.setAttribute('aria-label', (item.delta > 0 ? 'Zvýšiť hmotnosť o ' : 'Znížiť hmotnosť o ') + Math.abs(item.delta).toString().replace('.', ',') + ' kg');
      btn.addEventListener('click', () => adjustWeight(item.delta));
      el.editorControls.appendChild(btn);
    });
  } else if (field === 'sleepDuration') {
    const prev = getPreviousValue('sleepDuration') || '8:00';
    const saved = Boolean(day.sleepDuration);
    const shown = saved ? day.sleepDuration : prev;
    el.editorTitle.textContent = 'Dĺžka spánku';
    el.editorValue.textContent = shown;
    el.editorValue.classList.toggle('is-suggestion', !saved);
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presnú dĺžku spánku');
    if (!saved) {
      el.editorHint.textContent = 'Návrh ' + prev;
      el.editorHint.hidden = false;
    }
    [
      { label: '−30m', delta: -30, pos: false },
      { label: '−15m', delta: -15, pos: false },
      { label: '+15m', delta: 15, pos: true },
      { label: '+30m', delta: 30, pos: true }
    ].forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-action-btn' + (item.pos ? ' is-positive' : '');
      btn.textContent = item.label;
      btn.setAttribute('aria-label', (item.delta > 0 ? 'Predĺžiť spánok o ' : 'Skrátiť spánok o ') + Math.abs(item.delta) + ' minút');
      btn.addEventListener('click', () => adjustSleepDuration(item.delta));
      el.editorControls.appendChild(btn);
    });
  } else if (field === 'sleepQuality') {
    const saved = day.sleepQuality !== null && day.sleepQuality !== undefined;
    el.editorTitle.textContent = 'Kvalita spánku';
    el.editorValue.textContent = saved ? day.sleepQuality + '/5' : '—';
    el.editorValue.classList.toggle('is-suggestion', !saved);
    el.editorValueBtn.setAttribute('aria-label', 'Kvalita spánku');
    el.editorControls.classList.add('is-rating');
    for (let r = 1; r <= 5; r++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = day.sleepQuality === r;
      btn.className = 'editor-action-btn' + (active ? ' is-active' : '');
      btn.textContent = String(r);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('aria-label', 'Kvalita ' + r + ' z 5');
      btn.addEventListener('click', () => toggleSleepQuality(r));
      el.editorControls.appendChild(btn);
    }
  } else if (field === 'restingHr') {
    const prev = getPreviousValue('restingHr');
    const saved = day.restingHr !== null && day.restingHr !== undefined;
    const shown = saved ? day.restingHr : prev;
    el.editorTitle.textContent = 'Pokojový tep';
    el.editorValue.textContent = shown !== null && shown !== undefined ? String(shown) : '—';
    el.editorValue.classList.toggle('is-suggestion', !saved && prev !== null);
    el.editorUnit.textContent = 'bpm';
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presný pokojový tep');
    if (!saved && prev !== null) {
      el.editorHint.textContent = 'Návrh ' + prev + ' bpm';
      el.editorHint.hidden = false;
    }
    [
      { label: '−5', delta: -5, pos: false },
      { label: '−1', delta: -1, pos: false },
      { label: '+1', delta: 1, pos: true },
      { label: '+5', delta: 5, pos: true }
    ].forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-action-btn' + (item.pos ? ' is-positive' : '');
      btn.textContent = item.label;
      btn.setAttribute('aria-label', (item.delta > 0 ? 'Zvýšiť pokojový tep o ' : 'Znížiť pokojový tep o ') + Math.abs(item.delta) + ' bpm');
      btn.addEventListener('click', () => adjustRestingHr(item.delta));
      el.editorControls.appendChild(btn);
    });
  } else if (field === 'kcal') {
    const prev = getPreviousValue('kcal');
    const saved = day.kcal !== null && day.kcal !== undefined;
    const shown = saved ? day.kcal : prev;
    const goalKcal = toFiniteOrNull(state.goals && state.goals.kcal);
    el.editorTitle.textContent = 'Kalórie';
    el.editorValue.textContent = shown !== null && shown !== undefined ? formatNum(shown) : '—';
    el.editorValue.classList.toggle('is-suggestion', !saved && prev !== null);
    el.editorUnit.textContent = 'kcal';
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presné kalórie');
    if (!saved && prev !== null) {
      el.editorHint.textContent = 'Návrh ' + formatNum(prev) + ' kcal' + (goalKcal ? ' · cieľ ' + formatNum(goalKcal) : '');
      el.editorHint.hidden = false;
    } else if (goalKcal) {
      el.editorHint.textContent = 'Cieľ ' + formatNum(goalKcal) + ' kcal';
      el.editorHint.hidden = false;
    }
    [
      { label: '−250', delta: -250, pos: false },
      { label: '−50', delta: -50, pos: false },
      { label: '+50', delta: 50, pos: true },
      { label: '+250', delta: 250, pos: true }
    ].forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-action-btn' + (item.pos ? ' is-positive' : '');
      btn.textContent = item.label;
      btn.setAttribute('aria-label', (item.delta > 0 ? 'Zvýšiť kalórie o ' : 'Znížiť kalórie o ') + Math.abs(item.delta) + ' kcal');
      btn.addEventListener('click', () => adjustKcal(item.delta));
      el.editorControls.appendChild(btn);
    });
  } else if (field === 'proteinG') {
    const prev = getPreviousValue('proteinG');
    const saved = day.proteinG !== null && day.proteinG !== undefined;
    const shown = saved ? day.proteinG : prev;
    const goalProtein = toFiniteOrNull(state.goals && state.goals.proteinG);
    el.editorTitle.textContent = 'Bielkoviny';
    el.editorValue.textContent = shown !== null && shown !== undefined ? formatNum(shown) : '—';
    el.editorValue.classList.toggle('is-suggestion', !saved && prev !== null);
    el.editorUnit.textContent = 'g';
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presné bielkoviny');
    if (!saved && prev !== null) {
      el.editorHint.textContent = 'Návrh ' + formatNum(prev) + ' g' + (goalProtein ? ' · cieľ ' + formatNum(goalProtein) : '');
      el.editorHint.hidden = false;
    } else if (goalProtein) {
      el.editorHint.textContent = 'Cieľ ' + formatNum(goalProtein) + ' g';
      el.editorHint.hidden = false;
    }
    [
      { label: '−20', delta: -20, pos: false },
      { label: '−5', delta: -5, pos: false },
      { label: '+5', delta: 5, pos: true },
      { label: '+20', delta: 20, pos: true }
    ].forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-action-btn' + (item.pos ? ' is-positive' : '');
      btn.textContent = item.label;
      btn.setAttribute('aria-label', (item.delta > 0 ? 'Zvýšiť bielkoviny o ' : 'Znížiť bielkoviny o ') + Math.abs(item.delta) + ' g');
      btn.addEventListener('click', () => adjustProtein(item.delta));
      el.editorControls.appendChild(btn);
    });
  } else if (field === 'navelCm') {
    const prev = getPreviousValue('navelCm');
    const saved = day.navelCm !== null && day.navelCm !== undefined;
    const shown = saved ? day.navelCm : prev;
    const lastDate = getNavelLastDate();
    el.editorTitle.textContent = 'Obvod pupka';
    el.editorValue.textContent = formatWeight(shown);
    el.editorValue.classList.toggle('is-suggestion', !saved && prev !== null);
    el.editorUnit.textContent = 'cm';
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presný obvod pupka');
    el.editorHint.textContent = lastDate
      ? 'Týždenné meranie · naposledy ' + formatShortDate(lastDate)
      : 'Týždenné meranie';
    el.editorHint.hidden = false;
    [
      { label: '−1,0', delta: -1, pos: false },
      { label: '−0,5', delta: -0.5, pos: false },
      { label: '+0,5', delta: 0.5, pos: true },
      { label: '+1,0', delta: 1, pos: true }
    ].forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-action-btn' + (item.pos ? ' is-positive' : '');
      btn.textContent = item.label;
      btn.setAttribute('aria-label', (item.delta > 0 ? 'Zvýšiť obvod pupka o ' : 'Znížiť obvod pupka o ') + Math.abs(item.delta).toString().replace('.', ',') + ' cm');
      btn.addEventListener('click', () => adjustNavel(item.delta));
      el.editorControls.appendChild(btn);
    });
  }
}

// Bezpečná podpora tlačidla Späť pre vnorené panely (editor -> modál)
function pushHistoryOverlay(name) {
  try {
    if (window.history && typeof window.history.pushState === 'function') {
      state.overlayStack.push(name);
      window.history.pushState({ krokyOverlay: name }, '');
    }
  } catch (_) {}
}

function removeOverlayFromStack(name) {
  const idx = state.overlayStack.lastIndexOf(name);
  if (idx !== -1) {
    state.overlayStack.splice(idx, 1);
  }
}

function popHistoryOverlay(name) {
  try {
    const isTop = state.overlayStack.length > 0 && state.overlayStack[state.overlayStack.length - 1] === name;
    removeOverlayFromStack(name);
    if (isTop && window.history && window.history.state && window.history.state.krokyOverlay === name) {
      state.ignoringPopState = true;
      window.history.back();
      setTimeout(() => { state.ignoringPopState = false; }, 150);
    }
  } catch (_) {
    state.ignoringPopState = false;
  }
}

window.addEventListener('popstate', () => {
  if (state.ignoringPopState) {
    state.ignoringPopState = false;
    return;
  }
  if (!el.modalBackdrop.hidden) {
    closeModal(true);
    return;
  }
  if (!el.reportModalBackdrop.hidden) {
    closeReportModal(true);
    return;
  }
  if (state.editorField && !el.simpleEditorSheet.hidden) {
    closeSimpleEditor(true);
  }
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!el.modalBackdrop.hidden) {
    closeModal(false);
    return;
  }
  if (!el.reportModalBackdrop.hidden) {
    closeReportModal(false);
    return;
  }
  if (state.editorField && !el.simpleEditorSheet.hidden) {
    closeSimpleEditor(false);
  }
});

function switchActiveDate(dateKey) {
  if (!dateKey || state.activeKey === dateKey) return;
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  state.activeKey = dateKey;
  render();
  if (window.KrokyTraining && typeof window.KrokyTraining.onDateChanged === 'function') {
    window.KrokyTraining.onDateChanged(dateKey);
  }
}

function switchTab(tab) {
  if (tab !== 'steps' && tab !== 'day' && tab !== 'training') return;
  if (tab === 'steps' && !isModuleEnabled('steps')) return;
  if (tab === 'training' && !isModuleEnabled('training')) return;
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  state.activeTab = tab;
  if (el.appScroll) el.appScroll.scrollTop = 0;
  render();
  if (tab === 'training' && window.KrokyTraining && typeof window.KrokyTraining.onTabActivated === 'function') {
    window.KrokyTraining.onTabActivated();
  }
}

function switchDayMode(mode) {
  const next = mode === 'detailed' ? 'detailed' : 'simple';
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  if (state.dayMode === next) return;
  state.dayMode = next;
  saveDayMode(next);
  renderDayPanel(getEffectiveDay(state.activeKey));
}

// ---------------------------------------------------------------------------
// API & offline fronta (nezmenený protokol s Code.gs)
// ---------------------------------------------------------------------------
async function apiCall(cfg, payload) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(cfg.apiUrl, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(Object.assign({}, payload, { token: cfg.token }))
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Vypršal čas spojenia.');
    }
    throw new Error('Sieťová chyba alebo chýba signál.');
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    throw new Error('Server vrátil HTTP ' + res.status + '.');
  }

  let json;
  try {
    json = await res.json();
  } catch (_) {
    throw new Error('Neplatná odpoveď servera.');
  }

  if (!json || json.ok !== true) {
    const code = json && json.code ? String(json.code) : 'ERROR';
    const msg = json && json.error ? String(json.error) : 'Chyba komunikácie s API.';
    if (code === 'UNAUTHORIZED') {
      throw new AuthError(msg);
    }
    if (
      code === 'INVALID_DELTA' ||
      code === 'INVALID_STEPS' ||
      code === 'INVALID_DAY' ||
      code === 'INVALID_TRAINING' ||
      code === 'INVALID_RANGE' ||
      code === 'DATE_NOT_ALLOWED' ||
      code === 'OUT_OF_RANGE' ||
      code === 'BAD_JSON' ||
      code === 'BAD_REQUEST' ||
      code === 'UNKNOWN_ACTION' ||
      code === 'PAYLOAD_TOO_LARGE'
    ) {
      throw new PermanentApiError(msg, code);
    }
    throw new Error(msg);
  }

  return json.data;
}

function applyServerSnapshot(data) {
  state.clientLabel = typeof data.clientLabel === 'string' ? data.clientLabel.trim() : '';
  state.coachTone = typeof data.coachTone === 'string' && data.coachTone.trim() ? data.coachTone.trim() : 'vecny';
  state.goalType = typeof data.goalType === 'string' && data.goalType.trim() ? data.goalType.trim() : 'rekompozicia';
  state.plannedWorkoutsPerWeek = normalizePlannedWorkouts(data.plannedWorkoutsPerWeek);
  state.trainingSplit = typeof data.trainingSplit === 'string' && data.trainingSplit.trim() ? data.trainingSplit.trim() : 'Full Body';
  state.workoutLabels = normalizeWorkoutLabels(data.workoutLabels);
  state.enabledModules = normalizeEnabledModules(data.enabledModules);
  const serverGoals = data.goals && typeof data.goals === 'object' ? data.goals : {};
  state.goal = toFiniteOrNull(serverGoals.steps) || toFiniteOrNull(data.goal) || 10000;
  state.maxSteps = toFiniteOrNull(data.maxSteps) || 100000;
  state.goals = {
    steps: state.goal,
    kcal: toFiniteOrNull(serverGoals.kcal),
    proteinG: toFiniteOrNull(serverGoals.proteinG)
  };
  state.defaults = normalizeDefaults(data.defaults);
  const rawDays = data.days && typeof data.days === 'object' ? data.days : {};
  const todayBase = data.todayKey || getLocalTodayKey();
  const normalizedDays = {};
  Object.keys(rawDays).forEach(k => {
    normalizedDays[k] = normalizeDayObject(rawDays[k], k, todayBase);
  });
  state.serverDays = normalizedDays;
  state.lastLoadedAt = Date.now();
  state.hasSnapshot = true;
  rebuildDateWindow(data.todayKey);
  saveSnapshot();
  render();
}

function applyDayResult(dayObj) {
  if (!dayObj || !dayObj.key) return;
  const normalized = normalizeDayObject(dayObj, dayObj.key, state.todayKey || getLocalTodayKey());
  state.serverDays[normalized.key] = normalized;
  if (normalized.navelCm !== null && normalized.navelCm !== undefined) {
    if (!state.defaults.navelLastDate || normalized.key >= state.defaults.navelLastDate) {
      state.defaults.navelLastDate = normalized.key;
    }
  }
  state.lastLoadedAt = Date.now();
  saveSnapshot();
}

async function loadData(silent) {
  if (!state.config) {
    showSetup('', false);
    return;
  }

  if (state.queue.length > 0 && navigator.onLine) {
    flushQueue();
    return;
  }

  showApp();
  if (!silent && !state.hasSnapshot) {
    setSync('Načítavam…', 'saving');
  } else if (!silent && navigator.onLine) {
    setSync('Obnovujem…', 'saving');
  }

  if (!navigator.onLine) {
    if (state.hasSnapshot) {
      rebuildDateWindow(state.todayKey);
      render();
    } else {
      setSync('Offline · bez dát', 'saving');
    }
    return;
  }

  try {
    const data = await apiCall(state.config, { action: 'get' });
    applyServerSnapshot(data);
    setSync('Uložené', 'ok');
    render();
  } catch (err) {
    if (err instanceof AuthError) {
      showSetup('Neplatný alebo zmenený token. Lokálna fronta ostala zachovaná.', false);
      return;
    }
    if (state.hasSnapshot) {
      setSync('Offline režim', 'saving');
      if (!silent) showToast(err && err.message ? err.message : 'Nepodarilo sa obnoviť.');
      render();
    } else {
      setSync('Chyba načítania', 'error');
      showToast(err && err.message ? err.message : 'Nepodarilo sa načítať dáta.');
    }
  }
}

function scheduleRetry() {
  clearTimeout(state.retryTimer);
  if (state.queue.length === 0 || !navigator.onLine || !state.config) return;
  const delays = [3000, 6000, 12000, 30000, 60000];
  const waitMs = delays[Math.min(state.retryAttempt, delays.length - 1)];
  state.retryAttempt += 1;
  state.retryTimer = setTimeout(() => flushQueue(), waitMs);
}

function enqueueOp(op, undoMeta, toastMessage) {
  op.opId = genOpId();
  op.createdAt = Date.now();
  state.queue.push(op);
  saveQueue();
  state.retryAttempt = 0;

  if (toastMessage) {
    showToast(toastMessage, undoMeta ? Object.assign({ opId: op.opId }, undoMeta) : null);
  }
  render();
  flushQueue();
}

function enqueueDayOp(dateKey, patch, prevFields, toastMessage) {
  const tail = state.queue.length > 0 ? state.queue[state.queue.length - 1] : null;
  let op;
  let coalesced = false;

  if (tail && tail.action === 'setDay' && tail.dateKey === dateKey && state.inFlightOpId !== tail.opId) {
    Object.assign(tail.day, patch);
    tail.opId = genOpId();
    tail.createdAt = Date.now();
    op = tail;
    coalesced = true;
  } else {
    op = {
      opId: genOpId(),
      createdAt: Date.now(),
      action: 'setDay',
      dateKey: dateKey,
      day: Object.assign({}, patch)
    };
    state.queue.push(op);
  }

  saveQueue();
  state.retryAttempt = 0;

  if (toastMessage) {
    showToast(toastMessage, {
      opId: op.opId,
      kind: 'setDay',
      dateKey: dateKey,
      prevFields: prevFields,
      coalesced: coalesced
    });
  }

  render();
  flushQueue();
}

function enqueueTrainingOp(dateKey, session, toastMessage) {
  const op = {
    opId: genOpId(),
    createdAt: Date.now(),
    action: 'saveTraining',
    dateKey: dateKey,
    session: session
  };
  state.queue.push(op);
  saveQueue();
  state.retryAttempt = 0;

  if (toastMessage) {
    showToast(toastMessage, null);
  }
  render();
  flushQueue();
  return op.opId;
}

async function flushQueue() {
  if (state.processing || state.queue.length === 0 || !state.config) return;
  if (!navigator.onLine) {
    render();
    return;
  }

  state.processing = true;
  const op = state.queue[0];
  state.inFlightOpId = op.opId;
  render();

  try {
    const payload = { action: op.action, dateKey: op.dateKey, opId: op.opId };
    if (op.action === 'add') payload.delta = op.delta;
    if (op.action === 'set') payload.steps = op.steps;
    if (op.action === 'setDay') payload.day = op.day;
    if (op.action === 'saveTraining') payload.session = op.session;

    const res = await apiCall(state.config, payload);
    state.queue.shift();
    saveQueue();
    state.retryAttempt = 0;
    state.inFlightOpId = null;
    state.processing = false;

    if (res && res.day) {
      applyDayResult(res.day);
    }

    if (op.action === 'saveTraining') {
      try {
        window.dispatchEvent(new CustomEvent('kroky:training-saved', { detail: res }));
      } catch (_) {}
    }

    if (state.queue.length > 0) {
      render();
      flushQueue();
    } else {
      setSync('Uložené', 'ok');
      render();
    }
  } catch (err) {
    state.inFlightOpId = null;
    state.processing = false;

    if (err instanceof AuthError) {
      showSetup('Token bol zamietnutý. Zadaj aktuálny token — čakajúce zápisy sa odošlú po prihlásení.', false);
      return;
    }

    if (err instanceof PermanentApiError) {
      state.queue.shift();
      saveQueue();
      showToast('Zápis zamietnutý: ' + err.message);
      render();
      if (state.queue.length > 0) flushQueue();
      return;
    }

    setSync('Čaká na signál (' + state.queue.length + ')', 'saving');
    render();
    scheduleRetry();
  }
}

function handleAddDelta(delta, dateKeyOverride) {
  if (!state.hasSnapshot) return;
  const targetKey = dateKeyOverride || state.activeKey;
  const current = getEffectiveDay(targetKey);

  if (delta < 0 && current.steps <= 0) return;
  if (delta > 0 && current.steps + delta > state.maxSteps) {
    showToast('Prekročený denný strop ' + formatNum(state.maxSteps) + ' krokov.');
    return;
  }

  const prevSteps = current.steps;
  const rawNext = prevSteps + delta;
  const wasClamped = rawNext < 0;
  const nextSteps = Math.max(0, rawNext);

  const crossedGoal = prevSteps < state.goal && nextSteps >= state.goal;
  if (crossedGoal) {
    vibrate([18, 45, 25, 45, 30]);
  } else {
    vibrate(12);
  }

  const label = delta > 0 ? '+' + formatNum(delta) + ' krokov' : '−' + formatNum(Math.abs(delta)) + ' krokov';
  enqueueOp(
    { action: 'add', dateKey: targetKey, delta: delta },
    { kind: 'add', dateKey: targetKey, prevSteps: prevSteps, delta: delta, wasClamped: wasClamped },
    label
  );

  if (crossedGoal) {
    triggerStepsCelebration();
  }
}

function handleSetSteps(value, customMsg) {
  if (!state.hasSnapshot) return;
  const targetKey = state.activeKey;
  const current = getEffectiveDay(targetKey);
  const prevSteps = current.steps;
  if (value === prevSteps) return;

  const crossedGoal = prevSteps < state.goal && value >= state.goal;
  if (crossedGoal) {
    vibrate([18, 45, 25, 45, 30]);
  } else {
    vibrate(14);
  }

  enqueueOp(
    { action: 'set', dateKey: targetKey, steps: value },
    { kind: 'set', dateKey: targetKey, prevSteps: prevSteps },
    customMsg || ('Nastavené na ' + formatNum(value))
  );

  if (crossedGoal) {
    triggerStepsCelebration();
  }
}

function handleUndo() {
  if (!lastUndo) return;
  const u = lastUndo;
  lastUndo = null;
  clearTimeout(toastTimer);
  el.toast.classList.remove('show');
  vibrate(18);

  const idx = state.queue.findIndex(q => q.opId === u.opId);
  if (idx !== -1 && state.inFlightOpId !== u.opId) {
    if (u.kind === 'setDay' && u.coalesced) {
      Object.assign(state.queue[idx].day, u.prevFields);
      state.queue[idx].opId = genOpId();
    } else {
      state.queue.splice(idx, 1);
    }
    saveQueue();
    if (u.kind === 'setDay') flashDaySaved('Vrátené späť');
    render();
    showToast('Vrátené späť');
    return;
  }

  if (u.kind === 'add' && !u.wasClamped) {
    enqueueOp({ action: 'add', dateKey: u.dateKey, delta: -u.delta }, null, 'Vrátené späť');
  } else if (u.kind === 'add' || u.kind === 'set') {
    enqueueOp({ action: 'set', dateKey: u.dateKey, steps: u.prevSteps }, null, 'Vrátené späť');
  } else if (u.kind === 'setDay') {
    flashDaySaved('Vrátené späť');
    enqueueOp({ action: 'setDay', dateKey: u.dateKey, day: u.prevFields }, null, 'Vrátené späť');
  }
}

// Modál pre presný vstup čísla / času
function openModal(mode) {
  state.modalMode = mode;
  el.modalBackdrop.hidden = false;
  el.modalClearBtn.hidden = true;
  el.modalHint.hidden = true;

  const day = getEffectiveDay(state.activeKey);

  if (mode === 'steps') {
    el.modalTitle.textContent = 'Presný počet krokov';
    el.modalInput.inputMode = 'numeric';
    el.modalInput.placeholder = 'Napr. 10450';
    el.modalInput.value = day.steps > 0 ? String(day.steps) : '';
    el.modalHint.textContent = 'Celé číslo od 0 do ' + formatNum(state.maxSteps);
    el.modalHint.hidden = false;
  } else if (mode === 'weight') {
    const w = day.weight !== null ? day.weight : getPreviousValue('weight');
    el.modalTitle.textContent = 'Hmotnosť (kg)';
    el.modalInput.inputMode = 'decimal';
    el.modalInput.placeholder = 'Napr. 100,0';
    el.modalInput.value = w !== null ? Number(w).toFixed(1).replace('.', ',') : '';
    el.modalClearBtn.hidden = (day.weight === null);
  } else if (mode === 'sleep') {
    const s = day.sleepDuration || getPreviousValue('sleepDuration') || '8:00';
    el.modalTitle.textContent = 'Dĺžka spánku (H:MM)';
    el.modalInput.inputMode = 'text';
    el.modalInput.placeholder = 'Napr. 7:45';
    el.modalInput.value = s;
    el.modalHint.textContent = 'Zadaj napr. 7:30 alebo 8:15';
    el.modalHint.hidden = false;
    el.modalClearBtn.hidden = (!day.sleepDuration);
  } else if (mode === 'hr') {
    const h = day.restingHr !== null ? day.restingHr : getPreviousValue('restingHr');
    el.modalTitle.textContent = 'Pokojový tep (bpm)';
    el.modalInput.inputMode = 'numeric';
    el.modalInput.placeholder = 'Napr. 55';
    el.modalInput.value = h !== null ? String(h) : '';
    el.modalHint.textContent = 'Celé číslo od 30 do 160';
    el.modalHint.hidden = false;
    el.modalClearBtn.hidden = (day.restingHr === null);
  } else if (mode === 'kcal') {
    const k = day.kcal !== null ? day.kcal : getPreviousValue('kcal');
    el.modalTitle.textContent = 'Kalórie (kcal)';
    el.modalInput.inputMode = 'numeric';
    el.modalInput.placeholder = 'Napr. 2200';
    el.modalInput.value = k !== null ? String(Math.round(k)) : '';
    el.modalHint.textContent = 'Celé číslo od 0 do 12 000';
    el.modalHint.hidden = false;
    el.modalClearBtn.hidden = (day.kcal === null);
  } else if (mode === 'protein') {
    const p = day.proteinG !== null ? day.proteinG : getPreviousValue('proteinG');
    el.modalTitle.textContent = 'Bielkoviny (g)';
    el.modalInput.inputMode = 'numeric';
    el.modalInput.placeholder = 'Napr. 150';
    el.modalInput.value = p !== null ? String(Math.round(p)) : '';
    el.modalHint.textContent = 'Celé číslo od 0 do 500';
    el.modalHint.hidden = false;
    el.modalClearBtn.hidden = (day.proteinG === null);
  } else if (mode === 'navel') {
    const n = day.navelCm !== null ? day.navelCm : getPreviousValue('navelCm');
    el.modalTitle.textContent = 'Obvod pupka (cm)';
    el.modalInput.inputMode = 'decimal';
    el.modalInput.placeholder = 'Napr. 94,5';
    el.modalInput.value = n !== null ? Number(n).toFixed(1).replace('.', ',') : '';
    el.modalHint.textContent = 'Číslo od 40 do 200 cm (týždenné meranie)';
    el.modalHint.hidden = false;
    el.modalClearBtn.hidden = (day.navelCm === null);
  }

  pushHistoryOverlay('modal');

  setTimeout(() => {
    el.modalInput.focus();
    if (el.modalInput.select) el.modalInput.select();
  }, 40);
}

function closeModal(fromPopState) {
  if (!state.modalMode && el.modalBackdrop.hidden) return;
  state.modalMode = null;
  el.modalBackdrop.hidden = true;
  el.modalInput.blur();

  if (fromPopState) {
    removeOverlayFromStack('modal');
  } else {
    popHistoryOverlay('modal');
  }
}

// ---------------------------------------------------------------------------
// Report modál (strict CSP: len DOM textContent + bezpečný Blob download)
// ---------------------------------------------------------------------------
function sanitizeReportFilename(name) {
  const base = typeof name === 'string' ? name.trim() : '';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  if (!cleaned) return 'kroky-report.html';
  return /\.html?$/i.test(cleaned) ? cleaned : cleaned + '.html';
}

function formatReportPeriodButtons() {
  const is14 = state.reportPeriodDays !== 30;
  el.reportPeriod14Btn.classList.toggle('active', is14);
  el.reportPeriod14Btn.setAttribute('aria-pressed', is14 ? 'true' : 'false');
  el.reportPeriod30Btn.classList.toggle('active', !is14);
  el.reportPeriod30Btn.setAttribute('aria-pressed', !is14 ? 'true' : 'false');
}

function formatConfidenceLabel(conf) {
  const c = typeof conf === 'string' ? conf.trim().toLowerCase() : '';
  if (c === 'high' || c === 'vysoká' || c === 'vysoka') return 'Vysoká spoľahlivosť';
  if (c === 'medium' || c === 'stredná' || c === 'stredna') return 'Stredná spoľahlivosť';
  if (c === 'low' || c === 'nízka' || c === 'nizka') return 'Nízka spoľahlivosť';
  if (c === 'none' || c === 'insufficient' || c === 'nedostatok') return 'Málo dát';
  return conf ? String(conf) : 'Bez odhadu';
}

function appendReportStatCard(container, label, value, sub, valueClass) {
  const card = document.createElement('div');
  card.className = 'report-stat-card';

  const labelEl = document.createElement('div');
  labelEl.className = 'report-stat-label';
  labelEl.textContent = label;

  const valueEl = document.createElement('div');
  valueEl.className = 'report-stat-value' + (valueClass ? ' ' + valueClass : '');
  valueEl.textContent = value;

  card.appendChild(labelEl);
  card.appendChild(valueEl);

  if (sub) {
    const subEl = document.createElement('div');
    subEl.className = 'report-stat-sub';
    subEl.textContent = sub;
    card.appendChild(subEl);
  }

  container.appendChild(card);
}

function renderReportView() {
  formatReportPeriodButtons();
  el.reportLoadBtn.disabled = state.reportLoading;
  el.reportLoadBtn.textContent = state.reportLoading ? 'Načítavam…' : 'Načítať report';
  el.reportMeta.classList.remove('is-error');

  if (state.reportLoading) {
    el.reportMeta.textContent = 'Generujem report za posledných ' + state.reportPeriodDays + ' dní…';
    return;
  }

  const data = state.reportData;
  if (!data || !data.summary) {
    el.reportSummary.hidden = true;
    el.reportSummary.textContent = '';
    el.reportNote.hidden = true;
    el.reportNote.textContent = '';
    el.reportActions.hidden = true;
    return;
  }

  const s = data.summary;
  const fromLbl = typeof data.fromDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.fromDate)
    ? formatShortDate(data.fromDate)
    : (data.fromDate || '');
  const toLbl = typeof data.toDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.toDate)
    ? formatShortDate(data.toDate)
    : (data.toDate || '');
  const metaParts = [];
  if (s.clientLabel) metaParts.push(s.clientLabel);
  if (fromLbl && toLbl) metaParts.push(fromLbl + ' – ' + toLbl);
  metaParts.push((data.periodDays || state.reportPeriodDays) + ' dní');
  el.reportMeta.textContent = metaParts.join(' · ');

  el.reportSummary.textContent = '';
  const avgW = toFiniteOrNull(s.avgWeightKg);
  const chgW = toFiniteOrNull(s.weightChangeKg);
  const weightDays = toFiniteOrNull(s.loggedWeightDays);
  const weightSub = chgW !== null
    ? 'Zmena ' + formatSignedDecimal(chgW, 'kg') + (weightDays !== null ? ' · ' + weightDays + ' dní' : '')
    : (weightDays !== null ? weightDays + ' meraní' : '');
  const weightTone = chgW !== null ? (chgW < 0 ? 'is-good' : (chgW > 0.3 ? 'is-warn' : '')) : '';
  appendReportStatCard(
    el.reportSummary,
    'Priem. hmotnosť',
    avgW !== null ? formatWeight(avgW) + ' kg' : '—',
    weightSub,
    weightTone
  );

  const avgKcal = toFiniteOrNull(s.avgKcal);
  const kcalDays = toFiniteOrNull(s.loggedKcalDays);
  appendReportStatCard(
    el.reportSummary,
    'Priem. kalórie',
    avgKcal !== null ? formatNum(avgKcal) + ' kcal' : '—',
    kcalDays !== null ? kcalDays + ' zapísaných dní' : '',
    ''
  );

  const avgSteps = toFiniteOrNull(s.avgSteps);
  appendReportStatCard(
    el.reportSummary,
    'Priem. kroky',
    avgSteps !== null ? formatNum(avgSteps) : '—',
    state.goal ? 'Cieľ ' + formatNum(state.goal) : '',
    avgSteps !== null && avgSteps >= state.goal ? 'is-good' : ''
  );

  const tdee = toFiniteOrNull(s.estimatedTdeeKcal);
  appendReportStatCard(
    el.reportSummary,
    'Odhad TDEE',
    tdee !== null ? formatNum(tdee) + ' kcal' : '—',
    formatConfidenceLabel(s.tdeeConfidence),
    ''
  );

  const latestNavel = toFiniteOrNull(s.latestNavelCm);
  const chgNavel = toFiniteOrNull(s.navelChangeCm);
  appendReportStatCard(
    el.reportSummary,
    'Obvod pupka',
    latestNavel !== null ? formatWeight(latestNavel) + ' cm' : '—',
    chgNavel !== null ? 'Zmena ' + formatSignedDecimal(chgNavel, 'cm') : 'Týždenné meranie',
    chgNavel !== null ? (chgNavel < 0 ? 'is-good' : '') : ''
  );

  const jumpCount = toFiniteOrNull(s.retentionJumpCount);
  appendReportStatCard(
    el.reportSummary,
    'Skoky retencie',
    jumpCount !== null ? String(jumpCount) : '0',
    'dní so skokom váhy',
    jumpCount !== null && jumpCount > 0 ? 'is-warn' : ''
  );

  const wSets = toFiniteOrNull(s.workingSetsCount);
  const wVol = toFiniteOrNull(s.workingVolumeLoadKg);
  const sSessions = toFiniteOrNull(s.strengthSessionsCount);
  const plannedWk = toFiniteOrNull(s.plannedWorkoutsPerWeek);
  if (wSets !== null || wVol !== null || sSessions !== null) {
    const trValue = wVol !== null
      ? formatNum(Math.round(wVol)) + ' kg'
      : (wSets !== null ? formatNum(wSets) + ' sérií' : formatNum(sSessions || 0) + ' tr.');
    const subParts = [];
    if (sSessions !== null) {
      subParts.push(sSessions + ' tr.' + (plannedWk !== null ? ' (plán ' + plannedWk + '/týž.)' : ''));
    }
    if (wSets !== null) subParts.push(wSets + ' prac. sérií');
    appendReportStatCard(
      el.reportSummary,
      'Silový tréning',
      trValue,
      subParts.join(' · '),
      sSessions !== null && sSessions > 0 ? 'is-good' : ''
    );
  }

  el.reportSummary.hidden = false;

  el.reportNote.textContent = '';
  const noteParts = [];
  if (data.emailSent) noteParts.push('Report bol odoslaný e-mailom.');
  let safeDriveUrl = null;
  if (typeof data.driveFileUrl === 'string' && data.driveFileUrl.trim()) {
    try {
      const parsed = new URL(data.driveFileUrl.trim());
      if (parsed.protocol === 'https:') safeDriveUrl = parsed.toString();
    } catch (_) {}
  }
  if (noteParts.length > 0 || safeDriveUrl) {
    if (noteParts.length > 0) {
      const span = document.createElement('span');
      span.textContent = noteParts.join(' ') + (safeDriveUrl ? ' ' : '');
      el.reportNote.appendChild(span);
    }
    if (safeDriveUrl) {
      const a = document.createElement('a');
      a.href = safeDriveUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Uložené na Google Drive';
      el.reportNote.appendChild(a);
    }
    el.reportNote.hidden = false;
  } else {
    el.reportNote.hidden = true;
  }

  const hasHtml = typeof data.html === 'string' && data.html.trim().length > 0;
  el.reportActions.hidden = !hasHtml;
}

function openReportModal() {
  if (!state.config) return;
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  el.reportModalBackdrop.hidden = false;
  renderReportView();
  pushHistoryOverlay('report');
}

function closeReportModal(fromPopState) {
  if (el.reportModalBackdrop.hidden) return;
  el.reportModalBackdrop.hidden = true;
  if (fromPopState) {
    removeOverlayFromStack('report');
  } else {
    popHistoryOverlay('report');
  }
}

async function loadReport() {
  if (!state.config || state.reportLoading) return;
  if (!navigator.onLine) {
    el.reportMeta.textContent = 'Report vyžaduje internetové pripojenie.';
    el.reportMeta.classList.add('is-error');
    return;
  }
  state.reportLoading = true;
  renderReportView();
  try {
    const data = await apiCall(state.config, {
      action: 'report',
      days: state.reportPeriodDays === 30 ? 30 : 14
    });
    state.reportData = data || null;
    state.reportLoading = false;
    renderReportView();
  } catch (err) {
    state.reportLoading = false;
    if (err instanceof AuthError) {
      closeReportModal(false);
      showSetup('Neplatný alebo zmenený token. Prihlás sa znova.', false);
      return;
    }
    renderReportView();
    el.reportMeta.textContent = err && err.message ? err.message : 'Nepodarilo sa načítať report.';
    el.reportMeta.classList.add('is-error');
  }
}

function downloadReportHtml() {
  const data = state.reportData;
  if (!data || typeof data.html !== 'string' || !data.html.trim()) return;
  const filename = sanitizeReportFilename(data.filename);
  const blob = new Blob([data.html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast('Report stiahnutý');
}

function handleShortcuts() {
  try {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const quickParam = params.get('quick');
    if (!tabParam && !quickParam) return;

    window.history.replaceState({}, document.title, window.location.pathname);

    if (tabParam === 'day') {
      state.activeTab = 'day';
      state.activeKey = state.todayKey;
    } else if (tabParam === 'training' && isModuleEnabled('training')) {
      state.activeTab = 'training';
      state.activeKey = state.todayKey;
    }

    if (quickParam === 'add1000' && state.hasSnapshot) {
      state.activeTab = 'steps';
      state.activeKey = state.todayKey;
      handleAddDelta(1000, state.todayKey);
    }
  } catch (_) {}
}

// Event bindings
el.setupForm.addEventListener('submit', async e => {
  e.preventDefault();
  el.setupError.hidden = true;

  const normalizedUrl = normalizeApiUrl(el.apiUrlInput.value);
  if (!normalizedUrl) {
    el.setupError.textContent = 'Zadaj platnú adresu https://script.google.com/macros/s/.../exec.';
    el.setupError.hidden = false;
    return;
  }

  const token = el.tokenInput.value.trim();
  if (token.length < MIN_TOKEN_LENGTH) {
    el.setupError.textContent = 'Token musí mať aspoň ' + MIN_TOKEN_LENGTH + ' znakov.';
    el.setupError.hidden = false;
    return;
  }

  const candidate = { apiUrl: normalizedUrl, token: token };
  el.setupSaveBtn.disabled = true;
  el.setupSaveBtn.textContent = 'Overujem…';

  try {
    const data = await apiCall(candidate, { action: 'get' });
    saveConfig(candidate);
    state.config = candidate;
    el.tokenInput.value = '';
    showApp();
    applyServerSnapshot(data);
    setSync('Uložené', 'ok');
    render();
    showToast('Pripojené');
    if (state.queue.length > 0) flushQueue();
  } catch (err) {
    el.setupError.textContent = err && err.message ? err.message : 'Overenie zlyhalo.';
    el.setupError.hidden = false;
  } finally {
    el.setupSaveBtn.disabled = false;
    el.setupSaveBtn.textContent = 'Uložiť a pripojiť';
  }
});

el.setupCancelBtn.addEventListener('click', () => {
  if (state.config) showApp();
});

el.setupClearBtn.addEventListener('click', () => {
  clearConfig();
  showSetup('', false);
  showToast('Token vymazaný z mobilu');
});

el.reportBtn.addEventListener('click', () => {
  vibrate(6);
  openReportModal();
});
el.settingsBtn.addEventListener('click', () => showSetup('', true));
el.refreshBtn.addEventListener('click', () => {
  vibrate(8);
  loadData(false);
  if (window.KrokyTraining && typeof window.KrokyTraining.onRefresh === 'function') {
    window.KrokyTraining.onRefresh();
  }
});

el.reportCloseBtn.addEventListener('click', () => closeReportModal(false));
el.reportModalBackdrop.addEventListener('click', e => {
  if (e.target === el.reportModalBackdrop) closeReportModal(false);
});
el.reportPeriod14Btn.addEventListener('click', () => {
  if (state.reportPeriodDays === 14) return;
  vibrate(6);
  state.reportPeriodDays = 14;
  state.reportData = null;
  el.reportMeta.textContent = 'Vybrané obdobie 14 dní — klikni Načítať report.';
  renderReportView();
});
el.reportPeriod30Btn.addEventListener('click', () => {
  if (state.reportPeriodDays === 30) return;
  vibrate(6);
  state.reportPeriodDays = 30;
  state.reportData = null;
  el.reportMeta.textContent = 'Vybrané obdobie 30 dní — klikni Načítať report.';
  renderReportView();
});
el.reportLoadBtn.addEventListener('click', () => {
  vibrate(8);
  loadReport();
});
el.reportDownloadBtn.addEventListener('click', () => {
  vibrate(8);
  downloadReportHtml();
});

el.tabToday.addEventListener('click', () => switchActiveDate(state.todayKey));
el.tabYesterday.addEventListener('click', () => switchActiveDate(state.yesterdayKey));

el.missingBanner.addEventListener('click', () => {
  if (!state.yesterdayKey) return;
  const yDay = getEffectiveDay(state.yesterdayKey);
  const yMiss = getMissingFields(yDay);
  state.activeKey = state.yesterdayKey;
  if (yMiss.length === 1 && yMiss[0] === 'kroky') {
    state.activeTab = 'steps';
  } else {
    state.activeTab = 'day';
  }
  render();
});

el.navSteps.addEventListener('click', () => switchTab('steps'));
el.navDay.addEventListener('click', () => switchTab('day'));
if (el.navTraining) {
  el.navTraining.addEventListener('click', () => switchTab('training'));
}

el.modeSimpleBtn.addEventListener('click', () => {
  vibrate(6);
  switchDayMode('simple');
});
el.modeDetailedBtn.addEventListener('click', () => {
  vibrate(6);
  switchDayMode('detailed');
});

el.stepCountBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('steps');
});

el.stepButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const delta = parseInt(btn.dataset.delta, 10);
    handleAddDelta(delta);
  });
});

// Karty režimu Jednoduché -> spodný editor
el.simpleCards.forEach(card => {
  card.addEventListener('click', () => {
    if (!state.hasSnapshot) return;
    vibrate(8);
    openSimpleEditor(card.dataset.editor, card);
  });
});

el.simpleEditorBackdrop.addEventListener('click', () => closeSimpleEditor(false));
el.editorDoneBtn.addEventListener('click', () => {
  vibrate(6);
  closeSimpleEditor(false);
});

el.editorValueBtn.addEventListener('click', () => {
  if (!state.editorField) return;
  if (state.editorField === 'weight') openModal('weight');
  else if (state.editorField === 'sleepDuration') openModal('sleep');
  else if (state.editorField === 'restingHr') openModal('hr');
  else if (state.editorField === 'kcal') openModal('kcal');
  else if (state.editorField === 'proteinG') openModal('protein');
  else if (state.editorField === 'navelCm') openModal('navel');
});

// Ovládanie režimu Podrobné (okamžité automatické uloženie)
document.querySelectorAll('[data-weight-delta]').forEach(btn => {
  btn.addEventListener('click', () => adjustWeight(parseFloat(btn.dataset.weightDelta)));
});

el.weightValueBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('weight');
});

document.querySelectorAll('[data-kcal-delta]').forEach(btn => {
  btn.addEventListener('click', () => adjustKcal(parseInt(btn.dataset.kcalDelta, 10)));
});

el.kcalValueBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('kcal');
});

document.querySelectorAll('[data-sleep-delta]').forEach(btn => {
  btn.addEventListener('click', () => adjustSleepDuration(parseInt(btn.dataset.sleepDelta, 10)));
});

el.sleepValueBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('sleep');
});

el.ratingBtns.forEach(btn => {
  btn.addEventListener('click', () => toggleSleepQuality(parseInt(btn.dataset.rating, 10)));
});

document.querySelectorAll('[data-protein-delta]').forEach(btn => {
  btn.addEventListener('click', () => adjustProtein(parseInt(btn.dataset.proteinDelta, 10)));
});

el.proteinValueBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('protein');
});

document.querySelectorAll('[data-hr-delta]').forEach(btn => {
  btn.addEventListener('click', () => adjustRestingHr(parseInt(btn.dataset.hrDelta, 10)));
});

el.hrValueBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('hr');
});

document.querySelectorAll('[data-navel-delta]').forEach(btn => {
  btn.addEventListener('click', () => adjustNavel(parseFloat(btn.dataset.navelDelta)));
});

el.navelValueBtn.addEventListener('click', () => {
  if (!state.hasSnapshot) return;
  openModal('navel');
});

// Príznaky retencie (1-tap auto-save)
el.flagBtns.forEach(btn => {
  btn.addEventListener('click', () => toggleRetentionFlag(btn.dataset.flag));
});

// Aktivita a tréning (Relax nikdy nevynucuje Full Body A/B/C)
el.activityBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.hasSnapshot) return;
    const act = btn.dataset.activity;
    const current = getEffectiveDay(state.activeKey);
    let patch;
    let label;

    if (act === 'Silový trening') {
      const wLabel = current.workoutLabel || defaultWorkoutForDate(state.activeKey);
      patch = { activity: 'Silový trening', training: true, workoutLabel: wLabel };
      label = 'Silový · ' + wLabel;
    } else if (act === 'Kardio') {
      patch = { activity: 'Kardio', training: true, workoutLabel: null };
      label = 'Aktivita: Kardio';
    } else {
      patch = { activity: 'Relax', training: false, workoutLabel: null };
      label = 'Aktivita: Relax';
    }

    vibrate(10);
    applyDayPatch(patch, label, 'Uložené · aktivita');
  });
});

// Modál presného vstupu
el.modalCancelBtn.addEventListener('click', () => closeModal(false));
el.modalBackdrop.addEventListener('click', e => {
  if (e.target === el.modalBackdrop) closeModal(false);
});

el.modalClearBtn.addEventListener('click', () => {
  const mode = state.modalMode;
  closeModal(false);
  if (mode === 'weight') {
    applyDayPatch({ weight: null }, 'Hmotnosť vymazaná', 'Uložené · hmotnosť');
  } else if (mode === 'sleep') {
    applyDayPatch({ sleepDuration: null, sleepDurationMin: null }, 'Spánok vymazaný', 'Uložené · spánok');
  } else if (mode === 'hr') {
    applyDayPatch({ restingHr: null }, 'Tep vymazaný', 'Uložené · tep');
  } else if (mode === 'kcal') {
    applyDayPatch({ kcal: null }, 'Kalórie vymazané', 'Uložené · kalórie');
  } else if (mode === 'protein') {
    applyDayPatch({ proteinG: null }, 'Bielkoviny vymazané', 'Uložené · bielkoviny');
  } else if (mode === 'navel') {
    applyDayPatch({ navelCm: null }, 'Obvod pupka vymazaný', 'Uložené · pupok');
  }
});

el.modalForm.addEventListener('submit', e => {
  e.preventDefault();
  const raw = el.modalInput.value.trim();

  if (state.modalMode === 'steps') {
    if (!/^\d+$/.test(raw)) {
      showToast('Zadaj celé nezáporné číslo.');
      return;
    }
    const val = parseInt(raw, 10);
    if (val > state.maxSteps) {
      showToast('Maximum je ' + formatNum(state.maxSteps) + ' krokov.');
      return;
    }
    closeModal(false);
    handleSetSteps(val);
    return;
  }

  if (state.modalMode === 'weight') {
    const num = parseFloat(raw.replace(',', '.'));
    if (!isFinite(num) || num < 30 || num > 250) {
      showToast('Zadaj hmotnosť medzi 30 a 250 kg.');
      return;
    }
    const rounded = Math.round(num * 10) / 10;
    closeModal(false);
    applyDayPatch({ weight: rounded }, 'Hmotnosť: ' + formatWeight(rounded) + ' kg', 'Uložené · hmotnosť');
    return;
  }

  if (state.modalMode === 'sleep') {
    const norm = raw.replace('.', ':');
    const mins = sleepToMinutes(norm);
    if (mins === null) {
      showToast('Zadaj čas vo formáte napr. 7:45.');
      return;
    }
    const formatted = minutesToSleep(mins);
    closeModal(false);
    applyDayPatch({ sleepDuration: formatted, sleepDurationMin: mins }, 'Spánok: ' + formatted, 'Uložené · spánok');
    return;
  }

  if (state.modalMode === 'hr') {
    if (!/^\d+$/.test(raw)) {
      showToast('Zadaj celé číslo.');
      return;
    }
    const hr = parseInt(raw, 10);
    if (hr < 30 || hr > 160) {
      showToast('Tep musí byť medzi 30 a 160 bpm.');
      return;
    }
    closeModal(false);
    applyDayPatch({ restingHr: hr }, 'Pokojový tep: ' + hr + ' bpm', 'Uložené · tep');
    return;
  }

  if (state.modalMode === 'kcal') {
    if (!/^\d+$/.test(raw)) {
      showToast('Zadaj celé nezáporné číslo.');
      return;
    }
    const kcal = parseInt(raw, 10);
    if (kcal < 0 || kcal > 12000) {
      showToast('Kalórie musia byť medzi 0 a 12 000 kcal.');
      return;
    }
    closeModal(false);
    applyDayPatch({ kcal: kcal }, 'Kalórie: ' + formatNum(kcal) + ' kcal', 'Uložené · kalórie');
    return;
  }

  if (state.modalMode === 'protein') {
    if (!/^\d+$/.test(raw)) {
      showToast('Zadaj celé nezáporné číslo.');
      return;
    }
    const protein = parseInt(raw, 10);
    if (protein < 0 || protein > 500) {
      showToast('Bielkoviny musia byť medzi 0 a 500 g.');
      return;
    }
    closeModal(false);
    applyDayPatch({ proteinG: protein }, 'Bielkoviny: ' + formatNum(protein) + ' g', 'Uložené · bielkoviny');
    return;
  }

  if (state.modalMode === 'navel') {
    const num = parseFloat(raw.replace(',', '.'));
    if (!isFinite(num) || num < 40 || num > 200) {
      showToast('Zadaj obvod medzi 40 a 200 cm.');
      return;
    }
    const rounded = Math.round(num * 10) / 10;
    closeModal(false);
    applyDayPatch({ navelCm: rounded }, 'Obvod pupka: ' + formatWeight(rounded) + ' cm', 'Uložené · pupok');
  }
});

el.toastUndoBtn.addEventListener('click', handleUndo);

window.addEventListener('online', () => {
  state.retryAttempt = 0;
  if (state.queue.length > 0) {
    flushQueue();
  } else {
    loadData(true);
  }
});

window.addEventListener('offline', () => {
  clearTimeout(state.retryTimer);
  render();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.config && !el.appView.hidden) {
    if (state.queue.length > 0 && navigator.onLine) {
      flushQueue();
    } else if (navigator.onLine && Date.now() - state.lastLoadedAt > AUTO_REFRESH_MS) {
      loadData(true);
    }
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Bridge pre training.js (a prípadné ďalšie moduly)
window.KrokyApp = {
  getState: () => state,
  getConfig: () => state.config,
  getActiveDateKey: () => state.activeKey,
  getTodayKey: () => state.todayKey,
  getEffectiveDay,
  isModuleEnabled,
  getWorkoutLabels,
  apiCall,
  enqueueTrainingOp,
  showToast,
  vibrate,
  formatNum,
  formatWeight,
  formatShortDate,
  render
};

// Init
state.dayMode = loadDayMode();
state.config = loadConfig();
state.queue = loadQueue();

const cached = loadSnapshot();
if (cached) {
  state.clientLabel = typeof cached.clientLabel === 'string' ? cached.clientLabel.trim() : '';
  state.coachTone = typeof cached.coachTone === 'string' && cached.coachTone.trim() ? cached.coachTone.trim() : 'vecny';
  state.goalType = typeof cached.goalType === 'string' && cached.goalType.trim() ? cached.goalType.trim() : 'rekompozicia';
  state.plannedWorkoutsPerWeek = normalizePlannedWorkouts(cached.plannedWorkoutsPerWeek);
  state.trainingSplit = typeof cached.trainingSplit === 'string' && cached.trainingSplit.trim() ? cached.trainingSplit.trim() : 'Full Body';
  state.workoutLabels = normalizeWorkoutLabels(cached.workoutLabels);
  state.enabledModules = normalizeEnabledModules(cached.enabledModules);
  const cachedGoals = cached.goals && typeof cached.goals === 'object' ? cached.goals : {};
  state.goal = toFiniteOrNull(cachedGoals.steps) || toFiniteOrNull(cached.goal) || 10000;
  state.maxSteps = toFiniteOrNull(cached.maxSteps) || 100000;
  state.goals = {
    steps: state.goal,
    kcal: toFiniteOrNull(cachedGoals.kcal),
    proteinG: toFiniteOrNull(cachedGoals.proteinG)
  };
  state.defaults = normalizeDefaults(cached.defaults);
  const rawDays = cached.days && typeof cached.days === 'object' ? cached.days : {};
  const cachedToday = cached.todayKey || getLocalTodayKey();
  const normalizedDays = {};
  Object.keys(rawDays).forEach(k => {
    normalizedDays[k] = normalizeDayObject(rawDays[k], k, cachedToday);
  });
  state.serverDays = normalizedDays;
  state.lastLoadedAt = cached.savedAt || 0;
  state.hasSnapshot = true;
  rebuildDateWindow(cached.todayKey);
}

if (state.config) {
  showApp();
  if (state.hasSnapshot) {
    handleShortcuts();
    render();
    if (state.activeTab === 'training' && window.KrokyTraining && typeof window.KrokyTraining.onTabActivated === 'function') {
      window.KrokyTraining.onTabActivated();
    }
  } else {
    rebuildDateWindow(null);
    render();
  }
  loadData(state.hasSnapshot);
} else {
  showSetup('', false);
}
