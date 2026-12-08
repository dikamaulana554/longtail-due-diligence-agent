# Long Tail — API Backend

Backend hackathon CoinGecko × Superteam, track **AI Agents**: *due-diligence
satu klik untuk token long-tail Solana*. NOL dependensi — Node.js 24, modul
bawaan (`http`, `fs`) saja. Jalankan:

```bash
node server.js          # port dari env PORT, default 3000
```

## Sumber data (semua gratis, tanpa key)

| Sumber | Dipakai untuk | Auth |
|---|---|---|
| CoinGecko public `https://api.coingecko.com/api/v3` | search, coin detail, market chart 7d, markets (comparables), simple price | tanpa key |
| GeckoTerminal `https://api.geckoterminal.com/api/v2` | token Solana, pools/likuiditas, OHLCV, trending pools, simple token price | tanpa key |
| Solana public RPC `https://api.mainnet-beta.solana.com` | mint/freeze authority, supply, top holders, token accounts, saldo | tanpa key |

Jika env `COINGECKO_API_KEY` disetel, CoinGecko otomatis beralih ke
`https://pro-api.coingecko.com/api/v3` + header `x-cg-pro-api-key`
(disiapkan untuk key Analyst gratis nanti). Tanpa key, jalur publik di atas.

**Batasan yang diketahui**

- Semua endpoint `/onchain/*` di `api.coingecko.com` mengembalikan **401
  tanpa key** — karena itu data on-chain diambil dari GeckoTerminal, bukan
  dari CoinGecko.
- Rate limit publik CoinGecko ±5–15 req/menit, Solana RPC publik sering
  429 untuk `getTokenLargestAccounts`. Server memanggil upstream
  **berurutan dengan jeda** (250 ms umum, 400 ms RPC Solana), cache
  in-memory **60 detik per URL**, timeout tiap fetch **8 detik**.
- Kalau satu upstream gagal, endpoint tetap mengembalikan data yang masih
  bisa didapat + array `warnings`; HTTP 502 hanya kalau data inti
  (resolusi query) gagal total.

## Endpoint

### `GET /api/diligence?query=...`

`query` bisa ticker (`BONK`, `WIF`, `SOL`) atau alamat mint Solana
(base58 32–44 karakter).

Resolusi:

- **Ticker** → CoinGecko `/search` (pilih `market_cap_rank` terbaik) →
  `/coins/{id}` (market data) + `/market_chart` 7 hari. Kalau koin punya
  alamat platform `solana`, lanjut ambil data on-chain dari GeckoTerminal
  + Solana RPC.
- **Mint** → GeckoTerminal `/networks/solana/tokens/{mint}` + `/pools` →
  Solana RPC (`getAccountInfo` untuk mint/freeze authority,
  `getTokenSupply`, `getTokenLargestAccounts`) → CoinGecko kalau
  `coingecko_coin_id` dikenal (untuk chart + comparables), kalau tidak
  chart diambil dari OHLCV pool GeckoTerminal.

Respons:

```jsonc
{
  "ok": true,
  "query": "BONK",
  "resolved": { "type": "coin", "id": "bonk", "name": "Bonk", "symbol": "BONK",
    "mint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    "logo": "https://…/bonk.jpg", "coingeckoUrl": "https://www.coingecko.com/en/coins/bonk",
    "geckoterminalUrl": "https://www.geckoterminal.com/solana/tokens/DezX…" },
  "price": { "usd": 0.0000019, "change24h": -0.13, "change7d": -12.4 },
  "market": { "marketCap": 168813848, "fdv": 168813848, "volume24h": 976275, "rank": 157 },
  "liquidity": { "totalUsd": 1303682,
    "topPools": [{ "dex": "raydium", "pair": "Bonk / SOL", "liquidityUsd": 900000,
                   "volume24h": 500000, "priceUsd": 0.0000019,
                   "url": "https://www.geckoterminal.com/solana/pools/…" }] },
  "safety": { "mintAuthority": null, "freezeAuthority": null, "gtScore": null,
    "holdersCount": 20, "top10HoldersPct": 34.2, "available": true, "note": null },
  "chart": { "prices": [[1796133600000, 0.00000217], "..."] },
  "comparables": [{ "id": "dogwifhat", "symbol": "WIF", "price": 0.5, "change24h": -2.1,
    "marketCap": 500000000, "url": "https://www.coingecko.com/en/coins/dogwifhat" }],
  "risk": { "score": 25, "level": "Low", "reasons": ["Mint authority sudah dicabut (aman).", "…"] },
  "sources": [{ "label": "CoinGecko — Coin", "url": "https://api.coingecko.com/api/v3/coins/bonk" }],
  "generatedAt": "2026-12-08T13:41:00.000Z",
  "warnings": ["…"] // hanya ada kalau sebagian upstream gagal
}
```

Catatan field `safety`:

- `mintAuthority` / `freezeAuthority`: alamat authority, atau `null` =
  sudah dicabut (aman). `available: false` kalau RPC gagal.
- `holdersCount`: jumlah akun terbesar yang dikembalikan RPC
  (`getTokenLargestAccounts` max 20) — **bukan** total holder. Total holder
  butuh indexer (Helius dsb.) yang berbayar.
- `top10HoldersPct`: persen suplai di 10 akun terbesar; `null` kalau RPC
  rate-limit (sering terjadi di RPC publik) — lihat `note`.
- `gtScore`: dari GeckoTerminal token info, kalau tersedia; sering `null`.

### `GET /api/wallet?address=...`

Validasi alamat base58 Solana. Mengambil token accounts (SPL Token +
Token-2022) + saldo SOL native via Solana RPC, harga batch via
GeckoTerminal `simple/token_price`, detail nama/simbol/logo + change 24j
(via CoinGecko kalau `coingecko_coin_id` dikenal) untuk 10 holding
bernilai terbesar.

```jsonc
{
  "ok": true,
  "address": "5h9ETLhJoCrZ93uKKwvnwbt9vWwoVvcVQKvMq158nUdN",
  "totalValueUsd": 12.34, "count": 3,
  "holdings": [{ "mint": "…", "symbol": "SOL", "name": "Solana", "balance": 0.05,
    "priceUsd": 60.48, "valueUsd": 3.02, "change24h": -1.2,
    "logo": "https://…", "url": "https://www.geckoterminal.com/solana/tokens/…" }],
  "pnl": { "available": false,
    "note": "PnL historis (harga beli vs harga sekarang) TIDAK tersedia: butuh riwayat transaksi lengkap + harga historis per trade, yang hanya dibuka CoinGecko API Analyst (berbayar). Endpoint ini hanya menampilkan nilai holdings saat ini." },
  "sources": [{ "label": "Solana RPC — getTokenAccountsByOwner", "url": "https://api.mainnet-beta.solana.com" }]
}
```

**PnL sengaja tidak dikarang.** PnL historis butuh seluruh riwayat
transaksi wallet + harga tiap trade — data itu hanya ada di CoinGecko
Onchain API (paket Analyst, berbayar). Field `pnl` jujur menyatakan
tidak tersedia.

### `GET /api/trending`

10 token Solana trending dari GeckoTerminal `trending_pools`
(fallback ke CoinGecko `/search/trending` kalau GeckoTerminal gagal).
Respons menyertakan `solanaOnly: true` bila datanya memang Solana saja,
dan `false` bila fallback global yang dipakai (frontend mengganti judul
menjadi "Trending on CoinGecko" dalam kasus itu).

```jsonc
{ "ok": true,
  "tokens": [{ "mint": "…", "name": "Poppy", "symbol": "Poppy", "priceUsd": 0.00027,
    "change24h": 12.3, "volume24h": 900000, "liquidityUsd": 26000,
    "url": "https://www.geckoterminal.com/solana/pools/…" }],
  "sources": [{ "label": "GeckoTerminal — Trending pools (Solana)",
    "url": "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools" }] }
```

### `GET /api/health`

`{ "ok": true, "coingecko": "public" | "pro", "time": "…" }`

### Static

`GET /` → `public/index.html`; file lain di `public/` diserve apa adanya.

## Skor risiko — dihitung aplikasi ini, BUKAN data CoinGecko

Skor 0–100, makin tinggi makin berisiko. Level: **Low < 30**,
**Medium 30–59**, **High ≥ 60**. Aturan (semua penalti dijumlahkan,
maks 100; tiap alasan masuk ke `risk.reasons`):

| Sinyal | Penalti |
|---|---|
| Mint authority masih aktif (suplai bisa ditambah) | +30 |
| Freeze authority masih aktif (holder bisa dibekukan) | +20 |
| Likuiditas total < $10k | +25 |
| Likuiditas total $10k–$50k | +20 |
| Top-10 holder > 70% suplai | +20 |
| Top-10 holder 50–70% suplai | +15 |
| Volume 24j < 5% likuiditas (pasar sepi) | +10 |
| Pool berumur < 7 hari | +15 |
| Pool berumur 7–30 hari | +10 |
| Market cap < $1 juta | +5 |

Kalau data keamanan on-chain tidak tersedia (RPC gagal/rate-limit),
skor hanya dihitung dari sinyal likuiditas/pasar dan alasannya
dinyatakan eksplisit di `risk.reasons`. Skor ini **bukan** penilaian
CoinGecko/GeckoTerminal dan **bukan** saran investasi.

## Error

- `400` — parameter tidak valid (query kosong / address bukan base58).
- `404` — ticker tidak ditemukan di CoinGecko.
- `502` — upstream inti gagal (beserta `error` + `warnings` + `sources`
  yang sempat terkumpul).
- Partial: `ok: true` + `warnings` kalau sebagian sumber gagal tapi data
  inti ada.

## Konfigurasi

Lihat `.env.example`. Jangan pernah commit file `.env` (sudah masuk
`.gitignore`).
