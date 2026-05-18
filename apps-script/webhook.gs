/**
 * Resilience – Apps Script webhook
 *
 * Receives form submissions from the frontend, computes the deterministic
 * X/Y position and quadrant, calls Claude for interpretation and virtue_note,
 * appends a row to the Google Sheet.
 *
 * Deploy:
 *   1. Open https://script.google.com → create new project named "Resilience".
 *   2. Replace default Code.gs with this file's contents.
 *   3. Add Script Property `ANTHROPIC_API_KEY` (Project Settings → Script Properties).
 *   4. Add Script Property `SHEET_ID` with the target Google Sheet ID.
 *   5. Deploy → New deployment → Type: Web app → Execute as: me, Who has access: Anyone.
 *   6. Copy the deployment URL into src/config.js → WEBHOOK_URL.
 *
 * Manual redeploy required whenever this file changes (Deploy → Manage
 * deployments → pencil → Version: New version → Deploy). URL stays the same.
 */

const VERSION = 'v0.1';

const SHEET_HEADERS = [
  'submission_id', 'timestamp', 'workshop_id', 'name', 'duration_sec',
  'answers_json', 'score_x_raw', 'score_y_raw', 'archetype',
  'virtue_friend', 'virtue_foe', 'virtue_note',
  'score_x_final', 'score_y_final', 'outlier_flag', 'interpretation',
  'age', 'education', 'field', 'gender',
  'user_agent', 'version'
];

// Mirror of src/questions.js QUESTIONS scoring weights. Kept duplicated
// on purpose — Apps Script can't ES-import. Update both files together.
const QUESTION_WEIGHTS = {
  q1_lottery_or_long_life: {
    a: { dx: 2,  dy: 6  },
    b: { dx: -2, dy: -6 }
  },
  q2_saturday_morning: {
    a: { dx: -5, dy: 5  },
    b: { dx: 5,  dy: 5  },
    c: { dx: -5, dy: -5 },
    d: { dx: 5,  dy: -5 }
  },
  q3_smartest_or_most_liked: {
    a: { dx: -7, dy: 1  },
    b: { dx: 7,  dy: -1 }
  },
  q4_train_four_hours: {
    a: { dx: -4, dy: 6  },
    b: { dx: -5, dy: -3 },
    c: { dx: 6,  dy: 4  },
    d: { dx: -3, dy: -5 }
  },
  q5_wedding_no: {
    a: { dx: -4, dy: 5  },
    b: { dx: 4,  dy: -5 }
  },
  q6_car_breakdown: {
    a: { dx: -6, dy: 6  },
    b: { dx: 4,  dy: 4  },
    c: { dx: 6,  dy: 2  },
    d: { dx: 0,  dy: -7 }
  },
  q7_when_or_how: {
    a: { dx: -3, dy: 6  },
    b: { dx: -3, dy: -6 }
  },
  q8_three_am_sleepless: {
    a: { dx: -4, dy: 6  }, // Vstanu a něco začnu dělat
    b: { dx: -5, dy: -3 }, // Ležím a nervuju se
    c: { dx: -5, dy: -6 }, // Ležím a jsem úplně v pohodě
    d: { dx: 4,  dy: 5  }  // Zkouším vědecky doporučené metody
  },
  q9_boring_party: {
    a: { dx: 3,  dy: -7 },
    b: { dx: -3, dy: 7  }
  },
  q10_cancer_cure_or_loved_one: {
    a: { dx: 7,  dy: 3  },
    b: { dx: -7, dy: -3 }
  }
};

// VIA virtue -> quadrant affinity (for Claude prompt context).
const VIRTUE_QUADRANT = {
  moudrost:     'internal_acceptor',
  statecnost:   'internal_actor',
  spravedlnost: 'external_actor',
  leadership:   'external_actor',
  mirnost:      'internal_acceptor',
  vira:         'external_acceptor',
  nadeje:       'internal_actor',
  laska:        'external_acceptor'
};

const VIRTUE_LABEL = {
  moudrost: 'Moudrost', statecnost: 'Statečnost', spravedlnost: 'Spravedlnost',
  leadership: 'Leadership', mirnost: 'Mírnost', vira: 'Víra',
  nadeje: 'Naděje', laska: 'Láska'
};

const ARCHETYPE_INFO = {
  internal_actor: {
    public_name: 'Architekt',
    description: 'Vnitřní zdroje + Akce. Spoléhá na sebe, aktivně řeší, sám staví ven z problému.',
    strength: 'agency, sebedůvěra, rychlost rozhodování',
    blind_spot: 'izolace, vyhoření, neumí požádat o pomoc',
    diagonal: 'Společník — opřít se o druhé, dovolit si zranitelnost'
  },
  internal_acceptor: {
    public_name: 'Mudrc',
    description: 'Vnitřní zdroje + Akceptace. Krize jej zastaví, pracuje s tím, co se nedá změnit.',
    strength: 'vyrovnanost, dlouhý dech, schopnost ustát nejistotu',
    blind_spot: 'tenká hranice mezi přijetím a rezignací, izolace pod rouškou hloubky',
    diagonal: 'Mobilizér — vyjít ven, sezvat lidi, organizovat akci'
  },
  external_actor: {
    public_name: 'Mobilizér',
    description: 'Vnější opora + Akce. Krize? Zvedne telefon. Sezve lidi, řeší společně.',
    strength: 'kolektivní akce, mobilizace sítě, rychlá spolupráce',
    blind_spot: 'závislost na okolí, aktivismus jako útěk od vnitřní práce',
    diagonal: 'Mudrc — ticho, vlastní hlas, čas o samotě'
  },
  external_acceptor: {
    public_name: 'Společník',
    description: 'Vnější opora + Akceptace. Tam, kde se nedá nic změnit, hledá blízkost.',
    strength: 'hluboké vztahy, soucit bez sentimentu, schopnost být s druhým v bolesti',
    blind_spot: 'utopení se ve společném smutku, kolektivní rezignace, ztráta hranic',
    diagonal: 'Architekt — vlastní agency, jasné hranice, převzít akci'
  }
};

// ---------------------------------------------------------------------------
// Webhook entrypoints
// ---------------------------------------------------------------------------

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const result = processSubmission_(payload);
    return jsonResponse_(result);
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  // Dashboard read endpoint. Returns aggregated submissions for a workshop_id.
  try {
    const workshop_id = (e.parameter && e.parameter.w) || 'online';
    const rows = readSubmissions_(workshop_id);
    return jsonResponse_({
      ok: true,
      workshop_id: workshop_id,
      count: rows.length,
      rows: rows
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

// ---------------------------------------------------------------------------
// Core pipeline
// ---------------------------------------------------------------------------

function processSubmission_(payload) {
  // payload = {
  //   workshop_id, name, duration_sec, answers: {q1: 'a', ...},
  //   virtue_friend, virtue_foe, demographics: {age, education, field, gender},
  //   user_agent
  // }

  const score = computeScore_(payload.answers || {});
  const archetype = determineArchetype_(score.x, score.y);

  // Call Claude with everything; PII stays out of the LLM payload.
  const claude_out = callClaude_({
    answers: payload.answers,
    x: score.x,
    y: score.y,
    archetype: archetype,
    virtue_friend: payload.virtue_friend,
    virtue_foe: payload.virtue_foe
  });

  const submission_id = Utilities.getUuid();
  const row = {
    submission_id: submission_id,
    timestamp: new Date().toISOString(),
    workshop_id: payload.workshop_id || 'online',
    name: payload.name || '',
    duration_sec: payload.duration_sec || 0,
    answers_json: JSON.stringify(payload.answers || {}),
    score_x_raw: score.x_raw,
    score_y_raw: score.y_raw,
    archetype: archetype,
    virtue_friend: payload.virtue_friend || '',
    virtue_foe: payload.virtue_foe || '',
    virtue_note: claude_out.virtue_note || '',
    score_x_final: score.x,
    score_y_final: score.y,
    outlier_flag: false,
    interpretation: claude_out.interpretation || '',
    age: (payload.demographics && payload.demographics.age) || '',
    education: (payload.demographics && payload.demographics.education) || '',
    field: (payload.demographics && payload.demographics.field) || '',
    gender: (payload.demographics && payload.demographics.gender) || '',
    user_agent: payload.user_agent || '',
    version: VERSION
  };

  appendRow_(row);

  return {
    ok: true,
    submission_id: submission_id,
    x: score.x,
    y: score.y,
    archetype: archetype,
    public_name: ARCHETYPE_INFO[archetype].public_name,
    interpretation: claude_out.interpretation,
    virtue_note: claude_out.virtue_note
  };
}

// ---------------------------------------------------------------------------
// Scoring (deterministic; mirror of src/questions.js)
// ---------------------------------------------------------------------------

function computeScore_(answers) {
  let dx = 0, dy = 0;
  for (const q_id in QUESTION_WEIGHTS) {
    const code = answers[q_id];
    if (!code) continue;
    const w = QUESTION_WEIGHTS[q_id][code];
    if (!w) continue;
    dx += w.dx;
    dy += w.dy;
  }
  const x_raw = 50 + dx;
  const y_raw = 50 + dy;
  return {
    x_raw: x_raw,
    y_raw: y_raw,
    x: Math.max(0, Math.min(100, x_raw)),
    y: Math.max(0, Math.min(100, y_raw))
  };
}

function determineArchetype_(x, y) {
  if (x < 50 && y >= 50) return 'internal_actor';
  if (x < 50 && y < 50)  return 'internal_acceptor';
  if (x >= 50 && y >= 50) return 'external_actor';
  return 'external_acceptor';
}

// ---------------------------------------------------------------------------
// Claude API (tools mode for structured output)
// ---------------------------------------------------------------------------

function callClaude_(ctx) {
  const api_key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!api_key) {
    return { interpretation: '[ANTHROPIC_API_KEY není nastavený]', virtue_note: '' };
  }

  const arch = ARCHETYPE_INFO[ctx.archetype];
  const friend_label = VIRTUE_LABEL[ctx.virtue_friend] || ctx.virtue_friend || '(nevybráno)';
  const foe_label = VIRTUE_LABEL[ctx.virtue_foe] || ctx.virtue_foe || '(nevybráno)';
  const friend_q = VIRTUE_QUADRANT[ctx.virtue_friend] || 'neutral';
  const foe_q = VIRTUE_QUADRANT[ctx.virtue_foe] || 'neutral';
  const friend_arch = (ARCHETYPE_INFO[friend_q] && ARCHETYPE_INFO[friend_q].public_name) || '—';
  const foe_arch = (ARCHETYPE_INFO[foe_q] && ARCHETYPE_INFO[foe_q].public_name) || '—';

  const system_prompt =
    'Jsi pomocník při výkladu výsledků dotazníku o resilienci. Účastník vyplnil 10 behaviorálních otázek a vybral dvě ctnosti z VIA klasifikace (jednu pro přítele, jednu pro nepřítele).\n\n' +
    'Tvoje úkoly:\n' +
    '1. Napsat interpretaci behaviorálního kvadrantu (3–4 věty), zakončenou jedním konkrétním doporučením z DIAGONÁLNÍHO kvadrantu.\n' +
    '2. Napsat virtue_note (3–4 věty) — porovnat výběr přítele a nepřítele s behaviorálním kvadrantem, komentovat soulad nebo disonanci.\n\n' +
    'Pravidla:\n' +
    '- Nehýbat pozicí ani archetypem. Ty jsou determinované předem.\n' +
    '- Pište česky, tykáním, neformálním ale profesionálním tónem.\n' +
    '- Vyhněte se psychologickému jargonu, ale buďte přesní.\n' +
    '- Žádné slibování, žádný coaching ve smyslu „musíš". Spíš pozorování a nabídka.\n' +
    '- Vyhněte se škatulkování typu „jsi prostě Architekt". Lidé se mohou pohybovat napříč.';

  const user_prompt =
    'BEHAVIORÁLNÍ VÝSLEDEK\n' +
    '— Kvadrant: ' + arch.public_name + ' (' + ctx.archetype + ')\n' +
    '— Pozice: X=' + ctx.x + ' (Vnitřní 0 ↔ Vnější 100), Y=' + ctx.y + ' (Akceptace 0 ↔ Akce 100)\n' +
    '— Síla: ' + arch.strength + '\n' +
    '— Slepá skvrna: ' + arch.blind_spot + '\n' +
    '— Diagonála (sem směřuj doporučení): ' + arch.diagonal + '\n\n' +
    'VIA VOLBY\n' +
    '— Přítel: ' + friend_label + ' (afinita ke kvadrantu: ' + friend_arch + ')\n' +
    '— Nepřítel: ' + foe_label + ' (afinita ke kvadrantu: ' + foe_arch + ')\n\n' +
    'ODPOVĚDI NA OTÁZKY\n' +
    JSON.stringify(ctx.answers, null, 2) + '\n\n' +
    'Napiš `interpretation` a `virtue_note` přes nástroj `save_outputs`.';

  const body = {
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: system_prompt,
    tools: [{
      name: 'save_outputs',
      description: 'Uloží interpretaci a poznámku k volbě ctností.',
      input_schema: {
        type: 'object',
        properties: {
          interpretation: {
            type: 'string',
            description: '3–4 věty: behaviorální kvadrant + jedno akční doporučení z diagonálního kvadrantu.'
          },
          virtue_note: {
            type: 'string',
            description: '3–4 věty: porovnání VIA voleb (přítel/nepřítel) s behaviorálním kvadrantem.'
          }
        },
        required: ['interpretation', 'virtue_note']
      }
    }],
    tool_choice: { type: 'tool', name: 'save_outputs' },
    messages: [{ role: 'user', content: user_prompt }]
  };

  const response = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': api_key,
      'anthropic-version': '2023-06-01'
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  const code = response.getResponseCode();
  if (code !== 200) {
    return {
      interpretation: '[Claude API error ' + code + ']',
      virtue_note: response.getContentText().slice(0, 300)
    };
  }

  const json = JSON.parse(response.getContentText());
  const tool_use = (json.content || []).find(c => c.type === 'tool_use');
  if (!tool_use) {
    return { interpretation: '[no tool_use in response]', virtue_note: '' };
  }
  return {
    interpretation: tool_use.input.interpretation || '',
    virtue_note: tool_use.input.virtue_note || ''
  };
}

// ---------------------------------------------------------------------------
// Sheet I/O
// ---------------------------------------------------------------------------

function getSheet_() {
  const sheet_id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!sheet_id) throw new Error('SHEET_ID není nastavený v Script Properties');
  const ss = SpreadsheetApp.openById(sheet_id);
  let sheet = ss.getSheets()[0];
  // Initialize header row if empty.
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(SHEET_HEADERS);
  }
  return sheet;
}

function appendRow_(row) {
  const sheet = getSheet_();
  const values = SHEET_HEADERS.map(h => (h in row ? row[h] : ''));
  sheet.appendRow(values);
}

function readSubmissions_(workshop_id) {
  const sheet = getSheet_();
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0];
  const w_idx = headers.indexOf('workshop_id');
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][w_idx]) !== String(workshop_id)) continue;
    const obj = {};
    headers.forEach((h, j) => { obj[h] = data[i][j]; });
    // Don't ship PII to the dashboard payload — only first name is OK.
    rows.push({
      submission_id: obj.submission_id,
      timestamp: obj.timestamp,
      name: obj.name,
      x: obj.score_x_final,
      y: obj.score_y_final,
      archetype: obj.archetype,
      virtue_friend: obj.virtue_friend,
      virtue_foe: obj.virtue_foe,
      interpretation: obj.interpretation,
      virtue_note: obj.virtue_note
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Utils
// ---------------------------------------------------------------------------

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
