# Resilience

Webový dotazník, který mapuje vztah k odolnosti (resilience) na 2D plochu **Vnitřní zdroje ↔ Vnější opora × Akce ↔ Akceptace** a přiřazuje účastníky ke čtyřem archetypům: **Architekt, Mudrc, Mobilizér, Společník**.

Sesterský projekt k **EvalAI** (`kdojsem.inspiruj.se`). Stejná architektura, jiná tématická vrstva.

Plný kontext, design rozhodnutí a stav viz [`CLAUDE.md`](./CLAUDE.md).

## Stav

**v0.1 — design hotový, čeká implementace frontendu.**

Hotovo: definice otázek a vah, scoring funkce, Apps Script webhook skeleton, lokální test.

Chybí: forknutí frontendových souborů z EvalAI repa, deploy Apps Script + Netlify.

## Quickstart pro lokální vývoj

```bash
# Sanity check scoringu
node scoring-test.mjs
```

## Struktura

- `CLAUDE.md` — kontext projektu, design rozhodnutí, instrukce pro budoucí AI session
- `src/questions.js` — definice 10 scoring otázek + Q11 VIA + Q12 demografie, scoring funkce
- `apps-script/webhook.gs` — Apps Script backend (kopíruje se ručně do GAS editoru)
- `scoring-test.mjs` — lokální Node test scoring formule
- `src/` (TBD) — frontend HTML/JS/CSS (čeká na fork z EvalAI)

## Konvence

- UI a obsah: čeština
- Kód, komentáře, commit messages: angličtina
- Bez build stepu, vanilla JS / HTML / CSS

## Bezpečnost

Žádné PII v LLM payloadu. Sheety jsou soukromé. Claude API klíč jen v Apps Script Script Properties. Detaily v `CLAUDE.md`.
