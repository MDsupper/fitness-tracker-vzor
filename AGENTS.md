# AGENTS.md — Záväzné pokyny pre AI agentov (Kroky & Deň v10.0.0)

Tento repozitár je **single-client šablóna** pre aplikáciu **Kroky & Deň** (`v10.0.0`, Variant C, schéma `01_Klientsky_Tracker_Vzor_v1`): statická PWA (`index.html`, `styles.css`, `app.js`, `training.js`, `sw.js`, `manifest.json`) + Google Apps Script API (`apps-script/Code.gs`, `apps-script/Report.gs`) + Google Sheets (5 hárkov: `Config`, `Data`, `Sets`, `Program`, `Body_Measures`) + offline HTML reporty pre Gemini Notebook Fitness Coach.

## Záväzné pravidlo dokumentácie

> **Pred dokončením akejkoľvek úlohy, ktorá pridáva, mení alebo odstraňuje funkcionalitu, dátové pole, API akciu alebo UX správanie, agent aktualizuje `docs/SYSTEM_FEATURES.md` (tabuľku funkčností aj `Changelog`) v rovnakom kroku.**

- `docs/SYSTEM_FEATURES.md` je **jediný zdroj pravdy** o všetkých funkcionalitách (`Active`, `Optional`, `Planned`).
- Pri zmene stĺpcov v `Data`, `Sets`, `Program`, `Body_Measures` alebo kľúčov v `Config` zosúlaď aj `docs/SHEET_SCHEMA.md` a `config/client-config.example.json`.
- Pri zmene modulov zosúlaď `MODULE_REGISTRY` v `app.js`, `ALLOWED_MODULES` / `DEFAULT_ENABLED_MODULES` v `apps-script/Code.gs` a `docs/SYSTEM_FEATURES.md`.

## Bezpečnostné a CSP mantinely

1. **Prísna CSP v `index.html`**: žiadne inline `<script>`, žiadne inline `<style>`, žiadne atribúty `style="..."`, žiadne `on*=`, žiadne `'unsafe-inline'`, žiadne `<iframe>` ani `srcdoc`. Report sa ukladá tlačidlom `Stiahnuť HTML` (bez `#reportOpenBtn` / `blob:` nového okna).
2. **Bez externých závislostí**: žiadne externé CDN, fonty, skripty ani obrázky v PWA ani vo vygenerovaných reportoch (`apps-script/Report.gs`).
3. **Žiadne tajomstvá ani osobné údaje v repozitári**: nikdy nevkladaj skutočný token, `/exec` URL, Spreadsheet ID, e-mail, osobné údaje, lokálne cesty operačného systému ani zmienky o konkrétnej značke strojov, súkromnom splite či zraneniach autora do kódu, dokumentácie, testov alebo HTML reportov. Tajný kľúč `STEPS_API_TOKEN` (min. 32 znakov, pred porovnaním sa orezáva cez `serverToken.trim()`) patrí výhradne do `PropertiesService.getScriptProperties()`.
4. **Bezpečný výstup a tvrdý vypínač e-mailu**: v PWA používaj DOM API a `textContent` namiesto `innerHTML` pre dáta zo servera; v `apps-script/Report.gs` escapuj každý textový údaj cez `escapeHtml(...)` (vrátane polí zo `Sets`). Zachovaj bezpečnostný vypínač **`ENABLE_EMAIL_REPORT = false`** v `apps-script/Report.gs`.
5. **Bezpečný zápis do Google Sheets a metodika**:
   - Rešpektuj header-based mapovanie stĺpcov v riadku 1 (žiadne natvrdo zadané indexy, žiadne deštruktívne premenovanie či mazanie stĺpcov) a formula-injection sanitizáciu.
   - V hárku `Config` číta backend výlučne stĺpce `A:B`; stĺpec `C` (`description`) ostáva vždy nedotknutý.
   - Limit tela požiadavky je `MAX_PAYLOAD_BYTES = 65536` (64 KB).
   - Striktne oddeľuj telesnú váhu (`Data.weight_kg`) od tréningovej záťaže (`Sets.load_kg`); **nikdy** nealiasuj `weight_kg` na `load_kg`.
   - Dodržuj metodiku **Working Sets Only**: pracovný objem (`Volume Load = Σ(load_kg × reps)`) sa počíta výhradne pre `set_type === 'working'` (`warmup`, `backoff`, `drop` sa nezapočítavajú).
   - Textové bunky vrátane `date` a `target_reps` (napr. `"8-10"`) zapisuj ako text (`.setNumberFormat('@')`).

## Architektonické a UX mantinely

1. **CSS pravidlá a relatívne cesty**: nepoužívaj `column-reverse`, `row-reverse`, záporné marginy, CSS `order`, `100dvh`, `100vh` ani kurzívu (`italic`). Zachovaj fixný shell (`.app-shell` s `position: fixed; inset: 0;`), `.bottom-nav` v normálnom flex toku a relatívne cesty `./` kvôli GitHub Pages podadresárom (súbor `.nojekyll` v koreni repozitára).
2. **Zachovanie `localStorage` kľúčov (5 kľúčov)**: nemen názvy týchto 5 kľúčov:
   - `steps_pwa_config_v1`
   - `steps_pwa_snapshot_v2`
   - `steps_pwa_queue_v2`
   - `steps_pwa_day_mode_v1`
   - `steps_pwa_training_v1`
3. **Spätná kompatibilita**: zachovaj čítanie starších `v8`/`v9` snapshotov (chýbajúce `enabledModules` -> fallback na `DEFAULT_ENABLED_MODULES`, chýbajúce `workoutLabels` -> fallback na `['Full Body A', 'Full Body B', 'Full Body C']`) a offline fronty (`opId`, `sleepDuration: "H:MM"`).
4. **Service Worker (`sw.js`)**: pri každej zmene statických súborov (`index.html`, `styles.css`, `app.js`, `training.js`, `manifest.json`, ikony) zvýš `CACHE_NAME` (aktuálne `kroky-shell-v10`) a zachovaj `{ cache: 'reload' }` počas `install`.
5. **Jazyk a prostredie**: používateľské texty a dokumentácia sú v slovenčine. Na Windows spúšťaj príkazy v syntaxi PowerShell 5.1 (`;` namiesto `&&`).
6. **Overenie pred commitom**:
   - JS syntax: `node --check app.js; node --check training.js; node --check sw.js`
   - Automatizované testy: `node --test`
   - JSON validita: `config/client-config.example.json` a `manifest.json`
   - Kontrola, že v `index.html` nie sú inline skripty/štýly/`style=`/`on*=`/`#reportOpenBtn` a v `styles.css` nie sú zakázané vlastnosti.
