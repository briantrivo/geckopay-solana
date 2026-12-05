import { DEFAULT_MERCHANT_ADDRESS, formatFiat } from "./quoteEngine.mjs";
import { buildSolanaPayUri, generateReferenceKey } from "./solanaPay.mjs";

export function buildActionsJson() {
  return {
    rules: [
      { pathPattern: "/pay/**", apiPath: "/api/actions/pay/**" },
      { pathPattern: "/", apiPath: "/api/actions/pay" },
    ],
  };
}

export function buildPayActionGet({
  merchant = DEFAULT_MERCHANT_ADDRESS,
  label = "Saigon Specialty Coffee",
  amount = 150000,
  currency = "VND",
  baseUrl = "https://briantrivo.github.io/geckopay-solana",
  quote = null,
} = {}) {
  const formattedBill = formatFiat(amount, currency);
  const usdcNeed = quote?.merchant?.settlementUsdc ?? 5.75;
  const solNeed = quote?.customerPay?.symbol === "SOL" ? quote.customerPay.amount : Number((usdcNeed / 57.26).toFixed(4));
  const jupNeed = quote?.customerPay?.symbol === "JUP" ? quote.customerPay.amount : Number((usdcNeed / 0.189).toFixed(2));

  return {
    type: "action",
    icon: `${baseUrl}/icon.svg`,
    title: `Pay ${label} — ${formattedBill}`,
    description: `Merchant settles in ${usdcNeed} USDC using live CoinGecko ${currency}/USDC FX rates. Choose any Solana token with automatic liquidity protection.`,
    label: `Pay ${formattedBill}`,
    links: {
      actions: [
        {
          label: `Pay ${usdcNeed} USDC`,
          href: `/api/actions/pay?merchant=${encodeURIComponent(merchant)}&amount=${amount}&currency=${currency}&token=USDC`,
        },
        {
          label: `Pay ~${solNeed} SOL`,
          href: `/api/actions/pay?merchant=${encodeURIComponent(merchant)}&amount=${amount}&currency=${currency}&token=SOL`,
        },
        {
          label: `Pay ~${jupNeed} JUP`,
          href: `/api/actions/pay?merchant=${encodeURIComponent(merchant)}&amount=${amount}&currency=${currency}&token=JUP`,
        },
      ],
    },
  };
}

export function buildPayActionPost({
  merchant = DEFAULT_MERCHANT_ADDRESS,
  amount = 150000,
  currency = "VND",
  token = "USDC",
  usdcSettlementAmount = 5.75,
}) {
  const reference = generateReferenceKey();
  const payUri = buildSolanaPayUri({
    recipient: merchant,
    amount: usdcSettlementAmount,
    reference,
    label: "GeckoPay Merchant",
    message: `${formatFiat(amount, currency)} via ${token}`,
  });
  return {
    type: "post",
    payUri,
    reference,
    message: `Prepared ${formatFiat(amount, currency)} checkout settling ${usdcSettlementAmount} USDC on Solana (rated via CoinGecko API).`,
  };
}
