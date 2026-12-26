# AGENTS.md — Záväzné pokyny pre AI agentov (Kroky & Deň v10.0.0)

Tento repozitár je **single-client šablóna** pre aplikáciu **Kroky & Deň** (`v10.0.0`, Variant C, schéma `01_Klientsky_Tracker_Vzor_v1`): statická PWA (`index.html`, `styles.css`, `app.js`, `training.js`, `sw.js`, `manifest.json`) + Google Apps Script API (`apps-script/Code.gs`, `apps-script/Report.gs`) + Google Sheets (**7 hárkov**: `Config`, `Data`, `Sets`, `Program`, `Body_Measures`, `Settings_History`, `Coach_Summary`) + offline HTML reporty a čistý súhrn pre Gemini Notebook Fitness Coach.

## Záväzné pravidlo dokumentácie

> **Pred dokončením akejkoľvek úlohy, ktorá pridáva, mení alebo odstraňuje funkcionalitu, dátové pole, API akciu alebo UX správanie, agent aktualizuje `docs/SYSTEM_FEATURES.md` (tabuľku funkčností aj `Changelog`) v rovnakom kroku.**

- `docs/SYSTEM_FEATURES.md` je **jediný zdroj pravdy** o všetkých funkcionalitách (`Active`, `Optional`, `Planned`) a backlogu po **product freeze 3. 1. 2027**.
- Pri zmene stĺpcov v `Data` (31), `Sets` (17), `Program` (17), `Body_Measures` (8), `Settings_History` (4), `Coach_Summary` (4) alebo kľúčov v `Config` (29) zosúlaď aj `docs/SHEET_SCHEMA.md` a `config/client-config.example.json`.
- Pri zmene modulov zosúlaď `MODULE_REGISTRY` v `app.js`, `ALLOWED_MODULES` / `DEFAULT_ENABLED_MODULES` v `apps-script/Code.gs` a `docs/SYSTEM_FEATURES.md`.

## Bezpečnostné a CSP mantinely

1. **Prísna CSP v `index.html`**: žiadne inline `<script>`, žiadne inline `<style>`, žiadne atribúty `style="..."`, žiadne `on*=`, žiadne `'unsafe-inline'`, žiadne `<iframe>` ani `srcdoc`. Report sa ukladá tlačidlom `Stiahnuť HTML` (bez `#reportOpenBtn` / `blob:` nového okna).
2. **Bez externých závislostí**: žiadne externé CDN, fonty, skripty ani obrázky v PWA ani vo vygenerovaných reportoch (`apps-script/Report.gs`).
3. **Žiadne tajomstvá ani osobné údaje v repozitári**: nikdy nevkladaj skutočný token, `/exec` URL, Spreadsheet ID, e-mail, osobné údaje, lokálne cesty operačného systému ani zmienky o konkrétnej značke strojov, súkromnom splite či zraneniach autora do kódu, dokumentácie, testov alebo HTML reportov. Tajný kľúč `STEPS_API_TOKEN` (min. 32 znakov, pred porovnaním sa orezáva cez `serverToken.trim()`) patrí výhradne do `PropertiesService.getScriptProperties()`.
4. **Bezpečný onboarding cez `#setup=`**: povolený je výhradne URL fragment `#setup=` (`base64url` JSON `{ u, t }`) s validáciou `normalizeApiUrl(u)` a `token.length >= 32` a **okamžitým vymazaním hashu** cez `history.replaceState(...)`. Nikdy nepoužívaj `?token=` v query stringu ani neloguj token do konzoly.
5. **Bezpečný výstup a tvrdý vypínač e-mailu**: v PWA používaj DOM API a `textContent` namiesto `innerHTML` pre dáta zo servera; v `apps-script/Report.gs` escapuj každý textový údaj cez `escapeHtml(...)` (vrátane polí zo `Sets`, `lunchMenuNote`, `activityPainNote`). Zachovaj bezpečnostný vypínač **`ENABLE_EMAIL_REPORT = false`** v `apps-script/Report.gs`.
6. **Bezpečný zápis do Google Sheets a metodika**:
   - Rešpektuj header-based mapovanie stĺpcov v riadku 1 (žiadne natvrdo zadané indexy, žiadne deštruktívne premenovanie či mazanie stĺpcov) a formula-injection sanitizáciu.
   - V hárku `Config` (29 kľúčov) číta backend výlučne stĺpce `A:B`; stĺpec `C` (`description`) ostáva vždy nedotknutý.
   - Limit tela požiadavky je `MAX_PAYLOAD_BYTES = 65536` (64 KB).
   - Prázdne číselné bunky v `Data` sa parsujú vždy ako `null`, nikdy ako `0`.
   - Striktne oddeľuj telesnú váhu (`Data.weight_kg`) od tréningovej záťaže (`Sets.load_kg`); **nikdy** nealiasuj `weight_kg` na `load_kg`.
   - Dodržuj metodiku **Working Sets Only**: pracovný objem (`Volume Load = Σ(load_kg × reps)`) sa počíta výhradne pre `set_type === 'working'` (`warmup`, `backoff`, `drop` sa nezapočítavajú).
   - Textové bunky vrátane `date`, `target_reps` (napr. `"8-10"`), `day_kind`, `anchor_*`, `lunch_*`, `kcal_confidence`, `activity_pain_note` a buniek v `Settings_History` / `Coach_Summary` zapisuj ako text (`.setNumberFormat('@')`).

## Produktová metodika a 3-osový profil

1. **3-osový profil klienta** (v `Config` + historizovaný cez `Settings_History` s `effective_from`):
   - `activity_profile`: `gym` | `home_light` | `steps_only` | `other_sport` (default `steps_only`).
   - `diet_mode`: `flat` | `carb_cycling` | `5_2_maintenance` (default `flat`).
   - `meal_structure`: `batch_exact` | `hybrid_anchors` | `family_flexible` (default `hybrid_anchors`).
2. **Pravidlo `11/14`, `5+2` a reštauračný obed**:
   - Kalibrácia kalórií sa povoľuje (`calibrationAllowed === true`) až pri splnení `adherence_min_days_14` (predvolene **`11/14`**). Pri `< 11/14` systém **nikdy** nenavrhuje zníženie kalórií.
   - V režime `5+2` (`5_2_maintenance`) rozlišuj `day_kind` (`deficit` | `maintenance` | `off_regime`) a `maintenance_kcal` pre najviac 2 udržiavacie/víkendové dni týždenne.
   - V štruktúre `hybrid_anchors` sa reštauračný obed odhaduje konzervatívne (`RESTAURANT_LUNCH_BASE = 550–750` + flagy, 75. percentil `conservativeKcal`) s istotou `low` alebo `mixed`.
   - Retenčný kód `S` sa aktivuje **len** pre `Silový trening` alebo `activity_effort >= 4`.
3. **Historická integrita (`Settings_History`) a čistý vstup kouča (`Coach_Summary`)**:
   - Zmeny nastavení zapisuj do `Settings_History` s `effective_from`; funkcia `resolveSettingsForDate(dateKey, cfg, historyRows)` nesmie prepísať staré týždne.
   - `Coach_Summary` sa obnovuje cez `refreshCoachSummary` a slúži ako hlavný dátový vstup pre Gemini Notebook namiesto surových hárkov `Data` a `Sets`.
   - Komunikácia zachováva ľudský, vecný tón bez potravinového policajtovania (`coach_tone = 'kombinovany'`).

## Architektonické a UX mantinely

1. **CSS pravidlá a relatívne cesty**: nepoužívaj `column-reverse`, `row-reverse`, záporné marginy, CSS `order`, `100dvh`, `100vh` ani kurzívu (`italic`). Zachovaj fixný shell (`.app-shell` s `position: fixed; inset: 0;`), `.bottom-nav` v normálnom flex toku a relatívne cesty `./` kvôli GitHub Pages podadresárom (súbor `.nojekyll` v koreni repozitára).
2. **Zachovanie `localStorage` kľúčov (5 kľúčov)**: nemeň názvy týchto 5 kľúčov:
   - `steps_pwa_config_v1`
   - `steps_pwa_snapshot_v2`
   - `steps_pwa_queue_v2`
   - `steps_pwa_day_mode_v1`
   - `steps_pwa_training_v1`
3. **Spätná kompatibilita**: zachovaj čítanie starších `v8`/`v9` snapshotov a hárkov bez nových stĺpcov či bez `Settings_History`/`Coach_Summary` (chýbajúce `enabledModules` -> fallback na `DEFAULT_ENABLED_MODULES`, chýbajúce `workoutLabels` -> fallback na `['Full Body A', 'Full Body B', 'Full Body C']`, `activityProfile` -> `'steps_only'`, `dietMode` -> `'flat'`, `mealStructure` -> `'hybrid_anchors'`) a offline fronty (`opId`, `sleepDuration: "H:MM"`).
4. **Service Worker (`sw.js`)**: pri každej zmene statických súborov (`index.html`, `styles.css`, `app.js`, `training.js`, `manifest.json`, ikony) zvýš `CACHE_NAME` (aktuálne `kroky-shell-v10`), udrž precache `'./training.js'` a zachovaj `{ cache: 'reload' }` počas `install`.
5. **Jazyk a prostredie**: používateľské texty a dokumentácia sú v slovenčine. Na Windows spúšťaj príkazy v syntaxi PowerShell 5.1 (`;` namiesto `&&`).
6. **Overenie pred commitom**:
   - JS syntax: `node --check app.js; node --check training.js; node --check sw.js`
   - Automatizované testy: `node --test`
   - JSON validita: `config/client-config.example.json` a `manifest.json`
   - Kontrola, že v `index.html` nie sú inline skripty/štýly/`style=`/`on*=`/`#reportOpenBtn` a v `styles.css` nie sú zakázané vlastnosti.
