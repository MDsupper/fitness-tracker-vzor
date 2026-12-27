# Audit poznámky — Stitch referencia „Kroky“

## 1. Zdroj referencie

- **Stitch projekt:** `Kroky Fitness PWA Design System` (ID: `6233260170785721949`)
- **Obrazovka:** `Kroky — Trends & Sync` (node ID: `node_15419883381170619492`, zdroj: `screens/kroky/Kroky.html`)
- **Exportované súbory (iba referencia, bez zásahu do kódu aplikácie):**
  - `Kroky.html`
  - `DESIGN.md`
  - `tailwind.config.js`

---

## 2. Bezpečné vizuálne tokeny na prevzatie (skin-only pass v `styles.css`)

### Paleta povrchov a textu (tonálne vrstvenie bez tieňov a gradientov)

| Aktuálny token (`styles.css`) | Súčasná hodnota | Stitch referencia | Poznámka |
|---|---|---|---|
| `--bg` | `#F5F5F2` | `#F5F7FA` (`--bg-canvas`) | Zosúladiť aj `<meta name="theme-color">` v `index.html` |
| `--surface` | `#FFFFFF` | `#FFFFFF` (`--surface-card`) | Nezmenené |
| `--surface-subtle` | `#F0EFEA` | `#EEF2F6` (`--surface-subtle`) | Vstupy, sekundárne riadky, neaktívne prepínače |
| *(nový)* `--surface-active` | — | `#E6EEF8` | Aktívne stavy a vybrané záložky |
| `--border` | `#E5E4DE` | `#E5E7EB` (`--border-hairline`) | Jemné 1 px oddeľovače |
| `--ink` | `#141413` | `#111827` (`--text-primary`) | Hlavný text |
| *(nový)* `--ink-secondary` | — | `#4B5563` (`--text-secondary`) | Sekundárne popisy |
| `--ink-muted` | `#6C6B66` | `#6B7280` (`--text-muted`) | Meta texty a štítky |
| `--accent` | `#186A4B` | `#0F4C81` (`--accent-primary`) | Jediná hlavná CTA a aktívny tab (+ `--on-accent: #FFFFFF`) |

### Sémantické stavové farby (oddeliť úspech od modrého `--accent`)

- `--status-ok`: `#15803D`, `--status-ok-bg`: `#ECFDF5` (pre `.dot.ok`, sync stav, splnený cieľ)
- `--saving` / `--status-warn`: `#B45309`, `--saving-bg` / `--status-warn-bg`: `#FEF3C7`
- `--danger` / `--status-err`: `#B91C1C`, `--danger-bg` / `--status-err-bg`: `#FEE2E2`

### Tvary, rozostupy, typografia a pohyb

- **Zaoblenia:** `--radius-lg: 16px` (karty), `--radius-md` / `--radius-sm: 12px` (vstupy, tlačidlá, čipy), `9999px` iba pre malé stavové odznaky.
- **Rozostupy:** vonkajší padding `16px`, medzera kariet `12px`, vnútorný padding kariet `16px`, `footer-gap: 24px`, minimálny dotykový cieľ `44×44px`.
- **Typografická škála:** KPI hero `28px` (700), titulok obrazovky `20px` (600), titulok karty `16px` (600), text `14px` (400/600), section label `12px` uppercase s `letter-spacing: 0.06em`, meta/badge `12px`.
- **Čísla:** `font-variant-numeric: tabular-nums` na všetkých váhach, krokoch, kcal, RPE, PR a dátumoch.
- **Font stack:** zachovať systémový stack `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif` (bez externých fontov).
- **Mikro-prechody:** `120ms ease-out` (zmena stavu), `180ms cubic-bezier(0.2, 0, 0, 1)` (prepnutie panelu).

---

## 3. Prvky na odloženie (mimo skin-only passu)

- **2×2 KPI dashboard mriežka na karte Kroky** (`7d priemer váhy`, `Priemer kcal`, `Spánok`) — patrí do samostatného `Stats` / Report pohľadu, nie do skinu `#panelSteps`.
- **Vnútorné step chips v KPI karte** (`.step-inc-btn` s `data-step-inc="100|200|500|1000"`) — chýbajú mínusové kroky a manuálny vstup `#stepCountBtn`; ponechať existujúce `.steps-controls` (`±100/±200/±500/±1000`).
- **Prepínač obdobia grafu `7d / 14d / 30d`** (`.tf-btn`, `[data-tf]`) a údaj `Max: 13 000` — vyžaduje zmenu logiky vykresľovania `#recentGrid` v `app.js`.
- **Vertikálny zoznam „Posledné dni“** s linkami `<a href="../den/Den.html">` a badge `Poznámka` / `Cieľ` — vyžaduje novú navigačnú a dátovú väzbu; dnes sa dni vyberajú cez `#recentGrid` / `#dateSegmented` a poznámka je v `#dayNoteCard`.
- **Demo lišta synchronizácie s tlačidlom `Test offline`** (`#simulate-offline-btn`, `#sync-toggle-btn`) — len prototypová simulácia pre náhľad, do produkčnej PWA nepatrí.
- **4-položková spodná navigácia** s `Nastavenia` v bottom-nav (a prípadnou kartou `Stats`) — dnes má `#bottomNav` 3 dynamické moduly (`#navSteps`, `#navDay`, `#navTraining`) riadené `enabled_modules`, pričom `Report`, `Nastavenia` a `Obnoviť` sú v `#appTopbar`.

---

## 4. Konflikty selektorov, CSP, CSS guardrails a logiky (čomu sa vyhnúť)

### Prísna CSP (`index.html`)
- Nikdy nekopírovať z `Kroky.html`:
  - externý Tailwind CDN (`cdn.tailwindcss.com`),
  - Google Fonts (`Inter`),
  - Material Symbols font CDN,
  - inline `<style>`, inline `<script>`, atribúty `style="..."` ani `on*=`.
- Ikony musia ostať lokálne inline `<svg>`.

### CSS guardrails a fixný shell (`styles.css`, `AGENTS.md`)
- Stitch HTML používa `min-h-screen` (`100vh`), `sticky top-0`, `fixed bottom-0` a `pb-28`.
- `100vh` a `100dvh` sú automatizovaným testom zakázané; PWA musí zachovať:
  - `.app-shell { position: fixed; inset: 0; display: flex; flex-direction: column; }`,
  - skrolovateľnú oblasť `.app-scroll`,
  - `.bottom-nav` v normálnom flex toku (aby `#simpleEditorSheet`, `#restTimerBar` a `#toast` ostali ukotvené bez prekrývania).
- Dodržať zákaz `column-reverse`, `row-reverse`, `order:`, `italic` a záporných marginov.

### Oddelenie `--accent` od `--status-ok`
- Aktuálne `.dot.ok` používa `var(--accent)`. Pri zmene `--accent` na modrú `#0F4C81` je nutné prepnúť `.dot.ok` a stavy úspechu na `--status-ok` (`#15803D`), inak indikátor synchronizácie („Synced“) zmodrie.

### Zachovanie DOM selektorov a dátových kontraktov
- **Kroky a shell:** `#appTopbar`, `#statusDot`, `#statusText`, `#clientLabel`, `#reportBtn`, `#settingsBtn`, `#refreshBtn`, `#dateSegmented`, `#tabToday`, `#tabYesterday`, `#tabOther`, `#yesterdayDot`, `#missingBanner`, `#missingBannerText`, `#dateLabel`, `#stepCountBtn`, `#stepCount`, `#progressFill`, `#progressStatus`, `#progressPct`, `#chartGoalLabel`, `#recentGrid`, `[data-delta]`, `#bottomNav`, `#navSteps`, `#navDay`, `#navTraining` — neprepisovať na Stitch IDs (`sync-badge-ok`, `steps-kpi-value`, `chart-bars`, `data-step-inc`, `data-tf`).
- **Deň:** zachovať `#dayNoteCard`, `#dayNoteInput`, `#dayNoteCounter` (`maxlength="400"`, nepovinná poznámka do `Data.note`), `#dayStripGrid`, `#dayModeSwitch`, `#simpleEditorSheet`, `#daySaveStatus`.
- **Tréning:** zachovať `.set-rpe-select` (nepovinné RPE `6–10`), `.exercise-use-last-btn` (`Použiť poslednú váhu`), `#restTimerBar`, striktné oddelenie `Program` vs `Sets` (metodika Working Sets Only).
- **Config a `localStorage`:** zachovať kontrakty `Data`, `Sets`, `Program`, `Config` (vrátane zálohy `#setupConfigBackupSection` a dotazníka `sex` / `goal_protein_g`) a presne 5 `localStorage` kľúčov:
  - `steps_pwa_config_v1`
  - `steps_pwa_snapshot_v2`
  - `steps_pwa_queue_v2`
  - `steps_pwa_day_mode_v1`
  - `steps_pwa_training_v1`
- **Hardcoded texty:** ukážkové popisky zo Stitch HTML (meno klienta či názov testovacej tabuľky) neprenášať do šablóny PWA; názov klienta sa zobrazuje dynamicky cez `#clientLabel`.
