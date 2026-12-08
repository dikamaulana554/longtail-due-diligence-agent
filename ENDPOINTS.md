# Verifikasi Endpoint — CoinGecko × Superteam "Long Tail" (AI Agents)

**Tanggal tes:** 8 Desember 2026, ~20:41–20:50 WIB (13:41–13:50 UTC)
**Metode:** `curl` langsung, tanpa API key, tanpa header auth. Semua status di bawah adalah hasil tes nyata, bukan dokumentasi.

**Alamat yang dipakai (terverifikasi):**
- BONK = `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` (dikonfirmasi via CoinGecko `platforms.solana`)
- WIF = `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm` — ⚠️ **alamat di brief tugas SALAH, kurang "jm" di akhir.** Dengan alamat brief (`...65zc`) GeckoTerminal mengembalikan **404** dan `simple/token_price` mengembalikan `token_prices: {}` kosong. Alamat benar dikonfirmasi via CoinGecko `/coins/dogwifcoin` → `platforms.solana`.
- Wrapped SOL = `So11111111111111111111111111111111111111112` (tidak diuji langsung; tidak diperlukan untuk tes ini)
- Wallet contoh = `5h9ETLhJoCrZ93uKKwvnwbt9vWwoVvcVQKvMq158nUdN` (wallet publik Dika, dipakai hanya sebagai contoh uji)

**Harga acuan saat tes:** SOL ≈ $59.85–59.88, BONK ≈ $0.00000192, WIF ≈ $0.1229.

---

## 1. CoinGecko Public API — `api.coingecko.com/api/v3` (tanpa key)

| Endpoint | Status | Field penting yang tersedia |
|---|---|---|
| `GET /simple/price?ids=solana,bonk&vs_currencies=usd&include_24hr_change=true` | ✅ 200 | `solana.usd`, `solana.usd_24h_change`, `bonk.usd`, `bonk.usd_24h_change` |
| `GET /coins/bonk` | ✅ 200 | `market_data` lengkap (lihat bawah), `categories`, `links` (homepage, `twitter_screen_name: bonk_inu`), `platforms.solana` + `detail_platforms.solana.decimal_place: 5` + `geckoterminal_url`, `image`, `market_cap_rank`, `sentiment_votes_up_percentage`, `watchlist_portfolio_users`, `tickers` (ter-embed) |
| `GET /coins/bonk/market_chart?vs_currency=usd&days=7` | ✅ 200 | `prices` / `market_caps` / `total_volumes`: masing-masing 169 titik `[timestamp_ms, value]` |
| `GET /coins/bonk/tickers` | ✅ 200 | 100 tickers, 70 market unik (CEX: Binance, Bybit, Bitget… + DEX: Raydium, Orca, Meteora). Per ticker: `market.name`, `base`/`target`, `last`, `volume`, `trade_url`, `trust_score` (null di hasil ini) |
| `GET /search?query=wif` | ✅ 200 | `coins[]` (id `dogwifcoin`, symbol WIF, `market_cap_rank: 196`, thumb/large image) + `exchanges`, `categories`, `nfts`, `rwas` |
| `GET /coins/markets?vs_currency=usd&category=solana-ecosystem&per_page=5` | ✅ 200 | Per koin: `current_price`, `market_cap`, `market_cap_rank`, `fully_diluted_valuation`, `total_volume`, `high_24h`/`low_24h`, `price_change_percentage_24h`, `circulating_supply`, `total_supply`, `max_supply`, `ath`/`atl` + tanggal. Catatan: kategori ini berisi stablecoin besar (USDT, USDC, USDS) di urutan atas |
| `GET /search/trending` | ✅ 200 | `coins[]` (item: id, symbol, `market_cap_rank`, `score`), `nfts` (7), `categories` (mis. "Solana Meme", "Made in USA") |
| `GET /coins/categories` | ✅ 200 | 784 kategori. Yang relevan: `meme-token` (Meme, mcap ~$17.8B), `solana-meme-coins` (Solana Meme, ~$1.68B), `dog-themed-coins` (Dog-Themed, ~$10.5B), `solana-ecosystem` (mcap: null — **tidak ada angka market cap agregat untuk kategori ini**). Per kategori: `market_cap`, `market_cap_change_24h`, `volume_24h`, `top_3_coins`, `updated_at` |

**Detail `/coins/bonk` → `market_data` (saat tes):** `current_price.usd` 1.92e-06, `market_cap.usd` 168.918.417, `fully_diluted_valuation` sama dengan mcap, `total_volume.usd` 17.117.929, `circulating_supply` 87.994.262.176.925, `total_supply` 87.994.262.176.925, `max_supply` 87.995.282.867.000, `price_change_percentage_24h` −0,19%, `_7d` −12,13%, `ath.usd` 5.825e-05, `atl.usd` 8.6142e-08, plus perubahan 1h/14d/30d/60d/200d/1y. `community_data.twitter_followers` = **null** (tidak tersedia tanpa key/plan berbayar untuk koin ini).

**Rate limit CoinGecko (yang teramati):** header respons **TIDAK mengandung** `x-ratelimit-*` maupun `retry-after` sama sekali (hanya `Cache-Control: max-age=30`, `cf-cache-status`). Burst 3× panggilan berurutan ke `/simple/price` → semua 200, tidak ada 429. Batas resmi free tier menurut dokumentasi CoinGecko adalah 5–15 calls/menit (tidak terverifikasi dari header; jangan andalkan angka itu — app harus meng-cache dan membatasi sendiri).

---

## 2. GeckoTerminal — `api.geckoterminal.com/api/v2` (tanpa key)

| Endpoint | Status | Field penting yang tersedia |
|---|---|---|
| `GET /networks/solana/tokens/{BONK}` | ✅ 200 | `attributes`: `address`, `name`, `symbol`, `decimals: 5`, `image_url`, `coingecko_coin_id: "bonk"`, `total_supply` (raw: 8799426217692512987), `normalized_total_supply`, `price_usd`, `fdv_usd`, `market_cap_usd`, `total_reserve_in_usd`, `volume_usd: {h24}`. `relationships.top_pools.data[]` = 3 pool id. **TIDAK ADA:** `price_change_percentage`, `holders`, `holders_change`, `gt_score`, `circulating_supply` (semua null/tidak ada di respons — jangan berharap field ini dari endpoint ini) |
| `GET /networks/solana/tokens/{BONK}/info` | ✅ 200 | `attributes`: `websites`, `discord_url`, `twitter_handle: "bonk_inu"`, `telegram_handle: null`, `description` (teks panjang), `image` (thumb/small/large), `banner_image_url`, `coingecko_coin_id` |
| `GET /simple/networks/solana/token_price/{BONK}` | ✅ 200 | `attributes.token_prices: {"<mint>": "<harga string presisi penuh>"}` — harga paling ringan/cepat untuk batch harga |
| `GET /networks/solana/trending_pools` | ✅ 200 | 20 pool. Per pool: `name` (mis. "Poppy / SOL"), `address`, `pool_created_at`, `fdv_usd`, `market_cap_usd`, `price_change_percentage` (m5–h24), `transactions`, `volume_usd`, `reserve_in_usd` (likuiditas). Saat tes: pool teratas Poppy/SOL +1109% h24, vol $2,59 jt |
| `GET /networks/solana/tokens/{BONK}/pools` | ✅ 200 | 20 pool BONK, terurut likuiditas. Top: Bonk/SOL `5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9` (liq $188.945, vol h24 $431.706), Bonk/USDC `31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777` (liq $186.669), Bonk/USDC `5Dp922oSaj9rdLHTxZzq1B7QV7KmwY7U7K1JNCRhc45J` (liq $61.840). Field: `base_token_price_usd`, `quote_token_price_usd`, `price_change_percentage`, `transactions`, `volume_usd`, `reserve_in_usd`, `pool_created_at`. `dex_id` = **null** di attributes (nama DEX hanya lewat `relationships.dex`) |
| `GET /networks/solana/pools/{pool}/ohlcv/day?limit=7` | ✅ 200 | `data.attributes.ohlcv_list`: 7 candle `[timestamp_unix, open, high, low, close, volume]`. **Urutan: terbaru dulu** (candle pertama = hari ini). Contoh candle BONK/SOL: open 1.928e-06, close 1.922e-06, vol 150.531 |
| `GET /networks/solana/pools/{pool}` (tambahan, teruji) | ✅ 200 | Detail 1 pool: `name`, `reserve_in_usd`, `fdv_usd`, `market_cap_usd`, `price_change_percentage` (m5/m15/m30/h1/h6/h24), `transactions.h24: {buys: 6201, sells: 6546, buyers: 1784, sellers: 1968}`, `volume_usd.h24`, `base_token_price_usd`, `quote_token_price_usd`, `pool_created_at` |
| `GET /networks/solana/tokens/multi/{BONK},{WIF}` | ✅ 200 | Array 2 token, field sama seperti endpoint token tunggal. **Dengan alamat WIF salah (brief) hanya 1 token kembali (BONK) tanpa error** — token yang tidak dikenal diam-diam dihilangkan, jadi app harus memvalidasi jumlah hasil = jumlah yang diminta |
| `GET /networks/solana/tokens/{WIF-salah}` | ❌ 404 | `{"errors":[{"status":"404","title":"Not Found"}]}` — penyebabnya alamat salah di brief, bukan API |
| `GET /networks/solana/tokens/{WIF-benar}` | ✅ 200 | dogwifhat $WIF, decimals 6, `price_usd` 0.12289, mcap $122,76 jt, vol h24 $284.559, top pool `EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx` |

**Rate limit GeckoTerminal (yang teramati):** header respons **TIDAK mengandung** `x-ratelimit-*` / `retry-after`. Burst 5× panggilan berurutan ke endpoint token → semua 200, tidak ada 429. (Batas resmi free tier menurut dokumentasi GeckoTerminal: 30 calls/menit — tidak terverifikasi dari header; tetap throttle di app, mis. maks ~1 call/detik.)

**Catatan penting GeckoTerminal:** endpoint token TIDAK memberi `price_change_percentage` maupun jumlah holder. Perubahan harga per token harus dihitung dari OHLCV pool, atau diambil dari CoinGecko `/coins/{id}`.

---

## 3. Solana Public RPC — `https://api.mainnet-beta.solana.com` (POST JSON-RPC, tanpa key)

| Method | Status | Hasil |
|---|---|---|
| `getTokenSupply` (BONK) | ✅ 200 | `value: {amount: "8799426217692512987", decimals: 5, uiAmount: 87994262176925.12, uiAmountString: "87994262176925.12987"}`, slot 479012627, apiVersion 4.5.0-rc.1 |
| `getTokenLargestAccounts` (BONK) | ⚠️ **429 persisten** | `{"error":{"code":429,"message":"Too many requests for a specific RPC call"}}` — gagal 3× (langsung, retry setelah 8 detik, retry setelah ~60 detik). Method ini di-throttle keras di public RPC. **Tidak bisa diandalkan tanpa RPC berbayar/dedicated** |
| `getAccountInfo` (BONK mint, `jsonParsed`) | ✅ 200 | `parsed.info: {decimals: 5, isInitialized: true, mintAuthority: null, freezeAuthority: null, supply: "8799426217692512987"}`, owner `TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA` (SPL Token), space 82. **BONK: mint authority = null, freeze authority = null → supply tidak bisa ditambah, token tidak bisa dibekukan** |
| `getTokenAccountsByOwner` (wallet `5h9ETLhJoCrZ93uKKwvnwbt9vWwoVvcVQKvMq158nUdN`, program SPL Token, `jsonParsed`) | ✅ 200 | **2 token account:** `DUAXVeRMCn64PopKRX9vND9MwUjutv7z8gf4beVWk6nM` saldo **420,0** (initialized), `A8C3xuqscfmyLrte3VmTqrAq8kgMASius9AFNANwpump` saldo **0,095698**. Catatan: respons ini hanya memberi mint + saldo; nama/harga token harus di-resolve lewat GeckoTerminal/CoinGecko. Saldo SOL (lamports) tidak termasuk — perlu `getBalance` terpisah (tidak diuji di sesi ini) |

**Rate limit Solana public RPC (yang teramati):** burst 3× `getTokenSupply` berurutan → semua 200. Tapi `getTokenLargestAccounts` langsung 429 bahkan setelah jeda 60 detik — throttle per-method, bukan per-IP sesaat. Public RPC cocok untuk panggilan ringan dan jarang; untuk holder/top-holder jangan mengandalkannya.

---

## 4. Yang TIDAK bisa dipakai tanpa key (jujur)

| Kebutuhan | Status tanpa key | Fallback yang teruji |
|---|---|---|
| CoinGecko `/onchain/*` apa pun (termasuk `/onchain/networks/solana/tokens/{mint}`) | ❌ **401** — `"Requests without API key are not allowed for this endpoint"` | GeckoTerminal (semua endpoint di §2) untuk harga/pool/likuiditas on-chain |
| CoinGecko `top_holders` (`/onchain/.../top_holders`) | ❌ **401** (butuh plan Analyst+ menurut dokumentasi) | **Tidak ada fallback gratis yang andal yang teruji di sesi ini:** Solana public RPC `getTokenLargestAccounts` = 429 persisten. Opsi: RPC berbayar (Helius/QuickNode free tier), atau indexer publik (Solscan API butuh key; Birdeye butuh key). Untuk hackathon: tampilkan "Top holders tidak tersedia di free tier" atau pakai RPC berbayar bila ada |
| CoinGecko wallet balances / PnL / portfolio (endpoint `/onchain/.../wallets/...` dsb.) | ❌ **401** (bagian dari Onchain API berbayar) | Solana RPC `getTokenAccountsByOwner` ✅ (saldo mentah per mint) + harga dari GeckoTerminal `simple/token_price` atau `tokens/multi` untuk menghitung nilai USD. PnL historis tidak tersedia gratis — hanya posisi saat ini |
| Jumlah holder token | ❌ Tidak ada di GeckoTerminal free (`holders` = null) dan tidak ada di CoinGecko public | Tidak ada fallback gratis teruji; RPC `getTokenLargestAccounts` hanya memberi 20 alamat terbesar (dan sedang 429). Alternatif: hitung dari `getProgramAccounts` (berat, tidak diuji) atau API indexer berbayar |
| Harga token yang belum terdaftar di CoinGecko (long-tail murni) | ⚠️ CoinGecko `/coins/{id}` tidak ada untuk token tanpa listing | GeckoTerminal ✅ — token apa pun yang punya pool di Solana bisa diambil harga/pool-nya dari alamat mint, tanpa perlu listing CoinGecko |

---

## 5. Rekomendasi pemakaian di app

| Kebutuhan app | Sumber utama | Alasan / catatan |
|---|---|---|
| **Harga (spot, batch banyak token)** | GeckoTerminal `simple/networks/solana/token_price/{mint}` atau `tokens/multi/{a},{b}` | Paling ringan, tanpa key, presisi penuh, cocok untuk long-tail yang belum listing di CoinGecko. Validasi jumlah hasil = jumlah mint yang diminta (token tak dikenal dihilangkan diam-diam) |
| **Harga + mcap + volume + perubahan harga (token besar/listing)** | CoinGecko `/simple/price` (ringan) atau `/coins/{id}` (lengkap: 1h/24h/7d/30d/1y, ATH/ATL, supply) | Cache 30–60 detik; harga CoinGecko ≈ harga GeckoTerminal (BONK: $0.00000192 vs $0.000001922 — selisih <0,2%) |
| **Likuiditas + top pool** | GeckoTerminal `/networks/solana/tokens/{mint}/pools` → urutkan `reserve_in_usd` desc, ambil pertama | Top pool BONK/SOL liq $188.945. Jangan pakai `top_pools` di attributes token (kosong) — pakai `relationships.top_pools` atau endpoint pools |
| **Chart harga** | CoinGecko `/coins/{id}/market_chart` (token listing) atau GeckoTerminal `/networks/solana/pools/{pool}/ohlcv/{day|hour|minute}` (token apa pun) | OHLCV GeckoTerminal: candle **terbaru dulu**, format `[ts, o, h, l, c, vol]` |
| **Trending / discovery long-tail** | GeckoTerminal `/networks/solana/trending_pools` (20 pool, vol + %change h24) + CoinGecko `/search/trending` + `/coins/markets?category=solana-meme-coins` | Trending pools adalah sumber discovery terbaik untuk token yang belum listing |
| **Info token (website, Twitter, deskripsi)** | GeckoTerminal `/networks/solana/tokens/{mint}/info` | Gratis, lengkap; CoinGecko `/coins/{id}` sebagai pelengkap (links, categories) |
| **Supply** | Solana RPC `getTokenSupply` ✅ | Cocok dengan CoinGecko `total_supply` (87.994.262.176.925,12) |
| **Mint/freeze authority (keamanan)** | Solana RPC `getAccountInfo` mint (`jsonParsed`) | `mintAuthority: null` + `freezeAuthority: null` = aman dari mint/bekuan tambahan. Wajib cek untuk long-tail |
| **Wallet holdings** | Solana RPC `getTokenAccountsByOwner` ✅ + harga GeckoTerminal | Beri mint → saldo; nilai USD = saldo × harga GT. Saldo SOL butuh `getBalance` terpisah |
| **Top holders** | ❌ Tidak ada sumber gratis andal (lihat §4) | Jangan janjikan fitur ini di free tier; butuh RPC/indexer berbayar |
| **Pencarian token dari ticker/nama** | CoinGecko `/search?query=` (id + rank + gambar) lalu ambil alamat mint dari `/coins/{id}` → `platforms.solana` | Ini cara yang benar menemukan alamat mint — jangan hardcode alamat dari ingatan; **dua kali typo alamat ("263" BONK dan "jm" WIF) sudah terbukti menyebabkan 404 palsu** |

**Aturan operasi (rate limit):** tidak satu pun dari ketiga API mengembalikan header `x-ratelimit-*`/`retry-after` dalam tes ini. Jangan mengandalkan header untuk throttling — implementasikan sendiri: cache harga 30–60 dtk, debounce pencarian, maks ~1 req/detik ke GeckoTerminal, dan backoff eksponensial saat menerima 429 (terutama Solana RPC). Total panggilan sesi tes ini: ~30 request tanpa satu pun 429, kecuali `getTokenLargestAccounts` yang 429 setiap kali.

## Update 8 Des 2026 21:08 WIB — key Analyst aktif

Key Analyst gratis Dika sudah diterima (via email CoinGecko) dan disimpan di `.env` lokal (di-`.gitignore`, tidak akan ter-commit). Verifikasi live:

- `GET /ping` Pro API → `{"gecko_says":"(V3) To the Moon!"}` ✅
- `GET /onchain/networks/solana/tokens/{mint}/top_holders` → ✅ (sebelumnya 401 tanpa key). BONK: 10 holder teratas menguasai **41,04
## Update 8 Des 2026 21:08 WIB — key Analyst aktif

Key Analyst gratis Dika sudah diterima (via email CoinGecko) dan disimpan di `.env` lokal (di-`.gitignore`, tidak akan ter-commit). Verifikasi live:

- `GET /ping` Pro API → `{"gecko_says":"(V3) To the Moon!"}` OK
- `GET /onchain/networks/solana/tokens/{mint}/top_holders` → OK (sebelumnya 401 tanpa key). BONK: 10 holder teratas menguasai **41,04%** suplai.
- `server.js` kini memakai endpoint itu dulu untuk `safety.top10HoldersPct` (masuk skor risiko + tampilan memo); fallback tetap RPC `getTokenLargestAccounts` kalau key tidak ada / endpoint gagal.
- Endpoint wallet CoinGecko (`/onchain/wallets/{address}`) mengembalikan 404 — wallet tetap dihitung via Solana RPC + GeckoTerminal seperti sebelumnya.
