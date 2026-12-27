# Audit poznámky — Stitch referencia „Deň“

## 1. Zdroj referencie

- **Stitch projekt:** `Kroky Fitness PWA Design System` (ID: `6233260170785721949`)
- **Obrazovka:** `Deň — Daily Log` (node ID: `node_8516243950879628792`, zdroj: `screens/den/Den.html`)
- **Exportovaný súbor (iba referencia, bez zásahu do kódu aplikácie):**
  - `Den.html`

> Zdieľané tokeny projektu (`DESIGN.md`, `tailwind.config.js`) sú už archivované v `docs/stitch-ref/kroky/`.

---

## 2. Bezpečné vizuálne tokeny a rozloženia na prevzatie (skin-only pass pre `Deň`)

Základná paleta (`#F5F7FA`, `#FFFFFF`, `#EEF2F6`, `#E6EEF8`, `#E5E7EB`, `#111827`, `#4B5563`, `#6B7280`, `#0F4C81`, `#15803D` / `#ECFDF5`) je už v `styles.css`. Pre pohľad `#panelDay` sú bezpečné tieto ďalšie vizuálne detaily:

- **Tonalita a vstupné polia:**
  - `.day-note-input`, `.macro-input`, `.meal-slot-input` a stredné `.value-btn` v `.stepper-row` možno vizuálne zapustiť pomocou `background: var(--surface-subtle)` s jemným prechodom na `var(--surface)` a `border-color: var(--accent)` pri `:focus` (rovnaký vzor ako Stitch `#daily-note` a stredné polia stepperov).
  - Tlačidlá `.mini-step-btn` udržať s `min-height: 44px`, `border-radius: var(--radius-sm)` (`12px`) a `font-variant-numeric: tabular-nums`.
- **Typografia a hierarchia kariet:**
  - Horný riadok karty (`.card-top-row`): `12px` uppercase label (`letter-spacing: 0.06em`) vľavo + nenápadná `tabular-nums` meta hodnota / počítadlo (`0/400`, cieľ) vpravo.
  - Kompaktné zaoblenie kariet v `#panelDay` zjednotiť na `var(--radius-lg)` (`16px`), ovládacie prvky a čipy na `var(--radius-sm)` / `var(--radius-md)` (`12px`).
  - V `.simple-metric-card` udržať `border-radius: var(--radius-lg)` (`16px`) a zvýraznenie `.is-active` prepnúť z `--ink` na `var(--accent)`.
- **Čisté oddeľovanie a dýchanie:**
  - Zachovať pokojnú tonalitu bez tieňov a bez gradientov; v `#dayNoteCard` ponechať nenápadný counter `#dayNoteCounter` (`0/400`) a čistý nepovinný textarea vzhľad.
- **Font stack a ikony:**
  - Zachovať systémový font stack a lokálne inline `<svg>` (bez externých fontov a bez CDN).

---

## 3. Prvky na odloženie / neprenášať do PWA

- **Technické názvy polí v zátvorkách** (`Hmotnosť (weight_kg)`, `Kroky (steps)`, `Kalórie (kcal)`, `Bielkoviny (protein_g)`, `Pokojový tep (resting_hr_bpm)`, `Obvod pása (navel_cm)`, `Spánok (sleep)`) — technický šum pre koncového klienta; ponechať čisté slovenské názvy (vrátane `Obvod pupka` namiesto `Obvod pása`).
- **4-položková spodná navigácia** (`Kroky`, `Deň`, `Tréning`, `Nastavenia`) — v PWA má `#bottomNav` 3 dynamické moduly (`#navSteps`, `#navDay`, `#navTraining`) riadené `enabled_modules`, pričom `Nastavenia`, `Report` a `Obnoviť` patria do `#appTopbar`.
- **Duplicitná karta `Kroky (steps)` v pohľade `Deň`** — kroky patria primárne do `#panelSteps` (presun alebo duplicita by narušila prehľadnosť a `moduleOrder` kontrakty).
- **Manuálne tlačidlo `Uložiť deň` na spodku obrazovky** — PWA ukladá denné zmeny priebežne (auto-save / offline fronta `steps_pwa_queue_v2`) so stavom v `#daySaveStatus`; statické tlačidlo by miaslo očakávania používateľa.
- **Presun `#dayNoteCard` na samý vrch** nad metriky — v súčasnej PWA je poznámka umiestnená pod `Aktivita` (nad `#dayModulesBar` a `#daySaveStatus`), aby neodsúvala primárny denný log z prvého viewportu.
- **Statické skrytie `protein_g`, `resting_hr_bpm`, `navel_cm` cez `.detailed-only`** — v PWA sa viditeľnosť a poradie modulov riadi dynamicky cez `enabled_modules` a `moduleOrder` (aj v režime `Jednoduché`).

---

## 4. Konflikty selektorov, CSP, CSS guardrails a logiky (čomu sa vyhnúť)

### Prísna CSP a CSS guardrails
- Z `Den.html` nekopírovať: Tailwind CDN (`cdn.tailwindcss.com`), Google Fonts (`Inter`), Material Symbols CDN, inline `<style>`, inline `<script>`, `style="..."` ani `on*=`.
- Nepoužívať `min-h-screen` (`100vh`), `100dvh`, `sticky top-0`, `fixed bottom-0`, `pb-28`, `column-reverse`, `row-reverse`, `order:`, `italic` ani záporné marginy.
- Zachovať fixný `.app-shell` (`position: fixed; inset: 0`), `.app-scroll` a `.bottom-nav` v normálnom flex toku, aby `#simpleEditorSheet`, `#restTimerBar` a `#toast` ostali ukotvené nad navigáciou.

### Chýbajúce sekcie v Stitch `Den.html`, ktoré PWA nesmie stratiť
Stitch návrh neobsahuje viacero kľúčových produkčných kariet z `#panelDay`:
1. `#dayStripGrid` (7-dňový týždenný pás s bodkami úplnosti záznamu),
2. `#ratingRow` (kvalita spánku `1–5`),
3. `#dayKindCard` (režim `5+2`: `deficit` / `maintenance` / `off_regime`),
4. `#mealAnchorsCard` a `#restaurantLunchWrap` (`hybrid_anchors` kotvy + odhad obeda vonku),
5. `#optionalMacrosCard` (voliteľné sacharidy a tuky pre `hybrid_anchors` / `family_flexible`),
6. `#batchExactCard` (4 sloty kódov jedál `R, O, S, V` + makrá `Kcal, B, S, T` pre `batch_exact`),
7. `#retentionCard` (`Soľ/sacharidy`, `Alkohol`, `Cyklus`),
8. `#activityCard` a `#workoutRow` (aktivita dňa + výber tréningovej jednotky),
9. `#dayModulesBar` / `#dayModulesBtn` (`Čo sledovať`),
10. `#daySaveStatus` (jednotný stav uloženia) a `#simpleEditorSheet` (spodný editor pre režim `Jednoduché`).

### Zachovanie DOM selektorov a dátových kontraktov
- Neprepisovať existujúce IDs na Stitch IDs (`daily-note`, `note-counter`, `mode-simple`, `mode-detailed`, `val-weight`, `data-step`).
- Zachovať kontrakty:
  - **Poznámka dňa:** `#dayNoteCard`, `#dayNoteInput` (`maxlength="400"`, nepovinná poznámka do `Data.note` bez prepisovania ostatných metrík), `#dayNoteCounter`.
  - **Makrá a jedlá:** `#optionalMacrosCard` (`#optCarbsInput`, `#optFatInput`) a `#batchExactCard` (`#mealSlotR/O/S/V`, `#batchKcalInput`, `#batchProteinInput`, `#batchCarbsInput`, `#batchFatInput`, `#batchExtraMacrosDetails`).
  - **Navigácia a režimy:** `#bottomNav` (`#navSteps`, `#navDay`, `#navTraining`), `#dayModeSwitch` (`#modeSimpleBtn`, `#modeDetailedBtn`), `#dayStripGrid`.
  - **Backend a úložisko:** hárky `Data` (vrátane `note`), `Config`, `Settings_History` a presne 5 `localStorage` kľúčov (`steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1`, `steps_pwa_training_v1`).
- **Hardcoded texty:** ukážkové údaje zo Stitch HTML (meno klienta, pevné váhy/kcal/dátumy) neprenášať do šablóny PWA.
