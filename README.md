# GeckoPay — Pay Any Local Merchant in Any Solana Token

> **Stripe-simple everyday crypto checkout: merchants price bills in 11 local currencies and settle in USDC, while shoppers pay with any Solana token protected by real-time CoinGecko FX & liquidity safety checks.**

**Rates & Pool Liquidity powered by [CoinGecko API](https://www.coingecko.com/en/api) & CoinGecko Onchain.**

[![Live Checkout](https://img.shields.io/badge/Live_App-GitHub_Pages-16a34a?style=for-the-badge)](https://briantrivo.github.io/geckopay-solana/)
[![Tests](https://img.shields.io/badge/Node_Tests-14%2F14_PASS-0d9488?style=for-the-badge)](#verification)
[![Blinks](https://img.shields.io/badge/Solana_Actions-Blinks_v2.2-0f172a?style=for-the-badge)](#how-solana-is-used)

---

## Why GeckoPay?

Local coffee shops, coworking spaces, and studios want predictable **USDC**, priced in their own domestic currency (`VND`, `GBP`, `EUR`, `PHP`, `NGN`, `MYR`, `SGD`, `JPY`, `CAD`, `AUD`, `USD`). Shoppers, meanwhile, hold `SOL`, `JUP`, `BONK`, `WIF`, or long-tail SPL tokens and don't want to leave checkout to calculate exchange rates, worry about thin DEX pools, or risk rug-pull tokens.

**GeckoPay** hides all the quantitative complexity behind a calm Apple-Pay-style flow: *"Could someone new to crypto use it without help?"*

---

## How Coingecko API is used

1. **11-Currency Live Fiat FX Conversion ([`src/coingeckoFx.mjs`](src/coingeckoFx.mjs)):**
   - Calls CoinGecko API v3 `/simple/price` for `usd-coin`, `solana`, `jupiter-exchange-solana`, `bonk`, and `dogwifcoin` against `vnd`, `usd`, `eur`, `gbp`, `myr`, `php`, `ngn`, `sgd`, `jpy`, `cad`, and `aud`.
   - Converts any local bill amount to exact USDC settlement with zero manual FX tables.
2. **Real-Time Long-Tail Pool Liquidity & Price Impact ([`src/quoteEngine.mjs`](src/quoteEngine.mjs)):**
   - Queries CoinGecko Onchain `/networks/solana/tokens/{mint}?include=top_pools` for any pasted SPL mint or trending Solana token (`/networks/solana/trending_pools`).
   - Computes constant-product AMM price impact against live pool reserves, expressing extra slippage in both `%` and the **shopper's local currency** (Green `SAFE`, Amber `CAUTION`, or Red `BLOCKED`).
3. **Optional Demo / Analyst / Pro API Keys:** Reads `COINGECKO_API_KEY` from `.env` (`x-cg-demo-api-key` or `x-cg-pro-api-key`), while working `$0` out-of-the-box with built-in IPv4 routing, `60s` caching, and `429` exponential backoff.

---

## How Solana is used

1. **Official Solana Pay URIs & Zero-Dependency Scannable QR ([`src/solanaPay.mjs`](src/solanaPay.mjs), [`web/qr-browser.js`](web/qr-browser.js)):**
   - Encodes standards-compliant `solana:<recipient>?amount=...&spl-token=...&reference=...` URIs with 32-byte cryptographic Base58 reference keys into ISO/IEC 18004 SVG QR codes right in the browser.
2. **Live On-Chain Authority & Wallet Affordability ([`src/solanaPay.mjs`](src/solanaPay.mjs)):**
   - Queries Solana Mainnet-Beta `getAccountInfo` (`jsonParsed`) to block tokens with unlocked `mintAuthority`, `getBalance` + SPL/Token-2022 `getTokenAccountsByOwner` to verify whether a connected Phantom or pasted wallet covers the bill, and `getSignaturesForAddress` to confirm live on-chain payment settlement.
3. **Solana Actions / Dialect Blinks v2.2 ([`src/actionsBlink.mjs`](src/actionsBlink.mjs)):**
   - Exposes `GET /actions.json` and `GET / POST /api/actions/pay` so merchants can share instant one-click payment Blinks across X/Twitter, Discord, and wallets.

---

## Screenshots

### 1. Customer Checkout (Saigon Coffee `₫150,000 VND` -> `JUP` + Scannable Solana Pay QR)
![Customer Checkout](screenshots/01_checkout_vnd_jup.png)

### 2. Multi-Currency Switch, Live Trending Solana Tokens & Wallet Balance Check
![Liquidity and Wallet Balance Check](screenshots/02_liquidity_wallet_check.png)

### 3. Merchant POS Mode — Shareable Checkout Link, QR & Solana Blink JSON
![Merchant POS and Blink](screenshots/03_merchant_pos_qr.png)

### 4. Live Solana Payment Verification & CoinGecko Rate Provenance Drawer
![Verification Details](screenshots/04_verify_solana_details.png)

---

## Setup & Quickstart

Requires **Node.js >= 20**. Zero external runtime npm dependencies.

```bash
# 1. Clone repo
git clone https://github.com/briantrivo/geckopay-solana.git
cd geckopay-solana

# 2. Optional API key setup (works out-of-the-box at $0 with public tier)
cp .env.example .env

# 3. Run 14 automated unit & integration tests
npm test

# 4. Run live CoinGecko 11-fiat + Solana Mainnet-Beta probe
npm run probe

# 5. Start local web + Solana Actions Blink server
npm start
# Open http://127.0.0.1:8798
```

---

## Attribution

Live multi-currency FX rates, token pricing, and Solana DEX pool liquidity are powered by [CoinGecko API](https://www.coingecko.com/en/api). MIT License.
