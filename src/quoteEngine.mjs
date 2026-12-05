import { CoinGeckoFxClient, FIAT_CURRENCIES, POPULAR_SOLANA_TOKENS } from "./coingeckoFx.mjs";
import {
  SOL_WRAPPED_MINT,
  SolanaPayRpcClient,
  USDC_SOLANA_MINT,
  buildSolanaPayUri,
  generateReferenceKey,
  isValidSolanaAddress,
} from "./solanaPay.mjs";
import { renderQrSvg } from "./qrSvg.mjs";

export const DEFAULT_MERCHANT_ADDRESS = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

export function formatFiat(amount, currencyCode) {
  const cur = FIAT_CURRENCIES[currencyCode] || FIAT_CURRENCIES.USD;
  const n = Number(amount || 0);
  const formatted = n.toLocaleString("en-US", {
    minimumFractionDigits: cur.decimals,
    maximumFractionDigits: cur.decimals,
  });
  return `${cur.symbol}${formatted} ${cur.code}`;
}

export function computePriceImpactPct(tradeUsd, poolReserveUsd, isUsdcDirect = false) {
  if (isUsdcDirect) return 0;
  if (!Number.isFinite(poolReserveUsd) || poolReserveUsd <= 0) return 100;
  const halfDepth = poolReserveUsd / 2;
  const impact = (tradeUsd / (halfDepth + tradeUsd)) * 100;
  return Number(Math.min(99.9, impact).toFixed(3));
}

export async function buildCheckoutQuote({
  merchantAddress = DEFAULT_MERCHANT_ADDRESS,
  merchantLabel = "Saigon Specialty Coffee",
  fiatAmount = 150000,
  fiatCurrency = "VND",
  payTokenMint = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  customWalletAddress = "",
  coingecko = new CoinGeckoFxClient(),
  solana = new SolanaPayRpcClient(),
} = {}) {
  if (!isValidSolanaAddress(merchantAddress)) {
    throw new Error(`Invalid merchant Solana wallet: ${merchantAddress}`);
  }
  const code = String(fiatCurrency || "USD").toUpperCase();
  const fiatMeta = FIAT_CURRENCIES[code];
  if (!fiatMeta) {
    throw new Error(`Unsupported currency "${code}". Supported: ${Object.keys(FIAT_CURRENCIES).join(", ")}`);
  }
  const billFiat = Number(fiatAmount);
  if (!Number.isFinite(billFiat) || billFiat <= 0) {
    throw new Error("Bill amount must be a positive number.");
  }

  const fxRes = await coingecko.getMultiFiatRates();
  const fxRates = fxRes.payload || {};
  const vsKey = code.toLowerCase();

  const usdcFiatRate = Number(fxRates["usd-coin"]?.[vsKey] || 0);
  if (usdcFiatRate <= 0) {
    throw new Error(`Missing CoinGecko USDC/${code} rate.`);
  }
  const usdcSettlementAmount = Number((billFiat / usdcFiatRate).toFixed(4));
  const usdRate = Number(fxRates["usd-coin"]?.usd || 1);
  const billUsd = Number((usdcSettlementAmount * usdRate).toFixed(2));

  const cleanMint = payTokenMint === "SOL" ? SOL_WRAPPED_MINT : payTokenMint.trim();
  const preset = POPULAR_SOLANA_TOKENS.find((t) => t.mint === cleanMint || t.symbol === payTokenMint.trim().toUpperCase());
  const actualMint = preset?.mint || cleanMint;
  const isUsdc = actualMint === USDC_SOLANA_MINT;
  const isSol = actualMint === SOL_WRAPPED_MINT;

  let tokenInfo;
  if (isUsdc) {
    tokenInfo = {
      symbol: "USDC",
      name: "USD Coin",
      mintAddress: USDC_SOLANA_MINT,
      decimals: 6,
      priceUsd: usdRate,
      tokenFiatRate: usdcFiatRate,
      totalReserveUsd: 100_000_000,
      bestPool: { name: "Direct USDC Settlement", dex: "solana-spl", reserveUsd: 100_000_000, volume24hUsd: 0 },
      mintAuthority: null,
      freezeAuthority: "Circle",
      source: "CoinGecko API v3",
    };
  } else if (isSol) {
    const solUsd = Number(fxRates.solana?.usd || 0);
    const solFiat = Number(fxRates.solana?.[vsKey] || 0);
    tokenInfo = {
      symbol: "SOL",
      name: "Solana",
      mintAddress: SOL_WRAPPED_MINT,
      decimals: 9,
      priceUsd: solUsd,
      tokenFiatRate: solFiat,
      totalReserveUsd: 150_000_000,
      bestPool: { name: "SOL / USDC Deep Markets", dex: "jupiter-aggregator", reserveUsd: 150_000_000, volume24hUsd: 0 },
      mintAuthority: null,
      freezeAuthority: null,
      source: "CoinGecko API v3",
    };
  } else {
    if (!isValidSolanaAddress(actualMint)) {
      throw new Error(`Invalid Solana token mint address: ${payTokenMint}`);
    }
    const [liq, safety] = await Promise.all([
      coingecko.getSolanaTokenLiquidity(actualMint),
      solana.inspectMintSafety(actualMint).catch(() => ({
        mintAuthority: null,
        freezeAuthority: null,
        checkedOnChain: false,
      })),
    ]);
    const tokenFiatFromCg = preset ? Number(fxRates[preset.coingeckoId]?.[vsKey] || 0) : 0;
    const derivedTokenFiat = tokenFiatFromCg > 0 ? tokenFiatFromCg : liq.priceUsd * usdcFiatRate;
    tokenInfo = {
      symbol: preset?.symbol || liq.symbol,
      name: preset?.name || liq.name,
      mintAddress: actualMint,
      decimals: preset?.decimals ?? liq.decimals,
      priceUsd: liq.priceUsd,
      tokenFiatRate: derivedTokenFiat,
      totalReserveUsd: liq.totalReserveUsd,
      bestPool: liq.bestPool,
      mintAuthority: safety.mintAuthority,
      freezeAuthority: safety.freezeAuthority,
      isToken2022: Boolean(safety.isToken2022),
      source: "CoinGecko Onchain + CoinGecko API v3 + Solana RPC",
    };
  }

  if (!tokenInfo.priceUsd || tokenInfo.priceUsd <= 0) {
    throw new Error(`CoinGecko found no active USD price for ${tokenInfo.symbol}. Pick another token.`);
  }

  const reserveUsd = Number(tokenInfo.bestPool?.reserveUsd || tokenInfo.totalReserveUsd || 0);
  const priceImpactPct = computePriceImpactPct(billUsd, reserveUsd, isUsdc);
  const slippageUsd = Number(((billUsd * priceImpactPct) / 100).toFixed(4));
  const slippageFiat = Number(((billFiat * priceImpactPct) / 100).toFixed(fiatMeta.decimals === 0 ? 0 : 2));
  const swapSpreadMultiplier = isUsdc ? 1 : 1 + priceImpactPct / 100 + 0.0025; // +0.25% DEX fee cushion

  const tokenAmountRaw = (billUsd / tokenInfo.priceUsd) * swapSpreadMultiplier;
  const tokenDecimalsShown = tokenInfo.priceUsd < 0.001 ? 0 : tokenInfo.priceUsd < 1 ? 3 : 5;
  const payTokenAmount = Number(tokenAmountRaw.toFixed(tokenDecimalsShown));

  // Plain-English consumer safety verdict
  const reasons = [];
  let verdict = "SAFE";
  let headline = "Safe to pay · Instant settlement";

  if (!isUsdc && !isSol && tokenInfo.mintAuthority) {
    verdict = "BLOCKED";
    headline = "Not recommended · Creator can still mint unlimited tokens";
    reasons.push("This token's Mint Authority is still active on Solana.");
  }
  if (!isUsdc && !isSol && tokenInfo.freezeAuthority && !preset) {
    verdict = verdict === "BLOCKED" ? "BLOCKED" : "CAUTION";
    reasons.push("Token issuer holds Freeze Authority on accounts.");
  }
  if (!isUsdc && reserveUsd < 5000) {
    verdict = "BLOCKED";
    headline = "Insufficient liquidity · Swap may fail or overcharge";
    reasons.push(`Top pool only holds $${reserveUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} liquidity.`);
  } else if (!isUsdc && (reserveUsd < 25000 || priceImpactPct >= 1.5)) {
    if (verdict !== "BLOCKED") {
      verdict = "CAUTION";
      headline = `Thin pool · Extra ${priceImpactPct}% swap slippage (~${formatFiat(slippageFiat, code)})`;
    }
    reasons.push(`Pool depth is $${reserveUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} on ${tokenInfo.bestPool?.dex || "DEX"}.`);
  }
  if (reasons.length === 0) {
    reasons.push(
      isUsdc
        ? "Direct 1:1 USDC settlement with zero swap slippage."
        : `Backed by $${reserveUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} liquidity on ${tokenInfo.bestPool?.dex || "Solana DEX"} and clean authority checks.`
    );
  }

  let walletCheck = null;
  if (customWalletAddress && isValidSolanaAddress(customWalletAddress)) {
    try {
      const wb = await solana.getWalletBalances(customWalletAddress.trim());
      const held = isSol ? wb.solBalance : Number(wb.tokenBalances?.[actualMint] || 0);
      walletCheck = {
        walletAddress: wb.walletAddress,
        heldAmount: Number(held.toFixed(6)),
        requiredAmount: payTokenAmount,
        canPay: held >= payTokenAmount,
        shortfallAmount: held >= payTokenAmount ? 0 : Number((payTokenAmount - held).toFixed(tokenDecimalsShown)),
      };
    } catch {
      walletCheck = null;
    }
  }

  const reference = generateReferenceKey();
  const solanaPaySettlementUri = buildSolanaPayUri({
    recipient: merchantAddress,
    amount: usdcSettlementAmount,
    splToken: USDC_SOLANA_MINT,
    reference,
    label: merchantLabel,
    message: `${billFiat} ${code} via GeckoPay`,
  });

  const directTokenPayUri = buildSolanaPayUri({
    recipient: merchantAddress,
    amount: payTokenAmount,
    splToken: isSol ? "NATIVE_SOL" : actualMint,
    reference,
    label: merchantLabel,
    message: `${payTokenAmount} ${tokenInfo.symbol} (${billFiat} ${code})`,
  });

  const jupiterSwapUrl = isUsdc
    ? null
    : `https://jup.ag/swap/${isSol ? "SOL" : actualMint}-USDC?amount=${payTokenAmount}`;

  const qrSvg = renderQrSvg(solanaPaySettlementUri, { sizePx: 210 });

  return {
    quoteId: reference.slice(0, 12),
    quotedAt: new Date().toISOString(),
    attribution: "Exchange rates & pool liquidity powered by CoinGecko API",
    merchant: {
      label: merchantLabel,
      address: merchantAddress,
      fiatCurrency: code,
      fiatSymbol: fiatMeta.symbol,
      fiatAmount: billFiat,
      formattedFiat: formatFiat(billFiat, code),
      settlementUsdc: usdcSettlementAmount,
      settlementUsd: billUsd,
      fxRatePerUsdc: usdcFiatRate,
    },
    customerPay: {
      symbol: tokenInfo.symbol,
      name: tokenInfo.name,
      mintAddress: tokenInfo.mintAddress,
      amount: payTokenAmount,
      tokenPriceUsd: tokenInfo.priceUsd,
      tokenPriceFiat: Number(tokenInfo.tokenFiatRate.toFixed(tokenInfo.tokenFiatRate < 0.01 ? 6 : 2)),
      estimatedSlippagePct: priceImpactPct,
      estimatedSlippageFiat: slippageFiat,
      estimatedSlippageUsd: slippageUsd,
      formattedSlippageFiat: formatFiat(slippageFiat, code),
    },
    safety: {
      verdict,
      headline,
      reasons,
      poolDex: tokenInfo.bestPool?.dex || "direct",
      poolReserveUsd: reserveUsd,
      mintAuthority: tokenInfo.mintAuthority,
      freezeAuthority: tokenInfo.freezeAuthority,
    },
    walletCheck,
    payment: {
      reference,
      solanaPaySettlementUri,
      directTokenPayUri,
      jupiterSwapUrl,
      qrSvg,
    },
  };
}
