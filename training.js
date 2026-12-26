(function () {
  'use strict';

  const STORAGE_TRAINING_KEY = 'steps_pwa_training_v1';
  const DEFAULT_WORKOUT_LABELS = ['Full Body A', 'Full Body B', 'Full Body C'];
  const SET_TYPES = ['working', 'warmup', 'backoff', 'drop'];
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
  let customRowOpen = false;
  let expandedSetKeys = {};
  let saveTimer = null;

  let store = loadStore();

  const ACTIVITY_TYPES = ['Domáci pohyb', 'Kardio', 'Iný šport'];
  const EFFORT_LABELS = ['', 'Veľmi ľahké', 'Ľahké', 'Stredné', 'Náročné', 'Maximum'];
  let activityDrafts = {};
  let activityStatusKind = '';
  let activityStatusText = '';

  const timer = {
    active: false,
    paused: false,
    endsAt: 0,
    remainingMs: 0,
    totalSec: 90,
    label: '',
    intervalId: null
  };

  function getApp() {
    return window.KrokyApp || null;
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
      plannedWorkoutsPerWeek: 3,
      trainingSplit: 'Full Body',
      workoutLabels: DEFAULT_WORKOUT_LABELS.slice(),
      program: {},
      lastByWorkout: {},
      recentSessions: [],
      drafts: {}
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
        drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {}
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
      saveStore();
    }, 180);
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
    const app = getApp();
    const appLabels = app && typeof app.getWorkoutLabels === 'function' ? normalizeLabels(app.getWorkoutLabels()) : [];
    const storeLabels = normalizeLabels(store.workoutLabels);
    const progKeys = store.program && typeof store.program === 'object' ? Object.keys(store.program) : [];
    const out = [];
    appLabels.concat(storeLabels, progKeys).forEach(lbl => {
      const clean = typeof lbl === 'string' ? lbl.trim().slice(0, 60) : '';
      if (clean && out.indexOf(clean) === -1) out.push(clean);
    });
    return out.length > 0 ? out : DEFAULT_WORKOUT_LABELS.slice();
  }

  function getLastSetsForExercise(workoutLabel, exerciseName) {
    if (!workoutLabel || !exerciseName) return { date: null, sets: [] };
    const entry = store.lastByWorkout && store.lastByWorkout[workoutLabel];
    if (!entry) return { date: null, sets: [] };

    const target = exerciseName.trim().toLowerCase();
    let date = null;
    let rawSets = [];

    if (Array.isArray(entry)) {
      rawSets = entry;
    } else if (typeof entry === 'object') {
      date = entry.date || entry.dateKey || null;
      if (Array.isArray(entry.sets)) {
        rawSets = entry.sets;
      } else if (entry.exercises && typeof entry.exercises === 'object') {
        Object.keys(entry.exercises).forEach(k => {
          if (k.trim().toLowerCase() === target && Array.isArray(entry.exercises[k])) {
            rawSets = rawSets.concat(entry.exercises[k]);
          }
        });
      }
    }

    const workingSets = rawSets.filter(s => {
      if (!s || typeof s !== 'object') return false;
      const name = typeof s.exerciseName === 'string' ? s.exerciseName.trim().toLowerCase() : '';
      const setType = typeof s.setType === 'string' ? s.setType.trim().toLowerCase() : 'working';
      if (name && name !== target) return false;
      return setType === 'working';
    });

    return { date: date, sets: workingSets };
  }

  function formatLastHint(lastInfo) {
    if (!lastInfo || !lastInfo.sets || lastInfo.sets.length === 0) return '';
    const app = getApp();
    const parts = lastInfo.sets.slice(0, 4).map(s => {
      const load = parseDecimal(s.loadKg);
      const reps = parseIntValue(s.reps);
      if (load !== null && reps !== null) {
        return formatLoad(load) + '×' + reps;
      }
      if (reps !== null) return '×' + reps;
      return '';
    }).filter(Boolean);
    if (parts.length === 0) return '';
    const dateTxt = lastInfo.date && app && /^\d{4}-\d{2}-\d{2}$/.test(lastInfo.date)
      ? ' (' + app.formatShortDate(lastInfo.date) + ')'
      : '';
    return 'Posledne' + dateTxt + ': ' + parts.join(', ') + ' kg';
  }

  function buildExercisesFromProgram(workoutLabel) {
    const list = store.program && Array.isArray(store.program[workoutLabel])
      ? store.program[workoutLabel].slice()
      : [];
    list.sort((a, b) => (Number(a.exerciseOrder) || 99) - (Number(b.exerciseOrder) || 99));

    return list.map((ex, idx) => {
      const targetSets = Math.max(1, Math.min(12, parseIntValue(ex.targetSets) || 3));
      const sets = [];
      for (let i = 0; i < targetSets; i++) {
        sets.push({
          uid: genUid(),
          setType: 'working',
          loadKg: '',
          reps: '',
          rir: '',
          rpe: '',
          note: '',
          done: false
        });
      }
      return {
        uid: genUid(),
        isCustom: false,
        exerciseOrder: parseIntValue(ex.exerciseOrder) || (idx + 1),
        exerciseName: ex.exerciseName || ('Cvik ' + (idx + 1)),
        muscleGroup: ex.muscleGroup || '',
        equipment: ex.equipment || '',
        equipmentSetting: ex.equipmentSetting || '',
        warmupRule: ex.warmupRule || '',
        targetSets: targetSets,
        targetReps: ex.targetReps !== undefined && ex.targetReps !== null ? String(ex.targetReps) : '',
        targetRir: ex.targetRir !== undefined && ex.targetRir !== null ? ex.targetRir : null,
        targetRpe: ex.targetRpe !== undefined && ex.targetRpe !== null ? ex.targetRpe : null,
        restSec: parseIntValue(ex.restSec) || 90,
        tempo: ex.tempo || '',
        progressionRule: ex.progressionRule || '',
        alternativeExercise: ex.alternativeExercise || '',
        note: ex.note || '',
        sets: sets
      };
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
        if (String(s.loadKg || '').trim() || String(s.reps || '').trim() || String(s.note || '').trim() || s.done) {
          return true;
        }
      }
    }
    return false;
  }

  function selectWorkoutLabel(nextLabel, forceRebuild) {
    const clean = typeof nextLabel === 'string' ? nextLabel.trim().slice(0, 60) : '';
    if (!clean) return;
    const dateKey = getActiveDateKey();
    const draft = getOrCreateDraft(dateKey);
    const changing = draft.workoutLabel !== clean;

    if (changing || forceRebuild || draft.exercises.length === 0) {
      if (changing && hasEnteredData(draft)) {
        // Zachovaj sessionId len pre tú istú jednotku
        draft.sessionId = genSessionId(dateKey);
      }
      draft.workoutLabel = clean;
      draft.exercises = buildExercisesFromProgram(clean);
      draft.updatedAt = Date.now();
      expandedSetKeys = {};
      saveStore();
    }
    customRowOpen = false;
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

  function renderWorkoutChips(draft) {
    const labels = getWorkoutChipLabels();
    ui.workoutChips.textContent = '';

    labels.forEach(lbl => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = draft.workoutLabel === lbl && !customRowOpen;
      btn.className = 'training-chip-btn' + (active ? ' active' : '');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = lbl;
      btn.addEventListener('click', () => {
        const app = getApp();
        if (app) app.vibrate(6);
        selectWorkoutLabel(lbl, false);
      });
      ui.workoutChips.appendChild(btn);
    });

    const isCustomActive = customRowOpen || labels.indexOf(draft.workoutLabel) === -1;
    const customBtn = document.createElement('button');
    customBtn.type = 'button';
    customBtn.className = 'training-chip-btn is-custom' + (isCustomActive ? ' active' : '');
    customBtn.setAttribute('aria-pressed', isCustomActive ? 'true' : 'false');
    customBtn.textContent = labels.indexOf(draft.workoutLabel) === -1 ? draft.workoutLabel : '+ Vlastná';
    customBtn.addEventListener('click', () => {
      customRowOpen = !customRowOpen;
      ui.customRow.hidden = !customRowOpen;
      if (customRowOpen) {
        ui.customInput.value = labels.indexOf(draft.workoutLabel) === -1 ? draft.workoutLabel : '';
        ui.customInput.focus();
      }
      renderWorkoutChips(draft);
    });
    ui.workoutChips.appendChild(customBtn);
    ui.customRow.hidden = !customRowOpen;
  }

  function buildExerciseMetaLine(ex) {
    const parts = [];
    if (ex.equipmentSetting) parts.push('Nastavenie: ' + ex.equipmentSetting);
    if (ex.warmupRule) parts.push('Rozcvička: ' + ex.warmupRule);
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
    return parts.join(' · ');
  }

  function cycleSetType(ex, setObj) {
    const idx = SET_TYPES.indexOf(setObj.setType);
    const next = SET_TYPES[(idx + 1) % SET_TYPES.length];
    setObj.setType = next;
    saveStore();
    const app = getApp();
    if (app) app.vibrate(6);
    renderExercises(getOrCreateDraft(getActiveDateKey()));
    updateSummaryDom();
  }

  function renderExercises(draft) {
    ui.exercises.textContent = '';

    if (!draft.exercises || draft.exercises.length === 0) {
      ui.emptyState.hidden = false;
      const hasProgram = store.program && Object.keys(store.program).length > 0;
      ui.emptyTitle.textContent = hasProgram
        ? 'Jednotka "' + draft.workoutLabel + '" nemá cviky'
        : 'Tréningový plán nie je vyplnený';
      ui.emptySub.textContent = 'Klikni na „+ Pridať cvik“ a zaznamenaj si vlastné cviky a série.';
      return;
    }

    ui.emptyState.hidden = true;

    draft.exercises.forEach((ex, exIdx) => {
      const card = document.createElement('section');
      card.className = 'exercise-card';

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

      // Posledne: (len working série)
      const lastInfo = getLastSetsForExercise(draft.workoutLabel, ex.exerciseName);
      const lastText = formatLastHint(lastInfo);
      if (lastText) {
        const lastEl = document.createElement('div');
        lastEl.className = 'exercise-last';
        lastEl.textContent = lastText;
        card.appendChild(lastEl);
      }

      // Set rows
      const setList = document.createElement('div');
      setList.className = 'set-list';

      const headRow = document.createElement('div');
      headRow.className = 'set-head-row';
      ['Typ', 'kg', 'Op.', 'RIR', 'OK', ''].forEach(h => {
        const sp = document.createElement('span');
        sp.textContent = h;
        headRow.appendChild(sp);
      });
      setList.appendChild(headRow);

      (ex.sets || []).forEach((s, setIdx) => {
        const item = document.createElement('div');
        item.className = 'set-item' + (s.done ? ' is-done' : '');

        const row = document.createElement('div');
        row.className = 'set-row';

        const metaType = SET_TYPE_META[s.setType] || SET_TYPE_META.working;
        const typeBtn = document.createElement('button');
        typeBtn.type = 'button';
        typeBtn.className = 'set-type-btn ' + metaType.cls;
        typeBtn.textContent = metaType.short;
        typeBtn.setAttribute('aria-label', metaType.label + ' — klepnutím zmeníš typ');
        typeBtn.setAttribute('title', metaType.label);
        typeBtn.addEventListener('click', () => cycleSetType(ex, s));

        const prevWorking = lastInfo.sets[setIdx] || null;

        const loadInput = document.createElement('input');
        loadInput.type = 'text';
        loadInput.inputMode = 'decimal';
        loadInput.className = 'set-input';
        loadInput.placeholder = prevWorking && parseDecimal(prevWorking.loadKg) !== null ? formatLoad(parseDecimal(prevWorking.loadKg)) : 'kg';
        loadInput.value = s.loadKg !== undefined && s.loadKg !== null ? String(s.loadKg) : '';
        loadInput.setAttribute('aria-label', 'Záťaž v kg pre sériu ' + (setIdx + 1));
        loadInput.addEventListener('input', () => {
          s.loadKg = loadInput.value;
          draft.updatedAt = Date.now();
          scheduleSaveStore();
          updateSummaryDom();
        });

        const repsInput = document.createElement('input');
        repsInput.type = 'text';
        repsInput.inputMode = 'numeric';
        repsInput.className = 'set-input';
        repsInput.placeholder = prevWorking && parseIntValue(prevWorking.reps) !== null ? String(parseIntValue(prevWorking.reps)) : 'op.';
        repsInput.value = s.reps !== undefined && s.reps !== null ? String(s.reps) : '';
        repsInput.setAttribute('aria-label', 'Opakovania pre sériu ' + (setIdx + 1));
        repsInput.addEventListener('input', () => {
          s.reps = repsInput.value;
          draft.updatedAt = Date.now();
          scheduleSaveStore();
          updateSummaryDom();
        });

        const rirInput = document.createElement('input');
        rirInput.type = 'text';
        rirInput.inputMode = 'decimal';
        rirInput.className = 'set-input';
        rirInput.placeholder = ex.targetRir !== null && ex.targetRir !== undefined && ex.targetRir !== '' ? String(ex.targetRir) : 'RIR';
        rirInput.value = s.rir !== undefined && s.rir !== null ? String(s.rir) : '';
        rirInput.setAttribute('aria-label', 'RIR pre sériu ' + (setIdx + 1));
        rirInput.addEventListener('input', () => {
          s.rir = rirInput.value;
          draft.updatedAt = Date.now();
          scheduleSaveStore();
        });

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.className = 'set-done-btn' + (s.done ? ' is-done' : '');
        doneBtn.textContent = '✓';
        doneBtn.setAttribute('aria-pressed', s.done ? 'true' : 'false');
        doneBtn.setAttribute('aria-label', s.done ? 'Séria dokončená' : 'Označiť sériu ako dokončenú');
        doneBtn.addEventListener('click', () => {
          s.done = !s.done;
          draft.updatedAt = Date.now();
          saveStore();
          const app = getApp();
          if (app) app.vibrate(s.done ? 12 : 6);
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
        moreBtn.setAttribute('aria-label', 'Viac údajov pre sériu ' + (setIdx + 1));
        moreBtn.addEventListener('click', () => {
          expandedSetKeys[s.uid] = !expandedSetKeys[s.uid];
          renderExercises(draft);
        });

        row.appendChild(typeBtn);
        row.appendChild(loadInput);
        row.appendChild(repsInput);
        row.appendChild(rirInput);
        row.appendChild(doneBtn);
        row.appendChild(moreBtn);
        item.appendChild(row);

        if (isExpanded) {
          const extra = document.createElement('div');
          extra.className = 'set-extra';

          const rpeField = document.createElement('div');
          rpeField.className = 'set-extra-field';
          const rpeLbl = document.createElement('span');
          rpeLbl.className = 'set-extra-label';
          rpeLbl.textContent = 'RPE';
          const rpeInput = document.createElement('input');
          rpeInput.type = 'text';
          rpeInput.inputMode = 'decimal';
          rpeInput.className = 'set-input';
          rpeInput.placeholder = '1–10';
          rpeInput.value = s.rpe !== undefined && s.rpe !== null ? String(s.rpe) : '';
          rpeInput.addEventListener('input', () => {
            s.rpe = rpeInput.value;
            draft.updatedAt = Date.now();
            scheduleSaveStore();
          });
          rpeField.appendChild(rpeLbl);
          rpeField.appendChild(rpeInput);

          const noteField = document.createElement('div');
          noteField.className = 'set-extra-field';
          const noteLbl = document.createElement('span');
          noteLbl.className = 'set-extra-label';
          noteLbl.textContent = 'Poznámka';
          const noteInput = document.createElement('input');
          noteInput.type = 'text';
          noteInput.maxLength = 200;
          noteInput.className = 'set-input set-note-input';
          noteInput.placeholder = 'Voliteľná poznámka';
          noteInput.value = s.note || '';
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

          extra.appendChild(rpeField);
          extra.appendChild(noteField);
          extra.appendChild(delBtn);
          item.appendChild(extra);
        }

        setList.appendChild(item);
      });

      card.appendChild(setList);

      // Footer
      const footer = document.createElement('div');
      footer.className = 'exercise-footer';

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
          rpe: '',
          note: '',
          done: false
        });
        draft.updatedAt = Date.now();
        saveStore();
        renderExercises(draft);
        updateSummaryDom();
      });

      const restHint = document.createElement('span');
      restHint.className = 'exercise-rest-hint';
      restHint.textContent = 'Pauza: ' + (ex.restSec || 90) + ' s';

      footer.appendChild(addSetBtn);
      footer.appendChild(restHint);
      card.appendChild(footer);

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
    const profile = getActivityProfile();
    const isGym = profile === 'gym';
    const isSimpleActivity = profile === 'home_light' || profile === 'other_sport';

    if (ui.gymWrap) ui.gymWrap.hidden = !isGym;
    if (ui.activityFormWrap) ui.activityFormWrap.hidden = !isSimpleActivity;

    if (!isGym && timer.active) {
      stopRestTimer();
    }

    if (isSimpleActivity) {
      renderActivityForm();
      return;
    }

    if (!isGym) {
      return;
    }

    const app = getApp();
    const dateKey = getActiveDateKey();
    const draft = getOrCreateDraft(dateKey);

    ui.dateLabel.textContent = (app && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) ? app.formatShortDate(dateKey) : dateKey;

    const metaParts = [];
    if (store.trainingSplit) metaParts.push(store.trainingSplit);
    if (store.plannedWorkoutsPerWeek) metaParts.push('plán ' + store.plannedWorkoutsPerWeek + '× týždenne');
    if (metaParts.length > 0) {
      ui.splitMeta.textContent = metaParts.join(' · ');
      ui.splitMeta.hidden = false;
    } else {
      ui.splitMeta.hidden = true;
    }

    renderStatus();
    renderWorkoutChips(draft);
    renderExercises(draft);
    updateSummaryDom();
    renderHistory();
  }

  // -------------------------------------------------------------------------
  // Neblokujúci wall-clock Rest Timer (beží aj pri prepnutí záložky)
  // -------------------------------------------------------------------------
  function renderTimerBar() {
    if (!ui) return;
    document.body.classList.toggle('rest-timer-open', timer.active);
    ui.timerBar.hidden = !timer.active;
    if (!timer.active) return;

    ui.timerBar.classList.toggle('is-paused', timer.paused);
    ui.timerLabel.textContent = timer.label || 'Pauza';
    const ms = timer.paused ? timer.remainingMs : Math.max(0, timer.endsAt - Date.now());
    ui.timerTime.textContent = formatTimer(ms);
    ui.timerPauseBtn.textContent = timer.paused ? 'Spustiť' : 'Pauza';
    ui.timerPauseBtn.setAttribute('aria-label', timer.paused ? 'Pokračovať v časovači' : 'Pozastaviť časovač');
  }

  function stopRestTimer() {
    clearInterval(timer.intervalId);
    timer.intervalId = null;
    timer.active = false;
    timer.paused = false;
    timer.endsAt = 0;
    timer.remainingMs = 0;
    renderTimerBar();
  }

  function finishRestTimer() {
    const app = getApp();
    stopRestTimer();
    if (app) {
      app.vibrate([120, 70, 120]);
      app.showToast('Pauza skončila — ďalšia séria!');
    }
  }

  function tickRestTimer() {
    if (!timer.active || timer.paused) return;
    const left = timer.endsAt - Date.now();
    if (left <= 0) {
      finishRestTimer();
      return;
    }
    renderTimerBar();
  }

  function startRestTimer(seconds, label) {
    const clamped = Math.max(15, Math.min(1200, Math.round(Number(seconds) || 90)));
    clearInterval(timer.intervalId);
    timer.active = true;
    timer.paused = false;
    timer.totalSec = clamped;
    timer.remainingMs = clamped * 1000;
    timer.endsAt = Date.now() + timer.remainingMs;
    timer.label = (typeof label === 'string' && label.trim()) ? label.trim() : 'Pauza';
    timer.intervalId = setInterval(tickRestTimer, 250);
    renderTimerBar();
  }

  function adjustRestTimer(deltaSec) {
    if (!timer.active) return;
    const app = getApp();
    if (app) app.vibrate(6);
    const deltaMs = deltaSec * 1000;
    if (timer.paused) {
      timer.remainingMs = Math.min(1200000, timer.remainingMs + deltaMs);
      if (timer.remainingMs <= 0) {
        finishRestTimer();
        return;
      }
    } else {
      const nextEnds = Math.min(Date.now() + 1200000, timer.endsAt + deltaMs);
      if (nextEnds <= Date.now()) {
        finishRestTimer();
        return;
      }
      timer.endsAt = nextEnds;
    }
    renderTimerBar();
  }

  function togglePauseRestTimer() {
    if (!timer.active) return;
    const app = getApp();
    if (app) app.vibrate(6);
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
        if (typeof data.trainingSplit === 'string' && data.trainingSplit.trim()) {
          store.trainingSplit = data.trainingSplit.trim();
        }
        const labels = normalizeLabels(data.workoutLabels);
        if (labels.length > 0) store.workoutLabels = labels;
        store.program = data.program && typeof data.program === 'object' ? data.program : {};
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

    const payloadSets = [];
    let workingSetsCount = 0;
    let workingVolumeKg = 0;
    let validationError = null;

    (draft.exercises || []).forEach((ex, exIdx) => {
      if (validationError) return;
      const exName = typeof ex.exerciseName === 'string' ? ex.exerciseName.trim().slice(0, 80) : '';
      const setNoByType = {};
      (ex.sets || []).forEach(s => {
        if (validationError) return;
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

        const rirRaw = String(s.rir || '').trim();
        const rirVal = rirRaw ? parseDecimal(rirRaw) : null;
        if (rirRaw && (rirVal === null || rirVal < 0 || rirVal > 10)) {
          validationError = 'RIR musí byť 0–10.';
          return;
        }

        const rpeRaw = String(s.rpe || '').trim();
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
      app.showToast(validationError);
      return;
    }

    if (payloadSets.length === 0) {
      app.showToast('Vyplň aspoň jednu sériu pred uložením.');
      return;
    }

    if (!draft.sessionId) draft.sessionId = genSessionId(dateKey);
    draft.updatedAt = Date.now();
    store.drafts[dateKey] = draft;
    saveStore();

    const sessionPayload = {
      sessionId: draft.sessionId,
      workoutLabel: workoutLabel,
      sets: payloadSets
    };

    app.vibrate(14);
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

    saveStore();
    setStatus('ok', 'Uložené: ' + workingSetsCount + ' prac. sérií · ' + formatVolume(workingVolumeKg), false);
    if (ui) renderHistory();
  }

  function onTabActivated() {
    if (!initialized) init();
    render();
    if (getActivityProfile() === 'gym' && !hasFetchedThisSession) {
      fetchTraining(false);
    }
  }

  function onDateChanged() {
    if (!initialized) return;
    expandedSetKeys = {};
    customRowOpen = false;
    setActivityStatus('', '');
    render();
  }

  function onRefresh() {
    if (!initialized) return;
    if (getActivityProfile() === 'gym' && hasFetchedThisSession) {
      fetchTraining(true);
    }
  }

  function onProfileUpdated() {
    if (!initialized) return;
    render();
    const app = getApp();
    if (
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
    hasFetchedThisSession = false;
    isLoading = false;
    statusKind = '';
    statusText = '';
    activityDrafts = {};
    activityStatusKind = '';
    activityStatusText = '';
    showRetry = false;
    customRowOpen = false;
    expandedSetKeys = {};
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
      dateLabel: document.getElementById('trainingDateLabel'),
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
      timerLabel: document.getElementById('restTimerLabel'),
      timerTime: document.getElementById('restTimerTime'),
      timerMinusBtn: document.getElementById('restTimerMinusBtn'),
      timerPlusBtn: document.getElementById('restTimerPlusBtn'),
      timerPauseBtn: document.getElementById('restTimerPauseBtn'),
      timerCancelBtn: document.getElementById('restTimerCancelBtn')
    };

    ui.retryBtn.addEventListener('click', () => fetchTraining(true));

    ui.customApplyBtn.addEventListener('click', () => {
      const val = ui.customInput.value.trim().slice(0, 60);
      if (!val) {
        const app = getApp();
        if (app) app.showToast('Zadaj názov jednotky.');
        return;
      }
      selectWorkoutLabel(val, false);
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
      draft.updatedAt = Date.now();
      saveStore();
      const app = getApp();
      if (app) app.vibrate(8);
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
      const app = getApp();
      if (app) app.vibrate(6);
      stopRestTimer();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && timer.active && !timer.paused) {
        tickRestTimer();
      }
    });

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
    onConfigCleared: onConfigCleared
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
