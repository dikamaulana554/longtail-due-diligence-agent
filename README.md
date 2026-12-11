# LongTail Due-Diligence Agent

A token due-diligence agent for Solana's long tail, built for the **CoinGecko × Superteam "Long Tail" hackathon** (AI Agents track, 1–15 Dec 2026).

Paste a ticker or a Solana mint address and the agent writes a short due-diligence memo from **live CoinGecko data** — price, market cap, liquidity, top pools, safety flags and same-category comparables — with **every number linked to its source**. A second tab checks any Solana wallet's holdings and values them live.

- **Live demo:** https://longtail-due-diligence-agent.vercel.app
- **Track:** AI Agents — Long Tail: AI Agents with CoinGecko Data
- **Built:** 8 Dec 2026, during the hackathon window (1–15 Dec 2026)

## Screenshots

![Token due-diligence memo for BONK](docs/screenshots/memo-bonk.png)
![Wallet check](docs/screenshots/wallet.png)
![Trending on Solana](docs/screenshots/trending.png)
![Risk score and safety flags](docs/screenshots/safety.png)

## What it does

1. **Token Due-Diligence** — input a ticker (`BONK`, `WIF`, `SOL`) or a Solana mint address. The agent resolves it, pulls live market + onchain data, and renders a memo:
   - Price (USD), 24h / 7d change, market cap, FDV, 24h volume, rank
   - 7-day price chart
   - Total liquidity + top pools (DEX, pair, liquidity, 24h volume)
   - Safety: mint authority, freeze authority, GT score, holder concentration
   - Same-category comparables (e.g. other meme coins)
   - A **risk score (0–100, Low / Medium / High)** computed by this app from transparent rules (see `API.md`), with reasons listed
   - Every figure links to its CoinGecko / GeckoTerminal / Solana Explorer source
2. **Wallet Check** — paste any Solana wallet address. Holdings are read from Solana onchain data and priced live; total value and per-token 24h change are shown.
3. **Trending on Solana** — live trending Solana pools on the home page.

## Quick start

Requirements: **Node.js 20+**. No dependencies to install, no build step, no API key needed to run.

```bash
git clone <this-repo>
cd longtail-due-diligence-agent
node server.js
# open http://localhost:3000
```

Port: `PORT` env var (default `3000`).

### Optional: CoinGecko Analyst key

The app runs fully on free, keyless APIs (see below). If you have a CoinGecko API key (e.g. the free Analyst key for registered Long Tail builders), the server automatically switches to the Pro API with higher limits:

```bash
cp .env.example .env
# edit .env and set COINGECKO_API_KEY=<your key>
node server.js
```

**Never commit `.env`** — it is in `.gitignore`. Leaked keys disqualify an entry.

## How CoinGecko API is used

CoinGecko data is the core of the product — every number in a memo comes from a CoinGecko API call:

| Need | Endpoint | Notes |
|---|---|---|
| Token search / resolve ticker → coin | `GET /search` | public API, no key |
| Price, market cap, FDV, volume, rank, categories, contract addresses | `GET /coins/{id}` | public API, no key |
| 7-day price history (chart) | `GET /coins/{id}/market_chart` | public API, no key |
| Exchange tickers | `GET /coins/{id}/tickers` | public API, no key |
| Same-category comparables | `GET /coins/markets?category=…` | public API, no key |
| Trending coins (fallback) | `GET /search/trending` | public API, no key |
| Solana onchain token data, top pools, liquidity, OHLCV | GeckoTerminal `api.geckoterminal.com/api/v2` (`/networks/solana/tokens/{address}`, `/tokens/{address}/pools`, `/simple/networks/solana/token_price`, `/networks/solana/trending_pools`) | GeckoTerminal is CoinGecko's DEX data API, free without a key |
| With `COINGECKO_API_KEY` set | `https://pro-api.coingecko.com/api/v3` + `x-cg-pro-api-key` header | same paths, higher limits; also unlocks Analyst+ endpoints (top holders, wallet balances/PnL) when available |

Data is cached in-memory for 60 seconds per upstream URL and fetched sequentially with small delays to respect the free tier's rate limits. When an upstream call fails, the app degrades gracefully: partial data is still shown with a warning, never invented numbers.

**What the free build cannot do (honest limits):** CoinGecko Onchain `top_holders`, wallet `balances` and wallet `pnl` endpoints require an Analyst+ key, so the keyless build shows holder concentration as "not available" and wallet PnL as unavailable instead of faking them. The public Solana RPC also rate-limits `getTokenLargestAccounts` aggressively, so top-10 holder share is usually unavailable in the free build. See `ENDPOINTS.md` for the full verification table (tested 8 Dec 2026).

**Attribution:** market data by [CoinGecko API](https://www.coingecko.com/en/api). CoinGecko data is attributed wherever it is shown in the UI and in API responses (`sources`).

## How Solana is used

Solana is not a label — the product reads Solana onchain data end to end:

- **Token resolution by mint address:** any Solana mint address resolves through GeckoTerminal on Solana (`network=solana`) and CoinGecko's `platforms.solana` contract address.
- **Onchain market data:** top pools, liquidity, volume and prices come from Solana DEX pools (Raydium, Orca, Meteora, …) via GeckoTerminal.
- **Onchain safety:** mint authority and freeze authority are read from the token's Solana mint account via Solana JSON-RPC (`getAccountInfo`); supply via `getTokenSupply`.
- **Wallet check:** holdings are read from Solana onchain token accounts (`getTokenAccountsByOwner`, SPL Token + Token-2022) plus native SOL, then priced live.

## Risk score — ours, not CoinGecko's

The risk score (0–100) and its Low / Medium / High level are **computed by this app** from transparent rules documented in `API.md` (e.g. +30 if mint authority is still active, +20 if freeze authority is active, penalties for thin liquidity, concentrated holders, young pools). They are **not** CoinGecko fields and **not** investment advice. The UI says so on every memo.

## Project structure

```
server.js          # zero-dependency Node server: static files + /api/* proxy
public/
  index.html       # single-page UI (two tabs)
  app.js           # vanilla JS: renders memo, chart, wallet, trending
  style.css        # dark theme, mobile-friendly
API.md             # API contract, data sources, risk-score rules
ENDPOINTS.md       # endpoint verification table (tested live, 8 Dec 2026)
.env.example       # optional CoinGecko API key + PORT
docs/screenshots/ # demo screenshots
```

## API

See [`API.md`](API.md). Endpoints: `GET /api/diligence?query=…`, `GET /api/wallet?address=…`, `GET /api/trending`, `GET /api/health`.

## Deploy

The app is a single Node process with no database and no build step, so it runs anywhere Node runs (Render / Railway / Fly.io free tiers, or any VPS with `node server.js`). A public demo URL will be added here once deployed.

## License

MIT.
