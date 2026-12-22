/**
 * Kroky & Deň v9.0.0 — Header-based Google Apps Script API
 *
 * Deployment notes:
 * - Set `STEPS_API_TOKEN` (min. 32 chars) ONLY in Project Settings -> Script Properties.
 * - Never store tokens, /exec URLs, or Spreadsheet IDs in sheet cells or source code.
 * - All requests use POST with `Content-Type: text/plain;charset=utf-8` and JSON body.
 */

var API_VERSION = '9.0.0';
var DATA_SHEET_NAME = 'Data';
var CONFIG_SHEET_NAME = 'Config';
var TOKEN_PROPERTY_KEY = 'STEPS_API_TOKEN';
var MIN_TOKEN_LENGTH = 32;
var MAX_PAYLOAD_BYTES = 16384;
var LOCK_TIMEOUT_MS = 10000;
var WRITE_WINDOW_DAYS = 7;

var OP_ID_LIMIT = 300;
var OP_ID_CHUNK_PREFIX = 'STEPS_OP_IDS_';
var OP_ID_COUNT_KEY = 'STEPS_OP_IDS_COUNT';
var OP_ID_CHUNK_MAX_BYTES = 7500;

var DEFAULT_TIMEZONE = 'Europe/Bratislava';
var DEFAULT_GOAL_STEPS = 10000;
var DEFAULT_MAX_STEPS = 100000;
var DEFAULT_GOAL_KCAL = 2200;
var DEFAULT_GOAL_PROTEIN_G = 150;
var DEFAULT_SLEEP_MIN = 480;

var DEFAULT_ENABLED_MODULES = [
  'steps',
  'weight',
  'sleep',
  'training',
  'kcal',
  'retention_flags',
  'navel_cm'
];

var ALLOWED_MODULES = [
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

var ALLOWED_ACTIVITIES = [
  'Relax',
  'Silový trening',
  'Kardio'
];

var CORE_HEADERS = [
  'date',
  'steps',
  'weight_kg',
  'sleep_duration_min',
  'sleep_quality',
  'training_done',
  'activity_type',
  'workout_label',
  'kcal',
  'high_salt_carbs',
  'alcohol',
  'navel_cm'
];

var OPTIONAL_HEADERS = [
  'protein_g',
  'resting_hr_bpm',
  'menstruation'
];

var HEADER_ALIASES = {
  date: ['date', 'datum', 'dátum', 'day', 'date_key'],
  steps: ['steps', 'kroky', 'step_count'],
  weight_kg: ['weight_kg', 'weight', 'hmotnost', 'hmotnosť', 'vaha', 'váha'],
  sleep_duration_min: [
    'sleep_duration_min',
    'sleep_duration',
    'sleep_min',
    'spanok',
    'spánok',
    'dlzka_spanku',
    'dĺžka spánku'
  ],
  sleep_quality: ['sleep_quality', 'kvalita_spanku', 'kvalita spánku', 'kvalita'],
  training_done: ['training_done', 'training', 'trening', 'tréning'],
  activity_type: ['activity_type', 'activity', 'aktivita', 'typ_aktivity'],
  workout_label: ['workout_label', 'workout', 'trening_label', 'typ_treningu'],
  kcal: ['kcal', 'calories', 'kalorie', 'kalórie', 'prijem_kcal'],
  high_salt_carbs: ['high_salt_carbs', 'salt_carbs', 'sol_sacharidy', 'soľ/sacharidy'],
  alcohol: ['alcohol', 'alkohol'],
  navel_cm: ['navel_cm', 'waist_cm', 'obvod_pupka', 'pupok_cm'],
  protein_g: ['protein_g', 'protein', 'bielkoviny', 'bielkoviny_g'],
  resting_hr_bpm: ['resting_hr_bpm', 'resting_hr', 'hr', 'tep', 'pokojovy_tep', 'pokojový tep'],
  menstruation: ['menstruation', 'cycle', 'cyklus', 'menstruacia', 'menštruácia']
};

var CONFIG_KEYS = [
  'client_label',
  'timezone',
  'goal_steps',
  'max_steps',
  'goal_kcal',
  'goal_protein_g',
  'enabled_modules',
  'report_folder_id',
  'report_email'
];

var DAYS_SK = ['', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota', 'Nedeľa'];
var DAYS_SHORT_SK = ['', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

var _NORMALIZED_ALIAS_LOOKUP = (function buildAliasLookup() {
  var lookup = {};
  var canonicalKeys = Object.keys(HEADER_ALIASES);
  for (var i = 0; i < canonicalKeys.length; i++) {
    var canonical = canonicalKeys[i];
    var list = HEADER_ALIASES[canonical];
    for (var j = 0; j < list.length; j++) {
      lookup[normalizeHeaderKey(list[j])] = canonical;
    }
  }
  return lookup;
})();

// ---------------------------------------------------------------------------
// Pure helpers (safe to evaluate in Node.js vm without Apps Script globals)
// ---------------------------------------------------------------------------

/**
 * Normalize a header cell or alias for diacritic/case/separator-insensitive matching.
 * @param {*} raw
 * @return {string}
 */
function normalizeHeaderKey(raw) {
  if (raw === null || raw === undefined) return '';
  var s = String(raw).trim().toLowerCase();
  if (!s) return '';
  if (typeof s.normalize === 'function') {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  s = s.replace(/[\s\/\-]+/g, '_');
  s = s.replace(/[^a-z0-9_]+/g, '_');
  s = s.replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return s;
}

/**
 * Discover canonical column indices from row 1 of the Data sheet.
 * @param {Array<*>} headerRow
 * @return {{ map: Object<string, number>, unknownHeaders: Array<{ index: number, header: string }>, headers: Array<string> }}
 */
function resolveHeaderMap(headerRow) {
  var map = {};
  var unknownHeaders = [];
  var headers = [];
  var row = Array.isArray(headerRow) ? headerRow : [];

  for (var i = 0; i < row.length; i++) {
    var original = row[i] === null || row[i] === undefined ? '' : String(row[i]).trim();
    headers.push(original);
    if (!original) continue;
    var norm = normalizeHeaderKey(original);
    var canonical = _NORMALIZED_ALIAS_LOOKUP[norm] || null;
    if (canonical) {
      if (map[canonical] === undefined) {
        map[canonical] = i;
      }
    } else {
      unknownHeaders.push({ index: i, header: original });
    }
  }

  return {
    map: map,
    unknownHeaders: unknownHeaders,
    headers: headers
  };
}

/**
 * Compute UTF-8 byte length of a JS string without relying on Node Buffer.
 * @param {string} str
 * @return {number}
 */
function utf8ByteLength(str) {
  var s = String(str === null || str === undefined ? '' : str);
  var bytes = 0;
  for (var i = 0; i < s.length; i++) {
    var code = s.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      var next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Constant-time string comparison to reduce timing side-channel leakage on tokens.
 * @param {*} a
 * @param {*} b
 * @return {boolean}
 */
function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  var lenA = a.length;
  var lenB = b.length;
  var maxLen = Math.max(lenA, lenB);
  var diff = lenA ^ lenB;
  for (var i = 0; i < maxLen; i++) {
    var ca = i < lenA ? a.charCodeAt(i) : 0;
    var cb = i < lenB ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * Sanitize user-provided text before storing it in Google Sheets to prevent formula injection.
 * @param {*} value
 * @param {number=} maxLen
 * @return {string}
 */
function sanitizeTextForSheet(value, maxLen) {
  if (value === null || value === undefined) return '';
  var limit = typeof maxLen === 'number' && maxLen > 0 ? Math.floor(maxLen) : 60;
  var raw = String(value);
  var startsDangerous = /^[=+\-@\t\r]/.test(raw);
  var cleaned = raw.replace(/[\x00-\x1F\x7F]+/g, ' ').trim();
  if (!cleaned) return '';
  if (startsDangerous || /^[=+\-@]/.test(cleaned)) {
    cleaned = "'" + cleaned;
  }
  if (cleaned.length > limit) {
    cleaned = cleaned.slice(0, limit).trim();
  }
  return cleaned;
}

/**
 * Convert integer minutes (0..1439) to "H:MM".
 * @param {*} mins
 * @return {string|null}
 */
function minutesToSleep(mins) {
  if (typeof mins !== 'number' || !isFinite(mins)) return null;
  var rounded = Math.round(mins);
  if (rounded < 0 || rounded > 1439) return null;
  var h = Math.floor(rounded / 60);
  var m = rounded % 60;
  return h + ':' + (m < 10 ? '0' + m : String(m));
}

/**
 * Parse sleep duration from integer minutes, "H:MM", Google Sheets Date (1899-12-30 epoch),
 * or fractional day numbers (0 < n < 1).
 * @param {*} raw
 * @param {string=} timezone
 * @return {{ minutes: number|null, text: string|null }}
 */
function parseSleepDuration(raw, timezone) {
  if (raw === null || raw === undefined || raw === '') {
    return { minutes: null, text: null };
  }

  if (Object.prototype.toString.call(raw) === '[object Date]') {
    if (isNaN(raw.getTime())) return { minutes: null, text: null };
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      try {
        var formatted = Utilities.formatDate(raw, timezone || DEFAULT_TIMEZONE, 'H:mm');
        var dm = formatted.match(/^(\d{1,2}):([0-5]\d)$/);
        if (dm) {
          var dMins = parseInt(dm[1], 10) * 60 + parseInt(dm[2], 10);
          if (dMins >= 0 && dMins <= 1439) {
            return { minutes: dMins, text: minutesToSleep(dMins) };
          }
        }
      } catch (_) {}
    }
    var hLocal = raw.getHours();
    var mLocal = raw.getMinutes();
    var totalLocal = hLocal * 60 + mLocal;
    if (totalLocal >= 0 && totalLocal <= 1439) {
      return { minutes: totalLocal, text: minutesToSleep(totalLocal) };
    }
    return { minutes: null, text: null };
  }

  if (typeof raw === 'number') {
    if (!isFinite(raw) || raw < 0) return { minutes: null, text: null };
    var numMins = raw > 0 && raw < 1 ? Math.round(raw * 1440) : Math.round(raw);
    if (raw >= 1 && Math.abs(raw - Math.round(raw)) > 1e-6) {
      return { minutes: null, text: null };
    }
    if (numMins < 0 || numMins > 1439) return { minutes: null, text: null };
    return { minutes: numMins, text: minutesToSleep(numMins) };
  }

  if (typeof raw === 'string') {
    var trimmed = raw.trim();
    if (!trimmed) return { minutes: null, text: null };
    if (trimmed.charAt(0) === "'") trimmed = trimmed.slice(1).trim();

    var hm = trimmed.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/);
    if (hm) {
      var hh = parseInt(hm[1], 10);
      var mm = parseInt(hm[2], 10);
      if (hh >= 0 && hh <= 23) {
        var hmMins = hh * 60 + mm;
        return { minutes: hmMins, text: minutesToSleep(hmMins) };
      }
      return { minutes: null, text: null };
    }

    var numText = trimmed.replace(',', '.');
    if (/^\d+(?:\.\d+)?$/.test(numText)) {
      var parsed = parseFloat(numText);
      return parseSleepDuration(parsed, timezone);
    }
  }

  return { minutes: null, text: null };
}

/**
 * Parse a numeric cell value supporting comma decimal separators and NBSP.
 * @param {*} raw
 * @return {number|null}
 */
function parseFlexibleNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return isFinite(raw) ? raw : null;
  var s = String(raw).trim().replace(/[\s\u00A0]+/g, '').replace(',', '.');
  if (!s) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  var n = parseFloat(s);
  return isFinite(n) ? n : null;
}

/**
 * Parse integer within [min, max], returning null if empty or invalid.
 * @param {*} raw
 * @param {number} min
 * @param {number} max
 * @return {number|null}
 */
function parseBoundedInt(raw, min, max) {
  var n = parseFlexibleNumber(raw);
  if (n === null) return null;
  var rounded = Math.round(n);
  if (Math.abs(n - rounded) > 1e-6) return null;
  if (rounded < min || rounded > max) return null;
  return rounded;
}

/**
 * Parse float within [min, max], rounded to 1 decimal place.
 * @param {*} raw
 * @param {number} min
 * @param {number} max
 * @return {number|null}
 */
function parseBoundedFloat1(raw, min, max) {
  var n = parseFlexibleNumber(raw);
  if (n === null) return null;
  var rounded = Math.round(n * 10) / 10;
  if (rounded < min || rounded > max) return null;
  return rounded;
}

/**
 * Normalize sheet/JSON boolean values safely.
 * @param {*} raw
 * @return {boolean}
 */
function parseBooleanValue(raw) {
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0 || raw === null || raw === undefined || raw === '') return false;
  var s = normalizeHeaderKey(raw);
  if (s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'ano' || s === 'x' || s === 'on') {
    return true;
  }
  return false;
}

/**
 * Strict boolean check for API input validation.
 * @param {*} raw
 * @return {{ ok: boolean, value: boolean }}
 */
function parseStrictBoolean(raw) {
  if (typeof raw === 'boolean') return { ok: true, value: raw };
  if (raw === 1 || raw === 0) return { ok: true, value: raw === 1 };
  if (typeof raw === 'string') {
    var s = normalizeHeaderKey(raw);
    if (s === 'true' || s === '1' || s === 'yes' || s === 'ano') return { ok: true, value: true };
    if (s === 'false' || s === '0' || s === 'no' || s === 'nie' || s === '') return { ok: true, value: false };
  }
  return { ok: false, value: false };
}

/**
 * Normalize activity_type to one of ALLOWED_ACTIVITIES or null.
 * @param {*} raw
 * @return {string|null}
 */
function normalizeActivity(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  var s = normalizeHeaderKey(raw);
  if (!s) return null;
  if (s === 'relax' || s === 'oddych' || s === 'rest') return 'Relax';
  if (s === 'silovy_trening' || s === 'silovy' || s === 'strength' || s === 'strength_training' || s === 'posilka') {
    return 'Silový trening';
  }
  if (s === 'kardio' || s === 'cardio') return 'Kardio';
  return null;
}

/**
 * Validate and normalize enabled_modules from CSV string or array.
 * @param {*} raw
 * @return {Array<string>}
 */
function validateEnabledModules(raw) {
  if (raw === null || raw === undefined) return DEFAULT_ENABLED_MODULES.slice();
  var list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    var trimmed = raw.trim();
    if (!trimmed) return DEFAULT_ENABLED_MODULES.slice();
    list = trimmed.split(',');
  } else {
    return DEFAULT_ENABLED_MODULES.slice();
  }

  var allowedSet = {};
  for (var i = 0; i < ALLOWED_MODULES.length; i++) {
    allowedSet[ALLOWED_MODULES[i]] = true;
  }

  var seen = {};
  var result = [];
  for (var j = 0; j < list.length; j++) {
    var id = normalizeHeaderKey(list[j]);
    if (id && allowedSet[id] && !seen[id]) {
      seen[id] = true;
      result.push(id);
    }
  }

  return result.length > 0 ? result : DEFAULT_ENABLED_MODULES.slice();
}

/**
 * Check if string is a valid YYYY-MM-DD calendar date.
 * @param {*} key
 * @return {boolean}
 */
function isValidDateKey(key) {
  if (typeof key !== 'string') return false;
  var m = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  var y = parseInt(m[1], 10);
  var mo = parseInt(m[2], 10);
  var d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  var dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/**
 * Parse a Sheet date cell or string into YYYY-MM-DD.
 * @param {*} raw
 * @param {string=} timezone
 * @return {string|null}
 */
function parseDateKey(raw, timezone) {
  if (raw === null || raw === undefined || raw === '') return null;
  var tz = timezone || DEFAULT_TIMEZONE;

  if (Object.prototype.toString.call(raw) === '[object Date]') {
    if (isNaN(raw.getTime())) return null;
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      try {
        var f = Utilities.formatDate(raw, tz, 'yyyy-MM-dd');
        if (isValidDateKey(f)) return f;
      } catch (_) {}
    }
    var y = raw.getFullYear();
    var mo = raw.getMonth() + 1;
    var d = raw.getDate();
    var key = y + '-' + (mo < 10 ? '0' + mo : mo) + '-' + (d < 10 ? '0' + d : d);
    return isValidDateKey(key) ? key : null;
  }

  var s = String(raw).trim();
  if (s.charAt(0) === "'") s = s.slice(1).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return isValidDateKey(s) ? s : null;
  }
  var isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix && isValidDateKey(isoPrefix[1])) {
    return isoPrefix[1];
  }
  var sk = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  if (sk) {
    var skKey =
      sk[3] +
      '-' +
      (sk[2].length === 1 ? '0' + sk[2] : sk[2]) +
      '-' +
      (sk[1].length === 1 ? '0' + sk[1] : sk[1]);
    return isValidDateKey(skKey) ? skKey : null;
  }
  return null;
}

/**
 * Shift a YYYY-MM-DD key by offsetDays using UTC noon to avoid DST edge cases.
 * @param {string} dateKey
 * @param {number} offsetDays
 * @return {string}
 */
function shiftDateKey(dateKey, offsetDays) {
  var p = dateKey.split('-').map(Number);
  var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2] + offsetDays, 12, 0, 0));
  var y = dt.getUTCFullYear();
  var m = dt.getUTCMonth() + 1;
  var d = dt.getUTCDate();
  return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
}

/**
 * Return ISO weekday (1 = Monday .. 7 = Sunday).
 * @param {string} dateKey
 * @return {number}
 */
function getIsoWeekday(dateKey) {
  var p = dateKey.split('-').map(Number);
  var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
  var wd = dt.getUTCDay();
  return wd === 0 ? 7 : wd;
}

function formatDisplayDate(dateKey) {
  var p = dateKey.split('-').map(Number);
  return DAYS_SK[getIsoWeekday(dateKey)] + ', ' + p[2] + '. ' + p[1] + '. ' + p[0];
}

function formatShortDate(dateKey) {
  var p = dateKey.split('-').map(Number);
  return p[2] + '. ' + p[1] + '.';
}

function isDateInAllowedWindow(dateKey, todayKey) {
  if (!isValidDateKey(dateKey) || !isValidDateKey(todayKey)) return false;
  var minKey = shiftDateKey(todayKey, -(WRITE_WINDOW_DAYS - 1));
  return dateKey >= minKey && dateKey <= todayKey;
}

function getTodayKeyForTz(timezone) {
  var tz = timezone || DEFAULT_TIMEZONE;
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
    return Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch (_) {
    var d = new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }
}

/**
 * Build canonical DayObject returned by API actions.
 * @param {string} dateKey
 * @param {string} todayKey
 * @param {Object=} fields
 * @param {number|null=} rowNumber
 * @param {boolean=} exists
 * @return {Object}
 */
function buildDayObject(dateKey, todayKey, fields, rowNumber, exists) {
  var p = dateKey.split('-').map(Number);
  var f = fields || {};
  var sleepMin = typeof f.sleepDurationMin === 'number' && isFinite(f.sleepDurationMin)
    ? Math.round(f.sleepDurationMin)
    : null;
  var sleepText = sleepMin !== null ? minutesToSleep(sleepMin) : null;

  return {
    key: dateKey,
    label: formatDisplayDate(dateKey),
    shortDate: formatShortDate(dateKey),
    dayNum: p[2],
    dayShort: DAYS_SHORT_SK[getIsoWeekday(dateKey)],
    isToday: dateKey === todayKey,
    isYesterday: dateKey === shiftDateKey(todayKey, -1),
    row: typeof rowNumber === 'number' ? rowNumber : null,
    exists: Boolean(exists),
    steps: typeof f.steps === 'number' && isFinite(f.steps) ? Math.round(f.steps) : 0,
    weight: typeof f.weight === 'number' && isFinite(f.weight) ? f.weight : null,
    sleepDuration: sleepText,
    sleepDurationMin: sleepMin,
    sleepQuality: typeof f.sleepQuality === 'number' && isFinite(f.sleepQuality) ? f.sleepQuality : null,
    restingHr: typeof f.restingHr === 'number' && isFinite(f.restingHr) ? f.restingHr : null,
    training: Boolean(f.training),
    activity: f.activity || null,
    workoutLabel: f.workoutLabel || null,
    kcal: typeof f.kcal === 'number' && isFinite(f.kcal) ? f.kcal : null,
    proteinG: typeof f.proteinG === 'number' && isFinite(f.proteinG) ? f.proteinG : null,
    navelCm: typeof f.navelCm === 'number' && isFinite(f.navelCm) ? f.navelCm : null,
    highSaltCarbs: Boolean(f.highSaltCarbs),
    alcohol: Boolean(f.alcohol),
    menstruation: Boolean(f.menstruation)
  };
}

/**
 * Split an array of strings into JSON array chunks each strictly under maxBytes UTF-8 bytes.
 * @param {Array<string>} items
 * @param {number=} maxBytes
 * @return {Array<string>}
 */
function chunkArrayByJsonBytes(items, maxBytes) {
  var limit = typeof maxBytes === 'number' && maxBytes > 64 ? maxBytes : OP_ID_CHUNK_MAX_BYTES;
  var arr = Array.isArray(items) ? items : [];
  var chunks = [];
  var current = [];

  for (var i = 0; i < arr.length; i++) {
    var item = String(arr[i]);
    current.push(item);
    var json = JSON.stringify(current);
    if (utf8ByteLength(json) >= limit) {
      current.pop();
      if (current.length > 0) {
        chunks.push(JSON.stringify(current));
        current = [item];
      } else {
        chunks.push(JSON.stringify([item]));
        current = [];
      }
    }
  }
  if (current.length > 0) {
    chunks.push(JSON.stringify(current));
  }
  return chunks;
}

/**
 * Normalize and validate a partial `setDay` patch accepting camelCase or snake_case keys.
 * Only fields explicitly present in `input` are included in `patch`.
 * @param {*} input
 * @param {number=} maxSteps
 * @return {{ ok: boolean, code?: string, error?: string, patch?: Object }}
 */
function validateDayPatch(input, maxSteps) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, code: 'INVALID_DAY', error: 'Neplatný objekt dňa.' };
  }

  var stepCap = typeof maxSteps === 'number' && maxSteps > 0 ? Math.round(maxSteps) : DEFAULT_MAX_STEPS;
  var patch = {};
  var hasOwn = Object.prototype.hasOwnProperty;

  if (hasOwn.call(input, 'steps')) {
    var st = parseBoundedInt(input.steps, 0, stepCap);
    if (st === null) {
      return { ok: false, code: 'INVALID_STEPS', error: 'Kroky musia byť celé číslo 0–' + stepCap + '.' };
    }
    patch.steps = st;
  }

  var weightKey = hasOwn.call(input, 'weight') ? 'weight' : (hasOwn.call(input, 'weight_kg') ? 'weight_kg' : null);
  if (weightKey) {
    var wRaw = input[weightKey];
    if (wRaw === null || wRaw === '') {
      patch.weight = null;
    } else {
      var w = parseBoundedFloat1(wRaw, 30.0, 250.0);
      if (w === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Hmotnosť musí byť v rozsahu 30,0–250,0 kg.' };
      }
      patch.weight = w;
    }
  }

  var hasSleepMin = hasOwn.call(input, 'sleepDurationMin') || hasOwn.call(input, 'sleep_duration_min');
  var hasSleepStr = hasOwn.call(input, 'sleepDuration') || hasOwn.call(input, 'sleep_duration');
  if (hasSleepMin || hasSleepStr) {
    var sMinRaw = hasOwn.call(input, 'sleepDurationMin')
      ? input.sleepDurationMin
      : (hasOwn.call(input, 'sleep_duration_min') ? input.sleep_duration_min : undefined);
    var sStrRaw = hasOwn.call(input, 'sleepDuration')
      ? input.sleepDuration
      : (hasOwn.call(input, 'sleep_duration') ? input.sleep_duration : undefined);

    if ((hasSleepMin && (sMinRaw === null || sMinRaw === '')) && (!hasSleepStr || sStrRaw === null || sStrRaw === '')) {
      patch.sleepDurationMin = null;
      patch.sleepDuration = null;
    } else if (!hasSleepMin && hasSleepStr && (sStrRaw === null || sStrRaw === '')) {
      patch.sleepDurationMin = null;
      patch.sleepDuration = null;
    } else {
      var parsedFromMin = hasSleepMin && sMinRaw !== null && sMinRaw !== ''
        ? parseSleepDuration(sMinRaw)
        : null;
      var parsedFromStr = hasSleepStr && sStrRaw !== null && sStrRaw !== ''
        ? parseSleepDuration(sStrRaw)
        : null;

      if (hasSleepMin && sMinRaw !== null && sMinRaw !== '' && (!parsedFromMin || parsedFromMin.minutes === null)) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Dĺžka spánku musí byť 0–1439 min.' };
      }
      if (hasSleepStr && sStrRaw !== null && sStrRaw !== '' && (!parsedFromStr || parsedFromStr.minutes === null)) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Dĺžka spánku musí byť vo formáte H:MM (0:00–23:59).' };
      }
      var finalSleep = parsedFromMin && parsedFromMin.minutes !== null ? parsedFromMin : parsedFromStr;
      if (finalSleep && finalSleep.minutes !== null) {
        patch.sleepDurationMin = finalSleep.minutes;
        patch.sleepDuration = finalSleep.text;
      } else {
        patch.sleepDurationMin = null;
        patch.sleepDuration = null;
      }
    }
  }

  var sqKey = hasOwn.call(input, 'sleepQuality') ? 'sleepQuality' : (hasOwn.call(input, 'sleep_quality') ? 'sleep_quality' : null);
  if (sqKey) {
    var sqRaw = input[sqKey];
    if (sqRaw === null || sqRaw === '') {
      patch.sleepQuality = null;
    } else {
      var sq = parseBoundedInt(sqRaw, 1, 5);
      if (sq === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Kvalita spánku musí byť 1–5.' };
      }
      patch.sleepQuality = sq;
    }
  }

  var hrKey = hasOwn.call(input, 'restingHr') ? 'restingHr' : (hasOwn.call(input, 'resting_hr_bpm') ? 'resting_hr_bpm' : (hasOwn.call(input, 'resting_hr') ? 'resting_hr' : null));
  if (hrKey) {
    var hrRaw = input[hrKey];
    if (hrRaw === null || hrRaw === '') {
      patch.restingHr = null;
    } else {
      var hr = parseBoundedInt(hrRaw, 30, 160);
      if (hr === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Pokojový tep musí byť 30–160 bpm.' };
      }
      patch.restingHr = hr;
    }
  }

  var trKey = hasOwn.call(input, 'training') ? 'training' : (hasOwn.call(input, 'training_done') ? 'training_done' : null);
  if (trKey) {
    var trRes = parseStrictBoolean(input[trKey]);
    if (!trRes.ok) {
      return { ok: false, code: 'INVALID_DAY', error: 'Pole tréning musí byť boolean.' };
    }
    patch.training = trRes.value;
  }

  var actKey = hasOwn.call(input, 'activity') ? 'activity' : (hasOwn.call(input, 'activity_type') ? 'activity_type' : null);
  if (actKey) {
    var actRaw = input[actKey];
    if (actRaw === null || actRaw === '') {
      patch.activity = null;
    } else {
      var act = normalizeActivity(actRaw);
      if (!act) {
        return { ok: false, code: 'INVALID_DAY', error: 'Neplatný typ aktivity.' };
      }
      patch.activity = act;
    }
    if (!trKey) {
      patch.training = patch.activity === 'Silový trening';
    }
  }

  var wlKey = hasOwn.call(input, 'workoutLabel') ? 'workoutLabel' : (hasOwn.call(input, 'workout_label') ? 'workout_label' : null);
  if (wlKey) {
    var wlRaw = input[wlKey];
    if (wlRaw === null || wlRaw === '') {
      patch.workoutLabel = null;
    } else {
      var wl = sanitizeTextForSheet(wlRaw, 60);
      patch.workoutLabel = wl || null;
    }
  }

  if (hasOwn.call(input, 'kcal')) {
    var kcRaw = input.kcal;
    if (kcRaw === null || kcRaw === '') {
      patch.kcal = null;
    } else {
      var kc = parseBoundedInt(kcRaw, 0, 12000);
      if (kc === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Kalórie musia byť v rozsahu 0–12000 kcal.' };
      }
      patch.kcal = kc;
    }
  }

  var prKey = hasOwn.call(input, 'proteinG') ? 'proteinG' : (hasOwn.call(input, 'protein_g') ? 'protein_g' : null);
  if (prKey) {
    var prRaw = input[prKey];
    if (prRaw === null || prRaw === '') {
      patch.proteinG = null;
    } else {
      var pr = parseBoundedInt(prRaw, 0, 500);
      if (pr === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Bielkoviny musia byť v rozsahu 0–500 g.' };
      }
      patch.proteinG = pr;
    }
  }

  var nvKey = hasOwn.call(input, 'navelCm') ? 'navelCm' : (hasOwn.call(input, 'navel_cm') ? 'navel_cm' : null);
  if (nvKey) {
    var nvRaw = input[nvKey];
    if (nvRaw === null || nvRaw === '') {
      patch.navelCm = null;
    } else {
      var nv = parseBoundedFloat1(nvRaw, 40.0, 200.0);
      if (nv === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Obvod pupka musí byť v rozsahu 40,0–200,0 cm.' };
      }
      patch.navelCm = nv;
    }
  }

  var hsKey = hasOwn.call(input, 'highSaltCarbs') ? 'highSaltCarbs' : (hasOwn.call(input, 'high_salt_carbs') ? 'high_salt_carbs' : null);
  if (hsKey) {
    var hsRes = parseStrictBoolean(input[hsKey]);
    if (!hsRes.ok) {
      return { ok: false, code: 'INVALID_DAY', error: 'Pole soľ/sacharidy musí byť boolean.' };
    }
    patch.highSaltCarbs = hsRes.value;
  }

  if (hasOwn.call(input, 'alcohol')) {
    var alRes = parseStrictBoolean(input.alcohol);
    if (!alRes.ok) {
      return { ok: false, code: 'INVALID_DAY', error: 'Pole alkohol musí byť boolean.' };
    }
    patch.alcohol = alRes.value;
  }

  if (hasOwn.call(input, 'menstruation')) {
    var mnRes = parseStrictBoolean(input.menstruation);
    if (!mnRes.ok) {
      return { ok: false, code: 'INVALID_DAY', error: 'Pole cyklus musí byť boolean.' };
    }
    patch.menstruation = mnRes.value;
  }

  return { ok: true, patch: patch };
}

/**
 * Validate a requested report period strictly (14 or 30 days).
 * @param {*} raw
 * @return {{ ok: boolean, days?: number, code?: string, error?: string }}
 */
function validateReportDays(raw) {
  if (raw === 14 || raw === 30) {
    return { ok: true, days: raw };
  }
  return {
    ok: false,
    code: 'INVALID_RANGE',
    error: 'Povolený rozsah reportu je iba 14 alebo 30 dní.'
  };
}

/**
 * Parse one Data sheet row using a resolved header map into normalized field values.
 * @param {Array<*>} rowValues
 * @param {Object<string, number>} colMap
 * @param {string=} timezone
 * @return {{ dateKey: string|null, fields: Object }}
 */
function parseSheetRow(rowValues, colMap, timezone) {
  function cell(canonical) {
    var idx = colMap[canonical];
    if (idx === undefined || idx < 0 || idx >= rowValues.length) return '';
    return rowValues[idx];
  }

  var dateKey = parseDateKey(cell('date'), timezone);
  var sleepParsed = parseSleepDuration(cell('sleep_duration_min'), timezone);
  var activity = normalizeActivity(cell('activity_type'));
  var trainingRaw = cell('training_done');
  var training = trainingRaw === '' || trainingRaw === null || trainingRaw === undefined
    ? (activity === 'Silový trening')
    : parseBooleanValue(trainingRaw);

  var wlRaw = cell('workout_label');
  var workoutLabel = wlRaw === '' || wlRaw === null || wlRaw === undefined
    ? null
    : sanitizeTextForSheet(wlRaw, 60) || null;

  var stepsVal = parseBoundedInt(cell('steps'), 0, 500000);
  var fields = {
    steps: stepsVal === null ? 0 : stepsVal,
    weight: parseBoundedFloat1(cell('weight_kg'), 30.0, 250.0),
    sleepDurationMin: sleepParsed.minutes,
    sleepDuration: sleepParsed.text,
    sleepQuality: parseBoundedInt(cell('sleep_quality'), 1, 5),
    restingHr: parseBoundedInt(cell('resting_hr_bpm'), 30, 160),
    training: training,
    activity: activity,
    workoutLabel: workoutLabel,
    kcal: parseBoundedInt(cell('kcal'), 0, 12000),
    proteinG: parseBoundedInt(cell('protein_g'), 0, 500),
    navelCm: parseBoundedFloat1(cell('navel_cm'), 40.0, 200.0),
    highSaltCarbs: parseBooleanValue(cell('high_salt_carbs')),
    alcohol: parseBooleanValue(cell('alcohol')),
    menstruation: parseBooleanValue(cell('menstruation'))
  };

  return { dateKey: dateKey, fields: fields };
}

/**
 * Validate opId format safely (alphanumeric/underscore/hyphen, max 64 chars).
 * @param {*} raw
 * @return {string|null}
 */
function normalizeOpId(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  var s = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(s)) return null;
  return s;
}

// ---------------------------------------------------------------------------
// Apps Script runtime helpers (SpreadsheetApp, PropertiesService, LockService)
// ---------------------------------------------------------------------------

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function okResponse(data) {
  return jsonResponse({ ok: true, data: data });
}

function errResponse(code, error) {
  return jsonResponse({ ok: false, code: String(code || 'INTERNAL_ERROR'), error: String(error || 'Chyba servera.') });
}

function getSpreadsheet() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getScriptProps() {
  return PropertiesService.getScriptProperties();
}

function ensureDataSheet(ss) {
  var sheet = ss.getSheetByName(DATA_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(DATA_SHEET_NAME);
    sheet.getRange(1, 1, 1, CORE_HEADERS.length).setValues([CORE_HEADERS]);
    return sheet;
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, CORE_HEADERS.length).setValues([CORE_HEADERS]);
  }
  return sheet;
}

function loadAppConfig() {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  var rawMap = {};

  if (sheet && sheet.getLastRow() > 0 && sheet.getLastColumn() > 0) {
    var vals = sheet.getRange(1, 1, sheet.getLastRow(), Math.min(2, sheet.getLastColumn())).getValues();
    for (var i = 0; i < vals.length; i++) {
      var kRaw = vals[i][0];
      if (kRaw === null || kRaw === undefined || kRaw === '') continue;
      var k = normalizeHeaderKey(kRaw);
      if (i === 0 && (k === 'key' || k === 'kluc' || k === 'parameter')) continue;
      var v = vals[i].length > 1 ? vals[i][1] : '';
      if (k && CONFIG_KEYS.indexOf(k) !== -1) {
        rawMap[k] = v;
      }
    }
  }

  // ScriptProperties override Config sheet keys (excluding token which is never read from Sheet).
  var props = getScriptProps();
  for (var j = 0; j < CONFIG_KEYS.length; j++) {
    var cfgKey = CONFIG_KEYS[j];
    var override = props.getProperty(cfgKey);
    if (override !== null && override !== undefined && String(override).trim() !== '') {
      rawMap[cfgKey] = override;
    }
  }

  var tzCandidate = rawMap.timezone ? String(rawMap.timezone).trim() : DEFAULT_TIMEZONE;
  var timezone = tzCandidate || DEFAULT_TIMEZONE;

  var goalSteps = parseBoundedInt(rawMap.goal_steps, 100, 100000);
  var maxSteps = parseBoundedInt(rawMap.max_steps, 1000, 500000);
  var goalKcal = parseBoundedInt(rawMap.goal_kcal, 500, 12000);
  var goalProteinG = parseBoundedInt(rawMap.goal_protein_g, 20, 500);

  var resolvedMaxSteps = maxSteps !== null ? maxSteps : DEFAULT_MAX_STEPS;
  var resolvedGoalSteps = goalSteps !== null ? Math.min(goalSteps, resolvedMaxSteps) : DEFAULT_GOAL_STEPS;

  var clientLabelRaw = rawMap.client_label ? sanitizeTextForSheet(rawMap.client_label, 60) : '';
  if (clientLabelRaw.charAt(0) === "'") {
    clientLabelRaw = clientLabelRaw.slice(1);
  }

  var reportFolderId = rawMap.report_folder_id ? String(rawMap.report_folder_id).trim() : '';
  if (reportFolderId && !/^[a-zA-Z0-9_-]{10,128}$/.test(reportFolderId)) {
    reportFolderId = '';
  }

  var reportEmail = rawMap.report_email ? String(rawMap.report_email).trim() : '';
  if (reportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reportEmail)) {
    reportEmail = '';
  }

  return {
    clientLabel: clientLabelRaw,
    timezone: timezone,
    goalSteps: resolvedGoalSteps,
    maxSteps: resolvedMaxSteps,
    goalKcal: goalKcal !== null ? goalKcal : DEFAULT_GOAL_KCAL,
    goalProteinG: goalProteinG !== null ? goalProteinG : DEFAULT_GOAL_PROTEIN_G,
    enabledModules: validateEnabledModules(rawMap.enabled_modules),
    reportFolderId: reportFolderId,
    reportEmail: reportEmail
  };
}

function loadOpIdHistory(props) {
  var all = [];
  var countRaw = props.getProperty(OP_ID_COUNT_KEY);
  var count = countRaw ? parseInt(countRaw, 10) : 0;
  if (!isFinite(count) || count < 0) count = 0;

  var i = 0;
  while (i < count || (count === 0 && i < 12)) {
    var chunkRaw = props.getProperty(OP_ID_CHUNK_PREFIX + i);
    if (chunkRaw === null || chunkRaw === undefined) {
      if (count === 0) break;
      i++;
      continue;
    }
    try {
      var parsed = JSON.parse(chunkRaw);
      if (Array.isArray(parsed)) {
        for (var j = 0; j < parsed.length; j++) {
          if (typeof parsed[j] === 'string' && parsed[j]) {
            all.push(parsed[j]);
          }
        }
      }
    } catch (_) {}
    i++;
  }

  // Deduplicate keeping newest occurrences at the tail.
  var seen = {};
  var dedupRev = [];
  for (var k = all.length - 1; k >= 0; k--) {
    var id = all[k];
    if (!seen[id]) {
      seen[id] = true;
      dedupRev.push(id);
    }
    if (dedupRev.length >= OP_ID_LIMIT) break;
  }
  dedupRev.reverse();
  return dedupRev;
}

function saveOpIdHistory(props, opIds) {
  var trimmed = Array.isArray(opIds) ? opIds.slice(-OP_ID_LIMIT) : [];
  var chunks = chunkArrayByJsonBytes(trimmed, OP_ID_CHUNK_MAX_BYTES);

  var oldCountRaw = props.getProperty(OP_ID_COUNT_KEY);
  var oldCount = oldCountRaw ? parseInt(oldCountRaw, 10) : 0;
  if (!isFinite(oldCount) || oldCount < 0) oldCount = 0;

  var updates = {};
  for (var i = 0; i < chunks.length; i++) {
    updates[OP_ID_CHUNK_PREFIX + i] = chunks[i];
  }
  updates[OP_ID_COUNT_KEY] = String(chunks.length);
  props.setProperties(updates, false);

  for (var r = chunks.length; r < Math.max(oldCount, chunks.length); r++) {
    props.deleteProperty(OP_ID_CHUNK_PREFIX + r);
  }
}

function readSheetContext(sheet, timezone) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    return {
      colMap: {},
      headerLength: 0,
      rowsByDate: {},
      orderedRows: [],
      lastRow: lastRow,
      lastCol: lastCol
    };
  }

  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var resolved = resolveHeaderMap(headerRow);
  var colMap = resolved.map;
  var rowsByDate = {};
  var orderedRows = [];

  if (lastRow >= 2 && colMap.date !== undefined) {
    var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (var i = 0; i < data.length; i++) {
      var parsed = parseSheetRow(data[i], colMap, timezone);
      if (!parsed.dateKey) continue;
      var entry = {
        dateKey: parsed.dateKey,
        rowNumber: i + 2,
        fields: parsed.fields
      };
      rowsByDate[parsed.dateKey] = entry;
      orderedRows.push(entry);
    }
  }

  orderedRows.sort(function(a, b) {
    return a.dateKey < b.dateKey ? -1 : (a.dateKey > b.dateKey ? 1 : 0);
  });

  return {
    colMap: colMap,
    headerLength: headerRow.length,
    rowsByDate: rowsByDate,
    orderedRows: orderedRows,
    lastRow: lastRow,
    lastCol: lastCol
  };
}

function computeDefaultsFromRows(orderedRows, todayKey) {
  var hasSleepDefault = false;
  var defaults = {
    weight: null,
    sleepDuration: minutesToSleep(DEFAULT_SLEEP_MIN),
    sleepDurationMin: DEFAULT_SLEEP_MIN,
    sleepQuality: null,
    restingHr: null,
    kcal: null,
    proteinG: null,
    navelCm: null,
    navelLastDate: null
  };

  for (var i = orderedRows.length - 1; i >= 0; i--) {
    var entry = orderedRows[i];
    if (entry.dateKey > todayKey) continue;
    var f = entry.fields;
    if (defaults.weight === null && f.weight !== null) defaults.weight = f.weight;
    if (!hasSleepDefault && f.sleepDurationMin !== null) {
      hasSleepDefault = true;
      defaults.sleepDurationMin = f.sleepDurationMin;
      defaults.sleepDuration = f.sleepDuration;
    }
    if (defaults.sleepQuality === null && f.sleepQuality !== null) defaults.sleepQuality = f.sleepQuality;
    if (defaults.restingHr === null && f.restingHr !== null) defaults.restingHr = f.restingHr;
    if (defaults.kcal === null && f.kcal !== null) defaults.kcal = f.kcal;
    if (defaults.proteinG === null && f.proteinG !== null) defaults.proteinG = f.proteinG;
    if (defaults.navelCm === null && f.navelCm !== null) {
      defaults.navelCm = f.navelCm;
      defaults.navelLastDate = entry.dateKey;
    }
  }

  return defaults;
}

function ensureColumnForWrite(sheet, ctx, canonicalName) {
  if (ctx.colMap[canonicalName] !== undefined) {
    return ctx.colMap[canonicalName];
  }
  var newColIndex = Math.max(ctx.lastCol, ctx.headerLength);
  sheet.getRange(1, newColIndex + 1).setValue(canonicalName);
  ctx.colMap[canonicalName] = newColIndex;
  ctx.headerLength = newColIndex + 1;
  ctx.lastCol = newColIndex + 1;
  return newColIndex;
}

function writeRowFields(sheet, ctx, dateKey, rowNumber, fieldsToWrite) {
  var fieldToCanonical = {
    steps: 'steps',
    weight: 'weight_kg',
    sleepDurationMin: 'sleep_duration_min',
    sleepQuality: 'sleep_quality',
    training: 'training_done',
    activity: 'activity_type',
    workoutLabel: 'workout_label',
    kcal: 'kcal',
    proteinG: 'protein_g',
    navelCm: 'navel_cm',
    highSaltCarbs: 'high_salt_carbs',
    alcohol: 'alcohol',
    menstruation: 'menstruation',
    restingHr: 'resting_hr_bpm'
  };

  var isNewRow = !rowNumber;
  var targetRow = isNewRow ? sheet.getLastRow() + 1 : rowNumber;

  if (isNewRow) {
    var dateCol = ensureColumnForWrite(sheet, ctx, 'date');
    var dateCell = sheet.getRange(targetRow, dateCol + 1);
    dateCell.setNumberFormat('@');
    dateCell.setValue("'" + dateKey);
  }

  var keys = Object.keys(fieldsToWrite);
  for (var i = 0; i < keys.length; i++) {
    var prop = keys[i];
    if (prop === 'sleepDuration') continue; // Canonical column stores integer minutes.
    var canonical = fieldToCanonical[prop];
    if (!canonical) continue;
    var colIdx = ensureColumnForWrite(sheet, ctx, canonical);
    var value = fieldsToWrite[prop];
    var cell = sheet.getRange(targetRow, colIdx + 1);
    if (value === null || value === undefined) {
      cell.setValue('');
    } else if (prop === 'workoutLabel') {
      cell.setNumberFormat('@');
      cell.setValue(sanitizeTextForSheet(value, 60));
    } else {
      cell.setValue(value);
    }
  }

  return targetRow;
}

/**
 * Shared reader used by Report.gs to fetch continuous daily rows for [today-(daysBack-1)..today].
 * @param {number} daysBack
 * @param {string=} todayKeyOverride
 * @param {Object=} configOverride
 * @return {Array<Object>}
 */
function readRangeDayRows(daysBack, todayKeyOverride, configOverride) {
  var cfg = configOverride || loadAppConfig();
  var ss = getSpreadsheet();
  var sheet = ensureDataSheet(ss);
  var todayKey = todayKeyOverride || getTodayKeyForTz(cfg.timezone);
  var ctx = readSheetContext(sheet, cfg.timezone);

  var count = Math.max(1, Math.round(daysBack));
  var result = [];
  for (var i = count - 1; i >= 0; i--) {
    var k = shiftDateKey(todayKey, -i);
    var entry = ctx.rowsByDate[k] || null;
    result.push(buildDayObject(k, todayKey, entry ? entry.fields : null, entry ? entry.rowNumber : null, Boolean(entry)));
  }
  return result;
}

// ---------------------------------------------------------------------------
// Action handlers
// ---------------------------------------------------------------------------

function handleGet(cfg) {
  var ss = getSpreadsheet();
  var sheet = ensureDataSheet(ss);
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var yesterdayKey = shiftDateKey(todayKey, -1);
  var ctx = readSheetContext(sheet, cfg.timezone);

  var recentKeys = [];
  var days = {};
  for (var i = -(WRITE_WINDOW_DAYS - 1); i <= 0; i++) {
    var k = shiftDateKey(todayKey, i);
    recentKeys.push(k);
    var entry = ctx.rowsByDate[k] || null;
    days[k] = buildDayObject(k, todayKey, entry ? entry.fields : null, entry ? entry.rowNumber : null, Boolean(entry));
  }

  return okResponse({
    version: API_VERSION,
    clientLabel: cfg.clientLabel,
    timezone: cfg.timezone,
    goal: cfg.goalSteps,
    maxSteps: cfg.maxSteps,
    goals: {
      steps: cfg.goalSteps,
      kcal: cfg.goalKcal,
      proteinG: cfg.goalProteinG
    },
    enabledModules: cfg.enabledModules,
    todayKey: todayKey,
    yesterdayKey: yesterdayKey,
    recentKeys: recentKeys,
    days: days,
    defaults: computeDefaultsFromRows(ctx.orderedRows, todayKey)
  });
}

function handleWriteAction(action, payload, cfg) {
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var dateKey = typeof payload.dateKey === 'string' ? payload.dateKey.trim() : '';
  if (!isDateInAllowedWindow(dateKey, todayKey)) {
    return errResponse('DATE_NOT_ALLOWED', 'Dátum je mimo povoleného 7-dňového okna.');
  }

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');
  }

  try {
    var props = getScriptProps();
    var opHistory = loadOpIdHistory(props);
    var ss = getSpreadsheet();
    var sheet = ensureDataSheet(ss);
    var ctx = readSheetContext(sheet, cfg.timezone);
    var existing = ctx.rowsByDate[dateKey] || null;

    if (opId && opHistory.indexOf(opId) !== -1) {
      return okResponse({
        day: buildDayObject(dateKey, todayKey, existing ? existing.fields : null, existing ? existing.rowNumber : null, Boolean(existing)),
        deduplicated: true
      });
    }

    var currentFields = existing ? Object.assign({}, existing.fields) : buildDayObject(dateKey, todayKey, null, null, false);
    var fieldsToWrite = {};

    if (action === 'add') {
      var delta = parseBoundedInt(payload.delta, -cfg.maxSteps, cfg.maxSteps);
      if (delta === null || delta === 0) {
        return errResponse('INVALID_DELTA', 'Neplatný prírastok krokov.');
      }
      var nextAddSteps = Math.max(0, Math.min(cfg.maxSteps, (currentFields.steps || 0) + delta));
      fieldsToWrite.steps = nextAddSteps;
      currentFields.steps = nextAddSteps;
    } else if (action === 'set') {
      var targetSteps = parseBoundedInt(payload.steps, 0, cfg.maxSteps);
      if (targetSteps === null) {
        return errResponse('INVALID_STEPS', 'Kroky musia byť celé číslo 0–' + cfg.maxSteps + '.');
      }
      fieldsToWrite.steps = targetSteps;
      currentFields.steps = targetSteps;
    } else if (action === 'setDay') {
      var validated = validateDayPatch(payload.day, cfg.maxSteps);
      if (!validated.ok) {
        return errResponse(validated.code, validated.error);
      }
      fieldsToWrite = validated.patch;
      var pKeys = Object.keys(fieldsToWrite);
      for (var i = 0; i < pKeys.length; i++) {
        currentFields[pKeys[i]] = fieldsToWrite[pKeys[i]];
      }
    }

    var writtenRow = existing ? existing.rowNumber : null;
    if (Object.keys(fieldsToWrite).length > 0) {
      writtenRow = writeRowFields(sheet, ctx, dateKey, existing ? existing.rowNumber : null, fieldsToWrite);
      SpreadsheetApp.flush();
    }

    if (opId) {
      opHistory.push(opId);
      saveOpIdHistory(props, opHistory);
    }

    return okResponse({
      day: buildDayObject(dateKey, todayKey, currentFields, writtenRow, true),
      deduplicated: false
    });
  } finally {
    lock.releaseLock();
  }
}

function handleReportAction(payload, cfg) {
  var check = validateReportDays(payload.days);
  if (!check.ok) {
    return errResponse(check.code, check.error);
  }
  if (typeof generateReportData !== 'function') {
    return errResponse('INTERNAL_ERROR', 'Modul Report.gs nie je nahraný.');
  }
  var report = generateReportData({
    days: check.days,
    saveToDrive: payload.saveToDrive === true,
    sendEmail: payload.sendEmail === true,
    config: cfg
  });
  return okResponse(report);
}

// ---------------------------------------------------------------------------
// Web App entry points
// ---------------------------------------------------------------------------

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'kroky-den-api',
    version: API_VERSION
  });
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && typeof e.postData.contents === 'string'
      ? e.postData.contents
      : '';

    if (utf8ByteLength(rawBody) > MAX_PAYLOAD_BYTES) {
      return errResponse('PAYLOAD_TOO_LARGE', 'Požiadavka presahuje maximálnu veľkosť 16 KB.');
    }

    if (!rawBody) {
      return errResponse('BAD_REQUEST', 'Prázdne telo požiadavky.');
    }

    var payload;
    try {
      payload = JSON.parse(rawBody);
    } catch (_) {
      return errResponse('BAD_JSON', 'Neplatný JSON formát.');
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return errResponse('BAD_REQUEST', 'Očakávaný JSON objekt.');
    }

    var serverToken = getScriptProps().getProperty(TOKEN_PROPERTY_KEY);
    if (!serverToken || typeof serverToken !== 'string' || serverToken.length < MIN_TOKEN_LENGTH) {
      return errResponse('UNAUTHORIZED', 'Serverový API token nie je správne nastavený.');
    }

    var clientToken = typeof payload.token === 'string' ? payload.token.trim() : '';
    if (!clientToken || !constantTimeEqual(clientToken, serverToken)) {
      return errResponse('UNAUTHORIZED', 'Neplatný autorizačný token.');
    }

    var action = typeof payload.action === 'string' ? payload.action.trim() : '';
    if (!action) {
      return errResponse('BAD_REQUEST', 'Chýba parameter action.');
    }

    var cfg = loadAppConfig();

    if (action === 'get') {
      return handleGet(cfg);
    }
    if (action === 'add' || action === 'set' || action === 'setDay') {
      return handleWriteAction(action, payload, cfg);
    }
    if (action === 'report') {
      return handleReportAction(payload, cfg);
    }

    return errResponse('UNKNOWN_ACTION', 'Neznáma akcia.');
  } catch (err) {
    if (err && err.code === 'INVALID_RANGE') {
      return errResponse('INVALID_RANGE', err.message || 'Neplatný rozsah.');
    }
    return errResponse('INTERNAL_ERROR', 'Interná chyba servera.');
  }
}
