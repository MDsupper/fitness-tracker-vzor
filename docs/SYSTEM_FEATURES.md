# SYSTEM_FEATURES — Kroky & Deň (`v9.0.0`)

Jediný zdroj pravdy o všetkých funkcionalitách, dátových poliach, API akciách a UX správaní šablóny **Kroky & Deň**.

- **Aktuálna verzia šablóny:** `v9.0.0` (refaktor z `v8.0.0`)
- **Typ nasadenia:** Single-client šablóna (jeden klient = jedna kópia Google Sheet + Apps Script + lokálna konfigurácia v PWA)
- **Service Worker cache:** `kroky-shell-v9` (`sw.js`, `{ cache: 'reload' }`)
- **Dátový formát API:** `POST` s `Content-Type: text/plain;charset=utf-8` (bez CORS preflight)
- **Kanonický zoznam modulov:**
  - `DEFAULT_ENABLED_MODULES`: `steps`, `weight`, `sleep`, `training`, `kcal`, `retention_flags`, `navel_cm`
  - Voliteľné (štandardne vypnuté): `protein_g`, `resting_hr`, `menstruation`

## Dátová architektúra

```mermaid
flowchart LR
  PWA["Statická PWA (index.html, app.js, styles.css, sw.js)"] -->|"POST text/plain + token"| GAS["Apps Script Web App (apps-script/Code.gs)"]
  GAS -->|"header-based čítanie/zápis"| DATA["Google Sheet: Data"]
  GAS -->|"čítanie limitov a modulov"| CFG["Google Sheet: Config"]
  GAS -->|"tajný token + opId história"| PROPS["PropertiesService (STEPS_API_TOKEN)"]
  GAS -->|"action: report"| REP["apps-script/Report.gs"]
  REP -->|"offline HTML (inline SVG + @media print)"| MODAL["Report modál / stiahnutie .html"]
  REP -->|"voliteľne triggerom"| DRIVE["Google Drive / e-mail"]
  MODAL --> COACH["Gemini Notebook Fitness Coach"]
```

### Kanonická štruktúra Google Sheets

- **`Data` (riadok 1 = hlavička, bez natvrdo zadaných indexov):**
  - Core: `date`, `steps`, `weight_kg`, `sleep_duration_min`, `sleep_quality`, `training_done`, `activity_type`, `workout_label`, `kcal`, `high_salt_carbs`, `alcohol`, `navel_cm`
  - Optional: `protein_g`, `resting_hr_bpm`, `menstruation`
- **`Config` (`A = kľúč`, `B = hodnota`):**
  - `client_label`, `timezone`, `goal_steps`, `max_steps`, `goal_kcal`, `goal_protein_g`, `enabled_modules`, `report_folder_id`, `report_email`
- **Tajomstvo v `PropertiesService.getScriptProperties()`:**
  - `STEPS_API_TOKEN` (min. 32 znakov — nikdy nie v Sheet ani v kóde)

---

## Kompletná tabuľka funkčností

| ID | Oblasť / Modul | Názov funkčnosti | Stručný popis | Stav | Súbory | Stĺpce v Sheet / localStorage | Verzia pridania |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| F-001 | Setup / Obrazovka | Úvodné pripojenie (`setupView`) | Formulár na zadanie Apps Script `/exec` URL a tajného tokenu (min. 32 znakov) s validáciou a možnosťou vymazať uložené údaje. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_config_v1` | v8.0.0 |
| F-002 | Navigácia | Spodná navigácia (`bottomNav`) | Prepínanie hlavných obrazoviek `Kroky` (`panelSteps`) a `Deň` (`panelDay`) v normálnom flex toku bez prekrývania obsahu; bodka na `Deň` upozorní na chýbajúce údaje zo včera. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_snapshot_v2` | v8.0.0 |
| F-003 | Navigácia / Dátum | Prepínač `Dnes` / `Včera` / iný deň | Rýchle prepínanie vybraného dňa v rámci 7-dňového zapisovacieho okna (`today - 6` .. `today`) a 7-dňový prúžok dní na obrazovke `Deň`. | Active | `index.html`, `app.js` | `date` | v8.0.0 |
| F-004 | Modul `steps` | Obrazovka `Kroky` (`panelSteps`) | Zobrazenie aktuálneho počtu krokov, percentuálneho plnenia cieľa, 7-dňového stĺpcového grafu s čiarou cieľa a tlačidiel `+100..+1000` / `−100..−1000`. | Active | `index.html`, `app.js`, `styles.css`, `apps-script/Code.gs` | `steps`, `goal_steps`, `max_steps` | v8.0.0 |
| F-005 | Modul `steps` | Oslava dosiahnutia cieľa krokov | Vizuálna animácia a haptická odozva pri prekonaní denného cieľa krokov (rešpektuje `prefers-reduced-motion`). | Active | `app.js`, `styles.css` | `steps` | v8.0.0 |
| F-006 | Modul `weight` | Sledovanie hmotnosti (`weight`) | Zápis dennej váhy (`30,0–250,0 kg`, krok `±0,1 / ±0,5 kg` alebo presný vstup), porovnanie s predošlým záznamom a oslavná animácia pri poklese. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `weight_kg` | v8.0.0 |
| F-007 | Modul `sleep` | Sledovanie spánku (`sleep`) | Dĺžka spánku (krok `±15 / ±30 min`, rozsah `0–1439 min`) a kvalita spánku (`1–5`). Plná podpora `"H:MM"`, celých minút aj Google Sheets `Date` / zlomku dňa. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `sleep_duration_min`, `sleep_quality` | v8.0.0 |
| F-008 | Modul `training` | Sledovanie tréningu a aktivity (`training`) | Výber typu aktivity (`Relax`, `Silový trening`, `Kardio`) a pri silovom tréningu podvoľba `Full Body A/B/C` (sanitizovaný štítok max. 60 znakov). | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `training_done`, `activity_type`, `workout_label` | v8.0.0 |
| F-009 | Modul `kcal` | Sledovanie príjmu kalórií (`kcal`) | Zápis denného príjmu energie (`0–12 000 kcal`, krok `−250 / −50 / +50 / +250` alebo presný vstup) a porovnanie s `goal_kcal`. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `kcal`, `goal_kcal` | v9.0.0 |
| F-010 | Modul `retention_flags` | Príznaky retencie vody (`retention_flags`) | Jednotukové prepínače `Soľ/sacharidy` a `Alkohol` v zdieľanej karte `Príznaky retencie` s okamžitým auto-save pre presnejšiu interpretáciu výkyvov váhy. | Active | `index.html`, `app.js`, `styles.css`, `apps-script/Code.gs` | `high_salt_carbs`, `alcohol` | v9.0.0 |
| F-011 | Modul `navel_cm` | Týždenný obvod pupka (`navel_cm`) | Meranie obvodu pupka (`40,0–200,0 cm`, krok `−1,0 / −0,5 / +0,5 / +1,0 cm`) so zobrazením dátumu posledného merania. Neoznačuje sa ako chýbajúce v dennej kontrole. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `navel_cm` | v9.0.0 |
| F-012 | Modul `protein_g` | Sledovanie bielkovín (`protein_g`) | Voliteľný modul (`disabled` v predvolenom nastavení): krok `−20 / −5 / +5 / +20 g`, rozsah `0–500 g`, porovnanie s `goal_protein_g`. | Optional | `index.html`, `app.js`, `apps-script/Code.gs` | `protein_g`, `goal_protein_g` | v9.0.0 |
| F-013 | Modul `resting_hr` | Pokojový tep (`resting_hr`) | Voliteľný modul (`disabled` v predvolenom nastavení; v `v8` bol vždy zobrazený): krok `−5 / −1 / +1 / +5 bpm`, rozsah `30–160 bpm`. | Optional | `index.html`, `app.js`, `apps-script/Code.gs` | `resting_hr_bpm` | v8.0.0 |
| F-014 | Modul `menstruation` | Sledovanie cyklu (`menstruation`) | Voliteľný modul (`disabled` v predvolenom nastavení): prepínač `Cyklus` v karte `Príznaky retencie`, napojený na retenčnú značku `M` v reporte. | Optional | `index.html`, `app.js`, `apps-script/Code.gs`, `apps-script/Report.gs` | `menstruation` | v9.0.0 |
| F-015 | UX / Obrazovka `Deň` (`panelDay`) | Režim `Jednoduché` (`daySimpleView`) a spodný editor | Kompaktná 2-stĺpcová mriežka `.simple-grid` v rámci `panelDay` prispôsobená na 1 obrazovku (`390×844`) bez horizontálneho pretečenia na `360×800`; ťuknutím otvorí `#simpleEditorSheet`. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_day_mode_v1` | v8.0.0 (mriežka v9.0.0) |
| F-016 | UX / Obrazovka `Deň` (`panelDay`) | Režim `Podrobné` (`dayDetailedView`) | Priame karty s `+/−` steppermi pre všetky zapnuté denné aj týždenné metriky na jednej obrazovke v rámci `panelDay`. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_day_mode_v1` | v8.0.0 |
| F-017 | UX / Kvalita dát | Banner chýbajúcich údajov (`getMissingFields`) | Upozornenie na neúplný včerajší záznam. Kontroluje výhradne zapnuté denné core moduly (`steps`, `weight`, `sleep`, `training`, `kcal`). | Active | `index.html`, `app.js` | `steps_pwa_snapshot_v2` | v8.0.0 (upravené v9.0.0) |
| F-018 | UX / Ovládanie | Modál presného vstupu (`modalBackdrop`) a `Toast + Undo` | Presné číselné/časové zadanie kliknutím na hodnotu a 6-sekundové `Vrátiť` po zmene. | Active | `index.html`, `app.js`, `styles.css` | `steps_pwa_queue_v2` | v8.0.0 |
| F-019 | UX / Navigácia | Zásobník overlayov (`overlayStack`), `Escape` a `popstate` | Korektné zatváranie spodného editora, presného vstupu aj `Report` modálu cez hardvérové `Späť` alebo kláves `Escape`. | Active | `app.js` | — | v8.0.0 |
| F-020 | Modularita | `MODULE_REGISTRY` a dynamické skrývanie modulov | Jeden register 10 ID modulov v `app.js` zosúladený s `ALLOWED_MODULES` v `Code.gs`; vypnuté moduly sú cez `data-module` a `.hidden` kompletne skryté. | Active | `index.html`, `app.js`, `apps-script/Code.gs` | `enabled_modules`, `steps_pwa_snapshot_v2` | v9.0.0 |
| F-021 | Offline / Sync | Offline fronta s `opId` a exponenciálnym retry | Okamžitý optimistický zápis do lokálneho stavu, fronta operácií s unikátnym 24-znakovým hex `opId` a automatickým opätovným odoslaním po obnove spojenia. | Active | `app.js` | `steps_pwa_queue_v2` | v8.0.0 |
| F-022 | Offline / Storage | Zachovanie 4 `localStorage` kľúčov | Uloženie pripojenia, snapshotu (vrátane `clientLabel`, `enabledModules`, `goals`), offline fronty a režimu dňa so spätnou kompatibilitou pre `v8` snapshoty. | Active | `app.js` | `steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1` | v8.0.0 |
| F-023 | PWA / Cache | Service Worker `kroky-shell-v9` a skratky | Offline shell cache s `{ cache: 'reload' }` pri inštalácii, čistenie starých verzií cache a manifest skratky (`?quick=add1000`, `?tab=day`). | Active | `sw.js`, `manifest.json`, `app.js` | Cache API (`kroky-shell-v9`) | v8.0.0 (cache v9.0.0) |
| F-024 | API | `action: 'get'` | Načíta konfiguráciu klienta (`clientLabel`, `timezone`, `goals`, `enabledModules`), 7-dňové okno `days`, `defaults` (vrátane `navelLastDate`) a serverový čas. | Active | `apps-script/Code.gs`, `app.js` | `Data`, `Config` | v8.0.0 (rozšírené v9.0.0) |
| F-025 | API | `action: 'add'` | Atomické pripočítanie/odpočítanie delty krokov pre deň v 7-dňovom okne s validáciou `0..max_steps` a `opId` deduplikáciou. | Active | `apps-script/Code.gs`, `app.js` | `steps` | v8.0.0 |
| F-026 | API | `action: 'set'` | Nastavenie presnej hodnoty krokov pre povolený deň s validáciou rozsahu a `opId` deduplikáciou. | Active | `apps-script/Code.gs`, `app.js` | `steps` | v8.0.0 |
| F-027 | API | `action: 'setDay'` | Čiastočná aktualizácia dňa (`patch`) pre všetky zapnuté denné a týždenné polia; prijíma aj odosiela `sleepDuration` aj `sleepDurationMin`. | Active | `apps-script/Code.gs`, `app.js` | Všetky stĺpce `Data` | v8.0.0 (rozšírené v9.0.0) |
| F-028 | API | `action: 'report'` | Vygeneruje štruktúrovaný súhrn a samostatný offline HTML report pre `days: 14` alebo `30` (inak vráti `INVALID_RANGE`). | Active | `apps-script/Code.gs`, `apps-script/Report.gs`, `app.js` | `Data`, `Config` | v9.0.0 |
| F-029 | Backend / Schéma | Header-based objavovanie stĺpcov a `v8` aliasy | Mapovanie riadku 1 bez ohľadu na veľkosť písmen, diakritiku a medzery/podčiarkovníky; automatická inicializácia prázdneho hárku `Data` bez deštruktívnych úprav. | Active | `apps-script/Code.gs`, `docs/SHEET_SCHEMA.md` | Riadok 1 hárku `Data` | v9.0.0 |
| F-030 | Backend / Config | Hárok `Config` a `ScriptProperties` overrides | Načítanie `client_label`, `timezone`, `goal_steps`, `max_steps`, `goal_kcal`, `goal_protein_g`, `enabled_modules`, `report_folder_id`, `report_email` bez editácie kódu. | Active | `apps-script/Code.gs` | `Config`, `ScriptProperties` | v9.0.0 |
| F-031 | Bezpečnosť | Ochrana API a deduplikácia `opId` (300 záznamov) | `STEPS_API_TOKEN` (min. 32 znakov) len v `ScriptProperties`, `constantTimeEqual`, limit payloadu 16 KB, `LockService`, 7-dňové okno, sanitizácia vzorcov (`= + - @ \t \r`) a chunkovaná `opId` história 300 záznamov (`< 7 500 B` na kľúč). | Active | `apps-script/Code.gs` | `ScriptProperties` (`STEPS_API_TOKEN`, `STEPS_OP_IDS_*`) | v8.0.0 (300-ring v9.0.0) |
| F-032 | Reporting | Detekcia retenčných skokov váhy (`S/C/Z/A/M`) | Identifikuje medzidenné skoky `> +0,4 kg` a priraďuje značky pre deň aj predchádzajúci deň: `S` (silový tréning), `C` (soľ/sacharidy), `Z` (slabý spánok: `< 390 min` alebo kvalita `<= 2`), `A` (alkohol), `M` (cyklus) so slovenským vysvetlením. | Active | `apps-script/Report.gs` | `weight_kg`, `training_done`, `activity_type`, `high_salt_carbs`, `sleep_duration_min`, `sleep_quality`, `alcohol`, `menstruation` | v9.0.0 |
| F-033 | Reporting | 7-dňový kĺzavý priemer a odhad `TDEE` | Kĺzavý priemer váhy (vrátane 6-dňového lookbacku pred začiatkom obdobia) a bezpečný odhad `TDEE` (`7 700 kcal/kg`, úroveň spoľahlivosti `none`/`low`/`medium`/`high`) bez `NaN`/`Infinity`. | Active | `apps-script/Report.gs` | `weight_kg`, `kcal` | v9.0.0 |
| F-034 | Reporting | Inline SVG grafy (3 grafy) v offline HTML | 1) Váha vs 7-dňový priemer + značky `S/C/Z/A/M`, 2) Denné kroky vs čiara cieľa, 3) Denné kcal vs čiara cieľa. Bez externých knižníc či fontov. | Active | `apps-script/Report.gs` | `weight_kg`, `steps`, `kcal`, `goal_steps`, `goal_kcal` | v9.0.0 |
| F-035 | Reporting | Týždenná tabuľka pre Gemini Notebook a `@media print` | Sémantická ISO-týždenná tabuľka (váha, zmena, kroky, kcal, bielkoviny, tréningy, počty retenčných príznakov, obvod pupka) + čistý tlačový/PDF štýl a striktné `escapeHtml`. | Active | `apps-script/Report.gs` | `Data` | v9.0.0 |
| F-036 | Reporting / UI | `Report` modál bez `iframe srcdoc` | Tlačidlo `Report` v hlavičke otvorí `#reportModalBackdrop` (`14 / 30 dní`), zobrazí verdikt výhradne cez DOM `textContent`, umožní stiahnutie `.html` cez `Blob` (sanitizovaný názov súboru) alebo otvorenie v novom okne. | Active | `index.html`, `app.js`, `styles.css` | — | v9.0.0 |
| F-037 | Reporting / Automatizácia | Týždenný časový trigger (`generateWeeklyReport`) | Voliteľné automatické vygenerovanie 14-dňového reportu, uloženie na Google Drive (`report_folder_id`) a odoslanie e-mailom (`report_email`). | Optional | `apps-script/Report.gs` | `report_folder_id`, `report_email` | v9.0.0 |
| F-038 | Konfigurácia | Vlastné šablóny názvov tréningov z `Config` | Umožniť klientovi definovať vlastný zoznam názvov tréningov namiesto predvolených `Full Body A/B/C` bez úpravy kódu. | Planned | `apps-script/Code.gs`, `app.js` | `workout_labels` (plánované) | — |
| F-039 | Onboarding | Import lokálnej konfigurácie cez zdieľaný JSON/QR | Rýchle predvyplnenie `/exec` URL v `setupView` bez ručného kopírovania (tajný token sa stále vkladá manuálne alebo bezpečne mimo repozitára). | Planned | `index.html`, `app.js` | `steps_pwa_config_v1` | — |
| F-040 | Retencia používateľa | Jemná lokálna pripomienka ranného zápisu | Voliteľná notifikácia/vizuálny odznak v PWA pre ranné odváženie a meranie týždenného obvodu pupka. | Planned | `app.js`, `sw.js` | `steps_pwa_config_v1` | — |

---

## Changelog

| Dátum | Verzia | Zmena | Dotknuté ID |
| :--- | :--- | :--- | :--- |
| 2026-12-22 | `v9.0.0` | Refaktor na modulárnu single-client šablónu: header-based `Code.gs` s `v8` aliasmi a `sleep_duration_min` normalizáciou, hárok `Config`, chunkovaná `opId` história (300 záznamov), `MODULE_REGISTRY` (7 predvolených + 3 voliteľné moduly), `kcal`, `retention_flags`, týždenný `navel_cm`, kompaktná 2-stĺpcová `.simple-grid` mriežka, `Report.gs` s retenčnými značkami `S/C/Z/A/M` (`> +0,4 kg`), TDEE odhadom, 3 inline SVG grafmi, týždennou tabuľkou pre Gemini Notebook, `@media print`, `Report` modál bez `iframe srcdoc` a bump cache na `kroky-shell-v9`. | F-009 až F-017, F-020, F-023, F-024, F-027 až F-037 |
| 2026-12-22 | `v8.0.0` | Východisková funkčná verzia PWA (`kroky-shell-v8`): `setupView`, `Kroky`, `Deň` (`Jednoduché` + `Podrobné` + spodný editor), `weight`, `sleep`, `resting_hr`, `training`, offline fronta s `opId`, 4 `localStorage` kľúče, oslavné animácie, `Toast + Undo`, `overlayStack`, základné API (`get`, `add`, `set`, `setDay`). | F-001 až F-008, F-013, F-015 až F-019, F-021 až F-027, F-031 |

---

## Bezpečnostné a UX pravidlá

- **CSP a XSS ochrana:** `index.html` zachováva prísnu hlavičku `Content-Security-Policy` bez `'unsafe-inline'`. Žiadne `style=`, `on*=`, `<style>`, inline `<script>` ani `<iframe srcdoc>`. Serverové dáta sa v PWA vykresľujú cez `textContent` a v HTML reporte cez `escapeHtml(...)`.
- **Ochrana tajomstiev:** `STEPS_API_TOKEN` (min. 32 znakov) je uložený výhradne v `PropertiesService.getScriptProperties()` a lokálne v prehliadači klienta (`steps_pwa_config_v1`). HTML report nikdy neobsahuje token, `/exec` URL ani Spreadsheet ID.
- **Konzistencia layoutu:** fixný `.app-shell` (`position: fixed; inset: 0;`), `.bottom-nav` v normálnom flex toku, žiadne `column-reverse`, `row-reverse`, záporné marginy, CSS `order`, `100dvh`, `100vh` ani kurzíva. Paleta ostáva jednotná pre PWA aj HTML report (`#F5F5F2`, `#FFFFFF`, `#141413`, `#186A4B`, `#B47812`, `#B42318`).
- **Responzivita:** obrazovka `Deň` v režime `Jednoduché` sa zmestí na 1 obrazovku (`390×844`) so všetkými predvolenými modulmi a bez horizontálneho posuvu na `360×800`.
- **Bezpečnosť Google Sheets:** `Code.gs` nikdy nepremenováva, nepreusporadúva ani nemaže existujúce stĺpce v `Data`. Reťazce začínajúce `=`, `+`, `-`, `@`, `\t`, `\r` sú sanitizované prefixom `'`.
