# CLIENT_SETUP_CHECKLIST — Nasadenie pre nového klienta (`v10.0.0`, Variant C)

Reprodukovateľný postup krok-za-krokom na vytvorenie nezávislej kópie **Kroky & Deň** (schéma **`01_Klientsky_Tracker_Vzor_v1`**) pre nového klienta **bez úpravy jadra kódu**.

> **Bezpečnostná zásada:** Nikdy nezdieľaj ani neukladaj skutočný `STEPS_API_TOKEN`, `/exec` URL, Spreadsheet ID ani osobné e-maily do git repozitára. Všetky hodnoty v špicatých zátvorkách (napr. `<SPREADSHEET_ID>`, `<DEPLOYMENT_ID>`) sú len zástupné značky.

---

## 1. Kópia Google Sheet a automatická príprava 5 hárkov

- [ ] Vytvor novú kópiu Google Sheet pre klienta (napr. `Kroky & Deň — Klient Ukážka`).
- [ ] Poznač si ID tabuľky z URL: `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`.
- [ ] V ďalšom kroku vlož súbory Apps Script — funkcia **`setupTemplate()`** (dostupná aj z vlastného menu Google Sheets **`Kroky & Deň → Pripraviť šablónu hárkov`** cez `onOpen()`) idempotentne vytvorí všetkých **5 kanonických hárkov** bez prepisovania existujúcich dát:
  - `Config` (19 kľúčov `A:B` + slovenský popis v stĺpci `C`, ktorý backend nikdy neprepisuje)
  - `Data` (19 stĺpcov vrátane `carbs_g`, `fat_g`, `meal_codes`, `note`)
  - `Sets` (17 stĺpcov, **stĺpec `load_kg`** pre záťaž — striktne oddelené od `Data.weight_kg`)
  - `Program` (17 stĺpcov pre šablónu silových tréningov)
  - `Body_Measures` (8 stĺpcov pre rozšírenú antropometriu)

## 2. Vloženie Apps Script súborov a spustenie `setupTemplate()`

- [ ] V kópii Google Sheet otvor **Rozšírenia → Apps Script**.
- [ ] Vytvor/nahraď súbor `Code.gs` obsahom `apps-script/Code.gs`.
- [ ] Pridaj/nahraď súbor `Report.gs` obsahom `apps-script/Report.gs`.
- [ ] Over, že na začiatku `apps-script/Report.gs` ostáva bezpečnostný vypínač **`var ENABLE_EMAIL_REPORT = false;`** (kým je `false`, reporty sa nikdy automaticky neodosielajú e-mailom, ani keď je vyplnené `report_email`).
- [ ] Ulož projekt (`Ctrl+S`).
- [ ] Obnov kartu Google Sheet a v hornom menu spusti **`Kroky & Deň → Pripraviť šablónu hárkov`** *(alebo v Apps Script editore spusti funkciu `setupTemplate()`)* a schváľ oprávnenia.
- [ ] Funkcia idempotentne vytvorí chýbajúce hárky a hlavičky, zachová existujúce riadky aj stĺpec `C` v `Config` a vygeneruje 48-znakový hex **`STEPS_API_TOKEN`** v `ScriptProperties` *(len ak chýba alebo má menej ako 32 znakov; token sa nikdy nevracia v odpovedi ani neloguje)*.

## 3. Vyplnenie hárku `Config` (19 kľúčov)

Vyplň stĺpce `A` (`key`) a `B` (`value`) — podrobný zoznam je v `docs/SHEET_SCHEMA.md` a príklad v `config/client-config.example.json`. Stĺpec `C` (`description`) ostáva nedotknutý.

| Stĺpec A (`key`) | Príklad hodnoty (stĺpec B) | Poznámka |
| :--- | :--- | :--- |
| `client_label` | `Klient Ukážka` | Krátky štítok klienta v PWA a reporte |
| `timezone` | `Europe/Bratislava` | Časové pásmo klienta (IANA) |
| `coach_tone` | `vecny` | Preferovaný tón koučovského prehľadu |
| `goal_type` | `rekompozicia` | Typ cieľa klienta |
| `start_weight_kg` | *(prázdne alebo číslo)* | Východisková hmotnosť (kg) |
| `target_weight_kg` | *(prázdne alebo číslo)* | Cieľová hmotnosť (kg) |
| `height_cm` | *(prázdne alebo číslo)* | Výška (cm) |
| `birth_year` | *(prázdne alebo rok)* | Rok narodenia |
| `sex` | *(prázdne alebo text)* | Profil pre kontext reportu |
| `goal_steps` | `10000` | Denný cieľ krokov |
| `max_steps` | `100000` | Bezpečnostný strop krokov na deň |
| `goal_kcal` | `2200` | Denný kalorický cieľ pre report a graf |
| `goal_protein_g` | `150` | Cieľ bielkovín (ak je modul `protein_g` zapnutý) |
| `enabled_modules` | `steps,weight,sleep,training,kcal,retention_flags,navel_cm` | Voliteľne pridaj `protein_g`, `resting_hr`, `menstruation` |
| `planned_workouts_per_week` | `3` | Plánovaný počet silových tréningov týždenne (`0..14`) |
| `training_split` | `Full Body` | Názov tréningového rozdelenia |
| `workout_labels` | `Full Body A,Full Body B,Full Body C` | CSV zoznam jednotiek zobrazených v `Deň` aj `Tréning` |
| `report_folder_id` | `<REPORT_FOLDER_ID>` | Voliteľné ID priečinka na Google Drive pre reporty |
| `report_email` | `<CLIENT_EMAIL>` | Voliteľný e-mail (neaktívny, kým platí `ENABLE_EMAIL_REPORT = false`) |

- [ ] *(Voliteľné)* Doplň tréningový plán do hárku **`Program`** (bez zadania plánu umožní PWA pridať vlastný názov jednotky a cviky ručne).

## 4. Kontrola `STEPS_API_TOKEN` v `ScriptProperties`

- [ ] V Apps Script otvor **Nastavenia projektu → Vlastnosti skriptu** a over, že kľúč `STEPS_API_TOKEN` existuje a má dĺžku aspoň **32 znakov** *(pri prípadnom ručnom prepise môžeš vygenerovať nový token príkazom `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`; backend používa `serverToken.trim()`).*
- [ ] Token **nikdy** nezapisuj do `Config`, `Data`, repozitára ani HTML reportov.

## 5. Nasadenie Apps Script Web App (`/exec`)

- [ ] Klikni na **Nasadiť → Nové nasadenie**.
- [ ] Typ: **Webová aplikácia**.
- [ ] Spustiť ako: **Ja (vlastník tabuľky)**.
- [ ] Kto má prístup: **Ktokoľvek** *(každé volanie chráni `STEPS_API_TOKEN` v `POST` tele; limit tela je `64 KB`)*.
- [ ] Schváľ oprávnenia a skopíruj výslednú URL:
  `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
- [ ] *(Voliteľné)* Ak chceš automaticky ukladať 14-dňové reporty na Google Drive, pridaj v **Spúšťače (Triggers)** týždenný spúšťač pre `generateWeeklyReport` s vyplneným `report_folder_id`. E-maily ostanú vypnuté, kým je `ENABLE_EMAIL_REPORT = false`.

## 6. Nasadenie statickej PWA na GitHub Pages

- [ ] Uisti sa, že v koreni repozitára existuje prázdny súbor **`.nojekyll`** (zabráni Jekyll spracovaniu na GitHub Pages).
- [ ] Nahraj statické súbory (`index.html`, `styles.css`, `app.js`, `training.js`, `sw.js`, `manifest.json`, `icon-192.png`, `icon-512.png`, `.nojekyll`). Všetky cesty v šablóne používajú relatívny prefix `./`, takže fungujú aj v podadresári `https://<uzivatel>.github.io/<nazov-repozitara>/`.
- [ ] Over, že v `sw.js` je `CACHE_NAME = 'kroky-shell-v10'` a `'./training.js'` je v `CORE_ASSETS`.

> **Dôležité upozornenie (zdieľaný `localStorage` pod GitHub Pages):** Ak je na jednom prehliadačovom profile pod rovnakým originom (`https://<uzivatel>.github.io`) otvorených viac inštancií PWA v rôznych podadresároch, **zdieľajú rovnaký `localStorage`** (všetkých 5 kľúčov: `steps_pwa_config_v1`, `steps_pwa_snapshot_v2`, `steps_pwa_queue_v2`, `steps_pwa_day_mode_v1`, `steps_pwa_training_v1`). Každý klient musí používať vlastné zariadenie, samostatný prehliadačový profil alebo vlastnú doménu/subdoménu.

## 7. Pripojenie mobilu klienta

- [ ] Otvor PWA URL v prehliadači na mobile klienta (Android Chrome / iOS Safari).
- [ ] Na obrazovke **Pripojenie tabuľky (`setupView`)** zadaj:
  - Apps Script Web App URL končiacu na `/exec`
  - Tajný `STEPS_API_TOKEN` pre tohto klienta
- [ ] Klikni **Uložiť a pripojiť** a nainštaluj aplikáciu na plochu (**Pridať na plochu** / **Inštalovať aplikáciu**).

## 8. Dymový test (3 minúty)

- [ ] Stavový indikátor prejde na zelené pripojenie bez chyby `UNAUTHORIZED`.
- [ ] **`Kroky` (`panelSteps`):** pridaj `+100`, obnov stránku, over zápis v hárku `Data` a vráť `−100`.
- [ ] **`Deň` (`panelDay`):** v režime `Jednoduché` over zobrazenie iba povolených modulov z `enabled_modules` bez horizontálneho posuvu na `360×800`.
- [ ] **`Tréning` (`panelTraining`):** otvor 3. záložku, over lazy-load `Program`, pridaj sériu typu `warmup` a sériu typu `working` — skontroluj, že **pracovný objem** počíta výhradne `working` série (**Working Sets Only**). Spusť a zruš `#restTimerBar`. Po uložení over riadky v `Sets` (stĺpec `load_kg` a textový `target_reps`) a automatickú synchronizáciu v `Data` (`training_done = TRUE`).
- [ ] **`Report` (`reportModalBackdrop`):** vyber **14 dní** → **Načítať**, over kartu **Silový tréning**, slovenskú verdikt vetu a stiahni súbor cez **`Stiahnuť HTML`** (aplikácia neotvára nové `blob:` okno).
- [ ] Over, že stiahnutý HTML report neobsahuje token, `/exec` URL, Spreadsheet ID ani osobné e-maily.

## 9. Čisté zdroje pre Gemini Notebook (Fitness Coach)

- [ ] Raz týždenne vygeneruj a stiahni 14- alebo 30-dňový offline `.html` report (príp. jeho PDF export cez `Tlačiť → Uložiť ako PDF` v prehliadači).
- [ ] Over, že exportované reporty ostávajú mimo git repozitára (`.gitignore` blokuje `*-report*.html`, `exports/` a `.impeccable/`).
- [ ] Nahraj do klientovho **Gemini Notebook** len aktuálny čistý report bez tajomstiev:
  - Telesná hmotnosť z `Data.weight_kg` a externá záťaž/objem zo `Sets.load_kg` sú v reporte striktne oddelené.
  - Pracovný objem a počet pracovných sérií vychádzajú z metodiky **Working Sets Only** (`warmup`, `backoff`, `drop` sa nezapočítavajú).
  - Graf váhy zobrazuje všetky retenčné značky `S/C/Z/A/M` v samostatnom pruhu pod osou X a dátovo podloženú verdikt vetu.
