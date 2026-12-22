# AGENTS.md — Záväzné pokyny pre AI agentov (Kroky & Deň v9.0.0)

Tento repozitár je **single-client šablóna** pre aplikáciu **Kroky & Deň** (`v9.0.0`): statická PWA + Google Apps Script API (`Code.gs`, `Report.gs`) + Google Sheets (`Data`, `Config`) + offline HTML reporty pre Gemini Notebook Fitness Coach.

## Záväzné pravidlo dokumentácie

> **Pred dokončením akejkoľvek úlohy, ktorá pridáva, mení alebo odstraňuje funkcionalitu, dátové pole, API akciu alebo UX správanie, agent aktualizuje `docs/SYSTEM_FEATURES.md` (tabuľku funkčností aj `Changelog`) v rovnakom kroku.**

- `docs/SYSTEM_FEATURES.md` je **jediný zdroj pravdy** o všetkých funkcionalitách (`Active`, `Optional`, `Planned`).
- Pri zmene stĺpcov v `Data` alebo kľúčov v `Config` zosúlaď aj `docs/SHEET_SCHEMA.md` a `config/client-config.example.json`.
- Pri zmene modulov zosúlaď `MODULE_REGISTRY` v `app.js`, `ALLOWED_MODULES` / `DEFAULT_ENABLED_MODULES` v `apps-script/Code.gs` a `docs/SYSTEM_FEATURES.md`.

## Bezpečnostné a CSP mantinely

1. **Prísna CSP v `index.html`**: žiadne inline `<script>`, žiadne inline `<style>`, žiadne atribúty `style="..."`, žiadne `on*=`, žiadne `'unsafe-inline'`, žiadne `<iframe srcdoc>`.
2. **Bez externých závislostí**: žiadne externé CDN, fonty, skripty ani obrázky v PWA ani vo vygenerovaných reportoch (`Report.gs`).
3. **Žiadne tajomstvá v repozitári ani v reportoch**: nikdy nevkladaj skutočný token, `/exec` URL, Spreadsheet ID ani osobné údaje do kódu, dokumentácie, testov alebo HTML reportov. Tajný kľúč `STEPS_API_TOKEN` (min. 32 znakov) patrí výhradne do `PropertiesService.getScriptProperties()`.
4. **Bezpečný výstup**: v PWA používaj `textContent` namiesto `innerHTML` pre dáta zo servera; v `Report.gs` escapuj každý textový údaj cez `escapeHtml(...)`.
5. **Bezpečný zápis do Google Sheets**: rešpektuj header-based mapovanie stĺpcov v riadku 1 (žiadne natvrdo zadané indexy, žiadne deštruktívne premenovanie či mazanie stĺpcov) a formula-injection sanitizáciu.

## Architektonické a UX mantinely

1. **CSS pravidlá**: nepoužívaj `column-reverse`, `row-reverse`, záporné marginy, CSS `order`, `100dvh`, `100vh` ani kurzívu (`italic`). Zachovaj fixný shell (`.app-shell` s `position: fixed; inset: 0;`) a `.bottom-nav` v normálnom flex toku.
2. **Zachovanie `localStorage` kľúčov**: nemen názvy týchto 4 kľúčov:
   - `steps_pwa_config_v1`
   - `steps_pwa_snapshot_v2`
   - `steps_pwa_queue_v2`
   - `steps_pwa_day_mode_v1`
3. **Spätná kompatibilita**: zachovaj čítanie starších `v8` snapshotov (chýbajúce `enabledModules` -> fallback na `DEFAULT_ENABLED_MODULES`) a offline fronty (`opId`, `sleepDuration: "H:MM"`).
4. **Service Worker (`sw.js`)**: pri každej zmene statických súborov (`index.html`, `styles.css`, `app.js`, `manifest.json`, ikony) zvýš `CACHE_NAME` (aktuálne `kroky-shell-v9`) a zachovaj `{ cache: 'reload' }` počas `install`.
5. **Jazyk a prostredie**: používateľské texty a dokumentácia sú v slovenčine. Na Windows spúšťaj príkazy v syntaxi PowerShell 5.1 (`;` namiesto `&&`).
6. **Overenie pred commitom**:
   - JS/GS syntax: `node --check app.js; node --check sw.js`
   - JSON validita: `config/client-config.example.json`
   - Kontrola, že v `index.html` nie sú inline skripty/štýly/`style=`/`on*=` a v `styles.css` nie sú zakázané vlastnosti.
