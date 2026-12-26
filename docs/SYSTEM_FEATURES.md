# SYSTEM_FEATURES — Kroky & Deň (`v10.0.0`, Variant C)

Jediný zdroj pravdy o všetkých funkcionalitách, dátových poliach, API akciách a UX správaní šablóny **Kroky & Deň**.

- **Aktuálna verzia šablóny:** `v10.0.0` (Variant C, refaktor z `v9.0.0`)
- **Kanonická schéma Google Sheets:** `01_Klientsky_Tracker_Vzor_v1` (5 hárkov: `Config`, `Data`, `Sets`, `Program`, `Body_Measures`)
- **Typ nasadenia:** Single-client šablóna (jeden klient = jedna kópia Google Sheet + Apps Script + lokálna konfigurácia v PWA)
- **Service Worker cache:** `kroky-shell-v10` (`sw.js`, `{ cache: 'reload' }`, zahŕňa `./training.js`)
- **Dátový formát API:** `POST` s `Content-Type: text/plain;charset=utf-8` (bez CORS preflight), limit payloadu **`MAX_PAYLOAD_BYTES = 65536` (64 KB)**
- **Kanonický zoznam modulov (10 ID):**
  - `DEFAULT_ENABLED_MODULES` (7): `steps`, `weight`, `sleep`, `training`, `kcal`, `retention_flags`, `navel_cm`
  - Voliteľné, štandardne vypnuté (3): `protein_g`, `resting_hr`, `menstruation`
- **API akcie (7):** `get`, `add`, `set`, `setDay`, `getTraining`, `saveTraining`, `report`
- **Metodika objemu:** **Working Sets Only** (`Volume Load = Σ(load_kg × reps)` len pre `set_type === 'working'`), striktné oddelenie `Data.weight_kg` (telesná váha) vs `Sets.load_kg` (záťaž na cviku)

## Dátová architektúra

```mermaid
flowchart LR
  PWA["Statická PWA (index.html, app.js, training.js, styles.css, sw.js)"] -->|"POST text/plain + token (max 64 KB)"| GAS["Apps Script Web App (apps-script/Code.gs)"]
  GAS -->|"A:B čítanie (C nedotknutý)"| CFG["Google Sheet: Config (19 kľúčov)"]
  GAS -->|"header-based čítanie/zápis"| DATA["Google Sheet: Data (19 stĺpcov)"]
  GAS -->|"getTraining / saveTraining (load_kg)"| SETS["Google Sheet: Sets (17 stĺpcov)"]
  GAS -->|"čítanie plánu"| PROG["Google Sheet: Program (17 stĺpcov)"]
  GAS -.->|"tolerovaný pri zakladaní"| BODY["Google Sheet: Body_Measures (8 stĺpcov)"]
  GAS -->|"token.trim() + 300 opId"| PROPS["PropertiesService (STEPS_API_TOKEN)"]
  GAS -->|"action: report"| REP["apps-script/Report.gs (ENABLE_EMAIL_REPORT=false)"]
  REP -->|"offline HTML (inline SVG + @media print)"| MODAL["reportModalBackdrop / Stiahnuť HTML"]
  REP -->|"voliteľne Drive triggerom"| DRIVE["Google Drive"]
  MODAL --> COACH["Gemini Notebook Fitness Coach"]
```

### Kanonická štruktúra Google Sheets (`01_Klientsky_Tracker_Vzor_v1`)

- **`Config` (`key | value | description`, Apps Script číta len `A:B`, stĺpec `C` nedotknutý — 19 kľúčov):**
  `client_label`, `timezone`, `coach_tone`, `goal_type`, `start_weight_kg`, `target_weight_kg`, `height_cm`, `birth_year`, `sex`, `goal_steps`, `max_steps`, `goal_kcal`, `goal_protein_g`, `enabled_modules`, `planned_workouts_per_week`, `training_split`, `workout_labels`, `report_folder_id`, `report_email`
- **`Data` (19 stĺpcov, header-based mapovanie riadka 1):**
  `date`, `steps`, `weight_kg`, `sleep_duration_min`, `sleep_quality`, `training_done`, `activity_type`, `workout_label`, `kcal`, `high_salt_carbs`, `alcohol`, `navel_cm`, `protein_g`, `resting_hr_bpm`, `menstruation`, `carbs_g`, `fat_g`, `meal_codes`, `note`
- **`Sets` (17 stĺpcov, 1 riadok = 1 séria, `load_kg` namiesto `weight_kg`):**
  `date`, `session_id`, `workout_label`, `exercise_order`, `exercise_name`, `muscle_group`, `equipment`, `equipment_setting`, `set_type` (`working` | `warmup` | `backoff` | `drop`), `set_no`, `load_kg`, `reps`, `target_reps`, `rir`, `rpe`, `rest_sec`, `note`
- **`Program` (17 stĺpcov):**
  `workout_label`, `planned_day`, `exercise_order`, `exercise_name`, `muscle_group`, `equipment`, `equipment_setting`, `warmup_rule`, `target_sets`, `target_reps`, `target_rir`, `target_rpe`, `rest_sec`, `tempo`, `progression_rule`, `alternative_exercise`, `note`
- **`Body_Measures` (8 stĺpcov):**
  `date`, `navel_cm`, `waist_narrow_cm`, `chest_cm`, `hips_cm`, `arm_r_cm`, `thigh_r_cm`, `note`
- **Tajomstvo v `PropertiesService.getScriptProperties()`:**
  `STEPS_API_TOKEN` (min. 32 znakov, `serverToken.trim()`, nikdy nie v Sheet ani v kóde)

### Hlavné obrazovky a overlay prvky

`setupView`, `panelSteps`, `panelDay`, `panelTraining`, `daySimpleView`, `dayDetailedView`, `simpleEditorSheet`, `reportModalBackdrop`, `bottomNav`, `restTimerBar`.

---

## Kompletná tabuľka funkčností

| ID | Oblasť / Modul | Názov funkčnosti | Stručný popis | Stav | Súbory | Stĺpce v Sheet / localStorage | Verzia pridania |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| F-001 | Setup / Obrazovka | Úvodné pripojenie (`setupView`) | Formulár na zadanie Apps Script `/exec` URL a tajného tokenu (min. 32 znakov) s validáciou a možnosťou vymazať uložené údaje. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_config_v1` | v8.0.0 |
| F-002 | Navigácia | Spodná navigácia (`bottomNav`) | Dynamická 1–3 stĺpcová navigácia (`.is-cols-1`/`.is-cols-2`/`.is-cols-3`) pre `Kroky` (`panelSteps`), `Deň` (`panelDay`) a `Tréning` (`panelTraining`) v normálnom flex toku bez prekrývania obsahu na `360×800` aj `390×844`. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_snapshot_v2` | v8.0.0 (3. tab v10.0.0) |
| F-003 | Navigácia / Dátum | Prepínač `Dnes` / `Včera` / iný deň | Rýchle prepínanie vybraného dňa v rámci 7-dňového zapisovacieho okna (`today - 6` .. `today`) a 7-dňový prúžok dní na obrazovke `Deň`. | Active | `index.html`, `app.js` | `date` | v8.0.0 |
| F-004 | Modul `steps` | Obrazovka `Kroky` (`panelSteps`) | Zobrazenie aktuálneho počtu krokov, percentuálneho plnenia cieľa, 7-dňového stĺpcového grafu s čiarou cieľa a tlačidiel `+100..+1000` / `−100..−1000`. | Active | `index.html`, `app.js`, `styles.css`, `apps-script/Code.gs` | `steps`, `goal_steps`, `max_steps` | v8.0.0 |
| F-005 | Modul `steps` | Oslava dosiahnutia cieľa krokov | Vizuálna animácia a haptická odozva pri prekonaní denného cieľa krokov (rešpektuje `prefers-reduced-motion`). | Active | `app.js`, `styles.css` | `steps` | v8.0.0 |
| F-006 | Modul `weight` | Sledovanie telesnej hmotnosti (`weight`) | Zápis dennej váhy (`30,0–250,0 kg`, krok `±0,1 / ±0,5 kg` alebo presný vstup) a porovnanie s predošlým záznamom. Striktne oddelené od `Sets.load_kg`. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `Data.weight_kg` | v8.0.0 |
| F-007 | Modul `sleep` | Sledovanie spánku (`sleep`) | Dĺžka spánku (`±15 / ±30 min`, `0–1439 min`) a kvalita spánku (`1–5`). Podpora `"H:MM"`, celých minút aj Google Sheets `Date` / zlomku dňa. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `sleep_duration_min`, `sleep_quality` | v8.0.0 |
| F-008 | Modul `training` | Denný príznak tréningu (`training`) | Výber aktivity (`Relax`, `Silový trening`, `Kardio`) a dynamicky generovaných štítkov jednotiek z `Config.workout_labels` (fallback `Full Body A/B/C`). | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `training_done`, `activity_type`, `workout_label` | v8.0.0 (dynamické štítky v10.0.0) |
| F-009 | Modul `kcal` | Sledovanie príjmu kalórií (`kcal`) | Zápis denného príjmu energie (`0–12 000 kcal`, krok `±50 / ±250`) a porovnanie s `goal_kcal`. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `kcal`, `goal_kcal` | v9.0.0 |
| F-010 | Modul `retention_flags` | Príznaky retencie vody (`retention_flags`) | Jednotukové prepínače `Soľ/sacharidy` a `Alkohol` v zdieľanej karte `Príznaky retencie` s okamžitým auto-save. | Active | `index.html`, `app.js`, `styles.css`, `apps-script/Code.gs` | `high_salt_carbs`, `alcohol` | v9.0.0 |
| F-011 | Modul `navel_cm` | Týždenný obvod pupka (`navel_cm`) | Meranie obvodu pupka (`40,0–200,0 cm`, krok `±0,5 / ±1,0 cm`) so zobrazením dátumu posledného merania. Neoznačuje sa ako chýbajúce v dennej kontrole. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `navel_cm` | v9.0.0 |
| F-012 | Modul `protein_g` | Sledovanie bielkovín (`protein_g`) | Voliteľný modul (predvolene vypnutý): krok `±5 / ±20 g`, rozsah `0–500 g`, porovnanie s `goal_protein_g`. | Optional | `index.html`, `app.js`, `apps-script/Code.gs` | `protein_g`, `goal_protein_g` | v9.0.0 |
| F-013 | Modul `resting_hr` | Pokojový tep (`resting_hr`) | Voliteľný modul (predvolene vypnutý): krok `±1 / ±5 bpm`, rozsah `30–160 bpm`. | Optional | `index.html`, `app.js`, `apps-script/Code.gs` | `resting_hr_bpm` | v8.0.0 |
| F-014 | Modul `menstruation` | Sledovanie cyklu (`menstruation`) | Voliteľný modul (predvolene vypnutý): prepínač `Cyklus` v karte `Príznaky retencie`, napojený na značku `M` v reporte. | Optional | `index.html`, `app.js`, `apps-script/Code.gs`, `apps-script/Report.gs` | `menstruation` | v9.0.0 |
| F-015 | UX / `panelDay` | Režim `Jednoduché` (`daySimpleView`) a `simpleEditorSheet` | Kompaktná 2-stĺpcová mriežka `.simple-grid` v rámci `panelDay` bez horizontálneho pretečenia; ťuknutím otvorí spodný editor `#simpleEditorSheet`. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_day_mode_v1` | v8.0.0 (mriežka v9.0.0) |
| F-016 | UX / `panelDay` | Režim `Podrobné` (`dayDetailedView`) | Priame karty s `+/−` steppermi pre všetky zapnuté denné aj týždenné metriky na jednej obrazovke v rámci `panelDay`. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_day_mode_v1` | v8.0.0 |
| F-017 | UX / Kvalita dát | Banner chýbajúcich údajov (`getMissingFields`) | Upozornenie na neúplný včerajší záznam. Kontroluje výhradne zapnuté denné core moduly (`steps`, `weight`, `sleep`, `training`, `kcal`). | Active | `index.html`, `app.js` | `steps_pwa_snapshot_v2` | v8.0.0 (upravené v9.0.0) |
| F-018 | UX / Ovládanie | Modál presného vstupu (`modalBackdrop`) a `Toast + Undo` | Presné číselné/časové zadanie kliknutím na hodnotu a 6-sekundové `Vrátiť` po zmene. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_queue_v2` | v8.0.0 |
| F-019 | UX / Navigácia | Zásobník overlayov (`overlayStack`), `Escape` a `popstate` | Korektné zatváranie spodného editora, presného vstupu aj `reportModalBackdrop` cez hardvérové `Späť` alebo `Escape`. | Active | `app.js` | — | v8.0.0 |
| F-020 | Modularita | `MODULE_REGISTRY` (10 ID) a dynamické skrývanie modulov | Jeden register 10 ID modulov v `app.js` zosúladený s `ALLOWED_MODULES` v `Code.gs`; vypnuté moduly sú cez `data-module` a `.hidden` kompletne skryté. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `enabled_modules`, `steps_pwa_snapshot_v2` | v9.0.0 |
| F-021 | Offline / Sync | Offline fronta s `opId` a retry | Optimistický zápis do lokálneho stavu, fronta operácií s 24-znakovým hex `opId` (vrátane `saveTraining`) a automatickým opätovným odoslaním po obnove spojenia. | Active | `app.js`, `training.js` | `steps_pwa_queue_v2` | v8.0.0 (`saveTraining` v10.0.0) |
| F-022 | Offline / Storage | Zachovanie 5 `localStorage` kľúčov | Uloženie pripojenia, snapshotu, offline fronty, režimu dňa a dát/draftov tréningu so spätnou kompatibilitou pre staršie snapshoty. | Active | `app.js`, `training.js` | `steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1`, `steps_pwa_training_v1` | v8.0.0 (5. kľúč v10.0.0) |
| F-023 | PWA / Cache | Service Worker `kroky-shell-v10` a skratky | Offline shell cache s `{ cache: 'reload' }` pri inštalácii, zahŕňa `./training.js`, čistenie starých verzií a manifest skratky (`?quick=add1000`, `?tab=day`, `?tab=training`). | Active | `sw.js`, `manifest.json`, `app.js` | Cache API (`kroky-shell-v10`) | v8.0.0 (cache v10.0.0) |
| F-024 | API | `action: 'get'` | Načíta konfiguráciu klienta (`clientLabel`, `timezone`, `coachTone`, `goalType`, `plannedWorkoutsPerWeek`, `trainingSplit`, `workoutLabels`, `goals`, `enabledModules`), 7-dňové okno `days` a `defaults` bez pomalého čítania `Sets`/`Program`. | Active | `apps-script/Code.gs`, `app.js` | `Config`, `Data` | v8.0.0 (rozšírené v10.0.0) |
| F-025 | API | `action: 'add'` | Atomické pripočítanie/odpočítanie delty krokov pre deň v 7-dňovom okne s validáciou `0..max_steps` a `opId` deduplikáciou. | Active | `apps-script/Code.gs`, `app.js` | `Data.steps` | v8.0.0 |
| F-026 | API | `action: 'set'` | Nastavenie presnej hodnoty krokov pre povolený deň s validáciou rozsahu a `opId` deduplikáciou. | Active | `apps-script/Code.gs`, `app.js` | `Data.steps` | v8.0.0 |
| F-027 | API | `action: 'setDay'` | Čiastočná aktualizácia dňa (`patch`) vrátane voliteľných stĺpcov `carbs_g`, `fat_g`, `meal_codes`, `note`; prijíma aj odosiela `sleepDuration` aj `sleepDurationMin`. | Active | `apps-script/Code.gs`, `app.js` | `Data` (19 stĺpcov) | v8.0.0 (rozšírené v10.0.0) |
| F-028 | API | `action: 'report'` | Vygeneruje štruktúrovaný súhrn (vrátane `strengthSessionsCount`, `workingSetsCount`, `workingVolumeLoadKg`, `plannedWorkoutsPerWeek`) a offline HTML report pre `days: 14` alebo `30`. | Active | `apps-script/Code.gs`, `apps-script/Report.gs`, `app.js` | `Config`, `Data`, `Sets` | v9.0.0 (rozšírené v10.0.0) |
| F-029 | Backend / Schéma | Header-based mapovanie a extra stĺpce `Data` | Mapovanie riadku 1 bez ohľadu na veľkosť písmen, diakritiku a medzery; nedeštruktívna podpora `carbs_g`, `fat_g`, `meal_codes`, `note` a tolerancia `Body_Measures`. | Active | `apps-script/Code.gs`, `docs/SHEET_SCHEMA.md` | `Data`, `Body_Measures` | v9.0.0 (rozšírené v10.0.0) |
| F-030 | Backend / Config | Hárok `Config` (19 kľúčov, len `A:B`) | Načítanie všetkých 19 kľúčov bez zásahu do stĺpca `C` (`description`); hodnoty v `ScriptProperties` majú prednosť. | Active | `apps-script/Code.gs` | `Config`, `ScriptProperties` | v9.0.0 (19 kľúčov v10.0.0) |
| F-031 | Bezpečnosť | Ochrana API, `serverToken.trim()`, 64 KB limit a 300 `opId` | `STEPS_API_TOKEN` (min. 32 znakov, `.trim()` pred kontrolou aj `constantTimeEqual`), `MAX_PAYLOAD_BYTES = 65536`, `LockService`, 7-dňové okno, sanitizácia vzorcov (`= + - @ \t \r`) a chunkovaná `opId` história (300 záznamov). | Active | `apps-script/Code.gs` | `ScriptProperties` (`STEPS_API_TOKEN`, `STEPS_OP_IDS_*`) | v8.0.0 (64 KB + trim v10.0.0) |
| F-032 | Reporting | Detekcia retenčných skokov váhy (`S/C/Z/A/M`) | Identifikuje skoky `> +0,4 kg` a vykresľuje **všetky** priradené značky (`S`, `C`, `Z`, `A`, `M`) bez orezania v čistom spodnom pruhu pod osou X (bez kolízie s krivkou váhy). | Active | `apps-script/Report.gs` | `weight_kg`, `training_done`, `high_salt_carbs`, `sleep_*`, `alcohol`, `menstruation` | v9.0.0 (opravené v10.0.0) |
| F-033 | Reporting | 7-dňový kĺzavý priemer, `TDEE` a verdikt veta | Kĺzavý priemer váhy (6-dňový lookback), bezpečný odhad `TDEE` (`7 700 kcal/kg`, úroveň spoľahlivosti) a dátami podložená slovenská verdikt veta (`buildVerdictSentence`). | Active | `apps-script/Report.gs` | `weight_kg`, `kcal` | v9.0.0 (verdikt v10.0.0) |
| F-034 | Reporting | Inline SVG grafy (3 grafy) bez kolízií | Rovnomerné ticky osi Y (`_computeNiceAxisTicks`), guard proti prekrývaniu posledných 2 dátumov osi X, biely podklad pod `Cieľ ...` a čiara priemeru obdobia. Nulové externé závislosti. | Active | `apps-script/Report.gs` | `weight_kg`, `steps`, `kcal`, `goal_steps`, `goal_kcal` | v9.0.0 (opravené v10.0.0) |
| F-035 | Reporting | Týždenná tabuľka, sekcia Silový tréning a `@media print` | Ľudské rozsahy dátumov (`9. – 15. 12.`), farebné čipy retencie, jeden dátum na jump karte, stĺpce `workingSetsCount`/`workingVolumeLoadKg`, samostatná sekcia **Silový tréning** s `escapeHtml(...)` a `@media print`. | Active | `apps-script/Report.gs` | `Data`, `Sets` | v9.0.0 (rozšírené v10.0.0) |
| F-036 | Reporting / UI | `reportModalBackdrop` so `Stiahnuť HTML` | Otvorenie `#reportModalBackdrop` (`14 / 30 dní`), súhrn vrátane karty `Silový tréning` cez `textContent`, tlačidlo `Stiahnuť HTML` s nápovedou (`#reportDownloadHint`). Bez `#reportOpenBtn`, `blob:` nového okna ani `<iframe srcdoc>`. | Active | `index.html`, `app.js`, `styles.css` | — | v9.0.0 (zjednodušené v10.0.0) |
| F-037 | Reporting / Bezpečnosť | `ENABLE_EMAIL_REPORT = false` a Drive trigger | Tvrdý bezpečnostný vypínač `var ENABLE_EMAIL_REPORT = false;` blokuje `MailApp.sendEmail` v `generateReportData()` aj `generateWeeklyReport()`. Chyby Drive/Mail sa logujú cez `console.error` bez úniku tajomstiev. | Optional | `apps-script/Report.gs` | `report_folder_id`, `report_email` | v9.0.0 (vypínač v10.0.0) |
| F-038 | Konfigurácia / Tréning | Dynamické `workout_labels`, `training_split` a `coach_tone` | Načítanie klientom definovaných názvov tréningových jednotiek, splitu a počtu tréningov týždenne priamo z hárku `Config` bez úpravy kódu. | Active | `apps-script/Code.gs`, `app.js`, `training.js` | `workout_labels`, `training_split`, `planned_workouts_per_week`, `coach_tone`, `goal_type` | v10.0.0 |
| F-039 | Tréning / Obrazovka | Záložka `Tréning` (`panelTraining` + `training.js`) | Lazy-load `getTraining` pri prvom otvorení tabu, výber jednotky z `Program` alebo vlastný názov/cvik, `Posledne:` hint (len `working` série), dotykové riadky sérií (`working` \| `warmup` \| `backoff` \| `drop`), živý výpočet pracovného objemu a offline drafty. | Active | `index.html`, `training.js`, `styles.css`, `app.js` | `Sets`, `Program`, `steps_pwa_training_v1` | v10.0.0 |
| F-040 | Tréning / UX | Neblokujúci Rest Timer (`restTimerBar`) | Wall-clock časovač (`endsAt`) mimo `.app-scroll`, beží aj pri prepnutí na `Kroky`/`Deň`, tlačidlá `−15s`, `+15s`, pauza/pokračovať, zrušiť; po dosiahnutí 0 spustí `toast` + `vibrate`. | Active | `index.html`, `training.js`, `styles.css` | — | v10.0.0 |
| F-041 | API / Tréning | `action: 'getTraining'` | Načíta `Program` zoskupený podľa `workoutLabel`, `lastByWorkout` a `recentSessions` (default `historyDays = 45`, clamp `7..180`) s metrikami len pre pracovné série. | Active | `apps-script/Code.gs`, `training.js` | `Program`, `Sets`, `Config` | v10.0.0 |
| F-042 | API / Tréning | `action: 'saveTraining'` | Validuje a zapisuje celú tréningovú jednotku do `Sets` (7-dňové okno, `LockService`, `opId` dedup, idempotentný replace podľa `session_id`, `.setNumberFormat('@')` pre `target_reps`, `INVALID_TRAINING`) a synchronizuje `Data`. | Active | `apps-script/Code.gs`, `app.js`, `training.js` | `Sets`, `Data`, `ScriptProperties` | v10.0.0 |
| F-043 | Metodika | **Working Sets Only** & `Data.weight_kg` vs `Sets.load_kg` | `summarizeSets(sets)` a živý súhrn v `training.js` počítajú `Volume Load = Σ(load_kg × reps)` výhradne pre `set_type === 'working'`. `weight_kg` sa nikdy nealiasuje na `load_kg`. | Active | `apps-script/Code.gs`, `apps-script/Report.gs`, `training.js` | `Data.weight_kg`, `Sets.load_kg`, `Sets.set_type` | v10.0.0 |
| F-044 | Backend / Onboarding | `setupTemplate()` a `onOpen()` menu v Sheets | Idempotentná tvorba všetkých 5 hárkov so slovenskými popismi v `Config` stĺpci `C` (bez prepisovania existujúcich dát), generovanie 48-znakového `STEPS_API_TOKEN` iba ak chýba/`< 32` (nikdy sa nevracia ani neloguje) a vlastné menu `Kroky & Deň`. | Active | `apps-script/Code.gs` | `Config`, `Data`, `Sets`, `Program`, `Body_Measures`, `ScriptProperties` | v10.0.0 |
| F-045 | Architektúra | Bridge `window.KrokyApp` / `window.KrokyTraining` | Čisté oddelenie hlavného shellu (`app.js`) a tréningového modulu (`training.js`) bez zásahu do `localStorage` kľúčov jadra. | Active | `app.js`, `training.js` | `steps_pwa_training_v1` | v10.0.0 |
| F-046 | Hosting | GitHub Pages hygiena (`.nojekyll` a `./` cesty) | Prázdny `.nojekyll` súbor v koreni, relatívne `./` cesty v PWA a `.gitignore` pravidlá (`.impeccable/`, `*-report*.html`, `exports/`). | Active | `.nojekyll`, `.gitignore`, `index.html`, `sw.js`, `manifest.json` | — | v10.0.0 |
| F-047 | Onboarding | Import lokálnej konfigurácie cez zdieľaný JSON/QR | Rýchle predvyplnenie `/exec` URL v `setupView` bez ručného kopírovania (tajný token sa stále vkladá manuálne mimo repozitára). | Planned | `index.html`, `app.js` | `steps_pwa_config_v1` | — |
| F-048 | Retencia používateľa | Jemná lokálna pripomienka ranného zápisu | Voliteľná notifikácia/vizuálny odznak v PWA pre ranné odváženie a meranie týždenného obvodu pupka. | Planned | `app.js`, `sw.js` | `steps_pwa_config_v1` | — |

---

## Changelog

| Dátum | Verzia | Zmena | Dotknuté ID |
| :--- | :--- | :--- | :--- |
| 2026-12-26 | `v10.0.0` | Variant C (`01_Klientsky_Tracker_Vzor_v1`): 5 hárkov (`Config` 19 kľúčov + stĺpec `C`, `Data` 19 stĺpcov vr. `carbs_g`/`fat_g`/`meal_codes`/`note`, `Sets` 17 stĺpcov s `load_kg`, `Program` 17 stĺpcov, `Body_Measures` 8 stĺpcov), nová obrazovka `Tréning` (`panelTraining`, `training.js`, lazy-load, offline drafty `steps_pwa_training_v1`, `restTimerBar`, `window.KrokyApp` bridge), API akcie `getTraining` a `saveTraining` (idempotentný `session_id` replace, sync do `Data`), **Working Sets Only**, `setupTemplate()` + `onOpen()` menu, `MAX_PAYLOAD_BYTES = 65536`, `serverToken.trim()`, `ENABLE_EMAIL_REPORT = false`, opravy SVG grafov v `Report.gs` (všetky `S/C/Z/A/M` pod osou X, rovnomerné ticky, anti-kolízia osi X, biely podklad `Cieľ`, čiara priemeru, slovenský verdikt, sekcia Silový tréning), `Stiahnuť HTML` bez `#reportOpenBtn`, `kroky-shell-v10`, `.nojekyll`. | F-002, F-008, F-021 až F-038, F-039 až F-046 |
| 2026-12-22 | `v9.0.0` | Refaktor na modulárnu single-client šablónu: header-based `Code.gs` s `v8` aliasmi a `sleep_duration_min` normalizáciou, hárok `Config`, chunkovaná `opId` história (300 záznamov), `MODULE_REGISTRY` (7 predvolených + 3 voliteľné moduly), `kcal`, `retention_flags`, týždenný `navel_cm`, kompaktná 2-stĺpcová `.simple-grid` mriežka, `Report.gs` s retenčnými značkami `S/C/Z/A/M` (`> +0,4 kg`), TDEE odhadom, 3 inline SVG grafmi, týždennou tabuľkou pre Gemini Notebook, `@media print`, `Report` modál bez `iframe srcdoc` a bump cache na `kroky-shell-v9`. | F-009 až F-017, F-020, F-023, F-024, F-027 až F-037 |
| 2026-12-22 | `v8.0.0` | Východisková funkčná verzia PWA (`kroky-shell-v8`): `setupView`, `Kroky`, `Deň` (`Jednoduché` + `Podrobné` + spodný editor), `weight`, `sleep`, `resting_hr`, `training`, offline fronta s `opId`, 4 `localStorage` kľúče, oslavné animácie, `Toast + Undo`, `overlayStack`, základné API (`get`, `add`, `set`, `setDay`). | F-001 až F-008, F-013, F-015 až F-019, F-021 až F-027, F-031 |

---

## Bezpečnostné a UX pravidlá

- **CSP a XSS ochrana:** `index.html` zachováva prísnu hlavičku `Content-Security-Policy` bez `'unsafe-inline'`. Žiadne `style=`, `on*=`, `<style>`, inline `<script>`, `<iframe>` ani `srcdoc`. Serverové dáta sa v PWA vykresľujú cez `textContent` a v HTML reporte cez `escapeHtml(...)` (vrátane textov zo `Sets`). Report sa exportuje cez `Stiahnuť HTML` (bez `#reportOpenBtn`).
- **Ochrana tajomstiev:** `STEPS_API_TOKEN` (min. 32 znakov, `serverToken.trim()`) je uložený výhradne v `PropertiesService.getScriptProperties()` a lokálne v prehliadači klienta (`steps_pwa_config_v1`). HTML report ani repozitár nikdy neobsahujú token, `/exec` URL, Spreadsheet ID, e-mail ani osobné údaje.
- **Vypnuté automatické e-maily:** V `apps-script/Report.gs` platí tvrdý vypínač `ENABLE_EMAIL_REPORT = false`.
- **Konzistencia layoutu a 5 `localStorage` kľúčov:** fixný `.app-shell` (`position: fixed; inset: 0;`), `.bottom-nav` v normálnom flex toku, žiadne `column-reverse`, `row-reverse`, záporné marginy, CSS `order`, `100dvh`, `100vh` ani kurzíva. Paleta: `#F5F5F2`, `#FFFFFF`, `#141413`, `#186A4B`, `#B47812`, `#B42318`. Názvy 5 `localStorage` kľúčov sú nemenné (`steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1`, `steps_pwa_training_v1`).
- **Metodika a bezpečnosť Google Sheets:** `Code.gs` číta v `Config` len `A:B` (stĺpec `C` nedotknutý), nikdy deštruktívne nemení hlavičky, sanitizuje formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`), nastavuje `.setNumberFormat('@')` pre `date` a `target_reps`, striktne oddeľuje `Data.weight_kg` od `Sets.load_kg` a počíta objem výhradne z pracovných sérií (**Working Sets Only**).
