# Schéma Google Sheet (`Kroky & Deň` v10.0.0 — Variant C)

Tento dokument popisuje kanonickú schému **`01_Klientsky_Tracker_Vzor_v1`** so **7 hárkami** (`Config`, `Data`, `Sets`, `Program`, `Body_Measures`, `Settings_History`, `Coach_Summary`), podporovaným **3-osovým profilom klienta**, pravidlami **`11/14`**, **`5+2`** a **`hybrid_anchors`**, aliasmi z verzií `v8`/`v9`, validačnými rozsahmi, metodikou *Working Sets Only*, nastavením `ScriptProperties` a samostatnou **sprievodnou externou databázou potravín a snackov** pre Gemini Notebook.

---

## 1. Hárok `Config` (`A = key`, `B = value`, `C = description`)

Apps Script číta **výlučne stĺpce `A:B`**. Stĺpec `C` (`description`) je určený pre človeka ako stručné vysvetlenie kľúča v slovenčine a backend ho **nikdy** nemodifikuje ani neprepisuje. Prvý riadok môže obsahovať hlavičku (`key` | `value` | `description`). Ak je rovnaký kľúč nastavený aj v `ScriptProperties`, hodnota v `ScriptProperties` má vyššiu prioritu.

### Kanonické kľúče (29 kľúčov)

| # | Kľúč (`A`) | Predvolená hodnota | Validácia / popis |
| ---: | :--- | :--- | :--- |
| 1 | `client_label` | `""` | Zobrazované označenie klienta v UI a reportoch (max. 60 znakov). |
| 2 | `timezone` | `Europe/Bratislava` | Časové pásmo (IANA) pre výpočet dnešného dňa a formátovanie času. |
| 3 | `coach_tone` | `kombinovany` | Preferovaný tón komunikácie pre kouča: `kombinovany` \| `podporny` \| `analyticky` \| `ultra_prisny`. |
| 4 | `goal_type` | `rekompozicia` | Typ cieľa klienta (napr. `redukcia`, `rekompozicia`, `udrziavanie`, `naberanie`). |
| 5 | `start_weight_kg` | `""` | Východisková hmotnosť klienta v kg (voliteľné). |
| 6 | `target_weight_kg` | `""` | Cieľová hmotnosť klienta v kg (voliteľné). |
| 7 | `height_cm` | `""` | Výška klienta v cm (voliteľné). |
| 8 | `birth_year` | `""` | Rok narodenia (voliteľné). |
| 9 | `sex` | `""` | Biologický profil pre kontext reportu (voliteľné). |
| 10 | `goal_steps` | `10000` | Denný cieľ krokov (`100..100000`, ohraničený hodnotou `max_steps`). |
| 11 | `max_steps` | `100000` | Horná hranica krokov pre validáciu (`1000..500000`). |
| 12 | `goal_kcal` | `2200` | Denný cieľ kalórií pre deficit / základný režim (`500..12000`). |
| 13 | `maintenance_kcal` | `""` | Odhadovaný strop kalórií pre udržiavacie dni v režime `5_2_maintenance` (`500..12000`, voliteľné). |
| 14 | `protein_min_g` | `""` | Spodná hranica denného rozsahu bielkovín v g (voliteľné). |
| 15 | `protein_max_g` | `""` | Horná hranica denného rozsahu bielkovín v g (voliteľné). |
| 16 | `goal_protein_g` | `150` | Jednočíselný denný cieľ bielkovín (`20..500`), ak nie je zadaný rozsah. |
| 17 | `enabled_modules` | `steps,weight,sleep,training,kcal,retention_flags,navel_cm` | Zoznam zapnutých modulov oddelených čiarkou. Povolené ID (10): `steps`, `weight`, `sleep`, `training`, `kcal`, `retention_flags`, `navel_cm`, `protein_g`, `resting_hr`, `menstruation`. |
| 18 | `activity_profile` | `steps_only` | Pohybová os 3-osového profilu: `gym` \| `home_light` \| `steps_only` \| `other_sport`. |
| 19 | `diet_mode` | `flat` | Stravovací režim (2. os): `flat` \| `carb_cycling` \| `5_2_maintenance`. |
| 20 | `meal_structure` | `hybrid_anchors` | Štruktúra jedál (3. os): `batch_exact` \| `hybrid_anchors` \| `family_flexible`. |
| 21 | `restaurant_lunch_mode` | `none` | Režim reštauračných obedov: `none` \| `occasional` \| `regular`. |
| 22 | `restaurant_lunch_per_week` | `0` | Očakávaný počet reštauračných obedov za týždeň (celé číslo `0..14`). |
| 23 | `adherence_min_days_14` | `11` | Minimálny počet dní v režime za posledných 14 dní pred kalibráciou kcal (celé číslo `1..14`, pravidlo **`11/14`**). |
| 24 | `whey_available` | `false` | Boolean označujúci, či má klient k dispozícii proteínový prášok (vplýva na výber snackov). |
| 25 | `planned_workouts_per_week` | `3` | Plánovaný počet silových tréningov za týždeň (celé číslo `0..14`). |
| 26 | `training_split` | `Full Body` | Stručné pomenovanie tréningového rozdelenia. |
| 27 | `workout_labels` | `Full Body A,Full Body B,Full Body C` | CSV zoznam názvov tréningových jednotiek (sanitizované texty). |
| 28 | `report_folder_id` | `""` | Voliteľné ID priečinka na Google Drive pre ukladanie HTML reportov. |
| 29 | `report_email` | `""` | Voliteľný e-mail príjemcu reportu. **Poznámka:** kým je v `Report.gs` nastavené `ENABLE_EMAIL_REPORT = false`, e-mail sa nikdy neodošle. |

> **Bezpečnostná zásada:** `STEPS_API_TOKEN` sa **nikdy** nečíta z hárku `Config` ani z `Data`.

---

## 2. Hárok `Data` — 31 kanonických hlavičiek (riadok 1)

Apps Script vyhľadáva stĺpce **výlučne podľa názvu hlavičky v riadku 1** (bez ohľadu na veľkosť písmen, diakritiku, medzery, pomlčky, lomky a podčiarkovníky). Nikdy nepoužíva napevno zadané indexy stĺpcov. **Prázdna číselná bunka sa parsuje vždy ako `null`, nikdy ako `0`.**

### Core stĺpce (12 stĺpcov)

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis | Aliasy (`v8`/`v9`) |
| --- | --- | --- | --- | --- |
| `date` | Text (`YYYY-MM-DD`) / Date | Platný kalendárny dátum | Primárny kľúč dňa (zapisovaný s `.setNumberFormat('@')`). | `datum`, `dátum`, `day`, `date_key` |
| `steps` | Celé číslo | `0` – `max_steps` (predvolene `100000`) | Počet krokov za deň. | `kroky`, `step_count` |
| `weight_kg` | Desatinné číslo (1 des.) | `30.0` – `250.0` (alebo `null`) | **Telesná hmotnosť** (ranné váženie v kg). Striktne oddelené od `Sets.load_kg`. | `weight`, `hmotnost`, `hmotnosť`, `vaha`, `váha` |
| `sleep_duration_min` | Celé číslo (minúty) | `0` – `1439` (alebo `null`) | Dĺžka spánku v minútach. API vracia `sleepDuration` (`"H:MM"`) aj `sleepDurationMin`. | `sleep_duration`, `sleep_min`, `spanok`, `spánok`, `dlzka_spanku`, `dĺžka spánku` |
| `sleep_quality` | Celé číslo | `1` – `5` (alebo `null`) | Subjektívna kvalita spánku. | `kvalita_spanku`, `kvalita spánku`, `kvalita` |
| `training_done` | Boolean | `TRUE` / `FALSE` | Príznak vykonaného tréningu/pohybu (automaticky `TRUE` pri `saveTraining` a `saveActivity`). | `training`, `trening`, `tréning` |
| `activity_type` | Enum (text) | `Relax` \| `Silový trening` \| `Kardio` \| `Domáci pohyb` \| `Iný šport` | Typ hlavnej dennej aktivity (`ALLOWED_ACTIVITIES`). | `activity`, `aktivita`, `typ_aktivity` |
| `workout_label` | Text | max. 60 znakov (sanitizovaný) | Názov tréningovej jednotky (ochrana proti formula injection). | `workout`, `trening_label`, `typ_treningu` |
| `kcal` | Celé číslo | `0` – `12000` (alebo `null`) | Denný príjem energie v kcal. | `calories`, `kalorie`, `kalórie`, `prijem_kcal` |
| `high_salt_carbs` | Boolean | `TRUE` / `FALSE` | Retenčný príznak: viac soli alebo sacharidov (značka `C`). | `salt_carbs`, `sol_sacharidy`, `soľ/sacharidy` |
| `alcohol` | Boolean | `TRUE` / `FALSE` | Retenčný príznak: alkohol (značka `A`). | `alkohol` |
| `navel_cm` | Desatinné číslo (1 des.) | `40.0` – `200.0` (alebo `null`) | Týždenné meranie obvodu pupka v cm. | `waist_cm`, `obvod_pupka`, `pupok_cm` |

### Voliteľné a rozšírené stĺpce z `v9`/`v10` (7 stĺpcov)

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis | Aliasy |
| --- | --- | --- | --- | --- |
| `protein_g` | Celé číslo | `0` – `500` (alebo `null`) | Denný príjem bielkovín v gramoch. | `protein`, `bielkoviny`, `bielkoviny_g` |
| `resting_hr_bpm` | Celé číslo | `30` – `160` (alebo `null`) | Pokojová srdcová frekvencia (bpm). | `resting_hr`, `hr`, `tep`, `pokojovy_tep`, `pokojový tep` |
| `menstruation` | Boolean | `TRUE` / `FALSE` | Voliteľný retenčný príznak: cyklus (značka `M`). | `cycle`, `cyklus`, `menstruacia`, `menštruácia` |
| `carbs_g` | Celé číslo | `0` – `1500` (alebo `null`) | Denný príjem sacharidov v gramoch (`carbsG`). | `carbs`, `sacharidy`, `sacharidy_g` |
| `fat_g` | Celé číslo | `0` – `500` (alebo `null`) | Denný príjem tukov v gramoch (`fatG`). | `fat`, `tuky`, `tuky_g` |
| `meal_codes` | Text | max. 120 znakov (sanitizovaný) | Kódy jedál alebo snackov (`mealCodes`). | `meals`, `kody_jedal` |
| `note` | Text | max. 400 znakov (sanitizovaný) | Voľná denná poznámka (`note`). Ak stĺpec chýba v staršom hárku `Data`, automaticky sa doplní na koniec hlavičky bez posunu existujúcich stĺpcov. | `poznamka`, `poznámka`, `notes` |

### Nové profilové stĺpce `v10.0.0` pre `5+2`, `hybrid_anchors` a pohyb (12 stĺpcov)

Tieto stĺpce sa zakladajú cez `setupTemplate()` na konci hlavičky `Data` a na starších hárkoch sa dopĺňajú nedeštruktívne až pri prvom zápise.

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis |
| --- | --- | --- | --- |
| `day_kind` | Enum (text `@`) | `deficit` \| `maintenance` \| `off_regime` | Klasifikácia dňa pre režim `5_2_maintenance` a pravidlo `11/14`. |
| `anchor_breakfast` | Enum (text `@`) | `anchor` \| `estimate` \| `none` | Stav raňajkovej kotvy v štruktúre `hybrid_anchors`. |
| `anchor_dinner` | Enum (text `@`) | `anchor` \| `estimate` \| `none` | Stav večernej kotvy v štruktúre `hybrid_anchors`. |
| `lunch_source` | Enum (text `@`) | `home_anchor` \| `restaurant` \| `estimate` \| `none` | Zdroj obeda (`restaurant` aktivuje konzervatívny odhad rozsahu). |
| `lunch_flags` | Text (`@`, CSV) | CSV z: `soup`, `fried`, `sauce_fat`, `sweet_drink`, `alcohol_drink`, `dessert_snack` | Značky zloženia reštauračného obeda (`ALLOWED_LUNCH_FLAGS`). |
| `lunch_menu_note` | Text (`@`) | max. 120 znakov (sanitizovaný) | Krátky popis jedla z menu; v HTML reporte prechádza cez `escapeHtml(...)`. |
| `kcal_low` | Celé číslo | `0` – `12000` (alebo `null`) | Spodný okraj odhadnutého kalorického pásma dňa/obeda. |
| `kcal_high` | Celé číslo | `0` – `12000` (alebo `null`) | Horný okraj odhadnutého kalorického pásma dňa/obeda. |
| `kcal_confidence` | Enum (text `@`) | `high` \| `mixed` \| `low` | Úroveň istoty odhadu kalórií dňa (`mixed` ak obe kotvy sú `anchor`). |
| `activity_duration_min` | Celé číslo | `1` – `600` (alebo `null`) | Trvanie ľahkého/iného pohybu (`saveActivity`). |
| `activity_effort` | Celé číslo | `1` – `5` (alebo `null`) | Subjektívna náročnosť pohybu. Retenčný kód **`S`** sa aktivuje **len** pre `'Silový trening'` alebo `activity_effort >= 4`. |
| `activity_pain_note` | Text (`@`) | max. 200 znakov (sanitizovaný) | Poznámka k bolesti alebo obmedzeniu; v reporte escapovaná cez `escapeHtml(...)`. |

### Konštanty odhadu reštauračného obeda (`hybrid_anchors`)

- **`RESTAURANT_LUNCH_BASE`:** `{ low: 550, high: 750 }` kcal
- **`RESTAURANT_LUNCH_FLAG_ADDONS`:**
  - `soup`: `+120` až `+220` kcal
  - `fried`: `+200` až `+350` kcal
  - `sauce_fat`: `+120` až `+250` kcal
  - `sweet_drink`: `+140` až `+220` kcal
  - `alcohol_drink`: `+150` až `+280` kcal
  - `dessert_snack`: `+200` až `+350` kcal
- **Konzervatívna hodnota (`conservativeKcal`):** `Math.round(low + (high - low) * 0.75)` (75. percentil pásma), istota `low` (alebo `mixed` pri domácich kotvách raňajok aj večere).

### Špeciálne spracovanie `sleep_duration_min` (spätná kompatibilita z `v8`)

Funkcia `parseSleepDuration(...)` bezpečne rozpozná historické formáty:
- **Celé číslo v minútach** (`0..1439`), napr. `450` → `"7:30"` / `450` min.
- **Reťazec `"H:MM"`** (príp. `"H:MM:SS"`), napr. `"7:30"` → `"7:30"` / `450` min.
- **Google Sheets `Date` objekt** (epoch `1899-12-30` pre bunky formátované ako čas), prepočítaný cez `Utilities.formatDate(val, timezone, 'H:mm')`.
- **Desatinný zlomok dňa** (`0 < n < 1`), napr. `0.3125` → `Math.round(0.3125 * 1440) = 450` min.

---

## 3. Hárok `Sets` — 17 kanonických hlavičiek (1 riadok = 1 séria)

> **Kritické rozlíšenie:** V hárku `Data` znamená `weight_kg` **telesnú hmotnosť**. V hárku `Sets` sa pre externú záťaž na cviku používa výhradne stĺpec **`load_kg`**. Backend **nikdy nealiasuje** `weight_kg` na `load_kg`.

| # | Kanonický názov | Typ | Rozsah / validácia | Popis |
| ---: | :--- | :--- | :--- | :--- |
| 1 | `date` | Text (`YYYY-MM-DD`) | 7-dňové okno pri zápise | Dátum tréningu (formát bunky `@`). |
| 2 | `session_id` | Text | max. 80 znakov (sanitizovaný) | Jednoznačný identifikátor sedenia; opakované uloženie rovnakého `session_id` nahradí existujúce riadky bez duplicít. |
| 3 | `workout_label` | Text | max. 60 znakov (sanitizovaný) | Názov tréningovej jednotky (napr. `Full Body A`). |
| 4 | `exercise_order` | Celé číslo | `1` – `99` | Poradie cviku v tréningu. |
| 5 | `exercise_name` | Text | max. 80 znakov (sanitizovaný) | Názov cviku. |
| 6 | `muscle_group` | Text | max. 40 znakov (sanitizovaný) | Hlavná svalová partia. |
| 7 | `equipment` | Text | max. 60 znakov (sanitizovaný) | Typ vybavenia (voľná činka, jednoručky, kladka, stroj, vlastná váha…). |
| 8 | `equipment_setting` | Text | max. 60 znakov (sanitizovaný) | Poznámka k nastaveniu stanovišťa/polohy. |
| 9 | `set_type` | Enum (text) | `working` \| `warmup` \| `backoff` \| `drop` | Typ série (rozhoduje o započítaní do pracovného objemu). |
| 10 | `set_no` | Celé číslo | `1` – `99` | Poradové číslo série v rámci cviku. |
| 11 | `load_kg` | Desatinné číslo (1 des.) | `0` – `500` | **Záťaž v kg** pre danú sériu (`0` pri cvikoch s vlastnou váhou). |
| 12 | `reps` | Celé číslo | `0` – `200` | Skutočný počet opakovaní. |
| 13 | `target_reps` | Text | max. 30 znakov, formát `@` | Cieľový rozsah opakovaní (napr. `"8-10"`; `.setNumberFormat('@')` bráni premene na dátum). |
| 14 | `rir` | Desatinné číslo (1 des.) | `0` – `10` (alebo `null`) | Opakovania v zálohe (Reps in Reserve). |
| 15 | `rpe` | Desatinné číslo (1 des.) | `1` – `10` (alebo `null`) | Subjektívna náročnosť série (Rate of Perceived Exertion). |
| 16 | `rest_sec` | Celé číslo | `0` – `1200` (alebo `null`) | Dĺžka pauzy po sérii v sekundách. |
| 17 | `note` | Text | max. 200 znakov (sanitizovaný) | Poznámka k sérii. |

### Metodika: Working Sets Only

- **Pracovný objem (`Volume Load`):** `Σ(load_kg × reps)` sa počíta **výhradne** pre riadky s **`set_type === 'working'`**.
- Série `warmup`, `backoff` a `drop` sa plne ukladajú do hárku `Sets`, **no nezapočítavajú sa** do `workingSetsCount`, `workingVolumeKg` / `workingVolumeLoadKg`, `Coach_Summary` ani do kompaktného prehľadu `Posledne:` v PWA.
- Pri úspešnom `saveTraining` backend automaticky synchronizuje príslušný deň v hárku `Data` (`training_done = TRUE`, `activity_type = 'Silový trening'`, `workout_label = session.workoutLabel`).

---

## 4. Hárok `Program` — 17 kanonických hlavičiek

Definuje šablónu tréningových jednotiek, ktorú `action: 'getTraining'` číta pre obrazovku `Tréning` (`panelTraining`) v profile `gym`.

| # | Kanonický názov | Popis |
| ---: | :--- | :--- |
| 1 | `workout_label` | Názov jednotky (napr. `Full Body A`), podľa ktorého sa cviky zoskupujú. |
| 2 | `planned_day` | Plánovaný deň v týždni alebo poradie jednotky. |
| 3 | `exercise_order` | Poradie cviku v jednotke (`1..99`). |
| 4 | `exercise_name` | Názov cviku. |
| 5 | `muscle_group` | Hlavná svalová partia. |
| 6 | `equipment` | Typ vybavenia. |
| 7 | `equipment_setting` | Odporúčané nastavenie stanovišťa. |
| 8 | `warmup_rule` | Odporúčanie na rozcvičenie pred pracovnými sériami. |
| 9 | `target_sets` | Cieľový počet pracovných sérií. |
| 10 | `target_reps` | Cieľový rozsah opakovaní (text s formátom `@`, napr. `"8-10"`). |
| 11 | `target_rir` | Cieľové `RIR`. |
| 12 | `target_rpe` | Cieľové `RPE`. |
| 13 | `rest_sec` | Odporúčaná pauza v sekundách (napája `#restTimerBar`). |
| 14 | `tempo` | Odporúčané tempo opakovania (napr. `3-1-1-0`). |
| 15 | `progression_rule` | Pravidlo progresie záťaže/opakovaní. |
| 16 | `alternative_exercise` | Náhradný cvik pri obsadenom vybavení alebo diskomforte. |
| 17 | `note` | Poznámka kouča k technike. |

---

## 5. Hárok `Body_Measures` — 8 kanonických hlavičiek

Rozšírený archív telesných obvodov v cm.

| # | Kanonický názov | Typ | Popis |
| ---: | :--- | :--- | :--- |
| 1 | `date` | Text (`YYYY-MM-DD`) | Dátum merania. |
| 2 | `navel_cm` | Desatinné číslo | Obvod cez pupok (cm). |
| 3 | `waist_narrow_cm` | Desatinné číslo | Obvod najužšieho miesta pásu (cm). |
| 4 | `chest_cm` | Desatinné číslo | Obvod hrudníka (cm). |
| 5 | `hips_cm` | Desatinné číslo | Obvod bokov (cm). |
| 6 | `arm_r_cm` | Desatinné číslo | Obvod pravej paže (cm). |
| 7 | `thigh_r_cm` | Desatinné číslo | Obvod pravého stehna (cm). |
| 8 | `note` | Text | Poznámka k podmienkam merania. |

---

## 6. Hárok `Settings_History` — 4 kanonické hlavičky

Chronologická história zmien nastavení klienta. Funkcia `resolveSettingsForDate(dateKey, cfg, historyRows)` vyberie pre každý kľúč najnovší záznam s `effective_from <= dateKey`, takže zmena `goal_kcal`, `protein_min_g`, `protein_max_g`, `activity_profile`, `diet_mode`, `maintenance_kcal`, `adherence_min_days_14` alebo `enabled_modules` dnes **nikdy neprepisuje staré týždne**.

| # | Kanonický názov | Typ | Popis |
| ---: | :--- | :--- | :--- |
| 1 | `effective_from` | Text (`YYYY-MM-DD`, formát `@`) | Dátum, od ktorého zmena platí. |
| 2 | `key` | Text (`@`) | Názov kľúča z `Config` (napr. `goal_kcal`, `activity_profile`, `diet_mode`). |
| 3 | `value` | Text (`@`) | Nová hodnota kľúča. |
| 4 | `note` | Text (`@`) | Dôvod zmeny (napr. kalibrácia po splnení `11/14`). |

---

## 7. Hárok `Coach_Summary` — 4 kanonické hlavičky

Automaticky obnovovaný čistý analytický súhrn vypočítaný funkciou `computeCoachSummary(...)` a zapísaný cez `writeCoachSummarySheet(...)` (pri zápise `setDay`, `saveTraining`, `saveActivity`, cez API `action: 'refreshCoachSummary'` alebo z menu Sheets **`Obnoviť Coach Summary`**). Tento hárok je **hlavným zdrojom dát pre Gemini Notebook** namiesto surových hárkov `Data` a `Sets`.

| # | Kanonický názov | Typ | Popis |
| ---: | :--- | :--- | :--- |
| 1 | `section` | Text (`@`) | Logická skupina metriky (napr. `profile`, `trend`, `adherence_11_14`, `lunch`, `protein`, `activity`). |
| 2 | `metric` | Text (`@`) | Názov metriky (napr. `inRegimeDays14`, `calibrationAllowed`, `suspectedLunchUnderestimation`, `proteinStatus`). |
| 3 | `value` | Text (`@`) | Vypočítaná hodnota metriky. |
| 4 | `context` | Text (`@`) | Stručné ľudské vysvetlenie alebo podmienka platnosti. |

---

## 8. Sprievodná externá databáza potravín a snackov (3 hárky)

> **Rozsah a napojenie:** Táto databáza je **samostatný sprievodný Google Sheet** pripojený voliteľne cez `FOOD_DB_SPREADSHEET_ID` v `ScriptProperties` (nie je súčasťou 7-hárkového trackera a nikdy nesmie zapisovať do `Data`). Hárok `Potraviny` podporuje klientske čítanie (`action: 'getFoods'`), priamy zápis od riadku 78+ (`action: 'submitFood'`) a úpravu existujúcich riadkov (`action: 'updateFood'`, párovanie cez `food_id` alebo fallback na `potravina` + `jednotka` s backfillom `food_id`, bez mazania a bez prepisu stĺpca `H` `kcal_balenie`).

Obsahuje 3 hárky:

### 8.1 Hárok `Potraviny`

Zoznam preferovaných, bežných aj záložných potravín klienta (18 stĺpcov `A..R`). Riadky 78+ majú v šablóne predformátované rozbaľovacie zoznamy (`I–L`) a vzorec v stĺpci `H` (`kcal_balenie`), preto backend zapisuje priamo cez `findFirstEmptyPotravinyRow()` (prvá prázdna bunka v stĺpci `B` `potravina` od riadku **78**), **bez** `appendRow()` na koniec a **bez** schvaľovacieho stavu `pending`. Zápis prebieha po jednotlivých bunkách, takže vzorec v stĺpci `H` (`kcal_balenie`) ostáva vždy nedotknutý. `readPotravinyRows()` ignoruje riadky s prázdnou bunkou v stĺpci `B`.

| Stĺpec | Hlavička | Typ / povolené hodnoty | Poznámka |
| :---: | :--- | :--- | :--- |
| A | `kategoria` | text | Existujúca kategória (PWA ju neprepisuje). |
| B | `potravina` | text (`@`, 2–80 znakov) | Názov potraviny (sanitizovaný proti formula injection); určuje prvý voľný riadok od r. 78. |
| C | `bielkoviny` | číslo / prázdne | `0–200` g (max. 1 desatinné miesto); prázdne = `null`. |
| D | `sacharidy` | číslo / prázdne | `0–200` g (max. 1 desatinné miesto); prázdne = `null`. |
| E | `tuky` | číslo / prázdne | `0–200` g (max. 1 desatinné miesto); prázdne = `null`. |
| F | `kcal` | číslo / prázdne | `0–2000` (celé číslo); prázdne = `null`. |
| G | `velkost_balenia` | číslo / prázdne | Voliteľná veľkosť balenia `0,1–10 000` (g/ml/ks); prázdne = `null`. |
| H | `kcal_balenie` | **vzorec** | **Nikdy neprepisovať** — vzorec v Google Sheete ostáva zachovaný. |
| I | `status` | `preferujem` \| `ok` \| `zaloha` \| `nejem` \| prázdne | Voliteľná preferencia klienta (bez `pending`). |
| J | `jednotka` | `100g` \| `100ml` \| `1ks` | Jednotka nutričných hodnôt (`@`). |
| K | `rola` | text (`@`) | Funkcia potraviny v jedálničku (napr. bielkovinová kotva). |
| L | `zero_waste_pravidlo` | `cele_balenie` \| `po_kusoch` \| `gramaz_zo_zasob` \| `zanedbatelne` | Voliteľné zero-waste pravidlo (`@`). |
| M | `obchod` | text (`@`) | Typický obchod alebo dostupnosť pre klienta. |
| N | `poznamka` | text | Existujúca poznámka (PWA ju neprepisuje). |
| O | `food_id` | text (`@`) | Unikátne ID záznamu vygenerované backendom. |
| P | `submitted_at` | text (`@`) | Časová pečiatka zápisu (`yyyy-MM-dd HH:mm`). |
| Q | `submitted_by` | text (`@`) | Označenie odosielateľa (`clientLabel` alebo `Klient`). |
| R | `source` | text (`@`) | Pôvod záznamu (z PWA modálu: `pwa`). |

### 8.2 Hárok `Snacky`

Katalóg rýchlych záchranných a plánovaných snackov s kódmi:
- **Sladké snacky:** **`SW1` – `SW6`**
- **Slané snacky:** **`SA1` – `SA5`**

Kľúčové stĺpce:

| Stĺpec | Popis |
| :--- | :--- |
| `chut` | Chuťový profil (sladké / slané). |
| `pasmo_kcal` | Približné kalorické pásmo snacku. |
| `nahradza` | Čo v jedálničku alebo chute snack prakticky nahrádza. |
| `vyzaduje_whey` | Boolean označujúci závislosť na dostupnosti proteínového prášku (`Config.whey_available`). |

### 8.3 Hárok `Pravidla_AI`

Stručné pravidlá správania pre Gemini Notebook: ľudský tón bez potravinového policajtovania, rešpektovanie zero-waste pravidiel (`cele_balenie`, `po_kusoch`), práca s `SW1–SW6` / `SA1–SA5` a **stop-hranica pre špeciálne alergie alebo intolerancie**.

---

## 9. `ScriptProperties` (tajomstvá a systémový stav)

| Kľúč | Povinné | Popis |
| --- | --- | :--- |
| `STEPS_API_TOKEN` | **Áno** | Tajný Bearer token (min. **32 znakov**). Pred porovnaním cez `constantTimeEqual` backend aplikuje `serverToken.trim()`. Funkcia `setupTemplate()` vygeneruje 48-znakový hex token iba vtedy, ak chýba alebo je kratší ako 32 znakov, a **nikdy** ho nevracia ani neloguje. |
| `SETS_SPREADSHEET_ID` | Voliteľné | ID externého Google Sheetu pre hárok `Sets` (ak klient ukladá tréningové série mimo hlavného trackera). |
| `FOOD_DB_SPREADSHEET_ID` | Voliteľné | ID externého Google Sheetu s databázou potravín (`Potraviny`) pre akcie `getFoods`, `submitFood` a `updateFood`. Formát `/^[a-zA-Z0-9_-]{10,128}$/`; pri chýbaní/neplatnosti vracia `FOOD_DB_NOT_CONFIGURED` / `INVALID_FOOD_DB_ID` / `FOOD_DB_ACCESS_DENIED` bez fallbacku do `Data`. |
| `STEPS_OP_IDS_0`, `STEPS_OP_IDS_1`, … | Automatické | Chunkovaný kruhový buffer pre deduplikáciu posledných **300** `opId` identifikátorov (zdieľaný pre `add`, `set`, `setDay`, `saveTraining`, `saveActivity`, `submitFood` aj `updateFood`). Každý chunk má `< 7500` bajtov. |
| `STEPS_OP_IDS_COUNT` | Automatické | Počet aktívnych `STEPS_OP_IDS_*` chunkov. |
| *(akýkoľvek kľúč z `Config`)* | Voliteľné | Ak je definovaný v `ScriptProperties`, má prednosť pred hodnotou v hárku `Config`. |

---

## 10. Nedeštruktívne migračné a bezpečnostné pravidlá

1. **Idempotentné založenie (`setupTemplate()`):** Vytvorí všetkých **7 hárkov** (`Config`, `Data`, `Sets`, `Program`, `Body_Measures`, `Settings_History`, `Coach_Summary`) so správnymi hlavičkami v riadku 1 a pri `Config` doplní stĺpec `C` (`description`) bez prepisovania existujúcich hodnôt ani existujúceho stĺpca `C`. Spúšťateľné z Google Sheets menu `Kroky & Deň → Pripraviť šablónu hárkov` (`onOpen()`).
2. **Nedeštruktívne čítanie/zápis:** Existujúce hlavičky sa nikdy nepremenúvajú, nepresúvajú ani nemažú. Staršie `v8`/`v9` hárky bez nových stĺpcov či bez `Settings_History` / `Coach_Summary` nesmú zhadzovať `get` ani `setDay`.
3. **Chýbajúci stĺpec pri zápise:** Ak používateľ uloží pole, ktoré ešte nemá stĺpec v riadku 1 hárku `Data`, backend doplní iba chýbajúci kanonický názov na koniec riadka 1.
4. **Bezpečnosť zápisu:** Textové polia prechádzajú sanitizáciou `sanitizeTextForSheet` (prefix `'` pred `=`, `+`, `-`, `@`, `\t`, `\r`, odstránenie riadiacich znakov). Textové bunky a dátumy (vrátane `Sets.target_reps`, `Program.target_reps`, `day_kind`, `anchor_*`, `lunch_*`, `kcal_confidence`, `activity_pain_note`, `Settings_History`, `Coach_Summary`) dostávajú `.setNumberFormat('@')`.
5. **Limity API:** `MAX_PAYLOAD_BYTES = 65536` (64 KB), 7-dňové okno zápisu (`today - 6` až `today`, inak `DATE_NOT_ALLOWED`), `LockService` proti súbežným zápisom.
6. **Tvrdý vypínač e-mailu:** V `apps-script/Report.gs` je `ENABLE_EMAIL_REPORT = false`; kým ostáva `false`, `MailApp.sendEmail` sa nesmie zavolať v žiadnej vetve kódu.
