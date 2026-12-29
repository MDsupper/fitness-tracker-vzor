(function () {
  'use strict';

  const STORAGE_TRAINING_KEY = 'steps_pwa_training_v1';
  const DEFAULT_WORKOUT_LABELS = ['Full Body A', 'Full Body B', 'Full Body C'];
  const SET_TYPES = ['working', 'warmup', 'backoff', 'drop'];
  const RPE_OPTIONS = ['', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'];
  const WEIGHT_STEPS = [2.5, 1, 5, 0.5];
  const RING_CIRCUMFERENCE = 69.115;
  const SET_TYPE_META = {
    working: { short: 'W', label: 'Pracovná séria', cls: 'is-working' },
    warmup: { short: 'R', label: 'Rozcvička', cls: 'is-warmup' },
    backoff: { short: 'B', label: 'Back-off séria', cls: 'is-backoff' },
    drop: { short: 'D', label: 'Drop séria', cls: 'is-drop' }
  };

  let ui = null;
  let initialized = false;
  let hasFetchedThisSession = false;
  let isLoading = false;
  let statusKind = '';
  let statusText = '';
  let showRetry = false;
  let manageModalOpen = false;
  let currentExIdx = 0;
  let expandedSetKeys = {};
  let expandedSettingKeys = {};
  let expandedNoteKeys = {};
  let expandedWarmupKeys = {};
  let expandedPlannedKeys = {};
  let saveTimer = null;
  let audioCtx = null;
  let wakeLockSentinel = null;
  let wakeLockRequesting = false;

  let store = loadStore();

  const ACTIVITY_TYPES = ['Domáci pohyb', 'Kardio', 'Iný šport'];
  const EFFORT_LABELS = ['', 'Veľmi ľahké', 'Ľahké', 'Stredné', 'Náročné', 'Maximum'];
  let activityDrafts = {};
  let activityStatusKind = '';
  let activityStatusText = '';

  const timer = {
    active: false,
    paused: false,
    doneFlash: false,
    warningPlayed: false,
    endsAt: 0,
    remainingMs: 0,
    totalSec: 90,
    label: '',
    intervalId: null,
    doneTimeoutId: null
  };

  function getApp() {
    return window.KrokyApp || null;
  }

  function defaultPrefs() {
    return {
      stepViewMode: 'step',
      roundingMode: 'exact',
      weightStepIdx: 0,
      soundOn: true,
      vibrateOn: true,
      timerVolume: 85,
      aodMode: 'auto'
    };
  }

  function sanitizePrefs(raw) {
    const base = defaultPrefs();
    if (!raw || typeof raw !== 'object') return base;
    base.stepViewMode = raw.stepViewMode === 'all' ? 'all' : 'step';
    base.roundingMode = raw.roundingMode === 'plates' ? 'plates' : 'exact';
    const stepIdx = parseIntValue(raw.weightStepIdx);
    base.weightStepIdx = (stepIdx !== null && stepIdx >= 0 && stepIdx < WEIGHT_STEPS.length) ? stepIdx : 0;
    base.soundOn = raw.soundOn !== false;
    base.vibrateOn = raw.vibrateOn !== false;
    const vol = parseIntValue(raw.timerVolume);
    base.timerVolume = vol !== null ? Math.max(0, Math.min(100, vol)) : 85;
    base.aodMode = (raw.aodMode === 'on' || raw.aodMode === 'off' || raw.aodMode === 'auto') ? raw.aodMode : 'auto';
    return base;
  }

  function getPrefs() {
    if (!store.prefs || typeof store.prefs !== 'object') {
      store.prefs = defaultPrefs();
    }
    return store.prefs;
  }

  function getWeightStep() {
    const prefs = getPrefs();
    const idx = Math.max(0, Math.min(WEIGHT_STEPS.length - 1, prefs.weightStepIdx || 0));
    return WEIGHT_STEPS[idx];
  }

  function vibrateIfAllowed(pattern) {
    if (!getPrefs().vibrateOn) return false;
    const app = getApp();
    if (app && typeof app.vibrate === 'function') {
      app.vibrate(pattern);
      return true;
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        return Boolean(navigator.vibrate(pattern));
      }
    } catch (_) {}
    return false;
  }

  function getActivityProfile() {
    const app = getApp();
    if (app && typeof app.getProfile === 'function') {
      const p = app.getProfile();
      if (p && typeof p.activityProfile === 'string') {
        return p.activityProfile;
      }
    }
    return 'steps_only';
  }

  function isTrainingModuleEnabled() {
    const app = getApp();
    if (app && typeof app.isModuleEnabled === 'function') {
      return app.isModuleEnabled('training');
    }
    return true;
  }

  function getDefaultActivityType(profile) {
    return profile === 'other_sport' ? 'Iný šport' : 'Domáci pohyb';
  }

  function getOrCreateActivityDraft(dateKey) {
    const profile = getActivityProfile();
    if (dateKey && activityDrafts[dateKey]) {
      return activityDrafts[dateKey];
    }
    const app = getApp();
    const day = app && typeof app.getEffectiveDay === 'function' ? app.getEffectiveDay(dateKey) : null;
    const existingType = day && ACTIVITY_TYPES.indexOf(day.activity) !== -1 ? day.activity : null;
    const draft = {
      activityType: existingType || getDefaultActivityType(profile),
      durationMin: day && day.activityDurationMin ? String(day.activityDurationMin) : '',
      effort: day && day.activityEffort ? Number(day.activityEffort) : null,
      painNote: day && day.activityPainNote ? String(day.activityPainNote) : ''
    };
    if (dateKey) activityDrafts[dateKey] = draft;
    return draft;
  }

  function setActivityStatus(kind, text) {
    activityStatusKind = kind || '';
    activityStatusText = text || '';
    renderActivityStatus();
  }

  function renderActivityStatus() {
    if (!ui || !ui.activityStatusBox) return;
    if (!activityStatusText) {
      ui.activityStatusBox.hidden = true;
      return;
    }
    ui.activityStatusBox.hidden = false;
    ui.activityStatusBox.className = 'training-status-box' + (activityStatusKind ? ' is-' + activityStatusKind : '');
    ui.activityStatusText.textContent = activityStatusText;
  }

  function renderActivityForm() {
    if (!ui || !ui.activityFormWrap) return;
    const app = getApp();
    const dateKey = getActiveDateKey();
    const draft = getOrCreateActivityDraft(dateKey);

    ui.activityDateLabel.textContent = (app && /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
      ? app.formatShortDate(dateKey)
      : dateKey;

    ui.activityTypeBtns.forEach(btn => {
      const active = draft.activityType === btn.dataset.actType;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (document.activeElement !== ui.activityDurationInput) {
      ui.activityDurationInput.value = draft.durationMin !== undefined && draft.durationMin !== null
        ? String(draft.durationMin)
        : '';
    }

    ui.activityEffortBtns.forEach(btn => {
      const eff = parseInt(btn.dataset.effort, 10);
      const active = draft.effort === eff;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    ui.activityEffortHint.textContent = draft.effort
      ? draft.effort + '/5 · ' + (EFFORT_LABELS[draft.effort] || '')
      : 'nevyplnené';

    if (document.activeElement !== ui.activityPainInput) {
      ui.activityPainInput.value = draft.painNote || '';
    }

    renderActivityStatus();

    const day = app && typeof app.getEffectiveDay === 'function' ? app.getEffectiveDay(dateKey) : null;
    if (day && day.activity && (day.activityDurationMin || day.activityEffort || day.activityPainNote)) {
      const parts = [day.activity];
      if (day.activityDurationMin) parts.push(day.activityDurationMin + ' min');
      if (day.activityEffort) parts.push('náročnosť ' + day.activityEffort + '/5');
      if (day.activityPainNote) parts.push('pozn.: ' + day.activityPainNote);
      ui.activitySavedSummary.textContent = parts.join(' · ');
      ui.activityCurrentCard.hidden = false;
    } else {
      ui.activityCurrentCard.hidden = true;
      ui.activitySavedSummary.textContent = '';
    }
  }

  function handleSaveActivity() {
    const app = getApp();
    if (!app) return;
    const dateKey = getActiveDateKey();
    const draft = getOrCreateActivityDraft(dateKey);

    const activityType = ACTIVITY_TYPES.indexOf(draft.activityType) !== -1
      ? draft.activityType
      : getDefaultActivityType(getActivityProfile());

    const durRaw = ui.activityDurationInput ? ui.activityDurationInput.value.trim() : String(draft.durationMin || '').trim();
    const durVal = parseIntValue(durRaw);
    if (durVal === null || durVal < 1 || durVal > 600) {
      app.showToast('Zadaj trvanie od 1 do 600 minút.');
      if (ui.activityDurationInput) ui.activityDurationInput.focus();
      return;
    }

    const effVal = draft.effort !== null && draft.effort !== undefined ? parseIntValue(draft.effort) : null;
    if (effVal === null || effVal < 1 || effVal > 5) {
      app.showToast('Vyber náročnosť od 1 do 5.');
      return;
    }

    const painRaw = ui.activityPainInput ? ui.activityPainInput.value.trim().slice(0, 200) : String(draft.painNote || '').trim().slice(0, 200);
    draft.activityType = activityType;
    draft.durationMin = String(durVal);
    draft.effort = effVal;
    draft.painNote = painRaw;

    const payload = {
      activityType: activityType,
      durationMin: durVal,
      effort: effVal,
      painNote: painRaw || ''
    };

    app.vibrate(12);
    setActivityStatus('ok', 'Pohyb pridaný do fronty uloženia…');
    if (typeof app.enqueueActivityOp === 'function') {
      app.enqueueActivityOp(dateKey, payload, activityType + ' · ' + durVal + ' min');
    }
    renderActivityForm();
  }

  function handleActivitySavedEvent(ev) {
    const res = ev && ev.detail ? ev.detail : null;
    const day = res && res.day ? res.day : null;
    if (day && day.key) {
      delete activityDrafts[day.key];
    }
    const labelParts = [];
    if (day && day.activity) labelParts.push(day.activity);
    if (day && day.activityDurationMin) labelParts.push(day.activityDurationMin + ' min');
    if (day && day.activityEffort) labelParts.push('náročnosť ' + day.activityEffort + '/5');
    setActivityStatus('ok', labelParts.length > 0 ? 'Uložené: ' + labelParts.join(' · ') : 'Pohyb uložený.');
    if (ui) renderActivityForm();
  }

  function defaultStore() {
    return {
      version: 1,
      fetchedAt: 0,
      hasCustomLabels: false,
      plannedWorkoutsPerWeek: 3,
      trainingSplit: 'Full Body',
      workoutLabels: DEFAULT_WORKOUT_LABELS.slice(),
      program: {},
      lastByWorkout: {},
      recentSessions: [],
      drafts: {},
      planned: {},
      equipmentSettings: {},
      prefs: defaultPrefs()
    };
  }

  function normalizeLabels(raw) {
    let arr = [];
    if (Array.isArray(raw)) arr = raw;
    else if (typeof raw === 'string' && raw.trim()) arr = raw.split(',');
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const s = typeof arr[i] === 'string' ? arr[i].trim().slice(0, 60) : '';
      if (s && out.indexOf(s) === -1) out.push(s);
    }
    return out;
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_TRAINING_KEY);
      if (!raw) return defaultStore();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaultStore();
      return {
        version: 1,
        fetchedAt: Number(parsed.fetchedAt) || 0,
        hasCustomLabels: Boolean(parsed.hasCustomLabels),
        plannedWorkoutsPerWeek: isFinite(Number(parsed.plannedWorkoutsPerWeek))
          ? Math.max(0, Math.min(14, Math.round(Number(parsed.plannedWorkoutsPerWeek))))
          : 3,
        trainingSplit: typeof parsed.trainingSplit === 'string' && parsed.trainingSplit.trim()
          ? parsed.trainingSplit.trim()
          : 'Full Body',
        workoutLabels: normalizeLabels(parsed.workoutLabels).length > 0
          ? normalizeLabels(parsed.workoutLabels)
          : DEFAULT_WORKOUT_LABELS.slice(),
        program: parsed.program && typeof parsed.program === 'object' ? parsed.program : {},
        lastByWorkout: parsed.lastByWorkout && typeof parsed.lastByWorkout === 'object' ? parsed.lastByWorkout : {},
        recentSessions: Array.isArray(parsed.recentSessions) ? parsed.recentSessions : [],
        drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
        planned: sanitizePlannedMap(parsed.planned),
        equipmentSettings: sanitizeEquipmentSettingsMap(parsed.equipmentSettings),
        prefs: sanitizePrefs(parsed.prefs)
      };
    } catch (_) {
      return defaultStore();
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_TRAINING_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function scheduleSaveStore() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveStore();
    }, 180);
  }

  function flushSaveStore() {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
      saveStore();
    }
  }

  function parseDecimal(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number') return isFinite(raw) ? raw : null;
    const s = String(raw).trim().replace(',', '.');
    if (!s) return null;
    const n = Number(s);
    return isFinite(n) ? n : null;
  }

  function parseIntValue(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number') return isFinite(raw) ? Math.round(raw) : null;
    const s = String(raw).trim();
    if (!s) return null;
    if (!/^-?\d+$/.test(s)) return null;
    const n = parseInt(s, 10);
    return isFinite(n) ? n : null;
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function roundWarmupWeight(rawWeight) {
    if (!isFinite(rawWeight) || rawWeight <= 0) return 0;
    if (getPrefs().roundingMode === 'plates') {
      return round1(Math.round(rawWeight / 2.5) * 2.5);
    }
    return round1(rawWeight);
  }

  function formatLoad(n) {
    if (n === null || n === undefined || !isFinite(n)) return '';
    return Number(n) % 1 === 0 ? String(Math.round(n)) : Number(n).toFixed(1).replace('.', ',');
  }

  function formatVolume(val) {
    const app = getApp();
    const rounded = Math.round(val || 0);
    return (app ? app.formatNum(rounded) : String(rounded)) + ' kg';
  }

  function formatTimer(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function genSessionId(dateKey) {
    const rand = Math.random().toString(36).slice(2, 8);
    return 'tr_' + (dateKey || 'day').replace(/[^0-9]/g, '') + '_' + rand;
  }

  function genUid() {
    return 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function getActiveDateKey() {
    const app = getApp();
    return (app && app.getActiveDateKey()) || (app && app.getTodayKey()) || '';
  }

  function getWorkoutChipLabels() {
    const storeLabels = normalizeLabels(store.workoutLabels);
    const progKeys = store.program && typeof store.program === 'object' ? Object.keys(store.program) : [];
    const useStoreOnly = progKeys.length > 0 || store.fetchedAt > 0 || Boolean(store.hasCustomLabels);
    const out = [];
    if (useStoreOnly) {
      storeLabels.concat(progKeys).forEach(lbl => {
        const clean = typeof lbl === 'string' ? lbl.trim().slice(0, 60) : '';
        if (clean && out.indexOf(clean) === -1) out.push(clean);
      });
    } else {
      const app = getApp();
      const appLabels = app && typeof app.getWorkoutLabels === 'function' ? normalizeLabels(app.getWorkoutLabels()) : [];
      appLabels.concat(storeLabels).forEach(lbl => {
        const clean = typeof lbl === 'string' ? lbl.trim().slice(0, 60) : '';
        if (clean && out.indexOf(clean) === -1) out.push(clean);
      });
    }
    return out.length > 0 ? out : DEFAULT_WORKOUT_LABELS.slice();
  }

  function normalizeExerciseName(raw) {
    if (typeof raw !== 'string') return '';
    return raw
      .trim()
      .toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/\s*-\s*/g, ' - ')
      .replace(/\s+/g, ' ');
  }

  function snapRpeToOption(rawVal) {
    const n = parseDecimal(rawVal);
    if (n === null || !isFinite(n)) return '';
    const clamped = Math.max(6, Math.min(10, n));
    const snapped = Math.round(clamped * 2) / 2;
    return snapped % 1 === 0 ? String(Math.round(snapped)) : snapped.toFixed(1);
  }

  function convertTargetRirToRpe(targetRir) {
    const rir = parseDecimal(targetRir);
    if (rir === null || !isFinite(rir)) return '';
    return snapRpeToOption(10 - rir);
  }

  function resolveDefaultSetRpe(existingRpe, targetRpe, targetRir, rpeTouched) {
    if (existingRpe !== null && existingRpe !== undefined && String(existingRpe).trim() !== '') {
      const snappedExisting = snapRpeToOption(existingRpe);
      return snappedExisting !== '' ? snappedExisting : String(existingRpe).trim();
    }
    if (rpeTouched) return '';
    if (targetRpe !== null && targetRpe !== undefined && String(targetRpe).trim() !== '') {
      const fromTargetRpe = snapRpeToOption(targetRpe);
      if (fromTargetRpe !== '') return fromTargetRpe;
    }
    if (targetRir !== null && targetRir !== undefined && String(targetRir).trim() !== '') {
      return convertTargetRirToRpe(targetRir);
    }
    return '';
  }

  // Podporuje Array formát z Code.gs groupSetsIntoSessions, objektový slovník aj ploché pole sets.
  // Striktne filtruje výhradne set_type === 'working' a páruje cez normalizeExerciseName.
  function extractWorkingSetsFromSession(entry, targetNorm, fallbackWorkoutLabel) {
    if (!entry || !targetNorm) return { date: null, workoutLabel: fallbackWorkoutLabel || null, sets: [] };

    let date = null;
    let entryWorkoutLabel = fallbackWorkoutLabel || null;
    let rawSets = [];

    if (Array.isArray(entry)) {
      rawSets = entry;
    } else if (typeof entry === 'object') {
      date = entry.dateKey || entry.date || null;
      if (typeof entry.workoutLabel === 'string' && entry.workoutLabel.trim()) {
        entryWorkoutLabel = entry.workoutLabel.trim();
      } else if (typeof entry.workout_label === 'string' && entry.workout_label.trim()) {
        entryWorkoutLabel = entry.workout_label.trim();
      }

      if (Array.isArray(entry.exercises)) {
        entry.exercises.forEach(item => {
          if (!item || typeof item !== 'object') return;
          const itemRawName = item.exerciseName !== undefined ? item.exerciseName : item.exercise_name;
          if (normalizeExerciseName(itemRawName) === targetNorm && Array.isArray(item.sets)) {
            rawSets = rawSets.concat(item.sets);
          }
        });
      } else if (entry.exercises && typeof entry.exercises === 'object') {
        Object.keys(entry.exercises).forEach(k => {
          if (normalizeExerciseName(k) === targetNorm && Array.isArray(entry.exercises[k])) {
            rawSets = rawSets.concat(entry.exercises[k]);
          }
        });
      }
      if (rawSets.length === 0 && Array.isArray(entry.sets)) {
        rawSets = entry.sets;
      }
    }

    const workingSets = [];
    for (let i = 0; i < rawSets.length; i++) {
      const s = rawSets[i];
      if (!s || typeof s !== 'object') continue;
      const rawName = s.exerciseName !== undefined ? s.exerciseName : s.exercise_name;
      if (typeof rawName === 'string' && rawName.trim() && normalizeExerciseName(rawName) !== targetNorm) {
        continue;
      }
      const rawType = s.setType !== undefined ? s.setType : s.set_type;
      const setType = typeof rawType === 'string' && rawType.trim() ? rawType.trim().toLowerCase() : 'working';
      if (setType !== 'working') continue;

      const rawLoad = s.loadKg !== undefined ? s.loadKg : s.load_kg;
      const loadVal = parseDecimal(rawLoad);
      const repsVal = parseIntValue(s.reps);
      const setDate = s.dateKey || s.date || date || null;
      const setWorkout = (typeof s.workoutLabel === 'string' && s.workoutLabel.trim())
        ? s.workoutLabel.trim()
        : ((typeof s.workout_label === 'string' && s.workout_label.trim()) ? s.workout_label.trim() : entryWorkoutLabel);

      workingSets.push({
        loadKg: loadVal !== null ? round1(loadVal) : null,
        reps: repsVal,
        setType: 'working',
        setNo: parseIntValue(s.setNo !== undefined ? s.setNo : s.set_no),
        date: setDate,
        workoutLabel: setWorkout
      });
    }

    if (!date && workingSets.length > 0) {
      date = workingSets[workingSets.length - 1].date || null;
    }

    return { date: date, workoutLabel: entryWorkoutLabel, sets: workingSets };
  }

  function computeExerciseHistory(workoutLabel, exerciseName, historySource) {
    const empty = {
      date: null,
      workoutLabel: null,
      lastSets: [],
      lastSet: null,
      lastWeight: null,
      lastRepsText: '',
      pr: null,
      prWeight: null,
      prReps: null,
      prVolumeKg: null
    };
    const targetNorm = normalizeExerciseName(exerciseName);
    if (!targetNorm) return empty;

    const srcStore = historySource && typeof historySource === 'object' ? historySource : store;
    const targetWorkoutNorm = typeof workoutLabel === 'string' ? workoutLabel.trim().toLowerCase() : '';

    // Zbieraj všetky zdroje histórie Sets (lastByWorkout, recentSessions aj prípadné ploché pole sets)
    const candidates = [];
    if (srcStore.lastByWorkout && typeof srcStore.lastByWorkout === 'object') {
      Object.keys(srcStore.lastByWorkout).forEach(k => {
        const entry = srcStore.lastByWorkout[k];
        if (!entry) return;
        const extracted = extractWorkingSetsFromSession(entry, targetNorm, k);
        if (extracted.sets.length > 0) {
          candidates.push(extracted);
        }
      });
    }

    const sessions = Array.isArray(srcStore.recentSessions) ? srcStore.recentSessions : [];
    for (let i = 0; i < sessions.length; i++) {
      const ses = sessions[i];
      if (!ses) continue;
      const extracted = extractWorkingSetsFromSession(ses, targetNorm, ses.workoutLabel || ses.workout_label || null);
      if (extracted.sets.length > 0) {
        candidates.push(extracted);
      }
    }

    if (Array.isArray(srcStore.sets) && srcStore.sets.length > 0) {
      const byGroup = {};
      srcStore.sets.forEach(row => {
        if (!row || typeof row !== 'object') return;
        const rowName = row.exerciseName !== undefined ? row.exerciseName : row.exercise_name;
        if (normalizeExerciseName(rowName) !== targetNorm) return;
        const dKey = String(row.dateKey || row.date || '');
        const wLbl = String(row.workoutLabel || row.workout_label || '').trim();
        const gKey = dKey + '||' + wLbl;
        if (!byGroup[gKey]) {
          byGroup[gKey] = { date: dKey || null, workoutLabel: wLbl || null, sets: [] };
        }
        byGroup[gKey].sets.push(row);
      });
      Object.keys(byGroup).forEach(gk => {
        const extracted = extractWorkingSetsFromSession(byGroup[gk], targetNorm, byGroup[gk].workoutLabel);
        if (extracted.sets.length > 0) {
          candidates.push(extracted);
        }
      });
    }

    if (candidates.length === 0) return empty;

    // Zoraď od najnovšieho dátumu
    candidates.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    // Prioritizuj rovnaký workout_label; ak chýba, použi najnovší záznam cviku z akéhokoľvek tréningu
    let bestSameWorkout = null;
    let bestAnyWorkout = candidates[0];
    if (targetWorkoutNorm) {
      for (let i = 0; i < candidates.length; i++) {
        const cLbl = typeof candidates[i].workoutLabel === 'string' ? candidates[i].workoutLabel.trim().toLowerCase() : '';
        if (cLbl === targetWorkoutNorm) {
          bestSameWorkout = candidates[i];
          break;
        }
      }
    }
    const bestLast = bestSameWorkout || bestAnyWorkout;

    // Výpočet PR (najvyššie load_kg + najvyšší objem jednej série load_kg × reps) výhradne z working sérií
    let prWeight = null;
    let prReps = null;
    let prDate = null;
    let prVolumeKg = null;

    candidates.forEach(cand => {
      cand.sets.forEach(s => {
        const load = s.loadKg;
        const reps = s.reps !== null ? s.reps : 0;
        if (load === null || load <= 0) return;
        if (prWeight === null || load > prWeight || (load === prWeight && reps > (prReps || 0))) {
          prWeight = round1(load);
          prReps = reps;
          prDate = s.date || cand.date || null;
        }
        if (reps > 0) {
          const vol = round1(load * reps);
          if (prVolumeKg === null || vol > prVolumeKg) {
            prVolumeKg = vol;
          }
        }
      });
    });

    const lastSets = bestLast.sets || [];
    const validLoadSets = lastSets.filter(s => s.loadKg !== null && s.loadKg > 0);
    const fallbackLoadSets = validLoadSets.length > 0
      ? validLoadSets
      : lastSets.filter(s => s.loadKg !== null);
    const chosenLast = fallbackLoadSets.length > 0 ? fallbackLoadSets[fallbackLoadSets.length - 1] : null;
    const lastSet = chosenLast
      ? {
          loadKg: round1(chosenLast.loadKg),
          reps: chosenLast.reps,
          date: chosenLast.date || bestLast.date || null,
          workoutLabel: chosenLast.workoutLabel || bestLast.workoutLabel || null
        }
      : null;

    const lastWeight = lastSet ? lastSet.loadKg : null;
    let lastRepsText = '';
    if (lastSet) {
      lastRepsText = formatLoad(lastSet.loadKg) + ' kg' +
        (lastSet.reps !== null && lastSet.reps > 0 ? ' × ' + lastSet.reps : '');
    }

    const pr = prWeight !== null
      ? { loadKg: prWeight, reps: prReps, volumeKg: prVolumeKg, date: prDate }
      : null;

    return {
      date: lastSet ? lastSet.date : bestLast.date,
      workoutLabel: lastSet ? lastSet.workoutLabel : bestLast.workoutLabel,
      lastSets: lastSets,
      lastSet: lastSet,
      lastWeight: lastWeight,
      lastRepsText: lastRepsText,
      pr: pr,
      prWeight: prWeight,
      prReps: prReps,
      prVolumeKg: prVolumeKg
    };
  }

  function applyLastWeightToDraftSets(sets, lastSet) {
    if (!Array.isArray(sets) || !lastSet || lastSet.loadKg === null || lastSet.loadKg === undefined || !isFinite(Number(lastSet.loadKg))) {
      return 0;
    }
    const formatted = formatLoad(round1(Number(lastSet.loadKg)));
    const working = sets.filter(s => s && s.setType === 'working');
    if (working.length === 0) return 0;
    const empties = working.filter(s => !String(s.loadKg || '').trim() || isUncommittedPlannedSet(s));
    const targets = empties.length > 0 ? empties : working;
    targets.forEach(s => {
      s.loadKg = formatted;
      s.isPlannedPrefill = false;
    });
    return targets.length;
  }

  function isUncommittedPlannedSet(s) {
    return Boolean(s && s.isPlannedPrefill && !s.done);
  }

  function buildTrainingSaveSets(draft) {
    const payloadSets = [];
    let workingSetsCount = 0;
    let workingVolumeKg = 0;
    let validationError = null;

    ((draft && draft.exercises) || []).forEach((ex, exIdx) => {
      if (validationError) return;
      const exName = typeof ex.exerciseName === 'string' ? ex.exerciseName.trim().slice(0, 80) : '';
      const setNoByType = {};
      (ex.sets || []).forEach(s => {
        if (validationError) return;
        if (isUncommittedPlannedSet(s)) return;
        const loadStr = String(s.loadKg || '').trim();
        const repsStr = String(s.reps || '').trim();
        const noteStr = String(s.note || '').trim();
        if (!loadStr && !repsStr && !noteStr) return;

        if (!exName) {
          validationError = 'Vyplň názov cviku pre pridané série.';
          return;
        }

        const loadVal = loadStr ? parseDecimal(loadStr) : 0;
        if (loadVal === null || loadVal < 0 || loadVal > 500) {
          validationError = 'Záťaž pri cviku "' + exName + '" musí byť 0–500 kg.';
          return;
        }

        const repsVal = repsStr ? parseIntValue(repsStr) : 0;
        if (repsVal === null || repsVal < 0 || repsVal > 200) {
          validationError = 'Opakovania pri cviku "' + exName + '" musia byť 0–200.';
          return;
        }

        const rirRaw = String(s.rir !== undefined && s.rir !== null ? s.rir : '').trim();
        const rirVal = rirRaw ? parseDecimal(rirRaw) : null;
        if (rirRaw && (rirVal === null || rirVal < 0 || rirVal > 10)) {
          validationError = 'RIR musí byť 0–10.';
          return;
        }

        const rpeRaw = String(s.rpe !== undefined && s.rpe !== null ? s.rpe : '').trim();
        const rpeVal = rpeRaw ? parseDecimal(rpeRaw) : null;
        if (rpeRaw && (rpeVal === null || rpeVal < 1 || rpeVal > 10)) {
          validationError = 'RPE musí byť 1–10.';
          return;
        }

        const setType = SET_TYPES.indexOf(s.setType) !== -1 ? s.setType : 'working';
        setNoByType[setType] = (setNoByType[setType] || 0) + 1;
        const setNo = setNoByType[setType];

        payloadSets.push({
          exerciseOrder: Math.max(1, Math.min(99, exIdx + 1)),
          exerciseName: exName,
          muscleGroup: String(ex.muscleGroup || '').trim().slice(0, 40),
          equipment: String(ex.equipment || '').trim().slice(0, 60),
          equipmentSetting: String(ex.equipmentSetting || '').trim().slice(0, 60),
          setType: setType,
          setNo: Math.max(1, Math.min(99, setNo)),
          loadKg: round1(loadVal),
          reps: repsVal,
          targetReps: String(ex.targetReps || '').trim().slice(0, 30),
          rir: rirVal !== null ? round1(rirVal) : null,
          rpe: rpeVal !== null ? round1(rpeVal) : null,
          restSec: ex.restSec ? Math.max(0, Math.min(1200, Math.round(Number(ex.restSec)))) : null,
          note: noteStr.slice(0, 200)
        });

        if (setType === 'working') {
          workingSetsCount += 1;
          workingVolumeKg += round1(loadVal) * repsVal;
        }
      });
    });

    if (validationError) {
      return { ok: false, error: validationError, sets: [], workingSetsCount: 0, workingVolumeKg: 0 };
    }
    if (payloadSets.length === 0) {
      return { ok: false, error: 'Vyplň aspoň jednu sériu pred uložením.', sets: [], workingSetsCount: 0, workingVolumeKg: 0 };
    }
    return {
      ok: true,
      error: null,
      sets: payloadSets,
      workingSetsCount: workingSetsCount,
      workingVolumeKg: round1(workingVolumeKg)
    };
  }

  function isSetBeatingPr(s, hist) {
    if (!s || isUncommittedPlannedSet(s) || s.setType !== 'working' || !hist || hist.prWeight === null || hist.prWeight <= 0) return false;
    const load = parseDecimal(s.loadKg);
    const reps = parseIntValue(s.reps);
    if (load === null || load <= 0 || reps === null || reps <= 0) return false;
    if (load > hist.prWeight) return true;
    if (Math.abs(load - hist.prWeight) < 0.001 && reps > (hist.prReps || 0)) return true;
    return false;
  }

  function exerciseHasNewPr(ex, hist) {
    if (!ex || !Array.isArray(ex.sets)) return false;
    for (let i = 0; i < ex.sets.length; i++) {
      if (isSetBeatingPr(ex.sets[i], hist)) return true;
    }
    return false;
  }

  function getWarmupSpec(ex) {
    const rule = ex && typeof ex.warmupRule === 'string' ? ex.warmupRule.trim() : '';
    if (!rule) return [];
    if (/full|ramp|w1|tažk|těžk|otvár|otvar/i.test(rule)) {
      return [
        { code: 'W1', pct: 0.50, reps: 10, rest: 45 },
        { code: 'W2', pct: 0.70, reps: 5, rest: 60 },
        { code: 'W3', pct: 0.85, reps: 2, rest: 75 },
        { code: 'W4', pct: 0.95, reps: 1, rest: 120 }
      ];
    }
    if (/accl2|2×|2x/i.test(rule)) {
      return [
        { code: 'W1', pct: 0.50, reps: 8, rest: 45 },
        { code: 'W2', pct: 0.70, reps: 4, rest: 60 }
      ];
    }
    if (/accl|aklim|1×|1x/i.test(rule)) {
      return [
        { code: 'W1', pct: 0.50, reps: 5, rest: 45 }
      ];
    }
    return [];
  }

  function parseTargetRepsUpper(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const range = s.match(/(\d+)\s*[-–—]\s*(\d+)/);
    if (range) {
      const upper = parseInt(range[2], 10);
      return isFinite(upper) && upper > 0 ? upper : null;
    }
    const single = s.match(/(\d+)/);
    if (single) {
      const val = parseInt(single[1], 10);
      return isFinite(val) && val > 0 ? val : null;
    }
    return null;
  }

  function ensureExerciseEstWeight(ex, hist) {
    if (!ex) return '';
    if (!ex.warmupDone || typeof ex.warmupDone !== 'object') {
      ex.warmupDone = {};
    }
    if (!ex.estWeightTouched && (ex.estWeight === undefined || ex.estWeight === null || ex.estWeight === '')) {
      if (hist && hist.lastWeight !== null && hist.lastWeight > 0) {
        ex.estWeight = formatLoad(hist.lastWeight);
      } else if (ex.estWeight === undefined || ex.estWeight === null) {
        ex.estWeight = '';
      }
    }
    return ex.estWeight !== undefined && ex.estWeight !== null ? String(ex.estWeight) : '';
  }

  function isExerciseComplete(ex) {
    if (!ex || !Array.isArray(ex.sets)) return false;
    const needed = Math.max(1, parseIntValue(ex.targetSets) || 1);
    let filled = 0;
    ex.sets.forEach(s => {
      if (!s || s.setType !== 'working' || isUncommittedPlannedSet(s)) return;
      const load = parseDecimal(s.loadKg);
      const reps = parseIntValue(s.reps);
      if (s.done || (load !== null && reps !== null && reps > 0)) {
        filled += 1;
      }
    });
    return filled >= needed;
  }

  function computeProgressStats(draft) {
    const exercises = (draft && Array.isArray(draft.exercises)) ? draft.exercises : [];
    if (exercises.length === 0) return { completedEx: 0, totalEx: 0, pct: 0 };
    let completedEx = 0;
    let doneUnits = 0;
    let targetUnits = 0;
    exercises.forEach(ex => {
      const needed = Math.max(1, parseIntValue(ex.targetSets) || 1);
      targetUnits += needed;
      let filled = 0;
      (ex.sets || []).forEach(s => {
        if (!s || s.setType !== 'working' || isUncommittedPlannedSet(s)) return;
        const load = parseDecimal(s.loadKg);
        const reps = parseIntValue(s.reps);
        if (s.done || (load !== null && reps !== null && reps > 0)) {
          filled += 1;
        }
      });
      doneUnits += Math.min(needed, filled);
      if (filled >= needed) completedEx += 1;
    });
    const pct = targetUnits > 0 ? Math.max(0, Math.min(100, Math.round((doneUnits / targetUnits) * 100))) : 0;
    return { completedEx: completedEx, totalEx: exercises.length, pct: pct };
  }

  // -------------------------------------------------------------------------
  // Predpríprava tréningu (planned vrstva — prísne oddelená od Sets / PR / štatistík)
  // -------------------------------------------------------------------------
  function sanitizePlannedSets(rawSets) {
    if (!Array.isArray(rawSets)) return [];
    const out = [];
    for (let i = 0; i < rawSets.length && out.length < 20; i++) {
      const s = rawSets[i];
      if (!s || typeof s !== 'object') continue;
      const rawType = typeof s.setType === 'string' ? s.setType.trim().toLowerCase() : 'working';
      const setType = SET_TYPES.indexOf(rawType) !== -1 ? rawType : 'working';
      const loadKg = s.loadKg !== undefined && s.loadKg !== null ? String(s.loadKg).trim().slice(0, 12) : '';
      const reps = s.reps !== undefined && s.reps !== null ? String(s.reps).trim().slice(0, 8) : '';
      const rawRpe = s.rpe !== undefined && s.rpe !== null ? String(s.rpe).trim() : '';
      const rpe = RPE_OPTIONS.indexOf(rawRpe) !== -1 ? rawRpe : '';
      out.push({ setType: setType, loadKg: loadKg, reps: reps, rpe: rpe });
    }
    return out;
  }

  function sanitizePlannedMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(rawLbl => {
      const wLbl = typeof rawLbl === 'string' ? rawLbl.trim().slice(0, 60) : '';
      const wObj = raw[rawLbl];
      if (!wLbl || !wObj || typeof wObj !== 'object' || Array.isArray(wObj)) return;
      const rawExercises = wObj.exercises && typeof wObj.exercises === 'object' && !Array.isArray(wObj.exercises)
        ? wObj.exercises
        : {};
      const exercises = {};
      let count = 0;
      Object.keys(rawExercises).forEach(rawExKey => {
        const normKey = normalizeExerciseName(rawExKey);
        const exVal = rawExercises[rawExKey];
        if (!normKey || !exVal || typeof exVal !== 'object' || Array.isArray(exVal)) return;
        const targetDate = typeof exVal.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(exVal.targetDate.trim())
          ? exVal.targetDate.trim()
          : null;
        const note = typeof exVal.note === 'string' ? exVal.note.trim().slice(0, 120) : '';
        const sets = sanitizePlannedSets(exVal.sets);
        if (sets.length === 0 && !note && !targetDate) return;
        exercises[normKey] = { targetDate: targetDate, note: note, sets: sets };
        count += 1;
      });
      if (count > 0) {
        out[wLbl] = {
          updatedAt: Number(wObj.updatedAt) || 0,
          exercises: exercises
        };
      }
    });
    return out;
  }

  function plannedEntryHasContent(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.note && String(entry.note).trim()) return true;
    if (entry.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(String(entry.targetDate).trim())) return true;
    const sets = Array.isArray(entry.sets) ? entry.sets : [];
    for (let i = 0; i < sets.length; i++) {
      const s = sets[i];
      if (s && (String(s.loadKg || '').trim() || String(s.reps || '').trim() || String(s.rpe || '').trim())) {
        return true;
      }
    }
    return false;
  }

  function getPlannedExercise(targetStore, workoutLabel, exerciseName) {
    if (!targetStore || !targetStore.planned || typeof targetStore.planned !== 'object') return null;
    const wLbl = typeof workoutLabel === 'string' ? workoutLabel.trim().slice(0, 60) : '';
    const norm = normalizeExerciseName(exerciseName);
    if (!wLbl || !norm) return null;
    const wEntry = targetStore.planned[wLbl];
    if (!wEntry || !wEntry.exercises || typeof wEntry.exercises !== 'object') return null;
    return wEntry.exercises[norm] || null;
  }

  function setPlannedExercise(targetStore, workoutLabel, exerciseName, entry) {
    if (!targetStore || typeof targetStore !== 'object') return false;
    const wLbl = typeof workoutLabel === 'string' ? workoutLabel.trim().slice(0, 60) : '';
    const norm = normalizeExerciseName(exerciseName);
    if (!wLbl || !norm) return false;
    if (!targetStore.planned || typeof targetStore.planned !== 'object') {
      targetStore.planned = {};
    }
    const clean = {
      targetDate: entry && typeof entry.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.targetDate.trim())
        ? entry.targetDate.trim()
        : null,
      note: entry && typeof entry.note === 'string' ? entry.note.trim().slice(0, 120) : '',
      sets: sanitizePlannedSets(entry && entry.sets)
    };
    const nonEmptySets = clean.sets.filter(s => s.loadKg || s.reps || s.rpe);
    if (nonEmptySets.length === 0 && !clean.note && !clean.targetDate) {
      return clearPlannedExercise(targetStore, wLbl, norm);
    }
    if (!targetStore.planned[wLbl] || typeof targetStore.planned[wLbl] !== 'object') {
      targetStore.planned[wLbl] = { updatedAt: Date.now(), exercises: {} };
    }
    if (!targetStore.planned[wLbl].exercises || typeof targetStore.planned[wLbl].exercises !== 'object') {
      targetStore.planned[wLbl].exercises = {};
    }
    targetStore.planned[wLbl].exercises[norm] = clean;
    targetStore.planned[wLbl].updatedAt = Date.now();
    return true;
  }

  function clearPlannedExercise(targetStore, workoutLabel, exerciseName) {
    if (!targetStore || !targetStore.planned || typeof targetStore.planned !== 'object') return false;
    const wLbl = typeof workoutLabel === 'string' ? workoutLabel.trim().slice(0, 60) : '';
    const norm = normalizeExerciseName(exerciseName);
    if (!wLbl || !norm) return false;
    const wEntry = targetStore.planned[wLbl];
    if (!wEntry || !wEntry.exercises || !Object.prototype.hasOwnProperty.call(wEntry.exercises, norm)) {
      return false;
    }
    delete wEntry.exercises[norm];
    if (Object.keys(wEntry.exercises).length === 0) {
      delete targetStore.planned[wLbl];
    } else {
      wEntry.updatedAt = Date.now();
    }
    return true;
  }

  function clearPlannedWorkout(targetStore, workoutLabel) {
    if (!targetStore || !targetStore.planned || typeof targetStore.planned !== 'object') return false;
    const wLbl = typeof workoutLabel === 'string' ? workoutLabel.trim().slice(0, 60) : '';
    if (!wLbl || !Object.prototype.hasOwnProperty.call(targetStore.planned, wLbl)) return false;
    delete targetStore.planned[wLbl];
    return true;
  }

  function countPlannedExercises(targetStore, workoutLabel) {
    if (!targetStore || !targetStore.planned || typeof targetStore.planned !== 'object') return 0;
    const wLbl = typeof workoutLabel === 'string' ? workoutLabel.trim().slice(0, 60) : '';
    const wEntry = targetStore.planned[wLbl];
    if (!wEntry || !wEntry.exercises || typeof wEntry.exercises !== 'object') return 0;
    return Object.keys(wEntry.exercises).length;
  }

  function formatPlannedSummary(plannedEntry) {
    if (!plannedEntry || typeof plannedEntry !== 'object') return '';
    const sets = Array.isArray(plannedEntry.sets) ? plannedEntry.sets : [];
    const filled = sets.filter(s => s && (String(s.loadKg || '').trim() || String(s.reps || '').trim()));
    const parts = [];
    if (filled.length > 0) {
      const first = filled[0];
      const allSame = filled.every(s => s.loadKg === first.loadKg && s.reps === first.reps);
      if (allSame) {
        let lbl = '';
        if (first.loadKg) lbl += first.loadKg + ' kg';
        if (first.reps) lbl += (lbl ? ' × ' : '') + first.reps + (first.loadKg ? '' : ' op.');
        if (filled.length > 1) lbl += ' (' + filled.length + 's)';
        parts.push(lbl);
      } else {
        parts.push(filled.slice(0, 3).map(s => {
          if (s.loadKg && s.reps) return s.loadKg + '×' + s.reps;
          if (s.loadKg) return s.loadKg + ' kg';
          return s.reps + ' op.';
        }).join(' · ') + (filled.length > 3 ? '…' : ''));
      }
    }
    if (plannedEntry.targetDate) {
      const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(plannedEntry.targetDate);
      parts.push(dm ? (Number(dm[3]) + '.' + Number(dm[2]) + '.') : plannedEntry.targetDate);
    }
    return parts.join(' · ');
  }

  function applyPlannedToDraftSets(draftSets, plannedEntry, options) {
    if (!Array.isArray(draftSets) || !plannedEntry || !Array.isArray(plannedEntry.sets)) return 0;
    const plannedSets = plannedEntry.sets.filter(s => s && (String(s.loadKg || '').trim() || String(s.reps || '').trim() || String(s.rpe || '').trim()));
    if (plannedSets.length === 0) return 0;
    const draftWorking = draftSets.filter(s => s && s.setType === 'working');
    const targets = draftWorking.length > 0 ? draftWorking : draftSets;
    const onlyUncommitted = Boolean(options && options.onlyUncommitted);
    const singleTemplate = plannedSets.length === 1;
    let updated = 0;

    for (let i = 0; i < targets.length; i++) {
      const src = singleTemplate ? plannedSets[0] : plannedSets[i];
      if (!src) break;
      const dst = targets[i];
      if (!dst) continue;
      if (dst.done) continue;
      const hasManualData = !dst.isPlannedPrefill && (String(dst.loadKg || '').trim() || String(dst.reps || '').trim());
      if (onlyUncommitted && hasManualData) continue;

      if (String(src.loadKg || '').trim()) dst.loadKg = String(src.loadKg).trim();
      else if (dst.isPlannedPrefill) dst.loadKg = '';

      if (String(src.reps || '').trim()) dst.reps = String(src.reps).trim();
      else if (dst.isPlannedPrefill) dst.reps = '';

      if (String(src.rpe || '').trim()) {
        dst.rpe = String(src.rpe).trim();
        dst.rpeTouched = true;
      }
      dst.done = false;
      dst.isPlannedPrefill = true;
      updated += 1;
    }
    return updated;
  }

  function clearPlannedPrefillFromSets(draftSets) {
    if (!Array.isArray(draftSets)) return 0;
    let cleared = 0;
    draftSets.forEach(s => {
      if (isUncommittedPlannedSet(s)) {
        s.loadKg = '';
        s.reps = '';
        s.isPlannedPrefill = false;
        cleared += 1;
      }
    });
    return cleared;
  }

  function applyPlannedToExercise(ex, draft, plannedEntry) {
    const app = getApp();
    if (!ex || !plannedEntry) {
      if (app) app.showToast('Pre tento cvik nie je uložený plán.');
      return;
    }
    const count = applyPlannedToDraftSets(ex.sets, plannedEntry);
    if (count === 0) {
      if (app) app.showToast('Plán neobsahuje žiadne váhy ani opakovania.');
      return;
    }
    draft.updatedAt = Date.now();
    saveStore();
    vibrateIfAllowed(8);
    if (app) {
      app.showToast('Plán doplnený do ' + count + ' sérií (neoznačené ako hotové).');
    }
    renderExercises(draft);
    updateSummaryDom();
  }

  function renderPlannedBox(ex, draft, onPlannedChanged) {
    const normKey = normalizeExerciseName(ex.exerciseName);
    const saved = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
    const localState = saved
      ? {
          targetDate: saved.targetDate || '',
          note: saved.note || '',
          sets: (saved.sets || []).map(s => ({
            setType: s.setType || 'working',
            loadKg: s.loadKg || '',
            reps: s.reps || '',
            rpe: s.rpe || ''
          }))
        }
      : {
          targetDate: '',
          note: '',
          sets: []
        };

    if (localState.sets.length === 0) {
      localState.sets.push({ setType: 'working', loadKg: '', reps: '', rpe: '' });
    }

    const box = document.createElement('div');
    box.className = 'planned-box';

    const metaRow = document.createElement('div');
    metaRow.className = 'planned-meta-row';

    const dateLabel = document.createElement('label');
    dateLabel.className = 'planned-field';
    const dateText = document.createElement('span');
    dateText.className = 'planned-field-label';
    dateText.textContent = 'Cieľový dátum';
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'manual-input planned-input';
    dateInput.value = localState.targetDate;
    dateInput.setAttribute('aria-label', 'Cieľový dátum plánu');
    dateLabel.appendChild(dateText);
    dateLabel.appendChild(dateInput);

    const noteLabel = document.createElement('label');
    noteLabel.className = 'planned-field planned-field-grow';
    const noteText = document.createElement('span');
    noteText.className = 'planned-field-label';
    noteText.textContent = 'Poznámka';
    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.maxLength = 120;
    noteInput.className = 'manual-input planned-input';
    noteInput.placeholder = 'Napr. pridať +2,5 kg';
    noteInput.value = localState.note;
    noteInput.setAttribute('aria-label', 'Poznámka k plánu cviku');
    noteLabel.appendChild(noteText);
    noteLabel.appendChild(noteInput);

    metaRow.appendChild(dateLabel);
    metaRow.appendChild(noteLabel);
    box.appendChild(metaRow);

    const setsWrap = document.createElement('div');
    setsWrap.className = 'planned-sets';

    const applyBtn = document.createElement('button');
    const clearBtn = document.createElement('button');

    function persistLocalPlanned(immediate) {
      if (!normKey) return;
      setPlannedExercise(store, draft.workoutLabel, ex.exerciseName, {
        targetDate: localState.targetDate,
        note: localState.note,
        sets: localState.sets
      });
      if (immediate) {
        flushSaveStore();
        saveStore();
      } else {
        scheduleSaveStore();
      }
      const cur = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
      if (cur && cur.sets && cur.sets.some(s => s.loadKg || s.reps || s.rpe)) {
        applyPlannedToDraftSets(ex.sets, cur, { onlyUncommitted: true });
      } else {
        clearPlannedPrefillFromSets(ex.sets);
      }
      const hasSets = Boolean(cur && cur.sets && cur.sets.some(s => s.loadKg || s.reps || s.rpe));
      applyBtn.disabled = !hasSets;
      clearBtn.disabled = !cur;
      if (typeof onPlannedChanged === 'function') {
        onPlannedChanged(cur);
      }
      if (ui && ui.exercises) {
        const cardInputs = ui.exercises.querySelectorAll('[data-ex-uid="' + ex.uid + '"] .set-input');
        if (cardInputs.length > 0 && immediate) {
          renderExercises(draft);
        } else {
          // Live-sync untouched working set values without stealing focus from the planned editor input
          const cardEl = ui.exercises.querySelector('[data-ex-uid="' + ex.uid + '"]');
          if (cardEl) {
            (ex.sets || []).forEach((st, stIdx) => {
              const kgEl = cardEl.querySelector('[data-set-load-idx="' + stIdx + '"]');
              const repsEl = cardEl.querySelector('[data-set-reps-idx="' + stIdx + '"]');
              if (kgEl && document.activeElement !== kgEl) {
                kgEl.value = st.loadKg !== undefined && st.loadKg !== null ? String(st.loadKg) : '';
                kgEl.classList.toggle('is-planned-prefill', isUncommittedPlannedSet(st) && Boolean(st.loadKg));
              }
              if (repsEl && document.activeElement !== repsEl) {
                repsEl.value = st.reps !== undefined && st.reps !== null ? String(st.reps) : '';
                repsEl.classList.toggle('is-planned-prefill', isUncommittedPlannedSet(st) && Boolean(st.reps));
              }
            });
          }
        }
      }
    }

    function renderPlannedRows() {
      setsWrap.textContent = '';
      localState.sets.forEach((ps, idx) => {
        const row = document.createElement('div');
        row.className = 'planned-set-row';

        const badge = document.createElement('span');
        badge.className = 'planned-set-badge';
        badge.textContent = 'P' + (idx + 1);

        const kgIn = document.createElement('input');
        kgIn.type = 'text';
        kgIn.inputMode = 'decimal';
        kgIn.className = 'set-input planned-set-input';
        kgIn.placeholder = 'kg';
        kgIn.value = ps.loadKg;
        kgIn.setAttribute('aria-label', 'Plánovaná záťaž v kg pre sériu ' + (idx + 1));
        kgIn.addEventListener('input', () => {
          ps.loadKg = kgIn.value;
          persistLocalPlanned(false);
        });

        const repsIn = document.createElement('input');
        repsIn.type = 'text';
        repsIn.inputMode = 'numeric';
        repsIn.className = 'set-input planned-set-input';
        repsIn.placeholder = 'op.';
        repsIn.value = ps.reps;
        repsIn.setAttribute('aria-label', 'Plánované opakovania pre sériu ' + (idx + 1));
        repsIn.addEventListener('input', () => {
          ps.reps = repsIn.value;
          persistLocalPlanned(false);
        });

        const rpeIn = document.createElement('select');
        rpeIn.className = 'set-rpe-select planned-rpe-select';
        rpeIn.setAttribute('aria-label', 'Plánované RPE pre sériu ' + (idx + 1));
        RPE_OPTIONS.forEach(optVal => {
          const opt = document.createElement('option');
          opt.value = optVal;
          opt.textContent = optVal === '' ? 'RPE' : optVal.replace('.', ',');
          rpeIn.appendChild(opt);
        });
        rpeIn.value = RPE_OPTIONS.indexOf(ps.rpe) !== -1 ? ps.rpe : '';
        rpeIn.addEventListener('change', () => {
          ps.rpe = rpeIn.value;
          persistLocalPlanned(true);
        });

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'planned-rm-btn';
        rmBtn.textContent = '−';
        rmBtn.disabled = localState.sets.length <= 1;
        rmBtn.setAttribute('aria-label', 'Odstrániť plánovanú sériu ' + (idx + 1));
        rmBtn.addEventListener('click', () => {
          localState.sets.splice(idx, 1);
          persistLocalPlanned(true);
          renderPlannedRows();
        });

        row.appendChild(badge);
        row.appendChild(kgIn);
        row.appendChild(repsIn);
        row.appendChild(rpeIn);
        row.appendChild(rmBtn);
        setsWrap.appendChild(row);
      });
    }

    dateInput.addEventListener('change', () => {
      localState.targetDate = dateInput.value;
      persistLocalPlanned(true);
    });
    dateInput.addEventListener('input', () => {
      localState.targetDate = dateInput.value;
      persistLocalPlanned(true);
    });
    noteInput.addEventListener('input', () => {
      localState.note = noteInput.value;
      persistLocalPlanned(false);
    });

    renderPlannedRows();
    box.appendChild(setsWrap);

    const actions = document.createElement('div');
    actions.className = 'planned-actions';

    const addSetBtn = document.createElement('button');
    addSetBtn.type = 'button';
    addSetBtn.className = 'planned-action-btn';
    addSetBtn.textContent = '+ Séria';
    addSetBtn.addEventListener('click', () => {
      const prev = localState.sets.length > 0 ? localState.sets[localState.sets.length - 1] : null;
      localState.sets.push({
        setType: 'working',
        loadKg: prev ? prev.loadKg : '',
        reps: prev ? prev.reps : '',
        rpe: prev ? prev.rpe : ''
      });
      renderPlannedRows();
    });

    applyBtn.type = 'button';
    applyBtn.className = 'planned-action-btn is-primary';
    applyBtn.textContent = 'Použiť plán';
    applyBtn.disabled = !Boolean(saved && saved.sets && saved.sets.some(s => s.loadKg || s.reps || s.rpe));
    applyBtn.addEventListener('click', () => {
      const cur = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
      applyPlannedToExercise(ex, draft, cur);
    });

    clearBtn.type = 'button';
    clearBtn.className = 'planned-action-btn is-danger';
    clearBtn.textContent = 'Vymazať';
    clearBtn.disabled = !saved;
    clearBtn.addEventListener('click', () => {
      clearPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
      clearPlannedPrefillFromSets(ex.sets);
      draft.updatedAt = Date.now();
      saveStore();
      vibrateIfAllowed(6);
      const app = getApp();
      if (app) app.showToast('Plán pre cvik vymazaný.');
      renderExercises(draft);
      renderManagePlannedSummary();
      updateSummaryDom();
    });

    actions.appendChild(addSetBtn);
    actions.appendChild(applyBtn);
    actions.appendChild(clearBtn);
    box.appendChild(actions);

    return box;
  }

  function renderManagePlannedSummary() {
    if (!ui || !ui.plannedSummary || !ui.clearPlannedBtn) return;
    const draft = getOrCreateDraft(getActiveDateKey());
    const curLabel = draft && draft.workoutLabel ? draft.workoutLabel : '';
    const keys = store.planned && typeof store.planned === 'object' ? Object.keys(store.planned) : [];
    const activeEntries = keys
      .map(lbl => ({ label: lbl, count: countPlannedExercises(store, lbl) }))
      .filter(item => item.count > 0);
    if (activeEntries.length === 0) {
      ui.plannedSummary.textContent = 'Žiadny uložený plán v predpríprave.';
    } else {
      ui.plannedSummary.textContent = activeEntries
        .map(item => item.label + ': ' + item.count + ' cv.')
        .join(' · ');
    }
    const curCount = curLabel ? countPlannedExercises(store, curLabel) : 0;
    ui.clearPlannedBtn.disabled = curCount === 0;
    ui.clearPlannedBtn.textContent = curCount > 0
      ? 'Vymazať plán pre ' + curLabel
      : 'Vymazať plán aktuálnej jednotky';
  }

  // -------------------------------------------------------------------------
  // Perzistentné nastavenie stroja/zariadenia (keyed by normalizeExerciseName)
  // -------------------------------------------------------------------------
  function sanitizeEquipmentSettingsMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(rawKey => {
      const normKey = normalizeExerciseName(rawKey);
      const val = typeof raw[rawKey] === 'string' ? raw[rawKey].trim().slice(0, 60) : '';
      if (normKey && val) {
        out[normKey] = val;
      }
    });
    return out;
  }

  function setEquipmentSettingOverride(targetStore, exerciseName, rawValue) {
    if (!targetStore || typeof targetStore !== 'object') return false;
    const normKey = normalizeExerciseName(exerciseName);
    if (!normKey) return false;
    if (!targetStore.equipmentSettings || typeof targetStore.equipmentSettings !== 'object') {
      targetStore.equipmentSettings = {};
    }
    const clean = typeof rawValue === 'string' ? rawValue.trim().slice(0, 60) : '';
    if (!clean) {
      if (Object.prototype.hasOwnProperty.call(targetStore.equipmentSettings, normKey)) {
        delete targetStore.equipmentSettings[normKey];
        return true;
      }
      return false;
    }
    targetStore.equipmentSettings[normKey] = clean;
    return true;
  }

  function getLatestEquipmentSettingFromHistory(targetStore, normName) {
    if (!targetStore || !normName) return '';
    const candidates = [];

    function inspectSetsList(setsList, fallbackDate) {
      if (!Array.isArray(setsList)) return;
      for (let i = 0; i < setsList.length; i++) {
        const s = setsList[i];
        if (!s || typeof s !== 'object') continue;
        const sName = s.exerciseName !== undefined ? s.exerciseName : s.exercise_name;
        if (typeof sName === 'string' && sName.trim() && normalizeExerciseName(sName) !== normName) continue;
        const rawSet = s.equipmentSetting !== undefined ? s.equipmentSetting : s.equipment_setting;
        const clean = typeof rawSet === 'string' ? rawSet.trim().slice(0, 60) : '';
        if (clean) {
          candidates.push({
            date: String(s.dateKey || s.date || fallbackDate || ''),
            value: clean
          });
        }
      }
    }

    function inspectSessionEntry(entry) {
      if (!entry) return;
      if (Array.isArray(entry)) {
        inspectSetsList(entry, '');
        return;
      }
      if (typeof entry !== 'object') return;
      const entryDate = String(entry.dateKey || entry.date || '');
      if (Array.isArray(entry.exercises)) {
        entry.exercises.forEach(item => {
          if (!item || typeof item !== 'object') return;
          const itemName = item.exerciseName !== undefined ? item.exerciseName : item.exercise_name;
          if (normalizeExerciseName(itemName) !== normName) return;
          const rawItemSet = item.equipmentSetting !== undefined ? item.equipmentSetting : item.equipment_setting;
          const cleanItem = typeof rawItemSet === 'string' ? rawItemSet.trim().slice(0, 60) : '';
          if (cleanItem) {
            candidates.push({ date: entryDate, value: cleanItem });
          }
          inspectSetsList(item.sets, entryDate);
        });
      } else if (entry.exercises && typeof entry.exercises === 'object') {
        Object.keys(entry.exercises).forEach(k => {
          if (normalizeExerciseName(k) === normName) {
            inspectSetsList(entry.exercises[k], entryDate);
          }
        });
      }
      if (Array.isArray(entry.sets)) {
        inspectSetsList(entry.sets, entryDate);
      }
    }

    if (targetStore.lastByWorkout && typeof targetStore.lastByWorkout === 'object') {
      Object.keys(targetStore.lastByWorkout).forEach(k => inspectSessionEntry(targetStore.lastByWorkout[k]));
    }
    if (Array.isArray(targetStore.recentSessions)) {
      targetStore.recentSessions.forEach(ses => inspectSessionEntry(ses));
    }
    if (Array.isArray(targetStore.sets)) {
      inspectSetsList(targetStore.sets, '');
    }

    if (candidates.length === 0) return '';
    candidates.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return candidates[0].value;
  }

  function resolveEquipmentSetting(targetStore, exerciseName, programSetting) {
    const normName = normalizeExerciseName(exerciseName);
    if (normName && targetStore && targetStore.equipmentSettings && typeof targetStore.equipmentSettings === 'object') {
      const localVal = targetStore.equipmentSettings[normName];
      if (typeof localVal === 'string' && localVal.trim()) {
        return localVal.trim().slice(0, 60);
      }
    }
    if (normName) {
      const histVal = getLatestEquipmentSettingFromHistory(targetStore, normName);
      if (histVal) return histVal;
    }
    return typeof programSetting === 'string' ? programSetting.trim().slice(0, 60) : '';
  }

  function buildExercisesFromProgram(workoutLabel) {
    const list = store.program && Array.isArray(store.program[workoutLabel])
      ? store.program[workoutLabel].slice()
      : [];
    list.sort((a, b) => (Number(a.exerciseOrder) || 99) - (Number(b.exerciseOrder) || 99));

    return list.map((ex, idx) => {
      const targetSets = Math.max(1, Math.min(12, parseIntValue(ex.targetSets) || 3));
      const targetRir = ex.targetRir !== undefined && ex.targetRir !== null ? ex.targetRir : null;
      const targetRpe = ex.targetRpe !== undefined && ex.targetRpe !== null ? ex.targetRpe : null;
      const defaultRpe = resolveDefaultSetRpe('', targetRpe, targetRir, false);
      const sets = [];
      for (let i = 0; i < targetSets; i++) {
        sets.push({
          uid: genUid(),
          setType: 'working',
          loadKg: '',
          reps: '',
          rir: '',
          rpe: defaultRpe,
          rpeTouched: false,
          note: '',
          done: false
        });
      }
      const exObj = {
        uid: genUid(),
        isCustom: false,
        exerciseOrder: parseIntValue(ex.exerciseOrder) || (idx + 1),
        exerciseName: ex.exerciseName || ('Cvik ' + (idx + 1)),
        muscleGroup: ex.muscleGroup || '',
        equipment: ex.equipment || '',
        equipmentSetting: resolveEquipmentSetting(store, ex.exerciseName || '', ex.equipmentSetting || ''),
        warmupRule: ex.warmupRule || '',
        estWeight: '',
        estWeightTouched: false,
        warmupDone: {},
        targetSets: targetSets,
        targetReps: ex.targetReps !== undefined && ex.targetReps !== null ? String(ex.targetReps) : '',
        targetRir: targetRir,
        targetRpe: targetRpe,
        restSec: parseIntValue(ex.restSec) || 90,
        tempo: ex.tempo || '',
        progressionRule: ex.progressionRule || '',
        alternativeExercise: ex.alternativeExercise || '',
        note: ex.note || '',
        sets: sets
      };
      const hist = computeExerciseHistory(workoutLabel, exObj.exerciseName);
      ensureExerciseEstWeight(exObj, hist);
      const plannedForEx = getPlannedExercise(store, workoutLabel, exObj.exerciseName);
      if (plannedForEx) {
        applyPlannedToDraftSets(exObj.sets, plannedForEx, { onlyUncommitted: true });
      }
      return exObj;
    });
  }

  function createCustomExercise(order) {
    return {
      uid: genUid(),
      isCustom: true,
      exerciseOrder: order,
      exerciseName: '',
      muscleGroup: '',
      equipment: '',
      equipmentSetting: '',
      warmupRule: '',
      estWeight: '',
      estWeightTouched: false,
      warmupDone: {},
      targetSets: 3,
      targetReps: '',
      targetRir: null,
      targetRpe: null,
      restSec: 90,
      tempo: '',
      progressionRule: '',
      alternativeExercise: '',
      note: '',
      sets: [
        { uid: genUid(), setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
        { uid: genUid(), setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false },
        { uid: genUid(), setType: 'working', loadKg: '', reps: '', rir: '', rpe: '', note: '', done: false }
      ]
    };
  }

  function getOrCreateDraft(dateKey) {
    if (!dateKey) {
      return { sessionId: genSessionId(''), workoutLabel: getWorkoutChipLabels()[0], exercises: [], updatedAt: 0 };
    }
    if (store.drafts && store.drafts[dateKey] && typeof store.drafts[dateKey] === 'object') {
      const d = store.drafts[dateKey];
      if (!Array.isArray(d.exercises)) d.exercises = [];
      if (!d.sessionId) d.sessionId = genSessionId(dateKey);
      return d;
    }

    const app = getApp();
    const day = app && typeof app.getEffectiveDay === 'function' ? app.getEffectiveDay(dateKey) : null;
    const labels = getWorkoutChipLabels();
    const initialLabel = (day && day.workoutLabel) ? day.workoutLabel : labels[0];
    const draft = {
      sessionId: genSessionId(dateKey),
      workoutLabel: initialLabel,
      exercises: buildExercisesFromProgram(initialLabel),
      updatedAt: Date.now()
    };
    store.drafts[dateKey] = draft;
    return draft;
  }

  function hasEnteredData(draft) {
    if (!draft || !Array.isArray(draft.exercises)) return false;
    for (let i = 0; i < draft.exercises.length; i++) {
      const ex = draft.exercises[i];
      if (ex.isCustom && ex.exerciseName && ex.exerciseName.trim()) return true;
      for (let j = 0; j < (ex.sets || []).length; j++) {
        const s = ex.sets[j];
        if (isUncommittedPlannedSet(s)) continue;
        if (String(s.loadKg || '').trim() || String(s.reps || '').trim() || String(s.note || '').trim() || s.done) {
          return true;
        }
      }
    }
    return false;
  }

  function parseKrokyProgramV1(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'Vlož plán vo formáte KROKY_PROGRAM_V1.' };
    }

    function extractProgramBlock(input) {
      let text = String(input || '').replace(/\r\n?/g, '\n');
      let hasEnvelopeOrHeader = false;

      // 1. Vyrež obálku KROKY_PROGRAM_V1_START ... KROKY_PROGRAM_V1_END (aj s textom pred/za)
      const startMatch = text.match(/(?:^|\n)[ \t]*KROKY_PROGRAM_V1_START[ \t]*(?=\n|$)/i);
      if (startMatch) {
        hasEnvelopeOrHeader = true;
        text = text.slice(startMatch.index + startMatch[0].length);
        const endMatch = text.match(/(?:^|\n)[ \t]*KROKY_PROGRAM_V1_END[ \t]*(?=\n|$)/i);
        if (endMatch) {
          text = text.slice(0, endMatch.index);
        }
      } else {
        const endOnlyMatch = text.match(/(?:^|\n)[ \t]*KROKY_PROGRAM_V1_END[ \t]*(?=\n|$)/i);
        if (endOnlyMatch) {
          text = text.slice(0, endOnlyMatch.index);
        }
      }

      text = text.trim();
      text = text.replace(/^```[a-zA-Z0-9_-]*[ \t]*\n?/i, '').replace(/\n?[ \t]*```[ \t]*$/i, '').trim();

      // 2. Nájdi samostatnú hlavičku KROKY_PROGRAM_V1 (s prípadným textom pred/za blokom)
      const headerMatch = text.match(/(?:^|\n)[ \t]*KROKY_PROGRAM_V1(?![A-Z0-9_])[ \t]*(.*)(?=\n|$)/i);
      if (headerMatch) {
        hasEnvelopeOrHeader = true;
        const inlineRemainder = String(headerMatch[1] || '').trim();
        const afterHeader = text.slice(headerMatch.index + headerMatch[0].length);
        text = (inlineRemainder.startsWith('{') ? inlineRemainder + '\n' : '') + afterHeader;
        text = text.trim();
        text = text.replace(/^```[a-zA-Z0-9_-]*[ \t]*\n?/i, '');
        const fenceEnd = text.match(/(?:^|\n)[ \t]*```[ \t]*(?=\n|$)/);
        if (fenceEnd) {
          text = text.slice(0, fenceEnd.index);
        }
        const trailingEnd = text.match(/(?:^|\n)[ \t]*KROKY_PROGRAM_V1_END[ \t]*(?=\n|$)/i);
        if (trailingEnd) {
          text = text.slice(0, trailingEnd.index);
        }
      }

      text = text.trim();
      text = text.replace(/^```[a-zA-Z0-9_-]*[ \t]*\n?/i, '').replace(/\n?[ \t]*```[ \t]*$/i, '').trim();

      return { body: text, hasEnvelopeOrHeader: hasEnvelopeOrHeader };
    }

    function extractLeadingJsonObject(str) {
      if (!str || str[0] !== '{') return str;
      let depth = 0;
      let inStr = false;
      let escaped = false;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (inStr) {
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) return str.slice(0, i + 1);
        }
      }
      return str;
    }

    function parseRestSeconds(raw) {
      if (raw === null || raw === undefined) return null;
      const s = String(raw).trim().toLowerCase();
      if (!s) return null;
      const minMatch = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:min|m)\b/);
      if (minMatch) {
        const mins = parseDecimal(minMatch[1]);
        return mins !== null ? Math.round(mins * 60) : null;
      }
      const secMatch = s.match(/^(\d+)\s*(?:s|sec|sek)?$/);
      if (secMatch) {
        return parseIntValue(secMatch[1]);
      }
      return parseIntValue(s);
    }

    function normalizeExerciseEntry(rawEx, fallbackOrder) {
      if (!rawEx || typeof rawEx !== 'object') return null;
      const name = String(rawEx.exerciseName || rawEx.exercise_name || rawEx.name || '').trim().slice(0, 80);
      if (!name) return null;
      const orderVal = parseIntValue(rawEx.exerciseOrder !== undefined ? rawEx.exerciseOrder : rawEx.exercise_order);
      const setsVal = parseIntValue(rawEx.targetSets !== undefined ? rawEx.targetSets : (rawEx.target_sets !== undefined ? rawEx.target_sets : rawEx.sets));
      const rawRest = rawEx.restSec !== undefined ? rawEx.restSec : (rawEx.rest_sec !== undefined ? rawEx.rest_sec : rawEx.rest);
      const restVal = parseRestSeconds(rawRest);
      const rirVal = parseDecimal(rawEx.targetRir !== undefined ? rawEx.targetRir : rawEx.target_rir);
      const rpeVal = parseDecimal(rawEx.targetRpe !== undefined ? rawEx.targetRpe : rawEx.target_rpe);
      return {
        exerciseOrder: orderVal !== null ? Math.max(1, Math.min(99, orderVal)) : fallbackOrder,
        exerciseName: name,
        muscleGroup: String(rawEx.muscleGroup || rawEx.muscle_group || '').trim().slice(0, 40),
        equipment: String(rawEx.equipment || '').trim().slice(0, 60),
        equipmentSetting: String(rawEx.equipmentSetting || rawEx.equipment_setting || '').trim().slice(0, 60),
        warmupRule: String(rawEx.warmupRule || rawEx.warmup_rule || rawEx.warmup || '').trim().slice(0, 120),
        targetSets: setsVal !== null ? Math.max(1, Math.min(12, setsVal)) : 3,
        targetReps: String(rawEx.targetReps !== undefined ? rawEx.targetReps : (rawEx.target_reps !== undefined ? rawEx.target_reps : (rawEx.reps || ''))).trim().slice(0, 30),
        targetRir: rirVal !== null ? Math.max(0, Math.min(10, round1(rirVal))) : null,
        targetRpe: rpeVal !== null ? Math.max(1, Math.min(10, round1(rpeVal))) : null,
        restSec: restVal !== null ? Math.max(15, Math.min(1200, restVal)) : 90,
        tempo: String(rawEx.tempo || '').trim().slice(0, 30),
        progressionRule: String(rawEx.progressionRule || rawEx.progression_rule || '').trim().slice(0, 120),
        alternativeExercise: String(rawEx.alternativeExercise || rawEx.alternative_exercise || '').trim().slice(0, 80),
        note: String(rawEx.note || '').trim().slice(0, 200)
      };
    }

    function parseExerciseParts(exName, tailParts, fallbackOrder) {
      const data = { exerciseName: exName };
      const positional = [];

      for (let i = 0; i < tailParts.length; i++) {
        const tok = tailParts[i];
        if (!tok) {
          positional.push('');
          continue;
        }

        const kv = tok.match(/^([a-zA-Záäčďéíĺľňóôŕšťúýž_]+)\s*[:=]\s*(.+)$/i);
        if (kv) {
          const k = kv[1].toLowerCase();
          const v = kv[2].trim();
          if (k === 'sets' || k === 'target_sets' || k === 'serie' || k === 'série') {
            data.targetSets = parseIntValue(v);
            continue;
          }
          if (k === 'reps' || k === 'target_reps' || k === 'opakovania' || k === 'op') {
            data.targetReps = v;
            continue;
          }
          if (k === 'rest' || k === 'rest_sec' || k === 'pauza') {
            data.restSec = parseRestSeconds(v);
            continue;
          }
          if (k === 'warmup' || k === 'warmup_rule' || k === 'rozcvička' || k === 'rozcvicka') {
            data.warmupRule = v;
            continue;
          }
          if (k === 'rir' || k === 'target_rir') {
            data.targetRir = parseDecimal(v);
            continue;
          }
          if (k === 'rpe' || k === 'target_rpe') {
            data.targetRpe = parseDecimal(v);
            continue;
          }
          if (k === 'tempo') {
            data.tempo = v;
            continue;
          }
          if (k === 'muscle' || k === 'muscle_group' || k === 'partia') {
            data.muscleGroup = v;
            continue;
          }
          if (k === 'equipment' || k === 'stroj' || k === 'vybavenie') {
            data.equipment = v;
            continue;
          }
          if (k === 'setting' || k === 'equipment_setting' || k === 'nastavenie') {
            data.equipmentSetting = v;
            continue;
          }
          if (k === 'progression' || k === 'progression_rule' || k === 'progresia') {
            data.progressionRule = v;
            continue;
          }
          if (k === 'alt' || k === 'alternative' || k === 'alternative_exercise' || k === 'alternativa') {
            data.alternativeExercise = v;
            continue;
          }
          if (k === 'note' || k === 'pozn' || k === 'poznamka' || k === 'poznámka') {
            data.note = v;
            continue;
          }
        }

        const rirTok = tok.match(/^RIR\s+(\d+(?:[.,]\d+)?)$/i);
        if (rirTok) {
          data.targetRir = parseDecimal(rirTok[1]);
          continue;
        }
        const rpeTok = tok.match(/^RPE\s+(\d+(?:[.,]\d+)?)$/i);
        if (rpeTok) {
          data.targetRpe = parseDecimal(rpeTok[1]);
          continue;
        }
        const restTok = tok.match(/^(?:rest|pauza)\s+(.+)$/i);
        if (restTok) {
          const parsedRest = parseRestSeconds(restTok[1]);
          if (parsedRest !== null) {
            data.restSec = parsedRest;
            continue;
          }
        }
        const tempoTok = tok.match(/^tempo\s+(.+)$/i);
        if (tempoTok) {
          data.tempo = tempoTok[1].trim();
          continue;
        }

        positional.push(tok);
      }

      let pIdx = 0;
      if (positional.length > 0 && data.targetSets === undefined && data.targetReps === undefined) {
        const setsRepsMatch = positional[0].match(/^(\d{1,2})\s*[x×]\s*(\d+(?:\s*[-–—]\s*\d+)?(?:\s*[a-zA-Z%]+)?)$/i);
        if (setsRepsMatch) {
          data.targetSets = parseIntValue(setsRepsMatch[1]);
          data.targetReps = setsRepsMatch[2].trim();
          pIdx = 1;
        }
      }

      if (data.targetSets === undefined && pIdx < positional.length) {
        if (positional[pIdx] === '') {
          pIdx += 1;
        } else {
          const setsOnly = positional[pIdx].match(/^(\d{1,2})(?:\s*(?:s[eé]ri[eía]|sets?))?$/i);
          if (setsOnly) {
            data.targetSets = parseIntValue(setsOnly[1]);
            pIdx += 1;
          }
        }
      }
      if (data.targetReps === undefined && pIdx < positional.length) {
        data.targetReps = positional[pIdx];
        pIdx += 1;
      }
      if (data.restSec === undefined && pIdx < positional.length) {
        if (positional[pIdx] === '') {
          pIdx += 1;
        } else {
          const r = parseRestSeconds(positional[pIdx]);
          if (r !== null) {
            data.restSec = r;
            pIdx += 1;
          }
        }
      }
      if (data.warmupRule === undefined && pIdx < positional.length) {
        data.warmupRule = positional[pIdx];
        pIdx += 1;
      }
      if (data.muscleGroup === undefined && pIdx < positional.length) {
        data.muscleGroup = positional[pIdx];
        pIdx += 1;
      }
      if (data.equipment === undefined && pIdx < positional.length) {
        data.equipment = positional[pIdx];
        pIdx += 1;
      }
      if (data.equipmentSetting === undefined && pIdx < positional.length) {
        data.equipmentSetting = positional[pIdx];
        pIdx += 1;
      }
      if (data.note === undefined && pIdx < positional.length) {
        data.note = positional[pIdx];
        pIdx += 1;
      }

      return normalizeExerciseEntry(data, fallbackOrder);
    }

    const extracted = extractProgramBlock(rawText);
    const body = extracted.body;
    const hadHeaderOrEnvelope = extracted.hasEnvelopeOrHeader;

    // 1. Pokus o JSON formát (čistý JSON alebo po hlavičke / obálke KROKY_PROGRAM_V1)
    if (body.startsWith('{')) {
      try {
        const jsonCandidate = extractLeadingJsonObject(body);
        const obj = JSON.parse(jsonCandidate);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
          return { ok: false, error: 'Neplatný JSON objekt KROKY_PROGRAM_V1.' };
        }
        const tag = String(obj.format || obj.version || obj.schema || '').trim().toUpperCase();
        if (!hadHeaderOrEnvelope && tag !== 'KROKY_PROGRAM_V1') {
          return { ok: false, error: 'JSON musí obsahovať "format": "KROKY_PROGRAM_V1".' };
        }
        const program = {};
        const labels = [];
        let exerciseCount = 0;

        const mapSource = (obj.program && typeof obj.program === 'object' && !Array.isArray(obj.program))
          ? obj.program
          : ((obj.workouts && typeof obj.workouts === 'object' && !Array.isArray(obj.workouts)) ? obj.workouts : null);

        if (mapSource) {
          Object.keys(mapSource).forEach(rawLbl => {
            const lbl = String(rawLbl || '').trim().slice(0, 60);
            const list = Array.isArray(mapSource[rawLbl]) ? mapSource[rawLbl] : [];
            if (!lbl || list.length === 0) return;
            const normList = [];
            list.forEach((item, idx) => {
              const norm = normalizeExerciseEntry(item, idx + 1);
              if (norm) normList.push(norm);
            });
            if (normList.length > 0) {
              program[lbl] = normList;
              if (labels.indexOf(lbl) === -1) labels.push(lbl);
              exerciseCount += normList.length;
            }
          });
        } else if (Array.isArray(obj.exercises)) {
          obj.exercises.forEach(item => {
            if (!item || typeof item !== 'object') return;
            const lbl = String(item.workoutLabel || item.workout_label || 'Full Body A').trim().slice(0, 60);
            if (!lbl) return;
            if (!program[lbl]) {
              program[lbl] = [];
              if (labels.indexOf(lbl) === -1) labels.push(lbl);
            }
            const norm = normalizeExerciseEntry(item, program[lbl].length + 1);
            if (norm) {
              program[lbl].push(norm);
              exerciseCount += 1;
            }
          });
        }

        if (exerciseCount === 0) {
          return { ok: false, error: 'V importe sa nenašli žiadne cviky.' };
        }
        const declaredLabels = normalizeLabels(obj.workoutLabels || obj.workout_labels);
        const mergedLabels = declaredLabels.concat(labels).filter((v, i, a) => a.indexOf(v) === i);
        const splitName = String(obj.split || obj.trainingSplit || obj.training_split || '').trim().slice(0, 60);
        return {
          ok: true,
          split: splitName || null,
          workoutLabels: mergedLabels.length > 0 ? mergedLabels : labels,
          program: program,
          exerciseCount: exerciseCount
        };
      } catch (_) {
        return { ok: false, error: 'Neplatný JSON zápis v bloku KROKY_PROGRAM_V1.' };
      }
    }

    // 2. Textový formát (day: ... + "- " cviky alebo riadky Jednotka | Cvik | ...)
    if (!hadHeaderOrEnvelope) {
      return { ok: false, error: 'Plán musí začínať hlavičkou KROKY_PROGRAM_V1.' };
    }

    const lines = body.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      return { ok: false, error: 'Pod hlavičkou KROKY_PROGRAM_V1 sa nenašiel žiadny cvik.' };
    }

    const program = {};
    const labels = [];
    let splitName = '';
    let currentDay = null;
    let hasDaySections = false;
    let exerciseCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^KROKY_PROGRAM_V1_END$/i.test(line)) break;
      if (/^KROKY_PROGRAM_V1(?:_START)?$/i.test(line)) continue;
      if (/^#/.test(line)) continue;
      if (/^```/.test(line)) {
        if (exerciseCount > 0) break;
        continue;
      }

      const splitMatch = line.match(/^SPLIT\s*:\s*(.+)$/i);
      if (splitMatch) {
        splitName = splitMatch[1].trim().slice(0, 60);
        continue;
      }

      // Názov tréningovej jednotky (day: ...) — prísne oddelený od cvikov "- "
      const dayMatch = line.match(/^(?:DAY|DE[NŇ])\s*:\s*(.+)$/i);
      if (dayMatch) {
        const dayName = dayMatch[1].trim().slice(0, 60);
        currentDay = dayName || null;
        hasDaySections = true;
        continue;
      }

      // Cvik pod aktuálnym day: riadkom začínajúci "- "
      const bulletMatch = line.match(/^-\s+(.+)$/);
      if (bulletMatch) {
        if (!currentDay) continue;
        const bulletParts = bulletMatch[1].split('|').map(p => p.trim());
        const exName = bulletParts[0].slice(0, 80);
        if (!exName) continue;
        if (!program[currentDay]) {
          program[currentDay] = [];
          if (labels.indexOf(currentDay) === -1) labels.push(currentDay);
        }
        const norm = parseExerciseParts(exName, bulletParts.slice(1), program[currentDay].length + 1);
        if (norm) {
          program[currentDay].push(norm);
          exerciseCount += 1;
        }
        continue;
      }

      // Preskoč známe metadáta hlavičky (nesmú sa dostať do zoznamu jednotiek)
      if (/^(?:version|format|schema|client|goal|note|notes|comment|author|frequency|units|rest_default|days_per_week|workouts_per_week|planned_workouts_per_week|workout_labels|days)\s*:/i.test(line)) {
        continue;
      }

      // Ak blok používa day: sekcie, riadky bez "- " (napr. sprievodný text za blokom) nikdy neparsuj ako jednotky
      if (hasDaySections) continue;

      // Riadok začínajúci pomlčkou alebo odrážkou sa nikdy nesmie dostať do zoznamu jednotiek
      if (/^[-•*]/.test(line)) continue;

      // Spätne kompatibilný riadkový formát: Jednotka | Cvik | Série | Opakovania | Pauza | Rozcvička ...
      const parts = line.split('|').map(p => p.trim());
      if (parts.length < 2) continue;
      const lbl = parts[0].slice(0, 60);
      const exName = parts[1].slice(0, 80);
      if (!lbl || !exName || /^[-•*]/.test(lbl)) continue;
      if (!program[lbl]) {
        program[lbl] = [];
        if (labels.indexOf(lbl) === -1) labels.push(lbl);
      }
      const norm = parseExerciseParts(exName, parts.slice(2), program[lbl].length + 1);
      if (norm) {
        program[lbl].push(norm);
        exerciseCount += 1;
      }
    }

    if (exerciseCount === 0) {
      return { ok: false, error: 'Pod hlavičkou KROKY_PROGRAM_V1 sa nenašiel žiadny cvik.' };
    }

    return {
      ok: true,
      split: splitName || null,
      workoutLabels: labels,
      program: program,
      exerciseCount: exerciseCount
    };
  }

  // Aktualizuje iba Program (split/dni/cviky) a nikdy neprepíše ani nevymaže históriu Sets (lastByWorkout, recentSessions).
  function applyProgramImportToStore(targetStore, parsed) {
    if (!targetStore || !parsed || !parsed.ok) return false;
    targetStore.program = parsed.program;
    if (parsed.split) targetStore.trainingSplit = parsed.split;
    if (Array.isArray(parsed.workoutLabels) && parsed.workoutLabels.length > 0) {
      targetStore.workoutLabels = parsed.workoutLabels.slice();
      targetStore.hasCustomLabels = true;
    }
    return true;
  }

  function selectWorkoutLabel(nextLabel, forceRebuild) {
    const clean = typeof nextLabel === 'string' ? nextLabel.trim().slice(0, 60) : '';
    if (!clean) return;
    const dateKey = getActiveDateKey();
    const draft = getOrCreateDraft(dateKey);
    const changing = draft.workoutLabel !== clean;

    if (changing || forceRebuild || draft.exercises.length === 0) {
      if (changing && hasEnteredData(draft)) {
        draft.sessionId = genSessionId(dateKey);
      }
      draft.workoutLabel = clean;
      draft.exercises = buildExercisesFromProgram(clean);
      draft.updatedAt = Date.now();
      expandedSetKeys = {};
      expandedSettingKeys = {};
      expandedNoteKeys = {};
      expandedWarmupKeys = {};
      expandedPlannedKeys = {};
      currentExIdx = 0;
      saveStore();
    }
    render();
  }

  // Prísne Working Sets Only: len setType === 'working' sa započítava do pracovného objemu!
  function computeSummary(draft) {
    let workingSetsCount = 0;
    let totalSetsCount = 0;
    let doneSetsCount = 0;
    let workingVolumeKg = 0;
    let warmupVolumeExcludedCount = 0;

    if (draft && Array.isArray(draft.exercises)) {
      draft.exercises.forEach(ex => {
        (ex.sets || []).forEach(s => {
          totalSetsCount += 1;
          if (isUncommittedPlannedSet(s)) return;
          if (s.done) doneSetsCount += 1;
          const load = parseDecimal(s.loadKg);
          const reps = parseIntValue(s.reps);
          const hasWork = load !== null && reps !== null && load >= 0 && reps > 0;
          if (s.setType === 'working') {
            if (hasWork || s.done) {
              workingSetsCount += 1;
            }
            if (hasWork && load > 0) {
              workingVolumeKg += load * reps;
            }
          } else if (hasWork) {
            warmupVolumeExcludedCount += 1;
          }
        });
      });
    }

    return {
      workingSetsCount: workingSetsCount,
      totalSetsCount: totalSetsCount,
      doneSetsCount: doneSetsCount,
      workingVolumeKg: round1(workingVolumeKg),
      warmupVolumeExcludedCount: warmupVolumeExcludedCount
    };
  }

  function updateSummaryDom() {
    if (!ui) return;
    const draft = getOrCreateDraft(getActiveDateKey());
    const sum = computeSummary(draft);
    ui.workingSets.textContent = String(sum.workingSetsCount);
    ui.workingVolume.textContent = formatVolume(sum.workingVolumeKg);
    ui.doneSets.textContent = sum.doneSetsCount + '/' + sum.totalSetsCount;
    if (sum.warmupVolumeExcludedCount > 0) {
      ui.summaryNote.textContent = 'Pracovný objem zahŕňa len série W (' + sum.warmupVolumeExcludedCount + ' mimo W vynechaných).';
    } else {
      ui.summaryNote.textContent = 'Do objemu sa počítajú len pracovné série (W).';
    }
    renderStepNav(draft);
  }

  function setStatus(kind, text, retry) {
    statusKind = kind || '';
    statusText = text || '';
    showRetry = Boolean(retry);
    renderStatus();
  }

  function renderStatus() {
    if (!ui) return;
    if (!statusText) {
      ui.statusBox.hidden = true;
      return;
    }
    ui.statusBox.hidden = false;
    ui.statusBox.className = 'training-status-box' + (statusKind ? ' is-' + statusKind : '');
    ui.statusText.textContent = statusText;
    ui.retryBtn.hidden = !showRetry;
  }

  function renderToolsPanel() {
    if (!ui) return;
    const prefs = getPrefs();
    const isStep = prefs.stepViewMode === 'step';

    ui.viewToggleBtn.textContent = isStep ? 'Po krokoch' : 'Všetko';
    ui.viewToggleBtn.classList.toggle('active', isStep);
    ui.viewToggleBtn.setAttribute('aria-pressed', isStep ? 'true' : 'false');

    ui.soundToggleBtn.classList.toggle('active', prefs.soundOn);
    ui.soundToggleBtn.setAttribute('aria-pressed', prefs.soundOn ? 'true' : 'false');
    ui.soundToggleBtn.textContent = prefs.soundOn ? 'Audio: Zap' : 'Audio: Vyp';

    ui.vibrateToggleBtn.classList.toggle('active', prefs.vibrateOn);
    ui.vibrateToggleBtn.setAttribute('aria-pressed', prefs.vibrateOn ? 'true' : 'false');
    ui.vibrateToggleBtn.textContent = prefs.vibrateOn ? 'Vibr.: Zap' : 'Vibr.: Vyp';

    if (document.activeElement !== ui.volumeInput) {
      ui.volumeInput.value = String(prefs.timerVolume);
    }
    ui.volumeValue.textContent = prefs.timerVolume + ' %';

    const aodMap = [
      [ui.aodAutoBtn, 'auto'],
      [ui.aodOnBtn, 'on'],
      [ui.aodOffBtn, 'off']
    ];
    aodMap.forEach(pair => {
      const active = prefs.aodMode === pair[1];
      pair[0].classList.toggle('active', active);
      pair[0].setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    ui.roundExactBtn.classList.toggle('active', prefs.roundingMode === 'exact');
    ui.roundExactBtn.setAttribute('aria-pressed', prefs.roundingMode === 'exact' ? 'true' : 'false');
    ui.roundPlatesBtn.classList.toggle('active', prefs.roundingMode === 'plates');
    ui.roundPlatesBtn.setAttribute('aria-pressed', prefs.roundingMode === 'plates' ? 'true' : 'false');

    ui.weightStepBtn.textContent = 'Krok: ±' + formatLoad(getWeightStep()) + ' kg';
  }

  function setImportStatus(kind, msg) {
    if (!ui || !ui.importStatus) return;
    if (!msg) {
      ui.importStatus.hidden = true;
      ui.importStatus.textContent = '';
      ui.importStatus.className = 'training-manage-status';
      return;
    }
    ui.importStatus.hidden = false;
    ui.importStatus.textContent = msg;
    ui.importStatus.className = 'training-manage-status' + (kind ? ' is-' + kind : '');
  }

  function openManageModal() {
    if (!ui || !ui.manageModalBackdrop) return;
    manageModalOpen = true;
    const draft = getOrCreateDraft(getActiveDateKey());
    if (ui.splitInput) ui.splitInput.value = store.trainingSplit || '';
    if (ui.labelsInput) ui.labelsInput.value = getWorkoutChipLabels().join(', ');
    if (ui.customInput) {
      const labels = getWorkoutChipLabels();
      ui.customInput.value = labels.indexOf(draft.workoutLabel) === -1 ? draft.workoutLabel : '';
    }
    setImportStatus('', '');
    renderToolsPanel();
    renderManagePlannedSummary();
    ui.manageModalBackdrop.hidden = false;
  }

  function closeManageModal() {
    if (!ui || !ui.manageModalBackdrop || ui.manageModalBackdrop.hidden) return;
    manageModalOpen = false;
    ui.manageModalBackdrop.hidden = true;
  }

  function handleImportProgram() {
    if (!ui || !ui.importInput) return;
    const res = parseKrokyProgramV1(ui.importInput.value);
    if (!res.ok) {
      setImportStatus('error', res.error);
      return;
    }
    applyProgramImportToStore(store, res);
    const dateKey = getActiveDateKey();
    const curDraft = store.drafts[dateKey];
    const targetLabel = (curDraft && res.program[curDraft.workoutLabel])
      ? curDraft.workoutLabel
      : res.workoutLabels[0];
    if (!curDraft || !hasEnteredData(curDraft)) {
      store.drafts[dateKey] = {
        sessionId: (curDraft && curDraft.sessionId) || genSessionId(dateKey),
        workoutLabel: targetLabel,
        exercises: buildExercisesFromProgram(targetLabel),
        updatedAt: Date.now()
      };
      currentExIdx = 0;
    }
    saveStore();
    if (ui.splitInput) ui.splitInput.value = store.trainingSplit || '';
    if (ui.labelsInput) ui.labelsInput.value = getWorkoutChipLabels().join(', ');
    setImportStatus('ok', 'Importované: ' + res.exerciseCount + ' cvikov (' + res.workoutLabels.join(', ') + ').');
    const app = getApp();
    if (app) app.showToast('Plán KROKY_PROGRAM_V1 importovaný');
    vibrateIfAllowed(10);
    render();
  }

  function handleSaveSplitConfig() {
    if (!ui) return;
    const nextSplit = ui.splitInput ? ui.splitInput.value.trim().slice(0, 60) : '';
    const nextLabels = ui.labelsInput ? normalizeLabels(ui.labelsInput.value) : [];
    if (nextSplit) store.trainingSplit = nextSplit;
    if (nextLabels.length > 0) {
      store.workoutLabels = nextLabels;
      store.hasCustomLabels = true;
    }
    saveStore();
    vibrateIfAllowed(8);
    const app = getApp();
    if (app) app.showToast('Split a jednotky uložené');
    render();
  }

  function renderStepNav(draft) {
    if (!ui || !ui.stepNav || !ui.stepBar) return;
    const exercises = (draft && Array.isArray(draft.exercises)) ? draft.exercises : [];
    const total = exercises.length;

    if (total === 0) {
      ui.stepNav.hidden = true;
      ui.stepBar.hidden = true;
      return;
    }

    if (currentExIdx >= total) currentExIdx = total - 1;
    if (currentExIdx < 0) currentExIdx = 0;

    const prog = computeProgressStats(draft);
    ui.stepNav.hidden = false;
    ui.stepCounter.textContent = (currentExIdx + 1) + '/' + total;
    ui.stepPctBadge.textContent = prog.pct + '%';
    const offset = round1(RING_CIRCUMFERENCE * (1 - prog.pct / 100));
    ui.ringArc.setAttribute('stroke-dashoffset', String(offset));

    const prefs = getPrefs();
    ui.stepPills.textContent = '';
    exercises.forEach((ex, idx) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      const done = isExerciseComplete(ex);
      const active = idx === currentExIdx;
      pill.className = 'training-step-pill' + (done ? ' is-done' : '') + (active ? ' active' : '');
      pill.setAttribute('role', 'tab');
      pill.setAttribute('aria-selected', active ? 'true' : 'false');
      pill.setAttribute('aria-label', 'Cvik ' + (idx + 1) + (ex.exerciseName ? ': ' + ex.exerciseName : '') + (done ? ' (hotovo)' : ''));
      pill.textContent = done ? (idx + 1) + ' ✓' : String(idx + 1);
      pill.addEventListener('click', () => {
        vibrateIfAllowed(6);
        currentExIdx = idx;
        if (prefs.stepViewMode === 'step') {
          renderExercises(draft);
          renderStepNav(draft);
        } else {
          renderStepNav(draft);
          const cardEl = ui.exercises.querySelector('[data-ex-idx="' + idx + '"]');
          if (cardEl && typeof cardEl.scrollIntoView === 'function') {
            cardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      });
      ui.stepPills.appendChild(pill);
      if (active && typeof pill.scrollIntoView === 'function') {
        try {
          pill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        } catch (_) {}
      }
    });

    ui.stepBar.hidden = prefs.stepViewMode !== 'step';
    ui.stepPrevBtn.disabled = currentExIdx <= 0;
    ui.stepNextBtn.disabled = currentExIdx >= total - 1;
    renderStepTimerButton();
  }

  function renderStepTimerButton() {
    if (!ui || !ui.stepTimerBtn) return;
    ui.stepTimerBtn.classList.remove('is-active', 'is-warning', 'is-done');
    if (timer.doneFlash) {
      ui.stepTimerBtn.textContent = '⏱ Hotovo!';
      ui.stepTimerBtn.classList.add('is-done');
      return;
    }
    if (timer.active) {
      const ms = timer.paused ? timer.remainingMs : Math.max(0, timer.endsAt - Date.now());
      ui.stepTimerBtn.textContent = '⏱ ' + formatTimer(ms);
      if (!timer.paused && ms <= 10000 && ms > 0) {
        ui.stepTimerBtn.classList.add('is-warning');
      } else {
        ui.stepTimerBtn.classList.add('is-active');
      }
      return;
    }
    ui.stepTimerBtn.textContent = '⏱ Pauza';
  }

  function renderWorkoutChips(draft) {
    const labels = getWorkoutChipLabels().slice();
    if (draft.workoutLabel && labels.indexOf(draft.workoutLabel) === -1) {
      labels.push(draft.workoutLabel);
    }
    ui.workoutChips.textContent = '';

    labels.forEach(lbl => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = draft.workoutLabel === lbl;
      btn.className = 'training-chip-btn' + (active ? ' active' : '');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = lbl;
      btn.addEventListener('click', () => {
        vibrateIfAllowed(6);
        selectWorkoutLabel(lbl, false);
      });
      ui.workoutChips.appendChild(btn);
    });
  }

  function buildExerciseMetaLine(ex) {
    const parts = [];
    if (ex.targetSets || ex.targetReps) {
      const targetTxt = (ex.targetSets ? ex.targetSets + '×' : '') + (ex.targetReps || '');
      if (targetTxt) parts.push('Cieľ: ' + targetTxt);
    }
    if (ex.targetRir !== null && ex.targetRir !== undefined && ex.targetRir !== '') {
      parts.push('RIR ' + ex.targetRir);
    } else if (ex.targetRpe !== null && ex.targetRpe !== undefined && ex.targetRpe !== '') {
      parts.push('RPE ' + ex.targetRpe);
    }
    if (ex.restSec) parts.push('Pauza ' + ex.restSec + ' s');
    if (ex.tempo) parts.push('Tempo ' + ex.tempo);
    if (ex.progressionRule) parts.push(ex.progressionRule);
    return parts.join(' · ');
  }

  function formatHistoryBannerText(hist) {
    if (!hist || (!hist.lastSet && !hist.pr)) {
      return 'Bez histórie';
    }
    const app = getApp();
    const parts = [];
    if (hist.lastSet && hist.lastSet.loadKg !== null) {
      let lastPart = 'Posledné: ' + formatLoad(hist.lastSet.loadKg) + ' kg';
      if (hist.lastSet.reps !== null && hist.lastSet.reps > 0) {
        lastPart += ' × ' + hist.lastSet.reps;
      }
      if (hist.lastSet.date) {
        const dStr = (app && typeof app.formatShortDate === 'function' && /^\d{4}-\d{2}-\d{2}$/.test(hist.lastSet.date))
          ? app.formatShortDate(hist.lastSet.date)
          : hist.lastSet.date;
        lastPart += ' (' + dStr + ')';
      }
      parts.push(lastPart);
    }
    if (hist.pr && hist.pr.loadKg !== null && hist.pr.loadKg > 0) {
      let prPart = 'PR: ' + formatLoad(hist.pr.loadKg) + ' kg';
      if (hist.pr.reps !== null && hist.pr.reps > 0) {
        prPart += ' × ' + hist.pr.reps;
      }
      parts.push(prPart);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Bez histórie';
  }

  function applyLastWeightToExercise(ex, draft, hist) {
    const app = getApp();
    if (!ex || !hist || !hist.lastSet || hist.lastSet.loadKg === null || hist.lastSet.loadKg < 0) {
      if (app) app.showToast('Pre tento cvik nie je k dispozícii posledná váha.');
      return;
    }
    const updatedCount = applyLastWeightToDraftSets(ex.sets, hist.lastSet);
    if (updatedCount === 0) return;
    if (!ex.estWeightTouched) {
      ex.estWeight = formatLoad(round1(hist.lastSet.loadKg));
    }
    draft.updatedAt = Date.now();
    saveStore();
    vibrateIfAllowed(8);
    if (app) {
      app.showToast('Posledná váha ' + formatLoad(round1(hist.lastSet.loadKg)) + ' kg doplnená do ' + updatedCount + ' prac. sérií.');
    }
    renderExercises(draft);
    updateSummaryDom();
  }

  function applyRpeTone(el, rawValue) {
    if (!el) return;
    el.classList.remove('is-rpe-high', 'is-rpe-max');
    const val = parseDecimal(rawValue);
    if (val === null) return;
    if (val >= 8.5) {
      el.classList.add('is-rpe-max');
    } else if (val >= 8.0) {
      el.classList.add('is-rpe-high');
    }
  }

  function cycleSetType(ex, setObj) {
    const idx = SET_TYPES.indexOf(setObj.setType);
    const next = SET_TYPES[(idx + 1) % SET_TYPES.length];
    setObj.setType = next;
    saveStore();
    vibrateIfAllowed(6);
    renderExercises(getOrCreateDraft(getActiveDateKey()));
    updateSummaryDom();
  }

  function applyEstWeightToWorking(ex, draft) {
    const est = parseDecimal(ex.estWeight);
    const app = getApp();
    if (est === null || est < 0 || est > 500) {
      if (app) app.showToast('Zadaj najprv platný odhad váhy (kg).');
      return;
    }
    const formatted = formatLoad(round1(est));
    const working = (ex.sets || []).filter(s => s.setType === 'working');
    if (working.length === 0) return;
    const formattedSingle = formatLoad(round1(est));
    const existingPlan = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
    setPlannedExercise(store, draft.workoutLabel, ex.exerciseName, {
      targetDate: existingPlan ? existingPlan.targetDate : null,
      note: existingPlan ? existingPlan.note : '',
      sets: [{
        setType: 'working',
        loadKg: formattedSingle,
        reps: existingPlan && existingPlan.sets && existingPlan.sets[0] ? existingPlan.sets[0].reps : '',
        rpe: existingPlan && existingPlan.sets && existingPlan.sets[0] ? existingPlan.sets[0].rpe : ''
      }]
    });
    const empties = working.filter(s => !String(s.loadKg || '').trim() || isUncommittedPlannedSet(s));
    const targets = empties.length > 0 ? empties : working;
    targets.forEach(s => {
      s.loadKg = formatted;
      s.done = false;
      s.isPlannedPrefill = true;
    });
    draft.updatedAt = Date.now();
    saveStore();
    vibrateIfAllowed(8);
    if (app) app.showToast('Odhad ' + formatted + ' kg predvyplnený do ' + targets.length + ' prac. sérií (neoznačené ako hotové).');
    renderExercises(draft);
    updateSummaryDom();
  }

  function applyTargetRepsToWorking(ex, draft) {
    const targetUpper = parseTargetRepsUpper(ex.targetReps);
    const app = getApp();
    if (targetUpper === null) {
      if (app) app.showToast('Tento cvik nemá nastavený cieľ opakovaní.');
      return;
    }
    const working = (ex.sets || []).filter(s => s.setType === 'working');
    if (working.length === 0) return;
    const empties = working.filter(s => !String(s.reps || '').trim() || isUncommittedPlannedSet(s));
    const targets = empties.length > 0 ? empties : working;
    targets.forEach(s => {
      s.reps = String(targetUpper);
      s.isPlannedPrefill = false;
    });
    draft.updatedAt = Date.now();
    saveStore();
    vibrateIfAllowed(8);
    if (app) app.showToast('Cieľ ' + targetUpper + ' op. doplnený do ' + targets.length + ' prac. sérií.');
    renderExercises(draft);
    updateSummaryDom();
  }

  function renderWarmupCalculator(ex, draft, hist) {
    const box = document.createElement('div');
    box.className = 'warmup-box';

    ensureExerciseEstWeight(ex, hist);
    const warmupSpecs = getWarmupSpec(ex);

    const estRow = document.createElement('div');
    estRow.className = 'warmup-est-row';

    const estLbl = document.createElement('span');
    estLbl.className = 'warmup-est-label';
    estLbl.textContent = 'Odhad (kg)';

    const estStepper = document.createElement('div');
    estStepper.className = 'warmup-est-stepper';

    const estMinus = document.createElement('button');
    estMinus.type = 'button';
    estMinus.className = 'warmup-step-btn';
    estMinus.textContent = '−2,5';
    estMinus.setAttribute('aria-label', 'Znížiť odhad o 2,5 kg');

    const estInput = document.createElement('input');
    estInput.type = 'text';
    estInput.inputMode = 'decimal';
    estInput.className = 'warmup-est-input';
    estInput.placeholder = 'kg';
    estInput.value = ex.estWeight !== undefined && ex.estWeight !== null ? String(ex.estWeight) : '';
    estInput.setAttribute('aria-label', 'Odhad pracovnej váhy v kg');

    const estPlus = document.createElement('button');
    estPlus.type = 'button';
    estPlus.className = 'warmup-step-btn';
    estPlus.textContent = '+2,5';
    estPlus.setAttribute('aria-label', 'Zvýšiť odhad o 2,5 kg');

    const chipsWrap = warmupSpecs.length > 0 ? document.createElement('div') : null;
    if (chipsWrap) chipsWrap.className = 'warmup-chips';

    function updateWarmupChipLabels() {
      if (!chipsWrap) return;
      chipsWrap.textContent = '';
      const est = parseDecimal(ex.estWeight);
      warmupSpecs.forEach(spec => {
        const done = Boolean(ex.warmupDone && ex.warmupDone[spec.code]);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'warmup-chip' + (done ? ' is-done' : '');
        chip.setAttribute('aria-pressed', done ? 'true' : 'false');
        const codeSpan = document.createElement('span');
        codeSpan.className = 'warmup-chip-code';
        codeSpan.textContent = (done ? '✓ ' : '') + spec.code;

        const detailSpan = document.createElement('span');
        detailSpan.className = 'warmup-chip-detail';
        let detail = '';
        if (est !== null && est > 0) {
          detail = formatLoad(roundWarmupWeight(est * spec.pct)) + '×' + spec.reps;
        } else {
          detail = Math.round(spec.pct * 100) + '%×' + spec.reps;
        }
        detail += ' (' + spec.rest + 's)';
        detailSpan.textContent = detail;

        chip.appendChild(codeSpan);
        chip.appendChild(detailSpan);
        chip.addEventListener('click', () => {
          if (!ex.warmupDone || typeof ex.warmupDone !== 'object') ex.warmupDone = {};
          const nextDone = !ex.warmupDone[spec.code];
          ex.warmupDone[spec.code] = nextDone;
          draft.updatedAt = Date.now();
          saveStore();
          vibrateIfAllowed(nextDone ? 10 : 6);
          if (nextDone) {
            startRestTimer(spec.rest, (ex.exerciseName || 'Rozcvička') + ' · ' + spec.code);
          }
          updateWarmupChipLabels();
        });
        chipsWrap.appendChild(chip);
      });
    }

    function setEst(nextVal) {
      const clamped = Math.max(0, Math.min(500, round1(nextVal)));
      ex.estWeight = formatLoad(clamped);
      ex.estWeightTouched = true;
      estInput.value = ex.estWeight;
      const existingPlan = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
      if (!existingPlan || !Array.isArray(existingPlan.sets) || existingPlan.sets.length <= 1) {
        setPlannedExercise(store, draft.workoutLabel, ex.exerciseName, {
          targetDate: existingPlan ? existingPlan.targetDate : null,
          note: existingPlan ? existingPlan.note : '',
          sets: [{ setType: 'working', loadKg: ex.estWeight, reps: existingPlan && existingPlan.sets[0] ? existingPlan.sets[0].reps : '', rpe: existingPlan && existingPlan.sets[0] ? existingPlan.sets[0].rpe : '' }]
        });
        const curPlan = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
        if (curPlan) applyPlannedToDraftSets(ex.sets, curPlan, { onlyUncommitted: true });
      }
      draft.updatedAt = Date.now();
      scheduleSaveStore();
      updateWarmupChipLabels();
    }

    estMinus.addEventListener('click', () => {
      const cur = parseDecimal(ex.estWeight) || 0;
      vibrateIfAllowed(6);
      setEst(cur - 2.5);
    });

    estPlus.addEventListener('click', () => {
      const cur = parseDecimal(ex.estWeight) || 0;
      vibrateIfAllowed(6);
      setEst(cur + 2.5);
    });

    estInput.addEventListener('input', () => {
      ex.estWeight = estInput.value;
      ex.estWeightTouched = true;
      draft.updatedAt = Date.now();
      scheduleSaveStore();
      updateWarmupChipLabels();
    });

    estStepper.appendChild(estMinus);
    estStepper.appendChild(estInput);
    estStepper.appendChild(estPlus);
    estRow.appendChild(estLbl);
    estRow.appendChild(estStepper);
    box.appendChild(estRow);

    if (chipsWrap) {
      updateWarmupChipLabels();
      box.appendChild(chipsWrap);
    }

    const quickRow = document.createElement('div');
    quickRow.className = 'warmup-quick-row';

    const fillWeightBtn = document.createElement('button');
    fillWeightBtn.type = 'button';
    fillWeightBtn.className = 'warmup-quick-btn';
    fillWeightBtn.textContent = 'Odhad → W';
    fillWeightBtn.addEventListener('click', () => applyEstWeightToWorking(ex, draft));

    const fillRepsBtn = document.createElement('button');
    fillRepsBtn.type = 'button';
    fillRepsBtn.className = 'warmup-quick-btn';
    const targetUpper = parseTargetRepsUpper(ex.targetReps);
    fillRepsBtn.textContent = targetUpper ? 'Cieľ op. (' + targetUpper + ')' : 'Cieľ op.';
    fillRepsBtn.disabled = targetUpper === null;
    fillRepsBtn.addEventListener('click', () => applyTargetRepsToWorking(ex, draft));

    quickRow.appendChild(fillWeightBtn);
    quickRow.appendChild(fillRepsBtn);
    box.appendChild(quickRow);

    return box;
  }

  function renderExercises(draft) {
    ui.exercises.textContent = '';

    const exercises = (draft && Array.isArray(draft.exercises)) ? draft.exercises : [];
    if (exercises.length === 0) {
      ui.emptyState.hidden = false;
      const hasProgram = store.program && Object.keys(store.program).length > 0;
      ui.emptyTitle.textContent = hasProgram
        ? 'Jednotka "' + draft.workoutLabel + '" nemá cviky'
        : 'Tréningový plán nie je vyplnený';
      ui.emptySub.textContent = 'Klikni na „+ Pridať cvik“ a zaznamenaj si vlastné cviky a série.';
      return;
    }

    ui.emptyState.hidden = true;
    const isStep = getPrefs().stepViewMode === 'step';
    if (currentExIdx >= exercises.length) currentExIdx = exercises.length - 1;
    if (currentExIdx < 0) currentExIdx = 0;

    const indices = isStep ? [currentExIdx] : exercises.map((_, i) => i);

    indices.forEach(exIdx => {
      const ex = exercises[exIdx];
      if (!ex) return;

      const card = document.createElement('section');
      card.className = 'exercise-card';
      card.setAttribute('data-ex-idx', String(exIdx));
      card.setAttribute('data-ex-uid', ex.uid || '');

      // Header
      const head = document.createElement('div');
      head.className = 'exercise-head';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'exercise-title-wrap';

      if (ex.isCustom) {
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'manual-input exercise-name-input';
        nameInput.maxLength = 80;
        nameInput.placeholder = 'Názov cviku (napr. Drep na lavičke)';
        nameInput.value = ex.exerciseName || '';
        nameInput.setAttribute('aria-label', 'Názov cviku');
        nameInput.addEventListener('input', () => {
          ex.exerciseName = nameInput.value;
          if (!String(ex.equipmentSetting || '').trim() && ex.exerciseName.trim()) {
            const resolvedSetting = resolveEquipmentSetting(store, ex.exerciseName, '');
            if (resolvedSetting) {
              ex.equipmentSetting = resolvedSetting;
            }
          }
          draft.updatedAt = Date.now();
          scheduleSaveStore();
        });
        titleWrap.appendChild(nameInput);
      } else {
        const title = document.createElement('h3');
        title.className = 'exercise-name';
        title.textContent = (exIdx + 1) + '. ' + ex.exerciseName;
        titleWrap.appendChild(title);
      }

      const subParts = [];
      if (ex.muscleGroup) subParts.push(ex.muscleGroup);
      if (ex.equipment) subParts.push(ex.equipment);
      if (subParts.length > 0) {
        const sub = document.createElement('div');
        sub.className = 'exercise-sub';
        sub.textContent = subParts.join(' · ');
        titleWrap.appendChild(sub);
      }

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'exercise-remove-btn';
      removeBtn.textContent = '✕';
      removeBtn.setAttribute('aria-label', 'Odstrániť cvik ' + (ex.exerciseName || ''));
      removeBtn.addEventListener('click', () => {
        draft.exercises.splice(exIdx, 1);
        if (currentExIdx >= draft.exercises.length) {
          currentExIdx = Math.max(0, draft.exercises.length - 1);
        }
        draft.updatedAt = Date.now();
        saveStore();
        renderExercises(draft);
        updateSummaryDom();
      });

      head.appendChild(titleWrap);
      head.appendChild(removeBtn);
      card.appendChild(head);

      // Metadata line
      const metaText = buildExerciseMetaLine(ex);
      if (metaText) {
        const meta = document.createElement('div');
        meta.className = 'exercise-meta';
        meta.textContent = metaText;
        card.appendChild(meta);
      }

      // História zo Sets (working): Posledné + PR alebo neutrálne "Bez histórie" + tlačidlo "Použiť poslednú váhu"
      const hist = computeExerciseHistory(draft.workoutLabel, ex.exerciseName);
      const hasHistory = Boolean(hist && (hist.lastSet || hist.pr));
      const hasLastWeight = Boolean(hist && hist.lastSet && hist.lastSet.loadKg !== null && hist.lastSet.loadKg >= 0);
      const histText = formatHistoryBannerText(hist);
      const prBadgeEl = document.createElement('span');
      prBadgeEl.className = 'exercise-pr-badge';
      prBadgeEl.textContent = 'NOVÝ PR!';
      prBadgeEl.hidden = !exerciseHasNewPr(ex, hist);

      const lastRow = document.createElement('div');
      lastRow.className = 'exercise-last-row';

      const lastEl = document.createElement('div');
      lastEl.className = 'exercise-last' + (hasHistory ? '' : ' is-empty');
      lastEl.textContent = histText;
      lastRow.appendChild(lastEl);
      lastRow.appendChild(prBadgeEl);

      const useLastBtn = document.createElement('button');
      useLastBtn.type = 'button';
      useLastBtn.className = 'exercise-use-last-btn';
      useLastBtn.textContent = 'Použiť poslednú váhu';
      useLastBtn.disabled = !hasLastWeight;
      useLastBtn.setAttribute('aria-label', hasLastWeight
        ? 'Použiť poslednú váhu ' + formatLoad(hist.lastSet.loadKg) + ' kg'
        : 'Použiť poslednú váhu — bez histórie');
      useLastBtn.addEventListener('click', () => applyLastWeightToExercise(ex, draft, hist));
      lastRow.appendChild(useLastBtn);

      card.appendChild(lastRow);

      // Predpríprava tréningu (planned vrstva — uložená samostatne, nikdy neovplyvňuje Sets/PR/objem)
      const plannedEntry = getPlannedExercise(store, draft.workoutLabel, ex.exerciseName);
      const plannedKey = draft.workoutLabel + '||' + normalizeExerciseName(ex.exerciseName || ex.uid);
      const plannedDetails = document.createElement('details');
      plannedDetails.className = 'planned-details';
      plannedDetails.open = Boolean(expandedPlannedKeys[plannedKey]);

      const plannedSummary = document.createElement('summary');
      plannedSummary.className = 'planned-details-summary';
      const plannedTitleSpan = document.createElement('span');
      plannedTitleSpan.className = 'planned-details-title';
      const plannedMetaSpan = document.createElement('span');
      plannedMetaSpan.className = 'planned-details-meta';

      function syncPlannedSummaryUi(curEntry) {
        const text = formatPlannedSummary(curEntry);
        plannedTitleSpan.textContent = text ? ('Plán: ' + text) : 'Plán (predpríprava)';
        plannedMetaSpan.textContent = curEntry ? 'Upraviť' : 'Nastaviť';
        plannedDetails.classList.toggle('has-plan', Boolean(curEntry));
      }
      syncPlannedSummaryUi(plannedEntry);

      plannedSummary.appendChild(plannedTitleSpan);
      plannedSummary.appendChild(plannedMetaSpan);
      plannedDetails.appendChild(plannedSummary);
      plannedDetails.appendChild(renderPlannedBox(ex, draft, (nextEntry) => {
        syncPlannedSummaryUi(nextEntry);
        renderManagePlannedSummary();
      }));
      plannedDetails.addEventListener('toggle', () => {
        expandedPlannedKeys[plannedKey] = plannedDetails.open;
      });
      card.appendChild(plannedDetails);

      // Zbaliteľné nastavenie zariadenia
      const settingWrap = document.createElement('div');
      settingWrap.className = 'exercise-setting-wrap';
      const isSettingOpen = Boolean(expandedSettingKeys[ex.uid]);

      const settingToggle = document.createElement('button');
      settingToggle.type = 'button';
      settingToggle.className = 'exercise-setting-toggle';
      settingToggle.setAttribute('aria-expanded', isSettingOpen ? 'true' : 'false');

      const settingToggleText = document.createElement('span');
      settingToggleText.className = 'exercise-setting-toggle-text';
      settingToggleText.textContent = '⚙ Nastavenie: ' + (ex.equipmentSetting ? ex.equipmentSetting : 'nezadané');

      const settingEnd = document.createElement('span');
      settingEnd.className = 'exercise-setting-toggle-end';
      const settingSavedDot = document.createElement('span');
      settingSavedDot.className = 'exercise-setting-saved';
      settingSavedDot.textContent = '✓';
      settingSavedDot.hidden = !ex.equipmentSetting;
      const settingArrow = document.createElement('span');
      settingArrow.textContent = isSettingOpen ? '▾' : '›';
      settingEnd.appendChild(settingSavedDot);
      settingEnd.appendChild(settingArrow);

      settingToggle.appendChild(settingToggleText);
      settingToggle.appendChild(settingEnd);
      settingToggle.addEventListener('click', () => {
        expandedSettingKeys[ex.uid] = !expandedSettingKeys[ex.uid];
        renderExercises(draft);
      });
      settingWrap.appendChild(settingToggle);

      if (isSettingOpen) {
        const settingInput = document.createElement('input');
        settingInput.type = 'text';
        settingInput.maxLength = 60;
        settingInput.className = 'manual-input exercise-setting-input';
        settingInput.placeholder = 'Napr. sedadlo 4, opierka 2, úchop úzky';
        settingInput.value = ex.equipmentSetting || '';
        settingInput.setAttribute('aria-label', 'Nastavenie zariadenia');
        settingInput.addEventListener('input', () => {
          const val = settingInput.value.slice(0, 60);
          ex.equipmentSetting = val;
          setEquipmentSettingOverride(store, ex.exerciseName, val);
          settingToggleText.textContent = '⚙ Nastavenie: ' + (val.trim() ? val.trim() : 'nezadané');
          settingSavedDot.hidden = !val.trim();
          draft.updatedAt = Date.now();
          scheduleSaveStore();
        });
        settingWrap.appendChild(settingInput);
      }
      card.appendChild(settingWrap);

      // Voliteľné rozcvičenie / ramping (zbaliteľné, nikdy neblokuje uloženie)
      const warmupDetails = document.createElement('details');
      warmupDetails.className = 'warmup-details';
      warmupDetails.open = Boolean(expandedWarmupKeys[ex.uid]);
      const warmupSummary = document.createElement('summary');
      warmupSummary.className = 'warmup-details-summary';
      const warmupTitleSpan = document.createElement('span');
      warmupTitleSpan.textContent = 'Rozcvička / ramping (voliteľné)';
      const warmupSpecsCount = getWarmupSpec(ex).length;
      const warmupDoneCount = ex.warmupDone
        ? Object.keys(ex.warmupDone).filter(k => ex.warmupDone[k]).length
        : 0;
      const warmupMetaSpan = document.createElement('span');
      warmupMetaSpan.className = 'warmup-details-summary-meta';
      if (warmupSpecsCount > 0 && warmupDoneCount > 0) {
        warmupMetaSpan.textContent = warmupDoneCount + '/' + warmupSpecsCount + ' ✓';
      } else if (ex.estWeight) {
        warmupMetaSpan.textContent = 'Odhad ' + ex.estWeight + ' kg';
      } else {
        warmupMetaSpan.textContent = 'Otvoriť';
      }
      warmupSummary.appendChild(warmupTitleSpan);
      warmupSummary.appendChild(warmupMetaSpan);
      warmupDetails.appendChild(warmupSummary);
      warmupDetails.appendChild(renderWarmupCalculator(ex, draft, hist));
      warmupDetails.addEventListener('toggle', () => {
        expandedWarmupKeys[ex.uid] = warmupDetails.open;
      });
      card.appendChild(warmupDetails);

      // Zoznam sérií (2-riadkový ergonomický layout pre 360px bez overflow)
      const setList = document.createElement('div');
      setList.className = 'set-list';

      const rowLabelRefs = [];
      function refreshExercisePrUi() {
        prBadgeEl.hidden = !exerciseHasNewPr(ex, hist);
        rowLabelRefs.forEach(ref => {
          const setPr = isSetBeatingPr(ref.s, hist);
          ref.el.classList.toggle('is-pr', setPr);
          ref.el.textContent = ref.baseLabel + (setPr ? ' · PR!' : '');
        });
      }

      (ex.sets || []).forEach((s, setIdx) => {
        const item = document.createElement('div');
        item.className = 'set-item' + (s.done ? ' is-done' : '');

        const topRow = document.createElement('div');
        topRow.className = 'set-top-row';

        const metaType = SET_TYPE_META[s.setType] || SET_TYPE_META.working;
        const typeBtn = document.createElement('button');
        typeBtn.type = 'button';
        typeBtn.className = 'set-type-btn ' + metaType.cls;
        typeBtn.textContent = metaType.short;
        typeBtn.setAttribute('aria-label', metaType.label + ' — klepnutím zmeníš typ');
        typeBtn.setAttribute('title', metaType.label);
        typeBtn.addEventListener('click', () => cycleSetType(ex, s));

        const baseLabel = 'Séria ' + (setIdx + 1);
        const setPr = isSetBeatingPr(s, hist);
        const rowLabel = document.createElement('span');
        rowLabel.className = 'set-row-label' + (setPr ? ' is-pr' : '');
        rowLabel.textContent = baseLabel + (setPr ? ' · PR!' : '');
        rowLabelRefs.push({ s: s, el: rowLabel, baseLabel: baseLabel });

        const timerBtn = document.createElement('button');
        timerBtn.type = 'button';
        timerBtn.className = 'set-timer-btn';
        timerBtn.textContent = '⏱';
        timerBtn.setAttribute('aria-label', 'Spustiť pauzu ' + (ex.restSec || 90) + ' s');
        timerBtn.addEventListener('click', () => {
          vibrateIfAllowed(8);
          startRestTimer(ex.restSec || 90, ex.exerciseName || 'Pauza');
        });

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'set-done-btn' + (s.done ? ' is-done' : '');
        doneBtn.textContent = '✓';
        doneBtn.setAttribute('aria-pressed', s.done ? 'true' : 'false');
        doneBtn.setAttribute('aria-label', s.done ? 'Séria dokončená' : 'Označiť sériu ako dokončenú');
        doneBtn.addEventListener('click', () => {
          s.done = !s.done;
          if (s.done) {
            s.isPlannedPrefill = false;
          }
          draft.updatedAt = Date.now();
          saveStore();
          vibrateIfAllowed(s.done ? 12 : 6);
          if (s.done) {
            startRestTimer(ex.restSec || 90, ex.exerciseName || 'Pauza');
          }
          renderExercises(draft);
          updateSummaryDom();
        });

        const isExpanded = Boolean(expandedSetKeys[s.uid]);
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'set-more-btn' + (isExpanded ? ' is-open' : '');
        moreBtn.textContent = '⋯';
        moreBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
        moreBtn.setAttribute('aria-label', 'Detail série ' + (setIdx + 1));
        moreBtn.addEventListener('click', () => {
          expandedSetKeys[s.uid] = !expandedSetKeys[s.uid];
          renderExercises(draft);
        });

        topRow.appendChild(typeBtn);
        topRow.appendChild(rowLabel);
        topRow.appendChild(timerBtn);
        topRow.appendChild(doneBtn);
        topRow.appendChild(moreBtn);
        item.appendChild(topRow);

        // Controls row: kg stepper | reps stepper
        const controlsRow = document.createElement('div');
        controlsRow.className = 'set-controls-row';

        const prevWorking = hist.lastSets[setIdx] || null;
        const plannedSetsForHint = (plannedEntry && Array.isArray(plannedEntry.sets)) ? plannedEntry.sets : [];
        const plannedHint = plannedSetsForHint[setIdx] || null;

        const kgStepper = document.createElement('div');
        kgStepper.className = 'set-stepper';

        const loadMinus = document.createElement('button');
        loadMinus.type = 'button';
        loadMinus.className = 'set-adj-btn';
        loadMinus.textContent = '−';
        loadMinus.setAttribute('aria-label', 'Znížiť záťaž o ' + formatLoad(getWeightStep()) + ' kg');

        const loadInput = document.createElement('input');
        loadInput.type = 'text';
        loadInput.inputMode = 'decimal';
        loadInput.className = 'set-input' + (isUncommittedPlannedSet(s) && String(s.loadKg || '').trim() ? ' is-planned-prefill' : '');
        loadInput.setAttribute('data-set-load-idx', String(setIdx));
        loadInput.placeholder = (plannedHint && String(plannedHint.loadKg || '').trim())
          ? String(plannedHint.loadKg).trim()
          : (prevWorking && parseDecimal(prevWorking.loadKg) !== null ? formatLoad(parseDecimal(prevWorking.loadKg)) : 'kg');
        loadInput.value = s.loadKg !== undefined && s.loadKg !== null ? String(s.loadKg) : '';
        loadInput.setAttribute('aria-label', 'Záťaž v kg pre sériu ' + (setIdx + 1));

        const loadPlus = document.createElement('button');
        loadPlus.type = 'button';
        loadPlus.className = 'set-adj-btn';
        loadPlus.textContent = '+';
        loadPlus.setAttribute('aria-label', 'Zvýšiť záťaž o ' + formatLoad(getWeightStep()) + ' kg');

        function adjustLoad(delta) {
          const base = parseDecimal(s.loadKg);
          const seed = base !== null ? base : (prevWorking && parseDecimal(prevWorking.loadKg) !== null ? parseDecimal(prevWorking.loadKg) : 0);
          const next = Math.max(0, Math.min(500, round1(seed + delta)));
          s.loadKg = formatLoad(next);
          s.isPlannedPrefill = false;
          loadInput.classList.remove('is-planned-prefill');
          loadInput.value = s.loadKg;
          draft.updatedAt = Date.now();
          scheduleSaveStore();
          vibrateIfAllowed(5);
          refreshExercisePrUi();
          updateSummaryDom();
        }

        loadMinus.addEventListener('click', () => adjustLoad(-getWeightStep()));
        loadPlus.addEventListener('click', () => adjustLoad(getWeightStep()));
        loadInput.addEventListener('input', () => {
          s.loadKg = loadInput.value;
          s.isPlannedPrefill = false;
          loadInput.classList.remove('is-planned-prefill');
          draft.updatedAt = Date.now();
          scheduleSaveStore();
          refreshExercisePrUi();
          updateSummaryDom();
        });

        kgStepper.appendChild(loadMinus);
        kgStepper.appendChild(loadInput);
        kgStepper.appendChild(loadPlus);

        const repsStepper = document.createElement('div');
        repsStepper.className = 'set-stepper is-reps';

        const repsMinus = document.createElement('button');
        repsMinus.type = 'button';
        repsMinus.className = 'set-adj-btn';
        repsMinus.textContent = '−';
        repsMinus.setAttribute('aria-label', 'Znížiť opakovania o 1');

        const repsInput = document.createElement('input');
        repsInput.type = 'text';
        repsInput.inputMode = 'numeric';
        repsInput.className = 'set-input' + (isUncommittedPlannedSet(s) && String(s.reps || '').trim() ? ' is-planned-prefill' : '');
        repsInput.setAttribute('data-set-reps-idx', String(setIdx));
        repsInput.placeholder = (plannedHint && String(plannedHint.reps || '').trim())
          ? String(plannedHint.reps).trim()
          : (prevWorking && parseIntValue(prevWorking.reps) !== null ? String(parseIntValue(prevWorking.reps)) : 'op.');
        repsInput.value = s.reps !== undefined && s.reps !== null ? String(s.reps) : '';
        repsInput.setAttribute('aria-label', 'Opakovania pre sériu ' + (setIdx + 1));

        const repsPlus = document.createElement('button');
        repsPlus.type = 'button';
        repsPlus.className = 'set-adj-btn';
        repsPlus.textContent = '+';
        repsPlus.setAttribute('aria-label', 'Zvýšiť opakovania o 1');

        function adjustReps(delta) {
          const base = parseIntValue(s.reps);
          const seed = base !== null ? base : (prevWorking && parseIntValue(prevWorking.reps) !== null ? parseIntValue(prevWorking.reps) : 0);
          const next = Math.max(0, Math.min(200, seed + delta));
          s.reps = String(next);
          s.isPlannedPrefill = false;
          repsInput.classList.remove('is-planned-prefill');
          repsInput.value = s.reps;
          draft.updatedAt = Date.now();
          scheduleSaveStore();
          vibrateIfAllowed(5);
          refreshExercisePrUi();
          updateSummaryDom();
        }

        repsMinus.addEventListener('click', () => adjustReps(-1));
        repsPlus.addEventListener('click', () => adjustReps(1));
        repsInput.addEventListener('input', () => {
          s.reps = repsInput.value;
          s.isPlannedPrefill = false;
          repsInput.classList.remove('is-planned-prefill');
          draft.updatedAt = Date.now();
          scheduleSaveStore();
          refreshExercisePrUi();
          updateSummaryDom();
        });

        repsStepper.appendChild(repsMinus);
        repsStepper.appendChild(repsInput);
        repsStepper.appendChild(repsPlus);

        const rpeSelect = document.createElement('select');
        rpeSelect.className = 'set-rpe-select';
        rpeSelect.setAttribute('aria-label', 'RPE pre sériu ' + (setIdx + 1) + ' (voliteľné)');
        RPE_OPTIONS.forEach(optVal => {
          const opt = document.createElement('option');
          opt.value = optVal;
          opt.textContent = optVal === '' ? 'RPE —' : 'RPE ' + optVal.replace('.', ',');
          rpeSelect.appendChild(opt);
        });
        const resolvedRpe = resolveDefaultSetRpe(s.rpe, ex.targetRpe, ex.targetRir, Boolean(s.rpeTouched));
        if (!s.rpeTouched && (s.rpe === undefined || s.rpe === null || String(s.rpe).trim() === '') && resolvedRpe !== '') {
          s.rpe = resolvedRpe;
        }
        rpeSelect.value = RPE_OPTIONS.indexOf(resolvedRpe) !== -1 ? resolvedRpe : '';
        applyRpeTone(rpeSelect, rpeSelect.value);
        rpeSelect.addEventListener('change', () => {
          s.rpe = rpeSelect.value;
          s.rpeTouched = true;
          applyRpeTone(rpeSelect, s.rpe);
          draft.updatedAt = Date.now();
          scheduleSaveStore();
        });

        controlsRow.appendChild(kgStepper);
        controlsRow.appendChild(repsStepper);
        controlsRow.appendChild(rpeSelect);
        item.appendChild(controlsRow);

        if (isExpanded) {
          const extra = document.createElement('div');
          extra.className = 'set-extra';

          const rirField = document.createElement('div');
          rirField.className = 'set-extra-field';
          const rirLbl = document.createElement('span');
          rirLbl.className = 'set-extra-label';
          rirLbl.textContent = 'RIR';
          const rirInput = document.createElement('input');
          rirInput.type = 'text';
          rirInput.inputMode = 'decimal';
          rirInput.className = 'set-input';
          rirInput.placeholder = ex.targetRir !== null && ex.targetRir !== undefined && ex.targetRir !== '' ? String(ex.targetRir) : '0–10';
          rirInput.value = s.rir !== undefined && s.rir !== null ? String(s.rir) : '';
          rirInput.setAttribute('aria-label', 'RIR pre sériu ' + (setIdx + 1));
          rirInput.addEventListener('input', () => {
            s.rir = rirInput.value;
            draft.updatedAt = Date.now();
            scheduleSaveStore();
          });
          rirField.appendChild(rirLbl);
          rirField.appendChild(rirInput);

          const noteField = document.createElement('div');
          noteField.className = 'set-extra-field';
          const noteLbl = document.createElement('span');
          noteLbl.className = 'set-extra-label';
          noteLbl.textContent = 'Pozn.';
          const noteInput = document.createElement('input');
          noteInput.type = 'text';
          noteInput.maxLength = 200;
          noteInput.className = 'set-input set-note-input';
          noteInput.placeholder = 'Poznámka';
          noteInput.value = s.note || '';
          noteInput.setAttribute('aria-label', 'Poznámka k sérii ' + (setIdx + 1));
          noteInput.addEventListener('input', () => {
            s.note = noteInput.value;
            draft.updatedAt = Date.now();
            scheduleSaveStore();
          });
          noteField.appendChild(noteLbl);
          noteField.appendChild(noteInput);

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'set-del-btn';
          delBtn.textContent = '✕';
          delBtn.setAttribute('aria-label', 'Odstrániť sériu ' + (setIdx + 1));
          delBtn.addEventListener('click', () => {
            ex.sets.splice(setIdx, 1);
            delete expandedSetKeys[s.uid];
            draft.updatedAt = Date.now();
            saveStore();
            renderExercises(draft);
            updateSummaryDom();
          });

          extra.appendChild(rirField);
          extra.appendChild(noteField);
          extra.appendChild(delBtn);
          item.appendChild(extra);
        }

        setList.appendChild(item);
      });

      card.appendChild(setList);

      // Footer (+ Pridať sériu, + Pozn. na úrovni cviku, pauza)
      const noteOpen = Boolean(expandedNoteKeys[ex.uid]);
      const footer = document.createElement('div');
      footer.className = 'exercise-footer';

      const footerActions = document.createElement('div');
      footerActions.className = 'exercise-footer-actions';

      const addSetBtn = document.createElement('button');
      addSetBtn.type = 'button';
      addSetBtn.className = 'exercise-add-set-btn';
      addSetBtn.textContent = '+ Pridať sériu';
      addSetBtn.addEventListener('click', () => {
        const prev = ex.sets && ex.sets.length > 0 ? ex.sets[ex.sets.length - 1] : null;
        ex.sets.push({
          uid: genUid(),
          setType: 'working',
          loadKg: prev ? prev.loadKg : '',
          reps: '',
          rir: '',
          rpe: resolveDefaultSetRpe('', ex.targetRpe, ex.targetRir, false),
          rpeTouched: false,
          note: '',
          done: false
        });
        draft.updatedAt = Date.now();
        saveStore();
        renderExercises(draft);
        updateSummaryDom();
      });

      const noteToggleBtn = document.createElement('button');
      noteToggleBtn.type = 'button';
      noteToggleBtn.className = 'exercise-note-toggle' + (ex.note ? ' is-active' : '');
      noteToggleBtn.textContent = ex.note ? '✓ Pozn.' : '+ Pozn.';
      noteToggleBtn.setAttribute('aria-expanded', noteOpen ? 'true' : 'false');
      noteToggleBtn.addEventListener('click', () => {
        expandedNoteKeys[ex.uid] = !expandedNoteKeys[ex.uid];
        renderExercises(draft);
      });

      footerActions.appendChild(addSetBtn);
      footerActions.appendChild(noteToggleBtn);

      const restHint = document.createElement('span');
      restHint.className = 'exercise-rest-hint';
      restHint.textContent = 'Pauza: ' + (ex.restSec || 90) + ' s';

      footer.appendChild(footerActions);
      footer.appendChild(restHint);
      card.appendChild(footer);

      if (noteOpen) {
        const noteWrap = document.createElement('div');
        noteWrap.className = 'exercise-note-wrap';
        const exNoteInput = document.createElement('input');
        exNoteInput.type = 'text';
        exNoteInput.maxLength = 200;
        exNoteInput.className = 'manual-input exercise-note-input';
        exNoteInput.placeholder = 'Poznámka k cviku (technika, pocit…)';
        exNoteInput.value = ex.note || '';
        exNoteInput.setAttribute('aria-label', 'Poznámka k cviku');
        exNoteInput.addEventListener('input', () => {
          ex.note = exNoteInput.value;
          noteToggleBtn.classList.toggle('is-active', Boolean(ex.note.trim()));
          noteToggleBtn.textContent = ex.note.trim() ? '✓ Pozn.' : '+ Pozn.';
          draft.updatedAt = Date.now();
          scheduleSaveStore();
        });
        noteWrap.appendChild(exNoteInput);
        card.appendChild(noteWrap);
      }

      ui.exercises.appendChild(card);
    });
  }

  function renderHistory() {
    ui.history.textContent = '';
    const sessions = Array.isArray(store.recentSessions) ? store.recentSessions : [];
    const app = getApp();

    if (sessions.length === 0) {
      ui.historyMeta.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'training-history-empty';
      empty.textContent = 'Zatiaľ bez uložených silových tréningov.';
      ui.history.appendChild(empty);
      return;
    }

    ui.historyMeta.textContent = sessions.length + ' sedení';

    sessions.slice(0, 10).forEach(sess => {
      const item = document.createElement('div');
      item.className = 'training-history-item';

      const left = document.createElement('div');
      left.className = 'training-history-left';

      const title = document.createElement('div');
      title.className = 'training-history-title';
      title.textContent = sess.workoutLabel || 'Silový tréning';

      const dateEl = document.createElement('div');
      dateEl.className = 'training-history-date';
      const rawDate = sess.dateKey || sess.date || '';
      dateEl.textContent = (app && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) ? app.formatShortDate(rawDate) : rawDate;

      left.appendChild(title);
      left.appendChild(dateEl);

      const right = document.createElement('div');
      right.className = 'training-history-right';
      const vol = parseDecimal(sess.workingVolumeKg !== undefined ? sess.workingVolumeKg : sess.workingVolumeLoadKg) || 0;
      const wSets = parseIntValue(sess.workingSetsCount) || 0;
      right.textContent = formatVolume(vol) + ' · ' + wSets + ' W';

      item.appendChild(left);
      item.appendChild(right);
      ui.history.appendChild(item);
    });
  }

  function render() {
    if (!ui) return;
    if (!isTrainingModuleEnabled()) {
      if (ui.gymWrap) ui.gymWrap.hidden = true;
      if (ui.activityFormWrap) ui.activityFormWrap.hidden = true;
      if (timer.active || timer.doneFlash) {
        stopRestTimer();
      }
      releaseWakeLock();
      return;
    }
    const profile = getActivityProfile();
    const isGym = profile === 'gym';
    const isSimpleActivity = profile === 'home_light' || profile === 'other_sport';
    const app = getApp();
    const dateKey = getActiveDateKey();

    if (ui.gymWrap) ui.gymWrap.hidden = !isGym;
    if (ui.activityFormWrap) ui.activityFormWrap.hidden = !isSimpleActivity;
    if (ui.manageBtn) ui.manageBtn.hidden = !isGym;
    if (ui.dateLabel) {
      const dateStr = (app && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) ? app.formatShortDate(dateKey) : dateKey;
      ui.dateLabel.textContent = (isGym ? 'Tréning' : 'Pohyb') + (dateStr ? ' · ' + dateStr : '');
    }
    if (ui.backPill) {
      const stepsOn = !app || typeof app.isModuleEnabled !== 'function' || app.isModuleEnabled('steps');
      ui.backPill.textContent = stepsOn ? '← Kroky' : '← Deň';
      ui.backPill.setAttribute('aria-label', stepsOn ? 'Späť na Kroky' : 'Späť na Deň');
    }

    if (!isGym && (timer.active || timer.doneFlash)) {
      stopRestTimer();
    }

    if (isSimpleActivity) {
      closeManageModal();
      syncWakeLock();
      renderActivityForm();
      return;
    }

    if (!isGym) {
      closeManageModal();
      syncWakeLock();
      return;
    }

    const draft = getOrCreateDraft(dateKey);

    const metaParts = [];
    if (store.trainingSplit) metaParts.push(store.trainingSplit);
    if (store.plannedWorkoutsPerWeek) metaParts.push('plán ' + store.plannedWorkoutsPerWeek + '× týždenne');
    if (metaParts.length > 0) {
      ui.splitMeta.textContent = metaParts.join(' · ');
      ui.splitMeta.hidden = false;
    } else {
      ui.splitMeta.hidden = true;
    }

    renderToolsPanel();
    renderStatus();
    renderWorkoutChips(draft);
    renderExercises(draft);
    updateSummaryDom();
    renderHistory();
    syncWakeLock();
  }

  // -------------------------------------------------------------------------
  // Audio (AudioContext) + Wake Lock (AOD)
  // -------------------------------------------------------------------------
  function ensureAudioContext() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) {
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  const TIMER_AUDIO_SPEC = {
    warningFreqHz: 1960,
    finishFreqHz: 2200,
    finishHighFreqHz: 2580,
    testFreqHz: 2093,
    testHighFreqHz: 2580,
    primaryWave: 'triangle',
    harmonicWave: 'sawtooth',
    primaryMix: 0.62,
    harmonicMix: 0.38,
    filterFreqHz: 4200,
    filterQ: 0.7,
    attackSec: 0.006,
    releaseFloor: 0.0001
  };

  function getEffectiveGain() {
    const vol = Math.max(0, Math.min(100, Number(getPrefs().timerVolume) || 0));
    return Math.pow(vol / 100, 1.35) * 0.92;
  }

  function playTone(freqHz, durationSec, startOffsetSec, opts) {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    const baseGain = getEffectiveGain();
    const scale = opts && isFinite(opts.gainScale) ? Math.max(0.1, Math.min(1, opts.gainScale)) : 1;
    const gainLevel = baseGain * scale;
    if (gainLevel <= 0.001) return false;

    const safeDuration = Math.max(0.04, Number(durationSec) || 0.12);
    const attack = Math.min(TIMER_AUDIO_SPEC.attackSec, safeDuration * 0.18);
    const sustainEnd = Math.max(attack + 0.01, safeDuration * 0.62);

    try {
      const now = ctx.currentTime + (startOffsetSec || 0);
      const envGain = ctx.createGain();
      envGain.gain.setValueAtTime(TIMER_AUDIO_SPEC.releaseFloor, now);
      envGain.gain.linearRampToValueAtTime(gainLevel, now + attack);
      envGain.gain.exponentialRampToValueAtTime(
        Math.max(TIMER_AUDIO_SPEC.releaseFloor, gainLevel * 0.78),
        now + sustainEnd
      );
      envGain.gain.exponentialRampToValueAtTime(TIMER_AUDIO_SPEC.releaseFloor, now + safeDuration);

      let bus = envGain;
      if (typeof ctx.createBiquadFilter === 'function') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(TIMER_AUDIO_SPEC.filterFreqHz, now);
        filter.Q.setValueAtTime(TIMER_AUDIO_SPEC.filterQ, now);
        filter.connect(envGain);
        bus = filter;
      }
      envGain.connect(ctx.destination);

      const primaryOsc = ctx.createOscillator();
      const primaryMix = ctx.createGain();
      primaryOsc.type = TIMER_AUDIO_SPEC.primaryWave;
      primaryOsc.frequency.setValueAtTime(freqHz, now);
      primaryMix.gain.setValueAtTime(TIMER_AUDIO_SPEC.primaryMix, now);
      primaryOsc.connect(primaryMix);
      primaryMix.connect(bus);

      const harmonicOsc = ctx.createOscillator();
      const harmonicMix = ctx.createGain();
      harmonicOsc.type = TIMER_AUDIO_SPEC.harmonicWave;
      harmonicOsc.frequency.setValueAtTime(freqHz, now);
      harmonicMix.gain.setValueAtTime(TIMER_AUDIO_SPEC.harmonicMix, now);
      harmonicOsc.connect(harmonicMix);
      harmonicMix.connect(bus);

      let accentOsc = null;
      if (opts && isFinite(opts.accentHz) && opts.accentHz > 0) {
        accentOsc = ctx.createOscillator();
        const accentMix = ctx.createGain();
        accentOsc.type = TIMER_AUDIO_SPEC.primaryWave;
        accentOsc.frequency.setValueAtTime(opts.accentHz, now);
        primaryMix.gain.setValueAtTime(0.46, now);
        harmonicMix.gain.setValueAtTime(0.26, now);
        accentMix.gain.setValueAtTime(0.28, now);
        accentOsc.connect(accentMix);
        accentMix.connect(bus);
      }

      const stopAt = now + safeDuration + 0.02;
      primaryOsc.start(now);
      primaryOsc.stop(stopAt);
      harmonicOsc.start(now);
      harmonicOsc.stop(stopAt);
      if (accentOsc) {
        accentOsc.start(now);
        accentOsc.stop(stopAt);
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function playWarningBeep() {
    if (!getPrefs().soundOn) {
      vibrateIfAllowed([30, 40, 30]);
      return;
    }
    const ok = playTone(TIMER_AUDIO_SPEC.warningFreqHz, 0.09, 0);
    playTone(TIMER_AUDIO_SPEC.warningFreqHz, 0.09, 0.14);
    if (!ok) {
      vibrateIfAllowed([30, 40, 30]);
    } else {
      vibrateIfAllowed(35);
    }
  }

  function playFinishBeep() {
    if (!getPrefs().soundOn) return;
    playTone(TIMER_AUDIO_SPEC.finishFreqHz, 0.11, 0);
    playTone(TIMER_AUDIO_SPEC.finishFreqHz, 0.11, 0.16);
    playTone(TIMER_AUDIO_SPEC.finishFreqHz, 0.11, 0.32);
    playTone(TIMER_AUDIO_SPEC.finishHighFreqHz, 0.24, 0.49, { accentHz: TIMER_AUDIO_SPEC.finishFreqHz });
  }

  function playTestTone() {
    const app = getApp();
    if (getPrefs().timerVolume <= 0) {
      if (app) app.showToast('Hlasitosť je na 0 %.');
      return;
    }
    const ok = playTone(TIMER_AUDIO_SPEC.testFreqHz, 0.12, 0);
    playTone(TIMER_AUDIO_SPEC.testHighFreqHz, 0.2, 0.16, { accentHz: TIMER_AUDIO_SPEC.testFreqHz });
    if (!ok) {
      vibrateIfAllowed([40, 50, 40]);
      if (app) app.showToast('Prehliadač nepodporuje zvukový signál.');
    }
  }

  function shouldHoldWakeLock() {
    if (!isTrainingModuleEnabled()) return false;
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return false;
    if (!navigator || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return false;
    const mode = getPrefs().aodMode;
    if (mode === 'off') return false;
    if (mode === 'auto') {
      return Boolean(timer.active && !timer.paused);
    }
    if (mode === 'on') {
      const app = getApp();
      const onTrainingTab = app && app.getState && app.getState().activeTab === 'training';
      return Boolean(onTrainingTab && getActivityProfile() === 'gym');
    }
    return false;
  }

  function releaseWakeLock() {
    if (!wakeLockSentinel) return;
    const s = wakeLockSentinel;
    wakeLockSentinel = null;
    try {
      s.release().catch(() => {});
    } catch (_) {}
  }

  function syncWakeLock() {
    if (!shouldHoldWakeLock()) {
      releaseWakeLock();
      return;
    }
    if (wakeLockSentinel || wakeLockRequesting) return;
    wakeLockRequesting = true;
    try {
      navigator.wakeLock.request('screen').then(sentinel => {
        wakeLockRequesting = false;
        if (!shouldHoldWakeLock()) {
          try { sentinel.release().catch(() => {}); } catch (_) {}
          return;
        }
        wakeLockSentinel = sentinel;
        sentinel.addEventListener('release', () => {
          if (wakeLockSentinel === sentinel) wakeLockSentinel = null;
        });
      }).catch(() => {
        wakeLockRequesting = false;
      });
    } catch (_) {
      wakeLockRequesting = false;
    }
  }

  // -------------------------------------------------------------------------
  // Neblokujúci wall-clock Rest Timer (beží aj pri prepnutí záložky)
  // -------------------------------------------------------------------------
  function renderTimerBar() {
    if (!ui) return;
    const visible = timer.active || timer.doneFlash;
    document.body.classList.toggle('rest-timer-open', visible);
    ui.timerBar.hidden = !visible;
    renderStepTimerButton();
    if (!visible) return;

    ui.timerBar.classList.toggle('is-paused', timer.active && timer.paused);
    if (timer.doneFlash) {
      ui.timerBar.classList.remove('is-warning');
      ui.timerBar.classList.add('is-done');
      ui.timerLabel.textContent = 'Hotovo!';
      ui.timerTime.textContent = '0:00';
      if (ui.timerProgress) ui.timerProgress.value = 100;
      ui.timerPauseBtn.textContent = 'OK';
      ui.timerPauseBtn.setAttribute('aria-label', 'Zavrieť časovač');
      return;
    }

    ui.timerBar.classList.remove('is-done');
    const ms = timer.paused ? timer.remainingMs : Math.max(0, timer.endsAt - Date.now());
    const isWarning = !timer.paused && ms <= 10000 && ms > 0;
    ui.timerBar.classList.toggle('is-warning', isWarning);
    ui.timerLabel.textContent = timer.label || 'Pauza';
    ui.timerTime.textContent = formatTimer(ms);
    if (ui.timerProgress) {
      const totalMs = Math.max(1000, (timer.totalSec || 90) * 1000);
      const pct = Math.max(0, Math.min(100, (ms / totalMs) * 100));
      ui.timerProgress.value = round1(pct);
    }
    ui.timerPauseBtn.textContent = timer.paused ? 'Spustiť' : 'Pauza';
    ui.timerPauseBtn.setAttribute('aria-label', timer.paused ? 'Pokračovať v časovači' : 'Pozastaviť časovač');
  }

  function stopRestTimer() {
    clearInterval(timer.intervalId);
    clearTimeout(timer.doneTimeoutId);
    timer.intervalId = null;
    timer.doneTimeoutId = null;
    timer.active = false;
    timer.paused = false;
    timer.doneFlash = false;
    timer.warningPlayed = false;
    timer.endsAt = 0;
    timer.remainingMs = 0;
    renderTimerBar();
    syncWakeLock();
  }

  function finishRestTimer() {
    const app = getApp();
    clearInterval(timer.intervalId);
    clearTimeout(timer.doneTimeoutId);
    timer.intervalId = null;
    timer.active = false;
    timer.paused = false;
    timer.doneFlash = true;
    timer.warningPlayed = false;
    timer.endsAt = 0;
    timer.remainingMs = 0;
    playFinishBeep();
    vibrateIfAllowed([120, 70, 120]);
    if (app) {
      app.showToast('Pauza skončila — ďalšia séria!');
    }
    renderTimerBar();
    syncWakeLock();
    timer.doneTimeoutId = setTimeout(() => {
      timer.doneFlash = false;
      renderTimerBar();
    }, 2500);
  }

  function tickRestTimer() {
    if (!timer.active || timer.paused) return;
    const left = timer.endsAt - Date.now();
    if (left <= 0) {
      finishRestTimer();
      return;
    }
    if (left <= 10000 && !timer.warningPlayed) {
      timer.warningPlayed = true;
      playWarningBeep();
    }
    renderTimerBar();
  }

  function startRestTimer(seconds, label) {
    ensureAudioContext();
    const clamped = Math.max(15, Math.min(1200, Math.round(Number(seconds) || 90)));
    clearInterval(timer.intervalId);
    clearTimeout(timer.doneTimeoutId);
    timer.doneTimeoutId = null;
    timer.active = true;
    timer.paused = false;
    timer.doneFlash = false;
    timer.warningPlayed = clamped <= 10;
    timer.totalSec = clamped;
    timer.remainingMs = clamped * 1000;
    timer.endsAt = Date.now() + timer.remainingMs;
    timer.label = (typeof label === 'string' && label.trim()) ? label.trim() : 'Pauza';
    timer.intervalId = setInterval(tickRestTimer, 250);
    renderTimerBar();
    syncWakeLock();
  }

  function adjustRestTimer(deltaSec) {
    if (!timer.active) return;
    vibrateIfAllowed(6);
    const deltaMs = deltaSec * 1000;
    if (timer.paused) {
      timer.remainingMs = Math.min(1200000, timer.remainingMs + deltaMs);
      if (timer.remainingMs <= 0) {
        finishRestTimer();
        return;
      }
      timer.totalSec = Math.max(timer.totalSec, Math.ceil(timer.remainingMs / 1000));
      if (timer.remainingMs > 10000) timer.warningPlayed = false;
    } else {
      const nextEnds = Math.min(Date.now() + 1200000, timer.endsAt + deltaMs);
      const nextLeft = nextEnds - Date.now();
      if (nextLeft <= 0) {
        finishRestTimer();
        return;
      }
      timer.endsAt = nextEnds;
      timer.totalSec = Math.max(timer.totalSec, Math.ceil(nextLeft / 1000));
      if (nextLeft > 10000) timer.warningPlayed = false;
    }
    renderTimerBar();
  }

  function togglePauseRestTimer() {
    if (timer.doneFlash) {
      stopRestTimer();
      return;
    }
    if (!timer.active) return;
    vibrateIfAllowed(6);
    if (timer.paused) {
      timer.paused = false;
      timer.endsAt = Date.now() + Math.max(0, timer.remainingMs);
      clearInterval(timer.intervalId);
      timer.intervalId = setInterval(tickRestTimer, 250);
    } else {
      timer.paused = true;
      timer.remainingMs = Math.max(0, timer.endsAt - Date.now());
      clearInterval(timer.intervalId);
      timer.intervalId = null;
    }
    renderTimerBar();
    syncWakeLock();
  }

  // -------------------------------------------------------------------------
  // Export CSV (RFC 4180 + formula-injection sanitizácia)
  // -------------------------------------------------------------------------
  function escapeCsvCell(value) {
    let str = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportGymCsv() {
    const app = getApp();
    const dateKey = getActiveDateKey() || 'trening';
    const draft = getOrCreateDraft(dateKey);
    const header = [
      'date',
      'workout_label',
      'exercise_order',
      'exercise_name',
      'muscle_group',
      'equipment',
      'equipment_setting',
      'set_type',
      'set_no',
      'load_kg',
      'reps',
      'target_reps',
      'rir',
      'rpe',
      'rest_sec',
      'done',
      'note'
    ];
    const lines = [header.join(',')];

    (draft.exercises || []).forEach((ex, exIdx) => {
      const setNoByType = {};
      (ex.sets || []).forEach(s => {
        const setType = SET_TYPES.indexOf(s.setType) !== -1 ? s.setType : 'working';
        setNoByType[setType] = (setNoByType[setType] || 0) + 1;
        const isUncommitted = isUncommittedPlannedSet(s);
        const row = [
          dateKey,
          draft.workoutLabel || '',
          exIdx + 1,
          ex.exerciseName || '',
          ex.muscleGroup || '',
          ex.equipment || '',
          ex.equipmentSetting || '',
          setType,
          setNoByType[setType],
          !isUncommitted && s.loadKg !== undefined && s.loadKg !== null ? s.loadKg : '',
          !isUncommitted && s.reps !== undefined && s.reps !== null ? s.reps : '',
          ex.targetReps || '',
          s.rir !== undefined && s.rir !== null ? s.rir : '',
          s.rpe !== undefined && s.rpe !== null ? s.rpe : '',
          ex.restSec || '',
          s.done ? '1' : '0',
          s.note || ex.note || ''
        ];
        lines.push(row.map(escapeCsvCell).join(','));
      });
    });

    if (lines.length <= 1) {
      if (app) app.showToast('Nie sú žiadne riadky na export.');
      return;
    }

    try {
      const csv = '\uFEFF' + lines.join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kroky-trening-' + dateKey.replace(/[^0-9-]/g, '') + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      vibrateIfAllowed(8);
      if (app) app.showToast('CSV exportované.');
    } catch (_) {
      if (app) app.showToast('Export CSV sa nepodaril.');
    }
  }

  // -------------------------------------------------------------------------
  // Lazy-load getTraining & saveTraining cez offline frontu
  // -------------------------------------------------------------------------
  async function fetchTraining(force) {
    const app = getApp();
    if (!app) return;
    const cfg = app.getConfig();
    if (!cfg || isLoading) return;
    if (hasFetchedThisSession && !force) return;

    if (!navigator.onLine) {
      if (store.fetchedAt > 0) {
        setStatus('loading', 'Offline režim · zobrazujem uložený plán.', false);
      } else {
        setStatus('error', 'Bez pripojenia — môžeš pridať cviky ručne.', true);
      }
      return;
    }

    isLoading = true;
    setStatus('loading', 'Načítavam tréningový plán…', false);

    try {
      const data = await app.apiCall(cfg, { action: 'getTraining', historyDays: 45 });
      if (data && typeof data === 'object') {
        store.fetchedAt = Date.now();
        if (data.plannedWorkoutsPerWeek !== undefined) {
          store.plannedWorkoutsPerWeek = Math.max(0, Math.min(14, Math.round(Number(data.plannedWorkoutsPerWeek) || 0)));
        }
        const serverProgram = data.program && typeof data.program === 'object' ? data.program : {};
        const hasServerProgram = Object.keys(serverProgram).length > 0;
        const preserveLocalProgram = Boolean(store.hasCustomLabels && store.program && Object.keys(store.program).length > 0 && !hasServerProgram);
        if (!preserveLocalProgram) {
          if (typeof data.trainingSplit === 'string' && data.trainingSplit.trim()) {
            store.trainingSplit = data.trainingSplit.trim();
          }
          const labels = normalizeLabels(data.workoutLabels);
          if (labels.length > 0) store.workoutLabels = labels;
          store.program = serverProgram;
        }
        store.lastByWorkout = data.lastByWorkout && typeof data.lastByWorkout === 'object' ? data.lastByWorkout : {};
        store.recentSessions = Array.isArray(data.recentSessions) ? data.recentSessions : [];

        // Ak aktuálny draft nemá žiadne ručne zadané dáta, obnov ho podľa čerstvého Programu
        const dateKey = getActiveDateKey();
        const curDraft = store.drafts[dateKey];
        if (!curDraft || (!hasEnteredData(curDraft) && (!curDraft.exercises || curDraft.exercises.length === 0))) {
          const wLabel = (curDraft && curDraft.workoutLabel) || getWorkoutChipLabels()[0];
          store.drafts[dateKey] = {
            sessionId: (curDraft && curDraft.sessionId) || genSessionId(dateKey),
            workoutLabel: wLabel,
            exercises: buildExercisesFromProgram(wLabel),
            updatedAt: Date.now()
          };
        } else {
          // Doplň odhad pracovnej váhy a nastavenie zariadenia pre existujúce drafty bez ručnej zmeny
          (curDraft.exercises || []).forEach(ex => {
            if (!ex.estWeightTouched && !String(ex.estWeight || '').trim()) {
              const hist = computeExerciseHistory(curDraft.workoutLabel, ex.exerciseName);
              ensureExerciseEstWeight(ex, hist);
            }
            if (!String(ex.equipmentSetting || '').trim()) {
              const resolvedSetting = resolveEquipmentSetting(store, ex.exerciseName, '');
              if (resolvedSetting) {
                ex.equipmentSetting = resolvedSetting;
              }
            }
          });
        }

        saveStore();
      }
      hasFetchedThisSession = true;
      isLoading = false;
      setStatus('', '', false);
      render();
    } catch (err) {
      isLoading = false;
      const msg = err && err.message ? err.message : 'Nepodarilo sa načítať tréning.';
      setStatus('error', msg, true);
    }
  }

  function handleSaveTraining() {
    const app = getApp();
    if (!app) return;
    const dateKey = getActiveDateKey();
    const draft = getOrCreateDraft(dateKey);

    const workoutLabel = typeof draft.workoutLabel === 'string' ? draft.workoutLabel.trim().slice(0, 60) : '';
    if (!workoutLabel) {
      app.showToast('Zadaj názov tréningovej jednotky.');
      return;
    }

    const built = buildTrainingSaveSets(draft);
    if (!built.ok) {
      app.showToast(built.error);
      return;
    }

    const payloadSets = built.sets;
    const workingVolumeKg = built.workingVolumeKg;

    if (!draft.sessionId) draft.sessionId = genSessionId(dateKey);
    draft.updatedAt = Date.now();
    store.drafts[dateKey] = draft;
    saveStore();

    const sessionPayload = {
      sessionId: draft.sessionId,
      workoutLabel: workoutLabel,
      sets: payloadSets
    };

    vibrateIfAllowed(14);
    setStatus('ok', 'Tréning pridaný do fronty uloženia…', false);
    app.enqueueTrainingOp(
      dateKey,
      sessionPayload,
      'Tréning uložený · ' + formatVolume(workingVolumeKg)
    );
  }

  function handleTrainingSavedEvent(ev) {
    const res = ev && ev.detail ? ev.detail : null;
    if (!res) return;

    const sessionId = res.sessionId || '';
    const dateKey = res.dateKey || getActiveDateKey();
    const workoutLabel = res.workoutLabel || '';
    const workingSetsCount = parseIntValue(res.workingSetsCount) || 0;
    const totalSetsCount = parseIntValue(res.savedSetsCount) || 0;
    const workingVolumeKg = round1(parseDecimal(res.workingVolumeKg) || 0);

    if (sessionId) {
      const idx = store.recentSessions.findIndex(s => s && s.sessionId === sessionId);
      const summaryRow = {
        date: dateKey,
        dateKey: dateKey,
        sessionId: sessionId,
        workoutLabel: workoutLabel,
        workingSetsCount: workingSetsCount,
        totalSetsCount: totalSetsCount,
        workingVolumeKg: workingVolumeKg
      };
      if (idx !== -1) store.recentSessions[idx] = summaryRow;
      else store.recentSessions.unshift(summaryRow);
      store.recentSessions.sort((a, b) => String(b.dateKey || b.date || '').localeCompare(String(a.dateKey || a.date || '')));
    }

    // Po úspešnom uložení tréningu do DB vymaž spotrebovaný predtréningový plán pre túto jednotku
    if (workoutLabel) {
      clearPlannedWorkout(store, workoutLabel);
      const savedDraft = store.drafts && store.drafts[dateKey];
      if (savedDraft && savedDraft.workoutLabel === workoutLabel && Array.isArray(savedDraft.exercises)) {
        savedDraft.exercises.forEach(ex => clearPlannedPrefillFromSets(ex.sets));
      }
    }

    saveStore();
    setStatus('ok', 'Uložené: ' + workingSetsCount + ' prac. sérií · ' + formatVolume(workingVolumeKg), false);
    if (ui) {
      renderHistory();
      renderManagePlannedSummary();
      const activeDraft = getOrCreateDraft(getActiveDateKey());
      if (activeDraft && activeDraft.workoutLabel === workoutLabel) {
        renderExercises(activeDraft);
      }
    }
  }

  function onTabActivated() {
    if (!initialized) init();
    render();
    syncWakeLock();
    if (isTrainingModuleEnabled() && getActivityProfile() === 'gym' && !hasFetchedThisSession) {
      fetchTraining(false);
    }
  }

  function onDateChanged() {
    if (!initialized) return;
    expandedSetKeys = {};
    expandedSettingKeys = {};
    expandedNoteKeys = {};
    expandedWarmupKeys = {};
    expandedPlannedKeys = {};
    currentExIdx = 0;
    setActivityStatus('', '');
    render();
  }

  function onRefresh() {
    if (!initialized) return;
    if (isTrainingModuleEnabled() && getActivityProfile() === 'gym' && hasFetchedThisSession) {
      fetchTraining(true);
    }
  }

  function onProfileUpdated() {
    if (!initialized) return;
    render();
    syncWakeLock();
    const app = getApp();
    if (
      isTrainingModuleEnabled() &&
      getActivityProfile() === 'gym' &&
      !hasFetchedThisSession &&
      app && app.getState && app.getState().activeTab === 'training' &&
      app.getConfig && app.getConfig()
    ) {
      fetchTraining(false);
    }
  }

  function onConfigCleared() {
    stopRestTimer();
    releaseWakeLock();
    hasFetchedThisSession = false;
    isLoading = false;
    statusKind = '';
    statusText = '';
    activityDrafts = {};
    activityStatusKind = '';
    activityStatusText = '';
    showRetry = false;
    closeManageModal();
    manageModalOpen = false;
    currentExIdx = 0;
    expandedSetKeys = {};
    expandedSettingKeys = {};
    expandedNoteKeys = {};
    expandedWarmupKeys = {};
    expandedPlannedKeys = {};
    store = defaultStore();
    try {
      localStorage.removeItem(STORAGE_TRAINING_KEY);
    } catch (_) {}
  }

  function init() {
    if (initialized) return;
    const panel = document.getElementById('panelTraining');
    if (!panel) return;

    ui = {
      panel: panel,
      gymWrap: document.getElementById('gymTrainingWrap'),
      activityFormWrap: document.getElementById('activityFormWrap'),
      activityDateLabel: document.getElementById('activityDateLabel'),
      activityTypeBtns: Array.from(document.querySelectorAll('#activityTypeRow .seg-btn')),
      activityDurationInput: document.getElementById('activityDurationInput'),
      activityPresetBtns: Array.from(document.querySelectorAll('[data-duration-preset]')),
      activityEffortHint: document.getElementById('activityEffortHint'),
      activityEffortBtns: Array.from(document.querySelectorAll('#activityEffortRow .activity-effort-btn')),
      activityPainInput: document.getElementById('activityPainInput'),
      activitySaveBtn: document.getElementById('activitySaveBtn'),
      activityStatusBox: document.getElementById('activityStatusBox'),
      activityStatusText: document.getElementById('activityStatusText'),
      activityCurrentCard: document.getElementById('activityCurrentCard'),
      activitySavedSummary: document.getElementById('activitySavedSummary'),
      backPill: document.getElementById('trainingBackPill'),
      manageBtn: document.getElementById('trainingManageBtn'),
      manageModalBackdrop: document.getElementById('trainingManageModalBackdrop'),
      manageCloseBtn: document.getElementById('trainingManageCloseBtn'),
      importInput: document.getElementById('trainingImportInput'),
      importApplyBtn: document.getElementById('trainingImportApplyBtn'),
      importExampleBtn: document.getElementById('trainingImportExampleBtn'),
      importStatus: document.getElementById('trainingImportStatus'),
      splitInput: document.getElementById('trainingSplitInput'),
      labelsInput: document.getElementById('trainingLabelsInput'),
      splitSaveBtn: document.getElementById('trainingSplitSaveBtn'),
      plannedSummary: document.getElementById('trainingPlannedSummary'),
      clearPlannedBtn: document.getElementById('trainingClearPlannedBtn'),
      dateLabel: document.getElementById('trainingDateLabel'),
      viewToggleBtn: document.getElementById('trainingViewToggleBtn'),
      toolsPanel: document.getElementById('trainingToolsPanel'),
      soundToggleBtn: document.getElementById('trainingSoundToggleBtn'),
      vibrateToggleBtn: document.getElementById('trainingVibrateToggleBtn'),
      volumeInput: document.getElementById('trainingVolumeInput'),
      volumeValue: document.getElementById('trainingVolumeValue'),
      testToneBtn: document.getElementById('trainingTestToneBtn'),
      aodAutoBtn: document.getElementById('trainingAodAutoBtn'),
      aodOnBtn: document.getElementById('trainingAodOnBtn'),
      aodOffBtn: document.getElementById('trainingAodOffBtn'),
      roundExactBtn: document.getElementById('trainingRoundExactBtn'),
      roundPlatesBtn: document.getElementById('trainingRoundPlatesBtn'),
      weightStepBtn: document.getElementById('trainingWeightStepBtn'),
      exportCsvBtn: document.getElementById('trainingExportCsvBtn'),
      stepNav: document.getElementById('trainingStepNav'),
      stepCounter: document.getElementById('trainingStepCounter'),
      stepPctBadge: document.getElementById('trainingStepPctBadge'),
      ringArc: document.getElementById('trainingRingArc'),
      stepPills: document.getElementById('trainingStepPills'),
      stepBar: document.getElementById('trainingStepBar'),
      stepPrevBtn: document.getElementById('trainingStepPrevBtn'),
      stepTimerBtn: document.getElementById('trainingStepTimerBtn'),
      stepNextBtn: document.getElementById('trainingStepNextBtn'),
      splitMeta: document.getElementById('trainingSplitMeta'),
      workoutChips: document.getElementById('trainingWorkoutChips'),
      customRow: document.getElementById('trainingCustomRow'),
      customInput: document.getElementById('trainingCustomInput'),
      customApplyBtn: document.getElementById('trainingCustomApplyBtn'),
      statusBox: document.getElementById('trainingStatusBox'),
      statusText: document.getElementById('trainingStatusText'),
      retryBtn: document.getElementById('trainingRetryBtn'),
      summaryCard: document.getElementById('trainingSummaryCard'),
      workingSets: document.getElementById('trainingWorkingSets'),
      workingVolume: document.getElementById('trainingWorkingVolume'),
      doneSets: document.getElementById('trainingDoneSets'),
      summaryNote: document.getElementById('trainingSummaryNote'),
      exercises: document.getElementById('trainingExercises'),
      emptyState: document.getElementById('trainingEmptyState'),
      emptyTitle: document.getElementById('trainingEmptyTitle'),
      emptySub: document.getElementById('trainingEmptySub'),
      addExerciseBtn: document.getElementById('trainingAddExerciseBtn'),
      saveBtn: document.getElementById('trainingSaveBtn'),
      history: document.getElementById('trainingHistory'),
      historyMeta: document.getElementById('trainingHistoryMeta'),
      timerBar: document.getElementById('restTimerBar'),
      timerProgress: document.getElementById('restTimerProgress'),
      timerLabel: document.getElementById('restTimerLabel'),
      timerTime: document.getElementById('restTimerTime'),
      timerMinusBtn: document.getElementById('restTimerMinusBtn'),
      timerPlusBtn: document.getElementById('restTimerPlusBtn'),
      timerPauseBtn: document.getElementById('restTimerPauseBtn'),
      timerCancelBtn: document.getElementById('restTimerCancelBtn')
    };

    // Horná lišta (jediná návratová pilulka ← Kroky + sekundárny modál správy)
    if (ui.backPill) {
      ui.backPill.addEventListener('click', () => {
        vibrateIfAllowed(6);
        closeManageModal();
        const app = getApp();
        if (app && typeof app.switchTab === 'function') {
          const targetTab = (typeof app.isModuleEnabled === 'function' && app.isModuleEnabled('steps')) ? 'steps' : 'day';
          app.switchTab(targetTab);
        }
      });
    }

    if (ui.manageBtn) {
      ui.manageBtn.addEventListener('click', () => {
        vibrateIfAllowed(6);
        openManageModal();
      });
    }

    if (ui.manageCloseBtn) {
      ui.manageCloseBtn.addEventListener('click', () => {
        vibrateIfAllowed(6);
        closeManageModal();
      });
    }

    if (ui.manageModalBackdrop) {
      ui.manageModalBackdrop.addEventListener('click', e => {
        if (e.target === ui.manageModalBackdrop) closeManageModal();
      });
    }

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && manageModalOpen) {
        closeManageModal();
      }
    });

    if (ui.importExampleBtn) {
      ui.importExampleBtn.addEventListener('click', () => {
        if (!ui.importInput) return;
        ui.importInput.value = [
          'KROKY_PROGRAM_V1_START',
          'KROKY_PROGRAM_V1',
          'split: Full Body',
          'day: Full Body A',
          '- Drep s činkou | 3 | 6-8 | 150 | Full ramp',
          '- Tlak na lavičke | 3 | 8-10 | 120 | 2x aklim',
          'day: Full Body B',
          '- Rumunský mŕtvy ťah | 3 | 8-10 | 150 | Full ramp',
          '- Príťahy kladky v sede | 3 | 10-12 | 90 | 1x aklim',
          'KROKY_PROGRAM_V1_END'
        ].join('\n');
        setImportStatus('', '');
      });
    }

    if (ui.importApplyBtn) {
      ui.importApplyBtn.addEventListener('click', handleImportProgram);
    }

    if (ui.splitSaveBtn) {
      ui.splitSaveBtn.addEventListener('click', handleSaveSplitConfig);
    }

    if (ui.clearPlannedBtn) {
      ui.clearPlannedBtn.addEventListener('click', () => {
        const draft = getOrCreateDraft(getActiveDateKey());
        if (!draft || !draft.workoutLabel) return;
        const removed = clearPlannedWorkout(store, draft.workoutLabel);
        if (removed) {
          (draft.exercises || []).forEach(ex => clearPlannedPrefillFromSets(ex.sets));
          draft.updatedAt = Date.now();
          saveStore();
          vibrateIfAllowed(6);
          const app = getApp();
          if (app) app.showToast('Plán pre ' + draft.workoutLabel + ' vymazaný.');
          renderManagePlannedSummary();
          renderExercises(draft);
          updateSummaryDom();
        }
      });
    }

    // Zobrazenie a nástroje časovača (v sekundárnom modáli)
    ui.viewToggleBtn.addEventListener('click', () => {
      const prefs = getPrefs();
      prefs.stepViewMode = prefs.stepViewMode === 'step' ? 'all' : 'step';
      saveStore();
      vibrateIfAllowed(6);
      const draft = getOrCreateDraft(getActiveDateKey());
      renderToolsPanel();
      renderExercises(draft);
      renderStepNav(draft);
    });

    ui.soundToggleBtn.addEventListener('click', () => {
      const prefs = getPrefs();
      prefs.soundOn = !prefs.soundOn;
      saveStore();
      if (prefs.soundOn) ensureAudioContext();
      vibrateIfAllowed(6);
      renderToolsPanel();
    });

    ui.vibrateToggleBtn.addEventListener('click', () => {
      const prefs = getPrefs();
      prefs.vibrateOn = !prefs.vibrateOn;
      saveStore();
      if (prefs.vibrateOn) vibrateIfAllowed(10);
      renderToolsPanel();
    });

    ui.volumeInput.addEventListener('input', () => {
      const prefs = getPrefs();
      const val = parseIntValue(ui.volumeInput.value);
      prefs.timerVolume = val !== null ? Math.max(0, Math.min(100, val)) : 85;
      ui.volumeValue.textContent = prefs.timerVolume + ' %';
      scheduleSaveStore();
    });

    ui.testToneBtn.addEventListener('click', () => {
      vibrateIfAllowed(8);
      playTestTone();
    });

    [
      [ui.aodAutoBtn, 'auto'],
      [ui.aodOnBtn, 'on'],
      [ui.aodOffBtn, 'off']
    ].forEach(pair => {
      pair[0].addEventListener('click', () => {
        getPrefs().aodMode = pair[1];
        saveStore();
        vibrateIfAllowed(6);
        renderToolsPanel();
        syncWakeLock();
      });
    });

    ui.roundExactBtn.addEventListener('click', () => {
      getPrefs().roundingMode = 'exact';
      saveStore();
      vibrateIfAllowed(6);
      renderToolsPanel();
      renderExercises(getOrCreateDraft(getActiveDateKey()));
    });

    ui.roundPlatesBtn.addEventListener('click', () => {
      getPrefs().roundingMode = 'plates';
      saveStore();
      vibrateIfAllowed(6);
      renderToolsPanel();
      renderExercises(getOrCreateDraft(getActiveDateKey()));
    });

    ui.weightStepBtn.addEventListener('click', () => {
      const prefs = getPrefs();
      prefs.weightStepIdx = ((prefs.weightStepIdx || 0) + 1) % WEIGHT_STEPS.length;
      saveStore();
      vibrateIfAllowed(6);
      renderToolsPanel();
      renderExercises(getOrCreateDraft(getActiveDateKey()));
    });

    ui.exportCsvBtn.addEventListener('click', exportGymCsv);

    // Step bar
    ui.stepPrevBtn.addEventListener('click', () => {
      if (currentExIdx > 0) {
        currentExIdx -= 1;
        vibrateIfAllowed(6);
        const draft = getOrCreateDraft(getActiveDateKey());
        renderExercises(draft);
        renderStepNav(draft);
      }
    });

    ui.stepNextBtn.addEventListener('click', () => {
      const draft = getOrCreateDraft(getActiveDateKey());
      if (currentExIdx < (draft.exercises || []).length - 1) {
        currentExIdx += 1;
        vibrateIfAllowed(6);
        renderExercises(draft);
        renderStepNav(draft);
      }
    });

    ui.stepTimerBtn.addEventListener('click', () => {
      if (timer.doneFlash) {
        stopRestTimer();
        return;
      }
      if (timer.active) {
        togglePauseRestTimer();
        return;
      }
      const draft = getOrCreateDraft(getActiveDateKey());
      const curEx = (draft.exercises || [])[currentExIdx] || null;
      vibrateIfAllowed(8);
      startRestTimer((curEx && curEx.restSec) || 90, (curEx && curEx.exerciseName) || 'Pauza');
    });

    ui.retryBtn.addEventListener('click', () => fetchTraining(true));

    ui.customApplyBtn.addEventListener('click', () => {
      const val = ui.customInput.value.trim().slice(0, 60);
      if (!val) {
        const app = getApp();
        if (app) app.showToast('Zadaj názov jednotky.');
        return;
      }
      selectWorkoutLabel(val, false);
      closeManageModal();
    });

    ui.customInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        ui.customApplyBtn.click();
      }
    });

    ui.addExerciseBtn.addEventListener('click', () => {
      const draft = getOrCreateDraft(getActiveDateKey());
      draft.exercises.push(createCustomExercise(draft.exercises.length + 1));
      currentExIdx = draft.exercises.length - 1;
      draft.updatedAt = Date.now();
      saveStore();
      vibrateIfAllowed(8);
      renderExercises(draft);
      updateSummaryDom();
    });

    ui.saveBtn.addEventListener('click', handleSaveTraining);

    if (ui.activityTypeBtns) {
      ui.activityTypeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const draft = getOrCreateActivityDraft(getActiveDateKey());
          draft.activityType = btn.dataset.actType;
          const app = getApp();
          if (app) app.vibrate(6);
          renderActivityForm();
        });
      });
    }

    if (ui.activityDurationInput) {
      ui.activityDurationInput.addEventListener('input', () => {
        const draft = getOrCreateActivityDraft(getActiveDateKey());
        draft.durationMin = ui.activityDurationInput.value;
      });
    }

    if (ui.activityPresetBtns) {
      ui.activityPresetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const draft = getOrCreateActivityDraft(getActiveDateKey());
          draft.durationMin = btn.dataset.durationPreset;
          if (ui.activityDurationInput) ui.activityDurationInput.value = draft.durationMin;
          const app = getApp();
          if (app) app.vibrate(6);
        });
      });
    }

    if (ui.activityEffortBtns) {
      ui.activityEffortBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const draft = getOrCreateActivityDraft(getActiveDateKey());
          const val = parseInt(btn.dataset.effort, 10);
          draft.effort = draft.effort === val ? null : val;
          const app = getApp();
          if (app) app.vibrate(6);
          renderActivityForm();
        });
      });
    }

    if (ui.activityPainInput) {
      ui.activityPainInput.addEventListener('input', () => {
        const draft = getOrCreateActivityDraft(getActiveDateKey());
        draft.painNote = ui.activityPainInput.value;
      });
    }

    if (ui.activitySaveBtn) {
      ui.activitySaveBtn.addEventListener('click', handleSaveActivity);
    }

    ui.timerMinusBtn.addEventListener('click', () => adjustRestTimer(-15));
    ui.timerPlusBtn.addEventListener('click', () => adjustRestTimer(15));
    ui.timerPauseBtn.addEventListener('click', togglePauseRestTimer);
    ui.timerCancelBtn.addEventListener('click', () => {
      vibrateIfAllowed(6);
      stopRestTimer();
    });

    // Pasívne sledovanie prepnutia záložky kvôli bezpečnému uvoľneniu Wake Locku v režime 'on'
    ['navSteps', 'navDay', 'navTraining'].forEach(navId => {
      const btn = document.getElementById(navId);
      if (btn) {
        btn.addEventListener('click', () => setTimeout(syncWakeLock, 0));
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushSaveStore();
      }
      syncWakeLock();
      if (document.visibilityState === 'visible' && timer.active && !timer.paused) {
        tickRestTimer();
      }
    });

    window.addEventListener('pagehide', flushSaveStore);

    window.addEventListener('kroky:training-saved', handleTrainingSavedEvent);
    window.addEventListener('kroky:activity-saved', handleActivitySavedEvent);

    initialized = true;
    renderTimerBar();

    // Ak aplikácia štartovala priamo cez skratku ?tab=training ešte pred načítaním training.js
    const app = getApp();
    if (app && app.getState && app.getState().activeTab === 'training' && app.getConfig && app.getConfig()) {
      onTabActivated();
    }
  }

  window.KrokyTraining = {
    onTabActivated: onTabActivated,
    onDateChanged: onDateChanged,
    onRefresh: onRefresh,
    onProfileUpdated: onProfileUpdated,
    onConfigCleared: onConfigCleared,
    parseKrokyProgramV1: parseKrokyProgramV1,
    normalizeExerciseName: normalizeExerciseName,
    computeExerciseHistory: computeExerciseHistory,
    convertTargetRirToRpe: convertTargetRirToRpe,
    resolveDefaultSetRpe: resolveDefaultSetRpe
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
