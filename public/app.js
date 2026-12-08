'use strict';

/* LongTail Due-Diligence Agent — frontend
 * Talks to the backend API contract:
 *   GET /api/diligence?query=...
 *   GET /api/wallet?address=...
 *   GET /api/trending
 * All API-supplied strings are escaped before being inserted into the DOM.
 */

const $ = (id) => document.getElementById(id);

/* ---------- helpers ---------- */

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function dash(value) {
  return value === null || value === undefined || value === '' ? '—' : value;
}

/** Compact money: $1.23M, $45.2K, $1.23B, $987. */
function formatUsd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  const abs = Math.abs(n);
  if (abs >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  if (abs >= 1) return '$' + n.toFixed(2);
  if (abs >= 0.01) return '$' + n.toFixed(4);
  if (abs > 0) return '$' + n.toFixed(8);
  return '$0.00';
}

/** Price with enough decimals for tiny long-tail tokens. */
function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  const abs = Math.abs(n);
  if (abs >= 1000) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (abs >= 1) return '$' + n.toFixed(2);
  if (abs >= 0.01) return '$' + n.toFixed(4);
  if (abs >= 0.0001) return '$' + n.toFixed(6);
  if (abs > 0) return '$' + n.toPrecision(4);
  return '$0.00';
}

function formatPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}

function pctClass(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '';
  return Number(value) >= 0 ? 'pos' : 'neg';
}

function formatInt(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Math.round(Number(value)).toLocaleString('en-US');
}

function formatBalance(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e3) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return n.toLocaleString('en-US', { maximumFractionDigits: 6 });
}

function formatDate(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function riskColor(level, score) {
  const l = String(level || '').toLowerCase();
  if (l === 'low') return '#3fb950';
  if (l === 'high') return '#f85149';
  if (l === 'medium') return '#d29922';
  if (typeof score === 'number') return score < 34 ? '#3fb950' : score < 67 ? '#d29922' : '#f85149';
  return '#8b949e';
}

/* ---------- tabs ---------- */

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== btn.dataset.tab;
    });
  });
});

/* ---------- loading steps ---------- */

function showStatus(el, message) {
  el.hidden = false;
  el.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + esc(message);
}
function hideStatus(el) { el.hidden = true; el.textContent = ''; }
function showError(el, message) {
  el.hidden = false;
  el.textContent = message;
}
function hideError(el) { el.hidden = true; el.textContent = ''; }

/* ---------- 7-day price chart (canvas, no libraries) ---------- */

function drawChart(canvas, prices) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 600;
  const height = 220;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const pts = (prices || []).filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[1])));
  if (pts.length < 2) {
    ctx.fillStyle = '#8b949e';
    ctx.font = '14px sans-serif';
    ctx.fillText('Not enough chart data.', 12, 30);
    return;
  }
  const values = pts.map((p) => Number(p[1]));
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const padL = 8, padR = 8, padT = 14, padB = 22;
  const x = (i) => padL + (i / (pts.length - 1)) * (width - padL - padR);
  const y = (v) => padT + (1 - (v - min) / (max - min)) * (height - padT - padB);

  // Fill under the line.
  ctx.beginPath();
  ctx.moveTo(x(0), y(values[0]));
  values.forEach((v, i) => ctx.lineTo(x(i), y(v)));
  ctx.lineTo(x(values.length - 1), height - padB);
  ctx.lineTo(x(0), height - padB);
  ctx.closePath();
  ctx.fillStyle = 'rgba(47, 129, 247, 0.15)';
  ctx.fill();

  // Line.
  ctx.beginPath();
  ctx.moveTo(x(0), y(values[0]));
  values.forEach((v, i) => ctx.lineTo(x(i), y(v)));
  ctx.strokeStyle = '#2f81f7';
  ctx.lineWidth = 2;
  ctx.stroke();

  // End dot.
  ctx.beginPath();
  ctx.arc(x(values.length - 1), y(values[values.length - 1]), 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#2f81f7';
  ctx.fill();

  // Axis labels: first / last date, min / max price.
  ctx.fillStyle = '#8b949e';
  ctx.font = '11px sans-serif';
  ctx.fillText(formatDate(pts[0][0]), padL, height - 6);
  const lastLabel = formatDate(pts[pts.length - 1][0]);
  ctx.fillText(lastLabel, width - padR - ctx.measureText(lastLabel).width, height - 6);
  ctx.fillText(formatPrice(max), padL, padT - 2);
}

/* ---------- risk gauge (SVG arc) ---------- */

function gaugeSvg(score, level) {
  const s = Math.max(0, Math.min(100, Number(score) || 0));
  const color = riskColor(level, s);
  const r = 52;
  const circ = 2 * Math.PI * r;
  const filled = (s / 100) * circ;
  return '<svg width="120" height="120" viewBox="0 0 120 120" role="img" aria-label="Risk score ' + esc(s) + ' out of 100, ' + esc(level || 'unknown') + '">' +
    '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="#2a3342" stroke-width="10"/>' +
    '<circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + esc(color) + '" stroke-width="10" stroke-linecap="round" ' +
    'stroke-dasharray="' + filled.toFixed(1) + ' ' + circ.toFixed(1) + '" transform="rotate(-90 60 60)"/>' +
    '</svg>' +
    '<div class="gauge-value"><span class="score">' + esc(s) + '</span>' +
    '<span class="level" style="color:' + esc(color) + '">' + esc(level || 'Unknown') + '</span></div>';
}

/* ---------- TAB 1: token due-diligence ---------- */

const tokenForm = $('token-form');
const tokenInput = $('token-input');
const analyzeBtn = $('analyze-btn');
const tokenStatus = $('token-status');
const tokenError = $('token-error');
const tokenResult = $('token-result');

const DILIGENCE_STEPS = ['Resolving token…', 'Fetching market data…', 'Checking onchain safety…'];

async function runDiligence(query) {
  hideError(tokenError);
  tokenResult.hidden = true;
  tokenResult.innerHTML = '';
  analyzeBtn.disabled = true;

  let step = 0;
  showStatus(tokenStatus, DILIGENCE_STEPS[0]);
  const stepTimer = window.setInterval(() => {
    step = Math.min(step + 1, DILIGENCE_STEPS.length - 1);
    showStatus(tokenStatus, DILIGENCE_STEPS[step]);
  }, 900);

  try {
    const res = await fetch('/api/diligence?query=' + encodeURIComponent(query));
    if (!res.ok) {
      throw new Error('Upstream request failed (HTTP ' + res.status + '). Please try again.');
    }
    const data = await res.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || 'Token not found. Check the ticker or mint address and try again.');
    }
    window.clearInterval(stepTimer);
    hideStatus(tokenStatus);
    renderDiligence(data);
  } catch (err) {
    window.clearInterval(stepTimer);
    hideStatus(tokenStatus);
    showError(tokenError, err && err.message ? err.message : 'Something went wrong. Please try again.');
  } finally {
    analyzeBtn.disabled = false;
  }
}

function renderDiligence(d) {
  const r = d.resolved || {};
  const p = d.price || {};
  const m = d.market || {};
  const liq = d.liquidity || {};
  const safety = d.safety || {};
  const risk = d.risk || {};
  const sources = Array.isArray(d.sources) ? d.sources : [];
  const pools = Array.isArray(liq.topPools) ? liq.topPools : [];
  const comps = Array.isArray(d.comparables) ? d.comparables : [];
  const chartPrices = d.chart && Array.isArray(d.chart.prices) ? d.chart.prices : [];

  const logo = r.logo
    ? '<img src="' + esc(r.logo) + '" alt="" onerror="this.style.visibility=\'hidden\'">'
    : '<span class="logo-fallback" aria-hidden="true">◉</span>';
  const nameLine = esc(dash(r.name)) + ' <span class="token-symbol">' + esc(dash(r.symbol)) + '</span>';
  const mintLine = r.mint ? '<p class="meta">Mint: ' + esc(r.mint) + '</p>' : '';

  // Metric table: every number links to its source.
  const cgUrl = r.coingeckoUrl || null;
  const gtUrl = r.geckoterminalUrl || null;
  const metricLink = (value, url) => url
    ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(value) + '</a>'
    : esc(value);
  const metricRows = [
    ['Market cap', metricLink(formatUsd(m.marketCap), cgUrl)],
    ['FDV', metricLink(formatUsd(m.fdv), cgUrl)],
    ['Volume 24h', metricLink(formatUsd(m.volume24h), cgUrl)],
    ['CoinGecko rank', metricLink(m.rank === null || m.rank === undefined ? '—' : '#' + formatInt(m.rank), cgUrl)],
    ['Total liquidity', metricLink(formatUsd(liq.totalUsd), gtUrl)],
    ['Price change 24h', metricLink(formatPct(p.change24h), cgUrl)],
    ['Price change 7d', metricLink(formatPct(p.change7d), cgUrl)],
  ].map(([label, value]) => '<tr><th scope="row">' + esc(label) + '</th><td class="num">' + value + '</td></tr>').join('');

  // Safety: never invent numbers — unavailable fields say so honestly.
  // NOTE: mintAuthority/freezeAuthority === null means RENOUNCED (safe),
  // not missing — the backend sets safety.available=false only when the
  // RPC check itself failed. Only gtScore/holders/top-10 use null for "n/a".
  const na = 'Not available';
  const safetyVal = (value, formatter) => {
    if (value === null || value === undefined || value === '') return na;
    return formatter ? formatter(value) : esc(String(value));
  };
  const authorityVal = (value) => {
    if (safety.available === false) return na;
    if (value === null || value === undefined || value === '' || value === 'none' || value === false) return 'None (renounced)';
    return esc(String(value));
  };
  const safetyItems = [
    ['Mint authority', authorityVal(safety.mintAuthority)],
    ['Freeze authority', authorityVal(safety.freezeAuthority)],
    ['GeckoTerminal score', safetyVal(safety.gtScore, (v) => esc(String(v)))],
    ['Holders', safetyVal(safety.holdersCount, formatInt)],
    ['Top-10 holders', safetyVal(safety.top10HoldersPct, (v) => Number(v).toFixed(2) + '%')],
  ].map(([label, value]) => '<div class="safety-item"><div class="label">' + esc(label) + '</div><div class="value">' + value + '</div></div>').join('');

  const poolRows = pools.length ? pools.map((pool) => '<tr>' +
    '<td>' + esc(dash(pool.dex)) + '</td>' +
    '<td>' + esc(dash(pool.pair)) + '</td>' +
    '<td class="num">' + esc(formatUsd(pool.liquidityUsd)) + '</td>' +
    '<td class="num">' + esc(formatUsd(pool.volume24h)) + '</td>' +
    '<td class="num">' + esc(formatPrice(pool.priceUsd)) + '</td>' +
    '<td>' + (pool.url ? '<a href="' + esc(pool.url) + '" target="_blank" rel="noopener">View ↗</a>' : '—') + '</td>' +
    '</tr>').join('') : '<tr><td colspan="6">No pool data available.</td></tr>';

  const compRows = comps.length ? comps.map((c) => '<tr>' +
    '<td>' + esc(dash(c.symbol)) + '</td>' +
    '<td class="num">' + esc(formatPrice(c.price)) + '</td>' +
    '<td class="num ' + pctClass(c.change24h) + '">' + esc(formatPct(c.change24h)) + '</td>' +
    '<td class="num">' + esc(formatUsd(c.marketCap)) + '</td>' +
    '<td>' + (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">View ↗</a>' : '—') + '</td>' +
    '</tr>').join('') : '<tr><td colspan="5">No comparables available.</td></tr>';

  const reasons = Array.isArray(risk.reasons) && risk.reasons.length
    ? '<ul>' + risk.reasons.map((reason) => '<li>' + esc(reason) + '</li>').join('') + '</ul>'
    : '<p class="meta">No specific risk reasons returned.</p>';

  const sourceItems = sources.length
    ? '<ul class="sources-list">' + sources.map((s) => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(dash(s.label)) + '</a></li>').join('') + '</ul>'
    : '<p class="meta">No sources returned.</p>';

  const explorerLink = r.mint
    ? '<a href="https://explorer.solana.com/address/' + esc(r.mint) + '" target="_blank" rel="noopener">Solana Explorer ↗</a>'
    : '';

  tokenResult.innerHTML =
    '<article class="memo">' +
    '<div class="memo-head">' + logo +
    '<div><div class="token-name">' + nameLine + '</div>' + mintLine + '</div>' +
    '<div class="price"><div class="usd">' + esc(formatPrice(p.usd)) + '</div>' +
    '<div class="chg"><span class="' + pctClass(p.change24h) + '">' + esc(formatPct(p.change24h)) + ' (24h)</span> · ' +
    '<span class="' + pctClass(p.change7d) + '">' + esc(formatPct(p.change7d)) + ' (7d)</span></div></div>' +
    '</div>' +

    '<section><h2>Risk score</h2><div class="risk">' +
    '<div class="gauge">' + gaugeSvg(risk.score, risk.level) + '</div>' + reasons +
    '</div></section>' +

    '<section><h2>Market metrics</h2><div class="table-wrap"><table><tbody>' + metricRows + '</tbody></table></div></section>' +

    '<section><h2>Price — last 7 days</h2><div class="chart-wrap"><canvas id="price-chart" aria-label="7-day price chart"></canvas></div>' +
    '<p class="chart-note">Source: CoinGecko market chart.</p></section>' +

    '<section><h2>Top pools</h2><div class="table-wrap"><table><thead><tr>' +
    '<th>DEX</th><th>Pair</th><th class="num">Liquidity</th><th class="num">Volume 24h</th><th class="num">Price</th><th>Link</th>' +
    '</tr></thead><tbody>' + poolRows + '</tbody></table></div></section>' +

    '<section><h2>Onchain safety</h2><div class="safety-grid">' + safetyItems + '</div>' +
    (safety.note ? '<p class="safety-note">' + esc(safety.note) + '</p>' : '') +
    (explorerLink ? '<p class="safety-note">' + explorerLink + '</p>' : '') +
    '</section>' +

    '<section><h2>Comparables</h2><div class="table-wrap"><table><thead><tr>' +
    '<th>Symbol</th><th class="num">Price</th><th class="num">24h</th><th class="num">Market cap</th><th>Link</th>' +
    '</tr></thead><tbody>' + compRows + '</tbody></table></div></section>' +

    '<section><h2>Sources</h2>' + sourceItems +
    (d.generatedAt ? '<p class="meta">Generated at ' + esc(d.generatedAt) + '</p>' : '') +
    '</section>' +
    '</article>';

  tokenResult.hidden = false;
  drawChart($('price-chart'), chartPrices);
}

tokenForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = tokenInput.value.trim();
  if (!q) { showError(tokenError, 'Enter a ticker or a Solana mint address first.'); return; }
  runDiligence(q);
});

document.querySelectorAll('.chip[data-query]').forEach((chip) => {
  chip.addEventListener('click', () => {
    tokenInput.value = chip.dataset.query;
    runDiligence(chip.dataset.query);
  });
});

/* ---------- TAB 2: wallet check ---------- */

const walletForm = $('wallet-form');
const walletInput = $('wallet-input');
const walletBtn = $('wallet-btn');
const walletStatus = $('wallet-status');
const walletError = $('wallet-error');
const walletResult = $('wallet-result');

async function runWallet(address) {
  hideError(walletError);
  walletResult.hidden = true;
  walletResult.innerHTML = '';
  walletBtn.disabled = true;
  showStatus(walletStatus, 'Fetching wallet holdings…');

  try {
    const res = await fetch('/api/wallet?address=' + encodeURIComponent(address));
    if (!res.ok) {
      throw new Error('Upstream request failed (HTTP ' + res.status + '). Please try again.');
    }
    const data = await res.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || 'Wallet not found or has no holdings. Check the address and try again.');
    }
    hideStatus(walletStatus);
    renderWallet(data);
  } catch (err) {
    hideStatus(walletStatus);
    showError(walletError, err && err.message ? err.message : 'Something went wrong. Please try again.');
  } finally {
    walletBtn.disabled = false;
  }
}

function renderWallet(d) {
  const holdings = Array.isArray(d.holdings) ? d.holdings : [];
  const sources = Array.isArray(d.sources) ? d.sources : [];
  const pnlNote = (d.pnl && d.pnl.note) || 'PnL history needs a CoinGecko Analyst API key — not available in the free build';

  const rows = holdings.length ? holdings.map((h) => '<tr>' +
    '<td>' + (h.logo ? '<img class="cell-logo" src="' + esc(h.logo) + '" alt="" onerror="this.remove()">' : '') + esc(dash(h.symbol)) + ' <span style="color:var(--muted)">' + esc(dash(h.name)) + '</span></td>' +
    '<td class="num">' + esc(formatBalance(h.balance)) + '</td>' +
    '<td class="num">' + esc(formatPrice(h.priceUsd)) + '</td>' +
    '<td class="num">' + esc(formatUsd(h.valueUsd)) + '</td>' +
    '<td class="num ' + pctClass(h.change24h) + '">' + esc(formatPct(h.change24h)) + '</td>' +
    '<td>' + (h.url ? '<a href="' + esc(h.url) + '" target="_blank" rel="noopener">View ↗</a>' : '—') + '</td>' +
    '</tr>').join('') : '<tr><td colspan="6">No token holdings found for this wallet.</td></tr>';

  const sourceItems = sources.length
    ? '<ul class="sources-list">' + sources.map((s) => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(dash(s.label)) + '</a></li>').join('') + '</ul>'
    : '';

  walletResult.innerHTML =
    '<p class="wallet-address">Wallet: ' + esc(dash(d.address)) + '</p>' +
    '<div class="wallet-summary">' +
    '<div><div class="sum-label">Total value</div><div class="sum-value">' + esc(formatUsd(d.totalValueUsd)) + '</div></div>' +
    '<div><div class="sum-label">Tokens held</div><div class="sum-value">' + esc(formatInt(d.count)) + '</div></div>' +
    '</div>' +
    '<div class="memo"><section><h2>Holdings</h2><div class="table-wrap"><table><thead><tr>' +
    '<th>Token</th><th class="num">Balance</th><th class="num">Price</th><th class="num">Value</th><th class="num">24h</th><th>Link</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
    (sourceItems ? '<section><h2>Sources</h2>' + sourceItems + '</section>' : '') +
    '</div>' +
    '<p class="pnl-note">' + esc(pnlNote) + '</p>';

  walletResult.hidden = false;
}

walletForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const addr = walletInput.value.trim();
  if (!addr) { showError(walletError, 'Enter a Solana wallet address first.'); return; }
  runWallet(addr);
});

document.querySelectorAll('.chip[data-wallet]').forEach((chip) => {
  chip.addEventListener('click', () => {
    walletInput.value = chip.dataset.wallet;
    runWallet(chip.dataset.wallet);
  });
});

/* ---------- Trending on Solana (loaded on first page load) ---------- */

async function loadTrending() {
  const statusEl = $('trending-status');
  const errorEl = $('trending-error');
  const listEl = $('trending-list');
  try {
    const res = await fetch('/api/trending');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const tokens = data && Array.isArray(data.tokens) ? data.tokens : [];
    const heading = $('trending-heading');
    if (heading) heading.textContent = data && data.solanaOnly === false ? 'Trending on CoinGecko' : 'Trending on Solana';
    statusEl.hidden = true;
    if (!tokens.length) {
      statusEl.hidden = false;
      statusEl.textContent = 'No trending tokens right now.';
      return;
    }
    listEl.innerHTML = tokens.map((t) => '<li>' +
      '<span class="t-symbol">' + esc(dash(t.symbol)) + '</span>' +
      '<span class="t-name">' + esc(dash(t.name)) + '</span>' +
      '<span class="t-price">' + esc(formatPrice(t.priceUsd)) + '</span>' +
      '<span class="t-chg ' + pctClass(t.change24h) + '">' + esc(formatPct(t.change24h)) + '</span>' +
      '<span class="t-name">' + esc(formatUsd(t.volume24h)) + ' vol · ' + esc(formatUsd(t.liquidityUsd)) + ' liq</span>' +
      (t.url ? '<a href="' + esc(t.url) + '" target="_blank" rel="noopener">View ↗</a>' : '') +
      '</li>').join('');
  } catch (err) {
    statusEl.hidden = true;
    errorEl.hidden = false;
    errorEl.textContent = 'Could not load trending tokens right now. The rest of the app still works — try an analysis above.';
  }
}

loadTrending();
