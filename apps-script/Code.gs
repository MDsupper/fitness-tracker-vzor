/**
 * Kroky & Deň v10.1.0 — Header-based Google Apps Script API (Variant C)
 *
 * Deployment notes:
 * - Set `STEPS_API_TOKEN` (min. 32 chars) ONLY in Project Settings -> Script Properties.
 * - Set `SETS_SPREADSHEET_ID` in Project Settings -> Script Properties for external Sets workbook.
 * - Never store tokens, /exec URLs, or Spreadsheet IDs in sheet cells or source code.
 * - All requests use POST with `Content-Type: text/plain;charset=utf-8` and JSON body.
 */

var API_VERSION = '10.1.0';
var DATA_SHEET_NAME = 'Data';
var CONFIG_SHEET_NAME = 'Config';
var SETS_SHEET_NAME = 'Sets';
var PROGRAM_SHEET_NAME = 'Program';
var BODY_MEASURES_SHEET_NAME = 'Body_Measures';
var SETTINGS_HISTORY_SHEET_NAME = 'Settings_History';
var COACH_SUMMARY_SHEET_NAME = 'Coach_Summary';
var TOKEN_PROPERTY_KEY = 'STEPS_API_TOKEN';
var SETS_SPREADSHEET_ID_PROP_KEY = 'SETS_SPREADSHEET_ID';
var FOOD_DB_SPREADSHEET_ID_PROP_KEY = 'FOOD_DB_SPREADSHEET_ID';
var POTRAVINY_SHEET_NAME = 'Potraviny';
var POTRAVINY_INSERT_START_ROW = 78;
var ALLOWED_FOOD_UNITS = ['100g', '100ml', '1ks'];
var ALLOWED_FOOD_STATUSES = ['preferujem', 'ok', 'zaloha', 'nejem'];
var ALLOWED_ZERO_WASTE_RULES = ['cele_balenie', 'po_kusoch', 'gramaz_zo_zasob', 'zanedbatelne'];
var POTRAVINY_CANONICAL_HEADERS = ['status', 'jednotka', 'rola', 'zero_waste_pravidlo', 'obchod'];
var POTRAVINY_OPTIONAL_HEADERS = ['food_id', 'name', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'velkost_balenia', 'submitted_at', 'submitted_by', 'source'];
var MAX_RETURNED_FOODS = 200;
var MIN_TOKEN_LENGTH = 32;
var MAX_PAYLOAD_BYTES = 65536;
var LOCK_TIMEOUT_MS = 10000;
var WRITE_WINDOW_DAYS = 7;
var DAY_NOTE_MAX_LEN = 400;

var OP_ID_LIMIT = 300;
var OP_ID_CHUNK_PREFIX = 'STEPS_OP_IDS_';
var OP_ID_COUNT_KEY = 'STEPS_OP_IDS_COUNT';
var OP_ID_CHUNK_MAX_BYTES = 7500;
var MODULE_ORDER_PROP_KEY = 'STEPS_MODULE_ORDER';
var CONFIG_POPULATED_PROP_KEY = 'STEPS_CONFIG_POPULATED';

var ALLOWED_GOAL_TYPES = [
  'redukcia',
  'rekompozicia',
  'objem',
  'udrzanie'
];

var ALLOWED_SEX_VALUES = [
  'male',
  'female',
  'other'
];

var CLIENT_WRITABLE_CONFIG_KEYS = [
  'client_label',
  'goal_type',
  'start_weight_kg',
  'target_weight_kg',
  'height_cm',
  'birth_year',
  'sex',
  'goal_steps',
  'max_steps',
  'goal_kcal',
  'maintenance_kcal',
  'goal_protein_g',
  'protein_min_g',
  'protein_max_g',
  'enabled_modules',
  'meal_structure',
  'diet_mode',
  'activity_profile',
  'restaurant_lunch_mode',
  'restaurant_lunch_per_week',
  'adherence_min_days_14',
  'whey_available',
  'planned_workouts_per_week',
  'training_split',
  'workout_labels',
  'coach_tone',
  'report_folder_id',
  'report_email'
];

var HISTORICAL_CONFIG_KEYS = [
  'goal_type',
  'goal_steps',
  'max_steps',
  'goal_kcal',
  'maintenance_kcal',
  'goal_protein_g',
  'protein_min_g',
  'protein_max_g',
  'enabled_modules',
  'meal_structure',
  'diet_mode',
  'activity_profile',
  'restaurant_lunch_mode',
  'restaurant_lunch_per_week',
  'adherence_min_days_14',
  'whey_available',
  'planned_workouts_per_week',
  'coach_tone'
];

var DEFAULT_TIMEZONE = 'Europe/Bratislava';
var DEFAULT_COACH_TONE = 'kombinovany';
var DEFAULT_GOAL_TYPE = 'rekompozicia';
var DEFAULT_GOAL_STEPS = 10000;
var DEFAULT_MAX_STEPS = 100000;
var DEFAULT_GOAL_KCAL = 2200;
var DEFAULT_GOAL_PROTEIN_G = 150;
var DEFAULT_SLEEP_MIN = 480;
var DEFAULT_PLANNED_WORKOUTS_PER_WEEK = 3;
var DEFAULT_TRAINING_SPLIT = 'Full Body';
var DEFAULT_WORKOUT_LABELS = ['Full Body A', 'Full Body B', 'Full Body C'];
var DEFAULT_ACTIVITY_PROFILE = 'steps_only';
var DEFAULT_DIET_MODE = 'flat';
var DEFAULT_MEAL_STRUCTURE = 'hybrid_anchors';
var DEFAULT_RESTAURANT_LUNCH_MODE = 'none';
var DEFAULT_RESTAURANT_LUNCH_PER_WEEK = 0;
var DEFAULT_ADHERENCE_MIN_DAYS_14 = 11;
var DEFAULT_WHEY_AVAILABLE = false;
var DEFAULT_HISTORY_DAYS = 45;
var MIN_HISTORY_DAYS = 7;
var MAX_HISTORY_DAYS = 180;
var MAX_SETS_PER_SESSION = 300;

var ALLOWED_COACH_TONES = [
  'kombinovany',
  'podporny',
  'analyticky',
  'ultra_prisny'
];

var ALLOWED_ACTIVITY_PROFILES = [
  'gym',
  'home_light',
  'steps_only',
  'other_sport'
];

var ALLOWED_DIET_MODES = [
  'flat',
  'carb_cycling',
  '5_2_maintenance'
];

var ALLOWED_MEAL_STRUCTURES = [
  'batch_exact',
  'hybrid_anchors',
  'family_flexible'
];

var ALLOWED_RESTAURANT_LUNCH_MODES = [
  'none',
  'occasional',
  'regular'
];

var ALLOWED_DAY_KINDS = [
  'deficit',
  'maintenance',
  'off_regime'
];

var ALLOWED_ANCHOR_MODES = [
  'anchor',
  'estimate',
  'none'
];

var ALLOWED_LUNCH_SOURCES = [
  'home_anchor',
  'restaurant',
  'estimate',
  'none'
];

var ALLOWED_KCAL_CONFIDENCES = [
  'high',
  'mixed',
  'low'
];

var ALLOWED_LUNCH_FLAGS = [
  'soup',
  'fried',
  'sauce_fat',
  'sweet_drink',
  'alcohol_drink',
  'dessert_snack'
];

var RESTAURANT_LUNCH_BASE = {
  low: 550,
  high: 750
};

var RESTAURANT_LUNCH_FLAG_ADDONS = {
  soup: { low: 120, high: 220 },
  fried: { low: 200, high: 350 },
  sauce_fat: { low: 120, high: 250 },
  sweet_drink: { low: 140, high: 220 },
  alcohol_drink: { low: 150, high: 280 },
  dessert_snack: { low: 200, high: 350 }
};

var ALLOWED_SET_TYPES = [
  'working',
  'warmup',
  'backoff',
  'drop'
];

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
  'Kardio',
  'Domáci pohyb',
  'Iný šport'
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
  'menstruation',
  'carbs_g',
  'fat_g',
  'meal_codes',
  'note',
  'day_kind',
  'anchor_breakfast',
  'anchor_dinner',
  'lunch_source',
  'lunch_flags',
  'lunch_menu_note',
  'kcal_low',
  'kcal_high',
  'kcal_confidence',
  'activity_duration_min',
  'activity_effort',
  'activity_pain_note'
];

var DATA_HEADERS = CORE_HEADERS.concat(OPTIONAL_HEADERS);

var SETS_HEADERS = [
  'date',
  'session_id',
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
  'note'
];

var PROGRAM_HEADERS = [
  'workout_label',
  'planned_day',
  'exercise_order',
  'exercise_name',
  'muscle_group',
  'equipment',
  'equipment_setting',
  'warmup_rule',
  'target_sets',
  'target_reps',
  'target_rir',
  'target_rpe',
  'rest_sec',
  'tempo',
  'progression_rule',
  'alternative_exercise',
  'note'
];

var BODY_MEASURES_HEADERS = [
  'date',
  'navel_cm',
  'waist_narrow_cm',
  'chest_cm',
  'hips_cm',
  'arm_r_cm',
  'thigh_r_cm',
  'note'
];

var SETTINGS_HISTORY_HEADERS = [
  'effective_from',
  'key',
  'value',
  'note'
];

var COACH_SUMMARY_HEADERS = [
  'section',
  'metric',
  'value',
  'context'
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
  menstruation: ['menstruation', 'cycle', 'cyklus', 'menstruacia', 'menštruácia'],
  carbs_g: ['carbs_g', 'carbs', 'sacharidy', 'sacharidy_g'],
  fat_g: ['fat_g', 'fat', 'tuky', 'tuky_g'],
  meal_codes: ['meal_codes', 'meals', 'jedla', 'kody_jedal'],
  note: ['note', 'notes', 'poznamka', 'poznámka'],
  day_kind: ['day_kind', 'typ_dna', 'day_type', 'rezim_dna'],
  anchor_breakfast: ['anchor_breakfast', 'ranajky_kotva', 'breakfast_anchor'],
  anchor_dinner: ['anchor_dinner', 'vecera_kotva', 'dinner_anchor'],
  lunch_source: ['lunch_source', 'zdroj_obeda', 'obed_zdroj'],
  lunch_flags: ['lunch_flags', 'obed_priznaky', 'lunch_addons'],
  lunch_menu_note: ['lunch_menu_note', 'obed_menu', 'poznamka_obed', 'menu_note'],
  kcal_low: ['kcal_low', 'kcal_min', 'kalorie_min'],
  kcal_high: ['kcal_high', 'kcal_max', 'kalorie_max'],
  kcal_confidence: ['kcal_confidence', 'kcal_istota', 'spolahlivost_kcal'],
  activity_duration_min: ['activity_duration_min', 'trvanie_aktivity_min', 'duration_min', 'activity_minutes'],
  activity_effort: ['activity_effort', 'namaha', 'effort', 'activity_rpe'],
  activity_pain_note: ['activity_pain_note', 'bolest_poznamka', 'pain_note']
};

// Note: load_kg MUST NEVER alias weight_kg (body weight vs. training load separation).
var SETS_HEADER_ALIASES = {
  date: ['date', 'datum', 'dátum', 'day', 'date_key'],
  session_id: ['session_id', 'sessionid', 'id_sedenia'],
  workout_label: ['workout_label', 'workout', 'jednotka', 'trening_label', 'typ_treningu'],
  exercise_order: ['exercise_order', 'order', 'poradie', 'poradie_cviku'],
  exercise_name: ['exercise_name', 'exercise', 'cvik', 'nazov_cviku'],
  muscle_group: ['muscle_group', 'muscle', 'svalova_partia', 'partia'],
  equipment: ['equipment', 'zariadenie', 'stroj', 'vybavenie'],
  equipment_setting: ['equipment_setting', 'setting', 'nastavenie', 'nastavenie_stroja'],
  set_type: ['set_type', 'type', 'typ_serie', 'typ_série'],
  set_no: ['set_no', 'set_number', 'seria', 'séria', 'poradie_serie'],
  load_kg: ['load_kg', 'load', 'zataz_kg', 'záťaž_kg', 'zataz', 'záťaž'],
  reps: ['reps', 'opakovania', 'opakovani', 'pocet_opakovani'],
  target_reps: ['target_reps', 'ciel_opakovani', 'cieľ_opakovaní'],
  rir: ['rir'],
  rpe: ['rpe'],
  rest_sec: ['rest_sec', 'rest', 'pauza_sec', 'pauza'],
  note: ['note', 'notes', 'poznamka', 'poznámka']
};

var PROGRAM_HEADER_ALIASES = {
  workout_label: ['workout_label', 'workout', 'jednotka', 'trening_label'],
  planned_day: ['planned_day', 'planovany_den', 'den', 'deň'],
  exercise_order: ['exercise_order', 'order', 'poradie', 'poradie_cviku'],
  exercise_name: ['exercise_name', 'exercise', 'cvik', 'nazov_cviku'],
  muscle_group: ['muscle_group', 'muscle', 'svalova_partia', 'partia'],
  equipment: ['equipment', 'zariadenie', 'stroj', 'vybavenie'],
  equipment_setting: ['equipment_setting', 'setting', 'nastavenie', 'nastavenie_stroja'],
  warmup_rule: ['warmup_rule', 'rozcvička', 'rozcvicka', 'pravidlo_rozcvicky'],
  target_sets: ['target_sets', 'cielove_serie', 'serie', 'série'],
  target_reps: ['target_reps', 'ciel_opakovani', 'opakovania'],
  target_rir: ['target_rir', 'rir'],
  target_rpe: ['target_rpe', 'rpe'],
  rest_sec: ['rest_sec', 'rest', 'pauza_sec', 'pauza'],
  tempo: ['tempo'],
  progression_rule: ['progression_rule', 'progresia', 'pravidlo_progresie'],
  alternative_exercise: ['alternative_exercise', 'alternativa', 'alternatívny_cvik'],
  note: ['note', 'notes', 'poznamka', 'poznámka']
};

var CONFIG_KEYS = [
  'client_label',
  'timezone',
  'coach_tone',
  'goal_type',
  'start_weight_kg',
  'target_weight_kg',
  'height_cm',
  'birth_year',
  'sex',
  'goal_steps',
  'max_steps',
  'goal_kcal',
  'maintenance_kcal',
  'protein_min_g',
  'protein_max_g',
  'goal_protein_g',
  'enabled_modules',
  'activity_profile',
  'diet_mode',
  'meal_structure',
  'restaurant_lunch_mode',
  'restaurant_lunch_per_week',
  'adherence_min_days_14',
  'whey_available',
  'planned_workouts_per_week',
  'training_split',
  'workout_labels',
  'report_folder_id',
  'report_email'
];

var CONFIG_TEMPLATE_ROWS = {
  client_label: { defaultValue: 'Klient', description: 'Meno alebo označenie klienta zobrazené v aplikácii a reportoch' },
  timezone: { defaultValue: DEFAULT_TIMEZONE, description: 'Časové pásmo klienta (IANA formát)' },
  coach_tone: { defaultValue: DEFAULT_COACH_TONE, description: 'Tón spätnej väzby kouča (kombinovany, podporny, analyticky, ultra_prisny)' },
  goal_type: { defaultValue: DEFAULT_GOAL_TYPE, description: 'Hlavný cieľ klienta (redukcia, rekompozicia, objem, udrzanie)' },
  start_weight_kg: { defaultValue: '', description: 'Počiatočná hmotnosť v kg (voliteľné)' },
  target_weight_kg: { defaultValue: '', description: 'Cieľová hmotnosť v kg (voliteľné)' },
  height_cm: { defaultValue: '', description: 'Výška v cm (voliteľné)' },
  birth_year: { defaultValue: '', description: 'Rok narodenia (voliteľné)' },
  sex: { defaultValue: '', description: 'Pohlavie (voliteľné)' },
  goal_steps: { defaultValue: DEFAULT_GOAL_STEPS, description: 'Denný cieľ krokov' },
  max_steps: { defaultValue: DEFAULT_MAX_STEPS, description: 'Maximálny povolený denný počet krokov' },
  goal_kcal: { defaultValue: DEFAULT_GOAL_KCAL, description: 'Denný cieľ príjmu kalórií (kcal)' },
  maintenance_kcal: { defaultValue: '', description: 'Udržiavacie kalórie pre dni maintenance / režim 5+2 (kcal, voliteľné)' },
  protein_min_g: { defaultValue: '', description: 'Spodná hranica rozsahu bielkovín (g, voliteľné)' },
  protein_max_g: { defaultValue: '', description: 'Horná hranica rozsahu bielkovín (g, voliteľné)' },
  goal_protein_g: { defaultValue: DEFAULT_GOAL_PROTEIN_G, description: 'Cieľ bielkovín (g, fallback ak nie je zadaný rozsah)' },
  enabled_modules: { defaultValue: DEFAULT_ENABLED_MODULES.join(','), description: 'Povolené moduly oddelené čiarkou' },
  activity_profile: { defaultValue: DEFAULT_ACTIVITY_PROFILE, description: 'Profil pohybu (gym, home_light, steps_only, other_sport)' },
  diet_mode: { defaultValue: DEFAULT_DIET_MODE, description: 'Režim stravovania (flat, carb_cycling, 5_2_maintenance)' },
  meal_structure: { defaultValue: DEFAULT_MEAL_STRUCTURE, description: 'Štruktúra jedál (batch_exact, hybrid_anchors, family_flexible)' },
  restaurant_lunch_mode: { defaultValue: DEFAULT_RESTAURANT_LUNCH_MODE, description: 'Režim reštauračných obedov (none, occasional, regular)' },
  restaurant_lunch_per_week: { defaultValue: DEFAULT_RESTAURANT_LUNCH_PER_WEEK, description: 'Typický počet reštauračných obedov za týždeň (0–14)' },
  adherence_min_days_14: { defaultValue: DEFAULT_ADHERENCE_MIN_DAYS_14, description: 'Minimálny počet dní v režime za 14 dní pred kalibráciou kcal (1–14, default 11)' },
  whey_available: { defaultValue: DEFAULT_WHEY_AVAILABLE, description: 'Dostupný proteínový doplnok / srvátka (true/false)' },
  planned_workouts_per_week: { defaultValue: DEFAULT_PLANNED_WORKOUTS_PER_WEEK, description: 'Plánovaný počet silových tréningov za týždeň (0–14)' },
  training_split: { defaultValue: DEFAULT_TRAINING_SPLIT, description: 'Názov tréningového splitu' },
  workout_labels: { defaultValue: DEFAULT_WORKOUT_LABELS.join(','), description: 'Zoznam tréningových jednotiek oddelený čiarkou' },
  report_folder_id: { defaultValue: '', description: 'ID priečinka na Google Drive pre ukladanie reportov (voliteľné)' },
  report_email: { defaultValue: '', description: 'E-mail na odoslanie reportu (vyžaduje ENABLE_EMAIL_REPORT = true)' }
};

var DAYS_SK = ['', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota', 'Nedeľa'];
var DAYS_SHORT_SK = ['', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

function _buildAliasLookupFromMap(aliasesMap) {
  var lookup = {};
  var canonicalKeys = Object.keys(aliasesMap);
  for (var i = 0; i < canonicalKeys.length; i++) {
    var canonical = canonicalKeys[i];
    var list = aliasesMap[canonical];
    for (var j = 0; j < list.length; j++) {
      lookup[normalizeHeaderKey(list[j])] = canonical;
    }
  }
  return lookup;
}

var _NORMALIZED_ALIAS_LOOKUP = _buildAliasLookupFromMap(HEADER_ALIASES);
var _NORMALIZED_SETS_ALIAS_LOOKUP = _buildAliasLookupFromMap(SETS_HEADER_ALIASES);
var _NORMALIZED_PROGRAM_ALIAS_LOOKUP = _buildAliasLookupFromMap(PROGRAM_HEADER_ALIASES);

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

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

function _resolveHeaderMapWithLookup(headerRow, lookup) {
  var map = {};
  var unknownHeaders = [];
  var headers = [];
  var row = Array.isArray(headerRow) ? headerRow : [];

  for (var i = 0; i < row.length; i++) {
    var original = row[i] === null || row[i] === undefined ? '' : String(row[i]).trim();
    headers.push(original);
    if (!original) continue;
    var norm = normalizeHeaderKey(original);
    var canonical = lookup[norm] || null;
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

function resolveHeaderMap(headerRow) {
  return _resolveHeaderMapWithLookup(headerRow, _NORMALIZED_ALIAS_LOOKUP);
}

function resolveSetsHeaderMap(headerRow) {
  return _resolveHeaderMapWithLookup(headerRow, _NORMALIZED_SETS_ALIAS_LOOKUP);
}

function resolveProgramHeaderMap(headerRow) {
  return _resolveHeaderMapWithLookup(headerRow, _NORMALIZED_PROGRAM_ALIAS_LOOKUP);
}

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

function minutesToSleep(mins) {
  if (typeof mins !== 'number' || !isFinite(mins)) return null;
  var rounded = Math.round(mins);
  if (rounded < 0 || rounded > 1439) return null;
  var h = Math.floor(rounded / 60);
  var m = rounded % 60;
  return h + ':' + (m < 10 ? '0' + m : String(m));
}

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

function parseFlexibleNumber(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return isFinite(raw) ? raw : null;
  var s = String(raw).trim().replace(/[\s\u00A0]+/g, '').replace(',', '.');
  if (!s) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  var n = parseFloat(s);
  return isFinite(n) ? n : null;
}

function parseBoundedInt(raw, min, max) {
  var n = parseFlexibleNumber(raw);
  if (n === null) return null;
  var rounded = Math.round(n);
  if (Math.abs(n - rounded) > 1e-6) return null;
  if (rounded < min || rounded > max) return null;
  return rounded;
}

function parseBoundedFloat1(raw, min, max) {
  var n = parseFlexibleNumber(raw);
  if (n === null) return null;
  var rounded = Math.round(n * 10) / 10;
  if (rounded < min || rounded > max) return null;
  return rounded;
}

function parseBooleanValue(raw) {
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0 || raw === null || raw === undefined || raw === '') return false;
  var s = normalizeHeaderKey(raw);
  if (s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'ano' || s === 'x' || s === 'on') {
    return true;
  }
  return false;
}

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

function _normalizeEnum(raw, allowed, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  var s = normalizeHeaderKey(raw);
  if (!s) return fallback;
  for (var i = 0; i < allowed.length; i++) {
    if (allowed[i] === s) return allowed[i];
  }
  return fallback;
}

function normalizeLunchFlags(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, flags: [], csv: '' };
  }
  var list = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(',') : null);
  if (!list) {
    return { ok: false, flags: [], csv: '', invalid: [String(raw)] };
  }
  var allowedSet = {};
  for (var i = 0; i < ALLOWED_LUNCH_FLAGS.length; i++) {
    allowedSet[ALLOWED_LUNCH_FLAGS[i]] = true;
  }
  var seen = {};
  var invalid = [];
  for (var j = 0; j < list.length; j++) {
    var token = normalizeHeaderKey(list[j]);
    if (!token) continue;
    if (allowedSet[token]) {
      seen[token] = true;
    } else {
      invalid.push(token);
    }
  }
  if (invalid.length > 0) {
    return { ok: false, flags: [], csv: '', invalid: invalid };
  }
  var ordered = [];
  for (var k = 0; k < ALLOWED_LUNCH_FLAGS.length; k++) {
    if (seen[ALLOWED_LUNCH_FLAGS[k]]) ordered.push(ALLOWED_LUNCH_FLAGS[k]);
  }
  return { ok: true, flags: ordered, csv: ordered.join(',') };
}

function _parseLunchFlagsList(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  var list = Array.isArray(raw) ? raw : String(raw).split(',');
  var allowedSet = {};
  for (var i = 0; i < ALLOWED_LUNCH_FLAGS.length; i++) {
    allowedSet[ALLOWED_LUNCH_FLAGS[i]] = true;
  }
  var seen = {};
  for (var j = 0; j < list.length; j++) {
    var token = normalizeHeaderKey(list[j]);
    if (token && allowedSet[token]) seen[token] = true;
  }
  var ordered = [];
  for (var k = 0; k < ALLOWED_LUNCH_FLAGS.length; k++) {
    if (seen[ALLOWED_LUNCH_FLAGS[k]]) ordered.push(ALLOWED_LUNCH_FLAGS[k]);
  }
  return ordered;
}

function estimateRestaurantLunchRange(lunchFlags, hasMenuNote) {
  var flags = _parseLunchFlagsList(lunchFlags);
  var low = RESTAURANT_LUNCH_BASE.low;
  var high = RESTAURANT_LUNCH_BASE.high;
  for (var i = 0; i < flags.length; i++) {
    var addon = RESTAURANT_LUNCH_FLAG_ADDONS[flags[i]];
    if (addon) {
      low += addon.low;
      high += addon.high;
    }
  }
  var conservativeKcal = Math.round(low + (high - low) * 0.75);
  return {
    low: low,
    high: high,
    conservativeKcal: conservativeKcal,
    confidence: 'low',
    flags: flags,
    hasMenuNote: Boolean(hasMenuNote),
    isRoughEstimate: true
  };
}

function resolveSettingsForDate(dateKey, cfg, historyRows) {
  var base = cfg && typeof cfg === 'object' ? Object.assign({}, cfg) : {};
  var targetDate = parseDateKey(dateKey, base.timezone);
  var rows = Array.isArray(historyRows) ? historyRows : [];
  if (!targetDate || rows.length === 0) {
    return base;
  }

  var winners = {};
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!row || typeof row !== 'object') continue;
    var effRaw = row.effectiveFrom !== undefined ? row.effectiveFrom : row.effective_from;
    var effDate = parseDateKey(effRaw, base.timezone);
    if (!effDate || effDate > targetDate) continue;
    var keyNorm = normalizeHeaderKey(row.key);
    if (!keyNorm) continue;
    var prev = winners[keyNorm];
    if (!prev || effDate >= prev.effDate) {
      winners[keyNorm] = { effDate: effDate, value: row.value };
    }
  }

  var winningKeys = Object.keys(winners);
  for (var k = 0; k < winningKeys.length; k++) {
    var key = winningKeys[k];
    var rawVal = winners[key].value;
    if (key === 'goal_kcal') {
      var gk = parseBoundedInt(rawVal, 500, 12000);
      if (gk !== null) base.goalKcal = gk;
    } else if (key === 'maintenance_kcal') {
      var mk = (rawVal === '' || rawVal === null || rawVal === undefined) ? null : parseBoundedInt(rawVal, 500, 12000);
      if (mk !== null || rawVal === '' || rawVal === null) base.maintenanceKcal = mk;
    } else if (key === 'protein_min_g') {
      var pmin = (rawVal === '' || rawVal === null || rawVal === undefined) ? null : parseBoundedInt(rawVal, 20, 500);
      if (pmin !== null || rawVal === '' || rawVal === null) base.proteinMinG = pmin;
    } else if (key === 'protein_max_g') {
      var pmax = (rawVal === '' || rawVal === null || rawVal === undefined) ? null : parseBoundedInt(rawVal, 20, 500);
      if (pmax !== null || rawVal === '' || rawVal === null) base.proteinMaxG = pmax;
    } else if (key === 'goal_protein_g') {
      var gp = parseBoundedInt(rawVal, 20, 500);
      if (gp !== null) base.goalProteinG = gp;
    } else if (key === 'goal_steps') {
      var gs = parseBoundedInt(rawVal, 100, 100000);
      if (gs !== null) base.goalSteps = gs;
    } else if (key === 'max_steps') {
      var ms = parseBoundedInt(rawVal, 1000, 500000);
      if (ms !== null) base.maxSteps = ms;
    } else if (key === 'activity_profile') {
      var ap = _normalizeEnum(rawVal, ALLOWED_ACTIVITY_PROFILES, null);
      if (ap) base.activityProfile = ap;
    } else if (key === 'diet_mode') {
      var dm = _normalizeEnum(rawVal, ALLOWED_DIET_MODES, null);
      if (dm) base.dietMode = dm;
    } else if (key === 'meal_structure') {
      var mst = _normalizeEnum(rawVal, ALLOWED_MEAL_STRUCTURES, null);
      if (mst) base.mealStructure = mst;
    } else if (key === 'restaurant_lunch_mode') {
      var rlm = _normalizeEnum(rawVal, ALLOWED_RESTAURANT_LUNCH_MODES, null);
      if (rlm) base.restaurantLunchMode = rlm;
    } else if (key === 'restaurant_lunch_per_week') {
      var rlpw = parseBoundedInt(rawVal, 0, 14);
      if (rlpw !== null) base.restaurantLunchPerWeek = rlpw;
    } else if (key === 'adherence_min_days_14') {
      var adm = parseBoundedInt(rawVal, 1, 14);
      if (adm !== null) base.adherenceMinDays14 = adm;
    } else if (key === 'whey_available') {
      var wa = parseStrictBoolean(rawVal);
      if (wa.ok) base.wheyAvailable = wa.value;
    } else if (key === 'enabled_modules') {
      base.enabledModules = validateEnabledModules(rawVal);
    } else if (key === 'coach_tone') {
      var ct = _normalizeEnum(rawVal, ALLOWED_COACH_TONES, null);
      if (ct) base.coachTone = ct;
    } else if (key === 'goal_type') {
      var gt = _sanitizeDisplayString(rawVal, 40, '');
      if (gt) base.goalType = gt;
    } else if (key === 'planned_workouts_per_week') {
      var pw = parseBoundedInt(rawVal, 0, 14);
      if (pw !== null) base.plannedWorkoutsPerWeek = pw;
    } else if (key === 'training_split') {
      var ts = _sanitizeDisplayString(rawVal, 60, '');
      if (ts) base.trainingSplit = ts;
    } else if (key === 'workout_labels') {
      base.workoutLabels = parseWorkoutLabels(rawVal);
    }
  }

  return base;
}

function normalizeActivity(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  var s = normalizeHeaderKey(raw);
  if (!s) return null;
  if (s === 'relax' || s === 'oddych' || s === 'rest') return 'Relax';
  if (s === 'silovy_trening' || s === 'silovy' || s === 'strength' || s === 'strength_training' || s === 'posilka') {
    return 'Silový trening';
  }
  if (s === 'kardio' || s === 'cardio') return 'Kardio';
  if (s === 'domaci_pohyb' || s === 'home_light' || s === 'home' || s === 'doma') return 'Domáci pohyb';
  if (s === 'iny_sport' || s === 'other_sport' || s === 'other' || s === 'sport') return 'Iný šport';
  return null;
}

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

function shiftDateKey(dateKey, offsetDays) {
  var p = dateKey.split('-').map(Number);
  var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2] + offsetDays, 12, 0, 0));
  var y = dt.getUTCFullYear();
  var m = dt.getUTCMonth() + 1;
  var d = dt.getUTCDate();
  return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
}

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

function parseWorkoutLabels(raw) {
  if (raw === null || raw === undefined) return DEFAULT_WORKOUT_LABELS.slice();
  var parts = Array.isArray(raw) ? raw : String(raw).split(',');
  var seen = {};
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var clean = sanitizeTextForSheet(parts[i], 60);
    if (clean.charAt(0) === "'") clean = clean.slice(1).trim();
    if (!clean) continue;
    var key = normalizeHeaderKey(clean);
    if (!seen[key]) {
      seen[key] = true;
      out.push(clean);
    }
    if (out.length >= 12) break;
  }
  return out.length > 0 ? out : DEFAULT_WORKOUT_LABELS.slice();
}

function normalizeSetType(raw) {
  if (raw === null || raw === undefined) return null;
  var s = normalizeHeaderKey(raw);
  if (!s) return null;
  for (var i = 0; i < ALLOWED_SET_TYPES.length; i++) {
    if (ALLOWED_SET_TYPES[i] === s) return s;
  }
  return null;
}

function _parseTargetRepsCell(raw, timezone) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (Object.prototype.toString.call(raw) === '[object Date]') {
    if (isNaN(raw.getTime())) return '';
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      try {
        return sanitizeTextForSheet(Utilities.formatDate(raw, timezone || DEFAULT_TIMEZONE, 'd-M'), 30);
      } catch (_) {}
    }
    return sanitizeTextForSheet(raw.getDate() + '-' + (raw.getMonth() + 1), 30);
  }
  var clean = sanitizeTextForSheet(raw, 30);
  if (clean.charAt(0) === "'" && /^\d/.test(clean.slice(1))) {
    return clean.slice(1);
  }
  return clean;
}

function _sanitizeDisplayString(raw, maxLen, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  var s = sanitizeTextForSheet(raw, maxLen);
  if (s.charAt(0) === "'") s = s.slice(1).trim();
  return s || fallback;
}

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
    menstruation: Boolean(f.menstruation),
    carbsG: typeof f.carbsG === 'number' && isFinite(f.carbsG) ? f.carbsG : null,
    fatG: typeof f.fatG === 'number' && isFinite(f.fatG) ? f.fatG : null,
    mealCodes: f.mealCodes || null,
    note: f.note || null,
    dayKind: f.dayKind || null,
    anchorBreakfast: f.anchorBreakfast || null,
    anchorDinner: f.anchorDinner || null,
    lunchSource: f.lunchSource || null,
    lunchFlags: Array.isArray(f.lunchFlags) ? f.lunchFlags.slice() : _parseLunchFlagsList(f.lunchFlags),
    lunchMenuNote: f.lunchMenuNote || null,
    kcalLow: typeof f.kcalLow === 'number' && isFinite(f.kcalLow) ? f.kcalLow : null,
    kcalHigh: typeof f.kcalHigh === 'number' && isFinite(f.kcalHigh) ? f.kcalHigh : null,
    kcalConfidence: f.kcalConfidence || null,
    activityDurationMin: typeof f.activityDurationMin === 'number' && isFinite(f.activityDurationMin) ? Math.round(f.activityDurationMin) : null,
    activityEffort: typeof f.activityEffort === 'number' && isFinite(f.activityEffort) ? Math.round(f.activityEffort) : null,
    activityPainNote: f.activityPainNote || null
  };
}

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

  var cbKey = hasOwn.call(input, 'carbsG') ? 'carbsG' : (hasOwn.call(input, 'carbs_g') ? 'carbs_g' : null);
  if (cbKey) {
    var cbRaw = input[cbKey];
    if (cbRaw === null || cbRaw === '') {
      patch.carbsG = null;
    } else {
      var cb = parseBoundedInt(cbRaw, 0, 1500);
      if (cb === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Sacharidy musia byť celé číslo 0–1500 g.' };
      }
      patch.carbsG = cb;
    }
  }

  var ftKey = hasOwn.call(input, 'fatG') ? 'fatG' : (hasOwn.call(input, 'fat_g') ? 'fat_g' : null);
  if (ftKey) {
    var ftRaw = input[ftKey];
    if (ftRaw === null || ftRaw === '') {
      patch.fatG = null;
    } else {
      var ft = parseBoundedInt(ftRaw, 0, 500);
      if (ft === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Tuky musia byť celé číslo 0–500 g.' };
      }
      patch.fatG = ft;
    }
  }

  var mcKey = hasOwn.call(input, 'mealCodes') ? 'mealCodes' : (hasOwn.call(input, 'meal_codes') ? 'meal_codes' : null);
  if (mcKey) {
    var mcRaw = input[mcKey];
    if (mcRaw === null || mcRaw === '') {
      patch.mealCodes = null;
    } else {
      var mc = sanitizeTextForSheet(mcRaw, 120);
      patch.mealCodes = mc || null;
    }
  }

  if (hasOwn.call(input, 'note')) {
    var ntRaw = input.note;
    if (ntRaw === null || ntRaw === undefined || ntRaw === '') {
      patch.note = null;
    } else {
      var nt = sanitizeTextForSheet(ntRaw, DAY_NOTE_MAX_LEN);
      patch.note = nt || null;
    }
  }

  var dkKey = hasOwn.call(input, 'dayKind') ? 'dayKind' : (hasOwn.call(input, 'day_kind') ? 'day_kind' : null);
  if (dkKey) {
    var dkRaw = input[dkKey];
    if (dkRaw === null || dkRaw === '') {
      patch.dayKind = null;
    } else {
      var dkVal = _normalizeEnum(dkRaw, ALLOWED_DAY_KINDS, null);
      if (!dkVal) {
        return { ok: false, code: 'INVALID_DAY', error: 'Neplatný typ dňa (povolené: deficit, maintenance, off_regime).' };
      }
      patch.dayKind = dkVal;
    }
  }

  var abKey = hasOwn.call(input, 'anchorBreakfast') ? 'anchorBreakfast' : (hasOwn.call(input, 'anchor_breakfast') ? 'anchor_breakfast' : null);
  if (abKey) {
    var abRaw = input[abKey];
    if (abRaw === null || abRaw === '') {
      patch.anchorBreakfast = null;
    } else {
      var abVal = _normalizeEnum(abRaw, ALLOWED_ANCHOR_MODES, null);
      if (!abVal) {
        return { ok: false, code: 'INVALID_DAY', error: 'Neplatná hodnota kotvy raňajok (anchor, estimate, none).' };
      }
      patch.anchorBreakfast = abVal;
    }
  }

  var adKey = hasOwn.call(input, 'anchorDinner') ? 'anchorDinner' : (hasOwn.call(input, 'anchor_dinner') ? 'anchor_dinner' : null);
  if (adKey) {
    var adRaw = input[adKey];
    if (adRaw === null || adRaw === '') {
      patch.anchorDinner = null;
    } else {
      var adVal = _normalizeEnum(adRaw, ALLOWED_ANCHOR_MODES, null);
      if (!adVal) {
        return { ok: false, code: 'INVALID_DAY', error: 'Neplatná hodnota kotvy večere (anchor, estimate, none).' };
      }
      patch.anchorDinner = adVal;
    }
  }

  var lsKey = hasOwn.call(input, 'lunchSource') ? 'lunchSource' : (hasOwn.call(input, 'lunch_source') ? 'lunch_source' : null);
  if (lsKey) {
    var lsRaw = input[lsKey];
    if (lsRaw === null || lsRaw === '') {
      patch.lunchSource = null;
    } else {
      var lsVal = _normalizeEnum(lsRaw, ALLOWED_LUNCH_SOURCES, null);
      if (!lsVal) {
        return { ok: false, code: 'INVALID_DAY', error: 'Neplatný zdroj obeda (home_anchor, restaurant, estimate, none).' };
      }
      patch.lunchSource = lsVal;
    }
  }

  var lfKey = hasOwn.call(input, 'lunchFlags') ? 'lunchFlags' : (hasOwn.call(input, 'lunch_flags') ? 'lunch_flags' : null);
  if (lfKey) {
    var lfRes = normalizeLunchFlags(input[lfKey]);
    if (!lfRes.ok) {
      return { ok: false, code: 'INVALID_DAY', error: 'Neplatné príznaky obeda.' };
    }
    patch.lunchFlags = lfRes.flags;
  }

  var lmnKey = hasOwn.call(input, 'lunchMenuNote') ? 'lunchMenuNote' : (hasOwn.call(input, 'lunch_menu_note') ? 'lunch_menu_note' : null);
  if (lmnKey) {
    var lmnRaw = input[lmnKey];
    if (lmnRaw === null || lmnRaw === '') {
      patch.lunchMenuNote = null;
    } else {
      var lmn = sanitizeTextForSheet(lmnRaw, 120);
      patch.lunchMenuNote = lmn || null;
    }
  }

  var klKey = hasOwn.call(input, 'kcalLow') ? 'kcalLow' : (hasOwn.call(input, 'kcal_low') ? 'kcal_low' : null);
  if (klKey) {
    var klRaw = input[klKey];
    if (klRaw === null || klRaw === '') {
      patch.kcalLow = null;
    } else {
      var kl = parseBoundedInt(klRaw, 0, 12000);
      if (kl === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Spodný odhad kcal musí byť v rozsahu 0–12000.' };
      }
      patch.kcalLow = kl;
    }
  }

  var khKey = hasOwn.call(input, 'kcalHigh') ? 'kcalHigh' : (hasOwn.call(input, 'kcal_high') ? 'kcal_high' : null);
  if (khKey) {
    var khRaw = input[khKey];
    if (khRaw === null || khRaw === '') {
      patch.kcalHigh = null;
    } else {
      var kh = parseBoundedInt(khRaw, 0, 12000);
      if (kh === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Horný odhad kcal musí byť v rozsahu 0–12000.' };
      }
      patch.kcalHigh = kh;
    }
  }

  if (patch.kcalLow !== undefined && patch.kcalLow !== null &&
      patch.kcalHigh !== undefined && patch.kcalHigh !== null &&
      patch.kcalLow > patch.kcalHigh) {
    return { ok: false, code: 'OUT_OF_RANGE', error: 'Spodný odhad kcal nesmie byť vyšší ako horný odhad.' };
  }

  var kconfKey = hasOwn.call(input, 'kcalConfidence') ? 'kcalConfidence' : (hasOwn.call(input, 'kcal_confidence') ? 'kcal_confidence' : null);
  if (kconfKey) {
    var kconfRaw = input[kconfKey];
    if (kconfRaw === null || kconfRaw === '') {
      patch.kcalConfidence = null;
    } else {
      var kconfVal = _normalizeEnum(kconfRaw, ALLOWED_KCAL_CONFIDENCES, null);
      if (!kconfVal) {
        return { ok: false, code: 'INVALID_DAY', error: 'Neplatná spoľahlivosť kcal (high, mixed, low).' };
      }
      patch.kcalConfidence = kconfVal;
    }
  }

  var admKey = hasOwn.call(input, 'activityDurationMin') ? 'activityDurationMin' : (hasOwn.call(input, 'activity_duration_min') ? 'activity_duration_min' : null);
  if (admKey) {
    var admRaw = input[admKey];
    if (admRaw === null || admRaw === '') {
      patch.activityDurationMin = null;
    } else {
      var adm = parseBoundedInt(admRaw, 1, 600);
      if (adm === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Trvanie aktivity musí byť 1–600 min.' };
      }
      patch.activityDurationMin = adm;
    }
  }

  var aeKey = hasOwn.call(input, 'activityEffort') ? 'activityEffort' : (hasOwn.call(input, 'activity_effort') ? 'activity_effort' : null);
  if (aeKey) {
    var aeRaw = input[aeKey];
    if (aeRaw === null || aeRaw === '') {
      patch.activityEffort = null;
    } else {
      var ae = parseBoundedInt(aeRaw, 1, 5);
      if (ae === null) {
        return { ok: false, code: 'OUT_OF_RANGE', error: 'Námaha aktivity musí byť celé číslo 1–5.' };
      }
      patch.activityEffort = ae;
    }
  }

  var apnKey = hasOwn.call(input, 'activityPainNote') ? 'activityPainNote' : (hasOwn.call(input, 'activity_pain_note') ? 'activity_pain_note' : null);
  if (apnKey) {
    var apnRaw = input[apnKey];
    if (apnRaw === null || apnRaw === '') {
      patch.activityPainNote = null;
    } else {
      var apn = sanitizeTextForSheet(apnRaw, 200);
      patch.activityPainNote = apn || null;
    }
  }

  return { ok: true, patch: patch };
}

function normalizeSexOrEmpty(raw) {
  if (raw === null || raw === undefined) return '';
  var s = String(raw).trim();
  if (!s) return '';
  var norm = normalizeHeaderKey(s);
  if (!norm || norm === 'none' || norm === 'unspecified' || norm === 'neuvedene') return '';
  if (norm === 'male' || norm === 'm' || norm === 'muz') return 'male';
  if (norm === 'female' || norm === 'f' || norm === 'z' || norm === 'zena') return 'female';
  if (norm === 'other' || norm === 'ine' || norm === 'x') return 'other';
  return '';
}

function parseSexStrict(raw) {
  if (raw === null || raw === undefined) return { valid: true, value: '' };
  var s = String(raw).trim();
  if (!s) return { valid: true, value: '' };
  var norm = normalizeHeaderKey(s);
  if (!norm || norm === 'none' || norm === 'unspecified' || norm === 'neuvedene') {
    return { valid: true, value: '' };
  }
  var mapped = normalizeSexOrEmpty(s);
  if (!mapped) {
    return { valid: false, value: '' };
  }
  return { valid: true, value: mapped };
}

function validateConfigPatch(rawInput, currentCfg) {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný objekt konfigurácie.' };
  }

  var stepCap = currentCfg && typeof currentCfg.maxSteps === 'number' && currentCfg.maxSteps > 0
    ? Math.round(currentCfg.maxSteps)
    : DEFAULT_MAX_STEPS;

  var rawMaxSteps = rawInput.max_steps !== undefined ? rawInput.max_steps : rawInput.maxSteps;
  if (rawMaxSteps !== undefined && rawMaxSteps !== null && rawMaxSteps !== '') {
    var preMaxSteps = parseBoundedInt(rawMaxSteps, 1000, 500000);
    if (preMaxSteps !== null) {
      stepCap = preMaxSteps;
    }
  }

  var aliasMap = {
    client_label: 'client_label',
    clientlabel: 'client_label',
    goal_type: 'goal_type',
    goaltype: 'goal_type',
    goal: 'goal_type',
    start_weight_kg: 'start_weight_kg',
    startweightkg: 'start_weight_kg',
    target_weight_kg: 'target_weight_kg',
    targetweightkg: 'target_weight_kg',
    height_cm: 'height_cm',
    heightcm: 'height_cm',
    birth_year: 'birth_year',
    birthyear: 'birth_year',
    sex: 'sex',
    goal_steps: 'goal_steps',
    goalsteps: 'goal_steps',
    steps: 'goal_steps',
    max_steps: 'max_steps',
    maxsteps: 'max_steps',
    goal_kcal: 'goal_kcal',
    goalkcal: 'goal_kcal',
    maintenance_kcal: 'maintenance_kcal',
    maintenancekcal: 'maintenance_kcal',
    goal_protein_g: 'goal_protein_g',
    goalproteing: 'goal_protein_g',
    protein_min_g: 'protein_min_g',
    proteinming: 'protein_min_g',
    protein_max_g: 'protein_max_g',
    proteinmaxg: 'protein_max_g',
    enabled_modules: 'enabled_modules',
    enabledmodules: 'enabled_modules',
    module_order: 'moduleOrder',
    moduleorder: 'moduleOrder',
    meal_mode: 'meal_structure',
    mealmode: 'meal_structure',
    meal_structure: 'meal_structure',
    mealstructure: 'meal_structure',
    diet_mode: 'diet_mode',
    dietmode: 'diet_mode',
    activity_profile: 'activity_profile',
    activityprofile: 'activity_profile',
    restaurant_lunch_mode: 'restaurant_lunch_mode',
    restaurantlunchmode: 'restaurant_lunch_mode',
    restaurant_lunch_per_week: 'restaurant_lunch_per_week',
    restaurantlunchperweek: 'restaurant_lunch_per_week',
    adherence_min_days_14: 'adherence_min_days_14',
    adherencemindays14: 'adherence_min_days_14',
    whey_available: 'whey_available',
    wheyavailable: 'whey_available',
    planned_workouts_per_week: 'planned_workouts_per_week',
    plannedworkoutsperweek: 'planned_workouts_per_week',
    training_split: 'training_split',
    trainingsplit: 'training_split',
    workout_labels: 'workout_labels',
    workoutlabels: 'workout_labels',
    coach_tone: 'coach_tone',
    coachtone: 'coach_tone',
    report_folder_id: 'report_folder_id',
    reportfolderid: 'report_folder_id',
    report_email: 'report_email',
    reportemail: 'report_email'
  };

  var configUpdates = {};
  var moduleOrder = null;
  var ignoredKeys = [];
  var inputKeys = Object.keys(rawInput);

  for (var i = 0; i < inputKeys.length; i++) {
    var rawKey = inputKeys[i];
    var normKey = normalizeHeaderKey(rawKey).replace(/_/g, '');
    var canonical = aliasMap[normalizeHeaderKey(rawKey)] || aliasMap[normKey] || null;
    if (!canonical) {
      ignoredKeys.push(rawKey);
      continue;
    }

    var val = rawInput[rawKey];
    if (canonical === 'client_label') {
      configUpdates.client_label = (val === null || val === undefined || val === '') ? '' : sanitizeTextForSheet(val, 60);
    } else if (canonical === 'goal_type') {
      if (val === null || val === undefined || val === '') continue;
      var gt = _normalizeEnum(val, ALLOWED_GOAL_TYPES, null);
      if (!gt) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný typ cieľa (redukcia, rekompozicia, objem, udrzanie).' };
      configUpdates.goal_type = gt;
    } else if (canonical === 'start_weight_kg') {
      if (val === null || val === undefined || val === '') configUpdates.start_weight_kg = '';
      else {
        var sw = parseBoundedFloat1(val, 30.0, 250.0);
        if (sw === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Počiatočná hmotnosť musí byť 30,0–250,0 kg.' };
        configUpdates.start_weight_kg = sw;
      }
    } else if (canonical === 'target_weight_kg') {
      if (val === null || val === undefined || val === '') configUpdates.target_weight_kg = '';
      else {
        var tw = parseBoundedFloat1(val, 30.0, 250.0);
        if (tw === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Cieľová hmotnosť musí byť 30,0–250,0 kg.' };
        configUpdates.target_weight_kg = tw;
      }
    } else if (canonical === 'height_cm') {
      if (val === null || val === undefined || val === '') configUpdates.height_cm = '';
      else {
        var hc = parseBoundedInt(val, 100, 250);
        if (hc === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Výška musí byť celé číslo 100–250 cm.' };
        configUpdates.height_cm = hc;
      }
    } else if (canonical === 'birth_year') {
      if (val === null || val === undefined || val === '') configUpdates.birth_year = '';
      else {
        var by = parseBoundedInt(val, 1920, 2020);
        if (by === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Rok narodenia musí byť celé číslo 1920–2020.' };
        configUpdates.birth_year = by;
      }
    } else if (canonical === 'sex') {
      var parsedSex = parseSexStrict(val);
      if (!parsedSex.valid) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatné pohlavie (male, female, other alebo prázdne).' };
      configUpdates.sex = parsedSex.value;
    } else if (canonical === 'goal_steps') {
      if (val === null || val === undefined || val === '') continue;
      var gs = parseBoundedInt(val, 100, stepCap);
      if (gs === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Cieľ krokov musí byť celé číslo 100–' + stepCap + '.' };
      configUpdates.goal_steps = gs;
    } else if (canonical === 'max_steps') {
      if (val === null || val === undefined || val === '') continue;
      var msCap = parseBoundedInt(val, 1000, 500000);
      if (msCap === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Maximum krokov musí byť celé číslo 1000–500000.' };
      configUpdates.max_steps = msCap;
    } else if (canonical === 'goal_kcal') {
      if (val === null || val === undefined || val === '') continue;
      var gk = parseBoundedInt(val, 500, 12000);
      if (gk === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Cieľ kalórií musí byť celé číslo 500–12000 kcal.' };
      configUpdates.goal_kcal = gk;
    } else if (canonical === 'maintenance_kcal') {
      if (val === null || val === undefined || val === '') configUpdates.maintenance_kcal = '';
      else {
        var mk = parseBoundedInt(val, 500, 12000);
        if (mk === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Udržiavacie kalórie musia byť celé číslo 500–12000 kcal.' };
        configUpdates.maintenance_kcal = mk;
      }
    } else if (canonical === 'goal_protein_g') {
      if (val === null || val === undefined || val === '') continue;
      var gp = parseBoundedInt(val, 20, 500);
      if (gp === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Cieľ bielkovín musí byť celé číslo 20–500 g.' };
      configUpdates.goal_protein_g = gp;
    } else if (canonical === 'protein_min_g') {
      if (val === null || val === undefined || val === '') configUpdates.protein_min_g = '';
      else {
        var pmin = parseBoundedInt(val, 20, 500);
        if (pmin === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Minimum bielkovín musí byť 20–500 g.' };
        configUpdates.protein_min_g = pmin;
      }
    } else if (canonical === 'protein_max_g') {
      if (val === null || val === undefined || val === '') configUpdates.protein_max_g = '';
      else {
        var pmax = parseBoundedInt(val, 20, 500);
        if (pmax === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Maximum bielkovín musí byť 20–500 g.' };
        configUpdates.protein_max_g = pmax;
      }
    } else if (canonical === 'enabled_modules') {
      var list = Array.isArray(val) ? val : (typeof val === 'string' ? val.split(',') : null);
      if (!list) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný zoznam sledovaných modulov.' };
      var cleanMods = [];
      for (var m = 0; m < list.length; m++) {
        var mid = normalizeHeaderKey(list[m]);
        if (mid && ALLOWED_MODULES.indexOf(mid) !== -1 && cleanMods.indexOf(mid) === -1) cleanMods.push(mid);
      }
      if (cleanMods.length === 0) return { ok: false, code: 'INVALID_CONFIG', error: 'Aspoň jeden modul musí ostať zapnutý.' };
      configUpdates.enabled_modules = cleanMods.join(',');
    } else if (canonical === 'moduleOrder') {
      var orderList = Array.isArray(val) ? val : (typeof val === 'string' ? val.split(',') : null);
      if (!orderList) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatné poradie modulov.' };
      var cleanOrder = [];
      for (var o = 0; o < orderList.length; o++) {
        var oid = normalizeHeaderKey(orderList[o]);
        if (oid && ALLOWED_MODULES.indexOf(oid) !== -1 && cleanOrder.indexOf(oid) === -1) cleanOrder.push(oid);
      }
      for (var ao = 0; ao < ALLOWED_MODULES.length; ao++) {
        if (cleanOrder.indexOf(ALLOWED_MODULES[ao]) === -1) cleanOrder.push(ALLOWED_MODULES[ao]);
      }
      moduleOrder = cleanOrder;
    } else if (canonical === 'meal_structure') {
      if (val === null || val === undefined || val === '') continue;
      var ms = _normalizeEnum(val, ALLOWED_MEAL_STRUCTURES, null);
      if (!ms) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný režim jedla (batch_exact, hybrid_anchors, family_flexible).' };
      configUpdates.meal_structure = ms;
    } else if (canonical === 'diet_mode') {
      if (val === null || val === undefined || val === '') continue;
      var dm = _normalizeEnum(val, ALLOWED_DIET_MODES, null);
      if (!dm) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný stravovací režim (flat, carb_cycling, 5_2_maintenance).' };
      configUpdates.diet_mode = dm;
    } else if (canonical === 'activity_profile') {
      if (val === null || val === undefined || val === '') continue;
      var ap = _normalizeEnum(val, ALLOWED_ACTIVITY_PROFILES, null);
      if (!ap) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný profil pohybu (gym, home_light, steps_only, other_sport).' };
      configUpdates.activity_profile = ap;
    } else if (canonical === 'restaurant_lunch_mode') {
      if (val === null || val === undefined || val === '') continue;
      var rlm = _normalizeEnum(val, ALLOWED_RESTAURANT_LUNCH_MODES, null);
      if (!rlm) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný režim reštauračných obedov (none, occasional, regular).' };
      configUpdates.restaurant_lunch_mode = rlm;
    } else if (canonical === 'restaurant_lunch_per_week') {
      if (val === null || val === undefined || val === '') configUpdates.restaurant_lunch_per_week = '';
      else {
        var rlpw = parseBoundedInt(val, 0, 14);
        if (rlpw === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Počet reštauračných obedov za týždeň musí byť 0–14.' };
        configUpdates.restaurant_lunch_per_week = rlpw;
      }
    } else if (canonical === 'adherence_min_days_14') {
      if (val === null || val === undefined || val === '') continue;
      var amd = parseBoundedInt(val, 1, 14);
      if (amd === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Minimálny počet dní v režime za 14 dní musí byť 1–14.' };
      configUpdates.adherence_min_days_14 = amd;
    } else if (canonical === 'whey_available') {
      if (val === null || val === undefined || val === '') continue;
      if (typeof val === 'boolean') configUpdates.whey_available = val;
      else {
        var wStr = String(val).trim().toLowerCase();
        if (wStr === 'true' || wStr === '1' || wStr === 'ano' || wStr === 'áno' || wStr === 'yes') configUpdates.whey_available = true;
        else if (wStr === 'false' || wStr === '0' || wStr === 'nie' || wStr === 'no') configUpdates.whey_available = false;
        else return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatná hodnota pre proteínový doplnok (true/false).' };
      }
    } else if (canonical === 'planned_workouts_per_week') {
      if (val === null || val === undefined || val === '') continue;
      var pw = parseBoundedInt(val, 0, 14);
      if (pw === null) return { ok: false, code: 'INVALID_CONFIG', error: 'Plánované tréningy musia byť celé číslo 0–14.' };
      configUpdates.planned_workouts_per_week = pw;
    } else if (canonical === 'training_split') {
      configUpdates.training_split = (val === null || val === undefined || val === '') ? '' : sanitizeTextForSheet(val, 60);
    } else if (canonical === 'workout_labels') {
      if (val === null || val === undefined || val === '') continue;
      var rawLabels = Array.isArray(val) ? val : String(val).split(',');
      var cleanLabels = [];
      for (var wl = 0; wl < rawLabels.length; wl++) {
        var cleanedLbl = sanitizeTextForSheet(rawLabels[wl], 60);
        if (cleanedLbl && cleanLabels.indexOf(cleanedLbl) === -1) {
          cleanLabels.push(cleanedLbl);
          if (cleanLabels.length >= 12) break;
        }
      }
      if (cleanLabels.length > 0) configUpdates.workout_labels = cleanLabels.join(',');
    } else if (canonical === 'coach_tone') {
      if (val === null || val === undefined || val === '') continue;
      var ct = _normalizeEnum(val, ALLOWED_COACH_TONES, null);
      if (!ct) return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatný tón kouča (kombinovany, podporny, analyticky, ultra_prisny).' };
      configUpdates.coach_tone = ct;
    } else if (canonical === 'report_folder_id') {
      if (val === null || val === undefined || val === '') configUpdates.report_folder_id = '';
      else {
        var fid = String(val).trim();
        if (!/^[a-zA-Z0-9_][a-zA-Z0-9_-]{9,127}$/.test(fid)) {
          return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatné ID priečinka Google Drive (10–128 znakov A-Z, 0-9, _, -).' };
        }
        configUpdates.report_folder_id = fid;
      }
    } else if (canonical === 'report_email') {
      if (val === null || val === undefined || val === '') configUpdates.report_email = '';
      else {
        var eml = String(val).trim();
        if (eml.length > 120 || !/^[^\s@=+\-]+[^\s@]*@[^\s@]+\.[^\s@]+$/.test(eml)) {
          return { ok: false, code: 'INVALID_CONFIG', error: 'Neplatná e-mailová adresa pre reporty.' };
        }
        configUpdates.report_email = eml;
      }
    }
  }

  if (typeof configUpdates.protein_min_g === 'number' && typeof configUpdates.protein_max_g === 'number' &&
      configUpdates.protein_min_g > configUpdates.protein_max_g) {
    return { ok: false, code: 'INVALID_CONFIG', error: 'Minimum bielkovín nesmie byť vyššie ako maximum.' };
  }

  return {
    ok: true,
    configUpdates: configUpdates,
    moduleOrder: moduleOrder,
    ignoredKeys: ignoredKeys
  };
}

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
  var workoutLabel = wlRaw === '' || wlRaw === null || wlRaw === undefined ? null : sanitizeTextForSheet(wlRaw, 60) || null;
  var mcRaw = cell('meal_codes');
  var mealCodes = mcRaw === '' || mcRaw === null || mcRaw === undefined ? null : sanitizeTextForSheet(mcRaw, 120) || null;
  var ntRaw = cell('note');
  var note = ntRaw === '' || ntRaw === null || ntRaw === undefined ? null : sanitizeTextForSheet(ntRaw, DAY_NOTE_MAX_LEN) || null;
  var lmnRaw = cell('lunch_menu_note');
  var lunchMenuNote = lmnRaw === '' || lmnRaw === null || lmnRaw === undefined ? null : sanitizeTextForSheet(lmnRaw, 120) || null;
  var apnRaw = cell('activity_pain_note');
  var activityPainNote = apnRaw === '' || apnRaw === null || apnRaw === undefined ? null : sanitizeTextForSheet(apnRaw, 200) || null;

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
    menstruation: parseBooleanValue(cell('menstruation')),
    carbsG: parseBoundedInt(cell('carbs_g'), 0, 1500),
    fatG: parseBoundedInt(cell('fat_g'), 0, 500),
    mealCodes: mealCodes,
    note: note,
    dayKind: _normalizeEnum(cell('day_kind'), ALLOWED_DAY_KINDS, null),
    anchorBreakfast: _normalizeEnum(cell('anchor_breakfast'), ALLOWED_ANCHOR_MODES, null),
    anchorDinner: _normalizeEnum(cell('anchor_dinner'), ALLOWED_ANCHOR_MODES, null),
    lunchSource: _normalizeEnum(cell('lunch_source'), ALLOWED_LUNCH_SOURCES, null),
    lunchFlags: _parseLunchFlagsList(cell('lunch_flags')),
    lunchMenuNote: lunchMenuNote,
    kcalLow: parseBoundedInt(cell('kcal_low'), 0, 12000),
    kcalHigh: parseBoundedInt(cell('kcal_high'), 0, 12000),
    kcalConfidence: _normalizeEnum(cell('kcal_confidence'), ALLOWED_KCAL_CONFIDENCES, null),
    activityDurationMin: parseBoundedInt(cell('activity_duration_min'), 1, 600),
    activityEffort: parseBoundedInt(cell('activity_effort'), 1, 5),
    activityPainNote: activityPainNote
  };

  return { dateKey: dateKey, fields: fields };
}

function parseSetsRows(rows, headerMap, fromKey, toKey, timezone) {
  var list = Array.isArray(rows) ? rows : [];
  var colMap = headerMap && headerMap.map ? headerMap.map : (headerMap || {});
  var validFrom = typeof fromKey === 'string' && isValidDateKey(fromKey) ? fromKey : null;
  var validTo = typeof toKey === 'string' && isValidDateKey(toKey) ? toKey : null;
  var result = [];

  if (colMap.date === undefined) return result;

  for (var i = 0; i < list.length; i++) {
    var row = list[i];
    if (!Array.isArray(row)) continue;

    function cell(canonical) {
      var idx = colMap[canonical];
      if (idx === undefined || idx < 0 || idx >= row.length) return '';
      return row[idx];
    }

    var dateKey = parseDateKey(cell('date'), timezone);
    if (!dateKey) continue;
    if (validFrom && dateKey < validFrom) continue;
    if (validTo && dateKey > validTo) continue;

    var exerciseName = sanitizeTextForSheet(cell('exercise_name'), 80);
    if (!exerciseName) continue;

    var setType = normalizeSetType(cell('set_type')) || 'working';
    var loadKg = parseBoundedFloat1(cell('load_kg'), 0, 500);
    var reps = parseBoundedInt(cell('reps'), 0, 200);
    var exerciseOrder = parseBoundedInt(cell('exercise_order'), 1, 99);
    var setNo = parseBoundedInt(cell('set_no'), 1, 99);
    var rir = parseBoundedFloat1(cell('rir'), 0, 10);
    var rpe = parseBoundedFloat1(cell('rpe'), 1, 10);
    var restSec = parseBoundedInt(cell('rest_sec'), 0, 1200);

    var workoutLabel = sanitizeTextForSheet(cell('workout_label'), 60);
    var sessionId = sanitizeTextForSheet(cell('session_id'), 80);
    if (!sessionId) {
      sessionId = dateKey + '_' + (normalizeHeaderKey(workoutLabel) || 'training').slice(0, 40);
    }

    result.push({
      dateKey: dateKey,
      sessionId: sessionId,
      workoutLabel: workoutLabel,
      exerciseOrder: exerciseOrder !== null ? exerciseOrder : 1,
      exerciseName: exerciseName,
      muscleGroup: sanitizeTextForSheet(cell('muscle_group'), 40),
      equipment: sanitizeTextForSheet(cell('equipment'), 60),
      equipmentSetting: sanitizeTextForSheet(cell('equipment_setting'), 60),
      setType: setType,
      setNo: setNo !== null ? setNo : 1,
      loadKg: loadKg,
      reps: reps !== null ? reps : 0,
      targetReps: _parseTargetRepsCell(cell('target_reps'), timezone),
      rir: rir,
      rpe: rpe,
      restSec: restSec,
      note: sanitizeTextForSheet(cell('note'), 200)
    });
  }

  return result;
}

function parseProgramRows(rows, headerMap, timezone) {
  var list = Array.isArray(rows) ? rows : [];
  var colMap = headerMap && headerMap.map ? headerMap.map : (headerMap || {});
  var byWorkout = {};
  var labels = [];

  if (colMap.workout_label === undefined || colMap.exercise_name === undefined) {
    return { byWorkout: byWorkout, labels: labels };
  }

  for (var i = 0; i < list.length; i++) {
    var row = list[i];
    if (!Array.isArray(row)) continue;

    function cell(canonical) {
      var idx = colMap[canonical];
      if (idx === undefined || idx < 0 || idx >= row.length) return '';
      return row[idx];
    }

    var workoutLabel = _sanitizeDisplayString(cell('workout_label'), 60, '');
    var exerciseName = _sanitizeDisplayString(cell('exercise_name'), 80, '');
    if (!workoutLabel || !exerciseName) continue;

    if (!byWorkout[workoutLabel]) {
      byWorkout[workoutLabel] = [];
      labels.push(workoutLabel);
    }

    var order = parseBoundedInt(cell('exercise_order'), 1, 99);
    byWorkout[workoutLabel].push({
      workoutLabel: workoutLabel,
      plannedDay: _sanitizeDisplayString(cell('planned_day'), 40, ''),
      exerciseOrder: order !== null ? order : (byWorkout[workoutLabel].length + 1),
      exerciseName: exerciseName,
      muscleGroup: _sanitizeDisplayString(cell('muscle_group'), 40, ''),
      equipment: _sanitizeDisplayString(cell('equipment'), 60, ''),
      equipmentSetting: _sanitizeDisplayString(cell('equipment_setting'), 60, ''),
      warmupRule: _sanitizeDisplayString(cell('warmup_rule'), 120, ''),
      targetSets: parseBoundedInt(cell('target_sets'), 1, 30),
      targetReps: _parseTargetRepsCell(cell('target_reps'), timezone),
      targetRir: parseBoundedFloat1(cell('target_rir'), 0, 10),
      targetRpe: parseBoundedFloat1(cell('target_rpe'), 1, 10),
      restSec: parseBoundedInt(cell('rest_sec'), 0, 1200),
      tempo: _sanitizeDisplayString(cell('tempo'), 30, ''),
      progressionRule: _sanitizeDisplayString(cell('progression_rule'), 120, ''),
      alternativeExercise: _sanitizeDisplayString(cell('alternative_exercise'), 80, ''),
      note: _sanitizeDisplayString(cell('note'), 200, '')
    });
  }

  for (var j = 0; j < labels.length; j++) {
    byWorkout[labels[j]].sort(function(a, b) {
      return a.exerciseOrder - b.exerciseOrder;
    });
  }

  return { byWorkout: byWorkout, labels: labels };
}

function groupSetsIntoSessions(sets) {
  var list = Array.isArray(sets) ? sets : [];
  var sessionMap = {};
  var sessionKeys = [];

  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    if (!s || !s.dateKey) continue;
    var sid = s.sessionId || (s.dateKey + '_' + (normalizeHeaderKey(s.workoutLabel) || 'training').slice(0, 40));
    var key = s.dateKey + '|' + sid;
    if (!sessionMap[key]) {
      sessionMap[key] = {
        sessionId: sid,
        dateKey: s.dateKey,
        workoutLabel: s.workoutLabel || '',
        workingSetsCount: 0,
        totalSetsCount: 0,
        workingVolumeKg: 0,
        _exMap: {},
        _exKeys: []
      };
      sessionKeys.push(key);
    }

    var ses = sessionMap[key];
    if (!ses.workoutLabel && s.workoutLabel) ses.workoutLabel = s.workoutLabel;
    ses.totalSetsCount += 1;
    var load = typeof s.loadKg === 'number' && isFinite(s.loadKg) ? s.loadKg : 0;
    var reps = typeof s.reps === 'number' && isFinite(s.reps) ? s.reps : 0;
    if (s.setType === 'working') {
      ses.workingSetsCount += 1;
      ses.workingVolumeKg += load * reps;
    }

    var exOrder = typeof s.exerciseOrder === 'number' && isFinite(s.exerciseOrder) ? s.exerciseOrder : 1;
    var exKey = exOrder + '|' + s.exerciseName;
    if (!ses._exMap[exKey]) {
      ses._exMap[exKey] = {
        exerciseOrder: exOrder,
        exerciseName: s.exerciseName,
        muscleGroup: s.muscleGroup || '',
        equipment: s.equipment || '',
        equipmentSetting: s.equipmentSetting || '',
        targetReps: s.targetReps || '',
        restSec: typeof s.restSec === 'number' && isFinite(s.restSec) ? s.restSec : null,
        sets: []
      };
      ses._exKeys.push(exKey);
    }
    ses._exMap[exKey].sets.push({
      setType: s.setType,
      setNo: s.setNo,
      loadKg: load,
      reps: reps,
      targetReps: s.targetReps || '',
      rir: typeof s.rir === 'number' && isFinite(s.rir) ? s.rir : null,
      rpe: typeof s.rpe === 'number' && isFinite(s.rpe) ? s.rpe : null,
      restSec: typeof s.restSec === 'number' && isFinite(s.restSec) ? s.restSec : null,
      note: s.note || ''
    });
  }

  var sessions = [];
  for (var j = 0; j < sessionKeys.length; j++) {
    var item = sessionMap[sessionKeys[j]];
    var exercises = [];
    for (var e = 0; e < item._exKeys.length; e++) {
      var ex = item._exMap[item._exKeys[e]];
      var setTypeOrder = { warmup: 0, working: 1, backoff: 2, drop: 3 };
      ex.sets.sort(function(a, b) {
        var oa = setTypeOrder[a.setType] !== undefined ? setTypeOrder[a.setType] : 1;
        var ob = setTypeOrder[b.setType] !== undefined ? setTypeOrder[b.setType] : 1;
        if (oa !== ob) return oa - ob;
        return a.setNo - b.setNo;
      });
      exercises.push(ex);
    }
    exercises.sort(function(a, b) { return a.exerciseOrder - b.exerciseOrder; });
    sessions.push({
      sessionId: item.sessionId,
      dateKey: item.dateKey,
      workoutLabel: item.workoutLabel,
      workingSetsCount: item.workingSetsCount,
      totalSetsCount: item.totalSetsCount,
      workingVolumeKg: Math.round(item.workingVolumeKg * 10) / 10,
      exercises: exercises
    });
  }

  sessions.sort(function(a, b) {
    if (a.dateKey !== b.dateKey) return a.dateKey > b.dateKey ? -1 : 1;
    return a.sessionId > b.sessionId ? -1 : (a.sessionId < b.sessionId ? 1 : 0);
  });

  return sessions;
}

function validateTrainingSession(session, dateKey) {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatný objekt tréningového sedenia.' };
  }
  if (!isValidDateKey(dateKey)) {
    return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatný dátum tréningu.' };
  }

  var hasOwn = Object.prototype.hasOwnProperty;
  var wlRaw = hasOwn.call(session, 'workoutLabel')
    ? session.workoutLabel
    : (hasOwn.call(session, 'workout_label') ? session.workout_label : '');
  var workoutLabel = sanitizeTextForSheet(wlRaw, 60);
  if (!workoutLabel) {
    return { ok: false, code: 'INVALID_TRAINING', error: 'Chýba názov tréningovej jednotky.' };
  }

  var sidKey = hasOwn.call(session, 'sessionId') ? 'sessionId' : (hasOwn.call(session, 'session_id') ? 'session_id' : null);
  var sessionId = '';
  if (sidKey) {
    var sidRaw = session[sidKey];
    if (sidRaw !== null && sidRaw !== undefined && sidRaw !== '') {
      if (typeof sidRaw !== 'string' && typeof sidRaw !== 'number') {
        return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatný identifikátor sedenia.' };
      }
      sessionId = sanitizeTextForSheet(sidRaw, 80);
    }
  }
  if (!sessionId) {
    sessionId = dateKey + '_' + (normalizeHeaderKey(workoutLabel) || 'training').slice(0, 40);
  }

  var rawSets = Array.isArray(session.sets) ? session.sets : null;
  if (!rawSets && Array.isArray(session.exercises)) {
    rawSets = [];
    for (var ei = 0; ei < session.exercises.length; ei++) {
      var exObj = session.exercises[ei];
      if (!exObj || typeof exObj !== 'object' || !Array.isArray(exObj.sets)) {
        return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatná štruktúra cvikov v tréningu.' };
      }
      for (var si = 0; si < exObj.sets.length; si++) {
        var innerSet = exObj.sets[si];
        if (!innerSet || typeof innerSet !== 'object') {
          return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatný záznam série.' };
        }
        rawSets.push({
          exerciseOrder: hasOwn.call(innerSet, 'exerciseOrder') ? innerSet.exerciseOrder : (hasOwn.call(innerSet, 'exercise_order') ? innerSet.exercise_order : (hasOwn.call(exObj, 'exerciseOrder') ? exObj.exerciseOrder : (hasOwn.call(exObj, 'exercise_order') ? exObj.exercise_order : ei + 1))),
          exerciseName: hasOwn.call(innerSet, 'exerciseName') ? innerSet.exerciseName : (hasOwn.call(innerSet, 'exercise_name') ? innerSet.exercise_name : (hasOwn.call(exObj, 'exerciseName') ? exObj.exerciseName : exObj.exercise_name)),
          muscleGroup: hasOwn.call(innerSet, 'muscleGroup') ? innerSet.muscleGroup : (hasOwn.call(innerSet, 'muscle_group') ? innerSet.muscle_group : (hasOwn.call(exObj, 'muscleGroup') ? exObj.muscleGroup : exObj.muscle_group)),
          equipment: hasOwn.call(innerSet, 'equipment') ? innerSet.equipment : exObj.equipment,
          equipmentSetting: hasOwn.call(innerSet, 'equipmentSetting') ? innerSet.equipmentSetting : (hasOwn.call(innerSet, 'equipment_setting') ? innerSet.equipment_setting : (hasOwn.call(exObj, 'equipmentSetting') ? exObj.equipmentSetting : exObj.equipment_setting)),
          targetReps: hasOwn.call(innerSet, 'targetReps') ? innerSet.targetReps : (hasOwn.call(innerSet, 'target_reps') ? innerSet.target_reps : (hasOwn.call(exObj, 'targetReps') ? exObj.targetReps : exObj.target_reps)),
          setType: hasOwn.call(innerSet, 'setType') ? innerSet.setType : innerSet.set_type,
          setNo: hasOwn.call(innerSet, 'setNo') ? innerSet.setNo : (hasOwn.call(innerSet, 'set_no') ? innerSet.set_no : si + 1),
          loadKg: hasOwn.call(innerSet, 'loadKg') ? innerSet.loadKg : innerSet.load_kg,
          reps: innerSet.reps,
          rir: innerSet.rir,
          rpe: innerSet.rpe,
          restSec: hasOwn.call(innerSet, 'restSec') ? innerSet.restSec : (hasOwn.call(innerSet, 'rest_sec') ? innerSet.rest_sec : (hasOwn.call(exObj, 'restSec') ? exObj.restSec : exObj.rest_sec)),
          note: innerSet.note
        });
      }
    }
  }

  if (!rawSets || rawSets.length === 0) {
    return { ok: false, code: 'INVALID_TRAINING', error: 'Tréning musí obsahovať aspoň jednu sériu.' };
  }
  if (rawSets.length > MAX_SETS_PER_SESSION) {
    return { ok: false, code: 'INVALID_TRAINING', error: 'Tréning presahuje maximálny počet sérií (' + MAX_SETS_PER_SESSION + ').' };
  }

  var normalizedSets = [];
  var workingSetsCount = 0;
  var workingVolumeKg = 0;
  var setNoCounters = {};

  for (var i = 0; i < rawSets.length; i++) {
    var st = rawSets[i];
    if (!st || typeof st !== 'object' || Array.isArray(st)) {
      return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatný riadok série (#' + (i + 1) + ').' };
    }

    var exNameRaw = hasOwn.call(st, 'exerciseName') ? st.exerciseName : (hasOwn.call(st, 'exercise_name') ? st.exercise_name : '');
    var exerciseName = sanitizeTextForSheet(exNameRaw, 80);
    if (!exerciseName) return { ok: false, code: 'INVALID_TRAINING', error: 'Chýba názov cviku v sérii #' + (i + 1) + '.' };

    var exOrderKey = hasOwn.call(st, 'exerciseOrder') ? 'exerciseOrder' : (hasOwn.call(st, 'exercise_order') ? 'exercise_order' : null);
    var exerciseOrder = 1;
    if (exOrderKey && st[exOrderKey] !== null && st[exOrderKey] !== undefined && st[exOrderKey] !== '') {
      var parsedExOrder = parseBoundedInt(st[exOrderKey], 1, 99);
      if (parsedExOrder === null) return { ok: false, code: 'INVALID_TRAINING', error: 'Poradie cviku musí byť celé číslo 1–99.' };
      exerciseOrder = parsedExOrder;
    }

    var setTypeKey = hasOwn.call(st, 'setType') ? 'setType' : (hasOwn.call(st, 'set_type') ? 'set_type' : null);
    var setType = 'working';
    if (setTypeKey && st[setTypeKey] !== null && st[setTypeKey] !== undefined && st[setTypeKey] !== '') {
      var parsedType = normalizeSetType(st[setTypeKey]);
      if (!parsedType) return { ok: false, code: 'INVALID_TRAINING', error: 'Neplatný typ série (povolené: working, warmup, backoff, drop).' };
      setType = parsedType;
    }

    var counterKey = exerciseOrder + '|' + exerciseName + '|' + setType;
    setNoCounters[counterKey] = (setNoCounters[counterKey] || 0) + 1;

    var setNoKey = hasOwn.call(st, 'setNo') ? 'setNo' : (hasOwn.call(st, 'set_no') ? 'set_no' : null);
    var setNo = setNoCounters[counterKey];
    if (setNoKey && st[setNoKey] !== null && st[setNoKey] !== undefined && st[setNoKey] !== '') {
      var parsedSetNo = parseBoundedInt(st[setNoKey], 1, 99);
      if (parsedSetNo === null) return { ok: false, code: 'INVALID_TRAINING', error: 'Číslo série musí byť celé číslo 1–99.' };
      setNo = parsedSetNo;
    }

    var loadKey = hasOwn.call(st, 'loadKg') ? 'loadKg' : (hasOwn.call(st, 'load_kg') ? 'load_kg' : null);
    if (!loadKey || st[loadKey] === null || st[loadKey] === undefined || st[loadKey] === '') {
      return { ok: false, code: 'INVALID_TRAINING', error: 'Chýba záťaž (load_kg) v sérii #' + (i + 1) + '.' };
    }
    var loadKg = parseBoundedFloat1(st[loadKey], 0, 500);
    if (loadKg === null) return { ok: false, code: 'INVALID_TRAINING', error: 'Záťaž musí byť v rozsahu 0–500 kg.' };

    if (!hasOwn.call(st, 'reps') || st.reps === null || st.reps === undefined || st.reps === '') {
      return { ok: false, code: 'INVALID_TRAINING', error: 'Chýbajú opakovania (reps) v sérii #' + (i + 1) + '.' };
    }
    var reps = parseBoundedInt(st.reps, 0, 200);
    if (reps === null) return { ok: false, code: 'INVALID_TRAINING', error: 'Počet opakovaní musí byť celé číslo 0–200.' };

    var rir = null;
    if (hasOwn.call(st, 'rir') && st.rir !== null && st.rir !== undefined && st.rir !== '') {
      rir = parseBoundedFloat1(st.rir, 0, 10);
      if (rir === null) return { ok: false, code: 'INVALID_TRAINING', error: 'RIR musí byť v rozsahu 0–10.' };
    }

    var rpe = null;
    if (hasOwn.call(st, 'rpe') && st.rpe !== null && st.rpe !== undefined && st.rpe !== '') {
      rpe = parseBoundedFloat1(st.rpe, 1, 10);
      if (rpe === null) return { ok: false, code: 'INVALID_TRAINING', error: 'RPE musí byť v rozsahu 1–10.' };
    }

    var restKey = hasOwn.call(st, 'restSec') ? 'restSec' : (hasOwn.call(st, 'rest_sec') ? 'rest_sec' : null);
    var restSec = null;
    if (restKey && st[restKey] !== null && st[restKey] !== undefined && st[restKey] !== '') {
      restSec = parseBoundedInt(st[restKey], 0, 1200);
      if (restSec === null) return { ok: false, code: 'INVALID_TRAINING', error: 'Pauza (rest_sec) musí byť celé číslo 0–1200 s.' };
    }

    var mgRaw = hasOwn.call(st, 'muscleGroup') ? st.muscleGroup : (hasOwn.call(st, 'muscle_group') ? st.muscle_group : '');
    var eqSetRaw = hasOwn.call(st, 'equipmentSetting') ? st.equipmentSetting : (hasOwn.call(st, 'equipment_setting') ? st.equipment_setting : '');
    var trRaw = hasOwn.call(st, 'targetReps') ? st.targetReps : (hasOwn.call(st, 'target_reps') ? st.target_reps : '');

    var cleanSet = {
      dateKey: dateKey,
      sessionId: sessionId,
      workoutLabel: workoutLabel,
      exerciseOrder: exerciseOrder,
      exerciseName: exerciseName,
      muscleGroup: sanitizeTextForSheet(mgRaw, 40),
      equipment: sanitizeTextForSheet(st.equipment, 60),
      equipmentSetting: sanitizeTextForSheet(eqSetRaw, 60),
      setType: setType,
      setNo: setNo,
      loadKg: loadKg,
      reps: reps,
      targetReps: sanitizeTextForSheet(trRaw, 30),
      rir: rir,
      rpe: rpe,
      restSec: restSec,
      note: sanitizeTextForSheet(st.note, 200)
    };

    if (cleanSet.setType === 'working') {
      workingSetsCount += 1;
      workingVolumeKg += cleanSet.loadKg * cleanSet.reps;
    }
    normalizedSets.push(cleanSet);
  }

  return {
    ok: true,
    session: {
      sessionId: sessionId,
      dateKey: dateKey,
      workoutLabel: workoutLabel,
      sets: normalizedSets,
      workingSetsCount: workingSetsCount,
      totalSetsCount: normalizedSets.length,
      workingVolumeKg: Math.round(workingVolumeKg * 10) / 10
    }
  };
}

function normalizeOpId(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  var s = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(s)) return null;
  return s;
}

// ---------------------------------------------------------------------------
// Apps Script runtime helpers (SpreadsheetApp, DriveApp, PropertiesService, LockService)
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

function getSetsSpreadsheet(cfg) {
  var props = getScriptProps();
  var rawId = props.getProperty(SETS_SPREADSHEET_ID_PROP_KEY);
  var setsId = typeof rawId === 'string' ? rawId.trim() : '';
  if (setsId) {
    if (!/^[a-zA-Z0-9_-]{10,128}$/.test(setsId)) {
      throw new Error('Neplatné SETS_SPREADSHEET_ID v Script Properties.');
    }
    return SpreadsheetApp.openById(setsId);
  }
  return getSpreadsheet();
}

function getFoodDbSpreadsheet() {
  var props = getScriptProps();
  var rawId = props.getProperty(FOOD_DB_SPREADSHEET_ID_PROP_KEY);
  var foodId = typeof rawId === 'string' ? rawId.trim() : '';
  if (!foodId) {
    return {
      ok: false,
      code: 'FOOD_DB_NOT_CONFIGURED',
      error: 'Externá databáza potravín (FOOD_DB_SPREADSHEET_ID) nie je nastavená v Script Properties.'
    };
  }
  if (!/^[a-zA-Z0-9_-]{10,128}$/.test(foodId)) {
    return {
      ok: false,
      code: 'INVALID_FOOD_DB_ID',
      error: 'Neplatné FOOD_DB_SPREADSHEET_ID v Script Properties.'
    };
  }
  try {
    var foodSs = SpreadsheetApp.openById(foodId);
    if (!foodSs) {
      return {
        ok: false,
        code: 'FOOD_DB_ACCESS_DENIED',
        error: 'Nepodarilo sa otvoriť externú databázu potravín. Skontroluj oprávnenia.'
      };
    }
    return { ok: true, spreadsheet: foodSs };
  } catch (_) {
    return {
      ok: false,
      code: 'FOOD_DB_ACCESS_DENIED',
      error: 'Nepodarilo sa otvoriť externú databázu potravín. Skontroluj oprávnenia.'
    };
  }
}

function _getDriveFolderSafe(folderId) {
  if (!folderId || typeof DriveApp === 'undefined' || !DriveApp || typeof DriveApp.getFolderById !== 'function') {
    return null;
  }
  try {
    return DriveApp.getFolderById(folderId);
  } catch (_) {
    return null;
  }
}

function clearSheetDataRows(sheet) {
  if (!sheet) return 0;
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return 0;
  var count = lastRow - 1;
  sheet.getRange(2, 1, count, lastCol).clearContent();
  return count;
}

function backupSpreadsheets(cfg) {
  var resolvedCfg = cfg || loadAppConfig();
  var mainSs = getSpreadsheet();
  var setsSs = getSetsSpreadsheet(resolvedCfg);
  var ts = Utilities.formatDate(new Date(), resolvedCfg.timezone || DEFAULT_TIMEZONE, 'yyyy-MM-dd_HH-mm');
  var folder = _getDriveFolderSafe(resolvedCfg.reportFolderId);

  var mainFile = DriveApp.getFileById(mainSs.getId());
  var mainCopyName = 'BACKUP_' + ts + '_' + mainSs.getName();
  var mainCopy = folder ? mainFile.makeCopy(mainCopyName, folder) : mainFile.makeCopy(mainCopyName);

  var setsCopy = null;
  if (setsSs.getId() !== mainSs.getId()) {
    var setsFile = DriveApp.getFileById(setsSs.getId());
    var setsCopyName = 'BACKUP_' + ts + '_' + setsSs.getName();
    setsCopy = folder ? setsFile.makeCopy(setsCopyName, folder) : setsFile.makeCopy(setsCopyName);
  }

  return {
    timestamp: ts,
    trackerBackupId: mainCopy.getId(),
    trackerBackupUrl: mainCopy.getUrl(),
    setsBackupId: setsCopy ? setsCopy.getId() : null,
    setsBackupUrl: setsCopy ? setsCopy.getUrl() : null
  };
}

function _clearOpIdHistory(props) {
  var countRaw = props.getProperty(OP_ID_COUNT_KEY);
  var count = countRaw ? parseInt(countRaw, 10) : 0;
  if (!isFinite(count) || count < 0) count = 0;
  for (var i = 0; i < Math.max(count, 12); i++) {
    props.deleteProperty(OP_ID_CHUNK_PREFIX + i);
  }
  props.deleteProperty(OP_ID_COUNT_KEY);
}

function resetTrackerData(opts) {
  var options = opts || {};
  var cfg = loadAppConfig();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    throw new Error('Server je zaneprázdnený, skúste znova.');
  }

  try {
    var backup = options.createBackup ? backupSpreadsheets(cfg) : null;
    var mainSs = getSpreadsheet();
    var setsSs = getSetsSpreadsheet(cfg);

    var cleared = {};
    var mainSheets = [
      DATA_SHEET_NAME,
      BODY_MEASURES_SHEET_NAME,
      SETTINGS_HISTORY_SHEET_NAME,
      COACH_SUMMARY_SHEET_NAME
    ];
    for (var i = 0; i < mainSheets.length; i++) {
      var name = mainSheets[i];
      var sh = mainSs.getSheetByName(name);
      cleared[name] = clearSheetDataRows(sh);
    }

    var setsSh = setsSs.getSheetByName(SETS_SHEET_NAME);
    cleared[SETS_SHEET_NAME] = clearSheetDataRows(setsSh);

    var props = getScriptProps();
    if (options.clearOpIds !== false) {
      _clearOpIdHistory(props);
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      clearedRows: cleared,
      backup: backup
    };
  } finally {
    lock.releaseLock();
  }
}

function resetClientToBlankConfig(opts) {
  var options = opts || {};
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    throw new Error('Server je zaneprázdnený, skúste znova.');
  }

  try {
    var dataReset = resetTrackerData({
      clearOpIds: true,
      createBackup: options.createBackup !== false
    });

    var ss = getSpreadsheet();
    var cfgSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
    if (!cfgSheet) {
      cfgSheet = ss.insertSheet(CONFIG_SHEET_NAME);
      cfgSheet.getRange(1, 1, 1, 3).setValues([['key', 'value', 'description']]);
    }

    var rowMap = {};
    var lastRow = cfgSheet.getLastRow();
    if (lastRow >= 2) {
      var keys = cfgSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var r = 0; r < keys.length; r++) {
        var k = normalizeHeaderKey(keys[r][0]);
        if (k) rowMap[k] = r + 2;
      }
    }

    for (var i = 0; i < CONFIG_KEYS.length; i++) {
      var key = CONFIG_KEYS[i];
      var meta = CONFIG_TEMPLATE_ROWS[key] || { defaultValue: '', description: '' };
      if (rowMap[key]) {
        cfgSheet.getRange(rowMap[key], 2).setValue(meta.defaultValue);
      } else {
        var nextRow = cfgSheet.getLastRow() + 1;
        cfgSheet.getRange(nextRow, 1, 1, 3).setValues([[key, meta.defaultValue, meta.description]]);
      }
    }

    var props = getScriptProps();
    props.deleteProperty(MODULE_ORDER_PROP_KEY);
    props.deleteProperty(CONFIG_POPULATED_PROP_KEY);

    SpreadsheetApp.flush();
    return {
      ok: true,
      dataReset: dataReset,
      configResetKeys: CONFIG_KEYS.length
    };
  } finally {
    lock.releaseLock();
  }
}

function ensureDataNoteHeader(sheet) {
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return;
  var lastCol = sheet.getLastColumn();
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var resolved = resolveHeaderMap(headerRow);
  if (resolved.map.note === undefined) {
    sheet.getRange(1, lastCol + 1).setValue('note');
  }
}

function ensureDataSheet(ss) {
  var sheet = ss.getSheetByName(DATA_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(DATA_SHEET_NAME);
    sheet.getRange(1, 1, 1, DATA_HEADERS.length).setValues([DATA_HEADERS]);
    return sheet;
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, DATA_HEADERS.length).setValues([DATA_HEADERS]);
    return sheet;
  }
  ensureDataNoteHeader(sheet);
  return sheet;
}

function ensureNamedSheetWithHeaders(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    return sheet;
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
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
  var maintenanceKcal = parseBoundedInt(rawMap.maintenance_kcal, 500, 12000);
  var proteinMinG = parseBoundedInt(rawMap.protein_min_g, 20, 500);
  var proteinMaxG = parseBoundedInt(rawMap.protein_max_g, 20, 500);
  var goalProteinG = parseBoundedInt(rawMap.goal_protein_g, 20, 500);
  var startWeightKg = parseBoundedFloat1(rawMap.start_weight_kg, 30.0, 250.0);
  var targetWeightKg = parseBoundedFloat1(rawMap.target_weight_kg, 30.0, 250.0);
  var heightCm = parseBoundedInt(rawMap.height_cm, 100, 250);
  var birthYear = parseBoundedInt(rawMap.birth_year, 1920, 2020);
  var sex = normalizeSexOrEmpty(rawMap.sex);
  var plannedWorkouts = parseBoundedInt(rawMap.planned_workouts_per_week, 0, 14);
  var restaurantLunchPerWeek = parseBoundedInt(rawMap.restaurant_lunch_per_week, 0, 14);
  var adherenceMinDays14 = parseBoundedInt(rawMap.adherence_min_days_14, 1, 14);

  var resolvedMaxSteps = maxSteps !== null ? maxSteps : DEFAULT_MAX_STEPS;
  var resolvedGoalSteps = goalSteps !== null ? Math.min(goalSteps, resolvedMaxSteps) : DEFAULT_GOAL_STEPS;

  var clientLabelRaw = rawMap.client_label ? sanitizeTextForSheet(rawMap.client_label, 60) : '';
  if (clientLabelRaw.charAt(0) === "'") clientLabelRaw = clientLabelRaw.slice(1);

  var coachTone = _normalizeEnum(rawMap.coach_tone, ALLOWED_COACH_TONES, DEFAULT_COACH_TONE);
  var goalType = _sanitizeDisplayString(rawMap.goal_type, 40, DEFAULT_GOAL_TYPE);
  var activityProfile = _normalizeEnum(rawMap.activity_profile, ALLOWED_ACTIVITY_PROFILES, DEFAULT_ACTIVITY_PROFILE);
  var dietMode = _normalizeEnum(rawMap.diet_mode, ALLOWED_DIET_MODES, DEFAULT_DIET_MODE);
  var mealStructure = _normalizeEnum(rawMap.meal_structure, ALLOWED_MEAL_STRUCTURES, DEFAULT_MEAL_STRUCTURE);
  var restaurantLunchMode = _normalizeEnum(rawMap.restaurant_lunch_mode, ALLOWED_RESTAURANT_LUNCH_MODES, DEFAULT_RESTAURANT_LUNCH_MODE);
  var wheyAvailable = rawMap.whey_available === undefined || rawMap.whey_available === null || rawMap.whey_available === ''
    ? DEFAULT_WHEY_AVAILABLE
    : parseBooleanValue(rawMap.whey_available);
  var trainingSplit = _sanitizeDisplayString(rawMap.training_split, 60, DEFAULT_TRAINING_SPLIT);
  var workoutLabels = parseWorkoutLabels(rawMap.workout_labels);

  var reportFolderId = rawMap.report_folder_id ? String(rawMap.report_folder_id).trim() : '';
  if (reportFolderId && !/^[a-zA-Z0-9_-]{10,128}$/.test(reportFolderId)) reportFolderId = '';

  var reportEmail = rawMap.report_email ? String(rawMap.report_email).trim() : '';
  if (reportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reportEmail)) reportEmail = '';

  var storedModuleOrder = null;
  var rawModuleOrder = props.getProperty(MODULE_ORDER_PROP_KEY);
  if (rawModuleOrder) {
    try {
      var parsedOrder = JSON.parse(rawModuleOrder);
      if (Array.isArray(parsedOrder) && parsedOrder.length > 0) {
        var cleanOrder = [];
        for (var mo = 0; mo < parsedOrder.length; mo++) {
          var oid = normalizeHeaderKey(parsedOrder[mo]);
          if (oid && ALLOWED_MODULES.indexOf(oid) !== -1 && cleanOrder.indexOf(oid) === -1) cleanOrder.push(oid);
        }
        if (cleanOrder.length > 0) storedModuleOrder = cleanOrder;
      }
    } catch (_) {}
  }

  var resolvedGoalKcal = goalKcal !== null ? goalKcal : DEFAULT_GOAL_KCAL;
  var resolvedGoalProteinG = goalProteinG !== null ? goalProteinG : DEFAULT_GOAL_PROTEIN_G;
  var resolvedPlannedWorkouts = plannedWorkouts !== null ? plannedWorkouts : DEFAULT_PLANNED_WORKOUTS_PER_WEEK;
  var configPopulatedFlag = props.getProperty(CONFIG_POPULATED_PROP_KEY) === '1';
  var hasCustomConfigValues = Boolean(
    (clientLabelRaw && clientLabelRaw !== 'Klient') ||
    startWeightKg !== null ||
    targetWeightKg !== null ||
    heightCm !== null ||
    birthYear !== null ||
    Boolean(sex) ||
    maintenanceKcal !== null ||
    proteinMinG !== null ||
    proteinMaxG !== null ||
    resolvedGoalSteps !== DEFAULT_GOAL_STEPS ||
    resolvedMaxSteps !== DEFAULT_MAX_STEPS ||
    resolvedGoalKcal !== DEFAULT_GOAL_KCAL ||
    resolvedGoalProteinG !== DEFAULT_GOAL_PROTEIN_G ||
    activityProfile !== DEFAULT_ACTIVITY_PROFILE ||
    dietMode !== DEFAULT_DIET_MODE ||
    mealStructure !== DEFAULT_MEAL_STRUCTURE ||
    coachTone !== DEFAULT_COACH_TONE ||
    goalType !== DEFAULT_GOAL_TYPE ||
    resolvedPlannedWorkouts !== DEFAULT_PLANNED_WORKOUTS_PER_WEEK
  );

  return {
    clientLabel: clientLabelRaw,
    timezone: timezone,
    coachTone: coachTone,
    goalType: goalType,
    startWeightKg: startWeightKg,
    targetWeightKg: targetWeightKg,
    heightCm: heightCm,
    birthYear: birthYear,
    sex: sex,
    goalSteps: resolvedGoalSteps,
    maxSteps: resolvedMaxSteps,
    goalKcal: resolvedGoalKcal,
    maintenanceKcal: maintenanceKcal,
    proteinMinG: proteinMinG,
    proteinMaxG: proteinMaxG,
    goalProteinG: resolvedGoalProteinG,
    enabledModules: validateEnabledModules(rawMap.enabled_modules),
    moduleOrder: storedModuleOrder,
    configPopulated: configPopulatedFlag || hasCustomConfigValues,
    activityProfile: activityProfile,
    dietMode: dietMode,
    mealStructure: mealStructure,
    restaurantLunchMode: restaurantLunchMode,
    restaurantLunchPerWeek: restaurantLunchPerWeek !== null ? restaurantLunchPerWeek : DEFAULT_RESTAURANT_LUNCH_PER_WEEK,
    adherenceMinDays14: adherenceMinDays14 !== null ? adherenceMinDays14 : DEFAULT_ADHERENCE_MIN_DAYS_14,
    wheyAvailable: wheyAvailable,
    plannedWorkoutsPerWeek: resolvedPlannedWorkouts,
    trainingSplit: trainingSplit,
    workoutLabels: workoutLabels,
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
          if (typeof parsed[j] === 'string' && parsed[j]) all.push(parsed[j]);
        }
      }
    } catch (_) {}
    i++;
  }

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
  for (var i = 0; i < chunks.length; i++) updates[OP_ID_CHUNK_PREFIX + i] = chunks[i];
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
    return { colMap: {}, headerLength: 0, rowsByDate: {}, orderedRows: [], lastRow: lastRow, lastCol: lastCol };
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
      var entry = { dateKey: parsed.dateKey, rowNumber: i + 2, fields: parsed.fields };
      rowsByDate[parsed.dateKey] = entry;
      orderedRows.push(entry);
    }
  }

  orderedRows.sort(function(a, b) {
    return a.dateKey < b.dateKey ? -1 : (a.dateKey > b.dateKey ? 1 : 0);
  });

  return { colMap: colMap, headerLength: headerRow.length, rowsByDate: rowsByDate, orderedRows: orderedRows, lastRow: lastRow, lastCol: lastCol };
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
  if (ctx.colMap[canonicalName] !== undefined) return ctx.colMap[canonicalName];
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
    restingHr: 'resting_hr_bpm',
    carbsG: 'carbs_g',
    fatG: 'fat_g',
    mealCodes: 'meal_codes',
    note: 'note',
    dayKind: 'day_kind',
    anchorBreakfast: 'anchor_breakfast',
    anchorDinner: 'anchor_dinner',
    lunchSource: 'lunch_source',
    lunchFlags: 'lunch_flags',
    lunchMenuNote: 'lunch_menu_note',
    kcalLow: 'kcal_low',
    kcalHigh: 'kcal_high',
    kcalConfidence: 'kcal_confidence',
    activityDurationMin: 'activity_duration_min',
    activityEffort: 'activity_effort',
    activityPainNote: 'activity_pain_note'
  };

  var textLimits = {
    workoutLabel: 60,
    mealCodes: 120,
    note: DAY_NOTE_MAX_LEN,
    dayKind: 30,
    anchorBreakfast: 30,
    anchorDinner: 30,
    lunchSource: 30,
    lunchFlags: 120,
    lunchMenuNote: 120,
    kcalConfidence: 30,
    activityPainNote: 200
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
    if (prop === 'sleepDuration') continue;
    var canonical = fieldToCanonical[prop];
    if (!canonical) continue;
    var colIdx = ensureColumnForWrite(sheet, ctx, canonical);
    var value = fieldsToWrite[prop];
    var cell = sheet.getRange(targetRow, colIdx + 1);
    if (value === null || value === undefined) {
      cell.setValue('');
    } else if (prop === 'lunchFlags' && Array.isArray(value)) {
      cell.setNumberFormat('@');
      cell.setValue(value.length > 0 ? sanitizeTextForSheet(value.join(','), textLimits.lunchFlags) : '');
    } else if (textLimits[prop]) {
      cell.setNumberFormat('@');
      cell.setValue(sanitizeTextForSheet(value, textLimits[prop]));
    } else {
      cell.setValue(value);
    }
  }

  return targetRow;
}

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

function readSetsInRange(fromKey, toKey, configOverride) {
  var cfg = configOverride || loadAppConfig();
  var ss = getSetsSpreadsheet(cfg);
  var sheet = ss.getSheetByName(SETS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() === 0) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var resolved = resolveSetsHeaderMap(headerRow);
  if (resolved.map.date === undefined) return [];
  var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  return parseSetsRows(data, resolved.map, fromKey, toKey, cfg.timezone);
}

function readSettingsHistory(configOverride) {
  var cfg = configOverride || loadAppConfig();
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(SETTINGS_HISTORY_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() === 0) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colEff = 0, colKey = 1, colVal = 2, colNote = 3, hasNamedHeader = false;
  for (var h = 0; h < headerRow.length; h++) {
    var hn = normalizeHeaderKey(headerRow[h]);
    if (hn === 'effective_from' || hn === 'platne_od' || hn === 'date') { colEff = h; hasNamedHeader = true; }
    else if (hn === 'key' || hn === 'kluc' || hn === 'parameter') { colKey = h; hasNamedHeader = true; }
    else if (hn === 'value' || hn === 'hodnota') { colVal = h; hasNamedHeader = true; }
    else if (hn === 'note' || hn === 'poznamka') { colNote = h; hasNamedHeader = true; }
  }
  var startRow = hasNamedHeader ? 2 : 1;
  if (lastRow < startRow) return [];
  var data = sheet.getRange(startRow, 1, lastRow - startRow + 1, lastCol).getValues();
  var out = [];
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    if (!Array.isArray(row)) continue;
    var effDate = parseDateKey(row[colEff], cfg.timezone);
    if (!effDate) continue;
    var kNorm = normalizeHeaderKey(row[colKey]);
    if (!kNorm) continue;
    var noteVal = colNote < row.length && row[colNote] !== null && row[colNote] !== undefined
      ? sanitizeTextForSheet(row[colNote], 200)
      : '';
    out.push({ effectiveFrom: effDate, key: kNorm, value: colVal < row.length ? row[colVal] : '', note: noteVal });
  }
  return out;
}

function safeRefreshCoachSummary(cfg, daysOverride) {
  try {
    if (typeof computeCoachSummary !== 'function' || typeof writeCoachSummarySheet !== 'function') return null;
    var resolvedCfg = cfg || loadAppConfig();
    var periodDays = (daysOverride === 14 || daysOverride === 30) ? daysOverride : 14;
    var todayKey = getTodayKeyForTz(resolvedCfg.timezone);
    var rows = readRangeDayRows(periodDays, todayKey, resolvedCfg);
    var fromDate = rows.length > 0 ? rows[0].key : todayKey;
    var toDate = rows.length > 0 ? rows[rows.length - 1].key : todayKey;
    var sets = readSetsInRange(fromDate, toDate, resolvedCfg);
    var settingsHistory = readSettingsHistory(resolvedCfg);
    var summary = computeCoachSummary({
      rows: rows,
      sets: sets,
      cfg: resolvedCfg,
      settingsHistory: settingsHistory,
      todayKey: todayKey,
      periodDays: periodDays
    });
    var writeRes = writeCoachSummarySheet(summary);
    return { summary: summary, rowsWritten: writeRes && typeof writeRes.rowsWritten === 'number' ? writeRes.rowsWritten : 0 };
  } catch (err) {
    console.error('safeRefreshCoachSummary failed:', err && err.message ? err.message : 'Error');
    return null;
  }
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
    coachTone: cfg.coachTone,
    goalType: cfg.goalType,
    startWeightKg: cfg.startWeightKg,
    targetWeightKg: cfg.targetWeightKg,
    heightCm: cfg.heightCm,
    birthYear: cfg.birthYear,
    sex: cfg.sex,
    goal: cfg.goalSteps,
    maxSteps: cfg.maxSteps,
    goals: { steps: cfg.goalSteps, kcal: cfg.goalKcal, proteinG: cfg.goalProteinG },
    enabledModules: cfg.enabledModules,
    moduleOrder: cfg.moduleOrder,
    configPopulated: cfg.configPopulated,
    activityProfile: cfg.activityProfile,
    dietMode: cfg.dietMode,
    mealStructure: cfg.mealStructure,
    maintenanceKcal: cfg.maintenanceKcal,
    proteinMinG: cfg.proteinMinG,
    proteinMaxG: cfg.proteinMaxG,
    restaurantLunchMode: cfg.restaurantLunchMode,
    restaurantLunchPerWeek: cfg.restaurantLunchPerWeek,
    adherenceMinDays14: cfg.adherenceMinDays14,
    wheyAvailable: cfg.wheyAvailable,
    plannedWorkoutsPerWeek: cfg.plannedWorkoutsPerWeek,
    trainingSplit: cfg.trainingSplit,
    workoutLabels: cfg.workoutLabels,
    reportFolderId: cfg.reportFolderId,
    reportEmail: cfg.reportEmail,
    todayKey: todayKey,
    yesterdayKey: yesterdayKey,
    recentKeys: recentKeys,
    days: days,
    defaults: computeDefaultsFromRows(ctx.orderedRows, todayKey)
  });
}

function handleGetTraining(payload, cfg) {
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var parsedDays = parseFlexibleNumber(payload && payload.historyDays);
  var historyDays = parsedDays === null
    ? DEFAULT_HISTORY_DAYS
    : Math.max(MIN_HISTORY_DAYS, Math.min(MAX_HISTORY_DAYS, Math.round(parsedDays)));

  var ss = getSpreadsheet();
  var programByWorkout = {};
  var programSheet = ss.getSheetByName(PROGRAM_SHEET_NAME);
  if (programSheet && programSheet.getLastRow() >= 2 && programSheet.getLastColumn() > 0) {
    var pLastRow = programSheet.getLastRow();
    var pLastCol = programSheet.getLastColumn();
    var pHeader = programSheet.getRange(1, 1, 1, pLastCol).getValues()[0];
    var pResolved = resolveProgramHeaderMap(pHeader);
    var pData = programSheet.getRange(2, 1, pLastRow - 1, pLastCol).getValues();
    programByWorkout = parseProgramRows(pData, pResolved.map, cfg.timezone).byWorkout;
  }

  var fromKey = shiftDateKey(todayKey, -(historyDays - 1));
  var sets = readSetsInRange(fromKey, todayKey, cfg);
  var recentSessions = groupSetsIntoSessions(sets);

  var lastByWorkout = {};
  for (var i = 0; i < recentSessions.length; i++) {
    var ses = recentSessions[i];
    if (ses.workoutLabel && !lastByWorkout[ses.workoutLabel]) {
      lastByWorkout[ses.workoutLabel] = ses;
    }
  }

  return okResponse({
    version: API_VERSION,
    todayKey: todayKey,
    historyDays: historyDays,
    plannedWorkoutsPerWeek: cfg.plannedWorkoutsPerWeek,
    trainingSplit: cfg.trainingSplit,
    workoutLabels: cfg.workoutLabels,
    program: programByWorkout,
    lastByWorkout: lastByWorkout,
    recentSessions: recentSessions
  });
}

function handleSaveTraining(payload, cfg) {
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var dateKey = typeof payload.dateKey === 'string' ? payload.dateKey.trim() : '';
  if (!isDateInAllowedWindow(dateKey, todayKey)) {
    return errResponse('DATE_NOT_ALLOWED', 'Dátum je mimo povoleného 7-dňového okna.');
  }

  var validated = validateTrainingSession(payload.session, dateKey);
  if (!validated.ok) return errResponse(validated.code, validated.error);
  var cleanSession = validated.session;

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');

  try {
    var props = getScriptProps();
    var opHistory = loadOpIdHistory(props);
    var ss = getSpreadsheet();
    var setsSs = getSetsSpreadsheet(cfg);
    var dataSheet = ensureDataSheet(ss);
    var dataCtx = readSheetContext(dataSheet, cfg.timezone);
    var existingDay = dataCtx.rowsByDate[dateKey] || null;

    if (opId && opHistory.indexOf(opId) !== -1) {
      return okResponse({
        sessionId: cleanSession.sessionId,
        dateKey: dateKey,
        workoutLabel: cleanSession.workoutLabel,
        savedSetsCount: cleanSession.sets.length,
        workingSetsCount: cleanSession.workingSetsCount,
        workingVolumeKg: cleanSession.workingVolumeKg,
        day: buildDayObject(dateKey, todayKey, existingDay ? existingDay.fields : null, existingDay ? existingDay.rowNumber : null, Boolean(existingDay)),
        deduplicated: true
      });
    }

    var setsSheet = ensureNamedSheetWithHeaders(setsSs, SETS_SHEET_NAME, SETS_HEADERS);
    var lastCol = Math.max(setsSheet.getLastColumn(), SETS_HEADERS.length);
    var headerRow = setsSheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var resolved = resolveSetsHeaderMap(headerRow);
    var setsCtx = { colMap: resolved.map, headerLength: headerRow.length, lastCol: setsSheet.getLastColumn() };

    for (var h = 0; h < SETS_HEADERS.length; h++) ensureColumnForWrite(setsSheet, setsCtx, SETS_HEADERS[h]);

    var sidCol = setsCtx.colMap.session_id;
    var currentLastRow = setsSheet.getLastRow();
    if (currentLastRow >= 2 && sidCol !== undefined) {
      var sidVals = setsSheet.getRange(2, sidCol + 1, currentLastRow - 1, 1).getValues();
      var rowsToDelete = [];
      for (var r = 0; r < sidVals.length; r++) {
        var rawSid = sidVals[r][0];
        if (rawSid === null || rawSid === undefined || rawSid === '') continue;
        var normSid = sanitizeTextForSheet(rawSid, 80);
        if (normSid === cleanSession.sessionId || String(rawSid).trim() === cleanSession.sessionId) rowsToDelete.push(r + 2);
      }
      for (var dr = rowsToDelete.length - 1; dr >= 0; dr--) setsSheet.deleteRow(rowsToDelete[dr]);
    }

    var totalCols = Math.max(setsCtx.lastCol, setsCtx.headerLength);
    var rowsToWrite = [];
    for (var s = 0; s < cleanSession.sets.length; s++) {
      var st = cleanSession.sets[s];
      var rowArr = [];
      for (var c = 0; c < totalCols; c++) rowArr.push('');

      rowArr[setsCtx.colMap.date] = "'" + st.dateKey;
      rowArr[setsCtx.colMap.session_id] = st.sessionId;
      rowArr[setsCtx.colMap.workout_label] = st.workoutLabel;
      rowArr[setsCtx.colMap.exercise_order] = st.exerciseOrder;
      rowArr[setsCtx.colMap.exercise_name] = st.exerciseName;
      rowArr[setsCtx.colMap.muscle_group] = st.muscleGroup;
      rowArr[setsCtx.colMap.equipment] = st.equipment;
      rowArr[setsCtx.colMap.equipment_setting] = st.equipmentSetting;
      rowArr[setsCtx.colMap.set_type] = st.setType;
      rowArr[setsCtx.colMap.set_no] = st.setNo;
      rowArr[setsCtx.colMap.load_kg] = st.loadKg;
      rowArr[setsCtx.colMap.reps] = st.reps;
      rowArr[setsCtx.colMap.target_reps] = st.targetReps;
      rowArr[setsCtx.colMap.rir] = st.rir === null ? '' : st.rir;
      rowArr[setsCtx.colMap.rpe] = st.rpe === null ? '' : st.rpe;
      rowArr[setsCtx.colMap.rest_sec] = st.restSec === null ? '' : st.restSec;
      rowArr[setsCtx.colMap.note] = st.note;

      rowsToWrite.push(rowArr);
    }

    var startRow = setsSheet.getLastRow() + 1;
    var textCols = ['date', 'session_id', 'workout_label', 'exercise_name', 'muscle_group', 'equipment', 'equipment_setting', 'set_type', 'target_reps', 'note'];
    for (var tc = 0; tc < textCols.length; tc++) {
      var colIdx = setsCtx.colMap[textCols[tc]];
      if (colIdx !== undefined) setsSheet.getRange(startRow, colIdx + 1, rowsToWrite.length, 1).setNumberFormat('@');
    }
    setsSheet.getRange(startRow, 1, rowsToWrite.length, totalCols).setValues(rowsToWrite);

    var syncPatch = { training: true, activity: 'Silový trening', workoutLabel: cleanSession.workoutLabel };
    var writtenRow = writeRowFields(dataSheet, dataCtx, dateKey, existingDay ? existingDay.rowNumber : null, syncPatch);
    var currentFields = existingDay
      ? Object.assign({}, existingDay.fields, syncPatch)
      : buildDayObject(dateKey, todayKey, syncPatch, writtenRow, true);

    SpreadsheetApp.flush();

    if (opId) {
      opHistory.push(opId);
      saveOpIdHistory(props, opHistory);
    }

    safeRefreshCoachSummary(cfg, 14);

    return okResponse({
      sessionId: cleanSession.sessionId,
      dateKey: dateKey,
      workoutLabel: cleanSession.workoutLabel,
      savedSetsCount: cleanSession.sets.length,
      workingSetsCount: cleanSession.workingSetsCount,
      workingVolumeKg: cleanSession.workingVolumeKg,
      day: buildDayObject(dateKey, todayKey, currentFields, writtenRow, true),
      deduplicated: false
    });
  } finally {
    lock.releaseLock();
  }
}

function handleSaveActivity(payload, cfg) {
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var dateKey = typeof payload.dateKey === 'string' ? payload.dateKey.trim() : '';
  if (!isDateInAllowedWindow(dateKey, todayKey)) return errResponse('DATE_NOT_ALLOWED', 'Dátum je mimo povoleného 7-dňového okna.');

  var actObj = payload && payload.activity;
  if (!actObj || typeof actObj !== 'object' || Array.isArray(actObj)) return errResponse('INVALID_ACTIVITY', 'Chýba objekt aktivity.');

  var hasOwn = Object.prototype.hasOwnProperty;
  var actTypeRaw = hasOwn.call(actObj, 'activityType') ? actObj.activityType : (hasOwn.call(actObj, 'activity_type') ? actObj.activity_type : null);
  var activityType = normalizeActivity(actTypeRaw);
  if (!activityType || activityType === 'Silový trening') return errResponse('INVALID_ACTIVITY', 'Neplatný typ aktivity (pre silový tréning použi saveTraining).');

  var durRaw = hasOwn.call(actObj, 'durationMin') ? actObj.durationMin : (hasOwn.call(actObj, 'duration_min') ? actObj.duration_min : null);
  var durationMin = parseBoundedInt(durRaw, 1, 600);
  if (durationMin === null) return errResponse('INVALID_ACTIVITY', 'Trvanie aktivity musí byť celé číslo 1–600 min.');

  var effort = parseBoundedInt(actObj.effort, 1, 5);
  if (effort === null) return errResponse('INVALID_ACTIVITY', 'Námaha musí byť celé číslo 1–5.');

  var painRaw = hasOwn.call(actObj, 'painNote') ? actObj.painNote : (hasOwn.call(actObj, 'pain_note') ? actObj.pain_note : null);
  var painNote = (painRaw === null || painRaw === undefined || painRaw === '') ? null : (sanitizeTextForSheet(painRaw, 200) || null);

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');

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

    var syncPatch = { activity: activityType, training: activityType !== 'Relax', activityDurationMin: durationMin, activityEffort: effort, activityPainNote: painNote };
    var currentFields = existing ? Object.assign({}, existing.fields, syncPatch) : buildDayObject(dateKey, todayKey, syncPatch, null, false);
    var writtenRow = writeRowFields(sheet, ctx, dateKey, existing ? existing.rowNumber : null, syncPatch);
    SpreadsheetApp.flush();

    if (opId) {
      opHistory.push(opId);
      saveOpIdHistory(props, opHistory);
    }

    safeRefreshCoachSummary(cfg, 14);
    return okResponse({ day: buildDayObject(dateKey, todayKey, currentFields, writtenRow, true), deduplicated: false });
  } finally {
    lock.releaseLock();
  }
}

function handleRefreshCoachSummary(payload, cfg) {
  var rawDays = payload && payload.days;
  var periodDays = 14;
  if (rawDays !== undefined && rawDays !== null && rawDays !== '') {
    var check = validateReportDays(rawDays);
    if (!check.ok) return errResponse(check.code, check.error);
    periodDays = check.days;
  }
  if (typeof computeCoachSummary !== 'function' || typeof writeCoachSummarySheet !== 'function') {
    return errResponse('INTERNAL_ERROR', 'Modul Report.gs nie je nahraný.');
  }

  var todayKey = getTodayKeyForTz(cfg.timezone);
  var rows = readRangeDayRows(periodDays, todayKey, cfg);
  var fromDate = rows.length > 0 ? rows[0].key : todayKey;
  var toDate = rows.length > 0 ? rows[rows.length - 1].key : todayKey;
  var sets = readSetsInRange(fromDate, toDate, cfg);
  var settingsHistory = readSettingsHistory(cfg);
  var summary = computeCoachSummary({ rows: rows, sets: sets, cfg: cfg, settingsHistory: settingsHistory, todayKey: todayKey, periodDays: periodDays });
  var writeRes = writeCoachSummarySheet(summary);
  var updatedAt = typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function'
    ? Utilities.formatDate(new Date(), cfg.timezone, 'yyyy-MM-dd HH:mm')
    : new Date().toISOString().slice(0, 16).replace('T', ' ');

  return okResponse({ summary: summary, rowsWritten: writeRes && typeof writeRes.rowsWritten === 'number' ? writeRes.rowsWritten : 0, updatedAt: updatedAt });
}

function handleWriteAction(action, payload, cfg) {
  var todayKey = getTodayKeyForTz(cfg.timezone);
  var dateKey = typeof payload.dateKey === 'string' ? payload.dateKey.trim() : '';
  if (!isDateInAllowedWindow(dateKey, todayKey)) return errResponse('DATE_NOT_ALLOWED', 'Dátum je mimo povoleného 7-dňového okna.');

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');

  try {
    var props = getScriptProps();
    var opHistory = loadOpIdHistory(props);
    var ss = getSpreadsheet();
    var sheet = ensureDataSheet(ss);
    var ctx = readSheetContext(sheet, cfg.timezone);
    var existing = ctx.rowsByDate[dateKey] || null;

    if (opId && opHistory.indexOf(opId) !== -1) {
      return okResponse({ day: buildDayObject(dateKey, todayKey, existing ? existing.fields : null, existing ? existing.rowNumber : null, Boolean(existing)), deduplicated: true });
    }

    var currentFields = existing ? Object.assign({}, existing.fields) : buildDayObject(dateKey, todayKey, null, null, false);
    var fieldsToWrite = {};

    if (action === 'add') {
      var delta = parseBoundedInt(payload.delta, -cfg.maxSteps, cfg.maxSteps);
      if (delta === null || delta === 0) return errResponse('INVALID_DELTA', 'Neplatný prírastok krokov.');
      var nextAddSteps = Math.max(0, Math.min(cfg.maxSteps, (currentFields.steps || 0) + delta));
      fieldsToWrite.steps = nextAddSteps;
      currentFields.steps = nextAddSteps;
    } else if (action === 'set') {
      var targetSteps = parseBoundedInt(payload.steps, 0, cfg.maxSteps);
      if (targetSteps === null) return errResponse('INVALID_STEPS', 'Kroky musia byť celé číslo 0–' + cfg.maxSteps + '.');
      fieldsToWrite.steps = targetSteps;
      currentFields.steps = targetSteps;
    } else if (action === 'setDay') {
      var validated = validateDayPatch(payload.day, cfg.maxSteps);
      if (!validated.ok) return errResponse(validated.code, validated.error);
      var existingKcal = existing ? existing.fields.kcal : null;
      fieldsToWrite = validated.patch;
      var pKeys = Object.keys(fieldsToWrite);
      for (var i = 0; i < pKeys.length; i++) currentFields[pKeys[i]] = fieldsToWrite[pKeys[i]];

      var hasOwnPatch = Object.prototype.hasOwnProperty;
      if (currentFields.lunchSource === 'restaurant') {
        var est = estimateRestaurantLunchRange(currentFields.lunchFlags, Boolean(currentFields.lunchMenuNote));
        if (!hasOwnPatch.call(fieldsToWrite, 'kcalLow')) { fieldsToWrite.kcalLow = est.low; currentFields.kcalLow = est.low; }
        if (!hasOwnPatch.call(fieldsToWrite, 'kcalHigh')) { fieldsToWrite.kcalHigh = est.high; currentFields.kcalHigh = est.high; }
        if (!hasOwnPatch.call(fieldsToWrite, 'kcalConfidence')) {
          var autoConf = (currentFields.anchorBreakfast === 'anchor' && currentFields.anchorDinner === 'anchor') ? 'mixed' : 'low';
          fieldsToWrite.kcalConfidence = autoConf;
          currentFields.kcalConfidence = autoConf;
        }
        if (!hasOwnPatch.call(fieldsToWrite, 'kcal') && (existingKcal === null || payload.applyLunchEstimate === true)) {
          fieldsToWrite.kcal = est.conservativeKcal;
          currentFields.kcal = est.conservativeKcal;
        }
      } else if (hasOwnPatch.call(fieldsToWrite, 'lunchSource') && fieldsToWrite.lunchSource !== 'restaurant') {
        if (!hasOwnPatch.call(fieldsToWrite, 'kcalLow')) { fieldsToWrite.kcalLow = null; currentFields.kcalLow = null; }
        if (!hasOwnPatch.call(fieldsToWrite, 'kcalHigh')) { fieldsToWrite.kcalHigh = null; currentFields.kcalHigh = null; }
        if (!hasOwnPatch.call(fieldsToWrite, 'lunchFlags')) { fieldsToWrite.lunchFlags = []; currentFields.lunchFlags = []; }
        if (!hasOwnPatch.call(fieldsToWrite, 'lunchMenuNote')) { fieldsToWrite.lunchMenuNote = null; currentFields.lunchMenuNote = null; }
        if (!hasOwnPatch.call(fieldsToWrite, 'kcalConfidence')) {
          var nonRestConf = null;
          if (fieldsToWrite.lunchSource === 'home_anchor') nonRestConf = (currentFields.anchorBreakfast === 'anchor' && currentFields.anchorDinner === 'anchor') ? 'high' : 'mixed';
          else if (fieldsToWrite.lunchSource === 'estimate') nonRestConf = 'low';
          fieldsToWrite.kcalConfidence = nonRestConf;
          currentFields.kcalConfidence = nonRestConf;
        }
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

    if (action === 'setDay') safeRefreshCoachSummary(cfg, 14);
    return okResponse({ day: buildDayObject(dateKey, todayKey, currentFields, writtenRow, true), deduplicated: false });
  } finally {
    lock.releaseLock();
  }
}

function handleSetConfig(payload, cfg) {
  var rawPatch = payload && (payload.config || payload.patch);
  var validated = validateConfigPatch(rawPatch, cfg);
  if (!validated.ok) return errResponse(validated.code, validated.error);

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');

  try {
    var props = getScriptProps();
    var opHistory = loadOpIdHistory(props);
    if (opId && opHistory.indexOf(opId) !== -1) {
      var currentCfg = loadAppConfig();
      return okResponse({
        version: API_VERSION,
        clientLabel: currentCfg.clientLabel,
        coachTone: currentCfg.coachTone,
        goalType: currentCfg.goalType,
        startWeightKg: currentCfg.startWeightKg,
        targetWeightKg: currentCfg.targetWeightKg,
        heightCm: currentCfg.heightCm,
        birthYear: currentCfg.birthYear,
        sex: currentCfg.sex,
        goal: currentCfg.goalSteps,
        maxSteps: currentCfg.maxSteps,
        goals: { steps: currentCfg.goalSteps, kcal: currentCfg.goalKcal, proteinG: currentCfg.goalProteinG },
        enabledModules: currentCfg.enabledModules,
        moduleOrder: currentCfg.moduleOrder,
        configPopulated: currentCfg.configPopulated,
        activityProfile: currentCfg.activityProfile,
        dietMode: currentCfg.dietMode,
        mealStructure: currentCfg.mealStructure,
        maintenanceKcal: currentCfg.maintenanceKcal,
        proteinMinG: currentCfg.proteinMinG,
        proteinMaxG: currentCfg.proteinMaxG,
        restaurantLunchMode: currentCfg.restaurantLunchMode,
        restaurantLunchPerWeek: currentCfg.restaurantLunchPerWeek,
        adherenceMinDays14: currentCfg.adherenceMinDays14,
        wheyAvailable: currentCfg.wheyAvailable,
        plannedWorkoutsPerWeek: currentCfg.plannedWorkoutsPerWeek,
        trainingSplit: currentCfg.trainingSplit,
        workoutLabels: currentCfg.workoutLabels,
        reportFolderId: currentCfg.reportFolderId,
        reportEmail: currentCfg.reportEmail,
        updatedKeys: [],
        ignoredKeys: validated.ignoredKeys,
        deduplicated: true
      });
    }

    var ss = getSpreadsheet();
    var cfgSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
    if (!cfgSheet) {
      cfgSheet = ss.insertSheet(CONFIG_SHEET_NAME);
      cfgSheet.getRange(1, 1, 1, 3).setValues([['key', 'value', 'description']]);
    } else if (cfgSheet.getLastRow() === 0 || cfgSheet.getLastColumn() === 0) {
      cfgSheet.getRange(1, 1, 1, 3).setValues([['key', 'value', 'description']]);
    }

    var existingRows = {}, existingVals = {};
    var lastRow = cfgSheet.getLastRow();
    if (lastRow >= 2) {
      var kv = cfgSheet.getRange(2, 1, lastRow - 1, Math.min(2, Math.max(2, cfgSheet.getLastColumn()))).getValues();
      for (var r = 0; r < kv.length; r++) {
        var kNorm = normalizeHeaderKey(kv[r][0]);
        if (kNorm) {
          existingRows[kNorm] = r + 2;
          existingVals[kNorm] = kv[r].length > 1 ? kv[r][1] : '';
        }
      }
    }

    var updates = validated.configUpdates;
    var updateKeys = Object.keys(updates);
    var updatedKeys = [];
    var historyRowsToAppend = [];
    var todayKey = getTodayKeyForTz(cfg.timezone);
    var textConfigKeys = {
      client_label: true, goal_type: true, sex: true, enabled_modules: true, meal_structure: true,
      diet_mode: true, activity_profile: true, restaurant_lunch_mode: true, training_split: true,
      workout_labels: true, coach_tone: true, report_folder_id: true, report_email: true
    };

    for (var i = 0; i < updateKeys.length; i++) {
      var key = updateKeys[i];
      if (CLIENT_WRITABLE_CONFIG_KEYS.indexOf(key) === -1) continue;
      var nextVal = updates[key];
      var rowNum = existingRows[key];
      var prevVal = rowNum ? existingVals[key] : '';
      if (rowNum) {
        var cell = cfgSheet.getRange(rowNum, 2);
        if (textConfigKeys[key]) cell.setNumberFormat('@');
        cell.setValue(nextVal);
      } else {
        var meta = CONFIG_TEMPLATE_ROWS[key] || { description: '' };
        var appendRowIdx = cfgSheet.getLastRow() + 1;
        cfgSheet.getRange(appendRowIdx, 1, 1, 3).setValues([[key, nextVal, meta.description]]);
        if (textConfigKeys[key]) cfgSheet.getRange(appendRowIdx, 2).setNumberFormat('@');
      }
      updatedKeys.push(key);

      if (HISTORICAL_CONFIG_KEYS.indexOf(key) !== -1 && String(prevVal) !== String(nextVal)) {
        historyRowsToAppend.push([todayKey, key, String(nextVal), 'PWA profil']);
      }
    }

    if (historyRowsToAppend.length > 0) {
      var histSheet = ensureNamedSheetWithHeaders(ss, SETTINGS_HISTORY_SHEET_NAME, SETTINGS_HISTORY_HEADERS);
      var histStart = histSheet.getLastRow() + 1;
      histSheet.getRange(histStart, 1, historyRowsToAppend.length, 4).setNumberFormat('@');
      histSheet.getRange(histStart, 1, historyRowsToAppend.length, 4).setValues(historyRowsToAppend);
    }

    if (validated.moduleOrder && validated.moduleOrder.length > 0) {
      props.setProperty(MODULE_ORDER_PROP_KEY, JSON.stringify(validated.moduleOrder));
      updatedKeys.push('moduleOrder');
    }

    props.setProperty(CONFIG_POPULATED_PROP_KEY, '1');
    SpreadsheetApp.flush();

    if (opId) {
      opHistory.push(opId);
      saveOpIdHistory(props, opHistory);
    }

    var refreshedCfg = loadAppConfig();
    safeRefreshCoachSummary(refreshedCfg, 14);

    return okResponse({
      version: API_VERSION,
      clientLabel: refreshedCfg.clientLabel,
      coachTone: refreshedCfg.coachTone,
      goalType: refreshedCfg.goalType,
      startWeightKg: refreshedCfg.startWeightKg,
      targetWeightKg: refreshedCfg.targetWeightKg,
      heightCm: refreshedCfg.heightCm,
      birthYear: refreshedCfg.birthYear,
      sex: refreshedCfg.sex,
      goal: refreshedCfg.goalSteps,
      maxSteps: refreshedCfg.maxSteps,
      goals: { steps: refreshedCfg.goalSteps, kcal: refreshedCfg.goalKcal, proteinG: refreshedCfg.goalProteinG },
      enabledModules: refreshedCfg.enabledModules,
      moduleOrder: refreshedCfg.moduleOrder,
      configPopulated: true,
      activityProfile: refreshedCfg.activityProfile,
      dietMode: refreshedCfg.dietMode,
      mealStructure: refreshedCfg.mealStructure,
      maintenanceKcal: refreshedCfg.maintenanceKcal,
      proteinMinG: refreshedCfg.proteinMinG,
      proteinMaxG: refreshedCfg.proteinMaxG,
      restaurantLunchMode: refreshedCfg.restaurantLunchMode,
      restaurantLunchPerWeek: refreshedCfg.restaurantLunchPerWeek,
      adherenceMinDays14: refreshedCfg.adherenceMinDays14,
      wheyAvailable: refreshedCfg.wheyAvailable,
      plannedWorkoutsPerWeek: refreshedCfg.plannedWorkoutsPerWeek,
      trainingSplit: refreshedCfg.trainingSplit,
      workoutLabels: refreshedCfg.workoutLabels,
      reportFolderId: refreshedCfg.reportFolderId,
      reportEmail: refreshedCfg.reportEmail,
      updatedKeys: updatedKeys,
      ignoredKeys: validated.ignoredKeys,
      deduplicated: false
    });
  } finally {
    lock.releaseLock();
  }
}

function handleReportAction(payload, cfg) {
  var check = validateReportDays(payload.days);
  if (!check.ok) return errResponse(check.code, check.error);
  if (typeof generateReportData !== 'function') return errResponse('INTERNAL_ERROR', 'Modul Report.gs nie je nahraný.');
  var report = generateReportData({ days: check.days, saveToDrive: payload.saveToDrive === true, sendEmail: payload.sendEmail === true, config: cfg });
  return okResponse(report);
}

function _generateHexToken48() {
  var hex = '';
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.getUuid === 'function') {
    while (hex.length < 48) hex += String(Utilities.getUuid()).replace(/[^a-fA-F0-9]/g, '').toLowerCase();
    return hex.slice(0, 48);
  }
  var chars = '0123456789abcdef';
  for (var i = 0; i < 48; i++) hex += chars.charAt(Math.floor(Math.random() * 16));
  return hex;
}

function setupTemplate() {
  var ss = getSpreadsheet();
  var sheetsCreated = [];
  var configKeysAdded = [];

  var sheetSpecs = [
    { name: CONFIG_SHEET_NAME, headers: ['key', 'value', 'description'] },
    { name: DATA_SHEET_NAME, headers: DATA_HEADERS },
    { name: PROGRAM_SHEET_NAME, headers: PROGRAM_HEADERS },
    { name: BODY_MEASURES_SHEET_NAME, headers: BODY_MEASURES_HEADERS },
    { name: SETTINGS_HISTORY_SHEET_NAME, headers: SETTINGS_HISTORY_HEADERS },
    { name: COACH_SUMMARY_SHEET_NAME, headers: COACH_SUMMARY_HEADERS }
  ];

  for (var i = 0; i < sheetSpecs.length; i++) {
    var spec = sheetSpecs[i];
    var sh = ss.getSheetByName(spec.name);
    if (!sh) {
      sh = ss.insertSheet(spec.name);
      sh.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
      sheetsCreated.push(spec.name);
    } else if (sh.getLastRow() === 0 || sh.getLastColumn() === 0) {
      sh.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
    } else if (spec.name === DATA_SHEET_NAME) {
      ensureDataNoteHeader(sh);
    }
  }

  var cfgSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  var existingKeys = {};
  var cfgLastRow = cfgSheet.getLastRow();
  if (cfgLastRow >= 2) {
    var keyVals = cfgSheet.getRange(2, 1, cfgLastRow - 1, 1).getValues();
    for (var r = 0; r < keyVals.length; r++) {
      var kNorm = normalizeHeaderKey(keyVals[r][0]);
      if (kNorm) existingKeys[kNorm] = r + 2;
    }
  }

  var rowsToAppend = [];
  for (var k = 0; k < CONFIG_KEYS.length; k++) {
    var cfgKey = CONFIG_KEYS[k];
    if (!existingKeys[cfgKey]) {
      var meta = CONFIG_TEMPLATE_ROWS[cfgKey] || { defaultValue: '', description: '' };
      rowsToAppend.push([cfgKey, meta.defaultValue, meta.description]);
      configKeysAdded.push(cfgKey);
    }
  }
  if (rowsToAppend.length > 0) cfgSheet.getRange(cfgSheet.getLastRow() + 1, 1, rowsToAppend.length, 3).setValues(rowsToAppend);

  var props = getScriptProps();
  var currentTokenRaw = props.getProperty(TOKEN_PROPERTY_KEY);
  var currentToken = typeof currentTokenRaw === 'string' ? currentTokenRaw.trim() : '';
  var tokenGenerated = false;
  if (!currentToken || currentToken.length < MIN_TOKEN_LENGTH) {
    props.setProperty(TOKEN_PROPERTY_KEY, _generateHexToken48());
    tokenGenerated = true;
  }

  SpreadsheetApp.flush();
  return { ok: true, version: API_VERSION, sheetsCreated: sheetsCreated, configKeysAdded: configKeysAdded, tokenGenerated: tokenGenerated, tokenConfigured: true };
}

function menuGenerateReport14() { return _runMenuReport(14); }
function menuGenerateReport30() { return _runMenuReport(30); }

function menuRefreshCoachSummary() {
  var cfg = loadAppConfig();
  var res = safeRefreshCoachSummary(cfg, 14);
  if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
    try {
      var ui = SpreadsheetApp.getUi();
      ui.alert('Kroky & Deň', res ? 'Coach Summary obnovený (' + res.rowsWritten + ' riadkov).' : 'Nepodarilo sa obnoviť Coach Summary.', ui.ButtonSet.OK);
    } catch (_) {}
  }
  return res;
}

function _runMenuReport(days) {
  if (typeof generateReportData !== 'function') throw new Error('Modul Report.gs nie je nahraný.');
  var cfg = loadAppConfig();
  var res = generateReportData({ days: days, saveToDrive: Boolean(cfg.reportFolderId), sendEmail: false, config: cfg });
  if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
    try {
      var ui = SpreadsheetApp.getUi();
      ui.alert('Kroky & Deň', 'Report (' + res.periodDays + ' dní) vygenerovaný: ' + res.filename + (res.driveFileUrl ? '\nUložené na Google Drive.' : '\nTip: pre ukladanie na Drive nastavte report_folder_id v Config.'), ui.ButtonSet.OK);
    } catch (_) {}
  }
  return res;
}

function menuBackupSpreadsheets() {
  var cfg = loadAppConfig();
  var res = backupSpreadsheets(cfg);
  try {
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
      var ui = SpreadsheetApp.getUi();
      ui.alert('Kroky & Deň', 'Záloha vytvorená (' + res.timestamp + ').', ui.ButtonSet.OK);
    }
  } catch (_) {}
  return res;
}

function menuResetDataOnly() {
  if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
    var ui = SpreadsheetApp.getUi();
    var confirm = ui.alert('Reset dát', 'Vytvorí sa záloha a vymažú sa všetky riadky dát (Data, Body_Measures, Settings_History, Coach_Summary aj externý Sets). Pokračovať?', ui.ButtonSet.YES_NO);
    if (confirm !== ui.Button.YES) return null;
  }
  var res = resetTrackerData({ createBackup: true, clearOpIds: true });
  if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
    SpreadsheetApp.getUi().alert('Kroky & Deň', 'Dáta boli vyčistené (so zálohou).', SpreadsheetApp.ButtonSet.OK);
  }
  return res;
}

function menuResetFullClient() {
  if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
    var ui = SpreadsheetApp.getUi();
    var confirm = ui.alert(
      'Úplný reset klienta',
      'Vytvorí sa záloha, vymažú sa dáta a Config sa vráti na predvolené hodnoty (token a SETS_SPREADSHEET_ID ostanú). Pokračovať?',
      ui.ButtonSet.YES_NO
    );
    if (confirm !== ui.Button.YES) return null;
  }
  var res = resetClientToBlankConfig({ createBackup: true });
  try {
    if (typeof SpreadsheetApp !== 'undefined' && typeof SpreadsheetApp.getUi === 'function') {
      var uiDone = SpreadsheetApp.getUi();
      uiDone.alert('Kroky & Deň', 'Klient bol obnovený do prázdneho nastavenia.', uiDone.ButtonSet.OK);
    }
  } catch (_) {}
  return res;
}

function onOpen() {
  if (typeof SpreadsheetApp === 'undefined' || typeof SpreadsheetApp.getUi !== 'function') return;
  SpreadsheetApp.getUi()
    .createMenu('Kroky & Deň')
    .addItem('Pripraviť šablónu hárkov', 'setupTemplate')
    .addItem('Vygenerovať 14-dňový report', 'menuGenerateReport14')
    .addItem('Vygenerovať 30-dňový report', 'menuGenerateReport30')
    .addItem('Obnoviť Coach Summary', 'menuRefreshCoachSummary')
    .addSeparator()
    .addItem('Zálohovať tabuľky na Drive', 'menuBackupSpreadsheets')
    .addItem('Resetovať len dáta (so zálohou)', 'menuResetDataOnly')
    .addItem('Úplný reset klienta do prázdna', 'menuResetFullClient')
    .addToUi();
}

// ---------------------------------------------------------------------------
// Externá databáza potravín (Potraviny) — Option A: FOOD_DB_SPREADSHEET_ID
// ---------------------------------------------------------------------------

var POTRAVINY_HEADER_ALIASES = {
  food_id: ['food_id', 'id'],
  name: ['name', 'nazov', 'názov', 'potravina', 'food_name'],
  status: ['status', 'stav'],
  jednotka: ['jednotka', 'unit'],
  rola: ['rola', 'role'],
  zero_waste_pravidlo: ['zero_waste_pravidlo', 'zero_waste'],
  obchod: ['obchod', 'shop', 'store'],
  kcal: ['kcal', 'kalorie', 'kalórie', 'calories'],
  protein_g: ['protein_g', 'protein', 'bielkoviny', 'bielkoviny_g'],
  carbs_g: ['carbs_g', 'carbs', 'sacharidy', 'sacharidy_g'],
  fat_g: ['fat_g', 'fat', 'tuky', 'tuky_g'],
  velkost_balenia: ['velkost_balenia', 'veľkosť_balenia', 'balenie', 'pack_size', 'package_size'],
  submitted_at: ['submitted_at'],
  submitted_by: ['submitted_by'],
  source: ['source']
};

var _NORMALIZED_POTRAVINY_ALIAS_LOOKUP = _buildAliasLookupFromMap(POTRAVINY_HEADER_ALIASES);

function resolvePotravinyHeaderMap(headerRow) {
  return _resolveHeaderMapWithLookup(headerRow, _NORMALIZED_POTRAVINY_ALIAS_LOOKUP);
}

function normalizeFoodKeyText(raw) {
  if (raw === null || raw === undefined) return '';
  var s = String(raw).trim();
  if (s.charAt(0) === "'" && /^[=+\-@\t\r]/.test(s.slice(1))) {
    s = s.slice(1);
  }
  s = s.toLowerCase();
  if (typeof s.normalize === 'function') {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return s.replace(/\s+/g, ' ').trim();
}

function buildFoodDuplicateKey(name, jednotka) {
  return normalizeFoodKeyText(name) + '|' + String(jednotka || '').trim().toLowerCase();
}

function _parseOptionalFoodNumber(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  return parseFlexibleNumber(raw);
}

function findFirstEmptyPotravinyRow(sheet, nameColIdx) {
  var startRow = POTRAVINY_INSERT_START_ROW;
  var col1 = nameColIdx !== undefined ? (nameColIdx + 1) : 2;
  var scanEnd = Math.max(sheet.getLastRow(), startRow);
  var colVals = sheet.getRange(startRow, col1, scanEnd - startRow + 1, 1).getValues();
  for (var r = 0; r < colVals.length; r++) {
    var v = colVals[r][0];
    if (String(v === null || v === undefined ? '' : v).trim() === '') {
      return startRow + r;
    }
  }
  return scanEnd + 1;
}

function computeFoodMacroWarning(kcal, proteinG, carbsG, fatG) {
  if (
    kcal === null || kcal === undefined || !isFinite(kcal) ||
    proteinG === null || proteinG === undefined || !isFinite(proteinG) ||
    carbsG === null || carbsG === undefined || !isFinite(carbsG) ||
    fatG === null || fatG === undefined || !isFinite(fatG)
  ) {
    return { warning: false, estKcal: null, diffKcal: null, message: null };
  }
  var estKcal = proteinG * 4 + carbsG * 4 + fatG * 9;
  var diff = Math.abs(kcal - estKcal);
  var threshold = Math.max(20, estKcal * 0.15);
  if (diff > threshold) {
    return {
      warning: true,
      estKcal: Math.round(estKcal),
      diffKcal: Math.round(kcal - estKcal),
      message: 'Zadané kcal (' + kcal + ') sa líšia od súčtu makier (~' + Math.round(estKcal) + ' kcal).'
    };
  }
  return { warning: false, estKcal: Math.round(estKcal), diffKcal: Math.round(kcal - estKcal), message: null };
}

function ensurePotravinySheet(foodSs) {
  var allHeaders = POTRAVINY_CANONICAL_HEADERS.concat(POTRAVINY_OPTIONAL_HEADERS);
  var sheet = foodSs.getSheetByName(POTRAVINY_SHEET_NAME);
  if (!sheet) {
    sheet = foodSs.insertSheet(POTRAVINY_SHEET_NAME);
    sheet.getRange(1, 1, 1, allHeaders.length).setValues([allHeaders]).setNumberFormat('@');
    return sheet;
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, allHeaders.length).setValues([allHeaders]).setNumberFormat('@');
  }
  return sheet;
}

function ensurePotravinyColumns(sheet) {
  var allHeaders = POTRAVINY_CANONICAL_HEADERS.concat(POTRAVINY_OPTIONAL_HEADERS);
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var resolved = resolvePotravinyHeaderMap(headerRow);
  var missing = [];
  for (var i = 0; i < allHeaders.length; i++) {
    var colName = allHeaders[i];
    if (resolved.map[colName] === undefined) {
      missing.push(colName);
    }
  }
  if (missing.length > 0) {
    var startCol = headerRow.length + 1;
    sheet.getRange(1, startCol, 1, missing.length).setValues([missing]).setNumberFormat('@');
    for (var m = 0; m < missing.length; m++) {
      headerRow.push(missing[m]);
    }
    resolved = resolvePotravinyHeaderMap(headerRow);
  }
  return {
    map: resolved.map,
    headerLength: headerRow.length
  };
}

function readPotravinyRows(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  var headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var resolved = resolvePotravinyHeaderMap(headerRow);
  var map = resolved.map;
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var out = [];

  function cell(row, key) {
    var idx = map[key];
    return idx === undefined ? '' : row[idx];
  }

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var nameVal = String(cell(row, 'name') || '').trim();
    if (!nameVal) continue;

    var rawStatus = String(cell(row, 'status') || '').trim().toLowerCase();
    var statusVal = ALLOWED_FOOD_STATUSES.indexOf(rawStatus) !== -1 ? rawStatus : '';
    var rawUnit = String(cell(row, 'jednotka') || '').trim();
    var kcalVal = _parseOptionalFoodNumber(cell(row, 'kcal'));
    var proteinVal = _parseOptionalFoodNumber(cell(row, 'protein_g'));
    var carbsVal = _parseOptionalFoodNumber(cell(row, 'carbs_g'));
    var fatVal = _parseOptionalFoodNumber(cell(row, 'fat_g'));
    var packVal = _parseOptionalFoodNumber(cell(row, 'velkost_balenia'));

    out.push({
      rowNumber: i + 2,
      foodId: String(cell(row, 'food_id') || '').trim(),
      name: nameVal,
      status: statusVal,
      jednotka: rawUnit,
      rola: String(cell(row, 'rola') || '').trim(),
      zeroWastePravidlo: String(cell(row, 'zero_waste_pravidlo') || '').trim(),
      obchod: String(cell(row, 'obchod') || '').trim(),
      kcal: kcalVal !== null ? Math.round(kcalVal) : null,
      proteinG: proteinVal !== null ? Math.round(proteinVal * 10) / 10 : null,
      carbsG: carbsVal !== null ? Math.round(carbsVal * 10) / 10 : null,
      fatG: fatVal !== null ? Math.round(fatVal * 10) / 10 : null,
      velkostBalenia: packVal !== null ? Math.round(packVal * 10) / 10 : null,
      submittedAt: String(cell(row, 'submitted_at') || '').trim(),
      submittedBy: String(cell(row, 'submitted_by') || '').trim(),
      source: String(cell(row, 'source') || '').trim()
    });
  }
  return out;
}

function validateFoodSubmission(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Neplatný objekt potraviny.' };
  }
  var rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (rawName.length < 2 || rawName.length > 80) {
    return { ok: false, error: 'Názov potraviny musí mať 2–80 znakov.' };
  }
  var cleanName = sanitizeTextForSheet(rawName, 80);

  var rawUnit = typeof raw.jednotka === 'string' ? raw.jednotka.trim().toLowerCase() : '';
  if (ALLOWED_FOOD_UNITS.indexOf(rawUnit) === -1) {
    return { ok: false, error: 'Jednotka musí byť 100g, 100ml alebo 1ks.' };
  }

  var rawRola = typeof raw.rola === 'string' ? raw.rola.trim() : '';
  var cleanRola = rawRola ? sanitizeTextForSheet(rawRola, 60) : '';

  var rawObchod = typeof raw.obchod === 'string' ? raw.obchod.trim() : '';
  var cleanObchod = rawObchod ? sanitizeTextForSheet(rawObchod, 60) : '';

  var rawZw = raw.zeroWastePravidlo !== undefined ? raw.zeroWastePravidlo : raw.zero_waste_pravidlo;
  var cleanZw = typeof rawZw === 'string' ? rawZw.trim().toLowerCase() : '';
  if (cleanZw && ALLOWED_ZERO_WASTE_RULES.indexOf(cleanZw) === -1) {
    return { ok: false, error: 'Neplatné zero_waste_pravidlo.' };
  }

  function parseBoundedMacro(val, min, max, isInt, label) {
    if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
      return { ok: true, value: null };
    }
    var n = parseFlexibleNumber(val);
    if (n === null || !isFinite(n) || n < min || n > max) {
      return { ok: false, error: label + ' musí byť číslo ' + min + '–' + max + '.' };
    }
    return { ok: true, value: isInt ? Math.round(n) : Math.round(n * 10) / 10 };
  }

  var kcalRes = parseBoundedMacro(raw.kcal, 0, 2000, true, 'Kcal');
  if (!kcalRes.ok) return { ok: false, error: kcalRes.error };

  var proteinRaw = raw.proteinG !== undefined ? raw.proteinG : raw.protein_g;
  var proteinRes = parseBoundedMacro(proteinRaw, 0, 200, false, 'Bielkoviny');
  if (!proteinRes.ok) return { ok: false, error: proteinRes.error };

  var carbsRaw = raw.carbsG !== undefined ? raw.carbsG : raw.carbs_g;
  var carbsRes = parseBoundedMacro(carbsRaw, 0, 200, false, 'Sacharidy');
  if (!carbsRes.ok) return { ok: false, error: carbsRes.error };

  var rawStatus = typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
  if (rawStatus && ALLOWED_FOOD_STATUSES.indexOf(rawStatus) === -1) {
    return { ok: false, error: 'Preferencia (status) musí byť preferujem, ok, zaloha alebo nejem.' };
  }

  var fatRaw = raw.fatG !== undefined ? raw.fatG : raw.fat_g;
  var fatRes = parseBoundedMacro(fatRaw, 0, 200, false, 'Tuky');
  if (!fatRes.ok) return { ok: false, error: fatRes.error };

  var packRaw = raw.velkostBalenia !== undefined ? raw.velkostBalenia : raw.velkost_balenia;
  var packRes = parseBoundedMacro(packRaw, 0.1, 10000, false, 'Veľkosť balenia');
  if (!packRes.ok) return { ok: false, error: packRes.error };

  return {
    ok: true,
    food: {
      name: cleanName,
      rawName: rawName,
      status: rawStatus,
      jednotka: rawUnit,
      rola: cleanRola,
      zeroWastePravidlo: cleanZw,
      obchod: cleanObchod,
      kcal: kcalRes.value,
      proteinG: proteinRes.value,
      carbsG: carbsRes.value,
      fatG: fatRes.value,
      velkostBalenia: packRes.value
    }
  };
}

function handleGetFoods(payload, cfg) {
  var opened = getFoodDbSpreadsheet();
  if (!opened.ok) {
    return errResponse(opened.code, opened.error);
  }
  var sheet = opened.spreadsheet.getSheetByName(POTRAVINY_SHEET_NAME);
  if (!sheet) {
    return okResponse({ foods: [], count: 0 });
  }
  var rows = readPotravinyRows(sheet);
  var total = rows.length;
  var sliced = total > MAX_RETURNED_FOODS ? rows.slice(total - MAX_RETURNED_FOODS) : rows;
  sliced.reverse();
  return okResponse({
    foods: sliced,
    count: total
  });
}

function handleSubmitFood(payload, cfg) {
  var validated = validateFoodSubmission(payload && payload.food);
  if (!validated.ok) {
    return errResponse('INVALID_FOOD', validated.error);
  }
  var clean = validated.food;

  var opened = getFoodDbSpreadsheet();
  if (!opened.ok) {
    return errResponse(opened.code, opened.error);
  }

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');
  }

  try {
    var props = getScriptProps();
    var opHistory = loadOpIdHistory(props);
    var sheet = ensurePotravinySheet(opened.spreadsheet);
    var colInfo = ensurePotravinyColumns(sheet);
    var colMap = colInfo.map;
    var existingRows = readPotravinyRows(sheet);
    var dupKey = buildFoodDuplicateKey(clean.rawName, clean.jednotka);
    var derivedFoodId = 'fd_' + (opId ? opId.slice(0, 12) : _generateHexToken48().slice(0, 12));

    var macroCheck = computeFoodMacroWarning(clean.kcal, clean.proteinG, clean.carbsG, clean.fatG);

    if (opId && opHistory.indexOf(opId) !== -1) {
      var replayMatch = null;
      for (var r = 0; r < existingRows.length; r++) {
        if (existingRows[r].foodId === derivedFoodId || buildFoodDuplicateKey(existingRows[r].name, existingRows[r].jednotka) === dupKey) {
          replayMatch = existingRows[r];
          break;
        }
      }
      return okResponse({
        status: 'saved',
        deduplicated: true,
        macroWarning: macroCheck.warning ? macroCheck : null,
        food: replayMatch
      });
    }

    for (var d = 0; d < existingRows.length; d++) {
      if (buildFoodDuplicateKey(existingRows[d].name, existingRows[d].jednotka) === dupKey) {
        if (opId) {
          opHistory.push(opId);
          saveOpIdHistory(props, opHistory);
        }
        return okResponse({
          status: 'duplicate',
          deduplicated: false,
          food: existingRows[d]
        });
      }
    }

    var submittedAt = typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function'
      ? Utilities.formatDate(new Date(), cfg.timezone || 'Europe/Bratislava', 'yyyy-MM-dd HH:mm')
      : new Date().toISOString().slice(0, 16).replace('T', ' ');
    var submittedBy = sanitizeTextForSheet(cfg.clientLabel || 'Klient', 60);

    var targetRow = findFirstEmptyPotravinyRow(sheet, colMap.name);

    var fieldValues = {
      food_id: derivedFoodId,
      name: clean.name,
      jednotka: clean.jednotka,
      rola: clean.rola,
      zero_waste_pravidlo: clean.zeroWastePravidlo,
      obchod: clean.obchod,
      kcal: clean.kcal !== null ? clean.kcal : '',
      protein_g: clean.proteinG !== null ? clean.proteinG : '',
      carbs_g: clean.carbsG !== null ? clean.carbsG : '',
      fat_g: clean.fatG !== null ? clean.fatG : '',
      velkost_balenia: clean.velkostBalenia !== null ? clean.velkostBalenia : '',
      submitted_at: submittedAt,
      submitted_by: submittedBy,
      source: 'pwa'
    };
    if (clean.status) {
      fieldValues.status = clean.status;
    }

    var textCols = ['food_id', 'name', 'status', 'jednotka', 'rola', 'zero_waste_pravidlo', 'obchod', 'submitted_at', 'submitted_by', 'source'];
    Object.keys(fieldValues).forEach(function (colKey) {
      if (colKey === 'kcal_balenie') return;
      var cIdx = colMap[colKey];
      if (cIdx === undefined) return;
      var val = fieldValues[colKey];
      if (val === '' || val === null || val === undefined) return;
      var cellRange = sheet.getRange(targetRow, cIdx + 1, 1, 1);
      cellRange.setValue(val);
      if (textCols.indexOf(colKey) !== -1) {
        cellRange.setNumberFormat('@');
      }
    });

    if (opId) {
      opHistory.push(opId);
      saveOpIdHistory(props, opHistory);
    }

    return okResponse({
      status: 'saved',
      deduplicated: false,
      macroWarning: macroCheck.warning ? macroCheck : null,
      food: {
        rowNumber: targetRow,
        foodId: derivedFoodId,
        name: clean.name,
        status: clean.status,
        jednotka: clean.jednotka,
        rola: clean.rola,
        zeroWastePravidlo: clean.zeroWastePravidlo,
        obchod: clean.obchod,
        kcal: clean.kcal,
        proteinG: clean.proteinG,
        carbsG: clean.carbsG,
        fatG: clean.fatG,
        velkostBalenia: clean.velkostBalenia,
        submittedAt: submittedAt,
        submittedBy: submittedBy,
        source: 'pwa'
      }
    });
  } finally {
    lock.releaseLock();
  }
}

function validateFoodUpdatePatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Neplatný objekt pre úpravu potraviny.' };
  }
  var has = function (k) { return Object.prototype.hasOwnProperty.call(raw, k); };
  var patch = {};
  var count = 0;

  function parseBoundedMacro(val, min, max, isInt, label) {
    if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
      return { ok: true, value: null };
    }
    var n = parseFlexibleNumber(val);
    if (n === null || !isFinite(n) || n < min || n > max) {
      return { ok: false, error: label + ' musí byť číslo ' + min + '–' + max + '.' };
    }
    return { ok: true, value: isInt ? Math.round(n) : Math.round(n * 10) / 10 };
  }

  if (has('name')) {
    var rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (rawName.length < 2 || rawName.length > 80) {
      return { ok: false, error: 'Názov potraviny musí mať 2–80 znakov.' };
    }
    patch.name = sanitizeTextForSheet(rawName, 80);
    patch.rawName = rawName;
    count++;
  }

  if (has('jednotka')) {
    var rawUnit = typeof raw.jednotka === 'string' ? raw.jednotka.trim().toLowerCase() : '';
    if (ALLOWED_FOOD_UNITS.indexOf(rawUnit) === -1) {
      return { ok: false, error: 'Jednotka musí byť 100g, 100ml alebo 1ks.' };
    }
    patch.jednotka = rawUnit;
    count++;
  }

  if (has('status')) {
    var rawStatus = raw.status === null || raw.status === undefined ? '' : String(raw.status).trim().toLowerCase();
    if (rawStatus && ALLOWED_FOOD_STATUSES.indexOf(rawStatus) === -1) {
      return { ok: false, error: 'Preferencia (status) musí byť preferujem, ok, zaloha alebo nejem.' };
    }
    patch.status = rawStatus;
    count++;
  }

  if (has('rola')) {
    var rawRola = raw.rola === null || raw.rola === undefined ? '' : String(raw.rola).trim();
    patch.rola = rawRola ? sanitizeTextForSheet(rawRola, 60) : '';
    count++;
  }

  if (has('obchod')) {
    var rawObchod = raw.obchod === null || raw.obchod === undefined ? '' : String(raw.obchod).trim();
    patch.obchod = rawObchod ? sanitizeTextForSheet(rawObchod, 60) : '';
    count++;
  }

  if (has('zeroWastePravidlo') || has('zero_waste_pravidlo')) {
    var rawZw = has('zeroWastePravidlo') ? raw.zeroWastePravidlo : raw.zero_waste_pravidlo;
    var cleanZw = rawZw === null || rawZw === undefined ? '' : String(rawZw).trim().toLowerCase();
    if (cleanZw && ALLOWED_ZERO_WASTE_RULES.indexOf(cleanZw) === -1) {
      return { ok: false, error: 'Neplatné zero_waste_pravidlo.' };
    }
    patch.zeroWastePravidlo = cleanZw;
    count++;
  }

  if (has('kcal')) {
    var kcalRes = parseBoundedMacro(raw.kcal, 0, 2000, true, 'Kcal');
    if (!kcalRes.ok) return { ok: false, error: kcalRes.error };
    patch.kcal = kcalRes.value;
    count++;
  }

  if (has('proteinG') || has('protein_g')) {
    var pRaw = has('proteinG') ? raw.proteinG : raw.protein_g;
    var pRes = parseBoundedMacro(pRaw, 0, 200, false, 'Bielkoviny');
    if (!pRes.ok) return { ok: false, error: pRes.error };
    patch.proteinG = pRes.value;
    count++;
  }

  if (has('carbsG') || has('carbs_g')) {
    var cRaw = has('carbsG') ? raw.carbsG : raw.carbs_g;
    var cRes = parseBoundedMacro(cRaw, 0, 200, false, 'Sacharidy');
    if (!cRes.ok) return { ok: false, error: cRes.error };
    patch.carbsG = cRes.value;
    count++;
  }

  if (has('fatG') || has('fat_g')) {
    var fRaw = has('fatG') ? raw.fatG : raw.fat_g;
    var fRes = parseBoundedMacro(fRaw, 0, 200, false, 'Tuky');
    if (!fRes.ok) return { ok: false, error: fRes.error };
    patch.fatG = fRes.value;
    count++;
  }

  if (has('velkostBalenia') || has('velkost_balenia')) {
    var pkRaw = has('velkostBalenia') ? raw.velkostBalenia : raw.velkost_balenia;
    var pkRes = parseBoundedMacro(pkRaw, 0.1, 10000, false, 'Veľkosť balenia');
    if (!pkRes.ok) return { ok: false, error: pkRes.error };
    patch.velkostBalenia = pkRes.value;
    count++;
  }

  if (count === 0) {
    return { ok: false, error: 'Chýbajú polia na úpravu potraviny.' };
  }
  return { ok: true, patch: patch };
}

function handleUpdateFood(payload, cfg) {
  var rawPatch = payload && (payload.patch || payload.food);
  var validated = validateFoodUpdatePatch(rawPatch);
  if (!validated.ok) {
    return errResponse('INVALID_FOOD', validated.error);
  }
  var patch = validated.patch;

  var opened = getFoodDbSpreadsheet();
  if (!opened.ok) {
    return errResponse(opened.code, opened.error);
  }

  var opId = normalizeOpId(payload.opId);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    return errResponse('LOCK_TIMEOUT', 'Server je zaneprázdnený, skúste znova.');
  }

  try {
    var props = getScriptProps();
    var opHistory = loadOpIdHistory(props);
    var sheet = opened.spreadsheet.getSheetByName(POTRAVINY_SHEET_NAME);
    if (!sheet) {
      return errResponse('FOOD_NOT_FOUND', 'Hárok Potraviny neexistuje.');
    }

    var colInfo = ensurePotravinyColumns(sheet);
    var colMap = colInfo.map;
    var existingRows = readPotravinyRows(sheet);

    var reqFoodId = String((payload && (payload.foodId || payload.food_id)) || '').trim();
    var matchName = String((payload && (payload.matchName || payload.match_name)) || '').trim();
    var matchUnit = String((payload && (payload.matchUnit || payload.match_unit)) || '').trim().toLowerCase();

    var target = null;
    if (reqFoodId) {
      for (var i = 0; i < existingRows.length; i++) {
        if (existingRows[i].foodId === reqFoodId) {
          target = existingRows[i];
          break;
        }
      }
    }
    if (!target && matchName && matchUnit) {
      var fallbackMatch = null;
      for (var j = 0; j < existingRows.length; j++) {
        var row = existingRows[j];
        if (String(row.name || '').trim() === matchName && String(row.jednotka || '').trim().toLowerCase() === matchUnit) {
          if (!row.foodId) {
            target = row;
            break;
          }
          if (!fallbackMatch) fallbackMatch = row;
        }
      }
      if (!target) target = fallbackMatch;
    }

    if (!target) {
      return errResponse('FOOD_NOT_FOUND', 'Potravina sa v tabuľke Potraviny nenašla.');
    }

    if (opId && opHistory.indexOf(opId) !== -1) {
      var replayWarn = computeFoodMacroWarning(target.kcal, target.proteinG, target.carbsG, target.fatG);
      return okResponse({
        status: 'updated',
        deduplicated: true,
        backfilledFoodId: false,
        macroWarning: replayWarn.warning ? replayWarn : null,
        food: target
      });
    }

    var hasKey = function (k) { return Object.prototype.hasOwnProperty.call(patch, k); };
    var finalRawName = hasKey('rawName') ? patch.rawName : target.name;
    var finalUnit = hasKey('jednotka') ? patch.jednotka : target.jednotka;
    var finalDupKey = buildFoodDuplicateKey(finalRawName, finalUnit);

    if (hasKey('name') || hasKey('jednotka')) {
      for (var d = 0; d < existingRows.length; d++) {
        var other = existingRows[d];
        if (other.rowNumber === target.rowNumber) continue;
        if (buildFoodDuplicateKey(other.name, other.jednotka) === finalDupKey) {
          return errResponse('INVALID_FOOD', 'Potravina s týmto názvom a jednotkou už existuje.');
        }
      }
    }

    var resolvedFoodId = target.foodId;
    var backfilledFoodId = false;
    if (!resolvedFoodId) {
      resolvedFoodId = 'fd_' + (opId ? opId.slice(0, 12) : _generateHexToken48().slice(0, 12));
      backfilledFoodId = true;
    }

    var writes = {};
    if (backfilledFoodId) writes.food_id = resolvedFoodId;
    if (hasKey('name')) writes.name = patch.name;
    if (hasKey('jednotka')) writes.jednotka = patch.jednotka;
    if (hasKey('status')) writes.status = patch.status;
    if (hasKey('rola')) writes.rola = patch.rola;
    if (hasKey('zeroWastePravidlo')) writes.zero_waste_pravidlo = patch.zeroWastePravidlo;
    if (hasKey('obchod')) writes.obchod = patch.obchod;
    if (hasKey('kcal')) writes.kcal = patch.kcal === null ? '' : patch.kcal;
    if (hasKey('proteinG')) writes.protein_g = patch.proteinG === null ? '' : patch.proteinG;
    if (hasKey('carbsG')) writes.carbs_g = patch.carbsG === null ? '' : patch.carbsG;
    if (hasKey('fatG')) writes.fat_g = patch.fatG === null ? '' : patch.fatG;
    if (hasKey('velkostBalenia')) writes.velkost_balenia = patch.velkostBalenia === null ? '' : patch.velkostBalenia;

    var textCols = ['food_id', 'name', 'status', 'jednotka', 'rola', 'zero_waste_pravidlo', 'obchod'];
    Object.keys(writes).forEach(function (colKey) {
      if (colKey === 'kcal_balenie') return;
      var cIdx = colMap[colKey];
      if (cIdx === undefined) return;
      var cellRange = sheet.getRange(target.rowNumber, cIdx + 1, 1, 1);
      cellRange.setValue(writes[colKey]);
      if (textCols.indexOf(colKey) !== -1) {
        cellRange.setNumberFormat('@');
      }
    });

    var updatedFood = {
      rowNumber: target.rowNumber,
      foodId: resolvedFoodId,
      name: hasKey('name') ? patch.name : target.name,
      status: hasKey('status') ? patch.status : target.status,
      jednotka: hasKey('jednotka') ? patch.jednotka : target.jednotka,
      rola: hasKey('rola') ? patch.rola : target.rola,
      zeroWastePravidlo: hasKey('zeroWastePravidlo') ? patch.zeroWastePravidlo : target.zeroWastePravidlo,
      obchod: hasKey('obchod') ? patch.obchod : target.obchod,
      kcal: hasKey('kcal') ? patch.kcal : target.kcal,
      proteinG: hasKey('proteinG') ? patch.proteinG : target.proteinG,
      carbsG: hasKey('carbsG') ? patch.carbsG : target.carbsG,
      fatG: hasKey('fatG') ? patch.fatG : target.fatG,
      velkostBalenia: hasKey('velkostBalenia') ? patch.velkostBalenia : target.velkostBalenia,
      submittedAt: target.submittedAt,
      submittedBy: target.submittedBy,
      source: target.source
    };

    var macroCheck = computeFoodMacroWarning(updatedFood.kcal, updatedFood.proteinG, updatedFood.carbsG, updatedFood.fatG);

    if (opId) {
      opHistory.push(opId);
      saveOpIdHistory(props, opHistory);
    }

    return okResponse({
      status: 'updated',
      deduplicated: false,
      backfilledFoodId: backfilledFoodId,
      macroWarning: macroCheck.warning ? macroCheck : null,
      food: updatedFood
    });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Web App entry points
// ---------------------------------------------------------------------------

function doGet() {
  return jsonResponse({ ok: true, service: 'kroky-den-api', version: API_VERSION });
}

function doPost(e) {
  try {
    var rawBody = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
    if (utf8ByteLength(rawBody) > MAX_PAYLOAD_BYTES) return errResponse('PAYLOAD_TOO_LARGE', 'Požiadavka presahuje maximálnu veľkosť 64 KB.');
    if (!rawBody) return errResponse('BAD_REQUEST', 'Prázdne telo požiadavky.');

    var payload;
    try { payload = JSON.parse(rawBody); } catch (_) { return errResponse('BAD_JSON', 'Neplatný JSON formát.'); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return errResponse('BAD_REQUEST', 'Očakávaný JSON objekt.');

    var serverTokenRaw = getScriptProps().getProperty(TOKEN_PROPERTY_KEY);
    var serverToken = typeof serverTokenRaw === 'string' ? serverTokenRaw.trim() : '';
    if (!serverToken || serverToken.length < MIN_TOKEN_LENGTH) return errResponse('UNAUTHORIZED', 'Serverový API token nie je správne nastavený.');

    var clientToken = typeof payload.token === 'string' ? payload.token.trim() : '';
    if (!clientToken || !constantTimeEqual(clientToken, serverToken)) return errResponse('UNAUTHORIZED', 'Neplatný autorizačný token.');

    var action = typeof payload.action === 'string' ? payload.action.trim() : '';
    if (!action) return errResponse('BAD_REQUEST', 'Chýba parameter action.');

    var cfg = loadAppConfig();

    if (action === 'get') return handleGet(cfg);
    if (action === 'add' || action === 'set' || action === 'setDay') return handleWriteAction(action, payload, cfg);
    if (action === 'getTraining') return handleGetTraining(payload, cfg);
    if (action === 'saveTraining') return handleSaveTraining(payload, cfg);
    if (action === 'saveActivity') return handleSaveActivity(payload, cfg);
    if (action === 'refreshCoachSummary') return handleRefreshCoachSummary(payload, cfg);
    if (action === 'getFoods') return handleGetFoods(payload, cfg);
    if (action === 'submitFood') return handleSubmitFood(payload, cfg);
    if (action === 'updateFood') return handleUpdateFood(payload, cfg);
    if (action === 'setConfig' || action === 'saveConfig' || action === 'updateConfig' || action === 'setProfile' || action === 'saveProfile') return handleSetConfig(payload, cfg);
    if (action === 'report') return handleReportAction(payload, cfg);

    return errResponse('UNKNOWN_ACTION', 'Neznáma akcia.');
  } catch (err) {
    if (err && err.code === 'INVALID_RANGE') return errResponse('INVALID_RANGE', err.message || 'Neplatný rozsah.');
    return errResponse('INTERNAL_ERROR', 'Interná chyba servera.');
  }
}