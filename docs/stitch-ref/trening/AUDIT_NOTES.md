# Audit poznámky — Stitch referencia „Tréning“

## 1. Zdroj referencie

- **Stitch projekt:** `Kroky Fitness PWA Design System` (ID: `6233260170785721949`)
- **Obrazovka:** `Tréning — Full Body C` (node ID: `node_6105660264057663691`, zdroj: `screens/trening/Trening.html`)
- **Exportovaný súbor (iba referencia, bez zásahu do kódu aplikácie):**
  - `Trening.html`

> Zdieľané tokeny projektu (`DESIGN.md`, `tailwind.config.js`) sú už archivované v `docs/stitch-ref/kroky/`.

---

## 2. Bezpečné vizuálne tokeny a rozloženia na prevzatie (skin-only pass pre `Tréning`)

Základná paleta (`#F5F7FA`, `#FFFFFF`, `#EEF2F6`, `#E6EEF8`, `#E5E7EB`, `#111827`, `#4B5563`, `#6B7280`, `#0F4C81`, `#15803D` / `#ECFDF5`) je už v `styles.css`. Pre pohľad `#panelTraining` sú bezpečné tieto ďalšie vizuálne úpravy:

- **Zapusťované vstupy a výber RPE:**
  - `.set-input`, `.set-rpe-select`, `.exercise-name-input`, `.exercise-note-input`, `.exercise-setting-input`: `background: var(--surface-subtle); border-color: transparent;` s prechodom `120ms ease-out` na `background: var(--surface); border-color: var(--accent);` pri `:focus` (zjednotenie s pohľadom `Deň`).
- **Tvary a karty:**
  - `.exercise-card`: `border-radius: var(--radius-lg)` (`16px`).
  - Ovládacie prvky a vstupy (`.set-input`, `.set-rpe-select`, `.exercise-last`, `.exercise-use-last-btn`, `.training-chip-btn`, `.exercise-add-set-btn`): zjednotiť na `var(--radius-sm)` (`12px`).
- **Pamäť cviku a akcia „Použiť poslednú váhu“:**
  - `.exercise-last`: pokojný tónovaný pruh (`--surface-subtle` / `--ink-secondary` pre vyplnenú históriu alebo ponechať jemný modrý akcent `--surface-active` / `--accent`, pričom `.is-empty` ostáva neutrálne stlmený).
  - `.exercise-use-last-btn`: zvýrazniť ako sekundárne akčné tlačidlo (`background: var(--surface-subtle); color: var(--accent);`, aktívne `--surface-active`), pri `:disabled` ponechať jasný tlmený stav.
- **Aktívne stavy a konzistencia s `Deň`:**
  - `.training-step-pill.active`, `.training-chip-btn.active`, `.training-step-timer-btn.is-active` prepnúť z `--ink` na `var(--accent)` / `var(--on-accent)`.
  - `.training-step-timer-btn.is-done` naviazať na `--status-ok-bg` / `--status-ok-border` / `--status-ok` (sémantická zelená).
  - Zachovať `font-variant-numeric: tabular-nums` na váhach, opakovaniach, RPE, PR, čítačoch a časovači.
- **Font stack a ikony:**
  - Ponechať systémový font stack a lokálne inline `<svg>` bez externých fontov a bez CDN.

---

## 3. Prvky na odloženie / neprenášať do PWA

- **4-položková spodná navigácia** (`Kroky`, `Deň`, `Tréning`, `Nastavenia`) — v PWA sa globálna `#bottomNav` v tréningovom režime zámerne skrýva (`body.is-training-mode .bottom-nav`), aby bol celý viewport pre záznam sérií s jednou pilulkou návratu `← Kroky`.
- **Dvojitá horná lišta** (Stitch má sticky globálny header `Tréning` + druhý header `Aktívny tréning` s `← Kroky` a `Import plánu`) — v PWA je zámerne iba jedna kompaktná `#trainingTopbar` (`#trainingBackPill` + dátum + `#trainingManageBtn` `Správa`).
- **Samostatné tlačidlo `Import plánu` v hlavičke** — import `KROKY_PROGRAM_V1`, split a nastavenie časovača žijú v sekundárnom modáli `Správa` (`#trainingManageModalBackdrop`).
- **Presun alebo zmena layoutu mriežky série** (`grid-cols-12` bez tlačidiel `+/-`, bez typu série `W/warm/backoff/drop`, bez tlačidla hotovo a časovača) — ponechať existujúce kompaktné rozloženie `.set-controls-row` a `.set-top-row` s podporou všetkých akcií.
- **Okamžité hromadné prepisovanie `kg` aj `reps` v JS ukážke** (`#apply-last-btn`) — v PWA `.exercise-use-last-btn` bezpečne dopĺňa iba `load_kg` do rozpracovaného formulára série a nikdy neprepisuje uložené riadky v `Sets`.
- **Zredukovaný zoznam RPE možností** (Stitch vynecháva medzikroky `6,5`, `8,5`, `9,5`) — PWA musí zachovať plný rozsah `—`, `6`, `6,5`, `7`, `7,5`, `8`, `8,5`, `9`, `9,5`, `10`.
- **Ukážkový názov cviku s konkrétnou značkou stroja** zo Stitch HTML — v súlade s `AGENTS.md` sa konkrétne značky strojov ani osobné údaje nesmú prenášať do kódu, dokumentácie ani predlôh PWA.

---

## 4. Konflikty selektorov, CSP, CSS guardrails a logiky (čomu sa vyhnúť)

### Prísna CSP a CSS guardrails
- Z `Trening.html` nekopírovať: Tailwind CDN (`cdn.tailwindcss.com`), Google Fonts (`Inter`), Material Symbols CDN, inline `<style>`, inline `<script>`, `style="..."` ani `on*=`.
- Nepoužívať `min-h-screen` (`100vh`), `100dvh`, `sticky top-0`, `fixed bottom-0`, `pb-28`, `column-reverse`, `row-reverse`, `order:`, `italic` ani záporné marginy.
- Zachovať fixný `.app-shell` (`position: fixed; inset: 0`), `.app-scroll`, ukotvený `#restTimerBar` a `#toast`.

### Chýbajúce produkčné sekcie a funkcie v Stitch `Trening.html`
Stitch prototyp neobsahuje viaceré kľúčové časti z `#panelTraining`:
1. `#activityFormWrap` (jednoduchý záznam pohybu pre `home_light` / `other_sport`),
2. `#trainingWorkoutChips` (výber tréningovej jednotky),
3. `#trainingStepNav`, `#trainingRingArc`, `#trainingStepPills`, `#trainingStepBar` (`‹ Späť`, `⏱ Pauza`, `Ďalej ›`),
4. `#trainingManageModalBackdrop` (`Správa`: `KROKY_PROGRAM_V1`, split, časovač, Audio/Wake Lock),
5. `.set-type-btn` (rozlíšenie `working`, `warmup`, `backoff`, `drop` pre metodiku **Working Sets Only**),
6. `.set-adj-btn`, `.set-done-btn`, `.set-timer-btn`, `.set-more-btn`, `.set-del-btn`, `.warmup-chip`, `.exercise-note-toggle`,
7. `#trainingAddExerciseBtn`, `#trainingSummaryCard` (`Working Sets Only` objem), `#trainingHistory` a `#restTimerBar`.

### Zachovanie DOM selektorov a dátových kontraktov
- Neprepisovať existujúce IDs/triedy na Stitch IDs (`apply-last-btn`, `ex1-kg`, `ex1-reps`).
- Zachovať kontrakty v `training.js` a `index.html`:
  - `#panelTraining`, `#trainingTopbar`, `#trainingBackPill`, `#trainingManageBtn`, `#bottomNav` (skrytý počas `body.is-training-mode`),
  - `.set-rpe-select` (nepovinné RPE `6–10` v kroku `0,5`),
  - `.exercise-use-last-btn` (`Použiť poslednú váhu`, `disabled` bez `working` histórie),
  - `#restTimerBar`, `#restTimerProgress`, `#trainingSummaryCard`, `#trainingHistory`.
- Zachovať oddelenie hárkov `Program` vs `Sets` (import `KROKY_PROGRAM_V1` nikdy nemaže `Sets`), zákaz aliasu `weight_kg -> load_kg`, `Config` (vrátane `workout_labels`, `training_split`, `activity_profile`) a presne 5 `localStorage` kľúčov (`steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1`, `steps_pwa_training_v1`).
- **Hardcoded texty:** ukážkové údaje zo Stitch HTML (meno klienta, pevné váhy/opakovania/dátumy a značka stroja) neprenášať do šablóny PWA.
