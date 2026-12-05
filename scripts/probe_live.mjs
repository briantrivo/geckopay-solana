import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import { CoinGeckoFxClient, FIAT_CURRENCIES } from "../src/coingeckoFx.mjs";
import { SolanaPayRpcClient } from "../src/solanaPay.mjs";
import { buildCheckoutQuote } from "../src/quoteEngine.mjs";

async function main() {
  const cg = new CoinGeckoFxClient();
  const sol = new SolanaPayRpcClient();

  console.log("[1/3] Checking live CoinGecko 11-currency FX rates...");
  const fx = await cg.getMultiFiatRates();
  const vndRate = fx.payload?.["usd-coin"]?.vnd;
  const phpRate = fx.payload?.["usd-coin"]?.php;
  console.log(`Verified ${Object.keys(FIAT_CURRENCIES).length} fiat currencies | 1 USDC = ${vndRate} VND | ${phpRate} PHP`);

  await new Promise((r) => setTimeout(r, 900));
  console.log("\n[2/3] Quoting 150,000 VND coffee bill payable in JUP...");
  const quote = await buildCheckoutQuote({
    merchantLabel: "Saigon Specialty Coffee",
    fiatAmount: 150000,
    fiatCurrency: "VND",
    payTokenMint: "JUP",
    coingecko: cg,
    solana: sol,
  });
  console.log(
    `Merchant receives: ${quote.merchant.settlementUsdc} USDC (${quote.merchant.formattedFiat})\n` +
      `Customer pays: ${quote.customerPay.amount} ${quote.customerPay.symbol} | Verdict: ${quote.safety.verdict} (${quote.safety.headline})\n` +
      `Slippage: ${quote.customerPay.estimatedSlippagePct}% (${quote.customerPay.formattedSlippageFiat}) | QR SVG len: ${quote.payment.qrSvg.length}`
  );

  await new Promise((r) => setTimeout(r, 900));
  console.log("\n[3/3] Fetching live trending Solana token & checking payment reference on Solana Mainnet-Beta...");
  const trending = await cg.getTrendingSolanaTokens();
  const lead = trending.tokens[0];
  console.log(`Lead trending token: ${lead.symbol} (${lead.mint.slice(0, 8)}...) | Reserve: $${lead.reserveUsd.toLocaleString("en-US")}`);
  const refStatus = await sol.checkPaymentReference(quote.payment.reference);
  console.log(`Reference ${refStatus.reference.slice(0, 12)}... status: ${refStatus.confirmationStatus}`);
}

main().catch((err) => {
  console.error("LIVE PROBE FAILED:", err);
  process.exit(1);
});
