// Resilience – question definitions
//
// Scoring model:
//   X axis: 0 = Vnitřní zdroje, 100 = Vnější opora
//   Y axis: 0 = Akceptace, 100 = Akce
//   Final position = clamp(50 + sum(deltas), 0, 100) on each axis.
//
// Quadrant determination (deterministic, no LLM involvement):
//   X<50, Y>=50  -> internal_actor    (Architekt)
//   X<50, Y<50   -> internal_acceptor (Mudrc)
//   X>=50, Y>=50 -> external_actor    (Mobilizér)
//   X>=50, Y<50  -> external_acceptor (Společník)
//
// Q11 (VIA virtues) is a soft layer — it never affects X/Y. It feeds
// the LLM `virtue_note` interpretation only.
//
// Q12 (demographics) is optional and never affects scoring.

export const AXES = {
  x: { label_low: 'Vnitřní zdroje', label_high: 'Vnější opora' },
  y: { label_low: 'Akceptace', label_high: 'Akce' }
};

export const QUADRANTS = {
  internal_actor: {
    public_name: 'Architekt',
    coords: 'X<50, Y>=50',
    strength: 'agency, sebedůvěra, rychlost rozhodování',
    blind_spot: 'izolace, vyhoření, neumí požádat o pomoc',
    diagonal: 'external_acceptor' // Společník
  },
  internal_acceptor: {
    public_name: 'Mudrc',
    coords: 'X<50, Y<50',
    strength: 'vyrovnanost, dlouhý dech, schopnost ustát nejistotu',
    blind_spot: 'tenká hranice mezi přijetím a rezignací, izolace',
    diagonal: 'external_actor' // Mobilizér
  },
  external_actor: {
    public_name: 'Mobilizér',
    coords: 'X>=50, Y>=50',
    strength: 'kolektivní akce, mobilizace sítě, spolupráce',
    blind_spot: 'závislost na okolí, útěk od vnitřní práce',
    diagonal: 'internal_acceptor' // Mudrc
  },
  external_acceptor: {
    public_name: 'Společník',
    coords: 'X>=50, Y<50',
    strength: 'hluboké vztahy, soucit bez sentimentu',
    blind_spot: 'kolektivní rezignace, ztráta hranic',
    diagonal: 'internal_actor' // Architekt
  }
};

// VIA virtues — used in Q11. The `quadrant` field is the primary affinity
// used by the LLM in virtue_note. NOT used in scoring.
export const VIRTUES = [
  { code: 'moudrost',     label: 'Moudrost',     quadrant: 'internal_acceptor' },
  { code: 'statecnost',   label: 'Statečnost',   quadrant: 'internal_actor' },
  { code: 'spravedlnost', label: 'Spravedlnost', quadrant: 'external_actor' },
  { code: 'leadership',   label: 'Leadership',   quadrant: 'external_actor' },
  { code: 'mirnost',      label: 'Mírnost',      quadrant: 'internal_acceptor' },
  { code: 'vira',         label: 'Víra',         quadrant: 'external_acceptor' },
  { code: 'nadeje',       label: 'Naděje',       quadrant: 'internal_actor' },
  { code: 'laska',        label: 'Láska',        quadrant: 'external_acceptor' }
];

// Q1–Q10: scoring questions. Each option carries (dx, dy) weights.
// `baseline_pct` is the share of n=1600 respondents from the original
// "20 ujetých otázek" survey who picked that option (PDF-sourced
// questions only; null for original questions).
export const QUESTIONS = [
  {
    id: 'q1_lottery_or_long_life',
    source: 'pdf',
    type: 'binary',
    text: 'Radši byste vyhráli 100 milionů v loterii a žili tak dlouho, jak vám určil osud, anebo nevyhráli nic, ale měli šanci žít dvakrát déle?',
    options: [
      { code: 'a', label: '100 milionů teď, osudová délka života', dx: 2,  dy: 6,  baseline_pct: 42.9 },
      { code: 'b', label: 'Nic, ale dvakrát delší život',           dx: -2, dy: -6, baseline_pct: 57.1 }
    ]
  },
  {
    id: 'q2_saturday_morning',
    source: 'original',
    type: 'multi4',
    text: 'Sobota ráno, nikdo nic nečeká. Co se stane nejpravděpodobněji?',
    options: [
      { code: 'a', label: 'Vstávám v sedm, kafe, mám plán dne',         dx: -5, dy: 5,  baseline_pct: null },
      { code: 'b', label: 'Volám kamarádovi: „Co dneska?"',             dx: 5,  dy: 5,  baseline_pct: null },
      { code: 'c', label: 'Postel, kniha, snídaně se vleče',            dx: -5, dy: -5, baseline_pct: null },
      { code: 'd', label: 'Jdu na trh, někoho tam stejně potkám',       dx: 5,  dy: -5, baseline_pct: null }
    ]
  },
  {
    id: 'q3_smartest_or_most_liked',
    source: 'pdf',
    type: 'binary',
    text: 'Chtěli byste být mezi všemi svými známými nejchytřejší, anebo nejoblíbenější člověk?',
    options: [
      { code: 'a', label: 'Nejchytřejší',  dx: -7, dy: 1,  baseline_pct: 33.5 },
      { code: 'b', label: 'Nejoblíbenější', dx: 7,  dy: -1, baseline_pct: 66.5 }
    ]
  },
  {
    id: 'q4_train_four_hours',
    source: 'original',
    type: 'multi4',
    text: 'Čtyřhodinová cesta vlakem, sám. Jak to strávíš?',
    options: [
      { code: 'a', label: 'Notebook, dotahuju resty',                          dx: -4, dy: 6,  baseline_pct: null },
      { code: 'b', label: 'Sluchátka, audiokniha, vlastní bublina',            dx: -5, dy: -3, baseline_pct: null },
      { code: 'c', label: 'Dáš se do řeči s tím proti, kdo zajímavě vypadá',   dx: 6,  dy: 4,  baseline_pct: null },
      { code: 'd', label: 'Koukáš z okna, čas se rozpouští',                   dx: -3, dy: -5, baseline_pct: null }
    ]
  },
  {
    id: 'q5_wedding_no',
    source: 'pdf',
    type: 'binary',
    text: 'Jste ženich nebo nevěsta a oddávající se ptá, jestli si svého partnera chcete vzít. Co je pro vás přijatelnější: že NE řeknete vy, anebo váš partner?',
    options: [
      { code: 'a', label: 'Já řeknu NE',          dx: -4, dy: 5,  baseline_pct: 36.8 },
      { code: 'b', label: 'Partner řekne NE',     dx: 4,  dy: -5, baseline_pct: 63.2 }
    ]
  },
  {
    id: 'q6_car_breakdown',
    source: 'original',
    type: 'multi4',
    text: 'Auto ti uprostřed cesty zhasne. Co první?',
    options: [
      { code: 'a', label: 'Otevřeš kapotu. Něco snad poznáš',                dx: -6, dy: 6,  baseline_pct: null },
      { code: 'b', label: 'Voláš asistenci, máš pojistku přesně na tohle',   dx: 4,  dy: 4,  baseline_pct: null },
      { code: 'c', label: 'Voláš kamaráda, co se v autech vyzná',            dx: 6,  dy: 2,  baseline_pct: null },
      { code: 'd', label: 'Sedneš si do trávy. Někdo se zastaví',            dx: 0,  dy: -7, baseline_pct: null }
    ]
  },
  {
    id: 'q7_when_or_how',
    source: 'pdf',
    type: 'binary',
    text: 'Chtěli byste raději vědět, KDY zemřete, anebo JAK zemřete?',
    options: [
      { code: 'a', label: 'KDY',  dx: -3, dy: 6,  baseline_pct: 40.9 },
      { code: 'b', label: 'JAK',  dx: -3, dy: -6, baseline_pct: 59.1 }
    ]
  },
  {
    id: 'q8_three_am_sleepless',
    source: 'original',
    type: 'multi4',
    text: 'Když nemůžeš spát ve tři ráno, co děláš?',
    options: [
      { code: 'a', label: 'Vstanu, něco udělám — uklidím, napíšu mail',          dx: -4, dy: 6,  baseline_pct: null },
      { code: 'b', label: 'Knížku, podcast, čekám až to přejde',                 dx: -5, dy: -4, baseline_pct: null },
      { code: 'c', label: 'Píšu zprávu kamarádce v jiném časovém pásmu',         dx: 6,  dy: 2,  baseline_pct: null },
      { code: 'd', label: 'Ležím, nechám to být. Jednou ráno přijde',            dx: 0,  dy: -7, baseline_pct: null }
    ]
  },
  {
    id: 'q9_boring_party',
    source: 'pdf',
    type: 'binary',
    text: 'Jste na večírku a bavíte se s nejnudnějším člověkem na světě. Jak to ukončíte, když máte na výběr jen ze dvou možností: buď na dotyčného spadne lustr a bude muset být převezen do nemocnice s otřesem mozku, anebo mu řeknete: „Můžete už zmlknout, protože ty vaše nudné řeči se nedají poslouchat"?',
    options: [
      { code: 'a', label: 'Spadne na něj lustr',         dx: 3,  dy: -7, baseline_pct: 24.2 },
      { code: 'b', label: 'Řeknete mu, ať už mlčí',      dx: -3, dy: 7,  baseline_pct: 75.8 }
    ]
  },
  {
    id: 'q10_cancer_cure_or_loved_one',
    source: 'pdf',
    type: 'binary',
    text: 'Co si vyberete: že objevíte stoprocentně účinný lék proti rakovině, ale až poté, co na tuto nemoc zemře nejdůležitější osoba ve vašem životě, anebo že nezemře, ale vy žádný lék neobjevíte?',
    options: [
      { code: 'a', label: 'Lék objevíte (osoba zemře)',              dx: 7,  dy: 3,  baseline_pct: 30.1 },
      { code: 'b', label: 'Osoba nezemře, lék neobjevíte',           dx: -7, dy: -3, baseline_pct: 69.9 }
    ]
  }
];

// Q11 — VIA virtue selection (soft layer, no scoring effect).
// UI: render virtues in random order in a 2x4 grid on two screens.
// Screen 1: pick virtue for FRIEND. Screen 2: pick virtue for FOE
// (disable the friend choice).
export const Q11 = {
  id: 'q11_virtues',
  type: 'virtue_select',
  friend_prompt: 'Tvůj nejlepší přítel by měl mít primárně tuhle ctnost:',
  foe_prompt: 'I nepřítel by měl mít ctnost. Jakou by měl mít ten tvůj?',
  virtues: VIRTUES // imported above; UI shuffles per render
};

// Q12 — optional demographics. Identical to EvalAI.
export const Q12 = {
  id: 'q12_demographics',
  type: 'demographics',
  fields: [
    {
      key: 'age',
      label: 'Věk',
      options: ['under_25', '26_35', '36_45', '46_55', '56_65', 'over_65', 'na']
    },
    {
      key: 'education',
      label: 'Vzdělání',
      options: ['zs', 'ss_no_matur', 'ss_matur', 'vs', 'na']
    },
    {
      key: 'field',
      label: 'Obor',
      options: [
        'it', 'marketing', 'finance', 'science', 'health', 'creative',
        'industry', 'public', 'business', 'student', 'retired', 'other', 'na'
      ]
    },
    {
      key: 'gender',
      label: 'Pohlaví',
      options: ['female', 'male', 'other', 'na']
    }
  ],
  skippable: true
};

// ---------------------------------------------------------------------------
// Scoring functions — used by webhook.gs (server-side) and scoring-test.mjs
// (local sanity check). Pure functions, no side effects.
// ---------------------------------------------------------------------------

/**
 * Compute X/Y position from answers.
 * @param {Object} answers - { q1_lottery_or_long_life: 'a', q2_...: 'b', ... }
 * @returns {{ x_raw: number, y_raw: number, x: number, y: number }}
 */
export function computeScore(answers) {
  let dx_sum = 0;
  let dy_sum = 0;

  for (const q of QUESTIONS) {
    const chosen_code = answers[q.id];
    if (chosen_code == null) continue;
    const opt = q.options.find(o => o.code === chosen_code);
    if (!opt) continue;
    dx_sum += opt.dx;
    dy_sum += opt.dy;
  }

  const x_raw = 50 + dx_sum;
  const y_raw = 50 + dy_sum;

  return {
    x_raw,
    y_raw,
    x: clamp(x_raw, 0, 100),
    y: clamp(y_raw, 0, 100)
  };
}

/**
 * Deterministic archetype from (x, y). Threshold 50 on both axes.
 */
export function determineArchetype(x, y) {
  if (x < 50 && y >= 50) return 'internal_actor';     // Architekt
  if (x < 50 && y < 50)  return 'internal_acceptor';  // Mudrc
  if (x >= 50 && y >= 50) return 'external_actor';    // Mobilizér
  return 'external_acceptor';                          // Společník
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
