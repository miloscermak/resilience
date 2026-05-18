/* Resilience — start (admin) page
 *
 * Workflow:
 *   1. Milos zadá ID workshopu → klikne Spustit
 *   2. Vygeneruje se QR + URL pro účastníky a odkaz na dashboard
 *   3. Counter polluje GET endpoint Apps Scriptu, ukazuje počet odpovědí
 *   4. Poslední aktivní workshop se ukládá do localStorage,
 *      takže refresh stránky ho neztratí.
 */

(function () {
  'use strict';

  const config = window.RESILIENCE_CONFIG || {};
  const STORAGE_KEY = 'resilience.lastWorkshop';
  const POLL_MS = 5000;

  // DOM
  const setupView    = document.getElementById('setup-view');
  const sessionView  = document.getElementById('session-view');
  const widInput     = document.getElementById('wid-input');
  const startBtn     = document.getElementById('start-btn');
  const widDisplay   = document.getElementById('wid-display');
  const qrWrap       = document.getElementById('qr-wrap');
  const formUrl      = document.getElementById('form-url');
  const copyBtn      = document.getElementById('copy-btn');
  const dashboardLink = document.getElementById('dashboard-link');
  const counterValue = document.getElementById('counter-value');
  const counterMeta  = document.getElementById('counter-meta');
  const resetBtn     = document.getElementById('reset-btn');
  const errorBanner  = document.getElementById('error-banner');

  let pollTimer = null;

  // ──────── helpers ────────

  function normalizeId(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
  }

  function plural(n, one, few, many) {
    if (n === 1) return one;
    if (n >= 2 && n <= 4) return few;
    return many;
  }

  function showError(msg) {
    errorBanner.textContent = msg;
    errorBanner.hidden = false;
    setTimeout(() => { errorBanner.hidden = true; }, 4000);
  }

  // ──────── lifecycle ────────

  function start(workshopId) {
    workshopId = normalizeId(workshopId);
    if (!workshopId) {
      showError('ID workshopu nemůže být prázdné.');
      widInput.focus();
      return;
    }

    localStorage.setItem(STORAGE_KEY, workshopId);

    const formLink = `${location.origin}/?w=${encodeURIComponent(workshopId)}`;
    const dashLink = `${location.origin}/dashboard?w=${encodeURIComponent(workshopId)}`;

    widDisplay.textContent = workshopId;
    formUrl.value = formLink;
    dashboardLink.href = dashLink;

    renderQr(formLink);

    setupView.hidden = true;
    sessionView.hidden = false;

    startPolling(workshopId);
  }

  function reset() {
    sessionView.hidden = true;
    setupView.hidden = false;
    stopPolling();
    localStorage.removeItem(STORAGE_KEY);
    widInput.value = '';
    widInput.focus();
  }

  // ──────── QR ────────

  function renderQr(text) {
    if (typeof qrcode !== 'function') {
      qrWrap.innerHTML = '<div class="qr-fallback">QR knihovna se nenačetla. Použij URL pod kódem.</div>';
      return;
    }
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    qrWrap.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 1, scalable: true });
  }

  // ──────── polling counter ────────

  function startPolling(workshopId) {
    stopPolling();
    pollCount(workshopId);
    pollTimer = setInterval(() => pollCount(workshopId), POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function pollCount(workshopId) {
    if (!config.dashboardJsonUrl) {
      counterValue.textContent = '—';
      counterMeta.textContent = 'config bez dashboardJsonUrl';
      return;
    }
    try {
      const url = new URL(config.dashboardJsonUrl);
      url.searchParams.set('w', workshopId);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'unknown');

      // webhook.gs vrací { ok, workshop_id, rows: [] } — počítáme délku.
      const n = data.count != null ? data.count : (Array.isArray(data.rows) ? data.rows.length : 0);
      counterValue.textContent = String(n);
      counterMeta.textContent = n === 0
        ? 'čekám na první odpověď…'
        : `${plural(n, 'odpověď', 'odpovědi', 'odpovědí')} · auto-refresh 5 s`;
    } catch (err) {
      counterValue.textContent = '—';
      counterMeta.textContent = 'načtení selhalo: ' + (err.message || err);
    }
  }

  // ──────── handlers ────────

  startBtn.addEventListener('click', () => start(widInput.value));
  widInput.addEventListener('keydown', e => { if (e.key === 'Enter') start(widInput.value); });
  resetBtn.addEventListener('click', reset);

  copyBtn.addEventListener('click', () => {
    formUrl.select();
    navigator.clipboard.writeText(formUrl.value).then(() => {
      const original = copyBtn.textContent;
      copyBtn.textContent = '✓ Zkopírováno';
      setTimeout(() => { copyBtn.textContent = original; }, 1500);
    }).catch(() => {
      showError('Kopírování selhalo. Použij Cmd+C.');
    });
  });

  // ──────── boot ────────

  const last = localStorage.getItem(STORAGE_KEY);
  if (last) {
    start(last);
  } else {
    const today = new Date().toISOString().slice(0, 10);
    widInput.value = '';
    widInput.placeholder = 'např. workshop-' + today;
    widInput.focus();
  }
})();
