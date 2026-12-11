// Long Tail — CoinGecko x Superteam hackathon backend
// Node.js 24, NOL dependensi (hanya modul bawaan http/https).
// Sumber data: CoinGecko public API, GeckoTerminal (tanpa key),
// Solana public RPC. Jika env COINGECKO_API_KEY disetel, CoinGecko
// beralih ke Pro API (untuk nanti saat key Analyst gratis tersedia).
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// ---------- env (.env opsional, tanpa dependensi) ----------
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
} catch { /* .env opsional */ }

const PORT = parseInt(process.env.PORT || '3000', 10);
const CG_KEY = (process.env.COINGECKO_API_KEY || '').trim();
const CG_BASE = CG_KEY ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';
const SOL_RPC = 'https://api.mainnet-beta.solana.com';
const WSOL = 'So11111111111111111111111111111111111111112';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const FETCH_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 60_000;
const SLEEP_BETWEEN_CALLS_MS = 250; // jangan hajar rate limit publik
const SOLANA_SLEEP_MS = 400;        // RPC publik Solana gampang 429

// ---------- util ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const isBase58 = (s) => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

// ---------- cache in-memory 60 detik per URL ----------
const cache = new Map(); // url -> { at, data }
function cacheGet(url) {
  const e = cache.get(url);
  if (e && Date.now() - e.at < CACHE_TTL_MS) return e.data;
  cache.delete(url);
  return undefined;
}
function cacheSet(url, data) { cache.set(url, { at: Date.now(), data }); }

// ---------- fetch JSON dengan timeout 8 detik ----------
async function fetchJson(url, opts = {}) {
  const cached = cacheGet(url);
  if (cached !== undefined) return cached;
  const headers = { Accept: 'application/json', 'User-Agent': 'longtail-diligence/1.0', ...(opts.headers || {}) };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...opts, headers, signal: ctrl.signal });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* bukan JSON */ }
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} ${res.statusText} dari ${url}`);
      err.status = res.status; err.body = text.slice(0, 300); err.data = data;
      throw err;
    }
    cacheSet(url, data);
    return data;
  } finally { clearTimeout(t); }
}

// CoinGecko (tambah header key hanya kalau ada)
async function cg(pathQuery) {
  const headers = CG_KEY ? { 'x-cg-pro-api-key': CG_KEY } : {};
  return fetchJson(CG_BASE + pathQuery, { headers });
}
async function gt(pathQuery) { return fetchJson(GT_BASE + pathQuery); }

// Solana JSON-RPC (POST)
async function solRpc(method, params) {
  const key = `rpc:${method}:${JSON.stringify(params)}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(SOL_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: ctrl.signal,
    });
    const data = await res.json();
    if (data.error) {
      const err = new Error(`Solana RPC ${method}: ${data.error.message || JSON.stringify(data.error)}`);
      err.status = data.error.code || 500;
      throw err;
    }
    cacheSet(key, data.result);
    return data.result;
  } finally { clearTimeout(t); }
}

// ---------- sumber URL ----------
const cgCoinUrl = (id) => `https://www.coingecko.com/en/coins/${id}`;
const gtTokenUrl = (mint) => `https://www.geckoterminal.com/solana/tokens/${mint}`;
const solscanUrl = (mint) => `https://solscan.io/token/${mint}`;
const explorerUrl = (mint) => `https://explorer.solana.com/address/${mint}`;

// =====================================================================
// GET /api/diligence?query=...
// =====================================================================
async function handleDiligence(query, res) {
  const q = (query || '').trim();
  if (!q) return json(res, 400, { ok: false, error: 'Parameter query wajib diisi. Contoh: ?query=BONK atau ?query=<alamat mint Solana>.' });
  const warnings = [];
  const sources = [];
  const addSource = (label, url) => { if (url && !sources.some((s) => s.url === url)) sources.push({ label, url }); };

  const isMint = isBase58(q) && q.length >= 32;
  let resolved = { type: isMint ? 'mint' : 'coin', id: null, name: null, symbol: null, mint: isMint ? q : null, logo: null, coingeckoUrl: null, geckoterminalUrl: isMint ? gtTokenUrl(q) : null };
  let price = { usd: null, change24h: null, change7d: null };
  let market = { marketCap: null, fdv: null, volume24h: null, rank: null };
  let liquidity = { totalUsd: null, topPools: [] };
  let safety = { mintAuthority: null, freezeAuthority: null, gtScore: null, holdersCount: null, top10HoldersPct: null, available: false, note: null };
  let chart = { prices: [] };
  let comparables = [];
  let mintAddress = isMint ? q : null;
  let cgId = null;
  let coinCategories = [];
  let topPoolAddress = null;
  let poolCreatedAt = null;

  try {
    if (!isMint) {
      // ---- Jalur ticker: CoinGecko /search -> pilih rank terbaik, utamakan platform Solana ----
      const search = await cg(`/search?query=${encodeURIComponent(q)}`);
      const coins = (search.coins || []).filter((c) => c.symbol && c.symbol.toUpperCase() === q.toUpperCase());
      const pool = coins.length ? coins : (search.coins || []);
      if (!pool.length) {
        return json(res, 404, { ok: false, query: q, error: `Tidak ditemukan koin dengan ticker/nama "${q}" di CoinGecko.`, sources: [{ label: 'CoinGecko Search', url: `${CG_BASE}/search?query=${encodeURIComponent(q)}` }] });
      }
      pool.sort((a, b) => (a.market_cap_rank || 1e9) - (b.market_cap_rank || 1e9));
      const picked = pool[0];
      cgId = picked.id;
      resolved.id = cgId;
      resolved.name = picked.name;
      resolved.symbol = picked.symbol;
      resolved.logo = picked.large || picked.thumb || null;
      resolved.coingeckoUrl = cgCoinUrl(cgId);
      addSource('CoinGecko — Search', `${CG_BASE}/search?query=${encodeURIComponent(q)}`);
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    }

    // ---- CoinGecko /coins/{id} (market data) ----
    let coinFetched = false;
    if (cgId) {
      try {
        const coin = await cg(`/coins/${encodeURIComponent(cgId)}?localization=false&tickers=false&community_data=false&developer_data=false`);
        const md = coin.market_data || {};
        coinCategories = coin.categories || [];
        coinFetched = true;
        resolved.name = coin.name || resolved.name;
        resolved.symbol = (coin.symbol || resolved.symbol || '').toUpperCase();
        resolved.logo = coin.image?.large || coin.image?.thumb || resolved.logo;
        price.usd = num(md.current_price?.usd);
        price.change24h = num(md.price_change_percentage_24h);
        price.change7d = num(md.price_change_percentage_7d);
        market.marketCap = num(md.market_cap?.usd);
        market.fdv = num(md.fully_diluted_valuation?.usd);
        market.volume24h = num(md.total_volume?.usd);
        market.rank = coin.market_cap_rank ?? null;
        // Alamat mint Solana (kalau ada) -> buka jalur GeckoTerminal + RPC
        const solAddr = coin.platforms?.solana;
        if (solAddr && isBase58(solAddr)) {
          mintAddress = solAddr;
          resolved.mint = solAddr;
          resolved.geckoterminalUrl = gtTokenUrl(solAddr);
        }
        addSource('CoinGecko — Coin', `${CG_BASE}/coins/${encodeURIComponent(cgId)}`);
      } catch (e) { warnings.push(`CoinGecko /coins/${cgId} gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    }

    // ---- GeckoTerminal token (harga/FDV/volume on-chain) ----
    if (mintAddress) {
      try {
        const t = await gt(`/networks/solana/tokens/${mintAddress}`);
        const a = t.data?.attributes || {};
        resolved.name = resolved.name || a.name;
        resolved.symbol = resolved.symbol || (a.symbol || '').toUpperCase();
        resolved.logo = resolved.logo || a.image_url || null;
        if (!cgId && a.coingecko_coin_id) { cgId = a.coingecko_coin_id; resolved.id = cgId; resolved.coingeckoUrl = cgCoinUrl(cgId); }
        if (price.usd === null) price.usd = num(a.price_usd);
        if (market.fdv === null) market.fdv = num(a.fdv_usd);
        if (market.marketCap === null) market.marketCap = num(a.market_cap_usd);
        if (market.volume24h === null) market.volume24h = num(a.volume_usd?.h24);
        addSource('GeckoTerminal — Token', `${GT_BASE}/networks/solana/tokens/${mintAddress}`);
      } catch (e) { warnings.push(`GeckoTerminal token gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);

      // Jalur mint: cgId baru diketahui dari GT -> ambil /coins/{id} susulan
      // (market data CoinGecko + kategori untuk comparables).
      if (cgId && !coinFetched) {
        try {
          const coin = await cg(`/coins/${encodeURIComponent(cgId)}?localization=false&tickers=false&community_data=false&developer_data=false`);
          const md = coin.market_data || {};
          coinCategories = coin.categories || [];
          coinFetched = true;
          resolved.name = coin.name || resolved.name;
          resolved.symbol = (coin.symbol || resolved.symbol || '').toUpperCase();
          resolved.logo = coin.image?.large || coin.image?.thumb || resolved.logo;
          price.usd = num(md.current_price?.usd) ?? price.usd;
          price.change24h = num(md.price_change_percentage_24h) ?? price.change24h;
          price.change7d = num(md.price_change_percentage_7d) ?? price.change7d;
          market.marketCap = num(md.market_cap?.usd) ?? market.marketCap;
          market.fdv = num(md.fully_diluted_valuation?.usd) ?? market.fdv;
          market.volume24h = num(md.total_volume?.usd) ?? market.volume24h;
          market.rank = coin.market_cap_rank ?? market.rank;
          addSource('CoinGecko — Coin', `${CG_BASE}/coins/${encodeURIComponent(cgId)}`);
        } catch (e) { warnings.push(`CoinGecko /coins/${cgId} (susulan) gagal: ${e.message}`); }
        await sleep(SLEEP_BETWEEN_CALLS_MS);
      }
    }

    // ---- GeckoTerminal pools (likuiditas) ----
    if (mintAddress) {
      try {
        const p = await gt(`/networks/solana/tokens/${mintAddress}/pools?page=1`);
        const pools = (p.data || []).slice(0, 5).map((pl) => {
          const a = pl.attributes || {};
          const dexId = pl.relationships?.dex?.data?.id || '';
          return {
            dex: dexId.replace(/^solana_/, '') || null,
            pair: a.name || null,
            liquidityUsd: num(a.reserve_in_usd),
            volume24h: num(a.volume_usd?.h24),
            priceUsd: num(a.base_token_price_usd),
            url: a.address ? `https://www.geckoterminal.com/solana/pools/${a.address}` : null,
            createdAt: a.pool_created_at || null,
          };
        });
        liquidity.topPools = pools;
        liquidity.totalUsd = pools.reduce((s, x) => s + (x.liquidityUsd || 0), 0) || null;
        if (pools[0]) { topPoolAddress = pools[0].url?.split('/').pop() || null; poolCreatedAt = pools[0].createdAt; }
        if (price.change24h === null && pools[0]?.priceUsd) {
          // perubahan 24j dari pool tidak tersedia di endpoint ini; dibiarkan null
        }
        addSource('GeckoTerminal — Pools', `${GT_BASE}/networks/solana/tokens/${mintAddress}/pools`);
      } catch (e) { warnings.push(`GeckoTerminal pools gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    }

    // ---- CoinGecko market_chart 7 hari (atau OHLCV GeckoTerminal sebagai fallback) ----
    if (cgId) {
      try {
        const mc = await cg(`/coins/${encodeURIComponent(cgId)}/market_chart?vs_currency=usd&days=7`);
        chart.prices = (mc.prices || []).map(([ts, p]) => [ts, p]);
        if (chart.prices.length >= 2 && price.change7d === null) {
          const first = chart.prices[0][1], last = chart.prices[chart.prices.length - 1][1];
          if (first) price.change7d = ((last - first) / first) * 100;
        }
        addSource('CoinGecko — Market chart 7d', `${CG_BASE}/coins/${encodeURIComponent(cgId)}/market_chart?vs_currency=usd&days=7`);
      } catch (e) { warnings.push(`CoinGecko market_chart gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    } else if (mintAddress && topPoolAddress) {
      try {
        const o = await gt(`/networks/solana/pools/${topPoolAddress}/ohlcv/day?aggregate=1&limit=7`);
        const list = o.data?.attributes?.ohlcv_list || [];
        chart.prices = list.map(([ts, _o, _h, _l, c]) => [ts * 1000, Number(c)]);
        if (chart.prices.length >= 2 && price.change7d === null) {
          const first = chart.prices[0][1], last = chart.prices[chart.prices.length - 1][1];
          if (first) price.change7d = ((last - first) / first) * 100;
        }
        addSource('GeckoTerminal — Pool OHLCV 7d', `${GT_BASE}/networks/solana/pools/${topPoolAddress}/ohlcv/day`);
      } catch (e) { warnings.push(`GeckoTerminal OHLCV gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    }

    // ---- Solana RPC: mint/freeze authority + supply + top holders ----
    if (mintAddress) {
      try {
        const info = await solRpc('getAccountInfo', [mintAddress, { encoding: 'jsonParsed' }]);
        const mintInfo = info?.value?.data?.parsed?.info;
        if (mintInfo) {
          safety.mintAuthority = mintInfo.mintAuthority ?? null; // null = sudah dicabut (aman)
          safety.freezeAuthority = mintInfo.freezeAuthority ?? null;
          safety.available = true;
          addSource('Solana RPC — getAccountInfo (mint authority)', SOL_RPC);
          addSource('Solscan — Token', solscanUrl(mintAddress));
        } else { safety.note = 'Data mint tidak ditemukan di Solana RPC.'; }
      } catch (e) { warnings.push(`Solana getAccountInfo gagal: ${e.message}`); }
      await sleep(SOLANA_SLEEP_MS);
      try {
        const supply = await solRpc('getTokenSupply', [mintAddress]);
        if (supply?.value?.uiAmountString) safety.holdersCount = null; // supply bukan holder count
        addSource('Solana RPC — getTokenSupply', SOL_RPC);
      } catch (e) { warnings.push(`Solana getTokenSupply gagal: ${e.message}`); }
      await sleep(SOLANA_SLEEP_MS);
      try {
        // Dengan key Analyst, CoinGecko Pro /onchain top_holders memberi data
        // holder langsung — jauh lebih andal daripada RPC publik yang sering 429.
        if (CG_KEY && safety.top10HoldersPct === null) {
          try {
            const th = await cg(`/onchain/networks/solana/tokens/${mintAddress}/top_holders`);
            const holders = th?.data?.attributes?.holders || [];
            if (holders.length) {
              safety.top10HoldersPct = holders.slice(0, 10).reduce((s, h) => s + Number(h.percentage || 0), 0);
              safety.holdersCount = holders.length; // top holder yang dikembalikan API (20)
              addSource('CoinGecko Pro — Onchain Top Holders', `${CG_BASE}/onchain/networks/solana/tokens/${mintAddress}/top_holders`);
            }
          } catch (e) { warnings.push(`CoinGecko top_holders gagal: ${e.message}`); }
          await sleep(SLEEP_BETWEEN_CALLS_MS);
        }
        // Fallback: RPC publik Solana me-rate-limit method ini dengan agresif (429 bahkan
        // untuk panggilan tunggal yang terisolasi) — satu percobaan saja, gagal = null + note.
        if (safety.top10HoldersPct === null) {
          const largest = await solRpc('getTokenLargestAccounts', [mintAddress]);
          const accounts = largest?.value || [];
          if (accounts.length) {
            const supplyRes = await solRpc('getTokenSupply', [mintAddress]);
            const total = Number(supplyRes?.value?.amount || 0);
            if (total > 0) {
              const top10 = accounts.slice(0, 10).reduce((s, a) => s + Number(a.amount || 0), 0);
              safety.top10HoldersPct = (top10 / total) * 100;
            }
            safety.holdersCount = accounts.length; // jumlah akun terbesar yang dikembalikan RPC (bukan total holder)
            addSource('Solana RPC — getTokenLargestAccounts', SOL_RPC);
          }
        }
      } catch (e) {
        // RPC publik sering 429 untuk method ini — bukan fatal
        warnings.push(`Solana getTokenLargestAccounts gagal (sering rate-limit publik): ${e.message}`);
        safety.note = 'Top holder tidak bisa diambil dari RPC publik saat ini (rate limit). Cek manual di Solscan.';
      }
      await sleep(SOLANA_SLEEP_MS);
    }

    // ---- GeckoTerminal token info (gt_score, kalau tersedia) ----
    if (mintAddress) {
      try {
        const info = await gt(`/tokens/${mintAddress}/info`);
        const a = info.data?.attributes || {};
        if (a.gt_score !== undefined && a.gt_score !== null) safety.gtScore = num(a.gt_score);
        addSource('GeckoTerminal — Token info', `${GT_BASE}/tokens/${mintAddress}/info`);
      } catch { /* info endpoint opsional, diam-diam skip */ }
    }

    // ---- Comparables: koin se-kategori (meme / solana ecosystem / layer-1) ----
    if (cgId) {
      try {
        // Kategori dari data /coins (bukan hardcode id): Meme -> meme-token, dst.
        // Prioritas: Meme dulu — 'Solana Ecosystem' terlalu luas (isinya USDT/USDC/SOL).
        const catMap = { 'Meme': 'meme-token', 'Solana Ecosystem': 'solana-ecosystem', 'Layer 1 (L1)': 'layer-1', 'Decentralized Exchange (DEX)': 'decentralized-exchange-dex' };
        let category = null;
        for (const name of Object.keys(catMap)) { if (coinCategories.includes(name)) { category = catMap[name]; break; } }
        const mk = await cg(`/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=10&page=1${category ? `&category=${category}` : ''}&sparkline=false&price_change_percentage=24h`);
        comparables = (mk || [])
          .filter((c) => c.id !== cgId && /^[A-Za-z0-9]{2,12}$/.test(c.symbol || ''))
          .slice(0, 5)
          .map((c) => ({ id: c.id, symbol: (c.symbol || '').toUpperCase(), price: num(c.current_price), change24h: num(c.price_change_percentage_24h), marketCap: num(c.market_cap), url: cgCoinUrl(c.id) }));
        addSource('CoinGecko — Markets (comparables)', `${CG_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=6${category ? `&category=${category}` : ''}`);
      } catch (e) { warnings.push(`Comparables gagal: ${e.message}`); }
    }

    if (price.usd === null && !resolved.name) {
      return json(res, 502, { ok: false, query: q, error: 'Semua sumber upstream gagal merespons untuk query ini.', warnings, sources });
    }

    // ---- Skor risiko (dihitung aplikasi ini, BUKAN data CoinGecko) ----
    const risk = computeRisk({ safety, liquidity, market, poolCreatedAt });
    if (!safety.available) {
      risk.reasons.push('Data keamanan on-chain (mint/freeze authority) tidak tersedia — skor hanya dari likuiditas/pasar.');
    }

    const out = {
      ok: true,
      query: q,
      resolved,
      price,
      market,
      liquidity,
      safety,
      chart,
      comparables,
      risk,
      sources,
      generatedAt: new Date().toISOString(),
    };
    if (warnings.length) out.warnings = warnings;
    return json(res, 200, out);
  } catch (e) {
    return json(res, 502, { ok: false, query: q, error: `Gagal mengambil data diligence: ${e.message}`, warnings, sources });
  }
}

// ---------- skor risiko: transparan, aturan di API.md ----------
function computeRisk({ safety, liquidity, market, poolCreatedAt }) {
  let score = 0;
  const reasons = [];
  if (safety.available) {
    if (safety.mintAuthority) { score += 30; reasons.push('Mint authority MASIH AKTIF — suplai bisa ditambah sewaktu-waktu (+30).'); }
    else { reasons.push('Mint authority sudah dicabut (aman).'); }
    if (safety.freezeAuthority) { score += 20; reasons.push('Freeze authority MASIH AKTIF — akun holder bisa dibekukan (+20).'); }
    else { reasons.push('Freeze authority sudah dicabut (aman).'); }
  }
  const liq = liquidity.totalUsd;
  if (liq !== null && liq !== undefined) {
    if (liq < 10_000) { score += 25; reasons.push(`Likuiditas sangat rendah ($${Math.round(liq).toLocaleString('en-US')}) — rawan slippage & rug (+25).`); }
    else if (liq < 50_000) { score += 20; reasons.push(`Likuiditas rendah (< $50k, saat ini $${Math.round(liq).toLocaleString('en-US')}) (+20).`); }
  }
  if (safety.top10HoldersPct !== null && safety.top10HoldersPct !== undefined) {
    if (safety.top10HoldersPct > 70) { score += 20; reasons.push(`Top-10 holder menguasai ${safety.top10HoldersPct.toFixed(1)}% suplai — risiko dump tinggi (+20).`); }
    else if (safety.top10HoldersPct > 50) { score += 15; reasons.push(`Top-10 holder menguasai ${safety.top10HoldersPct.toFixed(1)}% suplai (+15).`); }
  }
  const vol = market.volume24h;
  if (liq && vol !== null && vol !== undefined && liq > 0 && vol / liq < 0.05) {
    score += 10; reasons.push('Volume 24j < 5% likuiditas — pasar sepi / tidak likuid (+10).');
  }
  if (poolCreatedAt) {
    const ageDays = (Date.now() - new Date(poolCreatedAt).getTime()) / 86_400_000;
    if (ageDays < 7) { score += 15; reasons.push(`Pool baru (${ageDays.toFixed(1)} hari) — belum teruji (+15).`); }
    else if (ageDays < 30) { score += 10; reasons.push(`Pool masih muda (${Math.round(ageDays)} hari) (+10).`); }
  }
  if (market.marketCap !== null && market.marketCap !== undefined && market.marketCap < 1_000_000) {
    score += 5; reasons.push('Market cap < $1 juta — microcap, volatilitas ekstrem (+5).');
  }
  score = Math.max(0, Math.min(100, score));
  const level = score < 30 ? 'Low' : score < 60 ? 'Medium' : 'High';
  return { score, level, reasons };
}

// =====================================================================
// GET /api/wallet?address=...
// =====================================================================
async function handleWallet(address, res) {
  const addr = (address || '').trim();
  if (!isBase58(addr)) {
    return json(res, 400, { ok: false, error: 'address harus alamat wallet Solana yang valid (base58, 32-44 karakter).' });
  }
  const warnings = [];
  const sources = [];
  const addSource = (label, url) => { if (url && !sources.some((s) => s.url === url)) sources.push({ label, url }); };

  try {
    // Token accounts (SPL Token + Token-2022), lalu saldo SOL native
    const accounts = [];
    for (const programId of [TOKEN_PROGRAM, TOKEN_2022]) {
      try {
        const r = await solRpc('getTokenAccountsByOwner', [addr, { programId }, { encoding: 'jsonParsed' }]);
        for (const a of r?.value || []) {
          const info = a.account?.data?.parsed?.info;
          if (info?.tokenAmount?.uiAmount > 0) {
            accounts.push({ mint: info.mint, balance: info.tokenAmount.uiAmount, decimals: info.tokenAmount.decimals });
          }
        }
        addSource('Solana RPC — getTokenAccountsByOwner', SOL_RPC);
      } catch (e) { warnings.push(`getTokenAccountsByOwner (${programId.slice(0, 8)}…) gagal: ${e.message}`); }
      await sleep(SOLANA_SLEEP_MS);
    }
    let solBalance = 0;
    try {
      const bal = await solRpc('getBalance', [addr]);
      solBalance = (bal?.value || 0) / 1e9;
      addSource('Solana RPC — getBalance', SOL_RPC);
    } catch (e) { warnings.push(`getBalance gagal: ${e.message}`); }
    await sleep(SOLANA_SLEEP_MS);

    const mints = [...new Set(accounts.map((a) => a.mint))];
    // Harga batch via GeckoTerminal simple token_price (chunk 30 alamat)
    const prices = {}; // mint -> priceUsd
    for (let i = 0; i < mints.length; i += 30) {
      const chunk = mints.slice(i, i + 30);
      try {
        const p = await gt(`/simple/networks/solana/token_price/${chunk.join(',')}`);
        Object.assign(prices, p.data?.attributes?.token_prices || {});
        addSource('GeckoTerminal — Simple token price', `${GT_BASE}/simple/networks/solana/token_price/...`);
      } catch (e) { warnings.push(`GeckoTerminal simple price gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    }
    // SOL price
    if (solBalance > 0 && !prices[WSOL]) {
      try {
        const p = await gt(`/simple/networks/solana/token_price/${WSOL}`);
        Object.assign(prices, p.data?.attributes?.token_prices || {});
      } catch (e) { warnings.push(`Harga SOL gagal: ${e.message}`); }
      await sleep(SLEEP_BETWEEN_CALLS_MS);
    }

    // Detail per holding (nama/simbol/logo + change24h via CoinGecko kalau ada id-nya).
    // Dibatasi 10 holding bernilai terbesar agar tidak menghajar rate limit.
    const raw = [];
    if (solBalance > 0) raw.push({ mint: WSOL, symbol: 'SOL', name: 'Solana', balance: solBalance, priceUsd: num(prices[WSOL]), logo: null });
    for (const a of accounts) raw.push({ mint: a.mint, symbol: null, name: null, balance: a.balance, priceUsd: num(prices[a.mint]), logo: null });
    raw.sort((a, b) => (b.priceUsd || 0) * b.balance - (a.priceUsd || 0) * a.balance);

    const holdings = [];
    for (const h of raw.slice(0, 10)) {
      let change24h = null;
      if (!h.symbol || h.priceUsd === null) {
        try {
          const t = await gt(`/networks/solana/tokens/${h.mint}`);
          const at = t.data?.attributes || {};
          h.symbol = h.symbol || (at.symbol || '').toUpperCase() || null;
          h.name = h.name || at.name || null;
          h.logo = at.image_url || null;
          if (h.priceUsd === null) h.priceUsd = num(at.price_usd);
          if (at.coingecko_coin_id) {
            try {
              const sp = await cg(`/simple/price?ids=${encodeURIComponent(at.coingecko_coin_id)}&vs_currencies=usd&include_24hr_change=true`);
              change24h = num(sp[at.coingecko_coin_id]?.usd_24h_change);
              addSource('CoinGecko — Simple price (24h change)', `${CG_BASE}/simple/price`);
            } catch { /* change opsional */ }
            await sleep(SLEEP_BETWEEN_CALLS_MS);
          }
          addSource('GeckoTerminal — Token details (per holding)', `${GT_BASE}/networks/solana/tokens/...`);
        } catch (e) { warnings.push(`Detail token ${h.mint.slice(0, 8)}… gagal: ${e.message}`); }
        await sleep(SLEEP_BETWEEN_CALLS_MS);
      }
      holdings.push({
        mint: h.mint,
        symbol: h.symbol || h.mint.slice(0, 8),
        name: h.name || h.symbol || 'Unknown token',
        balance: h.balance,
        priceUsd: h.priceUsd,
        valueUsd: h.priceUsd !== null ? h.priceUsd * h.balance : null,
        change24h,
        logo: h.logo,
        url: gtTokenUrl(h.mint),
      });
    }
    // Sisa holding tanpa detail (di luar top-10) tetap dicantumkan ringkas
    for (const h of raw.slice(10)) {
      holdings.push({
        mint: h.mint, symbol: h.mint.slice(0, 8), name: 'Unknown token', balance: h.balance,
        priceUsd: h.priceUsd, valueUsd: h.priceUsd !== null ? h.priceUsd * h.balance : null,
        change24h: null, logo: null, url: gtTokenUrl(h.mint),
      });
    }
    holdings.sort((a, b) => (b.valueUsd || 0) - (a.valueUsd || 0));

    const totalValueUsd = holdings.reduce((s, h) => s + (h.valueUsd || 0), 0);
    addSource('Solana Explorer — Wallet', explorerUrl(addr));

    const out = {
      ok: true,
      address: addr,
      totalValueUsd: Math.round(totalValueUsd * 100) / 100,
      count: holdings.length,
      holdings,
      pnl: {
        available: false,
        note: 'PnL historis (harga beli vs harga sekarang) TIDAK tersedia: butuh riwayat transaksi lengkap + harga historis per trade, yang hanya dibuka CoinGecko API Analyst (berbayar). Endpoint ini hanya menampilkan nilai holdings saat ini.',
      },
      sources,
    };
    if (warnings.length) out.warnings = warnings;
    return json(res, 200, out);
  } catch (e) {
    return json(res, 502, { ok: false, address: addr, error: `Gagal mengambil data wallet: ${e.message}`, sources });
  }
}

// =====================================================================
// GET /api/trending
// =====================================================================
async function handleTrending(res) {
  const warnings = [];
  const sources = [];
  try {
    const t = await gt('/networks/solana/trending_pools?page=1');
    const tokens = [];
    const seen = new Set();
    for (const pl of t.data || []) {
      const a = pl.attributes || {};
      const baseId = pl.relationships?.base_token?.data?.id || '';
      const mint = baseId.replace(/^solana_/, '');
      if (!mint || seen.has(mint)) continue;
      seen.add(mint);
      const pairName = (a.name || '').split(' / ')[0] || null;
      tokens.push({
        mint,
        name: pairName,
        symbol: pairName,
        priceUsd: num(a.base_token_price_usd),
        change24h: num(a.price_change_percentage?.h24),
        volume24h: num(a.volume_usd?.h24),
        liquidityUsd: num(a.reserve_in_usd),
        url: a.address ? `https://www.geckoterminal.com/solana/pools/${a.address}` : gtTokenUrl(mint),
      });
      if (tokens.length >= 10) break;
    }
    sources.push({ label: 'GeckoTerminal — Trending pools (Solana)', url: `${GT_BASE}/networks/solana/trending_pools` });
    return json(res, 200, { ok: true, tokens, sources, solanaOnly: true });
  } catch (e) {
    // Fallback: CoinGecko /search/trending
    try {
      const tr = await cg('/search/trending');
      const tokens = (tr.coins || []).slice(0, 10).map((c) => {
        const it = c.item || {};
        return {
          mint: it.platforms?.solana || null,
          name: it.name || null,
          symbol: it.symbol || null,
          priceUsd: num(it.data?.price),
          change24h: num(it.data?.price_change_percentage_24h?.usd),
          volume24h: num(it.data?.total_volume),
          liquidityUsd: null,
          url: cgCoinUrl(it.id),
        };
      });
      sources.push({ label: 'CoinGecko — Search trending (fallback)', url: `${CG_BASE}/search/trending` });
      return json(res, 200, { ok: true, tokens, sources, solanaOnly: false, warnings: [`GeckoTerminal trending gagal, pakai fallback CoinGecko: ${e.message}`] });
    } catch (e2) {
      return json(res, 502, { ok: false, error: `Trending gagal: ${e.message}; fallback juga gagal: ${e2.message}`, sources });
    }
  }
}

// =====================================================================
// Static file server (public/)
// =====================================================================
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const PUBLIC_DIR = path.join(__dirname, 'public');

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  const filePath = path.join(PUBLIC_DIR, pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

// =====================================================================
// Server
// =====================================================================
function requestHandler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'Hanya GET yang didukung.' });
  if (url.pathname === '/api/diligence') return handleDiligence(url.searchParams.get('query'), res);
  if (url.pathname === '/api/wallet') return handleWallet(url.searchParams.get('address'), res);
  if (url.pathname === '/api/trending') return handleTrending(res);
  if (url.pathname === '/api/health') return json(res, 200, { ok: true, coingecko: CG_KEY ? 'pro' : 'public', time: new Date().toISOString() });
  return serveStatic(req, res);
}

if (require.main === module) {
  http.createServer(requestHandler).listen(PORT, () => {
    console.log(`Long Tail backend jalan di http://localhost:${PORT} (CoinGecko: ${CG_KEY ? 'PRO (key disetel)' : 'public, tanpa key'})`);
  });
}

module.exports = requestHandler;
