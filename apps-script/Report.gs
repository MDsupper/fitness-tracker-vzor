/**
 * Kroky & Deň v9.0.0 — Standalone Offline HTML Report Generator
 *
 * Pure helper functions are safe to evaluate in Node.js vm tests without Apps Script globals.
 * Generated HTML contains ZERO external dependencies, strict XSS escaping, inline SVGs,
 * print-friendly CSS (@media print), and zero secrets/tokens/URLs/IDs.
 */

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
 * @param {Array<Object>} rows
 * @return {Array<Object>}
 */
function buildWeeklyTable(rows) {
  var list = Array.isArray(rows) ? rows : [];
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
  var height = 270;
  var padL = 48;
  var padR = 18;
  var padT = 28;
  var padB = 34;
  var plotW = width - padL - padR;
  var plotH = height - padT - padB;

  var jumpByDate = {};
  for (var j = 0; j < jumps.length; j++) {
    jumpByDate[jumps[j].date] = jumps[j];
  }

  var vals = [];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i] && typeof rows[i].weight === 'number' && isFinite(rows[i].weight)) vals.push(rows[i].weight);
    if (typeof rollingAvg[i] === 'number' && isFinite(rollingAvg[i])) vals.push(rollingAvg[i]);
  }

  if (vals.length === 0) {
    return '<div class="empty-chart">V tomto období nie sú zaznamenané žiadne hodnoty hmotnosti.</div>';
  }

  var minV = Math.min.apply(null, vals);
  var maxV = Math.max.apply(null, vals);
  if (maxV - minV < 1.0) {
    minV -= 0.6;
    maxV += 0.6;
  } else {
    var margin = (maxV - minV) * 0.14;
    minV -= margin;
    maxV += margin;
  }
  minV = Math.floor(minV * 2) / 2;
  maxV = Math.ceil(maxV * 2) / 2;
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

  // Horizontal grid lines (4 intervals)
  for (var g = 0; g <= 4; g++) {
    var gv = minV + (spanV * g) / 4;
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

  // Dots + retention jump markers
  var labelStep = rows.length > 18 ? 4 : (rows.length > 10 ? 2 : 1);
  for (var d = 0; d < rows.length; d++) {
    var row = rows[d];
    var dk = _getRowDate(row);
    var cx = xAt(d);

    if (d % labelStep === 0 || d === rows.length - 1) {
      parts.push('<text x="' + cx.toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" font-size="10.5" fill="#63635E">' + escapeHtml(_fmtShortDateSk(dk)) + '</text>');
    }

    if (!row || typeof row.weight !== 'number' || !isFinite(row.weight)) continue;
    var cy = yAt(row.weight);
    var jump = jumpByDate[dk];
    var dotColor = jump ? '#B47812' : '#141413';
    var dotR = jump ? '4.5' : '3';
    parts.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + dotR + '" fill="' + dotColor + '" stroke="#FFFFFF" stroke-width="1.2" />');

    if (jump && jump.codes && jump.codes.length > 0) {
      var badgeCodes = jump.codes.slice(0, 3);
      for (var bc = 0; bc < badgeCodes.length; bc++) {
        var code = badgeCodes[bc];
        var by = Math.max(10, cy - 14 - bc * 14);
        var bColor = RETENTION_CODE_COLORS[code] || '#B47812';
        parts.push('<circle cx="' + cx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="6.2" fill="' + bColor + '" />');
        parts.push('<text x="' + cx.toFixed(1) + '" y="' + (by + 3.4).toFixed(1) + '" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFFFFF">' + escapeHtml(code) + '</text>');
      }
    }
  }

  parts.push('</svg>');
  return parts.join('');
}

function _buildBarSvg(rows, field, goal, barColor, ariaLabel, formatter) {
  var width = 760;
  var height = 210;
  var padL = 52;
  var padR = 16;
  var padT = 18;
  var padB = 34;
  var plotW = width - padL - padR;
  var plotH = height - padT - padB;

  var maxVal = typeof goal === 'number' && goal > 0 ? goal * 1.15 : 100;
  var hasAny = false;
  for (var i = 0; i < rows.length; i++) {
    var v = rows[i] && rows[i][field];
    if (typeof v === 'number' && isFinite(v) && v > 0) {
      hasAny = true;
      if (v > maxVal) maxVal = v * 1.08;
    }
  }

  if (!hasAny) {
    return '<div class="empty-chart">V tomto období nie sú zaznamenané žiadne dáta.</div>';
  }

  var stepW = plotW / Math.max(1, rows.length);
  var barW = Math.max(4, Math.min(28, stepW * 0.66));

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

  var labelStep = rows.length > 18 ? 4 : (rows.length > 10 ? 2 : 1);
  for (var d = 0; d < rows.length; d++) {
    var row = rows[d];
    var xCenter = padL + stepW * d + stepW / 2;
    var val = row && typeof row[field] === 'number' && isFinite(row[field]) ? row[field] : 0;
    if (val > 0) {
      var bh = Math.max(1, (val / maxVal) * plotH);
      var by = padT + plotH - bh;
      var fill = (typeof goal === 'number' && goal > 0 && field === 'steps' && val >= goal) ? '#186A4B' : barColor;
      parts.push('<rect x="' + (xCenter - barW / 2).toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + fill + '" />');
    }
    if (d % labelStep === 0 || d === rows.length - 1) {
      parts.push('<text x="' + xCenter.toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" font-size="10.5" fill="#63635E">' + escapeHtml(_fmtShortDateSk(_getRowDate(row))) + '</text>');
    }
  }

  if (typeof goal === 'number' && goal > 0 && goal <= maxVal) {
    var goalY = yAt(goal).toFixed(1);
    parts.push('<line x1="' + padL + '" y1="' + goalY + '" x2="' + (width - padR) + '" y2="' + goalY + '" stroke="#B47812" stroke-width="1.8" stroke-dasharray="6,4" />');
    parts.push('<text x="' + (width - padR - 2) + '" y="' + (parseFloat(goalY) - 5).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="600" fill="#B47812">Cieľ ' + escapeHtml(formatter(goal)) + '</text>');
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
  var rollingAvg = Array.isArray(inp.rollingAvg) ? inp.rollingAvg : computeRollingWeightAvg(rows, 7);
  var jumps = Array.isArray(inp.jumps) ? inp.jumps : detectRetentionJumps(rows, 0.4);
  var tdee = inp.tdee || estimateTdee(rows);
  var weeklyTable = Array.isArray(inp.weeklyTable) ? inp.weeklyTable : buildWeeklyTable(rows);
  var summary = inp.summary || {};

  var clientLabel = inp.clientLabel ? String(inp.clientLabel) : (summary.clientLabel ? String(summary.clientLabel) : 'Klient');
  var periodDays = inp.periodDays || rows.length || 14;
  var fromDate = inp.fromDate || (rows.length > 0 ? _getRowDate(rows[0]) : '');
  var toDate = inp.toDate || (rows.length > 0 ? _getRowDate(rows[rows.length - 1]) : '');
  var generatedAt = inp.generatedAt || '';
  var goalSteps = typeof inp.goalSteps === 'number' && inp.goalSteps > 0 ? inp.goalSteps : 10000;
  var goalKcal = typeof inp.goalKcal === 'number' && inp.goalKcal > 0 ? inp.goalKcal : 2200;

  var avgWeightVal = typeof summary.avgWeightKg === 'number' ? summary.avgWeightKg : null;
  var weightChangeVal = typeof summary.weightChangeKg === 'number' ? summary.weightChangeKg : tdee.weightChangeKg;
  var avgKcalVal = typeof summary.avgKcal === 'number' ? summary.avgKcal : tdee.avgKcal;
  var avgStepsVal = typeof summary.avgSteps === 'number' ? summary.avgSteps : null;
  var latestNavel = typeof summary.latestNavelCm === 'number' ? summary.latestNavelCm : null;
  var navelChange = typeof summary.navelChangeCm === 'number' ? summary.navelChangeCm : null;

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
            '<strong>' + escapeHtml(_fmtShortDateSk(jm.date)) + ' (' + escapeHtml(jm.date) + ')</strong>' +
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

  var weekRowsHtml = [];
  for (var w = 0; w < weeklyTable.length; w++) {
    var wk = weeklyTable[w];
    var flagsSummary =
      'S:' + wk.flagCounts.S +
      ' C:' + wk.flagCounts.C +
      ' Z:' + wk.flagCounts.Z +
      ' A:' + wk.flagCounts.A +
      (wk.flagCounts.M > 0 ? ' M:' + wk.flagCounts.M : '');
    weekRowsHtml.push(
      '<tr>' +
        '<td>' + escapeHtml(wk.isoWeek) + '<br><span class="tbl-sub">' + escapeHtml(_fmtShortDateSk(wk.fromDate)) + '–' + escapeHtml(_fmtShortDateSk(wk.toDate)) + '</span></td>' +
        '<td class="num">' + escapeHtml(wk.avgWeightKg !== null ? _fmtDecSk(wk.avgWeightKg, 1) + ' kg' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.weightDiffKg !== null ? _fmtSignedDecSk(wk.weightDiffKg, 2) + ' kg' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.avgSteps !== null ? _fmtNumSk(wk.avgSteps) : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.avgKcal !== null ? _fmtNumSk(wk.avgKcal) + ' kcal' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(wk.avgProteinG !== null ? _fmtNumSk(wk.avgProteinG) + ' g' : '—') + '</td>' +
        '<td class="num">' + escapeHtml(String(wk.trainingCount)) + '</td>' +
        '<td>' + escapeHtml(flagsSummary) + '</td>' +
        '<td class="num">' + escapeHtml(wk.latestNavelCm !== null ? _fmtDecSk(wk.latestNavelCm, 1) + ' cm' : '—') + '</td>' +
      '</tr>'
    );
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
    '.page{max-width:860px;margin:0 auto;padding:24px 16px 40px}' +
    '.header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:18px;border-bottom:1px solid #DCDCD6;padding-bottom:14px}' +
    '.brand{font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#186A4B}' +
    'h1{margin:4px 0 0;font-size:24px;line-height:1.2;letter-spacing:-0.02em}' +
    '.meta{font-size:13px;color:#575752;text-align:right}' +
    'h2{margin:0 0 10px;font-size:16px;letter-spacing:-0.01em}' +
    '.card{background:#FFFFFF;border:1px solid #E4E4DF;border-radius:14px;padding:16px;margin-bottom:16px;page-break-inside:avoid}' +
    '.verdict-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}' +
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
    '.pill-row{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}' +
    '.code-pill{color:#FFFFFF;font-size:11px;font-weight:700;padding:2px 7px;border-radius:999px}' +
    '.jump-expl{margin:8px 0 0;padding-left:18px;font-size:12px;color:#2E2E2B}' +
    '.jump-expl li+li{margin-top:2px}' +
    '.empty-chart,.empty-card{background:#F5F5F2;border:1px dashed #D0D0CA;border-radius:10px;padding:16px;font-size:13px;color:#575752;text-align:center}' +
    '.table-wrap{overflow-x:auto}' +
    'table{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}' +
    'th,td{padding:8px 7px;border-bottom:1px solid #E4E4DF;text-align:left;vertical-align:top}' +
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
        '<div class="brand">Kroky &amp; Deň · Offline Report v9</div>' +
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
          '<div class="kpi-label">Priemerná hmotnosť</div>' +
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
    '</section>' +

    '<section class="card">' +
      '<h2>Hmotnosť vs. 7-dňový kĺzavý priemer</h2>' +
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
              '<th class="num">Priem. váha</th>' +
              '<th class="num">Δ vs. predch.</th>' +
              '<th class="num">Priem. kroky</th>' +
              '<th class="num">Priem. kcal</th>' +
              '<th class="num">Bielkoviny</th>' +
              '<th class="num">Tréningy</th>' +
              '<th>Príznaky</th>' +
              '<th class="num">Pupok</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + weekRowsHtml.join('') + '</tbody>' +
        '</table>' +
      '</div>' +
      (workoutNotes.length > 0 ? '<h3 style="font-size:13px;margin:14px 0 4px">Poznámky z tréningov</h3><ul class="notes-list">' + workoutNotes.join('') + '</ul>' : '') +
    '</section>' +

    '<footer class="footer">' +
      'Samostatný offline HTML report vygenerovaný šablónou Kroky &amp; Deň v9.0.0. Neobsahuje žiadne tokeny ani prístupové kľúče.' +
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
 * Optionally saves to Google Drive and/or sends email using Config sheet settings.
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

  var jumps = detectRetentionJumps(rows, 0.4);
  var tdee = estimateTdee(rows);
  var weeklyTable = buildWeeklyTable(rows);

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
      : (latestNavel !== null ? 0 : null)
  };

  var html = buildReportHtml({
    clientLabel: cfg.clientLabel || 'Klient',
    periodDays: periodDays,
    fromDate: fromDate,
    toDate: toDate,
    generatedAt: generatedAt,
    goalSteps: cfg.goalSteps,
    goalKcal: cfg.goalKcal,
    rows: rows,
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
    } catch (_) {
      driveFileUrl = null;
    }
  }

  var emailSent = false;
  if (opts.sendEmail && cfg.reportEmail && typeof MailApp !== 'undefined') {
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
    } catch (_) {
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
 */
function generateWeeklyReport() {
  var cfg = loadAppConfig();
  return generateReportData({
    days: 14,
    saveToDrive: Boolean(cfg.reportFolderId),
    sendEmail: Boolean(cfg.reportEmail),
    config: cfg
  });
}
