# Superteam Earn Submission Pack — GeckoPay (Consumer Apps Track)

- **Target Track:** **Consumer Apps** (`https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data`)
- **Project Name:** GeckoPay
- **One-line Pitch:** Apple-Pay-simple Solana Pay checkout and Merchant POS powered by CoinGecko 11-currency live FX and real-time pool liquidity protection.
- **Live App URL:** `https://briantrivo.github.io/geckopay-solana/`
- **Public GitHub Repo:** `https://github.com/briantrivo/geckopay-solana`
- **Demo Video (< 3 min):** Upload `demo/geckopay_demo_1080p.mp4` to YouTube (`Public`) and paste the URL in Superteam Earn (`0` credits required!).

## Copy-Paste Track Answers

**What role does Coingecko API play in your project?**
CoinGecko API v3 (`/simple/price`) powers real-time conversion across 11 merchant fiat currencies (`VND`, `GBP`, `EUR`, `PHP`, `NGN`, `MYR`, `SGD`, `JPY`, `CAD`, `AUD`, `USD`) and major Solana assets (`USDC`, `SOL`, `JUP`, `BONK`, `WIF`). CoinGecko Onchain (`/networks/solana/tokens/{mint}?include=top_pools` and `/trending_pools`) lets shoppers paste any long-tail Solana token, checks real pool liquidity, and translates constant-product AMM slippage directly into plain-English Green/Amber/Red safety guidance plus local-currency slippage cost. CoinGecko API attribution is displayed prominently in the header, quote card, downloadable receipt, and footer.

**How does your project use Solana?**
GeckoPay builds standards-compliant Solana Pay transfer URIs (`solana:<merchant>?amount=...&spl-token=...&reference=...`) with cryptographic 32-byte Base58 reference keys encoded directly into scannable ISO/IEC 18004 SVG QR codes in browser. It connects to Solana Mainnet-Beta JSON-RPC (`getAccountInfo` `jsonParsed`) to warn against unlocked mint authorities, reads `getBalance` + SPL/Token-2022 `getTokenAccountsByOwner` for read-only customer affordability checks, verifies on-chain payment signatures via `getSignaturesForAddress`, and exposes official Solana Actions / Blinks v2.2 (`/actions.json` and `/api/actions/pay`).

**Team members' X handles:** `@BrianAstronixa`
