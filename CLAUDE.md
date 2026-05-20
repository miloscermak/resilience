# Resilience – Resilience Mapper

Webový dotazník (10 scoring otázek + Q11 VIA ctnosti + Q12 nepovinná demografie) pro workshopy a online sběr o resilienci. Mapuje účastníky na 2D plochu: **Vnitřní zdroje ↔ Vnější opora × Akce ↔ Akceptace**. Čtyři kvadranty s archetypy: **Architekt, Mudrc, Mobilizér, Společník**. VIA ctnosti (přítel + nepřítel) slouží jako kvalitativní barva, **NE** jako klasifikační vstup — viz „Metodologické principy" níž.

Architektonicky vychází z projektu **EvalAI** (`kdojsem.inspiruj.se`), který mapuje vztah k AI. Stejný stack, stejný princip tvrdá vs měkká data, jiná tématická vrstva.

Use case: na začátku workshopu Milos zobrazí QR kód, účastníci vyplní telefonem (~3 min), Milos pak živě promítne scatter plot a komentuje skupinu. Sekundárně: online sběr pro budoucí studii a kalibraci vah.

---

## Aktuální stav

Fáze: **v0.2 — aplikace běží end-to-end, čeká Netlify deploy pro veřejné použití.**

- [x] Design os, kvadrantů, archetypů (Architekt / Mudrc / Mobilizér / Společník)
- [x] 10 scoring otázek vybraných (5 vlastních + 5 z PDF "20 ujetých otázek" s baseline daty z 1 600 odpovědí)
- [x] Q11 VIA ctnosti: 8 ctností (Moudrost, Statečnost, Spravedlnost, Leadership, Mírnost, Víra, Naděje, Láska), výběr 1 přítel + 1 nepřítel
- [x] Q12 demografie převzata z EvalAI
- [x] Definice scoring vah (Δx, Δy) pro každou volbu v `src/questions.js` (UMD-style — `window.RESILIENCE` v prohlížeči, `module.exports` v Node)
- [x] `apps-script/webhook.gs` se scoring funkcí, Claude prompt strukturou, doGet endpointem
- [x] Lokální `scoring-test.cjs` pro sanity check vah (35 testů projde)
- [x] **Frontend dotazník** (`src/index.html`, `src/app.js`, `src/style.css`) — state machine pro welcome → Q1..Q10 → Q11 friend → Q11 foe → Q12 demografie → result; auto-advance, VIA grid 2×4 s random pořadím, DEV mód funguje lokálně bez backendu
- [x] **Dashboard** (`src/dashboard.html`, `src/dashboard.js`, `src/dashboard.css`) — SVG scatter plot s 4 kvadranty Architekt/Mudrc/Mobilizér/Společník, tooltip s VIA volbami, JSON/MD export, auto-refresh 10 s
- [x] **Admin start page** (`src/start.html`, `src/start.js`, `src/start.css`) — QR generator, live counter polling
- [x] `netlify.toml` převzat z EvalAI
- [x] **Apps Script deploy** — GAS projekt `Resilience webhook`, Google Sheet `Resilience – data`, Script Properties (`ANTHROPIC_API_KEY`, `SHEET_ID`) nastaveny
- [x] **Naplnit `src/config.js`** — webhook URL nastavená v obou polích
- [ ] **Netlify deploy** — nový site, default `*.netlify.app` URL pro čtvrtek; vlastní `*.inspiruj.se` později
- [ ] **První ostrý test** na workshopu / online
- [ ] **Kalibrace vah** z reálných dat (prahy kvadrantů, případně přerozdělení vah)

---

## Stack

- **Frontend:** vanilla HTML + JS (single-page form), bez frameworku, bez build stepu. Mobile-first, čeština.
- **Hosting:** Netlify, build z GitHub repa, auto-deploy z `main`.
- **Backend:** Google Apps Script jako webhook → zápis do Google Sheets na Milošově osobním Google účtu.
- **LLM:** Claude API (`claude-sonnet-4-6`). Volá se z Apps Script po submitu. Vstup: všech 12 odpovědí + finální X/Y + kvadrant. Výstup přes tools API: `interpretation` (3–4 věty tvrdé analýzy + akční doporučení z diagonálního kvadrantu) + `virtue_note` (3–4 věty úvahy nad výběrem přítele/nepřítele z VIA, porovnání s behaviorálním kvadrantem).
- **Dashboard:** druhá HTML stránka, čte z Sheets přes Apps Script doGet. Filter `?w=<workshop_id>`. Auto-refresh 10 s.

---

## Osy a kvadranty

- **X: 0 = Vnitřní zdroje ←→ 100 = Vnější opora**
- **Y: 0 = Akceptace ←→ 100 = Akce**
- Práh: 50/50. Žádné fuzzy zóny ve v0.1.

| Kvadrant | Souřadnice | Archetyp (internal label) | Veřejný název | Síla | Slepá skvrna | Diagonála |
|---|---|---|---|---|---|---|
| TL | X<50, Y≥50 | `internal_actor` | **Architekt** | agency, sebedůvěra | izolace, vyhoření | Společník |
| BL | X<50, Y<50 | `internal_acceptor` | **Mudrc** | vyrovnanost, dlouhý dech | tenká hranice mezi přijetím a rezignací | Mobilizér |
| TR | X≥50, Y≥50 | `external_actor` | **Mobilizér** | kolektivní akce, mobilizace sítě | závislost na okolí, útěk od vnitřní práce | Mudrc |
| BR | X≥50, Y<50 | `external_acceptor` | **Společník** | hluboké vztahy, soucit | kolektivní rezignace, ztráta hranic | Architekt |

LLM v `interpretation` doporučuje akci z **diagonálního** kvadrantu — to je workshopově nejcennější insight ("co ti chybí, co se trapně necítíš dělat").

---

## Struktura repa

```
resilience/
├── CLAUDE.md           # tento soubor
├── README.md           # quickstart
├── netlify.toml        # publish dir = src, /dashboard a /start hezké URL
├── docs/               # TBD — full design dokument
├── src/
│   ├── index.html      # dotazník, načítá config.js + questions.js + app.js
│   ├── app.js          # state machine welcome → Q1..Q10 → Q11 friend → Q11 foe → Q12 → result
│   ├── questions.js    # UMD — window.RESILIENCE + module.exports; QUESTIONS, VIRTUES, scoring fns
│   ├── style.css       # paleta amber, mobile-first
│   ├── dashboard.html  # SVG scatter plot
│   ├── dashboard.js    # render, tooltip s VIA volbami, JSON/MD export, auto-refresh 10 s
│   ├── dashboard.css
│   ├── start.html      # admin page s QR
│   ├── start.js        # QR generator + counter polling
│   ├── start.css
│   └── config.js       # webhookUrl + dashboardJsonUrl (zatím prázdné, čekají na Apps Script deploy)
├── apps-script/
│   └── webhook.gs      # doPost, doGet, scoring (mirror src/questions.js), Claude API, Sheet I/O
└── scoring-test.cjs    # Node sanity check vah (35 testů)
```

**Pozor na duplicitu vah:** Scoring weights jsou definované jak v `src/questions.js` (jako primární zdroj), tak v `apps-script/webhook.gs` (`QUESTION_WEIGHTS`). Při změně vah aktualizovat OBA soubory.

---

## Metodologické principy

**Tvrdá data ≠ měkká vrstva.** Princip převzatý z EvalAI po incidentu, kdy LLM klasifikace z animal metaphor generovala disonance.

| | Vstup | Zpracování | Výstup |
|---|---|---|---|
| **Tvrdá data** | Q1–Q10 | Deterministický scoring (vážené součty + clamp) | X (0–100), Y (0–100), kvadrant |
| **Měkká data** | Q11 VIA ctnosti (přítel + nepřítel) | Claude — pouze čte, neklasifikuje | Úvaha (`virtue_note`) |
| **Slovní hodnocení** | Všech 12 + finální X/Y + kvadrant | Claude píše | `interpretation` s doporučením |

VIA volby se **podílí jen na textu**, ne na pozici. Žádné LLM modifikátory X/Y. Kvadrant se odvozuje **deterministicky** z X/Y, ne z LLM výstupu.

### Další principy

- **Self-rating se ignoruje.** Žádná otázka typu "jak odolný se cítíš?". Vše skrz behaviorální preference a hypotetická dilemata.
- **Anonymita.** Žádné PII kromě křestního jména. Demografie kategorická a nepovinná.
- **Mobile-first.** ~95 % vyplňování z telefonu po QR.
- **3 minuty max.** Otázek je 12, z toho 2 jsou rychlé (VIA výběr, demografie skipovatelná).
- **Baseline data.** 5 z 10 scoring otázek pochází z dotazníku "20 ujetých otázek" (n=1 600). V dashboardu se používá pro live porovnání: *"Jsi v X % menšině."*
- **Online dataset (`workshop_id = "online"`) ≠ workshop dataset.** Stejné pravidlo jako v EvalAI.

---

## Q1–Q10: Scoring otázky

Plný popis včetně vah v `src/questions.js`. Stručný přehled:

| # | Otázka | Zdroj | Typ | Baseline |
|---|---|---|---|---|
| 1 | 100M v loterii × dvojnásobný život | PDF | binary | 57 % volí 2× život |
| 2 | Sobota ráno, jak se nejpravděpodobněji odehraje | vlastní | 4-choice | — |
| 3 | Mezi známými nejchytřejší × nejoblíbenější | PDF | binary | 67 % nejoblíbenější |
| 4 | Vlak 4 hodiny sám, jak to strávíš | vlastní | 4-choice | — |
| 5 | NE u oltáře — ty × partner | PDF | binary | 63 % partner |
| 6 | Auto zhasne, co první | vlastní | 4-choice | — |
| 7 | KDY × JAK zemřete | PDF | binary | 59 % JAK |
| 8 | Nemůžeš spát ve tři ráno | vlastní | 4-choice | — |
| 9 | Nudný společník: lustr × řekni zmlkni | PDF | binary | 76 % zmlkni |
| 10 | Lék na rakovinu × smrt milovaného | PDF | binary | 70 % nezemře |

Maximální dosažitelná suma Δ je cca ±45 na osu, finální X/Y = clamp(50 + sum, 0, 100). Žádná jedna otázka nemůže vystřelit výsledek do extrému — pro extrémní polohu je nutná konzistence napříč 6+ otázkami.

---

## Q11 — VIA ctnosti (měkká vrstva)

Účastník vybere **1 ctnost pro přítele** a **1 pro nepřítele** z osmi:

**Moudrost · Statečnost · Spravedlnost · Leadership · Mírnost · Víra · Naděje · Láska**

(4 kardinální + 3 teologické + Leadership jako 8. ctnost pro vyrovnání Mobilizéra. Důvod pro Leadership místo Vůdcovství: politicky čistší, v česku se v byznysu používá jako loanword bez baggage.)

Mapování ctnost → kvadrant je v `src/questions.js`, používá LLM v `virtue_note` k porovnání deklarovaných hodnot s behaviorálním kvadrantem.

Pořadí v gridu 2×4 je **náhodné při každém načtení** (mitigation poziční bias).

Klíčová věta nad výběrem nepřítele:

> *"I nepřítel by měl mít ctnost. Jakou by měl mít ten tvůj?"*

Druhá obrazovka **vylučuje** ctnost zvolenou pro přítele (zašedlá / disabled).

---

## Q12 — demografie (volitelná)

Identická s EvalAI, přejato 1:1:

| Pole | Hodnoty |
|---|---|
| `age` | under_25 / 26_35 / 36_45 / 46_55 / 56_65 / over_65 / na |
| `education` | zs / ss_no_matur / ss_matur / vs / na |
| `field` | it / marketing / finance / science / health / creative / industry / public / business / student / retired / other / na |
| `gender` | female / male / other / na |

Skip button přeskočí vyplnění celé obrazovky.

---

## Sheet schema (cílové)

Identické se strukturou EvalAI, jen archetype má 4 nové hodnoty:

```
A submission_id          L virtue_note
B timestamp              M score_x_final
C workshop_id            N score_y_final
D name                   O outlier_flag (vždy false ve v0.1)
E duration_sec           P interpretation
F answers_json           Q age
G score_x_raw            R education
H score_y_raw            S field
I archetype              T gender
J virtue_friend          U user_agent
K virtue_foe             V version
```

`archetype` ∈ {`internal_actor`, `internal_acceptor`, `external_actor`, `external_acceptor`} — deterministický kvadrant.

---

## Živý deployment (stav k 2026-05-20)

| Komponenta | Stav | Detail |
|---|---|---|
| **Apps Script projekt** | ✅ nasazený | název `Resilience webhook`, na Milošově Google účtu (`extracermak@gmail.com`) |
| **Web app URL** | ✅ živá | `https://script.google.com/macros/s/AKfycbz2NyMZ1HTPzNfNUIwRepMtHsklQ5DnPcEsebtRzAQuz0wDeKhppvOqfojzBoosN2vsvw/exec` — slouží pro POST (submit) i GET (dashboard) |
| **Google Sheet** | ✅ vytvořený | název `Resilience – data`, SHEET_ID v Script Properties |
| **Script Properties** | ✅ nastavené | `ANTHROPIC_API_KEY` (vlastní klíč pro tento projekt), `SHEET_ID` |
| **`src/config.js`** | ✅ naplněný | webhook URL v `webhookUrl` i `dashboardJsonUrl` |
| **Smoke test** | ✅ prošel | end-to-end ověřeno 2026-05-20 — submit → scoring → Claude → zápis do Sheetu → result screen |
| **Netlify** | ⏳ čeká | viz „Deploy → Netlify (TODO)" níž |

**Pozor:** Web app URL je v gitu (`src/config.js`). To je v pořádku — sám o sobě nic neodhalí (Claude klíč ani Sheet data nejsou veřejné, jen agregovaný JSON). Workshop_id je obfuskace, ne autentizace; dashboard URL se nemá veřejně linkovat.

---

## Workflow (po dostavbě)

### Development
- Frontend: editovat `src/*`, otevírat lokálně v prohlížeči, žádný build.
- Apps Script: lokálně v `apps-script/webhook.gs` jako referenční zdroj, deploy ručně přes Apps Script editor.
- Před commitem: smoke test (vyplnit dotazník end-to-end, ověřit zápis do Sheetů, ověřit Claude odpověď).

### Deploy
- **Frontend:** push do `main` → Netlify auto-deploy (až bude Netlify site připojený).
- **Apps Script:** **manuální redeploy** vždy, když se mění `webhook.gs` (`Deploy → Manage deployments → tužka → Version: New version → Deploy`). URL deploymentu zůstává stejná, takže `config.js` se nemění.
- **Sheet schema:** přidání nového sloupce do existujícího sheetu Apps Script **neudělá sám** — nutné v Google Sheets ručně doplnit hlavičku na správnou pozici.

### Deploy → Netlify (TODO — další krok)
1. https://app.netlify.com/start → **Import an existing project** → GitHub → vybrat resilience repo.
2. Build settings: **Base directory** prázdné, **Build command** prázdné, **Publish directory** `src`.
3. **Deploy site** → dostaneš `https://<random>.netlify.app`.
4. Tu URL použij pro QR kód na `/start`. Vlastní subdoménu `*.inspiruj.se` lze nastavit kdykoli později (Domain settings).
5. `netlify.toml` v repu už zařizuje hezké URL `/dashboard` a `/start` (bez `.html`).

### Workshop flow
1. Milos otevře `/start.html` → zadá workshop_id (např. `cez-2026-06-15`)
2. Zobrazí QR → účastníci vyplní telefonem (~3 min)
3. Milos přepne na `/dashboard.html?w=cez-2026-06-15`
4. Body naskakují v reálném čase, hover ukáže jméno + zvolené ctnosti
5. Po skončení: export JSON / MD z dashboardu

---

## Konvence

- **UI a obsah:** čeština
- **Kód, komentáře, commit messages:** angličtina
- **Commit messages:** stručné, imperativ
- **CSS:** žádný framework, vlastní minimalistický styl
- **JS:** ES modules, žádný build step
- **Soubory:** jeden soubor = jedna zodpovědnost

---

## Bezpečnost a soukromí

- Žádné PII kromě křestního jména
- Demografie je kategorická a nepovinná, nedeanonymizuje
- Sheety jsou soukromé (Milošův Google), publikovaný je jen agregovaný JSON pro dashboard
- Dashboard URL se nesmí veřejně linkovat (workshop_id je obfuskace, ne autentizace)
- Claude API klíč je v Apps Script Script Properties, **nikdy v frontendu**
- LLM dostává odpovědi + skóre + VIA volby + kvadrant. **Žádné PII** (jméno, IP, user agent) se do LLM neposílá.
- Nikdy nemazat ani nepřepisovat existující data v Sheetech bez explicitního souhlasu Miloše

---

## Pro Claude (instrukce pro budoucí session)

Když do tohoto projektu vstoupíš znovu:

1. **Přečti tento soubor.** Hlavně sekce „Metodologické principy", „Aktuální stav", a tabulku archetypů.
2. **Zkontroluj `git log`** — co se od minula stalo.
3. **Pamatuj si rozdělení tvrdá vs měkká data.** Nikdy nenavrhuj, aby LLM hýbal X/Y nebo dělal klasifikaci kvadrantů.
4. **VIA ctnosti jsou měkká vrstva.** Jen LLM vstup, neovlivňují pozici.
5. **Apps Script změny vyžadují manuální redeploy** — vždy to napiš Milošovi explicitně, on to udělá.
6. **Před netriviální akcí se ptej.** Hlavně před deploy, mazáním, nebo změnou scoring vah.
7. **Po hotovém milníku aktualizuj stav** v tomto souboru a commitni.

### Reference k EvalAI

Resilience má stejnou architekturu jako EvalAI (`kdojsem.inspiruj.se`). Když potřebuješ vědět, jak řešit nějaký detail (struktura `app.js`, dashboard rendering, demografická obrazovka, atd.), podívej se nejdřív do EvalAI repa — pravděpodobně to tam je vyřešené a stačí to forknout s minimálními úpravami.
