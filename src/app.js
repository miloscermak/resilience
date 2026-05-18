/* Resilience dotazník — frontend logika
 *
 * State machine (screen indexy):
 *   0           welcome
 *   1..10       Q1..Q10 (scoring otázky)
 *   11          Q11a — výběr ctnosti pro přítele
 *   12          Q11b — výběr ctnosti pro nepřítele
 *   13          Q12  — demografie (nepovinné, skipovatelné)
 *   14          thanks / result
 *
 * Skóre se NEPOČÍTÁ na frontendu — payload jde na webhook a Apps Script
 * provede scoring + Claude API. Frontend dostává finální (x, y, archetype,
 * interpretation, virtue_note) zpět a vykresluje result screen.
 */

(function () {
  'use strict';

  const config = window.RESILIENCE_CONFIG || {};
  const R = window.RESILIENCE || {};
  const QUESTIONS = R.QUESTIONS || [];
  const Q11 = R.Q11;
  const Q12 = R.Q12;
  const VIRTUES = R.VIRTUES || [];

  const container = document.getElementById('screen-container');
  const progressBar = document.getElementById('progress-bar');

  // ──────── screen plan ────────

  // index → screen descriptor
  const SCREENS = [
    { kind: 'welcome' },
    ...QUESTIONS.map(q => ({ kind: 'question', q })),
    { kind: 'virtue_friend' },
    { kind: 'virtue_foe' },
    { kind: 'demographics' },
    { kind: 'thanks' }
  ];

  const TOTAL = SCREENS.length;

  // ──────── state ────────

  const state = {
    workshop: getWorkshopFromUrl() || 'online',
    workshopFromUrl: !!getWorkshopFromUrl(),
    name: '',
    answers: {},          // { q1_lottery_or_long_life: 'a', ... }
    virtue_friend: '',    // virtue code
    virtue_foe: '',       // virtue code
    demographics: {},     // { age, education, field, gender }
    currentIndex: 0,
    startedAt: null,
    submitted: false,
    submitting: false,
    computing: false,
    submitError: null,
    result: null,
    virtuesShuffled: null // cached random order for both Q11 screens
  };

  function getWorkshopFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return (params.get('w') || params.get('workshop') || '').trim();
  }

  // ──────── navigation ────────

  function next() {
    if (state.currentIndex < TOTAL - 1) {
      state.currentIndex++;
      render();
    }
  }

  function back() {
    if (state.currentIndex > 0 && !state.submitted) {
      state.currentIndex--;
      render();
    }
  }

  function updateProgress() {
    const pct = Math.round((state.currentIndex / (TOTAL - 1)) * 100);
    progressBar.style.width = pct + '%';
  }

  // ──────── render dispatch ────────

  function render() {
    updateProgress();
    container.innerHTML = '';

    const screen = SCREENS[state.currentIndex];
    let el;
    switch (screen.kind) {
      case 'welcome':        el = renderWelcome(); break;
      case 'question':       el = renderQuestion(screen.q); break;
      case 'virtue_friend':  el = renderVirtue('friend'); break;
      case 'virtue_foe':     el = renderVirtue('foe'); break;
      case 'demographics':   el = renderDemographics(); break;
      case 'thanks':         el = renderThanks(); break;
      default:               el = document.createElement('div');
    }
    container.appendChild(el);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ──────── welcome ────────

  function renderWelcome() {
    const el = document.createElement('div');
    el.className = 'screen welcome';

    el.innerHTML = `
      <h1>Kde stojíš v odolnosti?</h1>
      <p>Resilience — odolnost — má dvě osy. Vnitřní zdroje nebo vnější opora? Akce, nebo akceptace? Z toho vychází čtyři archetypy. Deset otázek tě umístí na mapu. Osm ctností pak ukáže, kam tíhneš, i kam ti chybí.</p>
      <p>Anonymní. Stačí křestní jméno, e-mail nepotřebujeme.</p>

      <div class="field" style="margin-top: 24px;">
        <label class="field-label" for="name-input">Tvé křestní jméno</label>
        <input type="text" id="name-input" maxlength="40" autocomplete="given-name"
               value="${escapeAttr(state.name)}"
               placeholder="např. Pavla">
      </div>

      ${state.workshopFromUrl
        ? `<div class="welcome-meta"><span>Workshop: <strong>${escapeHtml(state.workshop)}</strong></span></div>`
        : `<div class="field">
             <label class="field-label" for="workshop-input">Kód workshopu</label>
             <input type="text" id="workshop-input" maxlength="40"
                    value="${escapeAttr(state.workshop)}"
                    placeholder="online">
             <small class="field-help">Vyplňuješ na webu? Nech <code>online</code>. Jsi na workshopu? Přepiš na kód, který ti dal lektor.</small>
           </div>`}

      <div class="error-msg" id="error-msg"></div>
      <div class="nav">
        <button class="btn btn-primary" id="start-btn">Začít</button>
      </div>
    `;

    const nameInput = el.querySelector('#name-input');
    const workshopInput = el.querySelector('#workshop-input');
    const startBtn = el.querySelector('#start-btn');
    const errorMsg = el.querySelector('#error-msg');

    nameInput.addEventListener('input', e => { state.name = e.target.value.trim(); });
    if (workshopInput) {
      workshopInput.addEventListener('input', e => { state.workshop = e.target.value.trim(); });
      workshopInput.addEventListener('blur', e => {
        if (!e.target.value.trim()) {
          state.workshop = 'online';
          e.target.value = 'online';
        }
      });
    }

    nameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') startBtn.click();
    });

    startBtn.addEventListener('click', () => {
      if (!state.name || state.name.length < 2) {
        errorMsg.textContent = 'Napiš prosím své křestní jméno.';
        nameInput.focus();
        return;
      }
      state.startedAt = Date.now();
      next();
    });

    if (window.matchMedia('(min-width: 640px)').matches) {
      setTimeout(() => nameInput.focus(), 100);
    }

    return el;
  }

  // ──────── question (binary / multi4) ────────

  function renderQuestion(q) {
    const el = document.createElement('div');
    el.className = 'screen';

    const qIdx = QUESTIONS.indexOf(q) + 1;
    const opts = q.options.map(opt => {
      const selected = state.answers[q.id] === opt.code;
      return `
        <button class="option ${selected ? 'selected' : ''}"
                data-code="${escapeAttr(opt.code)}" type="button">
          <span class="indicator"></span>
          <span>${escapeHtml(opt.label)}</span>
        </button>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-tag">Otázka ${qIdx} z 10</div>
      <h2 class="q-title">${escapeHtml(q.text)}</h2>
      <div class="options">${opts}</div>
      <div class="error-msg" id="error-msg"></div>
      <div class="nav">
        <button class="btn btn-secondary" id="back-btn" type="button" aria-label="Zpět">←</button>
        <button class="btn btn-primary" id="next-btn" type="button">Pokračovat</button>
      </div>
    `;

    el.querySelectorAll('.option').forEach(btn => {
      btn.addEventListener('click', () => {
        state.answers[q.id] = btn.dataset.code;
        render();
        autoAdvance(q);
      });
    });

    el.querySelector('#back-btn').addEventListener('click', back);
    el.querySelector('#next-btn').addEventListener('click', () => {
      if (!state.answers[q.id]) {
        showError('Vyber prosím odpověď.');
        return;
      }
      clearError();
      next();
    });

    return el;
  }

  function autoAdvance(q) {
    const idxBefore = state.currentIndex;
    setTimeout(() => {
      if (state.currentIndex === idxBefore && state.answers[q.id]) {
        next();
      }
    }, 320);
  }

  // ──────── virtue selection (Q11a + Q11b) ────────

  function ensureShuffledVirtues() {
    if (state.virtuesShuffled) return state.virtuesShuffled;
    const arr = VIRTUES.slice();
    // Fisher-Yates
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    state.virtuesShuffled = arr;
    return arr;
  }

  function renderVirtue(role) {
    const el = document.createElement('div');
    el.className = 'screen';

    const shuffled = ensureShuffledVirtues();
    const isFoe = role === 'foe';
    const friendChoice = state.virtue_friend;
    const currentChoice = isFoe ? state.virtue_foe : state.virtue_friend;
    const prompt = isFoe ? Q11.foe_prompt : Q11.friend_prompt;
    const sectionLabel = isFoe ? 'Ctnost · 2 ze 2' : 'Ctnost · 1 ze 2';

    const chips = shuffled.map(v => {
      const disabled = isFoe && v.code === friendChoice;
      const selected = v.code === currentChoice;
      return `
        <button class="virtue-chip ${selected ? 'selected' : ''}"
                data-code="${escapeAttr(v.code)}"
                ${disabled ? 'disabled' : ''}
                type="button">
          ${escapeHtml(v.label)}
        </button>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-tag">${sectionLabel}</div>
      <h2 class="q-title">${escapeHtml(prompt)}</h2>
      ${isFoe ? `<p class="virtue-foe-note">Pozor: i nepřítel je ctnostný. Jeho silná stránka tě fascinuje i dráždí zároveň. Tu, kterou sis vybral pro přítele, si vybrat nemůžeš.</p>` : ''}
      <div class="virtue-grid">${chips}</div>
      <div class="error-msg" id="error-msg"></div>
      <div class="nav">
        <button class="btn btn-secondary" id="back-btn" type="button" aria-label="Zpět">←</button>
        <button class="btn btn-primary" id="next-btn" type="button">Pokračovat</button>
      </div>
    `;

    el.querySelectorAll('.virtue-chip').forEach(btn => {
      if (btn.disabled) return;
      btn.addEventListener('click', () => {
        if (isFoe) state.virtue_foe = btn.dataset.code;
        else state.virtue_friend = btn.dataset.code;
        render();
        autoAdvanceVirtue(role);
      });
    });

    el.querySelector('#back-btn').addEventListener('click', back);
    el.querySelector('#next-btn').addEventListener('click', () => {
      const v = isFoe ? state.virtue_foe : state.virtue_friend;
      if (!v) {
        showError('Vyber prosím jednu ctnost.');
        return;
      }
      clearError();
      next();
    });

    return el;
  }

  function autoAdvanceVirtue(role) {
    const idxBefore = state.currentIndex;
    setTimeout(() => {
      if (state.currentIndex !== idxBefore) return;
      const v = role === 'foe' ? state.virtue_foe : state.virtue_friend;
      if (v) next();
    }, 320);
  }

  // ──────── demographics ────────

  function renderDemographics() {
    const el = document.createElement('div');
    el.className = 'screen';

    const groups = Q12.fields.map(f => {
      const selectedValue = state.demographics[f.key] || '';
      const opts = f.options.map(opt => {
        const isSelected = selectedValue === opt.value;
        return `
          <button class="option demographic-option ${isSelected ? 'selected' : ''}"
                  data-field="${f.key}" data-value="${opt.value}" type="button">
            ${escapeHtml(opt.label)}
          </button>
        `;
      }).join('');
      return `
        <div class="demographic-group">
          <div class="demographic-label">${escapeHtml(f.label)}</div>
          <div class="demographic-options">${opts}</div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <div class="section-tag">O tobě · nepovinné</div>
      <h2 class="q-title">Ještě pár nepovinných otázek pro statistiku</h2>
      <p class="q-subtitle">Pomáhají nám porovnat skupiny. Tvoje odpovědi zůstávají anonymní. Můžeš přeskočit.</p>
      ${groups}
      <div class="error-msg" id="error-msg"></div>
      <div class="nav">
        <button class="btn btn-secondary" id="back-btn" type="button" aria-label="Zpět">←</button>
        <button class="btn btn-primary" id="next-btn" type="button">${state.submitting ? 'Odesílám…' : 'Pokračovat k výsledku'}</button>
      </div>
      <div class="demographics-skip">
        <button class="link-btn" id="skip-btn" type="button">Přeskočit a rovnou na výsledek</button>
      </div>
    `;

    el.querySelectorAll('.demographic-option').forEach(btn => {
      btn.addEventListener('click', () => {
        state.demographics[btn.dataset.field] = btn.dataset.value;
        render();
      });
    });
    el.querySelector('#back-btn').addEventListener('click', back);
    el.querySelector('#next-btn').addEventListener('click', submit);
    el.querySelector('#skip-btn').addEventListener('click', () => {
      state.demographics = {};
      submit();
    });

    return el;
  }

  // ──────── submit ────────

  async function submit() {
    if (state.submitting) return;
    state.submitting = true;
    state.computing = true;
    state.submitError = null;

    const payload = {
      version: config.version || '0.1.0',
      workshop_id: state.workshop || 'unknown',
      name: state.name,
      timestamp: new Date().toISOString(),
      duration_sec: state.startedAt ? Math.round((Date.now() - state.startedAt) / 1000) : null,
      answers: state.answers,
      virtue_friend: state.virtue_friend,
      virtue_foe: state.virtue_foe,
      demographics: state.demographics,
      user_agent: navigator.userAgent
    };

    state.currentIndex = TOTAL - 1;
    render();

    if (!config.webhookUrl) {
      console.log('[Resilience DEV MODE] payload:', payload);
      await sleep(800);
      // V DEV módu spočítáme skóre lokálně, aby šel vidět result screen.
      const s = R.computeScore(state.answers);
      const arch = R.determineArchetype(s.x, s.y);
      state.result = {
        ok: true,
        x: s.x,
        y: s.y,
        archetype: arch,
        public_name: (R.QUADRANTS && R.QUADRANTS[arch] && R.QUADRANTS[arch].public_name) || arch,
        interpretation: '[DEV mód: interpretation by tu byla z Claude API.]',
        virtue_note: '[DEV mód: virtue_note by tu byla z Claude API.]'
      };
      finishSubmit();
      return;
    }

    try {
      const res = await fetch(config.webhookUrl, {
        method: 'POST',
        mode: 'cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) state.result = data;
      }
      finishSubmit();
    } catch (err) {
      console.warn('[Resilience] response read failed:', err);
      finishSubmit();
    }
  }

  function finishSubmit() {
    state.submitting = false;
    state.computing = false;
    state.submitted = true;
    state.currentIndex = TOTAL - 1;
    render();
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  // ──────── thanks / result ────────

  function renderThanks() {
    if (state.computing) {
      const el = document.createElement('div');
      el.className = 'screen thanks computing';
      el.innerHTML = `
        <div class="computing-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <h1>Děkujeme za vyplnění.</h1>
        <p>Teď se počítá tvůj výsledek…</p>
      `;
      return el;
    }

    if (state.result && typeof state.result.x === 'number' && typeof state.result.y === 'number') {
      return renderResult(state.result);
    }

    const el = document.createElement('div');
    el.className = 'screen thanks';
    const dashUrl = 'dashboard.html' + (state.workshop ? '?w=' + encodeURIComponent(state.workshop) : '');
    el.innerHTML = `
      <div class="thanks-icon">✓</div>
      <h1>Hotovo, díky.</h1>
      <p>Tvé odpovědi jsou v systému. Podívej se, kde jsi na mapě:</p>
      <a class="btn btn-primary thanks-cta" href="${dashUrl}">Ukaž mi mapu →</a>
      ${config.webhookUrl ? '' : '<p style="color:var(--text-subtle);font-size:14px;margin-top:24px;">DEV mód: payload je v console (DevTools).</p>'}
    `;
    return el;
  }

  function renderResult(r) {
    const el = document.createElement('div');
    el.className = 'screen result';
    const dashUrl = 'dashboard.html' + (state.workshop ? '?w=' + encodeURIComponent(state.workshop) : '');
    const x = Number(r.x) || 0;
    const y = Number(r.y) || 0;
    const archInfo = (R.QUADRANTS && R.QUADRANTS[r.archetype]) || {};
    const archLabel = r.public_name || archInfo.public_name || r.archetype;
    const friendLabel = labelForVirtue(state.virtue_friend);
    const foeLabel = labelForVirtue(state.virtue_foe);

    el.innerHTML = `
      <div class="thanks-icon">✓</div>
      <h1>Tady stojíš na mapě odolnosti</h1>
      <div class="result-map">${miniMapSvg(x, y, state.name)}</div>
      ${archLabel ? `<div class="result-archetype">${escapeHtml(archLabel)}</div>` : ''}
      ${r.interpretation ? `<p class="result-interpretation">${escapeHtml(r.interpretation)}</p>` : ''}
      ${(friendLabel || foeLabel) ? `
        <div class="result-virtue-pair">
          ${friendLabel ? `<span><strong>Přítel:</strong> ${escapeHtml(friendLabel)}</span>` : ''}
          <span class="sep">·</span>
          ${foeLabel ? `<span><strong>Nepřítel:</strong> ${escapeHtml(foeLabel)}</span>` : ''}
        </div>
        ${r.virtue_note ? `<div class="result-virtue-note">${escapeHtml(r.virtue_note)}</div>` : ''}
      ` : ''}
      <a class="btn btn-secondary result-cta" href="${dashUrl}">Podívej se, kde jsou ostatní →</a>
    `;
    return el;
  }

  function labelForVirtue(code) {
    const v = VIRTUES.find(x => x.code === code);
    return v ? v.label : '';
  }

  function miniMapSvg(x, y, name) {
    const SIZE = 440, MARGIN = 40, PLOT = SIZE - 2 * MARGIN;
    const cx = MARGIN + (x / 100) * PLOT;
    const cy = MARGIN + (1 - y / 100) * PLOT;
    const mid = MARGIN + PLOT / 2;
    const labelY = cy > SIZE - 70 ? cy - 18 : cy + 28;
    return `
      <svg viewBox="0 0 ${SIZE} ${SIZE}" preserveAspectRatio="xMidYMid meet">
        <rect x="${MARGIN}" y="${MARGIN}" width="${PLOT/2}" height="${PLOT/2}" fill="#fef3c7" opacity="0.55"/>
        <rect x="${mid}" y="${MARGIN}" width="${PLOT/2}" height="${PLOT/2}" fill="#fee2e2" opacity="0.55"/>
        <rect x="${MARGIN}" y="${mid}" width="${PLOT/2}" height="${PLOT/2}" fill="#e0e7ff" opacity="0.55"/>
        <rect x="${mid}" y="${mid}" width="${PLOT/2}" height="${PLOT/2}" fill="#d1fae5" opacity="0.55"/>
        <line x1="${mid}" y1="${MARGIN}" x2="${mid}" y2="${SIZE - MARGIN}" stroke="#a3a3a3" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="${MARGIN}" y1="${mid}" x2="${SIZE - MARGIN}" y2="${mid}" stroke="#a3a3a3" stroke-width="1" stroke-dasharray="3 3"/>
        <text x="${MARGIN + 6}" y="${MARGIN + 16}" font-size="11" fill="#525252">Architekt</text>
        <text x="${SIZE - MARGIN - 6}" y="${MARGIN + 16}" font-size="11" fill="#525252" text-anchor="end">Mobilizér</text>
        <text x="${MARGIN + 6}" y="${SIZE - MARGIN - 8}" font-size="11" fill="#525252">Mudrc</text>
        <text x="${SIZE - MARGIN - 6}" y="${SIZE - MARGIN - 8}" font-size="11" fill="#525252" text-anchor="end">Společník</text>
        <text x="${SIZE/2}" y="${SIZE - 8}" font-size="10" fill="#737373" text-anchor="middle">Vnitřní zdroje ↔ Vnější opora</text>
        <text x="12" y="${SIZE/2}" font-size="10" fill="#737373" text-anchor="middle" transform="rotate(-90 12 ${SIZE/2})">Akceptace ↔ Akce</text>
        <circle cx="${cx}" cy="${cy}" r="10" fill="#b45309" stroke="white" stroke-width="2"/>
        <text x="${cx}" y="${labelY}" font-size="14" font-weight="600" fill="#171717" text-anchor="middle">${escapeHtml(name || 'ty')}</text>
      </svg>
    `;
  }

  // ──────── error helpers ────────

  function showError(msg) {
    const el = document.getElementById('error-msg');
    if (el) el.textContent = msg;
  }
  function clearError() {
    const el = document.getElementById('error-msg');
    if (el) el.textContent = '';
  }

  // ──────── escape ────────

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s); }

  // ──────── boot ────────

  document.addEventListener('DOMContentLoaded', render);
  if (document.readyState !== 'loading') render();
})();
