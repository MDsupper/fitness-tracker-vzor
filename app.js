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
const DAY_NOTE_MAX_LEN = 400;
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

const MIN_ENABLED_MODULES = ['steps', 'weight'];

const DEFAULT_MODULE_ORDER = [
  'steps',
  'weight',
  'kcal',
  'sleep',
  'protein_g',
  'resting_hr',
  'navel_cm',
  'retention_flags',
  'training',
  'menstruation'
];

const DEFAULT_WORKOUT_LABELS = ['Full Body A', 'Full Body B', 'Full Body C'];

const ALLOWED_ACTIVITY_PROFILES = ['steps_only', 'home_light', 'other_sport', 'gym'];
const ALLOWED_DIET_MODES = ['flat', 'carb_cycling', '5_2_maintenance'];
const ALLOWED_MEAL_STRUCTURES = ['batch_exact', 'hybrid_anchors', 'family_flexible'];
const ALLOWED_GOAL_TYPES = ['redukcia', 'rekompozicia', 'objem', 'udrzanie'];
const ALLOWED_COACH_TONES = ['kombinovany', 'podporny', 'analyticky', 'ultra_prisny'];
const ALLOWED_SEX_VALUES = ['male', 'female', 'other'];
const ALLOWED_CLIENT_CONFIG_KEYS = [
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
  'moduleOrder',
  'meal_structure',
  'meal_mode',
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
const FORBIDDEN_CONFIG_KEYS = [
  'token',
  'STEPS_API_TOKEN',
  'api_token',
  'schema_version',
  'api_version',
  'version',
  'cycle_start',
  'timezone'
];
const ALLOWED_RESTAURANT_LUNCH_MODES = ['none', 'occasional', 'regular'];
const ALLOWED_DAY_KINDS = ['deficit', 'maintenance', 'off_regime'];
const ALLOWED_ANCHOR_MODES = ['anchor', 'estimate', 'none'];
const ALLOWED_LUNCH_SOURCES = ['home_anchor', 'restaurant', 'estimate', 'none'];
const ALLOWED_KCAL_CONFIDENCE = ['high', 'mixed', 'low'];
const ALLOWED_LUNCH_FLAGS = ['soup', 'fried', 'sauce_fat', 'sweet_drink', 'alcohol_drink', 'dessert_snack'];

const RESTAURANT_LUNCH_BASE = { low: 550, high: 750 };
const RESTAURANT_LUNCH_FLAG_ADDONS = {
  soup: { low: 120, high: 220 },
  fried: { low: 200, high: 350 },
  sauce_fat: { low: 120, high: 250 },
  sweet_drink: { low: 140, high: 220 },
  alcohol_drink: { low: 150, high: 280 },
  dessert_snack: { low: 200, high: 350 }
};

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
  coachTone: 'kombinovany',
  goalType: 'rekompozicia',
  startWeightKg: null,
  targetWeightKg: null,
  heightCm: null,
  birthYear: null,
  sex: '',
  reportFolderId: '',
  reportEmail: '',
  configPopulated: true,
  onboardingCompleted: false,
  onboardingDismissed: false,
  onboardingOpen: false,
  onboardingStep: 1,
  onboardingMode: 'settings',
  onboardingSaving: false,
  onboardingDraft: null,
  onboardingOpenedFromSetup: false,
  pendingAutoOnboarding: false,
  activityProfile: 'steps_only',
  dietMode: 'flat',
  serverMealStructure: 'hybrid_anchors',
  userMealStructure: null,
  hasUserMealStructureOverride: false,
  mealStructure: 'hybrid_anchors',
  maintenanceKcal: null,
  proteinMinG: null,
  proteinMaxG: null,
  restaurantLunchMode: 'none',
  restaurantLunchPerWeek: null,
  adherenceMinDays14: 11,
  wheyAvailable: false,
  plannedWorkoutsPerWeek: 3,
  trainingSplit: 'Full Body',
  workoutLabels: DEFAULT_WORKOUT_LABELS.slice(),
  goal: 10000,
  maxSteps: 100000,
  goals: { steps: 10000, kcal: null, proteinG: null },
  serverEnabledModules: DEFAULT_ENABLED_MODULES.slice(),
  userEnabledModules: null,
  hasUserModuleOverride: false,
  enabledModules: DEFAULT_ENABLED_MODULES.slice(),
  moduleOrder: DEFAULT_MODULE_ORDER.slice(),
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
  reportPeriodDays: 7,
  reportLoading: false,
  reportData: null,
  customFoods: [],
  foodsLoading: false,
  editingFoodTarget: null,
  foodSearchQuery: '',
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
  setupOnboardingBtn: document.getElementById('setupOnboardingBtn'),
  setupModulesBtn: document.getElementById('setupModulesBtn'),
  setupCancelBtn: document.getElementById('setupCancelBtn'),
  setupClearBtn: document.getElementById('setupClearBtn'),
  configExportBtn: document.getElementById('configExportBtn'),
  configCopyBtn: document.getElementById('configCopyBtn'),
  configImportFileInput: document.getElementById('configImportFileInput'),
  configImportFileBtn: document.getElementById('configImportFileBtn'),
  configImportTextarea: document.getElementById('configImportTextarea'),
  configImportApplyBtn: document.getElementById('configImportApplyBtn'),
  configBackupStatus: document.getElementById('configBackupStatus'),

  appScroll: document.getElementById('appScroll'),
  appView: document.getElementById('appView'),
  appTopbar: document.getElementById('appTopbar'),
  statusWrap: document.getElementById('statusWrap'),
  statusDot: document.getElementById('statusDot'),
  statusText: document.getElementById('statusText'),
  topbarTitle: document.getElementById('topbarTitle'),
  topbarSubtitle: document.getElementById('topbarSubtitle'),
  reportBtn: document.getElementById('reportBtn'),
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
  weightTrendCard: document.getElementById('weightTrendCard'),
  weightAvgValue: document.getElementById('weightAvgValue'),
  weightAvgMeta: document.getElementById('weightAvgMeta'),
  weightSparkWrap: document.getElementById('weightSparkWrap'),
  weightMinVal: document.getElementById('weightMinVal'),
  weightMaxVal: document.getElementById('weightMaxVal'),
  weightDeltaVal: document.getElementById('weightDeltaVal'),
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

  detailedWeightCard: document.querySelector('#dayDetailedView > [data-module="weight"]'),
  detailedKcalCard: document.querySelector('#dayDetailedView > [data-module="kcal"]'),
  detailedSleepCards: Array.from(document.querySelectorAll('#dayDetailedView > [data-module="sleep"]')),
  detailedProteinCard: document.querySelector('#dayDetailedView > [data-module="protein_g"]'),
  detailedHrCard: document.querySelector('#dayDetailedView > [data-module="resting_hr"]'),
  detailedNavelCard: document.querySelector('#dayDetailedView > [data-module="navel_cm"]'),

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

  dayKindCard: document.getElementById('dayKindCard'),
  dayKindHint: document.getElementById('dayKindHint'),
  dayKindBtns: Array.from(document.querySelectorAll('#dayKindRow .seg-btn')),
  dayKindNote: document.getElementById('dayKindNote'),

  mealAnchorsCard: document.getElementById('mealAnchorsCard'),
  mealAnchorsHint: document.getElementById('mealAnchorsHint'),
  anchorBtns: Array.from(document.querySelectorAll('[data-anchor-field]')),
  restaurantLunchWrap: document.getElementById('restaurantLunchWrap'),
  lunchFlagBtns: Array.from(document.querySelectorAll('[data-lunch-flag]')),
  lunchMenuNoteInput: document.getElementById('lunchMenuNoteInput'),
  lunchEstimateText: document.getElementById('lunchEstimateText'),
  applyLunchEstimateBtn: document.getElementById('applyLunchEstimateBtn'),

  optionalMacrosCard: document.getElementById('optionalMacrosCard'),
  optCarbsInput: document.getElementById('optCarbsInput'),
  optFatInput: document.getElementById('optFatInput'),

  batchExactCard: document.getElementById('batchExactCard'),
  batchExactHint: document.getElementById('batchExactHint'),
  batchGoalSummary: document.getElementById('batchGoalSummary'),
  mealSlotInputs: Array.from(document.querySelectorAll('[data-meal-slot]')),
  mealSlotR: document.getElementById('mealSlotR'),
  mealSlotO: document.getElementById('mealSlotO'),
  mealSlotS: document.getElementById('mealSlotS'),
  mealSlotV: document.getElementById('mealSlotV'),
  mealCodesFallbackWrap: document.getElementById('mealCodesFallbackWrap'),
  mealCodesRawInput: document.getElementById('mealCodesRawInput'),
  batchPrimaryMacrosGrid: document.getElementById('batchPrimaryMacrosGrid'),
  batchKcalField: document.getElementById('batchKcalField'),
  batchProteinField: document.getElementById('batchProteinField'),
  batchExtraMacrosDetails: document.getElementById('batchExtraMacrosDetails'),
  batchKcalInput: document.getElementById('batchKcalInput'),
  batchProteinInput: document.getElementById('batchProteinInput'),
  batchCarbsInput: document.getElementById('batchCarbsInput'),
  batchFatInput: document.getElementById('batchFatInput'),

  retentionCard: document.getElementById('retentionCard'),
  retentionHint: document.getElementById('retentionHint'),
  retentionRow: document.getElementById('retentionRow'),
  flagBtns: Array.from(document.querySelectorAll('#retentionRow .flag-chip[data-flag]')),

  dayDateLabel: document.getElementById('dayDateLabel'),
  activityCard: document.getElementById('activityCard'),
  activityBtns: Array.from(document.querySelectorAll('#activityRow .seg-btn')),
  workoutRow: document.getElementById('workoutRow'),

  panelTraining: document.getElementById('panelTraining'),

  dayModulesBar: document.getElementById('dayModulesBar'),
  dayModulesBtn: document.getElementById('dayModulesBtn'),
  dayModulesMeta: document.getElementById('dayModulesMeta'),
  dayFoodSubmitBtn: document.getElementById('dayFoodSubmitBtn'),
  dayFoodPendingMeta: document.getElementById('dayFoodPendingMeta'),

  dayNoteCard: document.getElementById('dayNoteCard'),
  dayNoteInput: document.getElementById('dayNoteInput'),
  dayNoteCounter: document.getElementById('dayNoteCounter'),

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
  navTrainingLabel: document.getElementById('navTrainingLabel'),
  navSettings: document.getElementById('navSettings'),

  reportModalBackdrop: document.getElementById('reportModalBackdrop'),
  reportCloseBtn: document.getElementById('reportCloseBtn'),
  reportPeriod7Btn: document.getElementById('reportPeriod7Btn'),
  reportPeriod14Btn: document.getElementById('reportPeriod14Btn'),
  reportPeriod30Btn: document.getElementById('reportPeriod30Btn'),
  reportLoadBtn: document.getElementById('reportLoadBtn'),
  reportMeta: document.getElementById('reportMeta'),
  reportSummary: document.getElementById('reportSummary'),
  statsWeightCard: document.getElementById('statsWeightCard'),
  statsWeightMeta: document.getElementById('statsWeightMeta'),
  statsWeightChart: document.getElementById('statsWeightChart'),
  statsWeightMin: document.getElementById('statsWeightMin'),
  statsWeightMax: document.getElementById('statsWeightMax'),
  statsWeightDelta: document.getElementById('statsWeightDelta'),
  statsStepsCard: document.getElementById('statsStepsCard'),
  statsStepsMeta: document.getElementById('statsStepsMeta'),
  statsStepsChart: document.getElementById('statsStepsChart'),
  statsRecoveryCard: document.getElementById('statsRecoveryCard'),
  statsRecoveryGrid: document.getElementById('statsRecoveryGrid'),
  statsRecentDaysCard: document.getElementById('statsRecentDaysCard'),
  statsRecentDaysMeta: document.getElementById('statsRecentDaysMeta'),
  statsRecentDaysList: document.getElementById('statsRecentDaysList'),
  reportNote: document.getElementById('reportNote'),
  reportActions: document.getElementById('reportActions'),
  reportDownloadBtn: document.getElementById('reportDownloadBtn'),
  reportDownloadHint: document.getElementById('reportDownloadHint'),

  foodSubmitModalBackdrop: document.getElementById('foodSubmitModalBackdrop'),
  foodModalCloseBtn: document.getElementById('foodModalCloseBtn'),
  foodSubmitForm: document.getElementById('foodSubmitForm'),
  foodEditBanner: document.getElementById('foodEditBanner'),
  foodEditBannerText: document.getElementById('foodEditBannerText'),
  foodCancelEditBtn: document.getElementById('foodCancelEditBtn'),
  foodNameInput: document.getElementById('foodNameInput'),
  foodUnitSelect: document.getElementById('foodUnitSelect'),
  foodKcalInput: document.getElementById('foodKcalInput'),
  foodProteinInput: document.getElementById('foodProteinInput'),
  foodCarbsInput: document.getElementById('foodCarbsInput'),
  foodFatInput: document.getElementById('foodFatInput'),
  foodPackSizeInput: document.getElementById('foodPackSizeInput'),
  foodStatusSelect: document.getElementById('foodStatusSelect'),
  foodMacroWarning: document.getElementById('foodMacroWarning'),
  foodExtraDetails: document.getElementById('foodExtraDetails'),
  foodRoleInput: document.getElementById('foodRoleInput'),
  foodZeroWasteSelect: document.getElementById('foodZeroWasteSelect'),
  foodShopInput: document.getElementById('foodShopInput'),
  foodFormStatus: document.getElementById('foodFormStatus'),
  foodSubmitBtn: document.getElementById('foodSubmitBtn'),
  foodRefreshBtn: document.getElementById('foodRefreshBtn'),
  foodSearchInput: document.getElementById('foodSearchInput'),
  foodPendingList: document.getElementById('foodPendingList'),

  modulesModalBackdrop: document.getElementById('modulesModalBackdrop'),
  modulesCloseBtn: document.getElementById('modulesCloseBtn'),
  modulesStatusNote: document.getElementById('modulesStatusNote'),
  modulesPresetMinBtn: document.getElementById('modulesPresetMinBtn'),
  modulesPresetStandardBtn: document.getElementById('modulesPresetStandardBtn'),
  modulesPresetAllBtn: document.getElementById('modulesPresetAllBtn'),
  modulesList: document.getElementById('modulesList'),
  moduleSubKcal: document.getElementById('moduleSub_kcal'),
  moduleSubProtein: document.getElementById('moduleSub_protein_g'),
  mealStructureBtns: Array.from(document.querySelectorAll('[data-meal-structure]')),
  modulesResetBtn: document.getElementById('modulesResetBtn'),
  moduleToggleInputs: Array.from(document.querySelectorAll('[data-module-toggle]')),
  moduleMoveBtns: Array.from(document.querySelectorAll('[data-module-move]')),

  onboardingModalBackdrop: document.getElementById('onboardingModalBackdrop'),
  onboardingModalTitle: document.getElementById('onboardingModalTitle'),
  onboardingModalSubtitle: document.getElementById('onboardingModalSubtitle'),
  onboardingCloseBtn: document.getElementById('onboardingCloseBtn'),
  onboardingStepTabs: [
    document.getElementById('onboardingStepTab1'),
    document.getElementById('onboardingStepTab2'),
    document.getElementById('onboardingStepTab3')
  ],
  onboardingStepPanels: [
    document.getElementById('onboardingStep1'),
    document.getElementById('onboardingStep2'),
    document.getElementById('onboardingStep3')
  ],
  onboardingForm: document.getElementById('onboardingForm'),
  onbClientLabel: document.getElementById('onbClientLabel'),
  onbGoalTypeBtns: Array.from(document.querySelectorAll('[data-onb-goal-type]')),
  onbGoalSteps: document.getElementById('onbGoalSteps'),
  onbValGoalSteps: document.getElementById('onbValGoalSteps'),
  onbMaxSteps: document.getElementById('onbMaxSteps'),
  onbValMaxSteps: document.getElementById('onbValMaxSteps'),
  onbGoalKcal: document.getElementById('onbGoalKcal'),
  onbValGoalKcal: document.getElementById('onbValGoalKcal'),
  onbGoalProtein: document.getElementById('onbGoalProtein'),
  onbValGoalProtein: document.getElementById('onbValGoalProtein'),
  onbProteinMin: document.getElementById('onbProteinMin'),
  onbValProteinMin: document.getElementById('onbValProteinMin'),
  onbProteinMax: document.getElementById('onbProteinMax'),
  onbValProteinMax: document.getElementById('onbValProteinMax'),
  onbMaintenanceKcal: document.getElementById('onbMaintenanceKcal'),
  onbValMaintenanceKcal: document.getElementById('onbValMaintenanceKcal'),
  onbStartWeight: document.getElementById('onbStartWeight'),
  onbValStartWeight: document.getElementById('onbValStartWeight'),
  onbTargetWeight: document.getElementById('onbTargetWeight'),
  onbValTargetWeight: document.getElementById('onbValTargetWeight'),
  onbHeightCm: document.getElementById('onbHeightCm'),
  onbValHeightCm: document.getElementById('onbValHeightCm'),
  onbBirthYear: document.getElementById('onbBirthYear'),
  onbValBirthYear: document.getElementById('onbValBirthYear'),
  onbSexBtns: Array.from(document.querySelectorAll('[data-onb-sex]')),
  onbPresetMinBtn: document.getElementById('onbPresetMinBtn'),
  onbPresetStandardBtn: document.getElementById('onbPresetStandardBtn'),
  onbPresetAllBtn: document.getElementById('onbPresetAllBtn'),
  onbModulesList: document.getElementById('onbModulesList'),
  onbModuleToggleInputs: Array.from(document.querySelectorAll('[data-onb-module-toggle]')),
  onbModuleMoveBtns: Array.from(document.querySelectorAll('[data-onb-module-move]')),
  onbMealModeBtns: Array.from(document.querySelectorAll('[data-onb-meal-mode]')),
  onbDietModeBtns: Array.from(document.querySelectorAll('[data-onb-diet-mode]')),
  onbRestaurantLunchModeBtns: Array.from(document.querySelectorAll('[data-onb-restaurant-lunch-mode]')),
  onbRestaurantLunchPerWeek: document.getElementById('onbRestaurantLunchPerWeek'),
  onbValRestaurantLunchPerWeek: document.getElementById('onbValRestaurantLunchPerWeek'),
  onbAdherenceMinDays14: document.getElementById('onbAdherenceMinDays14'),
  onbValAdherenceMinDays14: document.getElementById('onbValAdherenceMinDays14'),
  onbWheyAvailable: document.getElementById('onbWheyAvailable'),
  onbActivityProfileBtns: Array.from(document.querySelectorAll('[data-onb-activity-profile]')),
  onbPlannedWorkouts: document.getElementById('onbPlannedWorkouts'),
  onbValPlannedWorkouts: document.getElementById('onbValPlannedWorkouts'),
  onbTrainingSplit: document.getElementById('onbTrainingSplit'),
  onbWorkoutLabels: document.getElementById('onbWorkoutLabels'),
  onbCoachToneBtns: Array.from(document.querySelectorAll('[data-onb-coach-tone]')),
  onbReportFolderId: document.getElementById('onbReportFolderId'),
  onbValReportFolderId: document.getElementById('onbValReportFolderId'),
  onbReportEmail: document.getElementById('onbReportEmail'),
  onbValReportEmail: document.getElementById('onbValReportEmail'),
  onboardingValidationSummary: document.getElementById('onboardingValidationSummary'),
  onboardingSyncStatus: document.getElementById('onboardingSyncStatus'),
  onboardingBackBtn: document.getElementById('onboardingBackBtn'),
  onboardingNextBtn: document.getElementById('onboardingNextBtn'),
  onboardingSaveBtn: document.getElementById('onboardingSaveBtn'),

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

function sanitizeEnabledModulesStrict(list) {
  if (!Array.isArray(list)) return [];
  const valid = [];
  for (let i = 0; i < list.length; i++) {
    const id = typeof list[i] === 'string' ? list[i].trim() : '';
    if (id && Object.prototype.hasOwnProperty.call(MODULE_REGISTRY, id) && valid.indexOf(id) === -1) {
      valid.push(id);
    }
  }
  return valid;
}

function normalizeEnabledModules(list) {
  const valid = sanitizeEnabledModulesStrict(list);
  return valid.length > 0 ? valid : DEFAULT_ENABLED_MODULES.slice();
}

function areModuleSetsEqual(a, b) {
  const listA = sanitizeEnabledModulesStrict(a);
  const listB = sanitizeEnabledModulesStrict(b);
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    if (listB.indexOf(listA[i]) === -1) return false;
  }
  return true;
}

function getAllModuleIds() {
  return Object.keys(MODULE_REGISTRY);
}

function normalizeModuleOrder(raw) {
  const out = [];
  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const id = typeof raw[i] === 'string' ? raw[i].trim() : '';
      if (id && Object.prototype.hasOwnProperty.call(MODULE_REGISTRY, id) && out.indexOf(id) === -1) {
        out.push(id);
      }
    }
  }
  for (let i = 0; i < DEFAULT_MODULE_ORDER.length; i++) {
    const id = DEFAULT_MODULE_ORDER[i];
    if (out.indexOf(id) === -1) {
      out.push(id);
    }
  }
  return out;
}

function areModuleOrdersEqual(a, b) {
  const listA = normalizeModuleOrder(a);
  const listB = normalizeModuleOrder(b);
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

function isBatchExactMealStructure() {
  return normalizeMealStructure(state.mealStructure) === 'batch_exact';
}

function isStandaloneKcalHidden() {
  return isBatchExactMealStructure();
}

function isStandaloneProteinHidden() {
  return isBatchExactMealStructure();
}

function buildUnifiedMacroDayPatch(rawPatch, currentDay) {
  const patch = Object.assign({}, rawPatch);
  const touchesMacro =
    Object.prototype.hasOwnProperty.call(patch, 'kcal') ||
    Object.prototype.hasOwnProperty.call(patch, 'proteinG') ||
    Object.prototype.hasOwnProperty.call(patch, 'carbsG') ||
    Object.prototype.hasOwnProperty.call(patch, 'fatG') ||
    Object.prototype.hasOwnProperty.call(patch, 'mealCodes');
  if (touchesMacro && currentDay) {
    if (!Object.prototype.hasOwnProperty.call(patch, 'kcal')) {
      const existingKcal = toFiniteOrNull(currentDay.kcal);
      if (existingKcal !== null) {
        patch.kcal = Math.round(existingKcal);
      }
    }
    if (!Object.prototype.hasOwnProperty.call(patch, 'proteinG')) {
      const existingProtein = toFiniteOrNull(currentDay.proteinG);
      if (existingProtein !== null) {
        patch.proteinG = Math.round(existingProtein);
      }
    }
  }
  return patch;
}

function normalizeDayNoteText(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, DAY_NOTE_MAX_LEN);
}

function buildDayNotePatch(rawNote, currentDay) {
  const next = normalizeDayNoteText(rawNote);
  const prev = currentDay && typeof currentDay.note === 'string'
    ? normalizeDayNoteText(currentDay.note)
    : null;
  if (prev === next) return null;
  return { note: next };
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

function normalizeEnum(raw, allowed, fallback) {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return allowed.indexOf(v) !== -1 ? v : fallback;
}

function normalizeEnumOrNull(raw, allowed) {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return allowed.indexOf(v) !== -1 ? v : null;
}

function normalizeActivityProfile(raw) {
  return normalizeEnum(raw, ALLOWED_ACTIVITY_PROFILES, 'steps_only');
}

function normalizeDietMode(raw) {
  return normalizeEnum(raw, ALLOWED_DIET_MODES, 'flat');
}

function normalizeMealStructure(raw) {
  return normalizeEnum(raw, ALLOWED_MEAL_STRUCTURES, 'hybrid_anchors');
}

function cleanMealSlotValue(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28);
}

function serializeMealSlots(slots) {
  if (!slots || typeof slots !== 'object') return null;
  const parts = [
    cleanMealSlotValue(slots.r),
    cleanMealSlotValue(slots.o),
    cleanMealSlotValue(slots.s),
    cleanMealSlotValue(slots.v)
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join(' | ').slice(0, 120);
}

function matchMealSlotKey(token) {
  const t = typeof token === 'string' ? token.trim() : '';
  if (!t) return null;
  if (/^R(?:\d|[\s:\-–]|$)/i.test(t)) return 'r';
  if (/^O(?:\d|[\s:\-–]|$)/i.test(t)) return 'o';
  if (/^(?:S(?:W|A)?\d|S(?:[\s:\-–]|$))/i.test(t)) return 's';
  if (/^V(?:\d|[\s:\-–]|$)/i.test(t)) return 'v';
  return null;
}

function parseMealCodesToSlots(raw) {
  const result = { r: '', o: '', s: '', v: '', fallbackRaw: '' };
  if (typeof raw !== 'string' || !raw.trim()) return result;
  const trimmed = raw.trim().slice(0, 120);
  const parts = trimmed.split('|').map(p => p.trim()).filter(Boolean);
  if (parts.length === 0) return result;
  const parsed = { r: '', o: '', s: '', v: '' };
  for (let i = 0; i < parts.length; i++) {
    const key = matchMealSlotKey(parts[i]);
    if (!key || parsed[key]) {
      result.fallbackRaw = trimmed;
      return result;
    }
    parsed[key] = parts[i].slice(0, 28);
  }
  result.r = parsed.r;
  result.o = parsed.o;
  result.s = parsed.s;
  result.v = parsed.v;
  return result;
}

function normalizeRestaurantLunchMode(raw) {
  return normalizeEnum(raw, ALLOWED_RESTAURANT_LUNCH_MODES, 'none');
}

function normalizeAdherenceMinDays14(raw) {
  const num = toFiniteOrNull(raw);
  if (num === null) return 11;
  return Math.max(1, Math.min(14, Math.round(num)));
}

function validateOnboardingField(fieldName, rawValue, maxStepsCap) {
  const stepCap = (typeof maxStepsCap === 'number' && isFinite(maxStepsCap) && maxStepsCap >= 100)
    ? Math.round(maxStepsCap)
    : 100000;
  if (rawValue === null || rawValue === undefined) {
    return { valid: true, value: null, message: '' };
  }
  const str = String(rawValue).trim();
  if (!str) {
    return { valid: true, value: fieldName === 'sex' ? '' : null, message: '' };
  }

  if (fieldName === 'client_label' || fieldName === 'training_split') {
    return { valid: true, value: str.slice(0, 60), message: '' };
  }

  if (fieldName === 'workout_labels') {
    const items = str.split(',').map(s => s.trim().slice(0, 60)).filter(Boolean);
    const unique = [];
    for (let i = 0; i < items.length; i++) {
      if (unique.indexOf(items[i]) === -1) unique.push(items[i]);
      if (unique.length >= 12) break;
    }
    return { valid: true, value: unique.length > 0 ? unique.join(', ') : null, message: '' };
  }

  if (fieldName === 'goal_steps' || fieldName === 'steps') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj celé číslo 100–' + formatNum(stepCap) + '.' };
    }
    const n = parseInt(str, 10);
    if (n < 100 || n > stepCap) {
      return { valid: false, value: null, message: 'Rozsah krokov: 100–' + formatNum(stepCap) + '.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'max_steps') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj celé číslo 1 000–500 000.' };
    }
    const n = parseInt(str, 10);
    if (n < 1000 || n > 500000) {
      return { valid: false, value: null, message: 'Rozsah: 1 000–500 000 krokov.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'goal_kcal' || fieldName === 'maintenance_kcal') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj celé číslo 500–12 000 kcal.' };
    }
    const n = parseInt(str, 10);
    if (n < 500 || n > 12000) {
      return { valid: false, value: null, message: 'Rozsah: 500–12 000 kcal.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'goal_protein_g' || fieldName === 'protein_min_g' || fieldName === 'protein_max_g') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj celé číslo 20–500 g.' };
    }
    const n = parseInt(str, 10);
    if (n < 20 || n > 500) {
      return { valid: false, value: null, message: 'Rozsah: 20–500 g.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'start_weight_kg' || fieldName === 'target_weight_kg') {
    const cleaned = str.replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
      return { valid: false, value: null, message: 'Zadaj váhu 30–250 kg.' };
    }
    const n = Math.round(parseFloat(cleaned) * 10) / 10;
    if (!isFinite(n) || n < 30 || n > 250) {
      return { valid: false, value: null, message: 'Rozsah: 30–250 kg.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'height_cm') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj výšku 100–250 cm.' };
    }
    const n = parseInt(str, 10);
    if (n < 100 || n > 250) {
      return { valid: false, value: null, message: 'Rozsah: 100–250 cm.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'birth_year') {
    if (!/^\d{4}$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj 4-ciferný rok 1920–2020.' };
    }
    const n = parseInt(str, 10);
    if (n < 1920 || n > 2020) {
      return { valid: false, value: null, message: 'Rozsah: 1920–2020.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'sex') {
    const mapped = normalizeSex(str);
    const low = str.toLowerCase();
    if (!mapped && low !== 'none' && low !== 'unspecified' && low !== 'neuvedene' && low !== 'neuvedené') {
      return { valid: false, value: '', message: 'Vyber Muž, Žena, Iné alebo nechaj prázdne.' };
    }
    return { valid: true, value: mapped, message: '' };
  }

  if (fieldName === 'planned_workouts_per_week' || fieldName === 'restaurant_lunch_per_week') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj celé číslo 0–14.' };
    }
    const n = parseInt(str, 10);
    if (n < 0 || n > 14) {
      return { valid: false, value: null, message: 'Rozsah: 0–14.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'adherence_min_days_14') {
    if (!/^\d+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj celé číslo 1–14.' };
    }
    const n = parseInt(str, 10);
    if (n < 1 || n > 14) {
      return { valid: false, value: null, message: 'Rozsah: 1–14 dní.' };
    }
    return { valid: true, value: n, message: '' };
  }

  if (fieldName === 'report_folder_id') {
    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_-]{9,127}$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj platné Drive ID (10–128 znakov A-Z, 0-9, _, -).' };
    }
    return { valid: true, value: str, message: '' };
  }

  if (fieldName === 'report_email') {
    if (str.length > 120 || !/^[^\s@=+\-]+[^\s@]*@[^\s@]+\.[^\s@]+$/.test(str)) {
      return { valid: false, value: null, message: 'Zadaj platnú e-mailovú adresu.' };
    }
    return { valid: true, value: str, message: '' };
  }

  return { valid: true, value: str, message: '' };
}

function normalizeSex(raw) {
  if (raw === null || raw === undefined) return '';
  const s = String(raw).trim().toLowerCase()
    .replace(/[áä]/g, 'a').replace(/[č]/g, 'c').replace(/[ď]/g, 'd')
    .replace(/[é]/g, 'e').replace(/[í]/g, 'i').replace(/[ĺľ]/g, 'l')
    .replace(/[ň]/g, 'n').replace(/[óô]/g, 'o').replace(/[ŕ]/g, 'r')
    .replace(/[š]/g, 's').replace(/[ť]/g, 't').replace(/[ú]/g, 'u')
    .replace(/[ý]/g, 'y').replace(/[ž]/g, 'z');
  if (!s || s === 'none' || s === 'unspecified' || s === 'neuvedene') return '';
  if (s === 'male' || s === 'm' || s === 'muz') return 'male';
  if (s === 'female' || s === 'f' || s === 'z' || s === 'zena') return 'female';
  if (s === 'other' || s === 'ine' || s === 'x') return 'other';
  return '';
}

function buildSafeSetConfigPatch(rawInput, maxStepsCap) {
  const srcRaw = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const src = Object.assign({}, srcRaw);
  // Podpora aliasov goal -> goal_type, steps -> goal_steps, meal_mode -> meal_structure
  if (!Object.prototype.hasOwnProperty.call(src, 'goal_type') && Object.prototype.hasOwnProperty.call(src, 'goal')) {
    src.goal_type = src.goal;
  }
  if (!Object.prototype.hasOwnProperty.call(src, 'goal_steps') && Object.prototype.hasOwnProperty.call(src, 'steps')) {
    src.goal_steps = src.steps;
  }
  if (!Object.prototype.hasOwnProperty.call(src, 'meal_structure') && Object.prototype.hasOwnProperty.call(src, 'meal_mode')) {
    src.meal_structure = src.meal_mode;
  }

  const patch = {};
  let stepCap = (typeof maxStepsCap === 'number' && isFinite(maxStepsCap) && maxStepsCap >= 100)
    ? Math.round(maxStepsCap)
    : 100000;

  if (Object.prototype.hasOwnProperty.call(src, 'max_steps')) {
    const preMax = validateOnboardingField('max_steps', src.max_steps, stepCap);
    if (preMax.valid && preMax.value !== null) {
      stepCap = preMax.value;
    }
  }

  for (let i = 0; i < ALLOWED_CLIENT_CONFIG_KEYS.length; i++) {
    const key = ALLOWED_CLIENT_CONFIG_KEYS[i];
    if (key === 'meal_mode') continue;
    if (FORBIDDEN_CONFIG_KEYS.indexOf(key) !== -1) continue;
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    const rawVal = src[key];

    if (key === 'client_label' || key === 'training_split') {
      patch[key] = typeof rawVal === 'string' ? rawVal.trim().slice(0, 60) : '';
    } else if (key === 'workout_labels') {
      const list = Array.isArray(rawVal) ? rawVal : (typeof rawVal === 'string' ? rawVal.split(',') : []);
      const cleanLabels = [];
      for (let wl = 0; wl < list.length; wl++) {
        const s = typeof list[wl] === 'string' ? list[wl].trim().slice(0, 60) : '';
        if (s && cleanLabels.indexOf(s) === -1) {
          cleanLabels.push(s);
          if (cleanLabels.length >= 12) break;
        }
      }
      if (cleanLabels.length > 0) patch.workout_labels = cleanLabels.join(', ');
    } else if (key === 'goal_type') {
      const gt = normalizeEnumOrNull(rawVal, ALLOWED_GOAL_TYPES);
      if (gt) patch.goal_type = gt;
    } else if (key === 'coach_tone') {
      const ct = normalizeEnumOrNull(rawVal, ALLOWED_COACH_TONES);
      if (ct) patch.coach_tone = ct;
    } else if (key === 'meal_structure') {
      const ms = normalizeEnumOrNull(rawVal, ALLOWED_MEAL_STRUCTURES);
      if (ms) patch.meal_structure = ms;
    } else if (key === 'diet_mode') {
      const dm = normalizeEnumOrNull(rawVal, ALLOWED_DIET_MODES);
      if (dm) patch.diet_mode = dm;
    } else if (key === 'activity_profile') {
      const ap = normalizeEnumOrNull(rawVal, ALLOWED_ACTIVITY_PROFILES);
      if (ap) patch.activity_profile = ap;
    } else if (key === 'restaurant_lunch_mode') {
      const rlm = normalizeEnumOrNull(rawVal, ['none', 'occasional', 'regular']);
      if (rlm) patch.restaurant_lunch_mode = rlm;
    } else if (key === 'sex') {
      const resSex = validateOnboardingField('sex', rawVal, stepCap);
      if (resSex.valid) patch.sex = resSex.value;
    } else if (key === 'whey_available') {
      if (typeof rawVal === 'boolean') {
        patch.whey_available = rawVal;
      } else if (typeof rawVal === 'string') {
        const w = rawVal.trim().toLowerCase();
        if (w === 'true' || w === '1' || w === 'ano' || w === 'áno') patch.whey_available = true;
        else if (w === 'false' || w === '0' || w === 'nie') patch.whey_available = false;
      }
    } else if (key === 'enabled_modules') {
      const mods = sanitizeEnabledModulesStrict(Array.isArray(rawVal) ? rawVal : (typeof rawVal === 'string' ? rawVal.split(',') : []));
      if (mods.length > 0) patch.enabled_modules = mods;
    } else if (key === 'moduleOrder') {
      patch.moduleOrder = normalizeModuleOrder(rawVal);
    } else if (
      key === 'goal_steps' ||
      key === 'max_steps' ||
      key === 'goal_kcal' ||
      key === 'maintenance_kcal' ||
      key === 'goal_protein_g' ||
      key === 'protein_min_g' ||
      key === 'protein_max_g' ||
      key === 'start_weight_kg' ||
      key === 'target_weight_kg' ||
      key === 'height_cm' ||
      key === 'birth_year' ||
      key === 'planned_workouts_per_week' ||
      key === 'restaurant_lunch_per_week' ||
      key === 'adherence_min_days_14'
    ) {
      const res = validateOnboardingField(key, rawVal, stepCap);
      if (res.valid) {
        if (res.value !== null) {
          patch[key] = res.value;
        } else if (
          key === 'maintenance_kcal' ||
          key === 'protein_min_g' ||
          key === 'protein_max_g' ||
          key === 'start_weight_kg' ||
          key === 'target_weight_kg' ||
          key === 'height_cm' ||
          key === 'birth_year' ||
          key === 'restaurant_lunch_per_week'
        ) {
          patch[key] = null;
        }
      }
    } else if (key === 'report_folder_id' || key === 'report_email') {
      const resTxt = validateOnboardingField(key, rawVal, stepCap);
      if (resTxt.valid) {
        patch[key] = resTxt.value === null ? '' : resTxt.value;
      }
    }
  }

  if (
    typeof patch.protein_min_g === 'number' &&
    typeof patch.protein_max_g === 'number' &&
    patch.protein_min_g > patch.protein_max_g
  ) {
    delete patch.protein_min_g;
    delete patch.protein_max_g;
  }

  return patch;
}

function isConfigUnpopulated(data) {
  if (!data || typeof data !== 'object') return false;
  if (data.configPopulated === false) return true;
  if (data.configPopulated === true) return false;
  const lbl = typeof data.clientLabel === 'string' ? data.clientLabel.trim() : '';
  const hasLabel = Boolean(lbl && lbl !== 'Klient');
  const hasExtras = Boolean(
    toFiniteOrNull(data.maintenanceKcal) !== null ||
    toFiniteOrNull(data.proteinMinG) !== null ||
    toFiniteOrNull(data.proteinMaxG) !== null ||
    toFiniteOrNull(data.startWeightKg) !== null ||
    toFiniteOrNull(data.targetWeightKg) !== null ||
    toFiniteOrNull(data.heightCm) !== null ||
    toFiniteOrNull(data.birthYear) !== null ||
    Boolean(normalizeSex(data.sex))
  );
  return !hasLabel && !hasExtras;
}

function buildConfigSnapshotExport(srcState) {
  const s = srcState && typeof srcState === 'object' ? srcState : {};
  const goals = s.goals && typeof s.goals === 'object' ? s.goals : {};
  const fallbackMods = ['steps', 'weight', 'sleep', 'training', 'kcal', 'retention_flags', 'navel_cm'];
  const enabledMods = sanitizeEnabledModulesStrict(
    Array.isArray(s.enabledModules) ? s.enabledModules : fallbackMods
  );
  const rawSteps = toFiniteOrNull(goals.steps) !== null ? toFiniteOrNull(goals.steps) : toFiniteOrNull(s.goal);
  const rawKcal = toFiniteOrNull(goals.kcal);
  const rawProtein = toFiniteOrNull(goals.proteinG);
  const rawMaxSteps = toFiniteOrNull(s.maxSteps);
  const rawHeight = toFiniteOrNull(s.heightCm);
  const rawBirthYear = toFiniteOrNull(s.birthYear);
  const rawMaint = toFiniteOrNull(s.maintenanceKcal);
  const rawProtMin = toFiniteOrNull(s.proteinMinG);
  const rawProtMax = toFiniteOrNull(s.proteinMaxG);
  const rawLunchWeek = toFiniteOrNull(s.restaurantLunchPerWeek);
  const rawAdherence = toFiniteOrNull(s.adherenceMinDays14);
  const rawWorkouts = toFiniteOrNull(s.plannedWorkoutsPerWeek);

  const workoutLabelsArr = Array.isArray(s.workoutLabels)
    ? s.workoutLabels.map(x => (typeof x === 'string' ? x.trim().slice(0, 60) : '')).filter(Boolean)
    : (typeof s.workoutLabels === 'string'
      ? s.workoutLabels.split(',').map(x => x.trim().slice(0, 60)).filter(Boolean)
      : []);

  // Striktne len povolené polia Config (nikdy apiUrl, token, Data, Sets ani Body_Measures)
  const configObj = {
    client_label: typeof s.clientLabel === 'string' ? s.clientLabel.trim().slice(0, 60) : '',
    goal_type: normalizeEnumOrNull(s.goalType, ALLOWED_GOAL_TYPES) || 'rekompozicia',
    start_weight_kg: toFiniteOrNull(s.startWeightKg),
    target_weight_kg: toFiniteOrNull(s.targetWeightKg),
    height_cm: rawHeight !== null ? Math.round(rawHeight) : null,
    birth_year: rawBirthYear !== null ? Math.round(rawBirthYear) : null,
    sex: normalizeSex(s.sex),
    goal_steps: rawSteps !== null ? Math.round(rawSteps) : 10000,
    max_steps: rawMaxSteps !== null ? Math.round(rawMaxSteps) : 100000,
    goal_kcal: rawKcal !== null ? Math.round(rawKcal) : null,
    maintenance_kcal: rawMaint !== null ? Math.round(rawMaint) : null,
    goal_protein_g: rawProtein !== null ? Math.round(rawProtein) : null,
    protein_min_g: rawProtMin !== null ? Math.round(rawProtMin) : null,
    protein_max_g: rawProtMax !== null ? Math.round(rawProtMax) : null,
    enabled_modules: enabledMods.length > 0 ? enabledMods : fallbackMods.slice(),
    moduleOrder: normalizeModuleOrder(s.moduleOrder),
    meal_structure: normalizeEnumOrNull(s.mealStructure, ALLOWED_MEAL_STRUCTURES) || 'hybrid_anchors',
    diet_mode: normalizeEnumOrNull(s.dietMode, ALLOWED_DIET_MODES) || 'flat',
    activity_profile: normalizeEnumOrNull(s.activityProfile, ALLOWED_ACTIVITY_PROFILES) || 'steps_only',
    restaurant_lunch_mode: normalizeEnumOrNull(s.restaurantLunchMode, ['none', 'occasional', 'regular']) || 'none',
    restaurant_lunch_per_week: rawLunchWeek !== null ? Math.max(0, Math.min(14, Math.round(rawLunchWeek))) : 0,
    adherence_min_days_14: rawAdherence !== null ? Math.max(1, Math.min(14, Math.round(rawAdherence))) : 11,
    whey_available: Boolean(s.wheyAvailable),
    planned_workouts_per_week: rawWorkouts !== null ? Math.max(0, Math.min(14, Math.round(rawWorkouts))) : 3,
    training_split: typeof s.trainingSplit === 'string' && s.trainingSplit.trim() ? s.trainingSplit.trim().slice(0, 60) : 'Full Body',
    workout_labels: workoutLabelsArr.length > 0 ? workoutLabelsArr.join(', ') : '',
    coach_tone: normalizeEnumOrNull(s.coachTone, ALLOWED_COACH_TONES) || 'kombinovany',
    report_folder_id: typeof s.reportFolderId === 'string' ? s.reportFolderId.trim().slice(0, 128) : '',
    report_email: typeof s.reportEmail === 'string' ? s.reportEmail.trim().slice(0, 120) : ''
  };

  return {
    schema_version: 'kroky_config_v1',
    saved_at: new Date().toISOString(),
    config: configObj
  };
}

function parseConfigSnapshotImport(rawInput, maxStepsCap) {
  let parsed = null;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { ok: false, error: 'Vlož JSON snapshot konfigurácie alebo vyber .json súbor.' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (_) {
      return { ok: false, error: 'Neplatný JSON formát súboru konfigurácie.' };
    }
  } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    parsed = rawInput;
  } else {
    return { ok: false, error: 'Neplatný vstup pre obnovenie konfigurácie.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Snapshot konfigurácie musí byť JSON objekt.' };
  }

  let sourceObj = parsed;
  if (Object.prototype.hasOwnProperty.call(parsed, 'config')) {
    if (!parsed.config || typeof parsed.config !== 'object' || Array.isArray(parsed.config)) {
      return { ok: false, error: 'Pole "config" v JSON snapshotu musí byť objekt.' };
    }
    sourceObj = parsed.config;
  }

  const aliasToCanonical = {
    goal: 'goal_type',
    steps: 'goal_steps',
    meal_mode: 'meal_structure'
  };
  const filteredInput = {};
  const ignoredKeys = [];
  const rawKeys = Object.keys(sourceObj);

  for (let i = 0; i < rawKeys.length; i++) {
    const k = rawKeys[i];
    if (FORBIDDEN_CONFIG_KEYS.indexOf(k) !== -1) {
      ignoredKeys.push(k);
      continue;
    }
    const mappedKey = aliasToCanonical[k] || k;
    if (ALLOWED_CLIENT_CONFIG_KEYS.indexOf(mappedKey) === -1) {
      ignoredKeys.push(k);
      continue;
    }
    const v = sourceObj[k];
    // Neprítomné alebo prázdne polia nikdy potichu nevypínajú enabled_modules ani nemažú existujúce ciele
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' && !v.trim()) continue;
    if (Array.isArray(v) && v.length === 0) continue;

    filteredInput[k] = v;
  }

  const patch = buildSafeSetConfigPatch(filteredInput, maxStepsCap);
  const appliedKeys = Object.keys(patch);
  if (appliedKeys.length === 0) {
    return {
      ok: false,
      error: 'V JSON sa nenašli žiadne platné konfiguračné polia na obnovenie.',
      ignoredKeys: ignoredKeys
    };
  }

  return {
    ok: true,
    schemaVersion: typeof parsed.schema_version === 'string' ? parsed.schema_version.trim() : null,
    savedAt: typeof parsed.saved_at === 'string' ? parsed.saved_at.trim() : null,
    patch: patch,
    appliedKeys: appliedKeys,
    appliedCount: appliedKeys.length,
    ignoredKeys: ignoredKeys
  };
}

function parseLunchFlags(raw) {
  let parts = [];
  if (Array.isArray(raw)) parts = raw;
  else if (typeof raw === 'string' && raw.trim()) parts = raw.split(',');
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const f = typeof parts[i] === 'string' ? parts[i].trim().toLowerCase() : '';
    if (f && ALLOWED_LUNCH_FLAGS.indexOf(f) !== -1 && out.indexOf(f) === -1) {
      out.push(f);
    }
  }
  return out;
}

function formatLunchFlags(raw) {
  const flags = parseLunchFlags(raw);
  if (flags.length === 0) return null;
  flags.sort();
  return flags.join(',');
}

function estimateRestaurantLunchRange(lunchFlags, hasMenuNote) {
  const flags = parseLunchFlags(lunchFlags);
  let low = RESTAURANT_LUNCH_BASE.low;
  let high = RESTAURANT_LUNCH_BASE.high;
  flags.forEach(f => {
    const addon = RESTAURANT_LUNCH_FLAG_ADDONS[f];
    if (addon) {
      low += addon.low;
      high += addon.high;
    }
  });
  return {
    low: low,
    high: high,
    conservativeKcal: Math.round(low + (high - low) * 0.75),
    confidence: 'low',
    flags: flags,
    hasMenuNote: Boolean(hasMenuNote),
    isRoughEstimate: true
  };
}

function isTrainingTabVisible() {
  return isModuleEnabled('training') && normalizeActivityProfile(state.activityProfile) !== 'steps_only';
}

function getProfile() {
  return {
    activityProfile: normalizeActivityProfile(state.activityProfile),
    dietMode: normalizeDietMode(state.dietMode),
    mealStructure: normalizeMealStructure(state.mealStructure),
    maintenanceKcal: toFiniteOrNull(state.maintenanceKcal),
    proteinMinG: toFiniteOrNull(state.proteinMinG),
    proteinMaxG: toFiniteOrNull(state.proteinMaxG),
    restaurantLunchMode: normalizeRestaurantLunchMode(state.restaurantLunchMode),
    adherenceMinDays14: normalizeAdherenceMinDays14(state.adherenceMinDays14),
    coachTone: typeof state.coachTone === 'string' && state.coachTone.trim() ? state.coachTone.trim() : 'kombinovany',
    sex: normalizeSex(state.sex),
    birthYear: toFiniteOrNull(state.birthYear)
  };
}

function formatProteinGoalText() {
  const pMin = toFiniteOrNull(state.proteinMinG);
  const pMax = toFiniteOrNull(state.proteinMaxG);
  if (pMin !== null && pMax !== null && pMax >= pMin) {
    return formatNum(pMin) + '–' + formatNum(pMax) + ' g';
  }
  const pGoal = toFiniteOrNull(state.goals && state.goals.proteinG);
  if (pGoal !== null) return formatNum(pGoal) + ' g';
  return null;
}

function formatKcalConfidenceShort(conf) {
  const c = typeof conf === 'string' ? conf.trim().toLowerCase() : '';
  if (c === 'low') return 'nízka istota';
  if (c === 'mixed') return 'stredná istota';
  if (c === 'high') return 'vysoká istota';
  return '';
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
    menstruation: Boolean(raw.menstruation),
    carbsG: toFiniteOrNull(raw.carbsG),
    fatG: toFiniteOrNull(raw.fatG),
    mealCodes: typeof raw.mealCodes === 'string' && raw.mealCodes.trim()
      ? raw.mealCodes.trim().slice(0, 120)
      : null,
    note: normalizeDayNoteText(raw.note),
    dayKind: normalizeEnumOrNull(raw.dayKind, ALLOWED_DAY_KINDS),
    anchorBreakfast: normalizeEnumOrNull(raw.anchorBreakfast, ALLOWED_ANCHOR_MODES),
    anchorDinner: normalizeEnumOrNull(raw.anchorDinner, ALLOWED_ANCHOR_MODES),
    lunchSource: normalizeEnumOrNull(raw.lunchSource, ALLOWED_LUNCH_SOURCES),
    lunchFlags: formatLunchFlags(raw.lunchFlags),
    lunchMenuNote: typeof raw.lunchMenuNote === 'string' && raw.lunchMenuNote.trim()
      ? raw.lunchMenuNote.trim().slice(0, 120)
      : null,
    kcalLow: toFiniteOrNull(raw.kcalLow),
    kcalHigh: toFiniteOrNull(raw.kcalHigh),
    kcalConfidence: normalizeEnumOrNull(raw.kcalConfidence, ALLOWED_KCAL_CONFIDENCE),
    activityDurationMin: toFiniteOrNull(raw.activityDurationMin),
    activityEffort: toFiniteOrNull(raw.activityEffort),
    activityPainNote: typeof raw.activityPainNote === 'string' && raw.activityPainNote.trim()
      ? raw.activityPainNote.trim().slice(0, 200)
      : null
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
    menstruation: false,
    carbsG: null,
    fatG: null,
    mealCodes: null,
    note: null,
    dayKind: null,
    anchorBreakfast: null,
    anchorDinner: null,
    lunchSource: null,
    lunchFlags: null,
    lunchMenuNote: null,
    kcalLow: null,
    kcalHigh: null,
    kcalConfidence: null,
    activityDurationMin: null,
    activityEffort: null,
    activityPainNote: null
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

function tryConsumeSetupHash() {
  try {
    const rawHash = typeof window.location.hash === 'string' ? window.location.hash : '';
    if (!rawHash.startsWith('#setup=')) return false;

    const encoded = rawHash.slice('#setup='.length).trim();
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
    }
    if (!encoded) return false;

    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    let jsonStr;
    if (typeof TextDecoder === 'function') {
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      jsonStr = new TextDecoder('utf-8').decode(bytes);
    } else {
      jsonStr = decodeURIComponent(escape(binary));
    }

    const obj = JSON.parse(jsonStr);
    if (!obj || typeof obj !== 'object') return false;
    const apiUrl = normalizeApiUrl(obj.u);
    const token = typeof obj.t === 'string' ? obj.t.trim() : '';
    if (!apiUrl || token.length < MIN_TOKEN_LENGTH) return false;

    saveConfig({ apiUrl: apiUrl, token: token });
    state.pendingAutoOnboarding = true;
    return true;
  } catch (_) {
    try {
      if (window.location.hash && window.location.hash.startsWith('#setup=') && window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
      }
    } catch (__) {}
    return false;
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
      startWeightKg: state.startWeightKg,
      targetWeightKg: state.targetWeightKg,
      heightCm: state.heightCm,
      birthYear: state.birthYear,
      sex: state.sex,
      reportFolderId: state.reportFolderId,
      reportEmail: state.reportEmail,
      configPopulated: Boolean(state.configPopulated),
      onboardingCompleted: Boolean(state.onboardingCompleted),
      onboardingDismissed: Boolean(state.onboardingDismissed),
      activityProfile: state.activityProfile,
      dietMode: state.dietMode,
      mealStructure: state.mealStructure,
      serverMealStructure: state.serverMealStructure,
      userMealStructure: state.hasUserMealStructureOverride ? state.userMealStructure : null,
      hasUserMealStructureOverride: Boolean(state.hasUserMealStructureOverride),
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
      goal: state.goal,
      maxSteps: state.maxSteps,
      goals: state.goals,
      enabledModules: state.enabledModules,
      serverEnabledModules: state.serverEnabledModules,
      userEnabledModules: state.hasUserModuleOverride ? state.userEnabledModules : null,
      hasUserModuleOverride: Boolean(state.hasUserModuleOverride),
      moduleOrder: normalizeModuleOrder(state.moduleOrder),
      hasData: Boolean(state.hasSnapshot),
      todayKey: state.todayKey || getLocalTodayKey(),
      yesterdayKey: state.yesterdayKey,
      recentKeys: state.recentKeys,
      days: state.serverDays,
      defaults: state.defaults,
      customFoods: sanitizeCustomFoodsList(state.customFoods),
      savedAt: state.lastLoadedAt
    }));
  } catch (_) {}
}

function clearConfig() {
  localStorage.removeItem(STORAGE_CONFIG_KEY);
  state.config = null;
  state.reportData = null;
  state.customFoods = [];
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
    } else if (op.action === 'saveActivity' && op.activity) {
      const actType = typeof op.activity.activityType === 'string' ? op.activity.activityType.trim() : '';
      if (actType) {
        base.activity = actType;
        base.training = actType !== 'Relax';
        if (actType !== 'Silový trening') base.workoutLabel = null;
      }
      base.activityDurationMin = toFiniteOrNull(op.activity.durationMin);
      base.activityEffort = toFiniteOrNull(op.activity.effort);
      base.activityPainNote = typeof op.activity.painNote === 'string' && op.activity.painNote.trim()
        ? op.activity.painNote.trim().slice(0, 200)
        : null;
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
  closeOnboardingModal(false);
  closeModulesModal(false);
  closeReportModal(false);
  closeFoodModal(false);
  closeSimpleEditor(false);
  closeModal(false);
  el.appView.hidden = true;
  el.setupView.hidden = false;
  document.body.classList.remove('is-training-mode');
  document.body.classList.add('setup-open');

  el.apiUrlInput.value = state.config ? state.config.apiUrl : el.apiUrlInput.value;
  el.tokenInput.value = '';

  const hasSaved = Boolean(state.config);
  const showNavInSettings = Boolean(canCancel && hasSaved);
  el.setupCancelBtn.hidden = !showNavInSettings;
  el.setupClearBtn.hidden = !hasSaved;
  el.bottomNav.hidden = !showNavInSettings;
  el.bottomNav.setAttribute('aria-hidden', showNavInSettings ? 'false' : 'true');

  if (el.navSteps) {
    el.navSteps.classList.remove('active');
    el.navSteps.removeAttribute('aria-current');
  }
  if (el.navDay) {
    el.navDay.classList.remove('active');
    el.navDay.removeAttribute('aria-current');
  }
  if (el.navTraining) {
    el.navTraining.classList.remove('active');
    el.navTraining.removeAttribute('aria-current');
  }
  if (el.navSettings) {
    el.navSettings.classList.add('active');
    el.navSettings.setAttribute('aria-current', 'page');
  }

  if (errorMessage) {
    el.setupError.textContent = errorMessage;
    el.setupError.hidden = false;
  } else {
    el.setupError.hidden = true;
    el.setupError.textContent = '';
  }
}

function showApp() {
  const inTraining = isTrainingTabVisible() && state.activeTab === 'training';
  el.setupView.hidden = true;
  el.appView.hidden = false;
  el.bottomNav.hidden = inTraining;
  el.bottomNav.setAttribute('aria-hidden', inTraining ? 'true' : 'false');
  document.body.classList.remove('setup-open');
  document.body.classList.toggle('is-training-mode', inTraining);
  if (el.navSettings) {
    el.navSettings.classList.remove('active');
    el.navSettings.removeAttribute('aria-current');
  }
  const stepsEnabled = isModuleEnabled('steps');
  const isSteps = stepsEnabled && state.activeTab === 'steps';
  const isDay = !isSteps && !inTraining;
  if (el.navSteps) {
    el.navSteps.classList.toggle('active', isSteps);
    if (isSteps) el.navSteps.setAttribute('aria-current', 'page');
    else el.navSteps.removeAttribute('aria-current');
  }
  if (el.navDay) {
    el.navDay.classList.toggle('active', isDay);
    if (isDay) el.navDay.setAttribute('aria-current', 'page');
    else el.navDay.removeAttribute('aria-current');
  }
  if (el.navTraining) {
    el.navTraining.classList.toggle('active', inTraining);
    if (inTraining) el.navTraining.setAttribute('aria-current', 'page');
    else el.navTraining.removeAttribute('aria-current');
  }
}

function setSync(text, kind) {
  state.syncText = text;
  state.syncKind = kind;
  el.statusText.textContent = text;
  const dotKind = kind === 'idle' ? '' : kind;
  el.statusDot.className = 'dot ' + dotKind;
  if (el.statusWrap) {
    el.statusWrap.className = 'status-pill' + (dotKind ? ' is-' + dotKind : '');
  }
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

function syncChildOrder(container, desiredNodes, beforeNode) {
  if (!container || !Array.isArray(desiredNodes) || desiredNodes.length === 0) return;
  const filtered = desiredNodes.filter(Boolean);
  if (filtered.length === 0) return;
  if (beforeNode) {
    let cursor = beforeNode.previousElementSibling;
    let alreadyOrdered = true;
    for (let i = filtered.length - 1; i >= 0; i--) {
      if (cursor !== filtered[i]) {
        alreadyOrdered = false;
        break;
      }
      cursor = cursor ? cursor.previousElementSibling : null;
    }
    if (!alreadyOrdered) {
      filtered.forEach(node => container.insertBefore(node, beforeNode));
    }
    return;
  }
  const currentChildren = Array.from(container.children);
  const same = currentChildren.length === filtered.length && filtered.every((node, idx) => currentChildren[idx] === node);
  if (!same) {
    filtered.forEach(node => container.appendChild(node));
  }
}

function isSharedDayCard(node) {
  if (!node || !node.classList) return false;
  return (
    node.classList.contains('activity-card') ||
    node.classList.contains('retention-card') ||
    node.classList.contains('batch-exact-card') ||
    node.classList.contains('day-kind-card') ||
    node.classList.contains('meal-anchors-card') ||
    node.classList.contains('optional-macros-card')
  );
}

function applyModuleOrderToDom() {
  const order = normalizeModuleOrder(state.moduleOrder);
  state.moduleOrder = order;
  const isBatchExact = isBatchExactMealStructure();
  const isSimple = state.dayMode !== 'detailed';

  if (el.batchPrimaryMacrosGrid) {
    const primaryNodes = [];
    order.forEach(modId => {
      if (modId === 'kcal' && el.batchKcalField) primaryNodes.push(el.batchKcalField);
      else if (modId === 'protein_g' && el.batchProteinField) primaryNodes.push(el.batchProteinField);
    });
    syncChildOrder(el.batchPrimaryMacrosGrid, primaryNodes, null);
  }

  if (el.retentionRow) {
    const flagNodes = [];
    order.forEach(modId => {
      if (modId === 'retention_flags') {
        el.flagBtns.filter(btn => btn.getAttribute('data-module') === 'retention_flags').forEach(btn => flagNodes.push(btn));
      } else if (modId === 'menstruation') {
        el.flagBtns.filter(btn => btn.getAttribute('data-module') === 'menstruation').forEach(btn => flagNodes.push(btn));
      }
    });
    syncChildOrder(el.retentionRow, flagNodes, null);
  }

  // Zostav presné 1:1 poradie všetkých kariet záložky Deň (vrátane training/AKTIVITA a navel_cm)
  function buildDayNodes(mode) {
    const nodes = [];
    let batchPlaced = false;
    let retentionPlaced = false;
    let foodHelpersPlaced = false;

    const pushFoodHelpers = () => {
      if (foodHelpersPlaced) return;
      if (el.dayKindCard) nodes.push(el.dayKindCard);
      if (el.mealAnchorsCard) nodes.push(el.mealAnchorsCard);
      if (el.optionalMacrosCard) nodes.push(el.optionalMacrosCard);
      foodHelpersPlaced = true;
    };

    order.forEach(modId => {
      if (modId === 'weight') {
        nodes.push(mode === 'simple' ? el.simpleWeightCard : el.detailedWeightCard);
      } else if (modId === 'sleep') {
        if (mode === 'simple') nodes.push(el.simpleSleepCard, el.simpleQualityCard);
        else el.detailedSleepCards.forEach(c => nodes.push(c));
      } else if (modId === 'resting_hr') {
        nodes.push(mode === 'simple' ? el.simpleHrCard : el.detailedHrCard);
      } else if (modId === 'navel_cm') {
        nodes.push(mode === 'simple' ? el.simpleNavelCard : el.detailedNavelCard);
      } else if (modId === 'kcal') {
        if (isBatchExact) {
          if (isModuleEnabled('kcal') && !batchPlaced && el.batchExactCard) {
            nodes.push(el.batchExactCard);
            batchPlaced = true;
          }
        } else {
          nodes.push(mode === 'simple' ? el.simpleKcalCard : el.detailedKcalCard);
          if (isModuleEnabled('kcal')) pushFoodHelpers();
        }
      } else if (modId === 'protein_g') {
        if (isBatchExact) {
          if (isModuleEnabled('protein_g') && !batchPlaced && el.batchExactCard) {
            nodes.push(el.batchExactCard);
            batchPlaced = true;
          }
        } else {
          nodes.push(mode === 'simple' ? el.simpleProteinCard : el.detailedProteinCard);
          if (isModuleEnabled('protein_g')) pushFoodHelpers();
        }
      } else if (modId === 'retention_flags' || modId === 'menstruation') {
        if (isModuleEnabled(modId) && !retentionPlaced && el.retentionCard) {
          nodes.push(el.retentionCard);
          retentionPlaced = true;
        }
      } else if (modId === 'training') {
        if (isModuleEnabled('training') && el.activityCard) {
          nodes.push(el.activityCard);
        }
      }
    });

    if (!foodHelpersPlaced) pushFoodHelpers();
    if (!batchPlaced && el.batchExactCard) nodes.push(el.batchExactCard);
    if (!retentionPlaced && el.retentionCard) nodes.push(el.retentionCard);
    if (el.activityCard && nodes.indexOf(el.activityCard) === -1) nodes.push(el.activityCard);
    return nodes.filter(Boolean);
  }

  // Zdieľané karty (activityCard, retentionCard, batchExactCard, dayKindCard, mealAnchorsCard, optionalMacrosCard)
  // sa presunú priamo do aktívneho kontajnera (daySimpleGrid alebo dayDetailedView),
  // takže sa training (AKTIVITA) a navel_cm (Obvod pupka) vždy presúvajú presne 1:1 podľa state.moduleOrder.
  if (isSimple) {
    if (el.dayDetailedView) {
      syncChildOrder(el.dayDetailedView, buildDayNodes('detailed').filter(n => !isSharedDayCard(n)), null);
    }
    if (el.daySimpleGrid) {
      syncChildOrder(el.daySimpleGrid, buildDayNodes('simple'), null);
    }
  } else {
    if (el.daySimpleGrid) {
      syncChildOrder(el.daySimpleGrid, buildDayNodes('simple').filter(n => !isSharedDayCard(n)), null);
    }
    if (el.dayDetailedView) {
      syncChildOrder(el.dayDetailedView, buildDayNodes('detailed'), null);
    }
  }

  if (el.modulesList) {
    const itemNodes = order.map(modId => el.modulesList.querySelector('[data-track-module="' + modId + '"]')).filter(Boolean);
    syncChildOrder(el.modulesList, itemNodes, null);
  }
}

function applyModuleVisibility() {
  document.querySelectorAll('[data-module]').forEach(node => {
    const mod = node.getAttribute('data-module');
    if (!mod) return;
    node.hidden = !isModuleEnabled(mod);
  });

  const trainingVisible = isTrainingTabVisible();
  if (el.navTraining) {
    el.navTraining.hidden = !trainingVisible;
  }
  if (el.panelTraining && !trainingVisible) {
    el.panelTraining.hidden = true;
  }

  if (el.dayKindCard) {
    el.dayKindCard.hidden = normalizeDietMode(state.dietMode) !== '5_2_maintenance';
  }
  const ms = normalizeMealStructure(state.mealStructure);
  const isBatchExact = ms === 'batch_exact';
  if (el.mealAnchorsCard) {
    el.mealAnchorsCard.hidden = ms !== 'hybrid_anchors';
  }
  if (el.batchExactCard) {
    el.batchExactCard.hidden = !isBatchExact;
  }
  const kcalEnabled = isModuleEnabled('kcal');
  const proteinEnabled = isModuleEnabled('protein_g');
  if (el.batchKcalField) {
    el.batchKcalField.hidden = !kcalEnabled;
  }
  if (el.batchProteinField) {
    el.batchProteinField.hidden = !proteinEnabled;
  }
  if (el.batchPrimaryMacrosGrid) {
    const visiblePrimary = (kcalEnabled ? 1 : 0) + (proteinEnabled ? 1 : 0);
    el.batchPrimaryMacrosGrid.hidden = visiblePrimary === 0;
    el.batchPrimaryMacrosGrid.classList.toggle('is-cols-1', visiblePrimary === 1);
  }
  if (el.optionalMacrosCard) {
    el.optionalMacrosCard.hidden = isBatchExact || !proteinEnabled;
  }

  // Deduplikácia kcal a protein_g vs batch_exact blok makier (Kcal / B)
  if (isStandaloneKcalHidden()) {
    if (el.simpleKcalCard) el.simpleKcalCard.hidden = true;
    if (el.detailedKcalCard) el.detailedKcalCard.hidden = true;
    if (state.editorField === 'kcal') {
      closeSimpleEditor(false);
    }
  }

  if (isStandaloneProteinHidden()) {
    if (el.simpleProteinCard) el.simpleProteinCard.hidden = true;
    if (el.detailedProteinCard) el.detailedProteinCard.hidden = true;
    if (state.editorField === 'proteinG') {
      closeSimpleEditor(false);
    }
  }

  if (el.retentionCard) {
    const anyFlagVisible = isModuleEnabled('retention_flags') || isModuleEnabled('menstruation');
    el.retentionCard.hidden = !anyFlagVisible;
  }

  applyModuleOrderToDom();

  if (el.retentionRow) {
    const visibleFlags = el.flagBtns.filter(btn => !btn.hidden).length;
    el.retentionRow.classList.toggle('is-cols-2', visibleFlags === 2);
    el.retentionRow.classList.toggle('is-cols-1', visibleFlags === 1);
  }

  if (el.daySimpleGrid) {
    let run = [];
    const flushRun = () => {
      run.forEach((card, idx) => {
        card.classList.toggle('is-wide', run.length % 2 === 1 && idx === run.length - 1);
      });
      run = [];
    };
    Array.from(el.daySimpleGrid.children).forEach(child => {
      if (child.hidden) return;
      if (child.classList.contains('simple-metric-card')) {
        run.push(child);
      } else {
        flushRun();
      }
    });
    flushRun();
  }

  if (el.dayModulesMeta) {
    const enabledCount = sanitizeEnabledModulesStrict(state.enabledModules).length;
    const totalCount = getAllModuleIds().length;
    const hasCustom = Boolean(
      state.hasUserModuleOverride ||
      state.hasUserMealStructureOverride ||
      !areModuleOrdersEqual(state.moduleOrder, DEFAULT_MODULE_ORDER)
    );
    el.dayModulesMeta.textContent = enabledCount + '/' + totalCount + (hasCustom ? ' · vlastné' : '');
    el.dayModulesMeta.classList.toggle('is-override', hasCustom);
  }
  renderFoodPendingBadge();
}

function render() {
  if (!state.activeKey) return;

  applyModuleVisibility();

  const profile = normalizeActivityProfile(state.activityProfile);
  const isGym = profile === 'gym';
  const trainingLabel = isGym ? 'Tréning' : 'Pohyb';
  if (el.navTrainingLabel) {
    el.navTrainingLabel.textContent = trainingLabel;
  }
  if (el.panelTraining) {
    el.panelTraining.setAttribute('aria-label', isGym ? 'Silový tréning' : 'Pohyb');
  }

  if (el.topbarSubtitle) {
    const subParts = [];
    if (state.clientLabel) subParts.push(state.clientLabel);
    const subDateKey = state.activeKey || state.todayKey;
    if (subDateKey) {
      subParts.push(DAYS_SK[getIsoWeekday(subDateKey)] + ', ' + formatShortDate(subDateKey));
    }
    el.topbarSubtitle.textContent = subParts.join(' · ');
    el.topbarSubtitle.hidden = subParts.length === 0;
  }

  const stepsEnabled = isModuleEnabled('steps');
  const trainingEnabled = isTrainingTabVisible();
  if (!stepsEnabled && state.activeTab === 'steps') {
    state.activeTab = 'day';
  }
  if (!trainingEnabled && state.activeTab === 'training') {
    state.activeTab = 'day';
  }

  const visibleNavCount = (stepsEnabled ? 1 : 0) + 1 + (trainingEnabled ? 1 : 0) + 1;
  if (el.bottomNavInner) {
    el.bottomNavInner.classList.remove('is-cols-1', 'is-cols-2', 'is-cols-3', 'is-cols-4', 'is-single');
    el.bottomNavInner.classList.add('is-cols-' + visibleNavCount);
  }

  const settingsOpen = !el.setupView.hidden;
  const isSteps = stepsEnabled && state.activeTab === 'steps';
  const isTraining = trainingEnabled && state.activeTab === 'training';
  const isDay = !isSteps && !isTraining;

  if (el.topbarTitle) {
    el.topbarTitle.textContent = isSteps ? 'Kroky' : (isTraining ? trainingLabel : 'Deň');
  }
  el.panelSteps.hidden = !isSteps;
  el.panelDay.hidden = !isDay;
  if (el.panelTraining) el.panelTraining.hidden = !isTraining;
  if (el.appTopbar) el.appTopbar.hidden = isTraining;
  if (el.dateSegmented) el.dateSegmented.hidden = isTraining;
  if (el.bottomNav) {
    el.bottomNav.hidden = isTraining || (settingsOpen && el.setupCancelBtn.hidden);
    el.bottomNav.setAttribute('aria-hidden', el.bottomNav.hidden ? 'true' : 'false');
  }
  document.body.classList.toggle('is-training-mode', !settingsOpen && isTraining);

  el.navSteps.classList.toggle('active', !settingsOpen && isSteps);
  el.navDay.classList.toggle('active', !settingsOpen && isDay);
  if (el.navTraining) el.navTraining.classList.toggle('active', !settingsOpen && isTraining);
  if (el.navSettings) el.navSettings.classList.toggle('active', settingsOpen);

  if (!settingsOpen && isSteps) el.navSteps.setAttribute('aria-current', 'page');
  else el.navSteps.removeAttribute('aria-current');

  if (!settingsOpen && isDay) el.navDay.setAttribute('aria-current', 'page');
  else el.navDay.removeAttribute('aria-current');

  if (el.navTraining) {
    if (!settingsOpen && isTraining) el.navTraining.setAttribute('aria-current', 'page');
    else el.navTraining.removeAttribute('aria-current');
  }

  if (el.navSettings) {
    if (settingsOpen) el.navSettings.setAttribute('aria-current', 'page');
    else el.navSettings.removeAttribute('aria-current');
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
  renderWeightTrendCard();
}

function computeStepsTabWeightSeries(dateKeys, getDayFn, windowDays) {
  const win = Math.max(1, Math.round(Number(windowDays) || 7));
  const keys = Array.isArray(dateKeys) ? dateKeys.slice(-win) : [];
  const points = [];

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const day = typeof getDayFn === 'function' ? getDayFn(key) : null;
    const rawNum = day && day.weight !== null && day.weight !== undefined && day.weight !== ''
      ? Number(day.weight)
      : null;
    const validWeight = (rawNum !== null && isFinite(rawNum) && rawNum > 0)
      ? Math.round(rawNum * 10) / 10
      : null;

    // 7-dňový kĺzavý priemer odvodený striktne zo surových vstupov hmotnosti (nikdy z odvodených stĺpcov)
    let sum = 0;
    let count = 0;
    for (let offset = -(win - 1); offset <= 0; offset++) {
      const wkKey = shiftDateKey(key, offset);
      const wkDay = typeof getDayFn === 'function' ? getDayFn(wkKey) : null;
      const wNum = wkDay && wkDay.weight !== null && wkDay.weight !== undefined && wkDay.weight !== ''
        ? Number(wkDay.weight)
        : null;
      if (wNum !== null && isFinite(wNum) && wNum > 0) {
        sum += wNum;
        count += 1;
      }
    }
    const ma7 = count > 0 ? Math.round((sum / count) * 10) / 10 : null;
    points.push({
      key: key,
      dayShort: day && day.dayShort ? day.dayShort : '',
      rawWeight: validWeight,
      movingAvg: ma7
    });
  }

  const rawVals = points.map(p => p.rawWeight).filter(v => v !== null);
  const maVals = points.map(p => p.movingAvg).filter(v => v !== null);
  const latestAvgKg = maVals.length > 0 ? maVals[maVals.length - 1] : null;
  const minKg = rawVals.length > 0 ? Math.min.apply(null, rawVals) : null;
  const maxKg = rawVals.length > 0 ? Math.max.apply(null, rawVals) : null;
  const deltaKg = rawVals.length >= 2
    ? Math.round((rawVals[rawVals.length - 1] - rawVals[0]) * 10) / 10
    : null;

  return {
    points: points,
    latestAvgKg: latestAvgKg,
    minKg: minKg,
    maxKg: maxKg,
    deltaKg: deltaKg,
    loggedDays: rawVals.length,
    hasData: maVals.length > 0
  };
}

function renderWeightTrendCard() {
  if (!el.weightTrendCard || !el.weightSparkWrap) return;
  if (!isModuleEnabled('weight')) return;

  const series = computeStepsTabWeightSeries(state.recentKeys, getEffectiveDay, 7);
  el.weightAvgValue.textContent = series.latestAvgKg !== null ? formatWeight(series.latestAvgKg) + ' kg' : '— kg';
  el.weightAvgMeta.textContent = series.loggedDays > 0
    ? series.loggedDays + '/7 dní'
    : 'Bez záznamov';
  el.weightMinVal.textContent = series.minKg !== null ? formatWeight(series.minKg) + ' kg' : '—';
  el.weightMaxVal.textContent = series.maxKg !== null ? formatWeight(series.maxKg) + ' kg' : '—';
  el.weightDeltaVal.textContent = series.deltaKg !== null ? formatSignedDecimal(series.deltaKg, 'kg') : '—';

  el.weightSparkWrap.textContent = '';
  const validCoords = [];
  const totalSlots = Math.max(1, series.points.length);
  const W = 280;
  const H = 48;
  const padX = 12;
  const padTop = 7;
  const padBottom = 8;
  const plotW = W - padX * 2;
  const plotH = H - padTop - padBottom;

  const maVals = series.points.map(p => p.movingAvg).filter(v => v !== null);
  if (maVals.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'weight-spark-empty';
    emptyEl.textContent = 'Zatiaľ bez váženia za posledných 7 dní.';
    el.weightSparkWrap.appendChild(emptyEl);
    return;
  }

  const minMa = Math.min.apply(null, maVals);
  const maxMa = Math.max.apply(null, maVals);
  const span = Math.max(0.2, maxMa - minMa);

  series.points.forEach((p, idx) => {
    if (p.movingAvg === null) return;
    const x = totalSlots > 1
      ? Math.round((padX + (idx / (totalSlots - 1)) * plotW) * 10) / 10
      : Math.round((W / 2) * 10) / 10;
    const normY = (p.movingAvg - minMa) / span;
    const y = Math.round((padTop + (1 - normY) * plotH) * 10) / 10;
    validCoords.push({ x: x, y: y, ma: p.movingAvg, raw: p.rawWeight });
  });

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', String(H));
  svg.setAttribute('class', 'weight-spark-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '7-dňový kĺzavý priemer hmotnosti: ' + formatWeight(series.latestAvgKg) + ' kg');

  const baseLine = document.createElementNS(svgNS, 'line');
  baseLine.setAttribute('x1', String(padX));
  baseLine.setAttribute('x2', String(W - padX));
  baseLine.setAttribute('y1', String(H - padBottom));
  baseLine.setAttribute('y2', String(H - padBottom));
  baseLine.setAttribute('stroke', '#E5E7EB');
  baseLine.setAttribute('stroke-width', '1');
  svg.appendChild(baseLine);

  if (validCoords.length >= 2) {
    const areaPts = [
      validCoords[0].x + ',' + (H - padBottom)
    ].concat(
      validCoords.map(c => c.x + ',' + c.y),
      [validCoords[validCoords.length - 1].x + ',' + (H - padBottom)]
    ).join(' ');
    const area = document.createElementNS(svgNS, 'polygon');
    area.setAttribute('points', areaPts);
    area.setAttribute('fill', '#0F4C81');
    area.setAttribute('fill-opacity', '0.12');
    svg.appendChild(area);

    const line = document.createElementNS(svgNS, 'polyline');
    line.setAttribute('points', validCoords.map(c => c.x + ',' + c.y).join(' '));
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', '#0F4C81');
    line.setAttribute('stroke-width', '2.25');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(line);
  }

  validCoords.forEach((c, idx) => {
    const isLast = idx === validCoords.length - 1;
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', String(c.x));
    dot.setAttribute('cy', String(c.y));
    dot.setAttribute('r', isLast ? '4.2' : '2.6');
    dot.setAttribute('fill', '#0F4C81');
    if (isLast) {
      dot.setAttribute('stroke', '#FFFFFF');
      dot.setAttribute('stroke-width', '2');
    }
    svg.appendChild(dot);
  });

  el.weightSparkWrap.appendChild(svg);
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

  // Pás má 78px: spodný okraj stĺpcov je 4px.
  // Ak žiadny deň neprekročí cieľ, zóna 0..cieľ využije 68px (linka na bottom: 72px).
  // Ak je aspoň jeden deň nad cieľom, zóna 0..cieľ je 54px (linka na bottom: 58px) a nad ňou je 18px pre presah.
  const BASE_BOTTOM = 4;
  const GOAL_TRACK_H = hasBonus ? 54 : 68;
  const BONUS_MAX_H = hasBonus ? 18 : 0;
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
  const kConfShort = kSaved ? formatKcalConfidenceShort(day.kcalConfidence) : '';

  // Spánok
  const sPrev = getPreviousValue('sleepDuration') || '8:00';
  const sSaved = Boolean(day.sleepDuration);
  const sShown = sSaved ? day.sleepDuration : sPrev;
  const sIsSug = !sSaved;

  // Kvalita spánku
  const qSaved = day.sleepQuality !== null && day.sleepQuality !== undefined;

  // Bielkoviny (rozsah ak sú proteinMinG a proteinMaxG)
  const pPrev = getPreviousValue('proteinG');
  const pSaved = day.proteinG !== null && day.proteinG !== undefined;
  const pShown = pSaved ? day.proteinG : pPrev;
  const pIsSug = !pSaved && pPrev !== null;
  const pGoalText = formatProteinGoalText();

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
  } else if (kConfShort && day.kcalConfidence !== 'high') {
    el.simpleKcalHint.textContent = (kGoal ? 'Cieľ ' + formatNum(kGoal) + ' · ' : '') + kConfShort;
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
    el.simpleProteinHint.textContent = pGoalText ? 'Návrh · cieľ ' + pGoalText : 'Návrh · upraviť';
  } else {
    el.simpleProteinHint.textContent = pGoalText ? 'Cieľ ' + pGoalText : 'Upraviť klepnutím';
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
  } else if (kGoal || (kConfShort && day.kcalConfidence !== 'high')) {
    el.kcalHint.hidden = false;
    const kParts = [];
    if (kGoal) kParts.push('cieľ · ' + formatNum(kGoal) + ' kcal');
    if (kConfShort && day.kcalConfidence !== 'high') kParts.push(kConfShort);
    el.kcalHint.textContent = kParts.join(' · ');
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
    el.proteinHint.textContent = 'návrh · ' + formatNum(pPrev) + ' g' + (pGoalText ? ' · cieľ ' + pGoalText : '');
  } else if (pGoalText) {
    el.proteinHint.hidden = false;
    el.proteinHint.textContent = 'cieľ · ' + pGoalText;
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

  // Režim dňa 5+2 (pri dietMode === '5_2_maintenance')
  if (el.dayKindCard && !el.dayKindCard.hidden) {
    const maintKcal = toFiniteOrNull(state.maintenanceKcal);
    el.dayKindBtns.forEach(btn => {
      const active = day.dayKind === btn.dataset.dayKind;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.disabled = !state.hasSnapshot;
    });
    if (day.dayKind === 'deficit') {
      el.dayKindHint.textContent = kGoal ? 'Cieľ: ' + formatNum(kGoal) + ' kcal' : 'Deficitný deň';
      el.dayKindNote.textContent = 'Bežný deň v režime — cieľ drží jemný deficit bez stresu.';
      el.dayKindNote.hidden = false;
    } else if (day.dayKind === 'maintenance') {
      el.dayKindHint.textContent = maintKcal ? 'Strop: ' + formatNum(maintKcal) + ' kcal' : 'Udržiavací deň';
      el.dayKindNote.textContent = 'Voľnejší deň do údržby — žiadne zakázané jedlá, len prehľad.';
      el.dayKindNote.hidden = false;
    } else if (day.dayKind === 'off_regime') {
      el.dayKindHint.textContent = 'Mimo režimu';
      el.dayKindNote.textContent = 'Zaznamenaj úprimne a bez výčitiek, zajtra pokračuješ ďalej.';
      el.dayKindNote.hidden = false;
    } else {
      el.dayKindHint.textContent = kGoal ? 'Deficit ' + formatNum(kGoal) : 'voliteľné';
      el.dayKindNote.hidden = true;
    }
  }

  // Jedlo a obed — kotvy & reštauračný obed (pri mealStructure === 'hybrid_anchors')
  if (el.mealAnchorsCard && !el.mealAnchorsCard.hidden) {
    const bVal = day.anchorBreakfast || null;
    const lVal = day.lunchSource || null;
    const dVal = day.anchorDinner || null;

    if (lVal === 'restaurant') {
      el.mealAnchorsHint.textContent = (bVal === 'anchor' && dVal === 'anchor') ? 'stredná istota' : 'nízka istota';
    } else if (bVal === 'anchor' && lVal === 'home_anchor' && dVal === 'anchor') {
      el.mealAnchorsHint.textContent = 'vysoká istota';
    } else if (bVal || lVal || dVal) {
      el.mealAnchorsHint.textContent = formatKcalConfidenceShort(day.kcalConfidence) || 'zaznamenané';
    } else {
      el.mealAnchorsHint.textContent = 'voliteľné';
    }

    el.anchorBtns.forEach(btn => {
      const f = btn.dataset.anchorField;
      const v = btn.dataset.anchorVal;
      const cur = day[f] || null;
      const isActive = v === 'none' ? (cur === 'none') : (cur === v);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      btn.disabled = !state.hasSnapshot;
    });

    const isRestaurant = lVal === 'restaurant';
    if (el.restaurantLunchWrap) el.restaurantLunchWrap.hidden = !isRestaurant;
    if (isRestaurant) {
      const selectedFlags = parseLunchFlags(day.lunchFlags);
      el.lunchFlagBtns.forEach(btn => {
        const active = selectedFlags.indexOf(btn.dataset.lunchFlag) !== -1;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.disabled = !state.hasSnapshot;
      });
      if (el.lunchMenuNoteInput && document.activeElement !== el.lunchMenuNoteInput) {
        el.lunchMenuNoteInput.value = day.lunchMenuNote || '';
      }
      if (el.lunchMenuNoteInput) el.lunchMenuNoteInput.disabled = !state.hasSnapshot;
      const est = estimateRestaurantLunchRange(selectedFlags, Boolean(day.lunchMenuNote));
      if (el.lunchEstimateText) {
        el.lunchEstimateText.textContent = 'Odhad obeda: ~' + formatNum(est.low) + '–' + formatNum(est.high) + ' kcal (nízka istota)';
      }
      if (el.applyLunchEstimateBtn) {
        el.applyLunchEstimateBtn.textContent = 'Započítať odhad (' + formatNum(est.conservativeKcal) + ' kcal)';
        el.applyLunchEstimateBtn.disabled = !state.hasSnapshot;
      }
    }
  }

  // Doplnkové makrá (S / T) pre hybrid_anchors / family_flexible pri zapnutom protein_g
  if (el.optionalMacrosCard && !el.optionalMacrosCard.hidden) {
    if (el.optCarbsInput) {
      if (document.activeElement !== el.optCarbsInput) {
        el.optCarbsInput.value = day.carbsG !== null && day.carbsG !== undefined ? String(Math.round(day.carbsG)) : '';
      }
      el.optCarbsInput.disabled = !state.hasSnapshot;
    }
    if (el.optFatInput) {
      if (document.activeElement !== el.optFatInput) {
        el.optFatInput.value = day.fatG !== null && day.fatG !== undefined ? String(Math.round(day.fatG)) : '';
      }
      el.optFatInput.disabled = !state.hasSnapshot;
    }
  }

  // Režim batch_exact — 4 sloty kódov jedál (R, O, S, V) + voliteľné makrá (Kcal, B, S, T)
  if (el.batchExactCard && !el.batchExactCard.hidden) {
    const slots = parseMealCodesToSlots(day.mealCodes);
    const slotMap = {
      r: el.mealSlotR,
      o: el.mealSlotO,
      s: el.mealSlotS,
      v: el.mealSlotV
    };
    ['r', 'o', 's', 'v'].forEach(k => {
      const input = slotMap[k];
      if (!input) return;
      if (document.activeElement !== input) {
        input.value = slots[k] || '';
      }
      input.disabled = !state.hasSnapshot;
    });
    if (el.mealCodesFallbackWrap) {
      const showFallback = Boolean(slots.fallbackRaw);
      el.mealCodesFallbackWrap.hidden = !showFallback;
      if (el.mealCodesRawInput) {
        if (document.activeElement !== el.mealCodesRawInput) {
          el.mealCodesRawInput.value = slots.fallbackRaw || '';
        }
        el.mealCodesRawInput.disabled = !state.hasSnapshot;
      }
    }

    if (el.batchGoalSummary) {
      el.batchGoalSummary.textContent = '';
      const goalItems = [];
      const order = normalizeModuleOrder(state.moduleOrder);
      order.forEach(modId => {
        if (modId === 'kcal' && isModuleEnabled('kcal')) {
          goalItems.push({
            label: 'Kalórie',
            value: kSaved ? formatNum(day.kcal) + ' kcal' : '—',
            sub: kGoal ? 'Cieľ ' + formatNum(kGoal) + ' kcal' : 'Denný príjem'
          });
        } else if (modId === 'protein_g' && isModuleEnabled('protein_g')) {
          goalItems.push({
            label: 'Bielkoviny',
            value: pSaved ? formatNum(day.proteinG) + ' g' : '—',
            sub: pGoalText ? 'Cieľ ' + pGoalText : 'Denný príjem'
          });
        }
      });
      if (goalItems.length > 0) {
        goalItems.forEach(item => {
          const pill = document.createElement('div');
          pill.className = 'batch-goal-pill';
          const lblEl = document.createElement('span');
          lblEl.className = 'batch-goal-pill-label';
          lblEl.textContent = item.label;
          const valEl = document.createElement('span');
          valEl.className = 'batch-goal-pill-val';
          valEl.textContent = item.value;
          const subEl = document.createElement('span');
          subEl.className = 'batch-goal-pill-sub';
          subEl.textContent = item.sub;
          pill.appendChild(lblEl);
          pill.appendChild(valEl);
          pill.appendChild(subEl);
          el.batchGoalSummary.appendChild(pill);
        });
        el.batchGoalSummary.classList.toggle('is-cols-1', goalItems.length === 1);
        el.batchGoalSummary.hidden = false;
      } else {
        el.batchGoalSummary.hidden = true;
      }
    }

    const batchInputs = [
      [el.batchKcalInput, day.kcal, isModuleEnabled('kcal')],
      [el.batchProteinInput, day.proteinG, isModuleEnabled('protein_g')],
      [el.batchCarbsInput, day.carbsG, true],
      [el.batchFatInput, day.fatG, true]
    ];
    let filledCount = 0;
    batchInputs.forEach(item => {
      const input = item[0];
      const val = item[1];
      const active = item[2];
      if (active && val !== null && val !== undefined && isFinite(val)) filledCount += 1;
      if (!input) return;
      if (document.activeElement !== input) {
        input.value = val !== null && val !== undefined && isFinite(val) ? String(Math.round(val)) : '';
      }
      input.disabled = !state.hasSnapshot;
    });
    if (el.batchExtraMacrosDetails) {
      const hasExtraVal =
        (day.carbsG !== null && day.carbsG !== undefined && isFinite(day.carbsG)) ||
        (day.fatG !== null && day.fatG !== undefined && isFinite(day.fatG));
      if (hasExtraVal) {
        el.batchExtraMacrosDetails.open = true;
      }
    }
    if (day.mealCodes) filledCount += 1;
    if (el.batchExactHint) {
      el.batchExactHint.textContent = filledCount > 0 ? filledCount + ' vyplnené' : 'voliteľné';
    }
  }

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

  // Aktivita (spoločná pre oba režimy; prispôsobená podľa activityProfile)
  const profile = normalizeActivityProfile(state.activityProfile);
  const isGymProfile = profile === 'gym';
  const allowedActivityButtons = isGymProfile
    ? ['Relax', 'Silový trening', 'Kardio']
    : (profile === 'other_sport' ? ['Relax', 'Iný šport', 'Kardio'] : ['Relax', 'Domáci pohyb', 'Kardio']);

  el.dayDateLabel.textContent = day.shortDate + ' · ' + day.dayShort;
  el.activityBtns.forEach(btn => {
    const act = btn.dataset.activity;
    const showBtn = allowedActivityButtons.indexOf(act) !== -1;
    btn.hidden = !showBtn;
    const active = day.activity === act;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.disabled = !state.hasSnapshot;
  });

  const isStrength = isGymProfile && day.activity === 'Silový trening';
  el.workoutRow.hidden = !isStrength;
  if (isStrength) {
    renderWorkoutButtons(day.workoutLabel);
  }

  if (el.dayNoteInput) {
    if (document.activeElement !== el.dayNoteInput) {
      el.dayNoteInput.value = day.note || '';
    }
    el.dayNoteInput.disabled = !state.hasSnapshot;
    updateDayNoteCounter();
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

function applyDayPatch(rawPatch, toastLabel, flashLabel) {
  if (!state.hasSnapshot || !state.activeKey) return;
  const targetKey = state.activeKey;
  const current = getEffectiveDay(targetKey);
  const patch = buildUnifiedMacroDayPatch(rawPatch, current);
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
    const proteinGoalText = formatProteinGoalText();
    el.editorTitle.textContent = 'Bielkoviny';
    el.editorValue.textContent = shown !== null && shown !== undefined ? formatNum(shown) : '—';
    el.editorValue.classList.toggle('is-suggestion', !saved && prev !== null);
    el.editorUnit.textContent = 'g';
    el.editorValueBtn.setAttribute('aria-label', 'Zadať presné bielkoviny');
    if (!saved && prev !== null) {
      el.editorHint.textContent = 'Návrh ' + formatNum(prev) + ' g' + (proteinGoalText ? ' · cieľ ' + proteinGoalText : '');
      el.editorHint.hidden = false;
    } else if (proteinGoalText) {
      el.editorHint.textContent = 'Cieľ ' + proteinGoalText;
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
  if (el.onboardingModalBackdrop && !el.onboardingModalBackdrop.hidden) {
    closeOnboardingModal(true);
    return;
  }
  if (!el.modulesModalBackdrop.hidden) {
    closeModulesModal(true);
    return;
  }
  if (!el.reportModalBackdrop.hidden) {
    closeReportModal(true);
    return;
  }
  if (el.foodSubmitModalBackdrop && !el.foodSubmitModalBackdrop.hidden) {
    closeFoodModal(true);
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
  if (el.onboardingModalBackdrop && !el.onboardingModalBackdrop.hidden) {
    closeOnboardingModal(false);
    return;
  }
  if (!el.modulesModalBackdrop.hidden) {
    closeModulesModal(false);
    return;
  }
  if (!el.reportModalBackdrop.hidden) {
    closeReportModal(false);
    return;
  }
  if (el.foodSubmitModalBackdrop && !el.foodSubmitModalBackdrop.hidden) {
    closeFoodModal(false);
    return;
  }
  if (state.editorField && !el.simpleEditorSheet.hidden) {
    closeSimpleEditor(false);
  }
});

function switchActiveDate(dateKey) {
  if (!dateKey || state.activeKey === dateKey) return;
  if (el.dayNoteInput && document.activeElement === el.dayNoteInput) {
    commitDayNote();
    el.dayNoteInput.blur();
  }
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
  if (tab === 'training' && !isTrainingTabVisible()) return;
  if (el.dayNoteInput && document.activeElement === el.dayNoteInput) {
    commitDayNote();
    el.dayNoteInput.blur();
  }
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  state.activeTab = tab;
  if (!el.setupView.hidden && state.config) {
    showApp();
  }
  if (el.appScroll) el.appScroll.scrollTop = 0;
  render();
  if (tab === 'training' && window.KrokyTraining && typeof window.KrokyTraining.onTabActivated === 'function') {
    window.KrokyTraining.onTabActivated();
  }
}

function switchDayMode(mode) {
  const next = mode === 'detailed' ? 'detailed' : 'simple';
  if (el.dayNoteInput && document.activeElement === el.dayNoteInput) {
    commitDayNote();
    el.dayNoteInput.blur();
  }
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  if (state.dayMode === next) return;
  state.dayMode = next;
  saveDayMode(next);
  render();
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
      code === 'INVALID_ACTIVITY' ||
      code === 'INVALID_CONFIG' ||
      code === 'INVALID_FOOD' ||
      code === 'FOOD_NOT_FOUND' ||
      code === 'FOOD_DB_NOT_CONFIGURED' ||
      code === 'INVALID_FOOD_DB_ID' ||
      code === 'FOOD_DB_ACCESS_DENIED' ||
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
  state.coachTone = typeof data.coachTone === 'string' && data.coachTone.trim() ? data.coachTone.trim() : 'kombinovany';
  state.goalType = typeof data.goalType === 'string' && data.goalType.trim() ? data.goalType.trim() : 'rekompozicia';
  state.startWeightKg = toFiniteOrNull(data.startWeightKg);
  state.targetWeightKg = toFiniteOrNull(data.targetWeightKg);
  state.heightCm = toFiniteOrNull(data.heightCm);
  state.birthYear = toFiniteOrNull(data.birthYear);
  state.sex = normalizeSex(data.sex);
  state.reportFolderId = typeof data.reportFolderId === 'string' ? data.reportFolderId.trim() : '';
  state.reportEmail = typeof data.reportEmail === 'string' ? data.reportEmail.trim() : '';
  state.configPopulated = !isConfigUnpopulated(data);
  if (Array.isArray(data.moduleOrder) && data.moduleOrder.length > 0 && areModuleOrdersEqual(state.moduleOrder, DEFAULT_MODULE_ORDER)) {
    state.moduleOrder = normalizeModuleOrder(data.moduleOrder);
  }
  state.activityProfile = normalizeActivityProfile(data.activityProfile);
  state.dietMode = normalizeDietMode(data.dietMode);
  const serverMs = normalizeMealStructure(data.mealStructure);
  state.serverMealStructure = serverMs;
  if (state.hasUserMealStructureOverride && state.userMealStructure) {
    state.mealStructure = normalizeMealStructure(state.userMealStructure);
  } else {
    state.hasUserMealStructureOverride = false;
    state.userMealStructure = null;
    state.mealStructure = serverMs;
  }
  state.maintenanceKcal = toFiniteOrNull(data.maintenanceKcal);
  state.proteinMinG = toFiniteOrNull(data.proteinMinG);
  state.proteinMaxG = toFiniteOrNull(data.proteinMaxG);
  state.restaurantLunchMode = normalizeRestaurantLunchMode(data.restaurantLunchMode);
  state.restaurantLunchPerWeek = toFiniteOrNull(data.restaurantLunchPerWeek);
  state.adherenceMinDays14 = normalizeAdherenceMinDays14(data.adherenceMinDays14);
  state.wheyAvailable = Boolean(data.wheyAvailable);
  state.plannedWorkoutsPerWeek = normalizePlannedWorkouts(data.plannedWorkoutsPerWeek);
  state.trainingSplit = typeof data.trainingSplit === 'string' && data.trainingSplit.trim() ? data.trainingSplit.trim() : 'Full Body';
  state.workoutLabels = normalizeWorkoutLabels(data.workoutLabels);
  const serverModules = normalizeEnabledModules(data.enabledModules);
  state.serverEnabledModules = serverModules.slice();
  if (state.hasUserModuleOverride && Array.isArray(state.userEnabledModules)) {
    const userModules = sanitizeEnabledModulesStrict(state.userEnabledModules);
    if (userModules.length > 0) {
      state.userEnabledModules = userModules.slice();
      state.enabledModules = userModules.slice();
    } else {
      state.hasUserModuleOverride = false;
      state.userEnabledModules = null;
      state.enabledModules = serverModules.slice();
    }
  } else {
    state.hasUserModuleOverride = false;
    state.userEnabledModules = null;
    state.enabledModules = serverModules.slice();
  }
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
  if (window.KrokyTraining && typeof window.KrokyTraining.onProfileUpdated === 'function') {
    window.KrokyTraining.onProfileUpdated();
  }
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
    const shouldAutoOpen =
      (state.pendingAutoOnboarding && !state.onboardingCompleted) ||
      (isConfigUnpopulated(data) && !state.onboardingCompleted && !state.onboardingDismissed);
    state.pendingAutoOnboarding = false;
    if (shouldAutoOpen) {
      openOnboardingModal('onboarding');
    }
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

function enqueueActivityOp(dateKey, activityPayload, toastLabel) {
  const op = {
    opId: genOpId(),
    createdAt: Date.now(),
    action: 'saveActivity',
    dateKey: dateKey,
    activity: Object.assign({}, activityPayload)
  };
  state.queue.push(op);
  saveQueue();
  state.retryAttempt = 0;

  if (toastLabel) {
    showToast(toastLabel, null);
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
    if (op.action === 'saveActivity') payload.activity = op.activity;
    if (op.action === 'submitFood') payload.food = op.food;
    if (op.action === 'updateFood') {
      payload.foodId = op.foodId || '';
      payload.matchName = op.matchName || '';
      payload.matchUnit = op.matchUnit || '';
      payload.patch = op.patch;
    }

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
    } else if (op.action === 'saveActivity') {
      try {
        window.dispatchEvent(new CustomEvent('kroky:activity-saved', { detail: res }));
      } catch (_) {}
    } else if (op.action === 'submitFood') {
      handleFoodSubmittedResult(op.opId, res);
    } else if (op.action === 'updateFood') {
      handleFoodUpdatedResult(op.opId, res);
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
      if (op.action === 'submitFood' || op.action === 'updateFood') {
        handleFoodSubmitError(op.opId, err.message);
      }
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
// Lokálny výber sledovaných hodnôt („Čo sledovať“): používateľ > Config
// ---------------------------------------------------------------------------
function setUserEnabledModules(nextList, toastMsg) {
  const clean = sanitizeEnabledModulesStrict(nextList);
  if (clean.length === 0) {
    showToast('Aspoň jedna hodnota musí ostať zapnutá.');
    renderModulesModal();
    return false;
  }
  const prevTrainingEnabled = isModuleEnabled('training');
  state.hasUserModuleOverride = true;
  state.userEnabledModules = clean.slice();
  state.enabledModules = clean.slice();
  saveSnapshot();
  render();
  const nextTrainingEnabled = isModuleEnabled('training');
  if (
    prevTrainingEnabled !== nextTrainingEnabled &&
    window.KrokyTraining &&
    typeof window.KrokyTraining.onProfileUpdated === 'function'
  ) {
    window.KrokyTraining.onProfileUpdated();
  }
  if (!el.modulesModalBackdrop.hidden) {
    renderModulesModal();
  }
  if (toastMsg) {
    showToast(toastMsg);
  }
  return true;
}

function setUserMealStructure(nextStructure, toastMsg) {
  const clean = normalizeEnumOrNull(nextStructure, ALLOWED_MEAL_STRUCTURES);
  if (!clean) return false;
  state.hasUserMealStructureOverride = true;
  state.userMealStructure = clean;
  state.mealStructure = clean;
  saveSnapshot();
  render();
  if (el.modulesModalBackdrop && !el.modulesModalBackdrop.hidden) {
    renderModulesModal();
  }
  if (toastMsg) {
    showToast(toastMsg);
  }
  return true;
}

function moveModuleOrder(modId, delta) {
  const order = normalizeModuleOrder(state.moduleOrder);
  const idx = order.indexOf(modId);
  const step = delta < 0 ? -1 : 1;
  const targetIdx = idx + step;
  if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return false;
  const tmp = order[idx];
  order[idx] = order[targetIdx];
  order[targetIdx] = tmp;
  state.moduleOrder = order;
  saveSnapshot();
  render();
  if (el.modulesModalBackdrop && !el.modulesModalBackdrop.hidden) {
    renderModulesModal();
  }
  return true;
}

function resetModulesToServer() {
  const prevTrainingEnabled = isModuleEnabled('training');
  const serverList = normalizeEnabledModules(state.serverEnabledModules);
  state.serverEnabledModules = serverList.slice();
  state.hasUserModuleOverride = false;
  state.userEnabledModules = null;
  state.enabledModules = serverList.slice();
  state.hasUserMealStructureOverride = false;
  state.userMealStructure = null;
  state.mealStructure = normalizeMealStructure(state.serverMealStructure);
  state.moduleOrder = DEFAULT_MODULE_ORDER.slice();
  saveSnapshot();
  render();
  const nextTrainingEnabled = isModuleEnabled('training');
  if (
    prevTrainingEnabled !== nextTrainingEnabled &&
    window.KrokyTraining &&
    typeof window.KrokyTraining.onProfileUpdated === 'function'
  ) {
    window.KrokyTraining.onProfileUpdated();
  }
  if (!el.modulesModalBackdrop.hidden) {
    renderModulesModal();
  }
  showToast('Výber obnovený podľa tabuľky');
}

function renderModulesModal() {
  if (!el.modulesModalBackdrop) return;
  const current = sanitizeEnabledModulesStrict(state.enabledModules);
  const order = normalizeModuleOrder(state.moduleOrder);
  const allIds = getAllModuleIds();
  const hasOrderOverride = !areModuleOrdersEqual(order, DEFAULT_MODULE_ORDER);
  const anyOverride = Boolean(state.hasUserModuleOverride || state.hasUserMealStructureOverride || hasOrderOverride);

  if (el.modulesStatusNote) {
    if (anyOverride) {
      el.modulesStatusNote.textContent = 'Vlastný lokálny výber (' + current.length + '/' + allIds.length + ')';
      el.modulesStatusNote.classList.add('is-override');
    } else {
      el.modulesStatusNote.textContent = 'Predvolené podľa tabuľky (' + current.length + '/' + allIds.length + ')';
      el.modulesStatusNote.classList.remove('is-override');
    }
  }

  if (el.modulesPresetMinBtn) {
    el.modulesPresetMinBtn.classList.toggle('is-active', areModuleSetsEqual(current, MIN_ENABLED_MODULES));
  }
  if (el.modulesPresetStandardBtn) {
    el.modulesPresetStandardBtn.classList.toggle('is-active', areModuleSetsEqual(current, DEFAULT_ENABLED_MODULES));
  }
  if (el.modulesPresetAllBtn) {
    el.modulesPresetAllBtn.classList.toggle('is-active', areModuleSetsEqual(current, allIds));
  }

  if (el.mealStructureBtns) {
    const activeMs = normalizeMealStructure(state.mealStructure);
    el.mealStructureBtns.forEach(btn => {
      const isAct = btn.getAttribute('data-meal-structure') === activeMs;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });
  }

  if (el.moduleSubKcal) {
    el.moduleSubKcal.textContent = isBatchExactMealStructure()
      ? 'V režime Presne sa zapisuje ako Kcal v karte makier'
      : 'Denný príjem energie (kcal)';
  }

  if (el.moduleSubProtein) {
    el.moduleSubProtein.textContent = isBatchExactMealStructure()
      ? 'V režime Presne sa zapisuje ako B v karte makier'
      : 'Denný príjem bielkovín (g)';
  }

  if (el.modulesResetBtn) {
    el.modulesResetBtn.disabled = !anyOverride;
  }

  applyModuleOrderToDom();

  el.moduleToggleInputs.forEach(input => {
    const modId = input.getAttribute('data-module-toggle');
    const checked = current.indexOf(modId) !== -1;
    input.checked = checked;
    const item = input.closest('.modules-item');
    if (item) {
      item.classList.toggle('is-enabled', checked);
    }
  });

  if (el.moduleMoveBtns) {
    el.moduleMoveBtns.forEach(btn => {
      const modId = btn.getAttribute('data-module-move');
      const dir = parseInt(btn.getAttribute('data-move-dir'), 10);
      const idx = order.indexOf(modId);
      btn.disabled = (dir < 0 && idx <= 0) || (dir > 0 && idx >= order.length - 1);
    });
  }
}

function openModulesModal() {
  if (!el.modulesModalBackdrop) return;
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  el.modulesModalBackdrop.hidden = false;
  renderModulesModal();
  pushHistoryOverlay('modules');
}

function closeModulesModal(fromPopState) {
  if (!el.modulesModalBackdrop || el.modulesModalBackdrop.hidden) return;
  el.modulesModalBackdrop.hidden = true;
  if (fromPopState) {
    removeOverlayFromStack('modules');
  } else {
    popHistoryOverlay('modules');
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
  const is7 = state.reportPeriodDays === 7;
  const is14 = state.reportPeriodDays === 14;
  const is30 = state.reportPeriodDays === 30;
  if (el.reportPeriod7Btn) {
    el.reportPeriod7Btn.classList.toggle('active', is7);
    el.reportPeriod7Btn.setAttribute('aria-pressed', is7 ? 'true' : 'false');
  }
  el.reportPeriod14Btn.classList.toggle('active', is14);
  el.reportPeriod14Btn.setAttribute('aria-pressed', is14 ? 'true' : 'false');
  el.reportPeriod30Btn.classList.toggle('active', is30);
  el.reportPeriod30Btn.setAttribute('aria-pressed', is30 ? 'true' : 'false');
}

function normalizeStatsDailyRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const key = typeof raw.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateKey.trim())
    ? raw.dateKey.trim()
    : (typeof raw.key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.key.trim()) ? raw.key.trim() : '');
  if (!key) return null;
  const wNum = (raw.weight !== null && raw.weight !== undefined && raw.weight !== '') ? Number(raw.weight) : null;
  const weight = (wNum !== null && isFinite(wNum) && wNum > 0) ? Math.round(wNum * 10) / 10 : null;
  const stNum = (raw.steps !== null && raw.steps !== undefined && raw.steps !== '') ? Number(raw.steps) : 0;
  const steps = (isFinite(stNum) && stNum >= 0) ? Math.round(stNum) : 0;
  const kNum = (raw.kcal !== null && raw.kcal !== undefined && raw.kcal !== '') ? Number(raw.kcal) : null;
  const kcal = (kNum !== null && isFinite(kNum) && kNum >= 0) ? Math.round(kNum) : null;
  const slNum = (raw.sleepDurationMin !== null && raw.sleepDurationMin !== undefined && raw.sleepDurationMin !== '') ? Number(raw.sleepDurationMin) : null;
  const sleepDurationMin = (slNum !== null && isFinite(slNum) && slNum > 0) ? Math.round(slNum) : null;
  const hrNum = (raw.restingHr !== null && raw.restingHr !== undefined && raw.restingHr !== '') ? Number(raw.restingHr) : null;
  const restingHr = (hrNum !== null && isFinite(hrNum) && hrNum > 0) ? Math.round(hrNum) : null;
  const nvNum = (raw.navelCm !== null && raw.navelCm !== undefined && raw.navelCm !== '') ? Number(raw.navelCm) : null;
  const navelCm = (nvNum !== null && isFinite(nvNum) && nvNum > 0) ? Math.round(nvNum * 10) / 10 : null;
  return {
    dateKey: key,
    weight: weight,
    steps: steps,
    kcal: kcal,
    training: Boolean(raw.training),
    workoutLabel: (typeof raw.workoutLabel === 'string' && raw.workoutLabel.trim()) ? raw.workoutLabel.trim() : null,
    activity: (typeof raw.activity === 'string' && raw.activity.trim()) ? raw.activity.trim() : null,
    sleepDurationMin: sleepDurationMin,
    restingHr: restingHr,
    navelCm: navelCm,
    note: (typeof raw.note === 'string' && raw.note.trim()) ? raw.note.trim() : null
  };
}

function buildStatsWeightModel(dailyRows) {
  const rows = Array.isArray(dailyRows) ? dailyRows.map(normalizeStatsDailyRow).filter(Boolean) : [];
  rows.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const byKey = {};
  rows.forEach(r => { byKey[r.dateKey] = r; });

  const points = [];
  const rawVals = [];
  let latestAvgKg = null;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.weight !== null) rawVals.push(r.weight);
    // 7-day rolling moving average computed STRICTLY from raw weight entries (never derived columns)
    let sum = 0;
    let count = 0;
    for (let offset = -6; offset <= 0; offset++) {
      const k = shiftDateKey(r.dateKey, offset);
      const src = byKey[k];
      if (src && src.weight !== null) {
        sum += src.weight;
        count += 1;
      }
    }
    const ma7 = count > 0 ? Math.round((sum / count) * 10) / 10 : null;
    if (ma7 !== null) latestAvgKg = ma7;
    points.push({ dateKey: r.dateKey, weight: r.weight, ma7: ma7 });
  }

  return {
    points: points,
    loggedDays: rawVals.length,
    latestAvgKg: latestAvgKg,
    minKg: rawVals.length > 0 ? Math.min.apply(null, rawVals) : null,
    maxKg: rawVals.length > 0 ? Math.max.apply(null, rawVals) : null,
    deltaKg: rawVals.length >= 2 ? Math.round((rawVals[rawVals.length - 1] - rawVals[0]) * 10) / 10 : null
  };
}

function buildStatsSummaryFromRows(dailyRows) {
  const rows = Array.isArray(dailyRows) ? dailyRows.map(normalizeStatsDailyRow).filter(Boolean) : [];
  rows.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const weightModel = buildStatsWeightModel(rows);
  let wSum = 0, wCnt = 0;
  let sSum = 0, sCnt = 0;
  let kSum = 0, kCnt = 0;
  let slSum = 0, slCnt = 0;
  let hrSum = 0, hrCnt = 0;
  let nvLatest = null, nvCnt = 0;
  let workoutsCount = 0;

  rows.forEach(r => {
    if (r.weight !== null) { wSum += r.weight; wCnt += 1; }
    if (r.steps > 0) { sSum += r.steps; sCnt += 1; }
    if (r.kcal !== null && r.kcal > 0) { kSum += r.kcal; kCnt += 1; }
    if (r.sleepDurationMin !== null) { slSum += r.sleepDurationMin; slCnt += 1; }
    if (r.restingHr !== null) { hrSum += r.restingHr; hrCnt += 1; }
    if (r.navelCm !== null) { nvLatest = r.navelCm; nvCnt += 1; }
    if (r.training) workoutsCount += 1;
  });

  return {
    rows: rows,
    weightModel: weightModel,
    avgWeightKg: wCnt > 0 ? Math.round((wSum / wCnt) * 10) / 10 : null,
    loggedWeightDays: wCnt,
    avgSteps: sCnt > 0 ? Math.round(sSum / sCnt) : null,
    loggedStepsDays: sCnt,
    avgKcal: kCnt > 0 ? Math.round(kSum / kCnt) : null,
    loggedKcalDays: kCnt,
    avgSleepMin: slCnt > 0 ? Math.round(slSum / slCnt) : null,
    loggedSleepDays: slCnt,
    avgRestingHr: hrCnt > 0 ? Math.round(hrSum / hrCnt) : null,
    loggedHrDays: hrCnt,
    latestNavelCm: nvLatest,
    loggedNavelDays: nvCnt,
    workoutsCount: workoutsCount
  };
}

function getLocal7DayRows() {
  const keys = Array.isArray(state.recentKeys) ? state.recentKeys.slice(-7) : [];
  return keys.map(k => {
    const d = getEffectiveDay(k);
    return normalizeStatsDailyRow({
      dateKey: d.key || k,
      weight: d.weight,
      steps: d.steps,
      kcal: d.kcal,
      training: d.training,
      workoutLabel: d.workoutLabel,
      activity: d.activity,
      sleepDurationMin: d.sleepDurationMin,
      restingHr: d.restingHr,
      navelCm: d.navelCm,
      note: d.note
    });
  }).filter(Boolean);
}

function renderStatsWeightChart(weightModel) {
  if (!el.statsWeightCard || !el.statsWeightChart) return;
  el.statsWeightChart.textContent = '';
  el.statsWeightMin.textContent = weightModel.minKg !== null ? formatWeight(weightModel.minKg) + ' kg' : '—';
  el.statsWeightMax.textContent = weightModel.maxKg !== null ? formatWeight(weightModel.maxKg) + ' kg' : '—';
  el.statsWeightDelta.textContent = weightModel.deltaKg !== null ? formatSignedDecimal(weightModel.deltaKg, 'kg') : '—';
  el.statsWeightMeta.textContent = weightModel.loggedDays > 0
    ? weightModel.loggedDays + '/' + weightModel.points.length + ' vážení'
    : 'Bez váženia';

  const vals = [];
  weightModel.points.forEach(p => {
    if (p.weight !== null) vals.push(p.weight);
    if (p.ma7 !== null) vals.push(p.ma7);
  });

  if (vals.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'stats-empty-msg';
    empty.textContent = 'Zatiaľ bez váženia v zvolenom období.';
    el.statsWeightChart.appendChild(empty);
    el.statsWeightCard.hidden = false;
    return;
  }

  const W = 310;
  const H = 128;
  const padL = 36;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const minV = Math.min.apply(null, vals);
  const maxV = Math.max.apply(null, vals);
  const padV = Math.max(0.2, (maxV - minV) * 0.15);
  const lo = minV - padV;
  const hi = maxV + padV;
  const span = Math.max(0.4, hi - lo);
  const count = weightModel.points.length;

  const toX = (idx) => count > 1 ? padL + (idx / (count - 1)) * plotW : padL + plotW / 2;
  const toY = (v) => padT + (1 - (v - lo) / span) * plotH;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', String(H));
  svg.setAttribute('class', 'stats-chart-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Trend váhy: surové merania a 7-dňový kĺzavý priemer');

  // Subtle top/mid/bottom guide lines + Y labels
  [minV, (minV + maxV) / 2, maxV].forEach((tickVal, idx) => {
    const y = Math.round(toY(tickVal) * 10) / 10;
    const grid = document.createElementNS(svgNS, 'line');
    grid.setAttribute('x1', String(padL));
    grid.setAttribute('x2', String(W - padR));
    grid.setAttribute('y1', String(y));
    grid.setAttribute('y2', String(y));
    grid.setAttribute('stroke', '#E5E7EB');
    grid.setAttribute('stroke-width', '1');
    if (idx === 1) grid.setAttribute('stroke-dasharray', '3 3');
    svg.appendChild(grid);

    const lbl = document.createElementNS(svgNS, 'text');
    lbl.setAttribute('x', String(padL - 5));
    lbl.setAttribute('y', String(y + 3.5));
    lbl.setAttribute('text-anchor', 'end');
    lbl.setAttribute('fill', '#6B7280');
    lbl.setAttribute('font-size', '10');
    lbl.textContent = formatWeight(tickVal);
    svg.appendChild(lbl);
  });

  // 7d moving average area + curve
  const maCoords = [];
  weightModel.points.forEach((p, idx) => {
    if (p.ma7 !== null) {
      maCoords.push({ x: Math.round(toX(idx) * 10) / 10, y: Math.round(toY(p.ma7) * 10) / 10 });
    }
  });
  if (maCoords.length >= 2) {
    const areaPts = [maCoords[0].x + ',' + (H - padB)]
      .concat(maCoords.map(c => c.x + ',' + c.y), [maCoords[maCoords.length - 1].x + ',' + (H - padB)])
      .join(' ');
    const area = document.createElementNS(svgNS, 'polygon');
    area.setAttribute('points', areaPts);
    area.setAttribute('fill', '#0F4C81');
    area.setAttribute('fill-opacity', '0.12');
    svg.appendChild(area);

    const poly = document.createElementNS(svgNS, 'polyline');
    poly.setAttribute('points', maCoords.map(c => c.x + ',' + c.y).join(' '));
    poly.setAttribute('fill', 'none');
    poly.setAttribute('stroke', '#0F4C81');
    poly.setAttribute('stroke-width', '2.25');
    poly.setAttribute('stroke-linecap', 'round');
    poly.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(poly);
  }

  // Raw weight dots (plotted cleanly over guide lines)
  weightModel.points.forEach((p, idx) => {
    if (p.weight === null) return;
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', String(Math.round(toX(idx) * 10) / 10));
    dot.setAttribute('cy', String(Math.round(toY(p.weight) * 10) / 10));
    dot.setAttribute('r', '3');
    dot.setAttribute('fill', '#FFFFFF');
    dot.setAttribute('stroke', '#0F4C81');
    dot.setAttribute('stroke-width', '1.8');
    svg.appendChild(dot);
  });

  // First & last date labels on X axis
  if (count > 0) {
    const firstLbl = document.createElementNS(svgNS, 'text');
    firstLbl.setAttribute('x', String(padL));
    firstLbl.setAttribute('y', String(H - 5));
    firstLbl.setAttribute('fill', '#6B7280');
    firstLbl.setAttribute('font-size', '10');
    firstLbl.textContent = formatShortDate(weightModel.points[0].dateKey);
    svg.appendChild(firstLbl);

    if (count > 1) {
      const lastLbl = document.createElementNS(svgNS, 'text');
      lastLbl.setAttribute('x', String(W - padR));
      lastLbl.setAttribute('y', String(H - 5));
      lastLbl.setAttribute('text-anchor', 'end');
      lastLbl.setAttribute('fill', '#6B7280');
      lastLbl.setAttribute('font-size', '10');
      lastLbl.textContent = formatShortDate(weightModel.points[count - 1].dateKey);
      svg.appendChild(lastLbl);
    }
  }

  el.statsWeightChart.appendChild(svg);
  el.statsWeightCard.hidden = false;
}

function renderStatsStepsChart(rows, goalSteps) {
  if (!el.statsStepsCard || !el.statsStepsChart) return;
  el.statsStepsChart.textContent = '';
  const goalVal = Math.max(1, toFiniteOrNull(goalSteps) || 10000);
  const validSteps = rows.map(r => r.steps || 0);
  const maxS = Math.max(goalVal, validSteps.length > 0 ? Math.max.apply(null, validSteps) : 0);
  const posSteps = validSteps.filter(v => v > 0);
  const avgS = posSteps.length > 0 ? Math.round(posSteps.reduce((a, b) => a + b, 0) / posSteps.length) : null;
  el.statsStepsMeta.textContent = (avgS !== null ? 'Ø ' + formatNum(avgS) : '—') + ' · cieľ ' + formatNum(goalVal);

  if (rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'stats-empty-msg';
    empty.textContent = 'Zatiaľ bez dát krokov.';
    el.statsStepsChart.appendChild(empty);
    el.statsStepsCard.hidden = false;
    return;
  }

  const W = 310;
  const H = 112;
  const padL = 8;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = rows.length;
  const slotW = plotW / n;
  const barW = Math.max(4, Math.min(28, slotW - (n <= 14 ? 4 : 2)));
  const goalY = Math.round((padT + (1 - goalVal / maxS) * plotH) * 10) / 10;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', String(H));
  svg.setAttribute('class', 'stats-chart-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Trend krokov za zvolené obdobie');

  const base = document.createElementNS(svgNS, 'line');
  base.setAttribute('x1', String(padL));
  base.setAttribute('x2', String(W - padR));
  base.setAttribute('y1', String(H - padB));
  base.setAttribute('y2', String(H - padB));
  base.setAttribute('stroke', '#E5E7EB');
  base.setAttribute('stroke-width', '1');
  svg.appendChild(base);

  const gLine = document.createElementNS(svgNS, 'line');
  gLine.setAttribute('x1', String(padL));
  gLine.setAttribute('x2', String(W - padR));
  gLine.setAttribute('y1', String(goalY));
  gLine.setAttribute('y2', String(goalY));
  gLine.setAttribute('stroke', '#15803D');
  gLine.setAttribute('stroke-opacity', '0.55');
  gLine.setAttribute('stroke-width', '1.25');
  gLine.setAttribute('stroke-dasharray', '4 3');
  svg.appendChild(gLine);

  rows.forEach((r, idx) => {
    const val = Math.max(0, r.steps || 0);
    const barH = val > 0 ? Math.max(3, Math.round((val / maxS) * plotH * 10) / 10) : 0;
    const x = Math.round((padL + idx * slotW + (slotW - barW) / 2) * 10) / 10;
    if (barH > 0) {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(Math.round((H - padB - barH) * 10) / 10));
      rect.setAttribute('width', String(Math.round(barW * 10) / 10));
      rect.setAttribute('height', String(barH));
      rect.setAttribute('rx', n <= 14 ? '5' : '2');
      rect.setAttribute('fill', val >= goalVal ? '#15803D' : '#0F4C81');
      svg.appendChild(rect);
    }
  });

  const firstLbl = document.createElementNS(svgNS, 'text');
  firstLbl.setAttribute('x', String(padL));
  firstLbl.setAttribute('y', String(H - 5));
  firstLbl.setAttribute('fill', '#6B7280');
  firstLbl.setAttribute('font-size', '10');
  firstLbl.textContent = formatShortDate(rows[0].dateKey);
  svg.appendChild(firstLbl);

  if (n > 1) {
    const lastLbl = document.createElementNS(svgNS, 'text');
    lastLbl.setAttribute('x', String(W - padR));
    lastLbl.setAttribute('y', String(H - 5));
    lastLbl.setAttribute('text-anchor', 'end');
    lastLbl.setAttribute('fill', '#6B7280');
    lastLbl.setAttribute('font-size', '10');
    lastLbl.textContent = formatShortDate(rows[n - 1].dateKey);
    svg.appendChild(lastLbl);
  }

  el.statsStepsChart.appendChild(svg);
  el.statsStepsCard.hidden = false;
}

function renderStatsRecovery(stats) {
  if (!el.statsRecoveryCard || !el.statsRecoveryGrid) return;
  el.statsRecoveryGrid.textContent = '';

  const cells = [
    {
      label: 'Spánok',
      value: stats.avgSleepMin !== null ? minutesToSleep(stats.avgSleepMin) : '—',
      sub: stats.loggedSleepDays > 0 ? stats.loggedSleepDays + ' dní' : 'chýba'
    },
    {
      label: 'Pokojový tep',
      value: stats.avgRestingHr !== null ? stats.avgRestingHr + ' bpm' : '—',
      sub: stats.loggedHrDays > 0 ? stats.loggedHrDays + ' dní' : 'chýba'
    },
    {
      label: 'Obvod pupka',
      value: stats.latestNavelCm !== null ? formatWeight(stats.latestNavelCm) + ' cm' : '—',
      sub: stats.loggedNavelDays > 0 ? stats.loggedNavelDays + ' meraní' : 'chýba'
    }
  ];

  cells.forEach(c => {
    const box = document.createElement('div');
    box.className = 'stats-recovery-cell';

    const lbl = document.createElement('span');
    lbl.className = 'stats-recovery-label';
    lbl.textContent = c.label;

    const val = document.createElement('span');
    val.className = 'stats-recovery-val';
    val.textContent = c.value;

    const sub = document.createElement('span');
    sub.className = 'stats-recovery-sub';
    sub.textContent = c.sub;

    box.appendChild(lbl);
    box.appendChild(val);
    box.appendChild(sub);
    el.statsRecoveryGrid.appendChild(box);
  });

  el.statsRecoveryCard.hidden = false;
}

function renderStatsRecentDays(rows) {
  if (!el.statsRecentDaysCard || !el.statsRecentDaysList) return;
  el.statsRecentDaysList.textContent = '';
  el.statsRecentDaysMeta.textContent = rows.length + ' dní';

  if (rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'stats-empty-msg';
    empty.textContent = 'Žiadne denné záznamy.';
    el.statsRecentDaysList.appendChild(empty);
    el.statsRecentDaysCard.hidden = false;
    return;
  }

  const ordered = rows.slice().sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  ordered.forEach(r => {
    const rowEl = document.createElement('div');
    rowEl.className = 'stats-day-row';

    const dateEl = document.createElement('span');
    dateEl.className = 'stats-day-date';
    dateEl.textContent = formatShortDate(r.dateKey);

    const parts = [];
    parts.push(formatNum(r.steps || 0) + ' kr.');
    if (r.weight !== null) parts.push(formatWeight(r.weight) + ' kg');
    if (r.kcal !== null) parts.push(formatNum(r.kcal) + ' kcal');
    if (r.note) parts.push('pozn.');

    const metricsEl = document.createElement('span');
    metricsEl.className = 'stats-day-metrics';
    metricsEl.textContent = parts.join(' · ');

    rowEl.appendChild(dateEl);
    rowEl.appendChild(metricsEl);

    if (r.training) {
      const badge = document.createElement('span');
      badge.className = 'stats-day-badge';
      badge.textContent = r.workoutLabel ? r.workoutLabel : (r.activity || 'Tréning');
      rowEl.appendChild(badge);
    }

    el.statsRecentDaysList.appendChild(rowEl);
  });

  el.statsRecentDaysCard.hidden = false;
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
  const is7 = state.reportPeriodDays === 7;
  el.reportLoadBtn.hidden = is7;
  el.reportLoadBtn.disabled = state.reportLoading;
  el.reportLoadBtn.textContent = state.reportLoading ? 'Načítavam…' : 'Načítať report';
  el.reportMeta.classList.remove('is-error');

  if (state.reportLoading) {
    el.reportMeta.textContent = 'Generujem report za posledných ' + state.reportPeriodDays + ' dní…';
    return;
  }

  function hideStatsCards() {
    if (el.statsWeightCard) el.statsWeightCard.hidden = true;
    if (el.statsStepsCard) el.statsStepsCard.hidden = true;
    if (el.statsRecoveryCard) el.statsRecoveryCard.hidden = true;
    if (el.statsRecentDaysCard) el.statsRecentDaysCard.hidden = true;
  }

  // Offline-capable 7d view directly from steps_pwa_snapshot_v2 + steps_pwa_queue_v2
  if (is7) {
    const localRows = getLocal7DayRows();
    const localStats = buildStatsSummaryFromRows(localRows);
    const firstLbl = localRows.length > 0 ? formatShortDate(localRows[0].dateKey) : '';
    const lastLbl = localRows.length > 0 ? formatShortDate(localRows[localRows.length - 1].dateKey) : '';
    const metaParts = [];
    if (state.clientLabel) metaParts.push(state.clientLabel);
    if (firstLbl && lastLbl) metaParts.push(firstLbl + ' – ' + lastLbl);
    metaParts.push('7 dní · lokálne');
    el.reportMeta.textContent = metaParts.join(' · ');

    el.reportSummary.textContent = '';
    const wAvg = localStats.weightModel.latestAvgKg !== null ? localStats.weightModel.latestAvgKg : localStats.avgWeightKg;
    appendReportStatCard(
      el.reportSummary,
      '7d priemer váhy',
      wAvg !== null ? formatWeight(wAvg) + ' kg' : '—',
      localStats.weightModel.deltaKg !== null
        ? 'Delta ' + formatSignedDecimal(localStats.weightModel.deltaKg, 'kg')
        : (localStats.loggedWeightDays > 0 ? localStats.loggedWeightDays + '/7 dní' : 'Bez váhy'),
      ''
    );
    appendReportStatCard(
      el.reportSummary,
      'Priem. kroky',
      localStats.avgSteps !== null ? formatNum(localStats.avgSteps) : '—',
      state.goal ? 'Cieľ ' + formatNum(state.goal) : '',
      localStats.avgSteps !== null && localStats.avgSteps >= state.goal ? 'is-good' : ''
    );
    appendReportStatCard(
      el.reportSummary,
      'Tréningy',
      String(localStats.workoutsCount),
      state.plannedWorkoutsPerWeek ? 'Plán ' + state.plannedWorkoutsPerWeek + '/týž.' : 'za 7 dní',
      localStats.workoutsCount > 0 ? 'is-good' : ''
    );
    appendReportStatCard(
      el.reportSummary,
      'Priem. kalórie',
      localStats.avgKcal !== null ? formatNum(localStats.avgKcal) + ' kcal' : '—',
      localStats.loggedKcalDays + '/7 zapísaných dní',
      ''
    );
    el.reportSummary.hidden = false;

    renderStatsWeightChart(localStats.weightModel);
    renderStatsStepsChart(localRows, state.goal);
    renderStatsRecovery(localStats);
    renderStatsRecentDays(localRows);
    el.reportNote.hidden = true;
    el.reportActions.hidden = true;
    return;
  }

  const data = state.reportData;
  if (!data || !data.summary || (data.periodDays && data.periodDays !== state.reportPeriodDays)) {
    el.reportSummary.hidden = true;
    el.reportSummary.textContent = '';
    hideStatsCards();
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

  const hasDailyRows = Array.isArray(data.dailyRows) && data.dailyRows.length > 0;
  const rowStats = hasDailyRows ? buildStatsSummaryFromRows(data.dailyRows) : null;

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

  const avgSteps = toFiniteOrNull(s.avgSteps);
  appendReportStatCard(
    el.reportSummary,
    'Priem. kroky',
    avgSteps !== null ? formatNum(avgSteps) : '—',
    state.goal ? 'Cieľ ' + formatNum(state.goal) : '',
    avgSteps !== null && avgSteps >= state.goal ? 'is-good' : ''
  );

  const profile = normalizeActivityProfile(s.activityProfile || state.activityProfile);
  if (profile === 'gym') {
    const sSessions = toFiniteOrNull(s.strengthSessionsCount);
    const wSets = toFiniteOrNull(s.workingSetsCount);
    const plannedWk = toFiniteOrNull(s.plannedWorkoutsPerWeek);
    appendReportStatCard(
      el.reportSummary,
      'Silový tréning',
      sSessions !== null ? sSessions + '×' : (rowStats ? rowStats.workoutsCount + '×' : '—'),
      (wSets !== null ? wSets + ' prac. sérií' : '') + (plannedWk !== null ? (wSets !== null ? ' · ' : '') + 'plán ' + plannedWk + '/týž.' : ''),
      sSessions !== null && sSessions > 0 ? 'is-good' : ''
    );
  } else {
    const actMin = toFiniteOrNull(s.activityTotalMin);
    const actSess = toFiniteOrNull(s.activitySessionsCount);
    appendReportStatCard(
      el.reportSummary,
      'Pohyb',
      actMin !== null ? formatNum(actMin) + ' min' : (actSess !== null ? actSess + '×' : (rowStats ? rowStats.workoutsCount + '×' : '—')),
      actSess !== null ? actSess + ' aktivít' : '',
      actMin !== null && actMin > 0 ? 'is-good' : ''
    );
  }

  const avgKcal = toFiniteOrNull(s.avgKcal);
  const kcalDays = toFiniteOrNull(s.loggedKcalDays);
  appendReportStatCard(
    el.reportSummary,
    'Priem. kalórie',
    avgKcal !== null ? formatNum(avgKcal) + ' kcal' : '—',
    (kcalDays !== null ? kcalDays : (rowStats ? rowStats.loggedKcalDays : 0)) + '/' + (data.periodDays || state.reportPeriodDays) + ' zapísaných dní',
    ''
  );

  el.reportSummary.hidden = false;

  if (rowStats) {
    renderStatsWeightChart(rowStats.weightModel);
    renderStatsStepsChart(rowStats.rows, state.goal);
    renderStatsRecovery(rowStats);
    renderStatsRecentDays(rowStats.rows);
  } else {
    hideStatsCards();
  }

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
    } else if (tabParam === 'training' && isTrainingTabVisible()) {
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

// ---------------------------------------------------------------------------
// Návrhy vlastných potravín (externá databáza Potraviny cez FOOD_DB_SPREADSHEET_ID)
// Perzistované výhradne v steps_pwa_snapshot_v2.customFoods + steps_pwa_queue_v2
// ---------------------------------------------------------------------------
const ALLOWED_FOOD_UNITS = ['100g', '100ml', '1ks'];
const ALLOWED_ZERO_WASTE_RULES = ['cele_balenie', 'po_kusoch', 'gramaz_zo_zasob', 'zanedbatelne'];
const ALLOWED_FOOD_STATUSES = ['preferujem', 'ok', 'zaloha', 'nejem'];

function normalizeFoodKeyText(raw) {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).trim();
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

function parseOptionalFoodMacro(raw, min, max, isInt) {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  const s = typeof raw === 'string' ? raw.trim().replace(',', '.') : String(raw).trim();
  if (!s) return { ok: true, value: null };
  const n = Number(s);
  if (!isFinite(n) || n < min || n > max) return { ok: false, value: null };
  return { ok: true, value: isInt ? Math.round(n) : Math.round(n * 10) / 10 };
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
  const estKcal = proteinG * 4 + carbsG * 4 + fatG * 9;
  const diff = Math.abs(kcal - estKcal);
  const threshold = Math.max(20, estKcal * 0.15);
  if (diff > threshold) {
    return {
      warning: true,
      estKcal: Math.round(estKcal),
      diffKcal: Math.round(kcal - estKcal),
      message: 'Pozor: zadané kcal (' + kcal + ') sa líšia od súčtu makier (~' + Math.round(estKcal) + ' kcal). Skontroluj hodnoty — potravinu môžeš napriek tomu uložiť.'
    };
  }
  return { warning: false, estKcal: Math.round(estKcal), diffKcal: Math.round(kcal - estKcal), message: null };
}

function sanitizeCustomFoodsList(raw) {
  if (!Array.isArray(raw)) return [];
  const allowedLocal = ['local_pending', 'saved', 'duplicate', 'error'];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 200; i++) {
    const it = raw[i];
    if (!it || typeof it !== 'object') continue;
    const name = typeof it.name === 'string' ? it.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const rawUnit = typeof it.jednotka === 'string' ? it.jednotka.trim().toLowerCase() : '100g';
    const jednotka = ALLOWED_FOOD_UNITS.indexOf(rawUnit) !== -1 ? rawUnit : '100g';
    const rawZw = typeof it.zeroWastePravidlo === 'string' ? it.zeroWastePravidlo.trim().toLowerCase() : '';
    const zeroWastePravidlo = ALLOWED_ZERO_WASTE_RULES.indexOf(rawZw) !== -1 ? rawZw : '';
    const rawSt = typeof it.status === 'string' ? it.status.trim().toLowerCase() : 'local_pending';
    let status = 'local_pending';
    if (allowedLocal.indexOf(rawSt) !== -1) {
      status = rawSt;
    } else if (rawSt === 'approved' || rawSt === 'pending' || rawSt === 'rejected') {
      status = 'saved';
    }
    const rawSrv = typeof it.serverStatus === 'string' ? it.serverStatus.trim().toLowerCase() : '';
    const serverStatus = ALLOWED_FOOD_STATUSES.indexOf(rawSrv) !== -1 ? rawSrv : null;
    const kcalRes = parseOptionalFoodMacro(it.kcal, 0, 2000, true);
    const proteinRes = parseOptionalFoodMacro(it.proteinG, 0, 200, false);
    const carbsRes = parseOptionalFoodMacro(it.carbsG, 0, 200, false);
    const fatRes = parseOptionalFoodMacro(it.fatG, 0, 200, false);
    const packRes = parseOptionalFoodMacro(it.velkostBalenia, 0.1, 10000, false);
    out.push({
      clientOpId: typeof it.clientOpId === 'string' ? it.clientOpId.trim().slice(0, 64) : null,
      foodId: typeof it.foodId === 'string' && it.foodId.trim() ? it.foodId.trim().slice(0, 64) : null,
      name: name,
      jednotka: jednotka,
      rola: typeof it.rola === 'string' ? it.rola.trim().slice(0, 60) : '',
      zeroWastePravidlo: zeroWastePravidlo,
      obchod: typeof it.obchod === 'string' ? it.obchod.trim().slice(0, 60) : '',
      kcal: kcalRes.ok ? kcalRes.value : null,
      proteinG: proteinRes.ok ? proteinRes.value : null,
      carbsG: carbsRes.ok ? carbsRes.value : null,
      fatG: fatRes.ok ? fatRes.value : null,
      velkostBalenia: packRes.ok ? packRes.value : null,
      status: status,
      serverStatus: serverStatus,
      errorMessage: typeof it.errorMessage === 'string' && it.errorMessage.trim() ? it.errorMessage.trim().slice(0, 200) : null,
      createdAt: Number(it.createdAt) || 0,
      updatedAt: Number(it.updatedAt) || 0
    });
  }
  return out;
}

function validateCustomFoodInput(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Neplatný formulár potraviny.', food: null };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: 'Zadaj názov potraviny (2–80 znakov).', food: null };
  }
  const jednotka = typeof raw.jednotka === 'string' ? raw.jednotka.trim().toLowerCase() : '';
  if (ALLOWED_FOOD_UNITS.indexOf(jednotka) === -1) {
    return { ok: false, error: 'Vyber jednotku: 100g, 100ml alebo 1ks.', food: null };
  }
  const rola = typeof raw.rola === 'string' ? raw.rola.trim().slice(0, 60) : '';
  const obchod = typeof raw.obchod === 'string' ? raw.obchod.trim().slice(0, 60) : '';
  const rawZw = typeof raw.zeroWastePravidlo === 'string' ? raw.zeroWastePravidlo.trim().toLowerCase() : '';
  if (rawZw && ALLOWED_ZERO_WASTE_RULES.indexOf(rawZw) === -1) {
    return { ok: false, error: 'Neplatné zero-waste pravidlo.', food: null };
  }
  const rawStatus = typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
  if (rawStatus && ALLOWED_FOOD_STATUSES.indexOf(rawStatus) === -1) {
    return { ok: false, error: 'Neplatná preferencia potraviny.', food: null };
  }

  const kcalRes = parseOptionalFoodMacro(raw.kcal, 0, 2000, true);
  if (!kcalRes.ok) return { ok: false, error: 'Kcal musí byť číslo 0–2000 (alebo prázdne).', food: null };
  const proteinRes = parseOptionalFoodMacro(raw.proteinG, 0, 200, false);
  if (!proteinRes.ok) return { ok: false, error: 'Bielkoviny musia byť číslo 0–200 g.', food: null };
  const carbsRes = parseOptionalFoodMacro(raw.carbsG, 0, 200, false);
  if (!carbsRes.ok) return { ok: false, error: 'Sacharidy musia byť číslo 0–200 g.', food: null };
  const fatRes = parseOptionalFoodMacro(raw.fatG, 0, 200, false);
  if (!fatRes.ok) return { ok: false, error: 'Tuky musia byť číslo 0–200 g.', food: null };
  const packRes = parseOptionalFoodMacro(raw.velkostBalenia, 0.1, 10000, false);
  if (!packRes.ok) return { ok: false, error: 'Veľkosť balenia musí byť číslo 0,1–10 000.', food: null };

  return {
    ok: true,
    error: null,
    food: {
      name: name,
      jednotka: jednotka,
      status: rawStatus,
      rola: rola,
      zeroWastePravidlo: rawZw,
      obchod: obchod,
      kcal: kcalRes.value,
      proteinG: proteinRes.value,
      carbsG: carbsRes.value,
      fatG: fatRes.value,
      velkostBalenia: packRes.value
    }
  };
}

function filterCustomFoodsList(list, query) {
  const items = Array.isArray(list) ? list : [];
  const q = normalizeFoodKeyText(query);
  if (!q) return items;
  return items.filter(it => {
    if (!it) return false;
    const hay = normalizeFoodKeyText([
      it.name || '',
      it.jednotka || '',
      it.obchod || '',
      it.rola || '',
      it.serverStatus || ''
    ].join(' '));
    return hay.indexOf(q) !== -1;
  });
}

function mapServerFoodStatusToLocal() {
  return 'saved';
}

function reconcileCustomFoods(localList, event, pendingQueueOpIds) {
  const list = Array.isArray(localList) ? localList.map(item => Object.assign({}, item)) : [];
  const pendingSet = pendingQueueOpIds instanceof Set
    ? pendingQueueOpIds
    : new Set(Array.isArray(pendingQueueOpIds) ? pendingQueueOpIds : []);
  const now = Date.now();
  if (!event || typeof event !== 'object') return list;

  function normPref(val) {
    const s = typeof val === 'string' ? val.trim().toLowerCase() : '';
    return ALLOWED_FOOD_STATUSES.indexOf(s) !== -1 ? s : null;
  }

  if (event.type === 'submit_result') {
    const opId = event.opId || '';
    const res = event.res && typeof event.res === 'object' ? event.res : {};
    const serverFood = res.food && typeof res.food === 'object' ? res.food : null;
    const eventStatus = typeof res.status === 'string' ? res.status.trim().toLowerCase() : 'saved';
    const targetDupKey = serverFood ? buildFoodDuplicateKey(serverFood.name, serverFood.jednotka) : '';
    let matched = false;

    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const byOp = opId && it.clientOpId === opId;
      const byKey = !opId && targetDupKey && buildFoodDuplicateKey(it.name, it.jednotka) === targetDupKey;
      if (byOp || byKey) {
        matched = true;
        if (serverFood && serverFood.foodId) it.foodId = String(serverFood.foodId);
        if (serverFood && serverFood.velkostBalenia !== undefined && serverFood.velkostBalenia !== null) {
          it.velkostBalenia = serverFood.velkostBalenia;
        }
        if (eventStatus === 'duplicate') {
          it.status = 'duplicate';
          it.serverStatus = serverFood ? normPref(serverFood.status) : null;
        } else {
          it.status = 'saved';
          it.serverStatus = (serverFood && normPref(serverFood.status)) || normPref(it.serverStatus);
        }
        it.errorMessage = null;
        it.updatedAt = now;
        break;
      }
    }

    if (!matched && serverFood && serverFood.name) {
      list.unshift({
        clientOpId: opId || null,
        foodId: serverFood.foodId ? String(serverFood.foodId) : null,
        name: String(serverFood.name),
        jednotka: String(serverFood.jednotka || '100g'),
        rola: String(serverFood.rola || ''),
        zeroWastePravidlo: String(serverFood.zeroWastePravidlo || ''),
        obchod: String(serverFood.obchod || ''),
        kcal: serverFood.kcal !== undefined ? serverFood.kcal : null,
        proteinG: serverFood.proteinG !== undefined ? serverFood.proteinG : null,
        carbsG: serverFood.carbsG !== undefined ? serverFood.carbsG : null,
        fatG: serverFood.fatG !== undefined ? serverFood.fatG : null,
        velkostBalenia: serverFood.velkostBalenia !== undefined ? serverFood.velkostBalenia : null,
        status: eventStatus === 'duplicate' ? 'duplicate' : 'saved',
        serverStatus: normPref(serverFood.status),
        errorMessage: null,
        createdAt: now,
        updatedAt: now
      });
    }
    return list;
  }

  if (event.type === 'update_result') {
    const opId = event.opId || '';
    const res = event.res && typeof event.res === 'object' ? event.res : {};
    const serverFood = res.food && typeof res.food === 'object' ? res.food : null;
    const targetFoodId = serverFood && serverFood.foodId ? String(serverFood.foodId) : (event.foodId ? String(event.foodId) : '');
    const matchKey = buildFoodDuplicateKey(
      event.matchName || (serverFood && serverFood.name) || '',
      event.matchUnit || (serverFood && serverFood.jednotka) || ''
    );
    let matched = false;

    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const byOp = opId && it.clientOpId === opId;
      const byId = targetFoodId && it.foodId && String(it.foodId) === targetFoodId;
      const byKey = matchKey !== '|' && buildFoodDuplicateKey(it.name, it.jednotka) === matchKey;
      if (byOp || byId || byKey) {
        matched = true;
        if (serverFood) {
          if (serverFood.foodId) it.foodId = String(serverFood.foodId);
          if (serverFood.name !== undefined) it.name = String(serverFood.name);
          if (serverFood.jednotka !== undefined) it.jednotka = String(serverFood.jednotka);
          if (serverFood.rola !== undefined) it.rola = String(serverFood.rola || '');
          if (serverFood.zeroWastePravidlo !== undefined) it.zeroWastePravidlo = String(serverFood.zeroWastePravidlo || '');
          if (serverFood.obchod !== undefined) it.obchod = String(serverFood.obchod || '');
          if (serverFood.kcal !== undefined) it.kcal = serverFood.kcal;
          if (serverFood.proteinG !== undefined) it.proteinG = serverFood.proteinG;
          if (serverFood.carbsG !== undefined) it.carbsG = serverFood.carbsG;
          if (serverFood.fatG !== undefined) it.fatG = serverFood.fatG;
          if (serverFood.velkostBalenia !== undefined) it.velkostBalenia = serverFood.velkostBalenia;
          it.serverStatus = normPref(serverFood.status);
        }
        it.status = 'saved';
        it.errorMessage = null;
        it.updatedAt = now;
        break;
      }
    }

    if (!matched && serverFood && serverFood.name) {
      list.unshift({
        clientOpId: opId || null,
        foodId: serverFood.foodId ? String(serverFood.foodId) : null,
        name: String(serverFood.name),
        jednotka: String(serverFood.jednotka || '100g'),
        rola: String(serverFood.rola || ''),
        zeroWastePravidlo: String(serverFood.zeroWastePravidlo || ''),
        obchod: String(serverFood.obchod || ''),
        kcal: serverFood.kcal !== undefined ? serverFood.kcal : null,
        proteinG: serverFood.proteinG !== undefined ? serverFood.proteinG : null,
        carbsG: serverFood.carbsG !== undefined ? serverFood.carbsG : null,
        fatG: serverFood.fatG !== undefined ? serverFood.fatG : null,
        velkostBalenia: serverFood.velkostBalenia !== undefined ? serverFood.velkostBalenia : null,
        status: 'saved',
        serverStatus: normPref(serverFood.status),
        errorMessage: null,
        createdAt: now,
        updatedAt: now
      });
    }
    return sanitizeCustomFoodsList(list);
  }

  if (event.type === 'submit_error') {
    const opId = event.opId || '';
    for (let i = 0; i < list.length; i++) {
      if (opId && list[i].clientOpId === opId) {
        list[i].status = 'error';
        list[i].errorMessage = String(event.message || 'Odoslanie zlyhalo.').slice(0, 200);
        list[i].updatedAt = now;
        break;
      }
    }
    return list;
  }

  if (event.type === 'server_list') {
    const serverFoods = Array.isArray(event.foods) ? event.foods : [];
    const byId = new Map();
    const byKey = new Map();
    serverFoods.forEach(sf => {
      if (!sf || typeof sf !== 'object') return;
      if (sf.foodId) byId.set(String(sf.foodId), sf);
      if (sf.name && sf.jednotka) byKey.set(buildFoodDuplicateKey(sf.name, sf.jednotka), sf);
    });

    const seenKeys = new Set();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (it.status === 'local_pending' && it.clientOpId && pendingSet.has(it.clientOpId)) {
        // Nikdy nezahoď ani neprepíš lokálnu položku, ktorá ešte čaká v offline fronte
        seenKeys.add(buildFoodDuplicateKey(it.name, it.jednotka));
        continue;
      }
      const key = buildFoodDuplicateKey(it.name, it.jednotka);
      const match = (it.foodId && byId.get(it.foodId)) || byKey.get(key) || null;
      if (match) {
        if (match.foodId) it.foodId = String(match.foodId);
        it.serverStatus = normPref(match.status);
        it.status = 'saved';
        if (match.kcal !== undefined && match.kcal !== null) it.kcal = match.kcal;
        if (match.proteinG !== undefined && match.proteinG !== null) it.proteinG = match.proteinG;
        if (match.carbsG !== undefined && match.carbsG !== null) it.carbsG = match.carbsG;
        if (match.fatG !== undefined && match.fatG !== null) it.fatG = match.fatG;
        if (match.velkostBalenia !== undefined && match.velkostBalenia !== null) it.velkostBalenia = match.velkostBalenia;
        it.errorMessage = null;
        it.updatedAt = now;
        seenKeys.add(key);
      }
    }

    serverFoods.forEach(sf => {
      if (!sf || !sf.name) return;
      const k = buildFoodDuplicateKey(sf.name, sf.jednotka);
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      list.push({
        clientOpId: null,
        foodId: sf.foodId ? String(sf.foodId) : null,
        name: String(sf.name),
        jednotka: String(sf.jednotka || '100g'),
        rola: String(sf.rola || ''),
        zeroWastePravidlo: String(sf.zeroWastePravidlo || ''),
        obchod: String(sf.obchod || ''),
        kcal: sf.kcal !== undefined ? sf.kcal : null,
        proteinG: sf.proteinG !== undefined ? sf.proteinG : null,
        carbsG: sf.carbsG !== undefined ? sf.carbsG : null,
        fatG: sf.fatG !== undefined ? sf.fatG : null,
        velkostBalenia: sf.velkostBalenia !== undefined ? sf.velkostBalenia : null,
        status: 'saved',
        serverStatus: normPref(sf.status),
        errorMessage: null,
        createdAt: now,
        updatedAt: now
      });
    });

    return sanitizeCustomFoodsList(list);
  }

  return list;
}

function getPendingFoodOpIds() {
  const ids = new Set();
  (state.queue || []).forEach(op => {
    if (op && (op.action === 'submitFood' || op.action === 'updateFood') && op.opId) {
      ids.add(op.opId);
    }
  });
  return ids;
}

function setFoodFormStatus(kind, text) {
  if (!el.foodFormStatus) return;
  if (!text) {
    el.foodFormStatus.hidden = true;
    el.foodFormStatus.textContent = '';
    el.foodFormStatus.className = 'food-form-status';
    return;
  }
  el.foodFormStatus.hidden = false;
  el.foodFormStatus.textContent = text;
  el.foodFormStatus.className = 'food-form-status' + (kind ? ' is-' + kind : '');
}

function updateFoodMacroWarning() {
  if (!el.foodMacroWarning) return;
  const kcalRes = parseOptionalFoodMacro(el.foodKcalInput ? el.foodKcalInput.value : '', 0, 2000, true);
  const proteinRes = parseOptionalFoodMacro(el.foodProteinInput ? el.foodProteinInput.value : '', 0, 200, false);
  const carbsRes = parseOptionalFoodMacro(el.foodCarbsInput ? el.foodCarbsInput.value : '', 0, 200, false);
  const fatRes = parseOptionalFoodMacro(el.foodFatInput ? el.foodFatInput.value : '', 0, 200, false);
  if (!kcalRes.ok || !proteinRes.ok || !carbsRes.ok || !fatRes.ok) {
    el.foodMacroWarning.hidden = true;
    el.foodMacroWarning.textContent = '';
    return;
  }
  const check = computeFoodMacroWarning(kcalRes.value, proteinRes.value, carbsRes.value, fatRes.value);
  if (check.warning && check.message) {
    el.foodMacroWarning.textContent = check.message;
    el.foodMacroWarning.hidden = false;
  } else {
    el.foodMacroWarning.textContent = '';
    el.foodMacroWarning.hidden = true;
  }
}

function renderFoodPendingBadge() {
  if (!el.dayFoodPendingMeta) return;
  const count = (state.customFoods || []).filter(it => it && it.status === 'local_pending').length;
  el.dayFoodPendingMeta.hidden = count === 0;
  el.dayFoodPendingMeta.textContent = String(count);
}

function formatFoodStatusLabel(item) {
  const st = item && item.status ? item.status : 'local_pending';
  if (st === 'local_pending') return { text: 'Čaká na odoslanie', cls: 'is-local-pending' };
  if (st === 'saved') {
    return { text: item.serverStatus ? ('Uložené · ' + item.serverStatus) : 'Uložené', cls: 'is-approved' };
  }
  if (st === 'duplicate') {
    const srv = item.serverStatus ? ' (' + item.serverStatus + ')' : '';
    return { text: 'Už v databáze' + srv, cls: 'is-duplicate' };
  }
  return { text: 'Chyba', cls: 'is-error' };
}

function enterFoodEditMode(item) {
  if (!item || !el.foodSubmitForm) return;
  state.editingFoodTarget = {
    foodId: item.foodId || '',
    matchName: item.name || '',
    matchUnit: item.jednotka || '100g'
  };
  if (el.foodModalTitle) el.foodModalTitle.textContent = 'Upraviť potravinu';
  if (el.foodEditBanner) el.foodEditBanner.hidden = false;
  if (el.foodEditBannerText) el.foodEditBannerText.textContent = 'Upravuješ: ' + (item.name || '');
  if (el.foodSubmitBtn) el.foodSubmitBtn.textContent = 'Uložiť zmeny';

  if (el.foodNameInput) el.foodNameInput.value = item.name || '';
  if (el.foodUnitSelect) el.foodUnitSelect.value = item.jednotka || '100g';
  if (el.foodKcalInput) el.foodKcalInput.value = item.kcal !== null && item.kcal !== undefined ? String(item.kcal) : '';
  if (el.foodProteinInput) el.foodProteinInput.value = item.proteinG !== null && item.proteinG !== undefined ? String(item.proteinG).replace('.', ',') : '';
  if (el.foodCarbsInput) el.foodCarbsInput.value = item.carbsG !== null && item.carbsG !== undefined ? String(item.carbsG).replace('.', ',') : '';
  if (el.foodFatInput) el.foodFatInput.value = item.fatG !== null && item.fatG !== undefined ? String(item.fatG).replace('.', ',') : '';
  if (el.foodPackSizeInput) el.foodPackSizeInput.value = item.velkostBalenia !== null && item.velkostBalenia !== undefined ? String(item.velkostBalenia).replace('.', ',') : '';
  if (el.foodStatusSelect) el.foodStatusSelect.value = item.serverStatus || '';
  if (el.foodRoleInput) el.foodRoleInput.value = item.rola || '';
  if (el.foodZeroWasteSelect) el.foodZeroWasteSelect.value = item.zeroWastePravidlo || '';
  if (el.foodShopInput) el.foodShopInput.value = item.obchod || '';
  if (el.foodExtraDetails && (item.rola || item.zeroWastePravidlo || item.obchod)) {
    el.foodExtraDetails.open = true;
  }

  setFoodFormStatus('', '');
  updateFoodMacroWarning();
  if (el.foodNameInput && typeof el.foodNameInput.focus === 'function') {
    el.foodNameInput.focus();
  }
}

function exitFoodEditMode(resetForm) {
  state.editingFoodTarget = null;
  if (el.foodModalTitle) el.foodModalTitle.textContent = 'Pridať potravinu';
  if (el.foodEditBanner) el.foodEditBanner.hidden = true;
  if (el.foodSubmitBtn) el.foodSubmitBtn.textContent = 'Uložiť potravinu';
  if (resetForm && el.foodSubmitForm) {
    el.foodSubmitForm.reset();
    if (el.foodUnitSelect) el.foodUnitSelect.value = '100g';
    if (el.foodStatusSelect) el.foodStatusSelect.value = '';
    if (el.foodExtraDetails) el.foodExtraDetails.open = false;
  }
  if (el.foodMacroWarning) {
    el.foodMacroWarning.hidden = true;
    el.foodMacroWarning.textContent = '';
  }
}

function renderFoodModal() {
  if (!el.foodPendingList) return;
  el.foodPendingList.textContent = '';
  if (el.foodRefreshBtn) {
    el.foodRefreshBtn.disabled = Boolean(state.foodsLoading);
    el.foodRefreshBtn.textContent = state.foodsLoading ? 'Načítavam…' : 'Obnoviť stav';
  }
  const allList = Array.isArray(state.customFoods) ? state.customFoods : [];
  if (allList.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'food-pending-empty';
    empty.textContent = 'Zatiaľ žiadne pridané potraviny.';
    el.foodPendingList.appendChild(empty);
    return;
  }

  const list = filterCustomFoodsList(allList, state.foodSearchQuery);
  if (list.length === 0) {
    const emptySearch = document.createElement('div');
    emptySearch.className = 'food-pending-empty';
    emptySearch.textContent = 'Žiadna potravina nezodpovedá hľadaniu.';
    el.foodPendingList.appendChild(emptySearch);
    return;
  }

  list.forEach(item => {
    const card = document.createElement('div');
    card.className = 'food-item-card';

    const top = document.createElement('div');
    top.className = 'food-item-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'food-item-name';
    nameEl.textContent = item.name;

    const badgeInfo = formatFoodStatusLabel(item);
    const badge = document.createElement('span');
    badge.className = 'food-status-badge' + (badgeInfo.cls ? ' ' + badgeInfo.cls : '');
    badge.textContent = badgeInfo.text;

    top.appendChild(nameEl);
    top.appendChild(badge);
    card.appendChild(top);

    const metaParts = [item.jednotka || '100g'];
    if (item.kcal !== null && item.kcal !== undefined) metaParts.push(item.kcal + ' kcal');
    if (item.proteinG !== null && item.proteinG !== undefined) metaParts.push('B ' + String(item.proteinG).replace('.', ',') + ' g');
    if (item.carbsG !== null && item.carbsG !== undefined) metaParts.push('S ' + String(item.carbsG).replace('.', ',') + ' g');
    if (item.fatG !== null && item.fatG !== undefined) metaParts.push('T ' + String(item.fatG).replace('.', ',') + ' g');
    if (item.velkostBalenia !== null && item.velkostBalenia !== undefined) metaParts.push('balenie ' + String(item.velkostBalenia).replace('.', ','));
    if (item.obchod) metaParts.push(item.obchod);
    const metaEl = document.createElement('div');
    metaEl.className = 'food-item-meta';
    metaEl.textContent = metaParts.join(' · ');
    card.appendChild(metaEl);

    if (item.status !== 'error' && (item.foodId || item.status === 'saved' || item.status === 'duplicate')) {
      const actions = document.createElement('div');
      actions.className = 'food-item-actions';

      const sel = document.createElement('select');
      sel.className = 'food-quick-status-select';
      sel.setAttribute('aria-label', 'Preferencia pre ' + item.name);
      [
        { value: '', label: '— preferencia —' },
        { value: 'preferujem', label: 'Preferujem' },
        { value: 'ok', label: 'OK' },
        { value: 'zaloha', label: 'Záloha' },
        { value: 'nejem', label: 'Nejem' }
      ].forEach(optDef => {
        const opt = document.createElement('option');
        opt.value = optDef.value;
        opt.textContent = optDef.label;
        sel.appendChild(opt);
      });
      sel.value = item.serverStatus || '';
      sel.addEventListener('change', () => {
        vibrate(6);
        enqueueFoodUpdateOp(
          { foodId: item.foodId || '', matchName: item.name, matchUnit: item.jednotka },
          { status: sel.value }
        );
        setFoodFormStatus(
          navigator.onLine ? 'ok' : 'warn',
          navigator.onLine
            ? 'Preferencia uložená a synchronizuje sa…'
            : 'Offline — zmena preferencie čaká na odoslanie.'
        );
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'food-item-edit-btn';
      editBtn.textContent = 'Upraviť';
      editBtn.addEventListener('click', () => {
        vibrate(6);
        enterFoodEditMode(item);
      });

      actions.appendChild(sel);
      actions.appendChild(editBtn);
      card.appendChild(actions);
    }

    if (item.status === 'error' && item.errorMessage) {
      const errEl = document.createElement('div');
      errEl.className = 'food-item-error';
      errEl.textContent = item.errorMessage;
      card.appendChild(errEl);

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'food-item-dismiss-btn';
      dismissBtn.textContent = 'Odstrániť';
      dismissBtn.addEventListener('click', () => {
        const realIdx = state.customFoods.indexOf(item);
        if (realIdx !== -1) state.customFoods.splice(realIdx, 1);
        saveSnapshot();
        renderFoodModal();
        renderFoodPendingBadge();
      });
      card.appendChild(dismissBtn);
    }

    el.foodPendingList.appendChild(card);
  });
}

function enqueueFoodOp(foodObj) {
  const opId = genOpId();
  const now = Date.now();
  const op = {
    opId: opId,
    createdAt: now,
    action: 'submitFood',
    dateKey: state.activeKey || state.todayKey || getLocalTodayKey(),
    food: Object.assign({}, foodObj)
  };
  state.queue.push(op);
  saveQueue();

  state.customFoods = sanitizeCustomFoodsList([
    Object.assign({}, foodObj, {
      clientOpId: opId,
      foodId: null,
      status: 'local_pending',
      serverStatus: foodObj && foodObj.status ? foodObj.status : null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now
    })
  ].concat(state.customFoods || []));
  saveSnapshot();
  state.retryAttempt = 0;

  renderFoodModal();
  renderFoodPendingBadge();
  flushQueue();
  return opId;
}

function enqueueFoodUpdateOp(target, patch) {
  const opId = genOpId();
  const now = Date.now();
  const foodId = target && target.foodId ? String(target.foodId) : '';
  const matchName = target && target.matchName ? String(target.matchName) : '';
  const matchUnit = target && target.matchUnit ? String(target.matchUnit) : '';
  const cleanPatch = Object.assign({}, patch);
  const op = {
    opId: opId,
    createdAt: now,
    action: 'updateFood',
    dateKey: state.activeKey || state.todayKey || getLocalTodayKey(),
    foodId: foodId,
    matchName: matchName,
    matchUnit: matchUnit,
    patch: cleanPatch
  };
  state.queue.push(op);
  saveQueue();

  const matchKey = buildFoodDuplicateKey(matchName, matchUnit);
  const nextList = (state.customFoods || []).map(item => {
    const it = Object.assign({}, item);
    const byId = foodId && it.foodId && String(it.foodId) === foodId;
    const byKey = !byId && matchKey !== '|' && buildFoodDuplicateKey(it.name, it.jednotka) === matchKey;
    if (byId || byKey) {
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'name')) it.name = cleanPatch.name;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'jednotka')) it.jednotka = cleanPatch.jednotka;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'rola')) it.rola = cleanPatch.rola;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'zeroWastePravidlo')) it.zeroWastePravidlo = cleanPatch.zeroWastePravidlo;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'obchod')) it.obchod = cleanPatch.obchod;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'kcal')) it.kcal = cleanPatch.kcal;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'proteinG')) it.proteinG = cleanPatch.proteinG;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'carbsG')) it.carbsG = cleanPatch.carbsG;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'fatG')) it.fatG = cleanPatch.fatG;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'velkostBalenia')) it.velkostBalenia = cleanPatch.velkostBalenia;
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'status')) {
        it.serverStatus = cleanPatch.status || null;
      }
      it.clientOpId = opId;
      it.status = 'local_pending';
      it.errorMessage = null;
      it.updatedAt = now;
    }
    return it;
  });
  state.customFoods = sanitizeCustomFoodsList(nextList);
  saveSnapshot();
  state.retryAttempt = 0;

  renderFoodModal();
  renderFoodPendingBadge();
  flushQueue();
  return opId;
}

function handleFoodUpdatedResult(opId, res) {
  state.customFoods = reconcileCustomFoods(
    state.customFoods,
    { type: 'update_result', opId: opId, res: res },
    getPendingFoodOpIds()
  );
  saveSnapshot();
  renderFoodPendingBadge();
  if (el.foodSubmitModalBackdrop && !el.foodSubmitModalBackdrop.hidden) {
    renderFoodModal();
    if (res && res.macroWarning && res.macroWarning.warning) {
      setFoodFormStatus('warn', 'Zmeny uložené do tabuľky Potraviny. ' + res.macroWarning.message);
    } else {
      setFoodFormStatus('ok', 'Zmeny potraviny boli uložené do tabuľky Potraviny.');
    }
  }
}

function handleFoodSubmittedResult(opId, res) {
  state.customFoods = reconcileCustomFoods(
    state.customFoods,
    { type: 'submit_result', opId: opId, res: res },
    getPendingFoodOpIds()
  );
  saveSnapshot();
  renderFoodPendingBadge();
  if (el.foodSubmitModalBackdrop && !el.foodSubmitModalBackdrop.hidden) {
    renderFoodModal();
    if (res && res.status === 'duplicate') {
      setFoodFormStatus('warn', 'Potravina už v databáze existuje (duplikát nevznikol).');
    } else if (res && res.macroWarning && res.macroWarning.warning) {
      setFoodFormStatus('warn', 'Potravina uložená do tabuľky Potraviny. ' + res.macroWarning.message);
    } else {
      setFoodFormStatus('ok', 'Potravina bola uložená do tabuľky Potraviny.');
    }
  }
}

function handleFoodSubmitError(opId, message) {
  state.customFoods = reconcileCustomFoods(
    state.customFoods,
    { type: 'submit_error', opId: opId, message: message },
    getPendingFoodOpIds()
  );
  saveSnapshot();
  renderFoodPendingBadge();
  if (el.foodSubmitModalBackdrop && !el.foodSubmitModalBackdrop.hidden) {
    renderFoodModal();
    setFoodFormStatus('error', message || 'Návrh sa nepodarilo odoslať.');
  }
}

async function refreshFoodsFromServer() {
  if (!state.config || state.foodsLoading) return;
  if (!navigator.onLine) {
    setFoodFormStatus('warn', 'Offline režim — zobrazujem lokálne návrhy.');
    return;
  }
  state.foodsLoading = true;
  renderFoodModal();
  try {
    const data = await apiCall(state.config, { action: 'getFoods' });
    state.foodsLoading = false;
    const foods = data && Array.isArray(data.foods) ? data.foods : [];
    state.customFoods = reconcileCustomFoods(
      state.customFoods,
      { type: 'server_list', foods: foods },
      getPendingFoodOpIds()
    );
    saveSnapshot();
    renderFoodPendingBadge();
    renderFoodModal();
  } catch (err) {
    state.foodsLoading = false;
    renderFoodModal();
    if (err instanceof AuthError) {
      closeFoodModal(false);
      showSetup('Neplatný alebo zmenený token. Prihlás sa znova.', false);
      return;
    }
    setFoodFormStatus('error', err && err.message ? err.message : 'Nepodarilo sa obnoviť stav potravín.');
  }
}

function openFoodModal() {
  if (!el.foodSubmitModalBackdrop) return;
  if (state.editorField) {
    closeSimpleEditor(false);
  }
  setFoodFormStatus('', '');
  updateFoodMacroWarning();
  el.foodSubmitModalBackdrop.hidden = false;
  renderFoodModal();
  pushHistoryOverlay('food');
  if (state.config && navigator.onLine) {
    refreshFoodsFromServer();
  }
}

function closeFoodModal(fromPopState) {
  if (!el.foodSubmitModalBackdrop || el.foodSubmitModalBackdrop.hidden) return;
  exitFoodEditMode(true);
  state.foodSearchQuery = '';
  if (el.foodSearchInput) el.foodSearchInput.value = '';
  el.foodSubmitModalBackdrop.hidden = true;
  if (fromPopState) {
    removeOverlayFromStack('food');
  } else {
    popHistoryOverlay('food');
  }
}

// ---------------------------------------------------------------------------
// Jednotný 3-krokový dotazník (úvodný onboarding + Nastavenia -> Upraviť profil)
// ---------------------------------------------------------------------------
function getOnboardingFieldSpecs() {
  return [
    { key: 'max_steps', input: el.onbMaxSteps, err: el.onbValMaxSteps, step: 1, label: 'Max krokov' },
    { key: 'goal_steps', input: el.onbGoalSteps, err: el.onbValGoalSteps, step: 1, label: 'Kroky / deň' },
    { key: 'goal_kcal', input: el.onbGoalKcal, err: el.onbValGoalKcal, step: 1, label: 'Kalórie' },
    { key: 'maintenance_kcal', input: el.onbMaintenanceKcal, err: el.onbValMaintenanceKcal, step: 1, label: 'Údržba kcal' },
    { key: 'goal_protein_g', input: el.onbGoalProtein, err: el.onbValGoalProtein, step: 1, label: 'Bielkoviny' },
    { key: 'protein_min_g', input: el.onbProteinMin, err: el.onbValProteinMin, step: 1, label: 'Bielkoviny min' },
    { key: 'protein_max_g', input: el.onbProteinMax, err: el.onbValProteinMax, step: 1, label: 'Bielkoviny max' },
    { key: 'start_weight_kg', input: el.onbStartWeight, err: el.onbValStartWeight, step: 1, label: 'Váha' },
    { key: 'target_weight_kg', input: el.onbTargetWeight, err: el.onbValTargetWeight, step: 1, label: 'Cieľová váha' },
    { key: 'height_cm', input: el.onbHeightCm, err: el.onbValHeightCm, step: 1, label: 'Výška' },
    { key: 'birth_year', input: el.onbBirthYear, err: el.onbValBirthYear, step: 1, label: 'Rok narodenia' },
    { key: 'restaurant_lunch_per_week', input: el.onbRestaurantLunchPerWeek, err: el.onbValRestaurantLunchPerWeek, step: 2, label: 'Obedy vonku / týždeň' },
    { key: 'adherence_min_days_14', input: el.onbAdherenceMinDays14, err: el.onbValAdherenceMinDays14, step: 2, label: 'Min. dní v režime / 14' },
    { key: 'planned_workouts_per_week', input: el.onbPlannedWorkouts, err: el.onbValPlannedWorkouts, step: 3, label: 'Tréningy / týždeň' },
    { key: 'report_folder_id', input: el.onbReportFolderId, err: el.onbValReportFolderId, step: 3, label: 'Drive Folder ID' },
    { key: 'report_email', input: el.onbReportEmail, err: el.onbValReportEmail, step: 3, label: 'E-mail pre reporty' }
  ];
}

function setOnboardingSyncStatus(kind, message) {
  if (!el.onboardingSyncStatus) return;
  if (!message) {
    el.onboardingSyncStatus.hidden = true;
    el.onboardingSyncStatus.textContent = '';
    el.onboardingSyncStatus.className = 'onb-sync-status';
    return;
  }
  el.onboardingSyncStatus.hidden = false;
  el.onboardingSyncStatus.textContent = message;
  el.onboardingSyncStatus.className = 'onb-sync-status' + (kind ? ' is-' + kind : '');
}

function validateOnboardingFieldsLive() {
  const specs = getOnboardingFieldSpecs();
  const errors = [];
  let effectiveStepCap = state.maxSteps;
  if (el.onbMaxSteps) {
    const maxCheck = validateOnboardingField('max_steps', el.onbMaxSteps.value, state.maxSteps);
    if (maxCheck.valid && maxCheck.value !== null) {
      effectiveStepCap = maxCheck.value;
    }
  }

  let parsedProteinMin = null;
  let parsedProteinMax = null;
  let proteinMaxSpec = null;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    if (!spec.input) continue;
    const res = validateOnboardingField(spec.key, spec.input.value, effectiveStepCap);
    spec.input.classList.toggle('is-invalid', !res.valid);
    if (spec.err) {
      spec.err.hidden = res.valid;
      spec.err.textContent = res.valid ? '' : res.message;
    }
    if (!res.valid) {
      errors.push({ spec: spec, message: res.message });
    } else if (spec.key === 'protein_min_g') {
      parsedProteinMin = res.value;
    } else if (spec.key === 'protein_max_g') {
      parsedProteinMax = res.value;
      proteinMaxSpec = spec;
    }
  }

  if (parsedProteinMin !== null && parsedProteinMax !== null && parsedProteinMin > parsedProteinMax && proteinMaxSpec) {
    const msg = 'Maximum bielkovín musí byť aspoň ' + parsedProteinMin + ' g.';
    if (proteinMaxSpec.input) proteinMaxSpec.input.classList.add('is-invalid');
    if (proteinMaxSpec.err) {
      proteinMaxSpec.err.hidden = false;
      proteinMaxSpec.err.textContent = msg;
    }
    errors.push({ spec: proteinMaxSpec, message: msg });
  }

  if (el.onboardingValidationSummary) {
    if (errors.length > 0) {
      el.onboardingValidationSummary.hidden = false;
      el.onboardingValidationSummary.textContent =
        'Skontroluj neplatnú hodnotu (' + errors[0].spec.label + '): ' + errors[0].message +
        ' Pole môžeš opraviť alebo nechať prázdne.';
    } else {
      el.onboardingValidationSummary.hidden = true;
      el.onboardingValidationSummary.textContent = '';
    }
  }
  return errors;
}

function createOnboardingDraftFromState() {
  return {
    client_label: state.clientLabel && state.clientLabel !== 'Klient' ? state.clientLabel : '',
    goal_type: normalizeEnum(state.goalType, ALLOWED_GOAL_TYPES, 'rekompozicia'),
    goal_steps: state.goals && toFiniteOrNull(state.goals.steps) !== null ? String(Math.round(state.goals.steps)) : (state.goal ? String(Math.round(state.goal)) : ''),
    max_steps: toFiniteOrNull(state.maxSteps) !== null ? String(Math.round(state.maxSteps)) : '',
    goal_kcal: state.goals && toFiniteOrNull(state.goals.kcal) !== null ? String(Math.round(state.goals.kcal)) : '',
    goal_protein_g: state.goals && toFiniteOrNull(state.goals.proteinG) !== null ? String(Math.round(state.goals.proteinG)) : '',
    protein_min_g: toFiniteOrNull(state.proteinMinG) !== null ? String(Math.round(state.proteinMinG)) : '',
    protein_max_g: toFiniteOrNull(state.proteinMaxG) !== null ? String(Math.round(state.proteinMaxG)) : '',
    maintenance_kcal: toFiniteOrNull(state.maintenanceKcal) !== null ? String(Math.round(state.maintenanceKcal)) : '',
    start_weight_kg: toFiniteOrNull(state.startWeightKg) !== null ? formatWeight(state.startWeightKg) : '',
    target_weight_kg: toFiniteOrNull(state.targetWeightKg) !== null ? formatWeight(state.targetWeightKg) : '',
    height_cm: toFiniteOrNull(state.heightCm) !== null ? String(Math.round(state.heightCm)) : '',
    birth_year: toFiniteOrNull(state.birthYear) !== null ? String(Math.round(state.birthYear)) : '',
    sex: normalizeSex(state.sex),
    enabled_modules: normalizeEnabledModules(state.enabledModules).slice(),
    moduleOrder: normalizeModuleOrder(state.moduleOrder).slice(),
    meal_structure: normalizeMealStructure(state.mealStructure),
    diet_mode: normalizeDietMode(state.dietMode),
    restaurant_lunch_mode: normalizeRestaurantLunchMode(state.restaurantLunchMode),
    restaurant_lunch_per_week: toFiniteOrNull(state.restaurantLunchPerWeek) !== null ? String(Math.round(state.restaurantLunchPerWeek)) : '',
    adherence_min_days_14: toFiniteOrNull(state.adherenceMinDays14) !== null ? String(Math.round(state.adherenceMinDays14)) : '11',
    whey_available: Boolean(state.wheyAvailable),
    activity_profile: normalizeActivityProfile(state.activityProfile),
    planned_workouts_per_week: toFiniteOrNull(state.plannedWorkoutsPerWeek) !== null ? String(Math.round(state.plannedWorkoutsPerWeek)) : '',
    training_split: state.trainingSplit || '',
    workout_labels: normalizeWorkoutLabels(state.workoutLabels).join(', '),
    coach_tone: normalizeEnum(state.coachTone, ALLOWED_COACH_TONES, 'kombinovany'),
    report_folder_id: state.reportFolderId || '',
    report_email: state.reportEmail || ''
  };
}

function populateOnboardingInputsFromDraft() {
  const d = state.onboardingDraft;
  if (!d) return;
  if (el.onbClientLabel) el.onbClientLabel.value = d.client_label || '';
  if (el.onbGoalSteps) el.onbGoalSteps.value = d.goal_steps || '';
  if (el.onbMaxSteps) el.onbMaxSteps.value = d.max_steps || '';
  if (el.onbGoalKcal) el.onbGoalKcal.value = d.goal_kcal || '';
  if (el.onbGoalProtein) el.onbGoalProtein.value = d.goal_protein_g || '';
  if (el.onbProteinMin) el.onbProteinMin.value = d.protein_min_g || '';
  if (el.onbProteinMax) el.onbProteinMax.value = d.protein_max_g || '';
  if (el.onbMaintenanceKcal) el.onbMaintenanceKcal.value = d.maintenance_kcal || '';
  if (el.onbStartWeight) el.onbStartWeight.value = d.start_weight_kg || '';
  if (el.onbTargetWeight) el.onbTargetWeight.value = d.target_weight_kg || '';
  if (el.onbHeightCm) el.onbHeightCm.value = d.height_cm || '';
  if (el.onbBirthYear) el.onbBirthYear.value = d.birth_year || '';
  if (el.onbRestaurantLunchPerWeek) el.onbRestaurantLunchPerWeek.value = d.restaurant_lunch_per_week || '';
  if (el.onbAdherenceMinDays14) el.onbAdherenceMinDays14.value = d.adherence_min_days_14 || '';
  if (el.onbWheyAvailable) el.onbWheyAvailable.checked = Boolean(d.whey_available);
  if (el.onbPlannedWorkouts) el.onbPlannedWorkouts.value = d.planned_workouts_per_week || '';
  if (el.onbTrainingSplit) el.onbTrainingSplit.value = d.training_split || '';
  if (el.onbWorkoutLabels) el.onbWorkoutLabels.value = d.workout_labels || '';
  if (el.onbReportFolderId) el.onbReportFolderId.value = d.report_folder_id || '';
  if (el.onbReportEmail) el.onbReportEmail.value = d.report_email || '';
}

function setOnboardingStep(step) {
  const nextStep = Math.max(1, Math.min(3, Number(step) || 1));
  state.onboardingStep = nextStep;
  renderOnboardingModal();
}

function renderOnboardingModal() {
  if (!el.onboardingModalBackdrop || !state.onboardingDraft) return;
  const d = state.onboardingDraft;
  const step = state.onboardingStep;
  const isFirstRun = state.onboardingMode === 'onboarding';

  if (el.onboardingModalTitle) {
    el.onboardingModalTitle.textContent = isFirstRun ? 'Úvodný dotazník' : 'Upraviť dotazník / profil';
  }
  if (el.onboardingModalSubtitle) {
    el.onboardingModalSubtitle.textContent = isFirstRun
      ? '3 krátke kroky · všetky polia sú voliteľné'
      : 'Predvyplnené podľa aktuálneho profilu · všetky polia sú voliteľné';
  }
  if (el.onboardingCloseBtn) {
    el.onboardingCloseBtn.textContent = isFirstRun ? 'Preskočiť' : 'Zavrieť';
    el.onboardingCloseBtn.disabled = state.onboardingSaving;
  }

  for (let i = 0; i < 3; i++) {
    const num = i + 1;
    const active = step === num;
    if (el.onboardingStepTabs[i]) {
      el.onboardingStepTabs[i].classList.toggle('active', active);
      el.onboardingStepTabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    if (el.onboardingStepPanels[i]) {
      el.onboardingStepPanels[i].hidden = !active;
    }
  }

  el.onbGoalTypeBtns.forEach(btn => {
    const active = btn.getAttribute('data-onb-goal-type') === d.goal_type;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  el.onbSexBtns.forEach(btn => {
    const active = (btn.getAttribute('data-onb-sex') || '') === normalizeSex(d.sex);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const currentMods = sanitizeEnabledModulesStrict(d.enabled_modules);
  const allIds = getAllModuleIds();
  if (el.onbPresetMinBtn) el.onbPresetMinBtn.classList.toggle('is-active', areModuleSetsEqual(currentMods, MIN_ENABLED_MODULES));
  if (el.onbPresetStandardBtn) el.onbPresetStandardBtn.classList.toggle('is-active', areModuleSetsEqual(currentMods, DEFAULT_ENABLED_MODULES));
  if (el.onbPresetAllBtn) el.onbPresetAllBtn.classList.toggle('is-active', areModuleSetsEqual(currentMods, allIds));

  const order = normalizeModuleOrder(d.moduleOrder);
  d.moduleOrder = order;
  if (el.onbModulesList) {
    const itemNodes = order
      .map(modId => el.onbModulesList.querySelector('[data-onb-track-module="' + modId + '"]'))
      .filter(Boolean);
    syncChildOrder(el.onbModulesList, itemNodes, null);
  }

  el.onbModuleToggleInputs.forEach(input => {
    const modId = input.getAttribute('data-onb-module-toggle');
    const checked = currentMods.indexOf(modId) !== -1;
    input.checked = checked;
    const item = input.closest('.modules-item');
    if (item) item.classList.toggle('is-enabled', checked);
  });

  el.onbModuleMoveBtns.forEach(btn => {
    const modId = btn.getAttribute('data-onb-module-move');
    const dir = parseInt(btn.getAttribute('data-onb-move-dir'), 10);
    const idx = order.indexOf(modId);
    btn.disabled = (dir < 0 && idx <= 0) || (dir > 0 && idx >= order.length - 1);
  });

  el.onbMealModeBtns.forEach(btn => {
    const active = btn.getAttribute('data-onb-meal-mode') === (d.meal_structure || d.meal_mode);
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  el.onbDietModeBtns.forEach(btn => {
    const active = btn.getAttribute('data-onb-diet-mode') === d.diet_mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  el.onbRestaurantLunchModeBtns.forEach(btn => {
    const active = btn.getAttribute('data-onb-restaurant-lunch-mode') === d.restaurant_lunch_mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  if (el.onbWheyAvailable) {
    el.onbWheyAvailable.checked = Boolean(d.whey_available);
  }

  el.onbActivityProfileBtns.forEach(btn => {
    const active = btn.getAttribute('data-onb-activity-profile') === d.activity_profile;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  el.onbCoachToneBtns.forEach(btn => {
    const active = btn.getAttribute('data-onb-coach-tone') === d.coach_tone;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  if (el.onboardingBackBtn) {
    el.onboardingBackBtn.hidden = step <= 1;
    el.onboardingBackBtn.disabled = state.onboardingSaving;
  }
  if (el.onboardingNextBtn) {
    el.onboardingNextBtn.hidden = step >= 3;
    el.onboardingNextBtn.disabled = state.onboardingSaving;
  }
  if (el.onboardingSaveBtn) {
    el.onboardingSaveBtn.disabled = state.onboardingSaving;
    if (state.onboardingSaving) {
      el.onboardingSaveBtn.textContent = 'Ukladám…';
    } else if (el.onboardingSyncStatus && el.onboardingSyncStatus.classList.contains('is-error')) {
      el.onboardingSaveBtn.textContent = 'Skúsiť znova';
    } else {
      el.onboardingSaveBtn.textContent = step === 3 ? 'Uložiť profil' : 'Uložiť';
    }
  }
}

function openOnboardingModal(mode) {
  if (!el.onboardingModalBackdrop) return;
  closeModulesModal(false);
  closeReportModal(false);
  closeSimpleEditor(false);
  closeModal(false);

  state.onboardingMode = mode === 'onboarding' ? 'onboarding' : 'settings';
  state.onboardingStep = 1;
  state.onboardingSaving = false;
  state.onboardingOpen = true;
  state.onboardingOpenedFromSetup = !el.setupView.hidden;
  state.onboardingDraft = createOnboardingDraftFromState();

  populateOnboardingInputsFromDraft();
  setOnboardingSyncStatus('', '');
  validateOnboardingFieldsLive();
  el.onboardingModalBackdrop.hidden = false;
  renderOnboardingModal();
  pushHistoryOverlay('onboarding');
}

function closeOnboardingModal(fromPopState) {
  if (!el.onboardingModalBackdrop || el.onboardingModalBackdrop.hidden) return;
  if (state.onboardingSaving) return;
  const wasOnboarding = state.onboardingMode === 'onboarding';
  state.onboardingOpen = false;
  el.onboardingModalBackdrop.hidden = true;
  setOnboardingSyncStatus('', '');

  if (wasOnboarding && !state.onboardingCompleted) {
    state.onboardingDismissed = true;
    saveSnapshot();
  }

  if (fromPopState) {
    removeOverlayFromStack('onboarding');
  } else {
    popHistoryOverlay('onboarding');
  }
}

function syncDraftInputsToStateDraft() {
  if (!state.onboardingDraft) return;
  if (el.onbClientLabel) state.onboardingDraft.client_label = el.onbClientLabel.value;
  if (el.onbGoalSteps) state.onboardingDraft.goal_steps = el.onbGoalSteps.value;
  if (el.onbMaxSteps) state.onboardingDraft.max_steps = el.onbMaxSteps.value;
  if (el.onbGoalKcal) state.onboardingDraft.goal_kcal = el.onbGoalKcal.value;
  if (el.onbGoalProtein) state.onboardingDraft.goal_protein_g = el.onbGoalProtein.value;
  if (el.onbProteinMin) state.onboardingDraft.protein_min_g = el.onbProteinMin.value;
  if (el.onbProteinMax) state.onboardingDraft.protein_max_g = el.onbProteinMax.value;
  if (el.onbMaintenanceKcal) state.onboardingDraft.maintenance_kcal = el.onbMaintenanceKcal.value;
  if (el.onbStartWeight) state.onboardingDraft.start_weight_kg = el.onbStartWeight.value;
  if (el.onbTargetWeight) state.onboardingDraft.target_weight_kg = el.onbTargetWeight.value;
  if (el.onbHeightCm) state.onboardingDraft.height_cm = el.onbHeightCm.value;
  if (el.onbBirthYear) state.onboardingDraft.birth_year = el.onbBirthYear.value;
  if (el.onbRestaurantLunchPerWeek) state.onboardingDraft.restaurant_lunch_per_week = el.onbRestaurantLunchPerWeek.value;
  if (el.onbAdherenceMinDays14) state.onboardingDraft.adherence_min_days_14 = el.onbAdherenceMinDays14.value;
  if (el.onbWheyAvailable) state.onboardingDraft.whey_available = Boolean(el.onbWheyAvailable.checked);
  if (el.onbPlannedWorkouts) state.onboardingDraft.planned_workouts_per_week = el.onbPlannedWorkouts.value;
  if (el.onbTrainingSplit) state.onboardingDraft.training_split = el.onbTrainingSplit.value;
  if (el.onbWorkoutLabels) state.onboardingDraft.workout_labels = el.onbWorkoutLabels.value;
  if (el.onbReportFolderId) state.onboardingDraft.report_folder_id = el.onbReportFolderId.value;
  if (el.onbReportEmail) state.onboardingDraft.report_email = el.onbReportEmail.value;
}

function applyOnboardingPatchLocally(safePatch) {
  const prevTrainingEnabled = isModuleEnabled('training');
  const prevProfile = normalizeActivityProfile(state.activityProfile);
  const prevSplit = state.trainingSplit;
  const prevLabelsKey = normalizeWorkoutLabels(state.workoutLabels).join(',');

  if (Object.prototype.hasOwnProperty.call(safePatch, 'client_label')) {
    state.clientLabel = safePatch.client_label;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'goal_type')) {
    state.goalType = safePatch.goal_type;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'start_weight_kg')) {
    state.startWeightKg = safePatch.start_weight_kg;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'target_weight_kg')) {
    state.targetWeightKg = safePatch.target_weight_kg;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'height_cm')) {
    state.heightCm = safePatch.height_cm;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'birth_year')) {
    state.birthYear = safePatch.birth_year;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'sex')) {
    state.sex = normalizeSex(safePatch.sex);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'max_steps') && safePatch.max_steps !== null) {
    state.maxSteps = safePatch.max_steps;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'goal_steps') && safePatch.goal_steps !== null) {
    state.goal = safePatch.goal_steps;
    state.goals.steps = safePatch.goal_steps;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'goal_kcal') && safePatch.goal_kcal !== null) {
    state.goals.kcal = safePatch.goal_kcal;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'maintenance_kcal')) {
    state.maintenanceKcal = safePatch.maintenance_kcal;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'goal_protein_g') && safePatch.goal_protein_g !== null) {
    state.goals.proteinG = safePatch.goal_protein_g;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'protein_min_g')) {
    state.proteinMinG = safePatch.protein_min_g;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'protein_max_g')) {
    state.proteinMaxG = safePatch.protein_max_g;
  }
  if (Array.isArray(safePatch.enabled_modules) && safePatch.enabled_modules.length > 0) {
    state.enabledModules = safePatch.enabled_modules.slice();
    state.hasUserModuleOverride = true;
    state.userEnabledModules = safePatch.enabled_modules.slice();
  }
  if (Array.isArray(safePatch.moduleOrder) && safePatch.moduleOrder.length > 0) {
    state.moduleOrder = normalizeModuleOrder(safePatch.moduleOrder);
  }
  const nextMealMode = Object.prototype.hasOwnProperty.call(safePatch, 'meal_structure')
    ? safePatch.meal_structure
    : (Object.prototype.hasOwnProperty.call(safePatch, 'meal_mode') ? safePatch.meal_mode : null);
  if (nextMealMode) {
    state.mealStructure = normalizeMealStructure(nextMealMode);
    state.hasUserMealStructureOverride = true;
    state.userMealStructure = state.mealStructure;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'diet_mode')) {
    state.dietMode = normalizeDietMode(safePatch.diet_mode);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'restaurant_lunch_mode')) {
    state.restaurantLunchMode = normalizeRestaurantLunchMode(safePatch.restaurant_lunch_mode);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'restaurant_lunch_per_week')) {
    state.restaurantLunchPerWeek = safePatch.restaurant_lunch_per_week;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'adherence_min_days_14') && safePatch.adherence_min_days_14 !== null) {
    state.adherenceMinDays14 = normalizeAdherenceMinDays14(safePatch.adherence_min_days_14);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'whey_available')) {
    state.wheyAvailable = Boolean(safePatch.whey_available);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'activity_profile')) {
    state.activityProfile = normalizeActivityProfile(safePatch.activity_profile);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'planned_workouts_per_week') && safePatch.planned_workouts_per_week !== null) {
    state.plannedWorkoutsPerWeek = normalizePlannedWorkouts(safePatch.planned_workouts_per_week);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'training_split')) {
    state.trainingSplit = safePatch.training_split || 'Full Body';
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'workout_labels') && safePatch.workout_labels) {
    state.workoutLabels = normalizeWorkoutLabels(safePatch.workout_labels);
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'coach_tone')) {
    state.coachTone = safePatch.coach_tone;
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'report_folder_id')) {
    state.reportFolderId = safePatch.report_folder_id || '';
  }
  if (Object.prototype.hasOwnProperty.call(safePatch, 'report_email')) {
    state.reportEmail = safePatch.report_email || '';
  }

  state.onboardingCompleted = true;
  state.onboardingDismissed = false;
  state.configPopulated = true;
  if (!state.activeKey) {
    rebuildDateWindow(state.todayKey);
  }
  saveSnapshot();
  render();

  const nextTrainingEnabled = isModuleEnabled('training');
  const nextProfile = normalizeActivityProfile(state.activityProfile);
  const nextLabelsKey = normalizeWorkoutLabels(state.workoutLabels).join(',');
  if (
    (prevTrainingEnabled !== nextTrainingEnabled || prevProfile !== nextProfile || prevSplit !== state.trainingSplit || prevLabelsKey !== nextLabelsKey) &&
    window.KrokyTraining &&
    typeof window.KrokyTraining.onProfileUpdated === 'function'
  ) {
    window.KrokyTraining.onProfileUpdated();
  }
}

function setConfigBackupStatus(kind, message) {
  if (!el.configBackupStatus) return;
  if (!message) {
    el.configBackupStatus.hidden = true;
    el.configBackupStatus.textContent = '';
    el.configBackupStatus.className = 'onb-sync-status';
    return;
  }
  el.configBackupStatus.hidden = false;
  el.configBackupStatus.textContent = message;
  el.configBackupStatus.className = 'onb-sync-status' + (kind ? ' is-' + kind : '');
}

function handleExportConfigJson() {
  const snapshot = buildConfigSnapshotExport(state);
  const jsonText = JSON.stringify(snapshot, null, 2);
  const datePart = (state.todayKey || getLocalTodayKey() || 'snapshot').replace(/[^0-9-]/g, '');
  const filename = 'kroky-config-' + datePart + '.json';
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  vibrate(8);
  setConfigBackupStatus('ok', 'Konfigurácia exportovaná do ' + filename + ' (bez URL, tokenu a histórie).');
  showToast('Konfigurácia exportovaná');
}

async function handleCopyConfigJson() {
  const snapshot = buildConfigSnapshotExport(state);
  const jsonText = JSON.stringify(snapshot, null, 2);
  vibrate(8);
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(jsonText);
      setConfigBackupStatus('ok', 'JSON konfigurácie skopírovaný do schránky (bez URL, tokenu a histórie).');
      showToast('JSON skopírovaný');
      return;
    }
  } catch (_) {}
  if (el.configImportTextarea) {
    const parentDetails = el.configImportTextarea.closest('details');
    if (parentDetails) parentDetails.open = true;
    el.configImportTextarea.value = jsonText;
    el.configImportTextarea.focus();
    el.configImportTextarea.select();
  }
  setConfigBackupStatus('ok', 'JSON vložený do poľa nižšie — skopíruj si ho ručne.');
  showToast('JSON pripravený na skopírovanie');
}

async function handleRestoreConfigSnapshot(rawJsonText) {
  const parsed = parseConfigSnapshotImport(rawJsonText, state.maxSteps);
  if (!parsed.ok) {
    setConfigBackupStatus('error', parsed.error || 'Nepodarilo sa obnoviť konfiguráciu.');
    showToast('Neplatný JSON konfigurácie');
    return;
  }

  const patch = parsed.patch;
  const count = parsed.appliedCount;
  applyOnboardingPatchLocally(patch);

  if (!state.config) {
    setConfigBackupStatus('ok', 'Obnovených ' + count + ' polí lokálne. Po pripojení tabuľky sa zosynchronizujú do Config.');
    showToast('Obnovených ' + count + ' polí lokálne');
    return;
  }

  if (!navigator.onLine) {
    setConfigBackupStatus('error', 'Obnovených ' + count + ' polí lokálne · sync do tabuľky zlyhal (offline).');
    setSync('Sync profilu zlyhal', 'error');
    showToast('Offline — profil obnovený len lokálne');
    return;
  }

  setConfigBackupStatus('saving', 'Obnovených ' + count + ' polí · synchronizujem do tabuľky…');
  setSync('Ukladám profil…', 'saving');

  try {
    const res = await apiCall(state.config, {
      action: 'setConfig',
      config: patch,
      opId: genOpId()
    });
    if (res && typeof res === 'object') {
      if (Object.prototype.hasOwnProperty.call(patch, 'enabled_modules') && Array.isArray(res.enabledModules) && res.enabledModules.length > 0) {
        state.serverEnabledModules = normalizeEnabledModules(res.enabledModules);
        state.enabledModules = state.serverEnabledModules.slice();
        state.hasUserModuleOverride = false;
        state.userEnabledModules = null;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'meal_structure') && typeof res.mealStructure === 'string') {
        state.serverMealStructure = normalizeMealStructure(res.mealStructure);
        state.mealStructure = state.serverMealStructure;
        state.hasUserMealStructureOverride = false;
        state.userMealStructure = null;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'moduleOrder') && Array.isArray(res.moduleOrder) && res.moduleOrder.length > 0) {
        state.moduleOrder = normalizeModuleOrder(res.moduleOrder);
      }
      state.configPopulated = true;
      saveSnapshot();
      render();
      if (window.KrokyTraining && typeof window.KrokyTraining.onProfileUpdated === 'function') {
        window.KrokyTraining.onProfileUpdated();
      }
    }
    setSync('Uložené', 'ok');
    setConfigBackupStatus('ok', 'Obnovených ' + count + ' polí · uložené do tabuľky Config.');
    showToast('Konfigurácia obnovená (' + count + ' polí)');
  } catch (err) {
    const reason = err instanceof AuthError
      ? 'Neplatný alebo zamietnutý token.'
      : (err && err.code === 'UNKNOWN_ACTION'
        ? 'Apps Script na serveri nepozná akciu setConfig — nasaď novú verziu Code.gs.'
        : (err && err.message ? err.message : 'Chyba servera.'));
    setSync('Sync profilu zlyhal', 'error');
    setConfigBackupStatus('error', 'Obnovených ' + count + ' polí lokálne · sync do tabuľky zlyhal: ' + reason);
    showToast('Sync profilu zlyhal');
  }
}

async function saveOnboardingProfile() {
  if (state.onboardingSaving || !state.onboardingDraft) return;
  syncDraftInputsToStateDraft();

  const errors = validateOnboardingFieldsLive();
  if (errors.length > 0) {
    const first = errors[0].spec;
    setOnboardingStep(first.step);
    if (first.input) {
      const parentDetails = typeof first.input.closest === 'function' ? first.input.closest('details') : null;
      if (parentDetails) parentDetails.open = true;
      if (typeof first.input.focus === 'function') {
        first.input.focus();
      }
    }
    return;
  }

  const safePatch = buildSafeSetConfigPatch(state.onboardingDraft, state.maxSteps);
  applyOnboardingPatchLocally(safePatch);

  if (!state.config) {
    setOnboardingSyncStatus('ok', 'Profil uložený v zariadení. Po pripojení tabuľky ho môžeš kedykoľvek zosynchronizovať.');
    showToast('Profil uložený lokálne');
    closeOnboardingModal(false);
    return;
  }

  if (!navigator.onLine) {
    setOnboardingSyncStatus('error', 'Profil je uložený v zariadení, ale synchronizácia do tabuľky zlyhala (offline). Skús znova, keď budeš online.');
    setSync('Sync profilu zlyhal', 'error');
    showToast('Offline — profil nebol odoslaný do tabuľky');
    render();
    renderOnboardingModal();
    return;
  }

  state.onboardingSaving = true;
  setOnboardingSyncStatus('saving', 'Ukladám profil do tabuľky…');
  setSync('Ukladám profil…', 'saving');
  renderOnboardingModal();

  try {
    const res = await apiCall(state.config, {
      action: 'setConfig',
      config: safePatch,
      opId: genOpId()
    });
    if (res && typeof res === 'object') {
      if (Array.isArray(res.enabledModules) && res.enabledModules.length > 0) {
        state.serverEnabledModules = normalizeEnabledModules(res.enabledModules);
        state.enabledModules = state.serverEnabledModules.slice();
        state.hasUserModuleOverride = false;
        state.userEnabledModules = null;
      }
      if (typeof res.mealStructure === 'string') {
        state.serverMealStructure = normalizeMealStructure(res.mealStructure);
        state.mealStructure = state.serverMealStructure;
        state.hasUserMealStructureOverride = false;
        state.userMealStructure = null;
      }
      if (Array.isArray(res.moduleOrder) && res.moduleOrder.length > 0) {
        state.moduleOrder = normalizeModuleOrder(res.moduleOrder);
      }
      if (Object.prototype.hasOwnProperty.call(res, 'birthYear')) {
        state.birthYear = toFiniteOrNull(res.birthYear);
      }
      if (Object.prototype.hasOwnProperty.call(res, 'sex')) {
        state.sex = normalizeSex(res.sex);
      }
      if (toFiniteOrNull(res.maxSteps) !== null) {
        state.maxSteps = toFiniteOrNull(res.maxSteps);
      }
      if (res.goals && toFiniteOrNull(res.goals.proteinG) !== null) {
        state.goals.proteinG = toFiniteOrNull(res.goals.proteinG);
      }
      if (Object.prototype.hasOwnProperty.call(res, 'proteinMinG')) {
        state.proteinMinG = toFiniteOrNull(res.proteinMinG);
      }
      if (Object.prototype.hasOwnProperty.call(res, 'proteinMaxG')) {
        state.proteinMaxG = toFiniteOrNull(res.proteinMaxG);
      }
      if (typeof res.trainingSplit === 'string' && res.trainingSplit.trim()) {
        state.trainingSplit = res.trainingSplit.trim();
      }
      if (Array.isArray(res.workoutLabels) && res.workoutLabels.length > 0) {
        state.workoutLabels = normalizeWorkoutLabels(res.workoutLabels);
      }
      if (Object.prototype.hasOwnProperty.call(res, 'reportFolderId')) {
        state.reportFolderId = typeof res.reportFolderId === 'string' ? res.reportFolderId.trim() : '';
      }
      if (Object.prototype.hasOwnProperty.call(res, 'reportEmail')) {
        state.reportEmail = typeof res.reportEmail === 'string' ? res.reportEmail.trim() : '';
      }
      state.configPopulated = true;
      saveSnapshot();
      render();
    }
    state.onboardingSaving = false;
    setSync('Uložené', 'ok');
    setOnboardingSyncStatus('ok', 'Profil uložený aj do tabuľky.');
    showToast('Profil uložený');
    const returnToApp = state.onboardingOpenedFromSetup && Boolean(state.config);
    closeOnboardingModal(false);
    if (returnToApp) {
      showApp();
      render();
    }
  } catch (err) {
    state.onboardingSaving = false;
    const reason = err instanceof AuthError
      ? 'Neplatný alebo zamietnutý token. Skontroluj pripojenie v Nastaveniach.'
      : (err && err.code === 'UNKNOWN_ACTION'
        ? 'Apps Script na serveri nepozná akciu setConfig — nasaď novú verziu Code.gs.'
        : (err && err.message ? err.message : 'Chyba servera.'));
    setOnboardingSyncStatus('error', 'Profil sa použil lokálne, ale synchronizácia do tabuľky zlyhala: ' + reason);
    setSync('Sync profilu zlyhal', 'error');
    showToast('Sync profilu zlyhal');
    render();
    renderOnboardingModal();
  }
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

  const isFirstConnection = !state.config;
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
    if (
      (isFirstConnection && !state.onboardingCompleted) ||
      (isConfigUnpopulated(data) && !state.onboardingCompleted && !state.onboardingDismissed)
    ) {
      openOnboardingModal('onboarding');
    }
  } catch (err) {
    el.setupError.textContent = err && err.message ? err.message : 'Overenie zlyhalo.';
    el.setupError.hidden = false;
  } finally {
    el.setupSaveBtn.disabled = false;
    el.setupSaveBtn.textContent = 'Uložiť a pripojiť';
  }
});

if (el.setupOnboardingBtn) {
  el.setupOnboardingBtn.addEventListener('click', () => {
    vibrate(6);
    openOnboardingModal('settings');
  });
}

if (el.configExportBtn) {
  el.configExportBtn.addEventListener('click', () => handleExportConfigJson());
}

if (el.configCopyBtn) {
  el.configCopyBtn.addEventListener('click', () => handleCopyConfigJson());
}

if (el.configImportFileBtn && el.configImportFileInput) {
  el.configImportFileBtn.addEventListener('click', () => {
    vibrate(6);
    el.configImportFileInput.value = '';
    el.configImportFileInput.click();
  });

  el.configImportFileInput.addEventListener('change', () => {
    const file = el.configImportFileInput.files && el.configImportFileInput.files[0];
    if (!file) return;
    if (file.size > 65536) {
      setConfigBackupStatus('error', 'Súbor je príliš veľký (max 64 KB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      handleRestoreConfigSnapshot(content);
    };
    reader.onerror = () => {
      setConfigBackupStatus('error', 'Nepodarilo sa prečítať vybraný súbor.');
    };
    reader.readAsText(file, 'utf-8');
  });
}

if (el.configImportApplyBtn && el.configImportTextarea) {
  el.configImportApplyBtn.addEventListener('click', () => {
    vibrate(8);
    handleRestoreConfigSnapshot(el.configImportTextarea.value);
  });
}

if (el.onboardingCloseBtn) {
  el.onboardingCloseBtn.addEventListener('click', () => closeOnboardingModal(false));
}

if (el.onboardingModalBackdrop) {
  el.onboardingModalBackdrop.addEventListener('click', e => {
    if (e.target === el.onboardingModalBackdrop) closeOnboardingModal(false);
  });
}

el.onboardingStepTabs.forEach((tabBtn, idx) => {
  if (!tabBtn) return;
  tabBtn.addEventListener('click', () => {
    vibrate(6);
    syncDraftInputsToStateDraft();
    setOnboardingStep(idx + 1);
  });
});

if (el.onboardingBackBtn) {
  el.onboardingBackBtn.addEventListener('click', () => {
    vibrate(6);
    syncDraftInputsToStateDraft();
    setOnboardingStep(state.onboardingStep - 1);
  });
}

if (el.onboardingNextBtn) {
  el.onboardingNextBtn.addEventListener('click', () => {
    vibrate(6);
    syncDraftInputsToStateDraft();
    setOnboardingStep(state.onboardingStep + 1);
  });
}

if (el.onboardingForm) {
  el.onboardingForm.addEventListener('submit', e => {
    e.preventDefault();
    vibrate(8);
    saveOnboardingProfile();
  });
}

[
  el.onbClientLabel,
  el.onbGoalSteps,
  el.onbMaxSteps,
  el.onbGoalKcal,
  el.onbGoalProtein,
  el.onbProteinMin,
  el.onbProteinMax,
  el.onbMaintenanceKcal,
  el.onbStartWeight,
  el.onbTargetWeight,
  el.onbHeightCm,
  el.onbBirthYear,
  el.onbRestaurantLunchPerWeek,
  el.onbAdherenceMinDays14,
  el.onbPlannedWorkouts,
  el.onbTrainingSplit,
  el.onbWorkoutLabels,
  el.onbReportFolderId,
  el.onbReportEmail
].forEach(input => {
  if (!input) return;
  input.addEventListener('input', () => {
    syncDraftInputsToStateDraft();
    validateOnboardingFieldsLive();
  });
});

if (el.onbWheyAvailable) {
  el.onbWheyAvailable.addEventListener('change', () => {
    if (!state.onboardingDraft) return;
    vibrate(6);
    state.onboardingDraft.whey_available = Boolean(el.onbWheyAvailable.checked);
    renderOnboardingModal();
  });
}

el.onbSexBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    vibrate(6);
    state.onboardingDraft.sex = normalizeSex(btn.getAttribute('data-onb-sex') || '');
    renderOnboardingModal();
  });
});

el.onbRestaurantLunchModeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const val = btn.getAttribute('data-onb-restaurant-lunch-mode');
    if (!val) return;
    vibrate(6);
    state.onboardingDraft.restaurant_lunch_mode = val;
    renderOnboardingModal();
  });
});

el.onbGoalTypeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const val = btn.getAttribute('data-onb-goal-type');
    if (!val) return;
    vibrate(6);
    state.onboardingDraft.goal_type = val;
    renderOnboardingModal();
  });
});

if (el.onbPresetMinBtn) {
  el.onbPresetMinBtn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    vibrate(6);
    state.onboardingDraft.enabled_modules = MIN_ENABLED_MODULES.slice();
    renderOnboardingModal();
  });
}

if (el.onbPresetStandardBtn) {
  el.onbPresetStandardBtn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    vibrate(6);
    state.onboardingDraft.enabled_modules = DEFAULT_ENABLED_MODULES.slice();
    renderOnboardingModal();
  });
}

if (el.onbPresetAllBtn) {
  el.onbPresetAllBtn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    vibrate(6);
    state.onboardingDraft.enabled_modules = getAllModuleIds();
    renderOnboardingModal();
  });
}

el.onbModuleToggleInputs.forEach(input => {
  input.addEventListener('change', () => {
    if (!state.onboardingDraft) return;
    const modId = input.getAttribute('data-onb-module-toggle');
    if (!modId) return;
    const next = sanitizeEnabledModulesStrict(state.onboardingDraft.enabled_modules);
    const idx = next.indexOf(modId);
    if (input.checked && idx === -1) {
      next.push(modId);
    } else if (!input.checked && idx !== -1) {
      if (next.length <= 1) {
        input.checked = true;
        showToast('Aspoň jeden modul musí ostať zapnutý.');
        return;
      }
      next.splice(idx, 1);
    }
    vibrate(6);
    state.onboardingDraft.enabled_modules = next;
    renderOnboardingModal();
  });
});

el.onbModuleMoveBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const modId = btn.getAttribute('data-onb-module-move');
    const dir = parseInt(btn.getAttribute('data-onb-move-dir'), 10);
    if (!modId || !dir) return;
    const order = normalizeModuleOrder(state.onboardingDraft.moduleOrder);
    const idx = order.indexOf(modId);
    const targetIdx = idx + (dir < 0 ? -1 : 1);
    if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return;
    const tmp = order[idx];
    order[idx] = order[targetIdx];
    order[targetIdx] = tmp;
    vibrate(6);
    state.onboardingDraft.moduleOrder = order;
    renderOnboardingModal();
  });
});

el.onbMealModeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const val = btn.getAttribute('data-onb-meal-mode');
    if (!val) return;
    vibrate(6);
    state.onboardingDraft.meal_structure = val;
    renderOnboardingModal();
  });
});

el.onbDietModeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const val = btn.getAttribute('data-onb-diet-mode');
    if (!val) return;
    vibrate(6);
    state.onboardingDraft.diet_mode = val;
    renderOnboardingModal();
  });
});

el.onbActivityProfileBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const val = btn.getAttribute('data-onb-activity-profile');
    if (!val) return;
    vibrate(6);
    state.onboardingDraft.activity_profile = val;
    renderOnboardingModal();
  });
});

el.onbCoachToneBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.onboardingDraft) return;
    const val = btn.getAttribute('data-onb-coach-tone');
    if (!val) return;
    vibrate(6);
    state.onboardingDraft.coach_tone = val;
    renderOnboardingModal();
  });
});

el.setupCancelBtn.addEventListener('click', () => {
  if (state.config) showApp();
});

if (el.setupModulesBtn) {
  el.setupModulesBtn.addEventListener('click', () => {
    vibrate(6);
    openModulesModal();
  });
}

if (el.dayModulesBtn) {
  el.dayModulesBtn.addEventListener('click', () => {
    vibrate(6);
    openModulesModal();
  });
}

if (el.dayFoodSubmitBtn) {
  el.dayFoodSubmitBtn.addEventListener('click', () => {
    vibrate(6);
    openFoodModal();
  });
}

if (el.foodModalCloseBtn) {
  el.foodModalCloseBtn.addEventListener('click', () => closeFoodModal(false));
}

if (el.foodSubmitModalBackdrop) {
  el.foodSubmitModalBackdrop.addEventListener('click', e => {
    if (e.target === el.foodSubmitModalBackdrop) closeFoodModal(false);
  });
}

if (el.foodRefreshBtn) {
  el.foodRefreshBtn.addEventListener('click', () => {
    vibrate(6);
    setFoodFormStatus('', '');
    refreshFoodsFromServer();
  });
}

[el.foodKcalInput, el.foodProteinInput, el.foodCarbsInput, el.foodFatInput].forEach(inp => {
  if (inp) {
    inp.addEventListener('input', updateFoodMacroWarning);
  }
});

if (el.foodCancelEditBtn) {
  el.foodCancelEditBtn.addEventListener('click', () => {
    vibrate(6);
    exitFoodEditMode(true);
    setFoodFormStatus('', '');
  });
}

if (el.foodSearchInput) {
  el.foodSearchInput.addEventListener('input', () => {
    state.foodSearchQuery = el.foodSearchInput.value || '';
    renderFoodModal();
  });
}

if (el.foodSubmitForm) {
  el.foodSubmitForm.addEventListener('submit', e => {
    e.preventDefault();
    const checked = validateCustomFoodInput({
      name: el.foodNameInput ? el.foodNameInput.value : '',
      jednotka: el.foodUnitSelect ? el.foodUnitSelect.value : '100g',
      status: el.foodStatusSelect ? el.foodStatusSelect.value : '',
      kcal: el.foodKcalInput ? el.foodKcalInput.value : '',
      proteinG: el.foodProteinInput ? el.foodProteinInput.value : '',
      carbsG: el.foodCarbsInput ? el.foodCarbsInput.value : '',
      fatG: el.foodFatInput ? el.foodFatInput.value : '',
      velkostBalenia: el.foodPackSizeInput ? el.foodPackSizeInput.value : '',
      rola: el.foodRoleInput ? el.foodRoleInput.value : '',
      zeroWastePravidlo: el.foodZeroWasteSelect ? el.foodZeroWasteSelect.value : '',
      obchod: el.foodShopInput ? el.foodShopInput.value : ''
    });
    if (!checked.ok) {
      setFoodFormStatus('error', checked.error);
      return;
    }
    const macroWarn = computeFoodMacroWarning(
      checked.food.kcal,
      checked.food.proteinG,
      checked.food.carbsG,
      checked.food.fatG
    );
    vibrate(8);

    if (state.editingFoodTarget) {
      const target = Object.assign({}, state.editingFoodTarget);
      enqueueFoodUpdateOp(target, checked.food);
      exitFoodEditMode(true);
      if (macroWarn.warning) {
        setFoodFormStatus(
          'warn',
          (navigator.onLine ? 'Zmeny uložené a odosielajú sa. ' : 'Offline — zmeny uložené lokálne. ') +
            macroWarn.message
        );
      } else {
        setFoodFormStatus(
          navigator.onLine ? 'ok' : 'warn',
          navigator.onLine
            ? 'Zmeny uložené lokálne a odosielajú sa…'
            : 'Offline — zmeny uložené lokálne (čakajú na odoslanie).'
        );
      }
      return;
    }

    enqueueFoodOp(checked.food);
    el.foodSubmitForm.reset();
    if (el.foodUnitSelect) el.foodUnitSelect.value = '100g';
    if (el.foodStatusSelect) el.foodStatusSelect.value = '';
    if (el.foodMacroWarning) {
      el.foodMacroWarning.hidden = true;
      el.foodMacroWarning.textContent = '';
    }
    if (macroWarn.warning) {
      setFoodFormStatus(
        'warn',
        (navigator.onLine ? 'Potravina uložená a odosiela sa. ' : 'Offline — potravina uložená lokálne. ') +
          macroWarn.message
      );
    } else {
      setFoodFormStatus(
        navigator.onLine ? 'ok' : 'warn',
        navigator.onLine
          ? 'Potravina uložená lokálne a odosiela sa…'
          : 'Offline — potravina uložená lokálne (čaká na odoslanie).'
      );
    }
  });
}

if (el.modulesCloseBtn) {
  el.modulesCloseBtn.addEventListener('click', () => closeModulesModal(false));
}

if (el.modulesModalBackdrop) {
  el.modulesModalBackdrop.addEventListener('click', e => {
    if (e.target === el.modulesModalBackdrop) closeModulesModal(false);
  });
}

if (el.modulesPresetMinBtn) {
  el.modulesPresetMinBtn.addEventListener('click', () => {
    vibrate(8);
    setUserEnabledModules(MIN_ENABLED_MODULES, 'Predvoľba: Minimum');
  });
}

if (el.modulesPresetStandardBtn) {
  el.modulesPresetStandardBtn.addEventListener('click', () => {
    vibrate(8);
    setUserEnabledModules(DEFAULT_ENABLED_MODULES, 'Predvoľba: Štandard');
  });
}

if (el.modulesPresetAllBtn) {
  el.modulesPresetAllBtn.addEventListener('click', () => {
    vibrate(8);
    setUserEnabledModules(getAllModuleIds(), 'Predvoľba: Všetko');
  });
}

if (el.modulesResetBtn) {
  el.modulesResetBtn.addEventListener('click', () => {
    vibrate(8);
    resetModulesToServer();
  });
}

if (el.mealStructureBtns) {
  const msLabels = {
    hybrid_anchors: 'Štruktúra jedla: Kotvy',
    batch_exact: 'Štruktúra jedla: Presne',
    family_flexible: 'Štruktúra jedla: Voľné'
  };
  el.mealStructureBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const nextMs = btn.getAttribute('data-meal-structure');
      if (!nextMs) return;
      vibrate(6);
      setUserMealStructure(nextMs, msLabels[nextMs] || null);
    });
  });
}

el.moduleToggleInputs.forEach(input => {
  input.addEventListener('change', () => {
    const modId = input.getAttribute('data-module-toggle');
    if (!modId) return;
    const current = sanitizeEnabledModulesStrict(state.enabledModules);
    const idx = current.indexOf(modId);
    if (input.checked && idx === -1) {
      current.push(modId);
    } else if (!input.checked && idx !== -1) {
      current.splice(idx, 1);
    }
    vibrate(6);
    setUserEnabledModules(current, null);
  });
});

if (el.moduleMoveBtns) {
  el.moduleMoveBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const modId = btn.getAttribute('data-module-move');
      const dir = parseInt(btn.getAttribute('data-move-dir'), 10);
      if (!modId || !dir) return;
      vibrate(6);
      moveModuleOrder(modId, dir);
    });
  });
}

el.setupClearBtn.addEventListener('click', () => {
  clearConfig();
  showSetup('', false);
  showToast('Token vymazaný z mobilu');
});

el.reportBtn.addEventListener('click', () => {
  vibrate(6);
  openReportModal();
});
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
if (el.reportPeriod7Btn) {
  el.reportPeriod7Btn.addEventListener('click', () => {
    if (state.reportPeriodDays === 7) return;
    vibrate(6);
    state.reportPeriodDays = 7;
    renderReportView();
  });
}
el.reportPeriod14Btn.addEventListener('click', () => {
  if (state.reportPeriodDays === 14) return;
  vibrate(6);
  state.reportPeriodDays = 14;
  state.reportData = null;
  el.reportMeta.textContent = 'Vybrané obdobie 14 dní — klikni Načítať report.';
  renderReportView();
  if (navigator.onLine) loadReport();
});
el.reportPeriod30Btn.addEventListener('click', () => {
  if (state.reportPeriodDays === 30) return;
  vibrate(6);
  state.reportPeriodDays = 30;
  state.reportData = null;
  el.reportMeta.textContent = 'Vybrané obdobie 30 dní — klikni Načítať report.';
  renderReportView();
  if (navigator.onLine) loadReport();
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
if (el.navSettings) {
  el.navSettings.addEventListener('click', () => showSetup('', true));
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

// Režim dňa 5+2 (Deficit / Údržba / Mimo)
el.dayKindBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.hasSnapshot) return;
    const kind = btn.dataset.dayKind;
    const current = getEffectiveDay(state.activeKey);
    const next = current.dayKind === kind ? null : kind;
    const labels = {
      deficit: 'Režim: Deficit',
      maintenance: 'Režim: Údržba',
      off_regime: 'Režim: Mimo'
    };
    vibrate(8);
    applyDayPatch({ dayKind: next }, next ? labels[next] : 'Režim dňa vymazaný', 'Uložené · režim');
  });
});

// Jedlo a obed — kotvy
el.anchorBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.hasSnapshot) return;
    const field = btn.dataset.anchorField;
    const val = btn.dataset.anchorVal;
    const current = getEffectiveDay(state.activeKey);
    const next = val === 'none' ? 'none' : (current[field] === val ? 'none' : val);
    const patch = {};
    patch[field] = next;
    if (field === 'lunchSource' && next !== 'restaurant') {
      patch.lunchFlags = '';
      patch.lunchMenuNote = null;
      patch.kcalLow = null;
      patch.kcalHigh = null;
      if (next === 'home_anchor') {
        const bA = current.anchorBreakfast === 'anchor';
        const dA = current.anchorDinner === 'anchor';
        patch.kcalConfidence = (bA && dA) ? 'high' : 'mixed';
      } else if (next === 'estimate') {
        patch.kcalConfidence = 'low';
      } else {
        patch.kcalConfidence = null;
      }
    }
    const toastMap = {
      anchorBreakfast: { anchor: 'Raňajky: Kotva', estimate: 'Raňajky: Odhad', none: 'Raňajky vymazané' },
      lunchSource: { home_anchor: 'Obed: Doma', restaurant: 'Obed: Vonku', estimate: 'Obed: Odhad', none: 'Obed vymazaný' },
      anchorDinner: { anchor: 'Večera: Kotva', estimate: 'Večera: Odhad', none: 'Večera vymazaná' }
    };
    vibrate(8);
    applyDayPatch(patch, (toastMap[field] && toastMap[field][next]) || 'Uložené', 'Uložené · jedlo');
  });
});

// Príznaky reštauračného obeda
el.lunchFlagBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (!state.hasSnapshot) return;
    const flag = btn.dataset.lunchFlag;
    const current = getEffectiveDay(state.activeKey);
    const flags = parseLunchFlags(current.lunchFlags);
    const idx = flags.indexOf(flag);
    if (idx === -1) flags.push(flag);
    else flags.splice(idx, 1);
    const flagsCsv = formatLunchFlags(flags);
    vibrate(8);
    applyDayPatch({ lunchSource: 'restaurant', lunchFlags: flagsCsv }, null, 'Uložené · obed');
  });
});

function commitLunchMenuNote() {
  if (!state.hasSnapshot || !el.lunchMenuNoteInput) return;
  const current = getEffectiveDay(state.activeKey);
  const raw = el.lunchMenuNoteInput.value.trim().slice(0, 120);
  const next = raw || null;
  if ((current.lunchMenuNote || null) === next) return;
  applyDayPatch({ lunchSource: 'restaurant', lunchMenuNote: next }, null, 'Uložené · obed');
}

if (el.lunchMenuNoteInput) {
  el.lunchMenuNoteInput.addEventListener('blur', commitLunchMenuNote);
  el.lunchMenuNoteInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.lunchMenuNoteInput.blur();
    }
  });
}

function updateDayNoteCounter() {
  if (!el.dayNoteCounter || !el.dayNoteInput) return;
  const len = el.dayNoteInput.value.length;
  el.dayNoteCounter.textContent = len + '/' + DAY_NOTE_MAX_LEN;
}

function commitDayNote() {
  if (!state.hasSnapshot || !el.dayNoteInput) return;
  const current = getEffectiveDay(state.activeKey);
  const patch = buildDayNotePatch(el.dayNoteInput.value, current);
  if (!patch) return;
  applyDayPatch(
    patch,
    patch.note ? 'Poznámka uložená' : 'Poznámka vymazaná',
    'Uložené · poznámka'
  );
}

if (el.dayNoteInput) {
  el.dayNoteInput.addEventListener('input', updateDayNoteCounter);
  el.dayNoteInput.addEventListener('blur', commitDayNote);
  el.dayNoteInput.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      el.dayNoteInput.blur();
    }
  });
}

// Kódy jedál (batch_exact sloty R / O / S / V) a voliteľné makrá (Kcal / B / S / T)
function commitMealSlots() {
  if (!state.hasSnapshot) return;
  const current = getEffectiveDay(state.activeKey);
  const next = serializeMealSlots({
    r: el.mealSlotR ? el.mealSlotR.value : '',
    o: el.mealSlotO ? el.mealSlotO.value : '',
    s: el.mealSlotS ? el.mealSlotS.value : '',
    v: el.mealSlotV ? el.mealSlotV.value : ''
  });
  if ((current.mealCodes || null) === next) return;
  applyDayPatch(
    { mealCodes: next },
    next ? 'Kódy jedál uložené' : 'Kódy jedál vymazané',
    'Uložené · jedlá'
  );
}

function commitMealCodesRaw() {
  if (!state.hasSnapshot || !el.mealCodesRawInput) return;
  const current = getEffectiveDay(state.activeKey);
  const raw = el.mealCodesRawInput.value.trim().slice(0, 120);
  const next = raw || null;
  if ((current.mealCodes || null) === next) return;
  applyDayPatch(
    { mealCodes: next },
    next ? 'Kódy jedál uložené' : 'Kódy jedál vymazané',
    'Uložené · jedlá'
  );
}

function commitOptionalIntField(inputEl, field, min, max, label, flashLabel) {
  if (!state.hasSnapshot || !inputEl) return;
  const current = getEffectiveDay(state.activeKey);
  const raw = inputEl.value.trim();
  if (!raw) {
    if (current[field] === null || current[field] === undefined) return;
    const patch = {};
    patch[field] = null;
    applyDayPatch(patch, label + ' vymazané', flashLabel);
    return;
  }
  if (!/^\d+$/.test(raw)) {
    showToast(label + ': zadaj celé nezáporné číslo.');
    inputEl.value = current[field] !== null && current[field] !== undefined ? String(Math.round(current[field])) : '';
    return;
  }
  const num = parseInt(raw, 10);
  if (num < min || num > max) {
    showToast(label + ' musia byť medzi ' + formatNum(min) + ' a ' + formatNum(max) + '.');
    inputEl.value = current[field] !== null && current[field] !== undefined ? String(Math.round(current[field])) : '';
    return;
  }
  if (current[field] === num) return;
  const patch = {};
  patch[field] = num;
  applyDayPatch(patch, label + ': ' + formatNum(num), flashLabel);
}

function bindEnterBlur(inputEl, onBlur) {
  if (!inputEl) return;
  inputEl.addEventListener('blur', onBlur);
  inputEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      inputEl.blur();
    }
  });
}

el.mealSlotInputs.forEach(input => bindEnterBlur(input, commitMealSlots));
bindEnterBlur(el.mealCodesRawInput, commitMealCodesRaw);
bindEnterBlur(el.batchKcalInput, () => commitOptionalIntField(el.batchKcalInput, 'kcal', 0, 12000, 'Kalórie', 'Uložené · kalórie'));
bindEnterBlur(el.batchProteinInput, () => commitOptionalIntField(el.batchProteinInput, 'proteinG', 0, 500, 'Bielkoviny', 'Uložené · bielkoviny'));
bindEnterBlur(el.batchCarbsInput, () => commitOptionalIntField(el.batchCarbsInput, 'carbsG', 0, 1500, 'Sacharidy', 'Uložené · sacharidy'));
bindEnterBlur(el.batchFatInput, () => commitOptionalIntField(el.batchFatInput, 'fatG', 0, 500, 'Tuky', 'Uložené · tuky'));
bindEnterBlur(el.optCarbsInput, () => commitOptionalIntField(el.optCarbsInput, 'carbsG', 0, 1500, 'Sacharidy', 'Uložené · sacharidy'));
bindEnterBlur(el.optFatInput, () => commitOptionalIntField(el.optFatInput, 'fatG', 0, 500, 'Tuky', 'Uložené · tuky'));

if (el.applyLunchEstimateBtn) {
  el.applyLunchEstimateBtn.addEventListener('click', () => {
    if (!state.hasSnapshot) return;
    const current = getEffectiveDay(state.activeKey);
    const noteRaw = el.lunchMenuNoteInput ? el.lunchMenuNoteInput.value.trim().slice(0, 120) : (current.lunchMenuNote || '');
    const flagsCsv = formatLunchFlags(current.lunchFlags);
    const est = estimateRestaurantLunchRange(current.lunchFlags, Boolean(noteRaw));
    const bothAnchors = current.anchorBreakfast === 'anchor' && current.anchorDinner === 'anchor';
    const conf = bothAnchors ? 'mixed' : 'low';
    vibrate(12);
    applyDayPatch(
      {
        lunchSource: 'restaurant',
        lunchFlags: flagsCsv,
        lunchMenuNote: noteRaw || null,
        kcalLow: est.low,
        kcalHigh: est.high,
        kcalConfidence: conf,
        kcal: est.conservativeKcal
      },
      'Odhad obeda: ' + formatNum(est.conservativeKcal) + ' kcal',
      'Uložené · odhad obeda'
    );
  });
}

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
    } else if (act === 'Domáci pohyb') {
      patch = { activity: 'Domáci pohyb', training: true, workoutLabel: null };
      label = 'Aktivita: Domáci pohyb';
    } else if (act === 'Iný šport') {
      patch = { activity: 'Iný šport', training: true, workoutLabel: null };
      label = 'Aktivita: Iný šport';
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
  getProfile,
  getActiveDateKey: () => state.activeKey,
  getTodayKey: () => state.todayKey,
  getEffectiveDay,
  isModuleEnabled,
  hasUserModuleOverride: () => Boolean(state.hasUserModuleOverride),
  setUserEnabledModules,
  setUserMealStructure,
  moveModuleOrder,
  getModuleOrder: () => normalizeModuleOrder(state.moduleOrder),
  resetModulesToServer,
  serializeMealSlots,
  parseMealCodesToSlots,
  buildUnifiedMacroDayPatch,
  normalizeDayNoteText,
  buildDayNotePatch,
  openOnboardingModal,
  buildSafeSetConfigPatch,
  buildConfigSnapshotExport,
  parseConfigSnapshotImport,
  validateOnboardingField,
  isConfigUnpopulated,
  getWorkoutLabels,
  estimateRestaurantLunchRange,
  apiCall,
  enqueueTrainingOp,
  enqueueActivityOp,
  showToast,
  vibrate,
  formatNum,
  formatWeight,
  formatShortDate,
  switchTab,
  render
};

// Init
tryConsumeSetupHash();
state.dayMode = loadDayMode();
state.config = loadConfig();
state.queue = loadQueue();

const cached = loadSnapshot();
if (cached) {
  state.clientLabel = typeof cached.clientLabel === 'string' ? cached.clientLabel.trim() : '';
  state.coachTone = typeof cached.coachTone === 'string' && cached.coachTone.trim() ? cached.coachTone.trim() : 'kombinovany';
  state.goalType = typeof cached.goalType === 'string' && cached.goalType.trim() ? cached.goalType.trim() : 'rekompozicia';
  state.startWeightKg = toFiniteOrNull(cached.startWeightKg);
  state.targetWeightKg = toFiniteOrNull(cached.targetWeightKg);
  state.heightCm = toFiniteOrNull(cached.heightCm);
  state.birthYear = toFiniteOrNull(cached.birthYear);
  state.sex = normalizeSex(cached.sex);
  state.reportFolderId = typeof cached.reportFolderId === 'string' ? cached.reportFolderId.trim() : '';
  state.reportEmail = typeof cached.reportEmail === 'string' ? cached.reportEmail.trim() : '';
  state.configPopulated = cached.configPopulated !== false;
  state.onboardingCompleted = Boolean(cached.onboardingCompleted);
  state.onboardingDismissed = Boolean(cached.onboardingDismissed);
  state.activityProfile = normalizeActivityProfile(cached.activityProfile);
  state.dietMode = normalizeDietMode(cached.dietMode);
  const cachedServerMs = normalizeMealStructure(cached.serverMealStructure || cached.mealStructure);
  state.serverMealStructure = cachedServerMs;
  const cachedUserMs = normalizeEnumOrNull(cached.userMealStructure, ALLOWED_MEAL_STRUCTURES);
  if (cached.hasUserMealStructureOverride && cachedUserMs) {
    state.hasUserMealStructureOverride = true;
    state.userMealStructure = cachedUserMs;
    state.mealStructure = cachedUserMs;
  } else {
    state.hasUserMealStructureOverride = false;
    state.userMealStructure = null;
    state.mealStructure = cachedServerMs;
  }
  state.maintenanceKcal = toFiniteOrNull(cached.maintenanceKcal);
  state.proteinMinG = toFiniteOrNull(cached.proteinMinG);
  state.proteinMaxG = toFiniteOrNull(cached.proteinMaxG);
  state.restaurantLunchMode = normalizeRestaurantLunchMode(cached.restaurantLunchMode);
  state.restaurantLunchPerWeek = toFiniteOrNull(cached.restaurantLunchPerWeek);
  state.adherenceMinDays14 = normalizeAdherenceMinDays14(cached.adherenceMinDays14);
  state.wheyAvailable = Boolean(cached.wheyAvailable);
  state.plannedWorkoutsPerWeek = normalizePlannedWorkouts(cached.plannedWorkoutsPerWeek);
  state.trainingSplit = typeof cached.trainingSplit === 'string' && cached.trainingSplit.trim() ? cached.trainingSplit.trim() : 'Full Body';
  state.workoutLabels = normalizeWorkoutLabels(cached.workoutLabels);
  const cachedServerModules = normalizeEnabledModules(cached.serverEnabledModules || cached.enabledModules);
  state.serverEnabledModules = cachedServerModules.slice();
  const cachedUserModules = Array.isArray(cached.userEnabledModules)
    ? sanitizeEnabledModulesStrict(cached.userEnabledModules)
    : [];
  if (cached.hasUserModuleOverride && cachedUserModules.length > 0) {
    state.hasUserModuleOverride = true;
    state.userEnabledModules = cachedUserModules.slice();
    state.enabledModules = cachedUserModules.slice();
  } else {
    state.hasUserModuleOverride = false;
    state.userEnabledModules = null;
    state.enabledModules = cachedServerModules.slice();
  }
  state.moduleOrder = normalizeModuleOrder(cached.moduleOrder);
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
  state.customFoods = sanitizeCustomFoodsList(cached.customFoods);
  state.lastLoadedAt = cached.savedAt || 0;
  if (cached.hasData !== false) {
    state.hasSnapshot = true;
    rebuildDateWindow(cached.todayKey);
  }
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
