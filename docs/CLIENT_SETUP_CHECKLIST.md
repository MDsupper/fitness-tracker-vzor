# CLIENT_SETUP_CHECKLIST — Nasadenie pre nového klienta (`v9.0.0`)

Reprodukovateľný postup krok-za-krokom na vytvorenie nezávislej kópie **Kroky & Deň** pre nového klienta **bez úpravy jadra kódu**.

> **Bezpečnostná zásada:** Nikdy nezdieľaj ani neukladaj skutočný `STEPS_API_TOKEN`, `/exec` URL ani Spreadsheet ID do git repozitára. Všetky nižšie uvedené hodnoty ako `<SPREADSHEET_ID>` sú len zástupné značky.

---

## 1. Kópia Google Sheet (`Data` + `Config`)

- [ ] Vytvor novú kópiu Google Sheet pre klienta (napr. `Kroky & Deň — Klient Ukážka`).
- [ ] Poznač si ID tabuľky z URL: `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`.
- [ ] Skontroluj hárok **`Data`** (ak je prázdny, `Code.gs` automaticky vytvorí riadok 1 pri prvom volaní). Kanonické stĺpce:
  - Core: `date`, `steps`, `weight_kg`, `sleep_duration_min`, `sleep_quality`, `training_done`, `activity_type`, `workout_label`, `kcal`, `high_salt_carbs`, `alcohol`, `navel_cm`
  - Optional: `protein_g`, `resting_hr_bpm`, `menstruation`
- [ ] Vytvor hárok **`Config`** (`A = kľúč`, `B = hodnota`).

## 2. Vyplnenie hárku `Config`

Vyplň stĺpce `A` a `B` (pozri aj ukážku v `config/client-config.example.json`):

| Stĺpec A (`key`) | Príklad hodnoty (stĺpec B) | Poznámka |
| :--- | :--- | :--- |
| `client_label` | `Klient Ukážka` | Krátky štítok klienta v PWA a reporte |
| `timezone` | `Europe/Bratislava` | Časové pásmo klienta (IANA) |
| `goal_steps` | `10000` | Denný cieľ krokov |
| `max_steps` | `100000` | Bezpečnostný strop krokov na deň |
| `goal_kcal` | `2200` | Denný kalorický cieľ pre report a graf |
| `goal_protein_g` | `150` | Cieľ bielkovín (ak je modul `protein_g` zapnutý) |
| `enabled_modules` | `steps,weight,sleep,training,kcal,retention_flags,navel_cm` | Pridaj voliteľne `protein_g`, `resting_hr`, `menstruation` |
| `report_folder_id` | `<REPORT_FOLDER_ID>` | Voliteľné ID priečinka na Google Drive pre týždenné reporty |
| `report_email` | `<CLIENT_EMAIL>` | Voliteľný e-mail pre automatický týždenný report |

## 3. Vloženie Apps Script súborov

- [ ] V kópii Google Sheet otvor **Rozšírenia → Apps Script**.
- [ ] Vytvor/nahraď súbor `Code.gs` obsahom `apps-script/Code.gs`.
- [ ] Pridaj súbor `Report.gs` s obsahom `apps-script/Report.gs`.
- [ ] Ulož projekt (`Ctrl+S`).

## 4. Vygenerovanie a uloženie `STEPS_API_TOKEN`

- [ ] Vygeneruj unikátny náhodný token s dĺžkou aspoň **32 znakov** (napr. v PowerShell/Node):
  ```powershell
  node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
  ```
- [ ] V Apps Script otvor **Nastavenia projektu (ozubené koliesko) → Vlastnosti skriptu**.
- [ ] Pridaj novú vlastnosť:
  - Kľúč: `STEPS_API_TOKEN`
  - Hodnota: *(vygenerovaný 48-znakový hex reťazec)*
- [ ] Token **nikdy** nezapisuj do hárku `Config` ani do `Data`.

## 5. Nasadenie Apps Script Web App (`/exec`)

- [ ] Klikni na **Nasadiť → Nové nasadenie**.
- [ ] Typ: **Webová aplikácia**.
- [ ] Spustiť ako: **Ja (vlastník tabuľky)**.
- [ ] Kto má prístup: **Ktokoľvek** *(prístup chráni `STEPS_API_TOKEN` v `POST` tele)*.
- [ ] Schváľ oprávnenia a skopíruj výslednú URL v tvare:
  `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
- [ ] *(Voliteľné)* V sekcii **Spúšťače (Triggers)** pridaj časový spúšťač pre funkciu `generateWeeklyReport` (napr. každú nedeľu ráno), ak máš vyplnené `report_folder_id` alebo `report_email`.

## 6. Nasadenie statickej PWA

- [ ] Nahraj statické súbory z koreňa šablóny (`index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.json`, `icon-192.png`, `icon-512.png`) na HTTPS hosting (napr. GitHub Pages, Cloudflare Pages alebo Netlify).
- [ ] Over, že v `sw.js` je `CACHE_NAME = 'kroky-shell-v9'`.
- [ ] Hosting môže byť jeden zdieľaný pre všetkých klientov — každý klient sa pripája na vlastnú `/exec` URL a token lokálne v mobile.

## 7. Pripojenie mobilu klienta

- [ ] Otvor PWA URL v prehliadači na mobile klienta (Android Chrome / iOS Safari).
- [ ] Na obrazovke **Pripojenie tabuľky (`setupView`)** zadaj:
  - Apps Script Web App URL končiacu na `/exec`
  - Tajný `STEPS_API_TOKEN` pre tohto klienta
- [ ] Klikni **Uložiť a pripojiť**.
- [ ] Nainštaluj aplikáciu na plochu (**Pridať na plochu** / **Inštalovať aplikáciu**).

## 8. Dymový test (2 minúty)

- [ ] Horný stavový indikátor prejde na zelené pripojenie bez chyby `UNAUTHORIZED`.
- [ ] Na obrazovke `Kroky` pridaj `+100`, obnov stránku a skontroluj, že hodnota sa zapísala do hárku `Data` (a potom ju vráť `−100`).
- [ ] Na obrazovke `Deň` v režime `Jednoduché` skontroluj, že sa zobrazujú iba moduly z `enabled_modules` a všetko sa zmestí bez horizontálneho posuvu.
- [ ] Otestuj rýchle prepnutie príznaku `Soľ/sacharidy` alebo zápis `kcal` a over, že zápis sedí v správnych stĺpcoch podľa hlavičky.
- [ ] Klikni na **Report** v hlavičke, vyber **14 dní** → **Načítať** a over zobrazenie súhrnu a stiahnutie `.html` súboru.
- [ ] Over, že stiahnutý HTML report neobsahuje token, `/exec` URL ani Spreadsheet ID.

## 9. Týždenný HTML report pre Gemini Notebook Fitness Coach

- [ ] Raz týždenne (alebo automaticky cez `generateWeeklyReport`) vygeneruj a stiahni 14- alebo 30-dňový offline `.html` report.
- [ ] Nahraj stiahnutý súbor `.html` (alebo jeho tlačový PDF export cez `Tlačiť → Uložiť ako PDF`) ako nový zdroj do klientovho **Gemini Notebook** (Fitness Coach).
- [ ] Report obsahuje čistú týždennú tabuľku, 7-dňový kĺzavý priemer hmotnosti, odhad `TDEE`, grafy krokov/kalórií a vysvetlenia retenčných skokov `> +0,4 kg` so značkami `S/C/Z/A/M`.
