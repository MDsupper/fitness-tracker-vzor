# CLIENT_SETUP_CHECKLIST — Nasadenie pre nového klienta (`v10.0.0`, Variant C)

Reprodukovateľný postup krok-za-krokom na vytvorenie nezávislej kópie **Kroky & Deň** (schéma **`01_Klientsky_Tracker_Vzor_v1`**, **7 hárkov**) pre nového klienta a vykonanie 4 reálnych testov pred **product freeze 3. 1. 2027**.

> **Bezpečnostná zásada:** Nikdy nezdieľaj ani neukladaj skutočný `STEPS_API_TOKEN`, `/exec` URL, Spreadsheet ID ani osobné e-maily do git repozitára. Všetky hodnoty v špicatých zátvorkách (napr. `<SPREADSHEET_ID>`, `<DEPLOYMENT_ID>`) sú len zástupné značky.

---

## 1. Kópia Google Sheet a automatická príprava 7 hárkov

- [ ] Vytvor novú kópiu Google Sheet pre klienta (napr. `Kroky & Deň — Klient Ukážka`).
- [ ] Poznač si ID tabuľky z URL: `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`.
- [ ] Po vložení Apps Script súborov funkcia **`setupTemplate()`** (dostupná z menu Google Sheets **`Kroky & Deň → Pripraviť šablónu hárkov`** cez `onOpen()`) idempotentne vytvorí všetkých **7 kanonických hárkov** bez prepisovania existujúcich dát:
  - `Config` (29 kľúčov `A:B` + slovenský popis v stĺpci `C`, ktorý backend nikdy neprepisuje)
  - `Data` (31 stĺpcov = 19 pôvodných + 12 nových pre `5+2`, `hybrid_anchors` a pohyb)
  - `Sets` (17 stĺpcov, **stĺpec `load_kg`** pre záťaž — striktne oddelené od `Data.weight_kg`)
  - `Program` (17 stĺpcov pre šablónu silových tréningov v profile `gym`)
  - `Body_Measures` (8 stĺpcov pre rozšírenú antropometriu)
  - `Settings_History` (4 stĺpce: `effective_from`, `key`, `value`, `note`)
  - `Coach_Summary` (4 stĺpce: `section`, `metric`, `value`, `context`)

## 2. Vloženie Apps Script súborov, `setupTemplate()` a menu `onOpen()`

- [ ] V kópii Google Sheet otvor **Rozšírenia → Apps Script**.
- [ ] Vytvor/nahraď súbor `Code.gs` obsahom `apps-script/Code.gs` a `Report.gs` obsahom `apps-script/Report.gs`.
- [ ] Over, že na začiatku `apps-script/Report.gs` ostáva bezpečnostný vypínač **`var ENABLE_EMAIL_REPORT = false;`**.
- [ ] Ulož projekt (`Ctrl+S`), obnov Google Sheet a v hornom menu spusti **`Kroky & Deň → Pripraviť šablónu hárkov`** (`setupTemplate()`).
- [ ] Over, že v menu **`Kroky & Deň`** je dostupná aj položka **`Obnoviť Coach Summary`** (`menuRefreshCoachSummary`) a položky na generovanie 14-/30-dňového reportu.
- [ ] `setupTemplate()` vygeneruje 48-znakový hex **`STEPS_API_TOKEN`** v `ScriptProperties` *(len ak chýba alebo má menej ako 32 znakov; token sa nikdy nevracia ani neloguje)*.

## 3. Vyplnenie hárku `Config` (29 kľúčov) a `Settings_History`

Vyplň stĺpce `A` (`key`) a `B` (`value`) — podrobný zoznam je v `docs/SHEET_SCHEMA.md` a vzor v `config/client-config.example.json`. Stĺpec `C` (`description`) ostáva nedotknutý.

- [ ] **Identita a cieľ:** `client_label`, `timezone` (`Europe/Bratislava`), `coach_tone` (`kombinovany`), `goal_type` (`rekompozicia`), voliteľné `start_weight_kg`, `target_weight_kg`, `height_cm`, `birth_year`, `sex`.
- [ ] **3-osový profil:**
  - `activity_profile`: `gym` | `home_light` | `steps_only` | `other_sport`
  - `diet_mode`: `flat` | `carb_cycling` | `5_2_maintenance`
  - `meal_structure`: `batch_exact` | `hybrid_anchors` | `family_flexible`
- [ ] **Ciele a disciplína:** `goal_steps`, `max_steps`, `goal_kcal`, `maintenance_kcal` (pre `5_2_maintenance`), `protein_min_g`, `protein_max_g`, `goal_protein_g`, `adherence_min_days_14` (predvolene **`11`**).
- [ ] **Stravovanie a moduly:** `enabled_modules`, `restaurant_lunch_mode` (`none` | `occasional` | `regular`), `restaurant_lunch_per_week` (`0..14`), `whey_available` (`true`/`false`).
- [ ] **Tréning (najmä pre `gym`):** `planned_workouts_per_week`, `training_split`, `workout_labels`.
- [ ] **Reporty:** `report_folder_id`, `report_email` (e-mail ostáva neaktívny, kým platí `ENABLE_EMAIL_REPORT = false`).
- [ ] *(Pri zmene cieľov počas spolupráce)* Zapíš zmenu s dátumom do **`Settings_History`** (`effective_from`, `key`, `value`, `note`), aby sa neprepísali staršie týždne.

## 4. Kontrola `STEPS_API_TOKEN` a nasadenie Web App (`/exec`)

- [ ] V Apps Script otvor **Nastavenia projektu → Vlastnosti skriptu** a over, že `STEPS_API_TOKEN` existuje a má dĺžku aspoň **32 znakov** *(backend používa `serverToken.trim()`)*. Token nikdy nezapisuj do `Config`, `Data`, repozitára ani HTML reportov.
- [ ] Klikni na **Nasadiť → Nové nasadenie → Webová aplikácia** (`Spustiť ako: Ja`, `Prístup: Ktokoľvek`, limit tela `64 KB`).
- [ ] Skopíruj výslednú URL: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`.

## 5. Nasadenie PWA na GitHub Pages (a izolovaný profil prehliadača)

- [ ] Uisti sa, že v koreni repozitára existuje prázdny súbor **`.nojekyll`**.
- [ ] Nahraj statické súbory (`index.html`, `styles.css`, `app.js`, `training.js`, `sw.js`, `manifest.json`, `icon-192.png`, `icon-512.png`, `.nojekyll`). Over `CACHE_NAME = 'kroky-shell-v10'` a `'./training.js'` v `sw.js`.

> **Izolovaný profil prehliadača pri testovaní:** Ak testuješ viac profilov alebo klientov na rovnakom origine (`https://<uzivatel>.github.io`), rôzne podadresáre **zdieľajú rovnaký `localStorage`** (všetkých 5 kľúčov: `steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1`, `steps_pwa_training_v1`). Pri testovaní preto použi **izolovaný profil prehliadača** (alebo samostatné zariadenie / inkognito okno pre každý profil).

## 6. Pripojenie mobilu klienta (voliteľný `#setup=` odkaz)

- [ ] **Štandardný postup pre klienta (bez vysvetľovania Google Sheetu):** priprav jednorazový odkaz s URL fragmentom **`#setup=<base64url JSON { u, t }>`** — klient len otvorí odkaz, aplikácia bezpečne overí `normalizeApiUrl(u)` a `token.length >= 32`, uloží konfiguráciu do `steps_pwa_config_v1` a **okamžite vymaže `#setup=` z adresy** cez `history.replaceState(...)`. Klient vôbec nemusí vidieť tabuľku ani kopírovať token ručne.
- [ ] **Bezpečnostná zásada:** nikdy neposielaj token cez `?token=` query string ani neukladaj pripravený `#setup=` odkaz do repozitára či logov.
- [ ] **Ručný fallback:** v `setupView` môžeš zadať `/exec` URL a token manuálne a kliknúť **Uložiť a pripojiť**.
- [ ] Nainštaluj aplikáciu na plochu (**Pridať na plochu** / **Inštalovať aplikáciu**).

## 7. Napojenie Gemini Notebook (len čistý súhrn, bez surových `Data`/`Sets`)

Do klientovho **Gemini Notebook** napoj **výhradne tieto zdroje**:

1. **Hárok `Coach_Summary`** (aktuálne dáta obnovené cez `refreshCoachSummary` alebo menu **`Obnoviť Coach Summary`**) — **nie surové hárky `Data` ani `Sets`!**
2. **Profil klienta** (súhrn `Config`: 3-osový profil, `coach_tone`, ciele, rozsah bielkovín, `adherence_min_days_14`).
3. **Metodika koučingu** (pravidlo `11/14`, režim `5+2`, Working Sets Only, práca s `hybrid_anchors` a retenčnými skokmi bez porovnávania jednej rannej váhy).
4. **Sprievodná databáza potravín a snackov** (samostatný externý Sheet: `Potraviny`, `Snacky` `SW1–SW6`/`SA1–SA5`, `Pravidla_AI`).
5. *(Voliteľne)* Stiahnutý 14-/30-dňový offline `.html` report (mimo git repozitára — `.gitignore` blokuje `*-report*.html`, `exports/` a `.impeccable/`).

### Zásady komunikácie a zdravotná stop-hranica

- [ ] **Ľudský tón bez potravinového policajtovania:** žiadne zakázané jedlá, žiadne moralizovanie ani červené „zlyhania“ pri mierne nižších bielkovinách pri klesajúcom trende váhy/pása (`below_trend_ok`). Kalórie sa neznižujú pri `< 11/14` dňoch v režime.
- [ ] **Stop-hranica pre špeciálne alergie a intolerancie:** ak klient uvedie závažné potravinové alergie, intolerancie, celiakiu alebo klinické diétne obmedzenia, **nezostavuj náhrady ani diétne protokoly automaticky cez AI šablónu** — odporuč konzultáciu s lekárom alebo nutričným terapeutom.

## 8. Štyri reálne testovacie scenáre pred product freeze (3. 1. 2027)

- [ ] **`27. 12. 2026` — Test 1 (`steps_only` + `#setup=` onboarding):** otvor PWA cez `#setup=` odkaz v izolovanom profile bez vysvetľovania Google Sheetu; over okamžité zmazanie hashu, iba 2 spodné záložky (`Kroky`, `Deň`), žiadny gym žargón a zápis krokov + rannej váhy.
- [ ] **`29. 12. 2026` — Test 2 (`home_light` / `other_sport` + `saveActivity`):** over 3. záložku **`Pohyb`**, ulož ľahký pohyb (`activity_effort = 3`) a náročnejší pohyb (`activity_effort = 4`). Over, že nič nejde do `Sets`, retenčné `S` sa aktivuje až pri `effort >= 4` a poznámka bolesti sa zobrazí bezpečne cez `escapeHtml(...)`.
- [ ] **`31. 12. 2026` — Test 3 (`5+2` + `hybrid_anchors` + reštauračný obed):** otestuj prepínač `day_kind` (`Deficit` / `Údržba` / `Mimo`), domáce kotvy raňajok/večere a reštauračný obed so značkami `lunch_flags`, živým pásmom `low–high` a konzervatívnym odhadom (75. percentil) v `Data`.
- [ ] **`2. 1. 2027` — Test 4 (`gym` + `Settings_History` + `Coach_Summary`):** otestuj záložku **`Tréning`** (Working Sets Only bez `warmup`, `#restTimerBar`), zapíš zmenu do `Settings_History` (over, že staršie týždne sa neprepíšu), spusti **`Obnoviť Coach Summary`**, stiahni HTML report (`Stiahnuť HTML`) a over správanie brány `11/14` pred **product freeze 3. 1. 2027**.
