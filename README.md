# Resilience

Webový dotazník, který mapuje vztah k odolnosti (resilience) na 2D plochu **Vnitřní zdroje ↔ Vnější opora × Akce ↔ Akceptace** a přiřazuje účastníky ke čtyřem archetypům: **Architekt, Mudrc, Mobilizér, Společník**.

Sesterský projekt k **EvalAI** (`kdojsem.inspiruj.se`). Stejná architektura, jiná tématická vrstva.

Plný kontext, design rozhodnutí a stav viz [`CLAUDE.md`](./CLAUDE.md).

## Stav

**v0.2 — frontend hotový, čeká deploy.**

Hotovo:
- Definice otázek, scoring vah a archetypů (`src/questions.js`)
- Frontend dotazník (`src/index.html`, `src/app.js`, `src/style.css`)
- Live dashboard se scatter plotem (`src/dashboard.html`, `src/dashboard.js`, `src/dashboard.css`)
- Admin start page s QR kódem (`src/start.html`, `src/start.js`, `src/start.css`)
- Apps Script backend (`apps-script/webhook.gs`)
- Lokální test scoringu (`scoring-test.cjs`)
- Netlify config (`netlify.toml`)

Chybí:
- Deploy Apps Script projektu + nový Google Sheet
- Naplnit `src/config.js` (webhookUrl, dashboardJsonUrl)
- Netlify site z `main` na subdoménu `*.inspiruj.se`
- Smoke test end-to-end
- Kalibrace vah z reálných dat

## Lokální vývoj

```bash
# Sanity check scoringu
node scoring-test.cjs

# Otevřít dotazník v prohlížeči (DEV mód — payload jde do console)
cd src && python3 -m http.server 8000
# pak http://localhost:8000
```

V DEV módu (prázdný `webhookUrl` v `config.js`) frontend lokálně spočítá skóre a archetyp z `questions.js`, ale interpretation/virtue_note nahradí placeholderem.

## Deploy

### 1. Apps Script + Google Sheet

1. https://script.google.com → New project, name `Resilience`
2. Code.gs → vlož obsah `apps-script/webhook.gs`
3. Project Settings → Script Properties:
   - `ANTHROPIC_API_KEY` = sk-ant-…
   - `SHEET_ID` = ID nového Google Sheetu
4. Deploy → New deployment → Web app → Execute as: me, Who has access: Anyone
5. Zkopíruj deployment URL → `src/config.js` (`webhookUrl` i `dashboardJsonUrl`)

### 2. Netlify

1. New site from Git → vyber repo
2. Build settings: publish dir `src`, žádný build command
3. Custom subdoména na `*.inspiruj.se` (TBD)

### 3. Workshop flow

1. Otevři `/start` → zadej workshop ID (např. `cez-2026-06-15`)
2. Zobraz QR účastníkům, přepni dashboard na druhý monitor
3. Po skončení: export JSON / MD z dashboardu

## Konvence

- UI a obsah: čeština
- Kód, komentáře, commit messages: angličtina
- Bez build stepu, vanilla JS / HTML / CSS

## Bezpečnost

Žádné PII v LLM payloadu. Sheety jsou soukromé. Claude API klíč jen v Apps Script Script Properties. Detaily v `CLAUDE.md`.
