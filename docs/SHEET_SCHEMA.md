# Schéma Google Sheet (`Kroky & Deň` v9.0.0)

Tento dokument popisuje kanonickú štruktúru hárkov **`Data`** a **`Config`**, podporované aliasy z verzie `v8`, validačné rozsahy, pravidlá migrácie a nastavenie `ScriptProperties` pre Google Apps Script backend (`apps-script/Code.gs`, `apps-script/Report.gs`).

---

## 1. Hárok `Data` — kanonické hlavičky (riadok 1)

Apps Script vyhľadáva stĺpce **výlučne podľa názvu hlavičky v riadku 1** (bez ohľadu na veľkosť písmen, diakritiku, medzery, pomlčky, lomky a podčiarkovníky). Nikdy nepoužíva napevno zadané indexy stĺpcov.

### Core stĺpce (vytvárané automaticky na prázdnom hárku)

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis | `v8` a jazykové aliasy |
| --- | --- | --- | --- | --- |
| `date` | Text (`YYYY-MM-DD`) / Date | Platný kalendárny dátum | Primárny kľúč dňa (zapisovaný ako text s `'`). | `datum`, `dátum`, `day`, `date_key` |
| `steps` | Celé číslo | `0` – `max_steps` (predvolene `100000`) | Počet krokov za deň. | `kroky`, `step_count` |
| `weight_kg` | Desatinné číslo (1 des.) | `30.0` – `250.0` (alebo prázdne) | Ranná hmotnosť v kg. | `weight`, `hmotnost`, `hmotnosť`, `vaha`, `váha` |
| `sleep_duration_min` | Celé číslo (minúty) | `0` – `1439` (alebo prázdne) | Dĺžka spánku v minútach. API vracia `sleepDuration` (`"H:MM"`) aj `sleepDurationMin`. | `sleep_duration`, `sleep_min`, `spanok`, `spánok`, `dlzka_spanku`, `dĺžka spánku` |
| `sleep_quality` | Celé číslo | `1` – `5` (alebo prázdne) | Subjektívna kvalita spánku. | `kvalita_spanku`, `kvalita spánku`, `kvalita` |
| `training_done` | Boolean | `TRUE` / `FALSE` | Príznak, či bol vykonaný silový tréning. | `training`, `trening`, `tréning` |
| `activity_type` | Enum (text) | `Relax` \| `Silový trening` \| `Kardio` | Typ hlavnej dennej aktivity. | `activity`, `aktivita`, `typ_aktivity` |
| `workout_label` | Text | max. 60 znakov (sanitizovaný) | Názov/poznámka k tréningu (ochrana proti formula injection). | `workout`, `trening_label`, `typ_treningu` |
| `kcal` | Celé číslo | `0` – `12000` (alebo prázdne) | Denný príjem energie v kcal. | `calories`, `kalorie`, `kalórie`, `prijem_kcal` |
| `high_salt_carbs` | Boolean | `TRUE` / `FALSE` | Retenčný príznak: viac soli alebo sacharidov (značka `C`). | `salt_carbs`, `sol_sacharidy`, `soľ/sacharidy` |
| `alcohol` | Boolean | `TRUE` / `FALSE` | Retenčný príznak: alkohol (značka `A`). | `alkohol` |
| `navel_cm` | Desatinné číslo (1 des.) | `40.0` – `200.0` (alebo prázdne) | Týždenné meranie obvodu pupka v cm. | `waist_cm`, `obvod_pupka`, `pupok_cm` |

### Voliteľné stĺpce (vytvoria sa nedeštruktívne na konci riadka 1 až pri prvom zápise)

| Kanonický názov | Typ | Rozsah / povolené hodnoty | Popis | `v8` a jazykové aliasy |
| --- | --- | --- | --- | --- |
| `protein_g` | Celé číslo | `0` – `500` (alebo prázdne) | Denný príjem bielkovín v gramoch. | `protein`, `bielkoviny`, `bielkoviny_g` |
| `resting_hr_bpm` | Celé číslo | `30` – `160` (alebo prázdne) | Pokojová srdcová frekvencia (bpm). | `resting_hr`, `hr`, `tep`, `pokojovy_tep`, `pokojový tep` |
| `menstruation` | Boolean | `TRUE` / `FALSE` | Voliteľný retenčný príznak: cyklus (značka `M`). | `cycle`, `cyklus`, `menstruacia`, `menštruácia` |

---

## 2. Špeciálne spracovanie `sleep_duration_min` (migrácia z `v8`)

Pri čítaní stĺpca `sleep_duration_min` (alebo jeho aliasov) funkcia `parseSleepDuration(...)` bezpečne rozpozná všetky historické formáty:

- **Celé číslo v minútach** (`0..1439`), napr. `450` -> `7:30` / `450` min.
- **Reťazec `"H:MM"`** (príp. `"H:MM:SS"`), napr. `"7:30"` -> `7:30` / `450` min.
- **Google Sheets `Date` objekt** (epoch `1899-12-30` pre bunky formátované ako čas), prepočítaný cez `Utilities.formatDate(val, timezone, 'H:mm')`.
- **Desatinný zlomok dňa** (`0 < n < 1`), napr. `0.3125` -> `Math.round(0.3125 * 1440) = 450` min (`"7:30"`).

Pri zápise cez API (`setDay`) sa akceptuje `sleepDuration` (`"H:MM"`) aj `sleepDurationMin` (int), do hárku `Data` sa ukladá kanonické celé číslo v minútach a v `DayObject` sa vždy vracajú obe polia: `sleepDuration` aj `sleepDurationMin`.

---

## 3. Hárok `Config` (`A = key`, `B = value`)

Voliteľný prvý riadok môže byť hlavička (`key` / `kľúč` / `parameter`). Ak je rovnaký kľúč nastavený aj v `ScriptProperties`, hodnota v `ScriptProperties` má vyššiu prioritu (prepíše hodnotu z hárku).

| Kľúč | Predvolená hodnota | Popis |
| --- | --- | --- |
| `client_label` | `""` | Zobrazované označenie klienta v UI a reportoch (max. 60 znakov). |
| `timezone` | `Europe/Bratislava` | Časové pásmo pre výpočet dnešného dňa a formátovanie času. |
| `goal_steps` | `10000` | Denný cieľ krokov (`100..100000`, ohraničený hodnotou `max_steps`). |
| `max_steps` | `100000` | Horná hranica krokov pre validáciu (`1000..500000`). |
| `goal_kcal` | `2200` | Denný cieľ kalórií pre reporty (`500..12000`). |
| `goal_protein_g` | `150` | Denný cieľ bielkovín (`20..500`). |
| `enabled_modules` | `steps,weight,sleep,training,kcal,retention_flags,navel_cm` | Zoznam zapnutých modulov oddelených čiarkou. Povolené hodnoty: `steps`, `weight`, `sleep`, `training`, `kcal`, `retention_flags`, `navel_cm`, `protein_g`, `resting_hr`, `menstruation`. |
| `report_folder_id` | `""` | Voliteľné ID priečinka na Google Drive pre ukladanie HTML reportov. |
| `report_email` | `""` | Voliteľný e-mail pre automatické odosielanie týždenného HTML reportu. |

> **Poznámka:** `STEPS_API_TOKEN` sa **nikdy** nečíta z hárku `Config`.

---

## 4. `ScriptProperties` (tajomstvá a systémový stav)

| Kľúč | Povinné | Popis |
| --- | --- | --- |
| `STEPS_API_TOKEN` | **Áno** | Tajný Bearer token (min. **32 znakov**). Porovnáva sa v konštantnom čase (`constantTimeEqual`). Chýbajúci alebo krátky token vráti `UNAUTHORIZED`. |
| `STEPS_OP_IDS_0`, `STEPS_OP_IDS_1`, … | Automatické | Chunkovaný kruhový buffer pre deduplikáciu posledných **300** `opId` identifikátorov. Každý chunk má prísne `< 7500` bajtov (bezpečne pod limitom 9 KB na jednu property v Apps Script). |
| `STEPS_OP_IDS_COUNT` | Automatické | Počet aktívnych `STEPS_OP_IDS_*` chunkov. |
| *(akýkoľvek kľúč z `Config`)* | Voliteľné | Ak je definovaný v `ScriptProperties`, má prednosť pred hodnotou v hárku `Config`. |

---

## 5. Nedeštruktívne migračné pravidlá

1. **Existujúci hárok `v8`:** Hlavičky sa nikdy nepremenúvajú, nepresúvajú ani nemažú. Stĺpce mimo známeho zoznamu (napr. vlastné poznámky klienta) ostávajú nedotknuté.
2. **Nový alebo prázdny hárok:** Ak hárok `Data` neexistuje alebo je úplne prázdny, automaticky sa inicializuje riadok 1 kanonickými `CORE_HEADERS`.
3. **Chýbajúci stĺpec pri zápise:** Ak používateľ uloží pole (napr. `kcal` alebo voliteľný `protein_g`), ktoré ešte nemá stĺpec v riadku 1, backend pridá **iba** tento chýbajúci kanonický názov na koniec riadka 1 bez narušenia existujúcich stĺpcov.
4. **Bezpečnosť zápisu:** Textové polia (`workout_label`, `client_label`) prechádzajú sanitizáciou `sanitizeTextForSheet` (prefix `'` pred `=`, `+`, `-`, `@`, `\t`, `\r`, odstránenie riadiacich znakov, limit 60 znakov).
5. **7-dňové okno zápisu:** Akcie `add`, `set`, `setDay` zapisujú iba pre rozsah `today - 6` až `today` (inak `DATE_NOT_ALLOWED`).
