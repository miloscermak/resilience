/* Resilience dashboard — SVG scatter plot s živými daty z Apps Scriptu.
 *
 * Coordinate system:
 *   X = 0..100  (0 = Vnitřní zdroje, 100 = Vnější opora)
 *   Y = 0..100  (0 = Akceptace, 100 = Akce)
 *
 * SVG viewBox je 0..1000 v obou osách. Y se točí, protože v SVG roste dolů.
 */

(function () {
  'use strict';

  const config = window.RESILIENCE_CONFIG || {};
  const R = window.RESILIENCE || {};
  const VIRTUES = R.VIRTUES || [];

  const PLOT_SIZE = 1000;
  const MARGIN = 80;

  const svg = document.getElementById('plot');
  const tooltip = document.getElementById('tooltip');
  const countEl = document.getElementById('count');
  const workshopLabel = document.getElementById('workshop-label');
  const refreshBtn = document.getElementById('refresh-btn');
  const loadingEl = document.getElementById('loading');
  const errorEl = document.getElementById('error');

  const params = new URLSearchParams(window.location.search);
  const workshop = (params.get('w') || params.get('workshop') || '').trim();

  workshopLabel.textContent = workshop ? '· ' + workshop : '· všichni';

  let lastData = [];
  let isLoading = false;

  // ──────── data fetch ────────

  async function fetchData() {
    if (!config.dashboardJsonUrl) {
      console.warn('[Resilience dashboard] dashboardJsonUrl není v config.js — používám demo data.');
      return demoData();
    }

    const url = new URL(config.dashboardJsonUrl);
    if (workshop) url.searchParams.set('w', workshop);

    const res = await fetch(url.toString());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'unknown error');
    return json.rows || json.points || [];
  }

  function demoData() {
    return [
      { id: '1', name: 'Senta',  x: 20, y: 85, archetype: 'internal_actor',    virtue_friend: 'statecnost', virtue_foe: 'laska' },
      { id: '2', name: 'Tomáš',  x: 15, y: 25, archetype: 'internal_acceptor', virtue_friend: 'moudrost',   virtue_foe: 'leadership' },
      { id: '3', name: 'Pavel',  x: 78, y: 80, archetype: 'external_actor',    virtue_friend: 'leadership', virtue_foe: 'mirnost' },
      { id: '4', name: 'Lukáš',  x: 82, y: 30, archetype: 'external_acceptor', virtue_friend: 'laska',      virtue_foe: 'statecnost' },
      { id: '5', name: 'Saša',   x: 40, y: 65, archetype: 'internal_actor',    virtue_friend: 'nadeje',     virtue_foe: 'vira' },
      { id: '6', name: 'Andrea', x: 55, y: 18, archetype: 'external_acceptor', virtue_friend: 'vira',       virtue_foe: 'spravedlnost' }
    ];
  }

  // ──────── SVG render ────────

  function dataToSvgX(x) {
    return MARGIN + (x / 100) * (PLOT_SIZE - 2 * MARGIN);
  }

  function dataToSvgY(y) {
    return PLOT_SIZE - MARGIN - (y / 100) * (PLOT_SIZE - 2 * MARGIN);
  }

  function renderBackground() {
    const cx = dataToSvgX(50);
    const cy = dataToSvgY(50);
    const left   = dataToSvgX(0);
    const right  = dataToSvgX(100);
    const top    = dataToSvgY(100);
    const bottom = dataToSvgY(0);

    const quadrants = [
      { cls: 'q-bg-tl', x: left, y: top,    w: cx - left,  h: cy - top    },
      { cls: 'q-bg-tr', x: cx,   y: top,    w: right - cx, h: cy - top    },
      { cls: 'q-bg-bl', x: left, y: cy,     w: cx - left,  h: bottom - cy },
      { cls: 'q-bg-br', x: cx,   y: cy,     w: right - cx, h: bottom - cy }
    ];

    let html = '';
    quadrants.forEach(q => {
      html += `<rect class="${q.cls}" x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}"/>`;
    });

    html += `<line class="axis-line" x1="${cx}" y1="${top}" x2="${cx}" y2="${bottom}"/>`;
    html += `<line class="axis-line" x1="${left}" y1="${cy}" x2="${right}" y2="${cy}"/>`;

    // osy popisky
    html += `<text class="axis-label" x="${right - 8}" y="${cy - 14}" text-anchor="end">Vnější opora →</text>`;
    html += `<text class="axis-label" x="${cx + 14}" y="${top + 18}" text-anchor="start">↑ Akce</text>`;
    html += `<text class="axis-label" x="${left + 8}" y="${cy - 14}" text-anchor="start">← Vnitřní zdroje</text>`;
    html += `<text class="axis-label" x="${cx + 14}" y="${bottom - 8}" text-anchor="start">Akceptace ↓</text>`;

    const labelOffset = 30;
    html += `<text class="q-label" x="${left + labelOffset}" y="${top + labelOffset}">Architekt</text>`;
    html += `<text class="q-label" x="${right - labelOffset}" y="${top + labelOffset}" text-anchor="end">Mobilizér</text>`;
    html += `<text class="q-label" x="${left + labelOffset}" y="${bottom - labelOffset}">Mudrc</text>`;
    html += `<text class="q-label" x="${right - labelOffset}" y="${bottom - labelOffset}" text-anchor="end">Společník</text>`;

    svg.innerHTML = html;
  }

  function renderPoints(points) {
    svg.querySelectorAll('.point, .point-label').forEach(el => el.remove());

    points.forEach(p => {
      const cx = dataToSvgX(p.x || 0);
      const cy = dataToSvgY(p.y || 0);

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('class', 'point');
      circle.setAttribute('cx', cx);
      circle.setAttribute('cy', cy);
      circle.setAttribute('r', 12);
      circle.dataset.id = p.id;

      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('class', 'point-label');
      label.setAttribute('x', cx);
      label.setAttribute('y', cy + 28);
      label.setAttribute('text-anchor', 'middle');
      label.textContent = p.name || '';

      bindTooltip(circle, p);

      svg.appendChild(circle);
      svg.appendChild(label);
    });
  }

  function virtueLabel(code) {
    const v = VIRTUES.find(x => x.code === code);
    return v ? v.label : code || '';
  }

  function bindTooltip(node, point) {
    function show() {
      const cx = parseFloat(node.getAttribute('cx'));
      const cy = parseFloat(node.getAttribute('cy'));
      tooltip.style.left = ((cx / PLOT_SIZE) * svg.getBoundingClientRect().width) + 'px';
      tooltip.style.top  = ((cy / PLOT_SIZE) * svg.getBoundingClientRect().height - 10) + 'px';

      const archLabel = ARCHETYPE_LABELS[point.archetype] || point.archetype || '';
      const friend = virtueLabel(point.virtue_friend);
      const foe = virtueLabel(point.virtue_foe);

      tooltip.innerHTML = `
        <strong>${escapeHtml(point.name || '')}</strong>
        ${archLabel ? `<div class="arch">${escapeHtml(archLabel)}</div>` : ''}
        <div>X: ${Math.round(point.x)} · Y: ${Math.round(point.y)}</div>
        ${friend ? `<div class="animal-line">přítel: ${escapeHtml(friend)}</div>` : ''}
        ${foe    ? `<div class="animal-line">nepřítel: ${escapeHtml(foe)}</div>` : ''}
      `;
      tooltip.hidden = false;
    }
    function hide() { tooltip.hidden = true; }
    node.addEventListener('mouseenter', show);
    node.addEventListener('mouseleave', hide);
    node.addEventListener('click', show);
  }

  // ──────── refresh cycle ────────

  async function refresh() {
    if (isLoading) return;
    isLoading = true;
    loadingEl.hidden = false;
    errorEl.hidden = true;

    try {
      const points = await fetchData();
      lastData = points;
      countEl.textContent = points.length + ' ' + plural(points.length, 'účastník', 'účastníci', 'účastníků');
      renderPoints(points);
    } catch (err) {
      console.error('[Resilience dashboard] refresh error:', err);
      errorEl.textContent = 'Chyba načtení: ' + (err.message || err);
      errorEl.hidden = false;
    } finally {
      isLoading = false;
      loadingEl.hidden = true;
    }
  }

  function plural(n, one, few, many) {
    if (n === 1) return one;
    if (n >= 2 && n <= 4) return few;
    return many;
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // ──────── archetypes ────────

  const ARCHETYPE_LABELS = {
    internal_actor:    'Architekt',
    internal_acceptor: 'Mudrc',
    external_actor:    'Mobilizér',
    external_acceptor: 'Společník'
  };

  function quadrantOf(p) {
    if (p.x >= 50 && p.y >= 50) return 'Mobilizér';
    if (p.x >= 50 && p.y <  50) return 'Společník';
    if (p.x <  50 && p.y >= 50) return 'Architekt';
    return 'Mudrc';
  }

  // ──────── export (JSON / Markdown) ────────

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson() {
    if (!lastData.length) return;
    const payload = {
      workshop_id: workshop || null,
      exported_at: new Date().toISOString(),
      count: lastData.length,
      points: lastData
    };
    const slug = workshop || 'all';
    downloadFile(`resilience-${slug}-${stamp()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  function exportMd() {
    if (!lastData.length) return;
    const lines = [];
    const slug = workshop || 'všechny workshopy';
    lines.push(`# Resilience — ${slug}`);
    lines.push('');
    lines.push(`Exportováno: ${new Date().toLocaleString('cs-CZ')}`);
    lines.push(`Účastníků: **${lastData.length}**`);
    lines.push('');

    const byArch = {};
    lastData.forEach(p => {
      const k = ARCHETYPE_LABELS[p.archetype] || p.archetype || '(bez archetypu)';
      byArch[k] = (byArch[k] || 0) + 1;
    });
    lines.push('## Archetypy');
    lines.push('');
    Object.keys(byArch).sort((a, b) => byArch[b] - byArch[a]).forEach(k => {
      lines.push(`- ${k}: **${byArch[k]}**`);
    });
    lines.push('');

    // rozložení podle ctností (přítel)
    const byFriend = {};
    const byFoe = {};
    lastData.forEach(p => {
      const f = virtueLabel(p.virtue_friend) || '(nevybráno)';
      const x = virtueLabel(p.virtue_foe) || '(nevybráno)';
      byFriend[f] = (byFriend[f] || 0) + 1;
      byFoe[x] = (byFoe[x] || 0) + 1;
    });
    lines.push('## Ctnosti přítele (nejčastější)');
    lines.push('');
    Object.keys(byFriend).sort((a, b) => byFriend[b] - byFriend[a]).forEach(k => {
      lines.push(`- ${k}: **${byFriend[k]}**`);
    });
    lines.push('');
    lines.push('## Ctnosti nepřítele (nejčastější)');
    lines.push('');
    Object.keys(byFoe).sort((a, b) => byFoe[b] - byFoe[a]).forEach(k => {
      lines.push(`- ${k}: **${byFoe[k]}**`);
    });
    lines.push('');

    lines.push('## Účastníci');
    lines.push('');
    lastData
      .slice()
      .sort((a, b) => (b.x + b.y) - (a.x + a.y))
      .forEach(p => {
        const arch = ARCHETYPE_LABELS[p.archetype] || p.archetype || '';
        const friend = virtueLabel(p.virtue_friend);
        const foe = virtueLabel(p.virtue_foe);
        lines.push(`### ${p.name || '(beze jména)'}`);
        lines.push('');
        if (arch) lines.push(`**${arch}** · X = ${Math.round(p.x)} · Y = ${Math.round(p.y)}`);
        else      lines.push(`X = ${Math.round(p.x)} · Y = ${Math.round(p.y)}`);
        lines.push('');
        if (friend || foe) {
          lines.push(`Přítel: *${friend || '?'}* × Nepřítel: *${foe || '?'}*`);
          lines.push('');
        }
        if (p.interpretation) {
          lines.push(`> ${p.interpretation}`);
          lines.push('');
        }
        if (p.virtue_note) {
          lines.push(`_VIA note:_ ${p.virtue_note}`);
          lines.push('');
        }
      });

    downloadFile(`resilience-${(workshop || 'all')}-${stamp()}.md`, lines.join('\n'), 'text/markdown');
  }

  function stamp() {
    const d = new Date();
    return d.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  }

  // ──────── boot ────────

  refreshBtn.addEventListener('click', refresh);
  document.getElementById('export-json-btn').addEventListener('click', exportJson);
  document.getElementById('export-md-btn').addEventListener('click', exportMd);
  document.addEventListener('keydown', e => {
    if (e.key === 'r' || e.key === 'R') refresh();
  });

  renderBackground();
  refresh();
  setInterval(refresh, 10000);
})();
