# Schéma Google Sheet (`Kroky & Deň` v10.0.0 — Variant C)

Tento dokument popisuje kanonickú schému **`01_Klientsky_Tracker_Vzor_v1`** s **5 hárkami** (`Config`, `Data`, `Sets`, `Program`, `Body_Measures`), podporované aliasy z verzií `v8`/`v9`, validačné rozsahy, metodiku *Working Sets Only*, pravidlá migrácie a nastavenie `ScriptProperties` pre Google Apps Script backend (`apps-script/Code.gs`, `apps-script/Report.gs`).

---

## 1. Hárok `Config` (`A = key`, `B = value`, `C = description`)

Apps Script číta **výlučne stĺpce `A:B`**. Stĺpec `C` (`description`) je určený pre človeka ako stručné vysvetlenie kľúča v slovenčine a backend ho **nikdy** nemodifikuje ani neprepisuje. Prvý riadok môže obsahovať hlavičku (`key` | `value` | `description`). Ak je rovnaký kľúč nastavený aj v `ScriptProperties`, hodnota v `ScriptProperties` má vyššiu prioritu.

### Kanonické kľúče (19 kľúčov)

| # | Kľúč (`A`) | Predvolená hodnota | Validácia / popis |
| ---: | :--- | :--- | :--- |
| 1 | `client_label` | `""` | Zobrazované označenie klienta v UI a reportoch (max. 60 znakov). |
| 2 | `timezone` | `Europe/Bratislava` | Časové pásmo (IANA) pre výpočet dnešného dňa a formátovanie času. |
| 3 | `coach_tone` | `vecny` | Preferovaný tón komunikácie / prehľadov pre kouča. |
| 4 | `goal_type` | `rekompozicia` | Typ cieľa klienta (napr. `redukcia`, `rekompozicia`, `udrziavanie`, `naberanie`). |
| 5 | `start_weight_kg` | `""` | Východisková hmotnosť klienta v kg (voliteľné). |
| 6 | `target_weight_kg` | `""` | Cieľová hmotnosť klienta v kg (voliteľné). |
| 7 | `height_cm` | `""` | Výška klienta v cm (voliteľné). |
| 8 | `birth_year` | `""` | Rok narodenia (voliteľné). |
| 9 | `sex` | `""` | Biologický profil pre kontext reportu (voliteľné). |
| 10 | `goal_steps` | `10000` | Denný cieľ krokov (`100..100000`, ohraničený hodnotou `max_steps`). |
| 11 | `max_steps` | `100000` | Horná hranica krokov pre validáciu (`1000..500000`). |
| 12 | `goal_kcal` | `2200` | Denný cieľ kalórií pre reporty (`500..12000`). |
| 13 | `goal_protein_g` | `150` | Denný cieľ bielkovín (`20..500`). |
| 14 | `enabled_modules` | `steps,weight,sleep,training,kcal,retention_flags,navel_cm` | Zoznam zapnutých modulov oddelených čiarkou. Povolené ID (10): `steps`, `weight`, `sleep`, `training`, `kcal`, `retention_flags`, `navel_cm`, `protein_g`, `resting_hr`, `menstruation`. |
| 15 | `planned_workouts_per_week` | `3` | Plánovaný počet silových tréningov za týždeň (celé číslo `0..14`). |
| 16 | `training_split` | `Full Body` | Stručné pomenovanie tréningového rozdelenia. |
| 17 | `workout_labels` | `Full Body A,Full Body B,Full Body C` | CSV zoznam názvov tréningových jednotiek (sanitizované texty). |
| 18 | `report_folder_id` | `""` | Voliteľné ID priečinka na Google Drive pre ukladanie HTML reportov. |
| 19 | `report_email` | `""` | Voliteľný e-mail príjemcu reportu. **Poznámka:** kým je v `Report.gs` nastavené `ENABLE_EMAIL_REPORT = false`, e-mail sa nikdy neodošle. |

> **Bezpečnostná zásada:** `STEPS_API_TOKEN` sa **nikdy** nečíta z hárku `Config` ani z `Data`.

---

## 2. Hárok `Data` — 19 kanonických hlavičiek (riadok 1)

Apps Script vyhľadáva stĺpce **výlučne podľa názvu hlavičky v riadku 1** (bez ohľadu na veľkosť písmen, diakritiku, medzery, pomlčky, lomky a podčiarkovníky). Nikdy nepoužíva napevno zadané indexy stĺpcov.

### Core stĺpce (12 stĺpcov)

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis | Aliasy (`v8`/`v9`) |
| --- | --- | --- | --- | --- |
| `date` | Text (`YYYY-MM-DD`) / Date | Platný kalendárny dátum | Primárny kľúč dňa (zapisovaný s `.setNumberFormat('@')`). | `datum`, `dátum`, `day`, `date_key` |
| `steps` | Celé číslo | `0` – `max_steps` (predvolene `100000`) | Počet krokov za deň. | `kroky`, `step_count` |
| `weight_kg` | Desatinné číslo (1 des.) | `30.0` – `250.0` (alebo prázdne) | **Telesná hmotnosť** (ranné váženie v kg). Striktne oddelené od `Sets.load_kg`. | `weight`, `hmotnost`, `hmotnosť`, `vaha`, `váha` |
| `sleep_duration_min` | Celé číslo (minúty) | `0` – `1439` (alebo prázdne) | Dĺžka spánku v minútach. API vracia `sleepDuration` (`"H:MM"`) aj `sleepDurationMin`. | `sleep_duration`, `sleep_min`, `spanok`, `spánok`, `dlzka_spanku`, `dĺžka spánku` |
| `sleep_quality` | Celé číslo | `1` – `5` (alebo prázdne) | Subjektívna kvalita spánku. | `kvalita_spanku`, `kvalita spánku`, `kvalita` |
| `training_done` | Boolean | `TRUE` / `FALSE` | Príznak vykonaného silového tréningu (automaticky sa nastaví na `TRUE` pri `saveTraining`). | `training`, `trening`, `tréning` |
| `activity_type` | Enum (text) | `Relax` \| `Silový trening` \| `Kardio` | Typ hlavnej dennej aktivity. | `activity`, `aktivita`, `typ_aktivity` |
| `workout_label` | Text | max. 60 znakov (sanitizovaný) | Názov tréningovej jednotky (ochrana proti formula injection). | `workout`, `trening_label`, `typ_treningu` |
| `kcal` | Celé číslo | `0` – `12000` (alebo prázdne) | Denný príjem energie v kcal. | `calories`, `kalorie`, `kalórie`, `prijem_kcal` |
| `high_salt_carbs` | Boolean | `TRUE` / `FALSE` | Retenčný príznak: viac soli alebo sacharidov (značka `C`). | `salt_carbs`, `sol_sacharidy`, `soľ/sacharidy` |
| `alcohol` | Boolean | `TRUE` / `FALSE` | Retenčný príznak: alkohol (značka `A`). | `alkohol` |
| `navel_cm` | Desatinné číslo (1 des.) | `40.0` – `200.0` (alebo prázdne) | Týždenné meranie obvodu pupka v cm. | `waist_cm`, `obvod_pupka`, `pupok_cm` |

### Voliteľné a rozšírené stĺpce (7 stĺpcov)

Tieto stĺpce sú súčasťou šablóny vytváranej cez `setupTemplate()` a na starších hárkoch sa pridávajú nedeštruktívne na koniec riadka 1 až pri prvom zápise.

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis | Aliasy |
| --- | --- | --- | --- | --- |
| `protein_g` | Celé číslo | `0` – `500` (alebo prázdne) | Denný príjem bielkovín v gramoch. | `protein`, `bielkoviny`, `bielkoviny_g` |
| `resting_hr_bpm` | Celé číslo | `30` – `160` (alebo prázdne) | Pokojová srdcová frekvencia (bpm). | `resting_hr`, `hr`, `tep`, `pokojovy_tep`, `pokojový tep` |
| `menstruation` | Boolean | `TRUE` / `FALSE` | Voliteľný retenčný príznak: cyklus (značka `M`). | `cycle`, `cyklus`, `menstruacia`, `menštruácia` |
| `carbs_g` | Celé číslo | `0` – `1500` (alebo prázdne) | Denný príjem sacharidov v gramoch (`carbsG`). | `carbs`, `sacharidy`, `sacharidy_g` |
| `fat_g` | Celé číslo | `0` – `500` (alebo prázdne) | Denný príjem tukov v gramoch (`fatG`). | `fat`, `tuky`, `tuky_g` |
| `meal_codes` | Text | max. 120 znakov (sanitizovaný) | Kódy jedál alebo stravovacie poznámky (`mealCodes`). | `meals`, `kody_jedal` |
| `note` | Text | max. 200 znakov (sanitizovaný) | Voľná denná poznámka (`note`). | `poznamka`, `poznámka`, `notes` |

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
| 14 | `rir` | Desatinné číslo (1 des.) | `0` – `10` (alebo prázdne) | Opakovania v zálohe (Reps in Reserve). |
| 15 | `rpe` | Desatinné číslo (1 des.) | `1` – `10` (alebo prázdne) | Subjektívna náročnosť série (Rate of Perceived Exertion). |
| 16 | `rest_sec` | Celé číslo | `0` – `1200` (alebo prázdne) | Dĺžka pauzy po sérii v sekundách. |
| 17 | `note` | Text | max. 200 znakov (sanitizovaný) | Poznámka k sérii. |

### Metodika: Working Sets Only

- **Pracovný objem (`Volume Load`):** `Σ(load_kg × reps)` sa počíta **výhradne** pre riadky s **`set_type === 'working'`**.
- Série `warmup`, `backoff` a `drop` sa plne ukladajú do hárku `Sets`, aby sa zachovala historia rozcvičky a intenzifikačných techník, **no nezapočítavajú sa** do `workingSetsCount`, `workingVolumeKg` / `workingVolumeLoadKg` ani do kompaktného prehľadu `Posledne:` v PWA.
- Pri úspešnom `saveTraining` backend automaticky synchronizuje príslušný deň v hárku `Data` (`training_done = TRUE`, `activity_type = 'Silový trening'`, `workout_label = session.workoutLabel`).

---

## 4. Hárok `Program` — 17 kanonických hlavičiek

Definuje šablónu tréningových jednotiek, ktorú `action: 'getTraining'` číta pre obrazovku `Tréning` (`panelTraining`). Ak je `Program` prázdny, PWA umožní zadať vlastný názov jednotky a cviky ručne.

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

Rozšírený archív telesných obvodov v cm. Backend toleruje jeho prítomnosť a `setupTemplate()` ho vytvorí automaticky.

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

## 6. `ScriptProperties` (tajomstvá a systémový stav)

| Kľúč | Povinné | Popis |
| --- | --- | :--- |
| `STEPS_API_TOKEN` | **Áno** | Tajný Bearer token (min. **32 znakov**). Pred porovnaním cez `constantTimeEqual` backend aplikuje `serverToken.trim()`. Funkcia `setupTemplate()` vygeneruje 48-znakový hex token iba vtedy, ak chýba alebo je kratší ako 32 znakov, a **nikdy** ho nevracia ani neloguje. |
| `STEPS_OP_IDS_0`, `STEPS_OP_IDS_1`, … | Automatické | Chunkovaný kruhový buffer pre deduplikáciu posledných **300** `opId` identifikátorov (zdieľaný pre `add`, `set`, `setDay` aj `saveTraining`). Každý chunk má `< 7500` bajtov. |
| `STEPS_OP_IDS_COUNT` | Automatické | Počet aktívnych `STEPS_OP_IDS_*` chunkov. |
| *(akýkoľvek kľúč z `Config`)* | Voliteľné | Ak je definovaný v `ScriptProperties`, má prednosť pred hodnotou v hárku `Config`. |

---

## 7. Nedeštruktívne migračné a bezpečnostné pravidlá

1. **Idempotentné založenie (`setupTemplate()`):** Vytvorí chýbajúce/prázdne hárky `Config`, `Data`, `Sets`, `Program`, `Body_Measures` so správnymi hlavičkami v riadku 1 a pri `Config` doplní stĺpec `C` (`description`) bez prepisovania existujúcich hodnôt ani existujúceho stĺpca `C`. Spúšťateľné priamo z Google Sheets menu `Kroky & Deň → Pripraviť šablónu hárkov` (`onOpen()`).
2. **Nedeštruktívne čítanie/zápis:** Existujúce hlavičky sa nikdy nepremenúvajú, nepresúvajú ani nemažú. Stĺpce mimo známeho zoznamu ostávajú nedotknuté.
3. **Chýbajúci stĺpec pri zápise:** Ak používateľ uloží pole (napr. `kcal`, `carbs_g`, `fat_g`, `meal_codes`, `note` alebo voliteľné `protein_g`), ktoré ešte nemá stĺpec v riadku 1 hárku `Data`, backend doplní iba chýbajúci kanonický názov na koniec riadka 1.
4. **Bezpečnosť zápisu:** Textové polia prechádzajú sanitizáciou `sanitizeTextForSheet` (prefix `'` pred `=`, `+`, `-`, `@`, `\t`, `\r`, odstránenie riadiacich znakov). Textové bunky a dátumy (vrátane `Sets.target_reps` a `Program.target_reps`) dostávajú `.setNumberFormat('@')`.
5. **Limity API:** `MAX_PAYLOAD_BYTES = 65536` (64 KB), 7-dňové okno zápisu (`today - 6` až `today`, inak `DATE_NOT_ALLOWED`), `LockService` proti súbežným zápisom.
6. **Tvrdý vypínač e-mailu:** V `apps-script/Report.gs` je `ENABLE_EMAIL_REPORT = false`; kým ostáva `false`, `MailApp.sendEmail` sa nesmie zavolať v žiadnej vetve kódu.
