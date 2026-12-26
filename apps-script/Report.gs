/**
 * Kroky & Deň v10.0.0 — Standalone Offline HTML Report Generator (Variant C)
 *
 * Pure helper functions are safe to evaluate in Node.js vm tests without Apps Script globals.
 * Generated HTML contains ZERO external dependencies, strict XSS escaping, inline SVGs,
 * print-friendly CSS (@media print), and zero secrets/tokens/URLs/IDs.
 */

// Hard safety switch: while false, NO email may be sent by generateReportData() or generateWeeklyReport().
var ENABLE_EMAIL_REPORT = false;

var RETENTION_CODE_LABELS = {
  S: 'Silový tréning (akútny zápal a retencia svalového glykogénu/vody)',
  C: 'Vyšší príjem soli alebo sacharidov (dočasná väzba vody)',
  Z: 'Slabý alebo krátky spánok (kortizolový efekt a zadržiavanie vody)',
  A: 'Alkohol (narušená hydratácia a hormonálna rovnováha)',
  M: 'Menštruačný cyklus (prirodzené hormonálne kolísanie vody)'
};

var RETENTION_CODE_SHORT = {
  S: 'Silový tréning',
  C: 'Soľ/sacharidy',
  Z: 'Slabý spánok',
  A: 'Alkohol',
  M: 'Cyklus'
};

var RETENTION_CODE_COLORS = {
  S: '#186A4B',
  C: '#B47812',
  Z: '#4F46E5',
  A: '#B42318',
  M: '#9D174D'
};

// ---------------------------------------------------------------------------
// Pure helper functions
// ---------------------------------------------------------------------------

/**
 * Strictly escape dynamic text for HTML/SVG text and attribute contexts.
 * @param {*} str
 * @return {string}
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _roundTo(val, decimals) {
  if (typeof val !== 'number' || !isFinite(val)) return null;
  var factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function _fmtNumSk(n) {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function _fmtDecSk(n, dec) {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  return n.toFixed(dec === undefined ? 1 : dec).replace('.', ',');
}

function _fmtSignedDecSk(n, dec) {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  var d = dec === undefined ? 1 : dec;
  var fixed = n.toFixed(d).replace('.', ',');
  return n > 0 ? '+' + fixed : fixed;
}

function _fmtShortDateSk(dateKey) {
  if (typeof dateKey !== 'string') return '';
  var m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return parseInt(m[3], 10) + '. ' + parseInt(m[2], 10) + '.';
}

function _fmtFullDateSk(dateKey) {
  if (typeof dateKey !== 'string') return '';
  var m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return parseInt(m[3], 10) + '. ' + parseInt(m[2], 10) + '. ' + m[1];
}

function _fmtDateRangeSk(fromDate, toDate) {
  var mf = String(fromDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var mt = String(toDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!mf && !mt) return '';
  if (!mf) return _fmtShortDateSk(toDate);
  if (!mt || fromDate === toDate) return _fmtShortDateSk(fromDate);
  var fd = parseInt(mf[3], 10);
  var fm = parseInt(mf[2], 10);
  var td = parseInt(mt[3], 10);
  var tm = parseInt(mt[2], 10);
  if (mf[1] === mt[1] && fm === tm) {
    return fd + '. – ' + td + '. ' + tm + '.';
  }
  return fd + '. ' + fm + '. – ' + td + '. ' + tm + '.';
}

/**
 * Compute uniform, human-readable Y-axis ticks using nice step sizes (0.5, 1.0, 2.0, 5.0).
 * @param {number} minV
 * @param {number} maxV
 * @return {{ min: number, max: number, step: number, ticks: Array<number> }}
 */
function _computeNiceAxisTicks(minV, maxV) {
  var lo = typeof minV === 'number' && isFinite(minV) ? minV : 0;
  var hi = typeof maxV === 'number' && isFinite(maxV) ? maxV : lo + 1;
  if (hi < lo) {
    var tmp = lo;
    lo = hi;
    hi = tmp;
  }
  var rawRange = hi - lo;
  if (rawRange < 0.5) {
    lo -= 0.5;
    hi += 0.5;
    rawRange = hi - lo;
  } else {
    var pad = rawRange * 0.1;
    lo -= pad;
    hi += pad;
    rawRange = hi - lo;
  }

  var niceSteps = [0.5, 1.0, 2.0, 5.0, 10.0];
  var chosenStep = niceSteps[niceSteps.length - 1];
  var tickMin = Math.floor(lo / chosenStep) * chosenStep;
  var tickMax = Math.ceil(hi / chosenStep) * chosenStep;

  for (var i = 0; i < niceSteps.length; i++) {
    var s = niceSteps[i];
    var cMin = Math.floor(lo / s) * s;
    var cMax = Math.ceil(hi / s) * s;
    var intervals = Math.round((cMax - cMin) / s);
    if (intervals >= 3 && intervals <= 6) {
      chosenStep = s;
      tickMin = cMin;
      tickMax = cMax;
      break;
    }
    if (i === 0 && intervals < 3) {
      chosenStep = s;
      tickMin = cMin;
      tickMax = cMax;
      var needed = 3 - intervals;
      tickMin = _roundTo(tickMin - Math.floor(needed / 2) * s, 2);
      tickMax = _roundTo(tickMax + Math.ceil(needed / 2) * s, 2);
      break;
    }
  }

  var ticks = [];
  var count = Math.round((tickMax - tickMin) / chosenStep);
  for (var k = 0; k <= count; k++) {
    ticks.push(_roundTo(tickMin + k * chosenStep, 2));
  }
  return {
    min: _roundTo(tickMin, 2),
    max: _roundTo(tickMax, 2),
    step: chosenStep,
    ticks: ticks
  };
}

/**
 * Select X-axis label indices preventing overlap of the final two labels (< minGapPx apart).
 * @param {number} count
 * @param {function(number): number} xAtFn
 * @param {number=} minGapPx
 * @return {Array<number>}
 */
function _selectXAxisLabelIndices(count, xAtFn, minGapPx) {
  if (count <= 0) return [];
  if (count === 1) return [0];
  var gap = typeof minGapPx === 'number' && minGapPx > 0 ? minGapPx : 42;
  var step = count > 18 ? 4 : (count > 10 ? 2 : 1);
  var indices = [];
  for (var i = 0; i < count; i += step) {
    indices.push(i);
  }
  var lastIdx = count - 1;
  if (indices[indices.length - 1] !== lastIdx) {
    indices.push(lastIdx);
  }
  // Guard against collision between the last label and the preceding label.
  while (indices.length >= 3) {
    var lastX = xAtFn(indices[indices.length - 1]);
    var prevX = xAtFn(indices[indices.length - 2]);
    if (lastX - prevX < gap) {
      indices.splice(indices.length - 2, 1);
    } else {
      break;
    }
  }
  return indices;
}

/**
 * Build one concise, data-backed Slovak verdict sentence for the report period.
 * @param {Object} summary
 * @param {Object} tdee
 * @param {Array<Object>} jumps
 * @return {string}
 */
function buildVerdictSentence(summary, tdee, jumps) {
  var t = tdee || {};
  var s = summary || {};
  var jumpCount = Array.isArray(jumps) ? jumps.length : 0;
  var delta = typeof s.weightChangeKg === 'number' && isFinite(s.weightChangeKg)
    ? s.weightChangeKg
    : (typeof t.weightChangeKg === 'number' && isFinite(t.weightChangeKg) ? t.weightChangeKg : null);

  var trendPart;
  if (delta === null) {
    trendPart = 'V tomto období nie je dosť vážení na vyhodnotenie 7-dňového trendu hmotnosti';
  } else if (delta <= -0.15) {
    trendPart = '7-dňový priemer hmotnosti klesá (' + _fmtSignedDecSk(delta, 2) + ' kg)';
  } else if (delta >= 0.15) {
    trendPart = '7-dňový priemer hmotnosti rastie (' + _fmtSignedDecSk(delta, 2) + ' kg)';
  } else {
    trendPart = '7-dňový priemer hmotnosti sa drží stabilne (' + _fmtSignedDecSk(delta, 2) + ' kg)';
  }

  var jumpPart;
  if (jumpCount === 0) {
    jumpPart = 'bez výrazných retenčných skokov nad +0,4 kg';
  } else if (jumpCount === 1) {
    jumpPart = 'pri 1 dočasnom retenčnom skoku nad +0,4 kg';
  } else if (jumpCount >= 2 && jumpCount <= 4) {
    jumpPart = 'pri ' + jumpCount + ' dočasných retenčných skokoch nad +0,4 kg';
  } else {
    jumpPart = 'pri ' + jumpCount + ' dočasných retenčných skokoch nad +0,4 kg';
  }

  var confText;
  if (t.tdeeConfidence === 'high') {
    confText = 'odhad TDEE má vysokú spoľahlivosť';
  } else if (t.tdeeConfidence === 'medium') {
    confText = 'odhad TDEE má strednú spoľahlivosť';
  } else if (t.tdeeConfidence === 'low') {
    confText = 'odhad TDEE má zatiaľ nízku spoľahlivosť';
  } else {
    confText = 'na spoľahlivý odhad TDEE zatiaľ chýba dostatok párových dní váhy a kalórií';
  }

  return trendPart + ', ' + jumpPart + '; ' + confText + '.';
}

/**
 * Summarize strength sets strictly using Working Sets Only for working volume load.
 * Warmup, backoff, and drop sets are excluded from workingSetsCount and workingVolumeLoadKg.
 * @param {Array<Object>} sets
 * @return {Object}
 */
function summarizeSets(sets) {
  var list = Array.isArray(sets) ? sets : [];
  var sessionMap = {};
  var sessionKeys = [];
  var exMap = {};
  var exKeys = [];
  var workingSetsCount = 0;
  var totalSetsCount = 0;
  var workingVolumeLoadKg = 0;

  for (var i = 0; i < list.length; i++) {
    var st = list[i];
    if (!st || typeof st !== 'object') continue;
    var dateKey = st.dateKey || st.date || '';
    var workoutLabel = st.workoutLabel || st.workout_label || '';
    var sessionId = st.sessionId || st.session_id || (dateKey ? dateKey + '|' + workoutLabel : 'session_' + i);
    var exerciseName = st.exerciseName || st.exercise_name || '';
    if (!exerciseName) continue;

    var rawType = String(st.setType || st.set_type || 'working').trim().toLowerCase();
    var isWorking = rawType === 'working';
    var loadKg = typeof st.loadKg === 'number' && isFinite(st.loadKg)
      ? st.loadKg
      : (typeof st.load_kg === 'number' && isFinite(st.load_kg) ? st.load_kg : 0);
    var reps = typeof st.reps === 'number' && isFinite(st.reps) ? st.reps : 0;
    var setVol = isWorking ? loadKg * reps : 0;

    totalSetsCount += 1;
    if (isWorking) {
      workingSetsCount += 1;
      workingVolumeLoadKg += setVol;
    }

    var sKey = dateKey + '|' + sessionId;
    if (!sessionMap[sKey]) {
      sessionMap[sKey] = {
        sessionId: sessionId,
        dateKey: dateKey,
        workoutLabel: workoutLabel,
        workingSetsCount: 0,
        totalSetsCount: 0,
        workingVolumeLoadKg: 0
      };
      sessionKeys.push(sKey);
    }
    sessionMap[sKey].totalSetsCount += 1;
    if (isWorking) {
      sessionMap[sKey].workingSetsCount += 1;
      sessionMap[sKey].workingVolumeLoadKg += setVol;
    }

    var exKey = exerciseName.toLowerCase();
    if (!exMap[exKey]) {
      exMap[exKey] = {
        exerciseName: exerciseName,
        equipment: st.equipment || '',
        workingSetsCount: 0,
        totalSetsCount: 0,
        workingVolumeLoadKg: 0,
        topLoadKg: 0,
        topReps: 0,
        lastDateKey: dateKey,
        notes: []
      };
      exKeys.push(exKey);
    }
    var ex = exMap[exKey];
    if (!ex.equipment && st.equipment) ex.equipment = st.equipment;
    if (dateKey && (!ex.lastDateKey || dateKey > ex.lastDateKey)) ex.lastDateKey = dateKey;
    ex.totalSetsCount += 1;
    if (isWorking) {
      ex.workingSetsCount += 1;
      ex.workingVolumeLoadKg += setVol;
      if (loadKg > ex.topLoadKg || (loadKg === ex.topLoadKg && reps > ex.topReps)) {
        ex.topLoadKg = _roundTo(loadKg, 1);
        ex.topReps = Math.round(reps);
      }
    }
    if (st.note && ex.notes.length < 3 && ex.notes.indexOf(String(st.note)) === -1) {
      ex.notes.push(String(st.note));
    }
  }

  var sessions = [];
  for (var s = 0; s < sessionKeys.length; s++) {
    var ses = sessionMap[sessionKeys[s]];
    sessions.push({
      sessionId: ses.sessionId,
      dateKey: ses.dateKey,
      workoutLabel: ses.workoutLabel,
      workingSetsCount: ses.workingSetsCount,
      totalSetsCount: ses.totalSetsCount,
      workingVolumeLoadKg: _roundTo(ses.workingVolumeLoadKg, 1)
    });
  }
  sessions.sort(function(a, b) {
    if (a.dateKey !== b.dateKey) return a.dateKey > b.dateKey ? -1 : 1;
    return a.sessionId > b.sessionId ? -1 : (a.sessionId < b.sessionId ? 1 : 0);
  });

  var exercises = [];
  for (var e = 0; e < exKeys.length; e++) {
    var item = exMap[exKeys[e]];
    exercises.push({
      exerciseName: item.exerciseName,
      equipment: item.equipment,
      workingSetsCount: item.workingSetsCount,
      totalSetsCount: item.totalSetsCount,
      workingVolumeLoadKg: _roundTo(item.workingVolumeLoadKg, 1),
      topLoadKg: item.workingSetsCount > 0 ? item.topLoadKg : null,
      topReps: item.workingSetsCount > 0 ? item.topReps : null,
      lastDateKey: item.lastDateKey,
      notes: item.notes
    });
  }
  exercises.sort(function(a, b) {
    if (b.workingVolumeLoadKg !== a.workingVolumeLoadKg) return b.workingVolumeLoadKg - a.workingVolumeLoadKg;
    return b.workingSetsCount - a.workingSetsCount;
  });

  return {
    strengthSessionsCount: sessions.length,
    workingSetsCount: workingSetsCount,
    totalSetsCount: totalSetsCount,
    workingVolumeLoadKg: _roundTo(workingVolumeLoadKg, 1),
    sessions: sessions,
    exercises: exercises
  };
}

function _getRowDate(row) {
  return (row && (row.key || row.date)) ? String(row.key || row.date) : '';
}

function _getIsoWeekKey(dateKey) {
  var m = String(dateKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 'unknown';
  var dt = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  var dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  var yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  var weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
  return dt.getUTCFullYear() + '-W' + (weekNo < 10 ? '0' + weekNo : String(weekNo));
}

function _rowMatchesStrength(row) {
  if (!row || row.training !== true) return false;
  var act = String(row.activity || '').trim().toLowerCase();
  return act === 'silový trening' || act === 'silový tréning' || act === 'silovy trening';
}

function _rowMatchesPoorSleep(row) {
  if (!row) return false;
  var dur = typeof row.sleepDurationMin === 'number' && isFinite(row.sleepDurationMin)
    ? row.sleepDurationMin
    : null;
  var qual = typeof row.sleepQuality === 'number' && isFinite(row.sleepQuality)
    ? row.sleepQuality
    : null;
  return (dur !== null && dur < 390) || (qual !== null && qual <= 2);
}

function _collectCodesFromRow(row, targetMap) {
  if (!row) return;
  if (_rowMatchesStrength(row)) targetMap.S = true;
  if (row.highSaltCarbs === true) targetMap.C = true;
  if (_rowMatchesPoorSleep(row)) targetMap.Z = true;
  if (row.alcohol === true) targetMap.A = true;
  if (row.menstruation === true) targetMap.M = true;
}

/**
 * Compute rolling average of weight over the trailing `windowSize` rows.
 * Missing weight days are skipped; returns null if no valid weights exist in window.
 * @param {Array<Object>} rows
 * @param {number=} windowSize
 * @return {Array<number|null>}
 */
function computeRollingWeightAvg(rows, windowSize) {
  var list = Array.isArray(rows) ? rows : [];
  var win = typeof windowSize === 'number' && windowSize >= 1 ? Math.floor(windowSize) : 7;
  var out = [];

  for (var i = 0; i < list.length; i++) {
    var start = Math.max(0, i - win + 1);
    var sum = 0;
    var count = 0;
    for (var j = start; j <= i; j++) {
      var w = list[j] && list[j].weight;
      if (typeof w === 'number' && isFinite(w)) {
        sum += w;
        count += 1;
      }
    }
    out.push(count > 0 ? _roundTo(sum / count, 2) : null);
  }
  return out;
}

/**
 * Detect day-to-day scale jumps strictly > thresholdKg (default 0.4 kg)
 * and annotate trigger markers checking both same-day and prior-day flags.
 * @param {Array<Object>} rows
 * @param {number=} thresholdKg
 * @return {Array<Object>}
 */
function detectRetentionJumps(rows, thresholdKg) {
  var list = Array.isArray(rows) ? rows : [];
  var threshold = typeof thresholdKg === 'number' && isFinite(thresholdKg) ? thresholdKg : 0.4;
  var jumps = [];
  var order = ['S', 'C', 'Z', 'A', 'M'];

  var prevWeightRow = null;
  for (var i = 0; i < list.length; i++) {
    var curr = list[i];
    if (!curr || typeof curr.weight !== 'number' || !isFinite(curr.weight)) {
      continue;
    }
    if (prevWeightRow !== null) {
      var delta = _roundTo(curr.weight - prevWeightRow.weight, 2);
      if (delta !== null && delta > threshold) {
        var flagMap = {};
        _collectCodesFromRow(curr, flagMap);
        if (i > 0) {
          _collectCodesFromRow(list[i - 1], flagMap);
        }
        _collectCodesFromRow(prevWeightRow, flagMap);

        var codes = [];
        var explanations = [];
        for (var c = 0; c < order.length; c++) {
          var code = order[c];
          if (flagMap[code]) {
            codes.push(code);
            explanations.push(RETENTION_CODE_LABELS[code]);
          }
        }
        if (codes.length === 0) {
          explanations.push('Bežná denná fluktuácia vody/obsahu tráviaceho traktu bez zaznamenaného spúšťača.');
        }

        jumps.push({
          date: _getRowDate(curr),
          prevDate: _getRowDate(prevWeightRow),
          prevWeight: _roundTo(prevWeightRow.weight, 1),
          weight: _roundTo(curr.weight, 1),
          deltaKg: delta,
          codes: codes,
          explanations: explanations
        });
      }
    }
    prevWeightRow = curr;
  }

  return jumps;
}

/**
 * Estimate TDEE over 14+ day period comparing first-7-day vs last-7-day average weight
 * using 7700 kcal/kg and safe math (never divides by zero, never emits NaN/Infinity).
 * @param {Array<Object>} rows
 * @return {Object}
 */
function estimateTdee(rows) {
  var list = Array.isArray(rows) ? rows : [];
  var n = list.length;

  var kcalSum = 0;
  var loggedKcalDays = 0;
  var loggedWeightDays = 0;

  for (var i = 0; i < n; i++) {
    var r = list[i];
    if (!r) continue;
    if (typeof r.kcal === 'number' && isFinite(r.kcal) && r.kcal > 0) {
      kcalSum += r.kcal;
      loggedKcalDays += 1;
    }
    if (typeof r.weight === 'number' && isFinite(r.weight)) {
      loggedWeightDays += 1;
    }
  }

  var avgKcal = loggedKcalDays > 0 ? Math.round(kcalSum / loggedKcalDays) : null;

  var firstSum = 0;
  var firstCount = 0;
  var firstIdxSum = 0;
  var firstEnd = Math.min(7, n);
  for (var a = 0; a < firstEnd; a++) {
    if (list[a] && typeof list[a].weight === 'number' && isFinite(list[a].weight)) {
      firstSum += list[a].weight;
      firstIdxSum += a;
      firstCount += 1;
    }
  }

  var lastSum = 0;
  var lastCount = 0;
  var lastIdxSum = 0;
  var lastStart = Math.max(0, n - 7);
  for (var b = lastStart; b < n; b++) {
    if (list[b] && typeof list[b].weight === 'number' && isFinite(list[b].weight)) {
      lastSum += list[b].weight;
      lastIdxSum += b;
      lastCount += 1;
    }
  }

  var first7Avg = firstCount > 0 ? _roundTo(firstSum / firstCount, 2) : null;
  var last7Avg = lastCount > 0 ? _roundTo(lastSum / lastCount, 2) : null;
  var weightChange = (first7Avg !== null && last7Avg !== null)
    ? _roundTo(last7Avg - first7Avg, 2)
    : null;

  var base = {
    estimatedTdeeKcal: null,
    tdeeConfidence: 'none',
    avgKcal: avgKcal,
    weightChangeKg: weightChange,
    first7AvgWeightKg: first7Avg,
    last7AvgWeightKg: last7Avg,
    loggedWeightDays: loggedWeightDays,
    loggedKcalDays: loggedKcalDays
  };

  if (n < 14 || avgKcal === null || loggedKcalDays < 7 || firstCount < 2 || lastCount < 2) {
    return base;
  }

  var deltaDays = (lastIdxSum / lastCount) - (firstIdxSum / firstCount);
  if (!isFinite(deltaDays) || deltaDays < 4) {
    return base;
  }

  var rawTdee = Math.round(avgKcal - ((lastSum / lastCount - firstSum / firstCount) * 7700) / deltaDays);
  if (!isFinite(rawTdee) || rawTdee < 800 || rawTdee > 8000) {
    return base;
  }

  var confidence = 'low';
  if (n >= 28 && loggedKcalDays >= 22 && firstCount >= 5 && lastCount >= 5) {
    confidence = 'high';
  } else if (n >= 21 && loggedKcalDays >= 14 && firstCount >= 4 && lastCount >= 4) {
    confidence = 'medium';
  }

  base.estimatedTdeeKcal = rawTdee;
  base.tdeeConfidence = confidence;
  return base;
}

/**
 * Aggregate daily rows into clean ISO weeks for report tables and Gemini Notebook ingestion.
 * Backward compatible when `sets` argument is omitted.
 * Working volume counts strictly setType === 'working'.
 * @param {Array<Object>} rows
 * @param {Array<Object>=} sets
 * @return {Array<Object>}
 */
function buildWeeklyTable(rows, sets) {
  var list = Array.isArray(rows) ? rows : [];
  var setsList = Array.isArray(sets) ? sets : [];
  var buckets = {};
  var weekOrder = [];

  for (var i = 0; i < list.length; i++) {
    var r = list[i];
    if (!r) continue;
    var dk = _getRowDate(r);
    var wk = _getIsoWeekKey(dk);
    if (!buckets[wk]) {
      buckets[wk] = {
        isoWeek: wk,
        fromDate: dk,
        toDate: dk,
        daysCount: 0,
        weightSum: 0,
        weightCount: 0,
        stepsSum: 0,
        stepsCount: 0,
        kcalSum: 0,
        kcalCount: 0,
        proteinSum: 0,
        proteinCount: 0,
        trainingCount: 0,
        workingSetsCount: 0,
        workingVolumeLoadKg: 0,
        flagCounts: { S: 0, C: 0, Z: 0, A: 0, M: 0 },
        latestNavelCm: null
      };
      weekOrder.push(wk);
    }

    var b = buckets[wk];
    if (dk && (!b.fromDate || dk < b.fromDate)) b.fromDate = dk;
    if (dk && (!b.toDate || dk > b.toDate)) b.toDate = dk;
    b.daysCount += 1;

    if (typeof r.weight === 'number' && isFinite(r.weight)) {
      b.weightSum += r.weight;
      b.weightCount += 1;
    }
    if (typeof r.steps === 'number' && isFinite(r.steps) && r.steps > 0) {
      b.stepsSum += r.steps;
      b.stepsCount += 1;
    }
    if (typeof r.kcal === 'number' && isFinite(r.kcal) && r.kcal > 0) {
      b.kcalSum += r.kcal;
      b.kcalCount += 1;
    }
    if (typeof r.proteinG === 'number' && isFinite(r.proteinG) && r.proteinG > 0) {
      b.proteinSum += r.proteinG;
      b.proteinCount += 1;
    }
    if (r.training === true) {
      b.trainingCount += 1;
    }
    if (_rowMatchesStrength(r)) b.flagCounts.S += 1;
    if (r.highSaltCarbs === true) b.flagCounts.C += 1;
    if (_rowMatchesPoorSleep(r)) b.flagCounts.Z += 1;
    if (r.alcohol === true) b.flagCounts.A += 1;
    if (r.menstruation === true) b.flagCounts.M += 1;
    if (typeof r.navelCm === 'number' && isFinite(r.navelCm)) {
      b.latestNavelCm = _roundTo(r.navelCm, 1);
    }
  }

  for (var si = 0; si < setsList.length; si++) {
    var st = setsList[si];
    if (!st) continue;
    var sType = String(st.setType || st.set_type || 'working').trim().toLowerCase();
    if (sType !== 'working') continue;
    var sDate = st.dateKey || st.date || '';
    if (!sDate) continue;
    var sWk = _getIsoWeekKey(sDate);
    if (!buckets[sWk]) continue;
    var loadVal = typeof st.loadKg === 'number' && isFinite(st.loadKg)
      ? st.loadKg
      : (typeof st.load_kg === 'number' && isFinite(st.load_kg) ? st.load_kg : 0);
    var repsVal = typeof st.reps === 'number' && isFinite(st.reps) ? st.reps : 0;
    buckets[sWk].workingSetsCount += 1;
    buckets[sWk].workingVolumeLoadKg += loadVal * repsVal;
  }

  var result = [];
  var prevAvgWeight = null;
  for (var w = 0; w < weekOrder.length; w++) {
    var item = buckets[weekOrder[w]];
    var avgWeight = item.weightCount > 0 ? _roundTo(item.weightSum / item.weightCount, 2) : null;
    var diffWeight = (avgWeight !== null && prevAvgWeight !== null)
      ? _roundTo(avgWeight - prevAvgWeight, 2)
      : null;

    result.push({
      isoWeek: item.isoWeek,
      fromDate: item.fromDate,
      toDate: item.toDate,
      daysCount: item.daysCount,
      avgWeightKg: avgWeight,
      weightDiffKg: diffWeight,
      avgSteps: item.stepsCount > 0 ? Math.round(item.stepsSum / item.stepsCount) : null,
      avgKcal: item.kcalCount > 0 ? Math.round(item.kcalSum / item.kcalCount) : null,
      avgProteinG: item.proteinCount > 0 ? Math.round(item.proteinSum / item.proteinCount) : null,
      trainingCount: item.trainingCount,
      workingSetsCount: item.workingSetsCount,
      workingVolumeLoadKg: _roundTo(item.workingVolumeLoadKg, 1),
      flagCounts: item.flagCounts,
      latestNavelCm: item.latestNavelCm
    });

    if (avgWeight !== null) {
      prevAvgWeight = avgWeight;
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Inline SVG Chart Generators (zero external libraries)
// ---------------------------------------------------------------------------

function _buildWeightSvg(rows, rollingAvg, jumps) {
  var width = 760;
  var padL = 48;
  var padR = 18;
  var padT = 22;
  var plotH = 212;
  var plotW = width - padL - padR;

  var jumpByDate = {};
  var maxCodes = 0;
  for (var j = 0; j < jumps.length; j++) {
    jumpByDate[jumps[j].date] = jumps[j];
    if (jumps[j].codes && jumps[j].codes.length > maxCodes) {
      maxCodes = jumps[j].codes.length;
    }
  }

  // Reserve clean horizontal badge strip strictly BELOW the X-axis date labels.
  var badgeStripOffset = maxCodes > 0 ? 10 : 0;
  var badgeStripH = maxCodes > 0 ? maxCodes * 15 + 8 : 0;
  var padB = 34 + badgeStripOffset + badgeStripH;
  var height = padT + plotH + padB;
  var axisY = padT + plotH;

  var vals = [];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i] && typeof rows[i].weight === 'number' && isFinite(rows[i].weight)) vals.push(rows[i].weight);
    if (typeof rollingAvg[i] === 'number' && isFinite(rollingAvg[i])) vals.push(rollingAvg[i]);
  }

  if (vals.length === 0) {
    return '<div class="empty-chart">V tomto období nie sú zaznamenané žiadne hodnoty hmotnosti.</div>';
  }

  var rawMin = Math.min.apply(null, vals);
  var rawMax = Math.max.apply(null, vals);
  var axis = _computeNiceAxisTicks(rawMin, rawMax);
  var minV = axis.min;
  var maxV = axis.max;
  var spanV = Math.max(0.5, maxV - minV);

  function xAt(idx) {
    if (rows.length <= 1) return padL + plotW / 2;
    return padL + (idx / (rows.length - 1)) * plotW;
  }
  function yAt(v) {
    return padT + plotH - ((v - minV) / spanV) * plotH;
  }

  var parts = [];
  parts.push('<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Graf dennej hmotnosti a 7-dňového priemeru">');

  // Uniform nice horizontal grid lines
  for (var g = 0; g < axis.ticks.length; g++) {
    var gv = axis.ticks[g];
    var gy = yAt(gv).toFixed(1);
    parts.push('<line x1="' + padL + '" y1="' + gy + '" x2="' + (width - padR) + '" y2="' + gy + '" stroke="#E4E4DF" stroke-width="1" />');
    parts.push('<text x="' + (padL - 8) + '" y="' + (parseFloat(gy) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#63635E">' + escapeHtml(_fmtDecSk(gv, 1)) + '</text>');
  }

  // Raw weight polyline
  var rawPts = [];
  for (var r = 0; r < rows.length; r++) {
    var rw = rows[r] && rows[r].weight;
    if (typeof rw === 'number' && isFinite(rw)) {
      rawPts.push(xAt(r).toFixed(1) + ',' + yAt(rw).toFixed(1));
    }
  }
  if (rawPts.length >= 2) {
    parts.push('<polyline fill="none" stroke="#9A9A93" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" points="' + rawPts.join(' ') + '" />');
  }

  // 7-day rolling average curve
  var avgSegments = [];
  var currSeg = [];
  for (var a = 0; a < rows.length; a++) {
    if (typeof rollingAvg[a] === 'number' && isFinite(rollingAvg[a])) {
      currSeg.push(xAt(a).toFixed(1) + ',' + yAt(rollingAvg[a]).toFixed(1));
    } else if (currSeg.length > 0) {
      avgSegments.push(currSeg);
      currSeg = [];
    }
  }
  if (currSeg.length > 0) avgSegments.push(currSeg);
  for (var s = 0; s < avgSegments.length; s++) {
    if (avgSegments[s].length >= 2) {
      parts.push('<polyline fill="none" stroke="#186A4B" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" points="' + avgSegments[s].join(' ') + '" />');
    }
  }

  // X-axis date labels with overlap guard (< 42 px)
  var labelIndices = _selectXAxisLabelIndices(rows.length, xAt, 42);
  var dateLabelY = axisY + 18;
  for (var li = 0; li < labelIndices.length; li++) {
    var lIdx = labelIndices[li];
    var lDk = _getRowDate(rows[lIdx]);
    parts.push('<text x="' + xAt(lIdx).toFixed(1) + '" y="' + dateLabelY.toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="#63635E">' + escapeHtml(_fmtShortDateSk(lDk)) + '</text>');
  }

  // Subtle horizontal divider above the retention marker strip
  if (maxCodes > 0) {
    var stripTopY = axisY + 26;
    parts.push('<line x1="' + padL + '" y1="' + stripTopY.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + stripTopY.toFixed(1) + '" stroke="#EAEAE5" stroke-width="1" />');
  }

  // Weight dots inside plot area + ALL retention badges stacked below X-axis dates
  for (var d = 0; d < rows.length; d++) {
    var row = rows[d];
    var dk = _getRowDate(row);
    var cx = xAt(d);

    if (!row || typeof row.weight !== 'number' || !isFinite(row.weight)) continue;
    var cy = yAt(row.weight);
    var jump = jumpByDate[dk];
    var dotColor = jump ? '#B47812' : '#141413';
    var dotR = jump ? '4.5' : '3';
    parts.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + dotR + '" fill="' + dotColor + '" stroke="#FFFFFF" stroke-width="1.2" />');

    if (jump && jump.codes && jump.codes.length > 0) {
      for (var bc = 0; bc < jump.codes.length; bc++) {
        var code = jump.codes[bc];
        var by = axisY + 38 + bc * 15;
        var bColor = RETENTION_CODE_COLORS[code] || '#B47812';
        parts.push('<circle cx="' + cx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="6.2" fill="' + bColor + '" />');
        parts.push('<text x="' + cx.toFixed(1) + '" y="' + (by + 3.2).toFixed(1) + '" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFFFFF">' + escapeHtml(code) + '</text>');
      }
    }
  }

  parts.push('</svg>');
  return parts.join('');
}

function _buildBarSvg(rows, field, goal, barColor, ariaLabel, formatter) {
  var width = 760;
  var height = 216;
  var padL = 52;
  var padR = 16;
  var padT = 22;
  var padB = 34;
  var plotW = width - padL - padR;
  var plotH = height - padT - padB;

  var maxVal = typeof goal === 'number' && goal > 0 ? goal * 1.15 : 100;
  var sumPos = 0;
  var countPos = 0;
  var hasAny = false;
  for (var i = 0; i < rows.length; i++) {
    var v = rows[i] && rows[i][field];
    if (typeof v === 'number' && isFinite(v) && v > 0) {
      hasAny = true;
      sumPos += v;
      countPos += 1;
      if (v > maxVal) maxVal = v * 1.1;
    }
  }

  if (!hasAny) {
    return '<div class="empty-chart">V tomto období nie sú zaznamenané žiadne dáta.</div>';
  }

  var periodAvg = countPos > 0 ? sumPos / countPos : null;
  var stepW = plotW / Math.max(1, rows.length);
  var barW = Math.max(4, Math.min(28, stepW * 0.66));

  function xCenterAt(idx) {
    return padL + stepW * idx + stepW / 2;
  }
  function yAt(val) {
    return padT + plotH - (val / maxVal) * plotH;
  }

  var parts = [];
  parts.push('<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + escapeHtml(ariaLabel) + '">');

  for (var g = 0; g <= 3; g++) {
    var gv = (maxVal * g) / 3;
    var gy = yAt(gv).toFixed(1);
    parts.push('<line x1="' + padL + '" y1="' + gy + '" x2="' + (width - padR) + '" y2="' + gy + '" stroke="#E4E4DF" stroke-width="1" />');
    parts.push('<text x="' + (padL - 8) + '" y="' + (parseFloat(gy) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#63635E">' + escapeHtml(formatter(gv)) + '</text>');
  }

  // Bars
  for (var d = 0; d < rows.length; d++) {
    var row = rows[d];
    var xCenter = xCenterAt(d);
    var val = row && typeof row[field] === 'number' && isFinite(row[field]) ? row[field] : 0;
    if (val > 0) {
      var bh = Math.max(1, (val / maxVal) * plotH);
      var by = padT + plotH - bh;
      var fill = (typeof goal === 'number' && goal > 0 && field === 'steps' && val >= goal) ? '#186A4B' : barColor;
      parts.push('<rect x="' + (xCenter - barW / 2).toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + fill + '" />');
    }
  }

  // X-axis date labels with overlap guard (< 42 px)
  var labelIndices = _selectXAxisLabelIndices(rows.length, xCenterAt, 42);
  for (var li = 0; li < labelIndices.length; li++) {
    var lIdx = labelIndices[li];
    parts.push('<text x="' + xCenterAt(lIdx).toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" font-size="10.5" fill="#63635E">' + escapeHtml(_fmtShortDateSk(_getRowDate(rows[lIdx]))) + '</text>');
  }

  // Subtle horizontal period average line + left-aligned label with white backing rect (drawn AFTER bars)
  var avgYNum = null;
  if (periodAvg !== null && periodAvg > 0 && periodAvg <= maxVal) {
    avgYNum = yAt(periodAvg);
    var avgLabelText = 'Priemer ' + formatter(periodAvg);
    var avgBoxW = Math.max(76, avgLabelText.length * 6.2 + 10);
    var avgBoxY = Math.max(2, avgYNum - 16);
    parts.push('<line x1="' + padL + '" y1="' + avgYNum.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + avgYNum.toFixed(1) + '" stroke="#4F6D61" stroke-width="1.4" stroke-dasharray="3,4" />');
    parts.push('<rect x="' + (padL + 2) + '" y="' + avgBoxY.toFixed(1) + '" width="' + avgBoxW.toFixed(1) + '" height="14" rx="3" fill="#FFFFFF" fill-opacity="0.92" />');
    parts.push('<text x="' + (padL + 7) + '" y="' + (avgBoxY + 10.5).toFixed(1) + '" text-anchor="start" font-size="10" font-weight="600" fill="#4F6D61">' + escapeHtml(avgLabelText) + '</text>');
  }

  // Goal dashed line + right-aligned label with white backing rect (drawn AFTER bars so tall bars never hide it)
  if (typeof goal === 'number' && goal > 0 && goal <= maxVal) {
    var goalYNum = yAt(goal);
    var goalLabelText = 'Cieľ ' + formatter(goal);
    var goalBoxW = Math.max(60, goalLabelText.length * 6.2 + 10);
    var goalBoxY = Math.max(2, goalYNum - 16);
    if (avgYNum !== null && Math.abs(goalYNum - avgYNum) < 16 && goalYNum >= avgYNum) {
      goalBoxY = Math.min(padT + plotH - 15, goalYNum + 3);
    }
    var goalBoxX = width - padR - goalBoxW - 2;
    parts.push('<line x1="' + padL + '" y1="' + goalYNum.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + goalYNum.toFixed(1) + '" stroke="#B47812" stroke-width="1.8" stroke-dasharray="6,4" />');
    parts.push('<rect x="' + goalBoxX.toFixed(1) + '" y="' + goalBoxY.toFixed(1) + '" width="' + goalBoxW.toFixed(1) + '" height="14" rx="3" fill="#FFFFFF" fill-opacity="0.92" />');
    parts.push('<text x="' + (width - padR - 7) + '" y="' + (goalBoxY + 10.5).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="600" fill="#B47812">' + escapeHtml(goalLabelText) + '</text>');
  }

  parts.push('</svg>');
  return parts.join('');
}

function _confidenceLabelSk(conf) {
  if (conf === 'high') return 'Vysoká spoľahlivosť';
  if (conf === 'medium') return 'Stredná spoľahlivosť';
  if (conf === 'low') return 'Nízka spoľahlivosť';
  return 'Nedostatok dát';
}

/**
 * Build ONE standalone offline HTML5 report document with inline SVG charts,
 * retention jump explanation cards, Gemini Notebook weekly table, and print CSS.
 * @param {Object} reportInput
 * @return {string}
 */
function buildReportHtml(reportInput) {
  var inp = reportInput || {};
  var rows = Array.isArray(inp.rows) ? inp.rows : [];
  var sets = Array.isArray(inp.sets) ? inp.sets : [];
  var rollingAvg = Array.isArray(inp.rollingAvg) ? inp.rollingAvg : computeRollingWeightAvg(rows, 7);
  var jumps = Array.isArray(inp.jumps) ? inp.jumps : detectRetentionJumps(rows, 0.4);
  var tdee = inp.tdee || estimateTdee(rows);
  var weeklyTable = Array.isArray(inp.weeklyTable) ? inp.weeklyTable : buildWeeklyTable(rows, sets);
  var setsSummary = inp.setsSummary || summarizeSets(sets);
  var summary = inp.summary || {};

  var clientLabel = inp.clientLabel ? String(inp.clientLabel) : (summary.clientLabel ? String(summary.clientLabel) : 'Klient');
  var periodDays = inp.periodDays || rows.length || 14;
  var fromDate = inp.fromDate || (rows.length > 0 ? _getRowDate(rows[0]) : '');
  var toDate = inp.toDate || (rows.length > 0 ? _getRowDate(rows[rows.length - 1]) : '');
  var generatedAt = inp.generatedAt || '';
  var goalSteps = typeof inp.goalSteps === 'number' && inp.goalSteps > 0 ? inp.goalSteps : 10000;
  var goalKcal = typeof inp.goalKcal === 'number' && inp.goalKcal > 0 ? inp.goalKcal : 2200;
  var plannedWorkouts = typeof inp.plannedWorkoutsPerWeek === 'number'
    ? inp.plannedWorkoutsPerWeek
    : (typeof summary.plannedWorkoutsPerWeek === 'number' ? summary.plannedWorkoutsPerWeek : null);

  var avgWeightVal = typeof summary.avgWeightKg === 'number' ? summary.avgWeightKg : null;
  var weightChangeVal = typeof summary.weightChangeKg === 'number' ? summary.weightChangeKg : tdee.weightChangeKg;
  var avgKcalVal = typeof summary.avgKcal === 'number' ? summary.avgKcal : tdee.avgKcal;
  var avgStepsVal = typeof summary.avgSteps === 'number' ? summary.avgSteps : null;
  var latestNavel = typeof summary.latestNavelCm === 'number' ? summary.latestNavelCm : null;
  var navelChange = typeof summary.navelChangeCm === 'number' ? summary.navelChangeCm : null;
  var verdictSentence = buildVerdictSentence(summary, tdee, jumps);

  var jumpCardsHtml = '';
  if (jumps.length === 0) {
    jumpCardsHtml = '<div class="empty-card">V sledovanom období nebol zaznamenaný žiadny denný skok hmotnosti nad +0,4 kg.</div>';
  } else {
    var jc = [];
    for (var j = 0; j < jumps.length; j++) {
      var jm = jumps[j];
      var badges = [];
      for (var c = 0; c < jm.codes.length; c++) {
        var code = jm.codes[c];
        var bc = RETENTION_CODE_COLORS[code] || '#B47812';
        badges.push('<span class="code-pill" style="background:' + escapeHtml(bc) + '">' + escapeHtml(code) + ' · ' + escapeHtml(RETENTION_CODE_SHORT[code] || code) + '</span>');
      }
      var explItems = [];
      for (var e = 0; e < jm.explanations.length; e++) {
        explItems.push('<li>' + escapeHtml(jm.explanations[e]) + '</li>');
      }
      jc.push(
        '<article class="jump-card">' +
          '<div class="jump-head">' +
            '<strong>' + escapeHtml(_fmtFullDateSk(jm.date)) + '</strong>' +
            '<span class="jump-delta">' + escapeHtml(_fmtSignedDecSk(jm.deltaKg, 1)) + ' kg</span>' +
          '</div>' +
          '<div class="jump-meta">' + escapeHtml(_fmtDecSk(jm.prevWeight, 1)) + ' kg (' + escapeHtml(_fmtShortDateSk(jm.prevDate)) + ') → ' + escapeHtml(_fmtDecSk(jm.weight, 1)) + ' kg</div>' +
          (badges.length > 0 ? '<div class="pill-row">' + badges.join('') + '</div>' : '') +
          '<ul class="jump-expl">' + explItems.join('') + '</ul>' +
        '</article>'
      );
    }
    jumpCardsHtml = '<div class="jump-grid">' + jc.join('') + '</div>';
  }

  var flagOrder = ['S', 'C', 'Z', 'A', 'M'];
  var weekRowsHtml = [];
  for (var w = 0; w < weeklyTable.length; w++) {
    var wk = weeklyTable[w];
    var flagChips = [];
    for (var fi = 0; fi < flagOrder.length; fi++) {
      var fk = flagOrder[fi];
      var fv = wk.flagCounts && wk.flagCounts[fk] ? wk.flagCounts[fk] : 0;
      if (fv > 0) {
        var fColor = RETENTION_CODE_COLORS[fk] || '#63635E';
        flagChips.push('<span class="flag-chip" style="background:' + escapeHtml(fColor) + '">' + escapeHtml(fk + ' ' + fv) + '</span>');
      }
    }
    var flagsHtml = flagChips.length > 0 ? '<div class="chip-row">' + flagChips.join('') + '</div>' : '—';
    var wkSets = typeof wk.workingSetsCount === 'number' && wk.workingSetsCount > 0 ? String(wk.workingSetsCount) : '—';
    var wkVol = typeof wk.workingVolumeLoadKg === 'number' && wk.workingVolumeLoadKg > 0 ? _fmtNumSk(wk.workingVolumeLoadKg) + ' kg' : '—';
    weekRowsHtml.push(
      '<tr>' +
        '<td>' + escapeHtml(wk.isoWeek) + '<br><span class="tbl-sub">' + escapeHtml(_fmtDateRangeSk(wk.fromDate, wk.toDate)) + '</span></td>' +
        '<td class="num">' + escapeHtml(wk.avgWeightKg !== null ? _fmtDecSk(wk.avgWeightKg, 1) + ' kg' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.weightDiffKg !== null ? _fmtSignedDecSk(wk.weightDiffKg, 2) + ' kg' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.avgSteps !== null ? _fmtNumSk(wk.avgSteps) : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.avgKcal !== null ? _fmtNumSk(wk.avgKcal) + ' kcal' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.avgProteinG !== null ? _fmtNumSk(wk.avgProteinG) + ' g' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(String(wk.trainingCount)) + '</td>' +
        '<td class="num">' + escapeHtml(wkSets) + '</td>' +
        '<td class="num">' + escapeHtml(wkVol) + '</td>' +
        '<td>' + flagsHtml + '</td>' +
        '<td class="num">' + escapeHtml(wk.latestNavelCm !== null ? _fmtDecSk(wk.latestNavelCm, 1) + ' cm' : '—') + '</td>' +
      '</tr>'
    );
  }

  var strengthSectionHtml = '';
  if (setsSummary.totalSetsCount === 0) {
    strengthSectionHtml =
      '<div class="empty-card">V tomto období nie sú v hárku Sets zaznamenané žiadne silové série.</div>';
  } else {
    var exRowsHtml = [];
    for (var exi = 0; exi < setsSummary.exercises.length; exi++) {
      var ex = setsSummary.exercises[exi];
      var topText = ex.topLoadKg !== null ? _fmtDecSk(ex.topLoadKg, 1) + ' kg × ' + ex.topReps : '—';
      var notesText = ex.notes && ex.notes.length > 0 ? '<br><span class="tbl-sub">' + escapeHtml(ex.notes.join(' · ')) + '</span>' : '';
      exRowsHtml.push(
        '<tr>' +
          '<td><strong>' + escapeHtml(ex.exerciseName) + '</strong>' + (ex.equipment ? '<br><span class="tbl-sub">' + escapeHtml(ex.equipment) + '</span>' : '') + notesText + '</td>' +
          '<td class="num">' + escapeHtml(String(ex.workingSetsCount)) + '</td>' +
          '<td class="num">' + escapeHtml(String(ex.totalSetsCount)) + '</td>' +
          '<td class="num">' + escapeHtml(_fmtNumSk(ex.workingVolumeLoadKg) + ' kg') + '</td>' +
          '<td class="num">' + escapeHtml(topText) + '</td>' +
        '</tr>'
      );
    }

    var sesItemsHtml = [];
    var sesLimit = Math.min(8, setsSummary.sessions.length);
    for (var sei = 0; sei < sesLimit; sei++) {
      var ses = setsSummary.sessions[sei];
      sesItemsHtml.push(
        '<li><strong>' + escapeHtml(_fmtFullDateSk(ses.dateKey)) + '</strong> · ' +
          escapeHtml(ses.workoutLabel || 'Silový tréning') + ' — ' +
          escapeHtml(String(ses.workingSetsCount)) + ' prac. sérií, ' +
          escapeHtml(_fmtNumSk(ses.workingVolumeLoadKg)) + ' kg objem' +
        '</li>'
      );
    }

    strengthSectionHtml =
      '<p class="section-note">Pracovný objem zahŕňa <strong>výhradne pracovné série (working)</strong> zo stĺpca <code>Sets.load_kg</code>; rozcvičky (warmup), backoff ani drop série sa do neho nezapočítavajú. <strong>Telesná váha (kg)</strong> pochádza oddelene z <code>Data.weight_kg</code>.</p>' +
      '<div class="verdict-grid strength-grid">' +
        '<div class="kpi">' +
          '<div class="kpi-label">Silové sedenia</div>' +
          '<div class="kpi-val">' + escapeHtml(String(setsSummary.strengthSessionsCount)) + '</div>' +
          '<div class="kpi-sub">' + escapeHtml(plannedWorkouts !== null ? 'Plán: ' + plannedWorkouts + ' / týždeň' : 'Zaznamenané v Sets') + '</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Pracovné série (working)</div>' +
          '<div class="kpi-val kpi-green">' + escapeHtml(String(setsSummary.workingSetsCount)) + '</div>' +
          '<div class="kpi-sub">Celkom sérií vrátane warmup: ' + escapeHtml(String(setsSummary.totalSetsCount)) + '</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Záťaž / objem (kg)</div>' +
          '<div class="kpi-val">' + escapeHtml(_fmtNumSk(setsSummary.workingVolumeLoadKg) + ' kg') + '</div>' +
          '<div class="kpi-sub">Σ(load_kg × reps), len working</div>' +
        '</div>' +
      '</div>' +
      '<div class="table-wrap" style="margin-top:12px">' +
        '<table>' +
          '<thead>' +
            '<tr>' +
              '<th>Cvik / vybavenie</th>' +
              '<th class="num">Prac. série</th>' +
              '<th class="num">Celkom</th>' +
              '<th class="num">Objem (kg)</th>' +
              '<th class="num">Max. záťaž (working)</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + exRowsHtml.join('') + '</tbody>' +
        '</table>' +
      '</div>' +
      (sesItemsHtml.length > 0 ? '<h3 class="sub-h">Posledné silové sedenia</h3><ul class="notes-list">' + sesItemsHtml.join('') + '</ul>' : '');
  }

  var workoutNotes = [];
  for (var wn = 0; wn < rows.length; wn++) {
    if (rows[wn] && rows[wn].workoutLabel) {
      workoutNotes.push('<li><strong>' + escapeHtml(_fmtShortDateSk(_getRowDate(rows[wn]))) + ':</strong> ' + escapeHtml(rows[wn].workoutLabel) + '</li>');
    }
  }

  var weightChartSvg = _buildWeightSvg(rows, rollingAvg, jumps);
  var stepsChartSvg = _buildBarSvg(rows, 'steps', goalSteps, '#63635E', 'Graf denných krokov oproti cieľu', _fmtNumSk);
  var kcalChartSvg = _buildBarSvg(rows, 'kcal', goalKcal, '#141413', 'Graf denného príjmu kalórií oproti cieľu', _fmtNumSk);

  var html =
    '<!DOCTYPE html>' +
    '<html lang="sk">' +
    '<head>' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Kroky &amp; Deň — Report (' + escapeHtml(String(periodDays)) + ' dní) — ' + escapeHtml(clientLabel) + '</title>' +
    '<style>' +
    '*,*::before,*::after{box-sizing:border-box}' +
    'body{margin:0;background:#F5F5F2;color:#141413;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.45;-webkit-font-smoothing:antialiased}' +
    '.page{max-width:880px;margin:0 auto;padding:24px 16px 40px}' +
    '.header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:18px;border-bottom:1px solid #DCDCD6;padding-bottom:14px}' +
    '.brand{font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#186A4B}' +
    'h1{margin:4px 0 0;font-size:24px;line-height:1.2;letter-spacing:-0.02em}' +
    '.meta{font-size:13px;color:#575752;text-align:right}' +
    'h2{margin:0 0 10px;font-size:16px;letter-spacing:-0.01em}' +
    '.sub-h{font-size:13px;margin:14px 0 4px}' +
    '.card{background:#FFFFFF;border:1px solid #E4E4DF;border-radius:14px;padding:16px;margin-bottom:16px;page-break-inside:avoid}' +
    '.verdict-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}' +
    '.verdict-note{margin:12px 0 0;padding:10px 12px;background:#F8FAF8;border-left:3px solid #186A4B;border-radius:8px;font-size:13px;color:#232320}' +
    '.section-note{margin:0 0 10px;font-size:12.5px;color:#575752}' +
    '.section-note code{background:#F1F1EC;padding:1px 4px;border-radius:4px;font-size:11.5px}' +
    '.kpi{background:#F5F5F2;border:1px solid #E4E4DF;border-radius:10px;padding:12px}' +
    '.kpi-label{font-size:11.5px;color:#575752;font-weight:600}' +
    '.kpi-val{font-size:20px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums}' +
    '.kpi-sub{font-size:11.5px;color:#575752;margin-top:3px}' +
    '.kpi-green{color:#186A4B}.kpi-amber{color:#B47812}.kpi-red{color:#B42318}' +
    '.chart-wrap svg{width:100%;height:auto;display:block}' +
    '.legend{display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;font-size:12px;color:#575752}' +
    '.legend-item{display:inline-flex;align-items:center;gap:5px}' +
    '.swatch{width:10px;height:10px;border-radius:999px;display:inline-block}' +
    '.jump-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}' +
    '.jump-card{background:#FBFBF9;border:1px solid #E4E4DF;border-left:4px solid #B47812;border-radius:10px;padding:12px;page-break-inside:avoid}' +
    '.jump-head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13.5px}' +
    '.jump-delta{font-weight:700;color:#B42318;font-variant-numeric:tabular-nums}' +
    '.jump-meta{font-size:12px;color:#575752;margin-top:3px}' +
    '.pill-row,.chip-row{display:flex;flex-wrap:wrap;gap:4px}' +
    '.pill-row{margin-top:8px}' +
    '.code-pill{color:#FFFFFF;font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px}' +
    '.flag-chip{color:#FFFFFF;font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:999px;white-space:nowrap}' +
    '.jump-expl{margin:8px 0 0;padding-left:18px;font-size:12px;color:#2E2E2B}' +
    '.jump-expl li+li{margin-top:2px}' +
    '.empty-chart,.empty-card{background:#F5F5F2;border:1px dashed #D0D0CA;border-radius:10px;padding:16px;font-size:13px;color:#575752;text-align:center}' +
    '.table-wrap{overflow-x:auto}' +
    'table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}' +
    'th,td{padding:8px 6px;border-bottom:1px solid #E4E4DF;text-align:left;vertical-align:top}' +
    'th{background:#F5F5F2;font-weight:700;color:#3A3A36;white-space:nowrap}' +
    'td.num,th.num{text-align:right;white-space:nowrap}' +
    '.tbl-sub{font-size:11px;color:#63635E}' +
    '.notes-list{margin:6px 0 0;padding-left:18px;font-size:12.5px;columns:2;column-gap:20px}' +
    '.footer{margin-top:18px;font-size:11.5px;color:#63635E;text-align:center}' +
    '@media (max-width:640px){.verdict-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.jump-grid{grid-template-columns:1fr}.meta{text-align:left}.notes-list{columns:1}}' +
    '@media print{body{background:#FFFFFF}.page{max-width:none;padding:0}.card{border-color:#CFCFC9;box-shadow:none;margin-bottom:12px;padding:12px}.kpi{background:#FFFFFF}}' +
    '</style>' +
    '</head>' +
    '<body>' +
    '<main class="page">' +

    '<header class="header">' +
      '<div>' +
        '<div class="brand">Kroky &amp; Deň · Osobný prehľad pokroku</div>' +
        '<h1>' + escapeHtml(clientLabel) + ' — Prehľad za ' + escapeHtml(String(periodDays)) + ' dní</h1>' +
      '</div>' +
      '<div class="meta">' +
        '<div>Obdobie: <strong>' + escapeHtml(fromDate) + '</strong> – <strong>' + escapeHtml(toDate) + '</strong></div>' +
        (generatedAt ? '<div>Vygenerované: ' + escapeHtml(generatedAt) + '</div>' : '') +
      '</div>' +
    '</header>' +

    '<section class="card">' +
      '<h2>Rýchly verdikt obdobia</h2>' +
      '<div class="verdict-grid">' +
        '<div class="kpi">' +
          '<div class="kpi-label">Telesná váha (priemer)</div>' +
          '<div class="kpi-val">' + escapeHtml(avgWeightVal !== null ? _fmtDecSk(avgWeightVal, 1) + ' kg' : '—') + '</div>' +
          '<div class="kpi-sub ' + (weightChangeVal !== null && weightChangeVal < 0 ? 'kpi-green' : (weightChangeVal !== null && weightChangeVal > 0.4 ? 'kpi-amber' : '')) + '">Zmena (7d vs 7d): ' + escapeHtml(weightChangeVal !== null ? _fmtSignedDecSk(weightChangeVal, 2) + ' kg' : '—') + '</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Odhadovaný TDEE</div>' +
          '<div class="kpi-val kpi-green">' + escapeHtml(tdee.estimatedTdeeKcal !== null ? _fmtNumSk(tdee.estimatedTdeeKcal) + ' kcal' : '—') + '</div>' +
          '<div class="kpi-sub">' + escapeHtml(_confidenceLabelSk(tdee.tdeeConfidence)) + '</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Priemerný príjem</div>' +
          '<div class="kpi-val">' + escapeHtml(avgKcalVal !== null ? _fmtNumSk(avgKcalVal) + ' kcal' : '—') + '</div>' +
          '<div class="kpi-sub">Zaznamenané dni: ' + escapeHtml(String(tdee.loggedKcalDays)) + ' · Cieľ: ' + escapeHtml(_fmtNumSk(goalKcal)) + '</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Priemerné kroky</div>' +
          '<div class="kpi-val">' + escapeHtml(avgStepsVal !== null ? _fmtNumSk(avgStepsVal) : '—') + '</div>' +
          '<div class="kpi-sub">Cieľ: ' + escapeHtml(_fmtNumSk(goalSteps)) + ' / deň</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Obvod pupka</div>' +
          '<div class="kpi-val">' + escapeHtml(latestNavel !== null ? _fmtDecSk(latestNavel, 1) + ' cm' : '—') + '</div>' +
          '<div class="kpi-sub">Zmena v období: ' + escapeHtml(navelChange !== null ? _fmtSignedDecSk(navelChange, 1) + ' cm' : '—') + '</div>' +
        '</div>' +
        '<div class="kpi">' +
          '<div class="kpi-label">Retenčné skoky (&gt; +0,4 kg)</div>' +
          '<div class="kpi-val ' + (jumps.length > 0 ? 'kpi-amber' : 'kpi-green') + '">' + escapeHtml(String(jumps.length)) + '</div>' +
          '<div class="kpi-sub">Zaznamenané váženia: ' + escapeHtml(String(tdee.loggedWeightDays)) + '</div>' +
        '</div>' +
      '</div>' +
      '<p class="verdict-note">' + escapeHtml(verdictSentence) + '</p>' +
    '</section>' +

    '<section class="card">' +
      '<h2>Telesná váha (kg) vs. 7-dňový kĺzavý priemer</h2>' +
      '<div class="chart-wrap">' + weightChartSvg + '</div>' +
      '<div class="legend">' +
        '<span class="legend-item"><span class="swatch" style="background:#141413"></span>Denná váha</span>' +
        '<span class="legend-item"><span class="swatch" style="background:#186A4B"></span>7-dňový priemer</span>' +
        '<span class="legend-item"><span class="swatch" style="background:#B47812"></span>Skok &gt; +0,4 kg</span>' +
        '<span class="legend-item"><strong>S</strong> Silový tréning</span>' +
        '<span class="legend-item"><strong>C</strong> Soľ/sacharidy</span>' +
        '<span class="legend-item"><strong>Z</strong> Slabý spánok</span>' +
        '<span class="legend-item"><strong>A</strong> Alkohol</span>' +
        '<span class="legend-item"><strong>M</strong> Cyklus</span>' +
      '</div>' +
    '</section>' +

    '<section class="card">' +
      '<h2>Vysvetlenie skokov na váhe (&gt; +0,4 kg)</h2>' +
      jumpCardsHtml +
    '</section>' +

    '<section class="card">' +
      '<h2>Silový tréning</h2>' +
      strengthSectionHtml +
    '</section>' +

    '<section class="card">' +
      '<h2>Denné kroky</h2>' +
      '<div class="chart-wrap">' + stepsChartSvg + '</div>' +
    '</section>' +

    '<section class="card">' +
      '<h2>Denný príjem kalórií (kcal)</h2>' +
      '<div class="chart-wrap">' + kcalChartSvg + '</div>' +
    '</section>' +

    '<section class="card">' +
      '<h2>Týždenný prehľad (zdroj pre Gemini Notebook Fitness Coach)</h2>' +
      '<div class="table-wrap">' +
        '<table>' +
          '<thead>' +
            '<tr>' +
              '<th>ISO týždeň</th>' +
              '<th class="num">Telesná váha</th>' +
              '<th class="num">Δ vs. predch.</th>' +
              '<th class="num">Priem. kroky</th>' +
              '<th class="num">Priem. kcal</th>' +
              '<th class="num">Bielkoviny</th>' +
              '<th class="num">Tréningy</th>' +
              '<th class="num">Prac. série</th>' +
              '<th class="num">Objem (kg)</th>' +
              '<th>Príznaky</th>' +
              '<th class="num">Pupok</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + weekRowsHtml.join('') + '</tbody>' +
        '</table>' +
      '</div>' +
      (workoutNotes.length > 0 ? '<h3 class="sub-h">Poznámky z tréningov</h3><ul class="notes-list">' + workoutNotes.join('') + '</ul>' : '') +
    '</section>' +

    '<footer class="footer">' +
      'Samostatný offline HTML report vygenerovaný šablónou Kroky &amp; Deň v10.0.0. Neobsahuje žiadne tokeny ani prístupové kľúče.' +
    '</footer>' +

    '</main>' +
    '</body>' +
    '</html>';

  return html;
}

// ---------------------------------------------------------------------------
// Apps Script Orchestration & Trigger Entry Point
// ---------------------------------------------------------------------------

/**
 * Generate a 14- or 30-day report with lookback window for accurate 7-day rolling averages.
 * Optionally saves to Google Drive; email sending is hard-disabled unless ENABLE_EMAIL_REPORT === true.
 * @param {{ days: number, saveToDrive?: boolean, sendEmail?: boolean, config?: Object }} options
 * @return {Object}
 */
function generateReportData(options) {
  var opts = options || {};
  var check = validateReportDays(opts.days);
  if (!check.ok) {
    var err = new Error(check.error);
    err.code = 'INVALID_RANGE';
    throw err;
  }

  var periodDays = check.days;
  var cfg = opts.config || loadAppConfig();
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var allRows = readRangeDayRows(periodDays + 6, todayKey, cfg);
  var rollingAll = computeRollingWeightAvg(allRows, 7);

  var offset = Math.max(0, allRows.length - periodDays);
  var rows = allRows.slice(offset);
  var rollingAvg = rollingAll.slice(offset);

  var fromDate = rows.length > 0 ? rows[0].key : todayKey;
  var toDate = rows.length > 0 ? rows[rows.length - 1].key : todayKey;
  var generatedAt = typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function'
    ? Utilities.formatDate(new Date(), cfg.timezone, 'yyyy-MM-dd HH:mm')
    : new Date().toISOString().slice(0, 16).replace('T', ' ');

  var sets = typeof readSetsInRange === 'function' ? readSetsInRange(fromDate, toDate, cfg) : [];
  var setsSummary = summarizeSets(sets);
  var jumps = detectRetentionJumps(rows, 0.4);
  var tdee = estimateTdee(rows);
  var weeklyTable = buildWeeklyTable(rows, sets);

  var weightSum = 0;
  var weightCount = 0;
  var stepsSum = 0;
  var stepsCount = 0;
  var firstNavel = null;
  var latestNavel = null;

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (typeof r.weight === 'number' && isFinite(r.weight)) {
      weightSum += r.weight;
      weightCount += 1;
    }
    if (typeof r.steps === 'number' && isFinite(r.steps) && r.steps > 0) {
      stepsSum += r.steps;
      stepsCount += 1;
    }
    if (typeof r.navelCm === 'number' && isFinite(r.navelCm)) {
      if (firstNavel === null) firstNavel = r.navelCm;
      latestNavel = r.navelCm;
    }
  }

  var plannedWorkoutsPerWeek = typeof cfg.plannedWorkoutsPerWeek === 'number' && isFinite(cfg.plannedWorkoutsPerWeek)
    ? cfg.plannedWorkoutsPerWeek
    : 3;

  var summary = {
    clientLabel: cfg.clientLabel || '',
    avgWeightKg: weightCount > 0 ? _roundTo(weightSum / weightCount, 2) : null,
    weightChangeKg: tdee.weightChangeKg,
    first7AvgWeightKg: tdee.first7AvgWeightKg,
    last7AvgWeightKg: tdee.last7AvgWeightKg,
    avgKcal: tdee.avgKcal,
    avgSteps: stepsCount > 0 ? Math.round(stepsSum / stepsCount) : null,
    estimatedTdeeKcal: tdee.estimatedTdeeKcal,
    tdeeConfidence: tdee.tdeeConfidence,
    loggedWeightDays: tdee.loggedWeightDays,
    loggedKcalDays: tdee.loggedKcalDays,
    retentionJumpCount: jumps.length,
    latestNavelCm: latestNavel,
    navelChangeCm: (firstNavel !== null && latestNavel !== null && firstNavel !== latestNavel)
      ? _roundTo(latestNavel - firstNavel, 1)
      : (latestNavel !== null ? 0 : null),
    strengthSessionsCount: setsSummary.strengthSessionsCount,
    workingSetsCount: setsSummary.workingSetsCount,
    workingVolumeLoadKg: setsSummary.workingVolumeLoadKg,
    plannedWorkoutsPerWeek: plannedWorkoutsPerWeek
  };

  var html = buildReportHtml({
    clientLabel: cfg.clientLabel || 'Klient',
    periodDays: periodDays,
    fromDate: fromDate,
    toDate: toDate,
    generatedAt: generatedAt,
    goalSteps: cfg.goalSteps,
    goalKcal: cfg.goalKcal,
    plannedWorkoutsPerWeek: plannedWorkoutsPerWeek,
    rows: rows,
    sets: sets,
    setsSummary: setsSummary,
    rollingAvg: rollingAvg,
    jumps: jumps,
    tdee: tdee,
    weeklyTable: weeklyTable,
    summary: summary
  });

  var rawFilename = 'kroky-den-report-' + periodDays + 'd-' + toDate + '.html';
  var filename = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '-');

  var driveFileUrl = null;
  if (opts.saveToDrive && cfg.reportFolderId && typeof DriveApp !== 'undefined') {
    try {
      var folder = DriveApp.getFolderById(cfg.reportFolderId);
      var blob = Utilities.newBlob(html, 'text/html', filename);
      var file = folder.createFile(blob);
      driveFileUrl = file.getUrl();
    } catch (driveErr) {
      console.error('Report Drive save failed:', driveErr && driveErr.name ? driveErr.name : 'Error');
      driveFileUrl = null;
    }
  }

  var emailSent = false;
  if (ENABLE_EMAIL_REPORT === true && opts.sendEmail && cfg.reportEmail && typeof MailApp !== 'undefined') {
    try {
      var subject = 'Kroky & Deň — Report (' + periodDays + ' dní) ' + toDate;
      var body = 'Priložený je samostatný offline HTML report pre obdobie ' + fromDate + ' – ' + toDate + '.' +
        (driveFileUrl ? '\nDrive kópia: ' + driveFileUrl : '');
      MailApp.sendEmail({
        to: cfg.reportEmail,
        subject: subject,
        body: body,
        attachments: [Utilities.newBlob(html, 'text/html', filename)]
      });
      emailSent = true;
    } catch (mailErr) {
      console.error('Report email send failed:', mailErr && mailErr.name ? mailErr.name : 'Error');
      emailSent = false;
    }
  }

  return {
    periodDays: periodDays,
    fromDate: fromDate,
    toDate: toDate,
    generatedAt: generatedAt,
    filename: filename,
    summary: summary,
    html: html,
    driveFileUrl: driveFileUrl,
    emailSent: emailSent
  };
}

/**
 * Time-driven trigger entry point for automated weekly 14-day report generation.
 * Respects ENABLE_EMAIL_REPORT hard safety switch.
 */
function generateWeeklyReport() {
  var cfg = loadAppConfig();
  return generateReportData({
    days: 14,
    saveToDrive: Boolean(cfg.reportFolderId),
    sendEmail: ENABLE_EMAIL_REPORT === true && Boolean(cfg.reportEmail),
    config: cfg
  });
}
