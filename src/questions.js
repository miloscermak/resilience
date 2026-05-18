/* Resilience – question definitions, scoring, archetype determination.
 *
 * UMD-style: in the browser, sets `window.RESILIENCE` with all exports.
 * In Node (CommonJS), populates `module.exports` for the local test.
 *
 * Scoring model:
 *   X axis: 0 = Vnitřní zdroje, 100 = Vnější opora
 *   Y axis: 0 = Akceptace,      100 = Akce
 *   Final position = clamp(50 + sum(deltas), 0, 100) on each axis.
 *
 * Quadrant determination (deterministic, no LLM involvement):
 *   X<50, Y>=50   -> internal_actor    (Architekt)
 *   X<50, Y<50    -> internal_acceptor (Mudrc)
 *   X>=50, Y>=50  -> external_actor    (Mobilizér)
 *   X>=50, Y<50   -> external_acceptor (Společník)
 *
 * Q11 (VIA virtues) is a soft layer — it never affects X/Y. It feeds
 * the LLM `virtue_note` interpretation only.
 *
 * Q12 (demographics) is optional and never affects scoring.
 */

(function (global) {
  'use strict';

  const AXES = {
    x: { label_low: 'Vnitřní zdroje', label_high: 'Vnější opora' },
    y: { label_low: 'Akceptace',      label_high: 'Akce' }
  };

  const QUADRANTS = {
    internal_actor: {
      public_name: 'Architekt',
      coords: 'X<50, Y>=50',
      strength: 'agency, sebedůvěra, rychlost rozhodování',
      blind_spot: 'izolace, vyhoření, neumí požádat o pomoc',
      diagonal: 'external_acceptor'
    },
    internal_acceptor: {
      public_name: 'Mudrc',
      coords: 'X<50, Y<50',
      strength: 'vyrovnanost, dlouhý dech, schopnost ustát nejistotu',
      blind_spot: 'tenká hranice mezi přijetím a rezignací, izolace',
      diagonal: 'external_actor'
    },
    external_actor: {
      public_name: 'Mobilizér',
      coords: 'X>=50, Y>=50',
      strength: 'kolektivní akce, mobilizace sítě, spolupráce',
      blind_spot: 'závislost na okolí, útěk od vnitřní práce',
      diagonal: 'internal_acceptor'
    },
    external_acceptor: {
      public_name: 'Společník',
      coords: 'X>=50, Y<50',
      strength: 'hluboké vztahy, soucit bez sentimentu',
      blind_spot: 'kolektivní rezignace, ztráta hranic',
      diagonal: 'internal_actor'
    }
  };

  // VIA virtues — used in Q11. The `quadrant` field is the primary affinity
  // used by the LLM in virtue_note. NOT used in scoring.
  const VIRTUES = [
    { code: 'moudrost',     label: 'Moudrost',     quadrant: 'internal_acceptor' },
    { code: 'statecnost',   label: 'Statečnost',   quadrant: 'internal_actor'    },
    { code: 'spravedlnost', label: 'Spravedlnost', quadrant: 'external_actor'    },
    { code: 'leadership',   label: 'Leadership',   quadrant: 'external_actor'    },
    { code: 'mirnost',      label: 'Mírnost',      quadrant: 'internal_acceptor' },
    { code: 'vira',         label: 'Víra',         quadrant: 'external_acceptor' },
    { code: 'nadeje',       label: 'Naděje',       quadrant: 'internal_actor'    },
    { code: 'laska',        label: 'Láska',        quadrant: 'external_acceptor' }
  ];

  // Q1–Q10: scoring questions. Each option carries (dx, dy) weights.
  // `baseline_pct` is the share of n=1600 respondents from the original
  // "20 ujetých otázek" survey who picked that option (PDF-sourced
  // questions only; null for original questions).
  const QUESTIONS = [
    {
      id: 'q1_lottery_or_long_life',
      source: 'pdf',
      type: 'binary',
      text: 'Radši byste vyhráli 100 milionů v loterii a žili tak dlouho, jak vám určil osud, anebo nevyhráli nic, ale měli šanci žít dvakrát déle?',
      options: [
        { code: 'a', label: '100 milionů teď, stejně dlouhý život', dx: 2,  dy: 6,  baseline_pct: 42.9 },
        { code: 'b', label: 'Nic, ale dvakrát delší život',         dx: -2, dy: -6, baseline_pct: 57.1 }
      ]
    },
    {
      id: 'q2_saturday_morning',
      source: 'original',
      type: 'multi4',
      text: 'Sobota ráno, nikdo nic nečeká. Co se stane nejpravděpodobněji?',
      options: [
        { code: 'a', label: 'Vstávám v sedm, kafe, mám plán dne',     dx: -5, dy: 5,  baseline_pct: null },
        { code: 'b', label: 'Volám kamarádovi: „Co dneska?"',          dx: 5,  dy: 5,  baseline_pct: null },
        { code: 'c', label: 'Postel, kniha, dlouhá snídaně',           dx: -5, dy: -5, baseline_pct: null },
        { code: 'd', label: 'Jdu na trh, někoho tam potkám',           dx: 5,  dy: -5, baseline_pct: null }
      ]
    },
    {
      id: 'q3_smartest_or_most_liked',
      source: 'pdf',
      type: 'binary',
      text: 'Chtěli byste být mezi všemi svými známými nejchytřejší, anebo nejoblíbenější člověk?',
      options: [
        { code: 'a', label: 'Nejchytřejší',   dx: -7, dy: 1,  baseline_pct: 33.5 },
        { code: 'b', label: 'Nejoblíbenější', dx: 7,  dy: -1, baseline_pct: 66.5 }
      ]
    },
    {
      id: 'q4_train_four_hours',
      source: 'original',
      type: 'multi4',
      text: 'Čtyřhodinová cesta vlakem, sám. Jak to strávíš?',
      options: [
        { code: 'a', label: 'Notebook, dotahuju resty, práce',                    dx: -4, dy: 6,  baseline_pct: null },
        { code: 'b', label: 'Sluchátka, audiokniha, vlastní svět',                dx: -5, dy: -3, baseline_pct: null },
        { code: 'c', label: 'Dám se do řeči se spolucestujícím',                  dx: 6,  dy: 4,  baseline_pct: null },
        { code: 'd', label: 'Koukám z okna, snažím se nudit a nedělat nic',       dx: -3, dy: -5, baseline_pct: null }
      ]
    },
    {
      id: 'q5_wedding_no',
      source: 'pdf',
      type: 'binary',
      text: 'Jste ženich nebo nevěsta a oddávající se ptá, jestli si svého partnera chcete vzít. Co je pro vás přijatelnější: že NE řeknete vy, anebo váš partner?',
      options: [
        { code: 'a', label: 'Já řeknu NE',      dx: -4, dy: 5,  baseline_pct: 36.8 },
        { code: 'b', label: 'Partner řekne NE', dx: 4,  dy: -5, baseline_pct: 63.2 }
      ]
    },
    {
      id: 'q6_car_breakdown',
      source: 'original',
      type: 'multi4',
      text: 'Auto se uprostřed cesty porouchá. Co uděláš jako první?',
      options: [
        { code: 'a', label: 'Otevřu kapotu. Třeba si něčeho všimnu',           dx: -6, dy: 6,  baseline_pct: null },
        { code: 'b', label: 'Volám asistenci, přesně na tohle je pojistka',    dx: 4,  dy: 4,  baseline_pct: null },
        { code: 'c', label: 'Volám kamarádovi, který se v autech vyzná',       dx: 6,  dy: 2,  baseline_pct: null },
        { code: 'd', label: 'Sednu si do trávy, třeba někdo zastaví',          dx: 0,  dy: -7, baseline_pct: null }
      ]
    },
    {
      id: 'q7_when_or_how',
      source: 'pdf',
      type: 'binary',
      text: 'Chtěli byste raději vědět, KDY zemřete, anebo JAK zemřete?',
      options: [
        { code: 'a', label: 'KDY', dx: -3, dy: 6,  baseline_pct: 40.9 },
        { code: 'b', label: 'JAK', dx: -3, dy: -6, baseline_pct: 59.1 }
      ]
    },
    {
      id: 'q8_three_am_sleepless',
      source: 'original',
      type: 'multi4',
      text: 'Když nemůžeš spát ve tři ráno, co děláš?',
      options: [
        { code: 'a', label: 'Vstanu a něco začnu dělat (uklidím, napíšu mail)', dx: -4, dy: 6,  baseline_pct: null },
        { code: 'b', label: 'Ležím a nervuju se, že budu ráno unavený',         dx: -5, dy: -3, baseline_pct: null },
        { code: 'c', label: 'Ležím a jsem úplně v pohodě',                      dx: -5, dy: -6, baseline_pct: null },
        { code: 'd', label: 'Zkouším vědecky doporučené metody, jak usnout',    dx: 4,  dy: 5,  baseline_pct: null }
      ]
    },
    {
      id: 'q9_boring_party',
      source: 'pdf',
      type: 'binary',
      text: 'Jste na večírku a bavíte se s nejnudnějším člověkem na světě. Jak to ukončíte, když máte na výběr jen ze dvou možností: buď na dotyčného spadne lustr a bude muset být převezen do nemocnice s otřesem mozku, anebo mu řeknete: „Můžete už zmlknout, protože ty vaše nudné řeči se nedají poslouchat"?',
      options: [
        { code: 'a', label: 'Spadne na něj lustr',    dx: 3,  dy: -7, baseline_pct: 24.2 },
        { code: 'b', label: 'Řeknete mu, ať už mlčí', dx: -3, dy: 7,  baseline_pct: 75.8 }
      ]
    },
    {
      id: 'q10_cancer_cure_or_loved_one',
      source: 'pdf',
      type: 'binary',
      text: 'Co si vyberete: že objevíte stoprocentně účinný lék proti rakovině, ale až poté, co na tuto nemoc zemře nejdůležitější osoba ve vašem životě, anebo že nezemře, ale vy žádný lék neobjevíte?',
      options: [
        { code: 'a', label: 'Lék objevíte (osoba zemře)',    dx: 7,  dy: 3,  baseline_pct: 30.1 },
        { code: 'b', label: 'Osoba nezemře, lék neobjevíte', dx: -7, dy: -3, baseline_pct: 69.9 }
      ]
    }
  ];

  // Q11 — VIA virtue selection (soft layer, no scoring effect).
  // Rendered as two consecutive screens in a 2x4 grid, random virtue order
  // per render. Screen 2 disables the friend choice.
  const Q11 = {
    id: 'q11_virtues',
    type: 'virtue_select',
    friend_prompt: 'Tvůj nejlepší přítel by měl mít primárně tuhle ctnost:',
    foe_prompt:    'I nepřítel by měl mít ctnost. Jakou by měl mít ten tvůj?',
    virtues: VIRTUES
  };

  // Q12 — optional demographics. Identical to EvalAI.
  const Q12 = {
    id: 'q12_demographics',
    type: 'demographics',
    fields: [
      {
        key: 'age',
        label: 'Věk',
        options: [
          { value: 'under_25', label: 'do 25 let' },
          { value: '26_35',    label: '26–35' },
          { value: '36_45',    label: '36–45' },
          { value: '46_55',    label: '46–55' },
          { value: '56_65',    label: '56–65' },
          { value: 'over_65',  label: 'nad 65' },
          { value: 'na',       label: 'Nechci uvést' }
        ]
      },
      {
        key: 'education',
        label: 'Nejvyšší dokončené vzdělání',
        options: [
          { value: 'zs',          label: 'Základní' },
          { value: 'ss_no_matur', label: 'Střední bez maturity' },
          { value: 'ss_matur',    label: 'Střední s maturitou' },
          { value: 'vs',          label: 'Vysokoškolské' },
          { value: 'na',          label: 'Nechci uvést' }
        ]
      },
      {
        key: 'field',
        label: 'Obor, ve kterém pracuješ',
        options: [
          { value: 'it',         label: 'IT / technologie' },
          { value: 'marketing',  label: 'Marketing / PR / komunikace' },
          { value: 'finance',    label: 'Finance / právo / audit' },
          { value: 'science',    label: 'Věda / vzdělávání' },
          { value: 'health',     label: 'Zdravotnictví' },
          { value: 'creative',   label: 'Kreativní obory / média' },
          { value: 'industry',   label: 'Výroba / inženýrství' },
          { value: 'public',     label: 'Státní správa / neziskovka' },
          { value: 'business',   label: 'Podnikání / management' },
          { value: 'student',    label: 'Studuji' },
          { value: 'retired',    label: 'V důchodu' },
          { value: 'other',      label: 'Jiné' },
          { value: 'na',         label: 'Nechci uvést' }
        ]
      },
      {
        key: 'gender',
        label: 'Pohlaví',
        options: [
          { value: 'female', label: 'Žena' },
          { value: 'male',   label: 'Muž' },
          { value: 'other',  label: 'Jiné' },
          { value: 'na',     label: 'Nechci uvést' }
        ]
      }
    ],
    skippable: true
  };

  // ---------------------------------------------------------------------
  // Scoring functions (pure, no side effects). Mirrored in webhook.gs.
  // ---------------------------------------------------------------------

  function computeScore(answers) {
    let dx = 0, dy = 0;
    for (let i = 0; i < QUESTIONS.length; i++) {
      const q = QUESTIONS[i];
      const code = answers[q.id];
      if (!code) continue;
      const opt = q.options.find(function (o) { return o.code === code; });
      if (!opt) continue;
      dx += opt.dx;
      dy += opt.dy;
    }
    const x_raw = 50 + dx;
    const y_raw = 50 + dy;
    return {
      x_raw: x_raw,
      y_raw: y_raw,
      x: clamp(x_raw, 0, 100),
      y: clamp(y_raw, 0, 100)
    };
  }

  function determineArchetype(x, y) {
    if (x < 50 && y >= 50) return 'internal_actor';
    if (x < 50 && y < 50)  return 'internal_acceptor';
    if (x >= 50 && y >= 50) return 'external_actor';
    return 'external_acceptor';
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Convenience for app.js: returns a flat list with Q1..Q10 then Q11 then Q12.
  function getAllScreens() {
    return QUESTIONS.concat([Q11, Q12]);
  }

  // ---------------------------------------------------------------------
  // Export — works in both browser (window) and Node (module.exports).
  // ---------------------------------------------------------------------

  const RESILIENCE = {
    AXES: AXES,
    QUADRANTS: QUADRANTS,
    VIRTUES: VIRTUES,
    QUESTIONS: QUESTIONS,
    Q11: Q11,
    Q12: Q12,
    computeScore: computeScore,
    determineArchetype: determineArchetype,
    getAllScreens: getAllScreens
  };

  if (typeof window !== 'undefined') {
    window.RESILIENCE = RESILIENCE;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RESILIENCE;
  }
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
