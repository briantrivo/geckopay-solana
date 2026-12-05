import test from "node:test";
import assert from "node:assert/strict";
import { CoinGeckoFxClient, FIAT_CURRENCIES } from "../src/coingeckoFx.mjs";
import {
  SOL_WRAPPED_MINT,
  SolanaPayRpcClient,
  USDC_SOLANA_MINT,
  buildSolanaPayUri,
  generateReferenceKey,
  isValidSolanaAddress,
} from "../src/solanaPay.mjs";
import { encodeQrMatrix, renderQrSvg } from "../src/qrSvg.mjs";
import { buildCheckoutQuote, computePriceImpactPct, formatFiat } from "../src/quoteEngine.mjs";
import { buildActionsJson, buildPayActionGet, buildPayActionPost } from "../src/actionsBlink.mjs";
import { createGeckoPayApp } from "../src/server.mjs";

const GOOD_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const THIN_MINT = "MintThinPoo111111111111111111111111111111111";
const RUG_MINT = "MintActive1111111111111111111111111111111111";
const VALID_WALLET = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

function makeMockFetch({ refPaid = false } = {}) {
  return async (url, opts = {}) => {
    const u = String(url);
    if (u.includes("api.coingecko.com/api/v3/simple/price")) {
      return new Response(
        JSON.stringify({
          "usd-coin": { usd: 1.0, vnd: 26080, eur: 0.92, gbp: 0.77, php: 64.0, myr: 4.19, ngn: 1357, sgd: 1.3, jpy: 160.6, cad: 1.42, aud: 1.52 },
          solana: { usd: 57.26, vnd: 1493956, gbp: 44.08 },
          "jupiter-exchange-solana": { usd: 0.19, vnd: 4955 },
          bonk: { usd: 0.0000018, php: 0.000115 },
          dogwifcoin: { usd: 0.12 },
        }),
        { status: 200 }
      );
    }

    if (u.includes("geckoterminal.com") && u.includes("trending_pools")) {
      return new Response(
        JSON.stringify({
          data: [
            {
              attributes: { address: "Pool1", name: "THIN / SOL", base_token_price_usd: "0.05", reserve_in_usd: "12000", volume_usd: { h24: "48000" } },
              relationships: { base_token: { data: { id: `solana_${THIN_MINT}` } }, dex: { data: { id: "pumpswap" } } },
            },
          ],
          included: [{ id: `solana_${THIN_MINT}`, attributes: { address: THIN_MINT, symbol: "THIN", name: "Thin Token" } }],
        }),
        { status: 200 }
      );
    }

    if (u.includes("geckoterminal.com") && u.includes(`/tokens/${GOOD_MINT}`)) {
      return new Response(
        JSON.stringify({
          data: { attributes: { symbol: "JUP", name: "Jupiter", price_usd: "0.19", total_reserve_in_usd: "3050000" } },
          included: [{ type: "pool", attributes: { address: "JupPool1", reserve_in_usd: "1230000", volume_usd: { h24: "4310000" } }, relationships: { dex: { data: { id: "meteora" } } } }],
        }),
        { status: 200 }
      );
    }

    if (u.includes("geckoterminal.com") && u.includes(`/tokens/${THIN_MINT}`)) {
      return new Response(
        JSON.stringify({
          data: { attributes: { symbol: "THIN", name: "Thin Token", price_usd: "0.50", total_reserve_in_usd: "11000" } },
          included: [{ type: "pool", attributes: { address: "ThinPool", reserve_in_usd: "9000", volume_usd: { h24: "20000" } }, relationships: { dex: { data: { id: "pumpswap" } } } }],
        }),
        { status: 200 }
      );
    }

    if (u.includes("geckoterminal.com") && u.includes(`/tokens/${RUG_MINT}`)) {
      return new Response(
        JSON.stringify({
          data: { attributes: { symbol: "RUG", name: "Active Mint Token", price_usd: "0.10", total_reserve_in_usd: "3200" } },
          included: [{ type: "pool", attributes: { address: "RugPool", reserve_in_usd: "3200", volume_usd: { h24: "1200" } }, relationships: { dex: { data: { id: "raydium" } } } }],
        }),
        { status: 200 }
      );
    }

    if (u.includes("mainnet-beta.solana.com")) {
      const body = JSON.parse(opts.body);
      if (body.method === "getAccountInfo") {
        const mint = body.params[0];
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: {
                owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
                data: {
                  parsed: {
                    info: {
                      decimals: 6,
                      mintAuthority: mint === RUG_MINT ? "EvilAuth1111111111111111111111111111111111" : null,
                      freezeAuthority: null,
                    },
                  },
                },
              },
            },
          }),
          { status: 200 }
        );
      }
      if (body.method === "getBalance") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: 2_500_000_000 } }), { status: 200 });
      }
      if (body.method === "getTokenAccountsByOwner") {
        const isSpl = body.params[1]?.programId === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: isSpl
                ? [{ account: { data: { parsed: { info: { mint: GOOD_MINT, tokenAmount: { uiAmount: 500 } } } } } }]
                : [],
            },
          }),
          { status: 200 }
        );
      }
      if (body.method === "getSignaturesForAddress") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: refPaid ? [{ signature: "5SigPaid111111111111111111111111111111", err: null, confirmationStatus: "finalized" }] : [],
          }),
          { status: 200 }
        );
      }
    }
    return new Response("Not Found", { status: 404 });
  };
}

test("1. Supports all 11 merchant fiat currencies with proper formatting", () => {
  assert.equal(Object.keys(FIAT_CURRENCIES).length, 11);
  assert.equal(formatFiat(150000, "VND"), "₫150,000 VND");
  assert.equal(formatFiat(24, "GBP"), "£24.00 GBP");
});

test("2. Converts 150,000 VND to USDC settlement & JUP payment with SAFE verdict", async () => {
  const fetchImpl = makeMockFetch();
  const quote = await buildCheckoutQuote({
    fiatAmount: 150000,
    fiatCurrency: "VND",
    payTokenMint: "JUP",
    coingecko: new CoinGeckoFxClient({ fetchImpl }),
    solana: new SolanaPayRpcClient({ fetchImpl }),
  });
  assert.equal(quote.merchant.settlementUsdc, 5.7515);
  assert.equal(quote.customerPay.symbol, "JUP");
  assert.ok(quote.customerPay.amount > 30 && quote.customerPay.amount < 32);
  assert.equal(quote.safety.verdict, "SAFE");
  assert.ok(quote.customerPay.estimatedSlippagePct < 0.01);
});

test("3. Computes constant-product AMM price impact accurately & flags CAUTION on thin pools", async () => {
  assert.equal(computePriceImpactPct(100, 100_000_000, true), 0);
  assert.ok(computePriceImpactPct(150, 9000, false) > 3);

  const fetchImpl = makeMockFetch();
  const quote = await buildCheckoutQuote({
    fiatAmount: 150,
    fiatCurrency: "USD",
    payTokenMint: THIN_MINT,
    coingecko: new CoinGeckoFxClient({ fetchImpl }),
    solana: new SolanaPayRpcClient({ fetchImpl }),
  });
  assert.equal(quote.safety.verdict, "CAUTION");
  assert.ok(quote.customerPay.estimatedSlippagePct >= 3);
});

test("4. Flags BLOCKED when mint authority is active and liquidity is < $5K", async () => {
  const fetchImpl = makeMockFetch();
  const quote = await buildCheckoutQuote({
    fiatAmount: 50,
    fiatCurrency: "USD",
    payTokenMint: RUG_MINT,
    coingecko: new CoinGeckoFxClient({ fetchImpl }),
    solana: new SolanaPayRpcClient({ fetchImpl }),
  });
  assert.equal(quote.safety.verdict, "BLOCKED");
  assert.match(quote.safety.headline, /mint unlimited|Insufficient liquidity/);
});

test("5. Direct USDC payment incurs 0% slippage and omits Jupiter swap link", async () => {
  const fetchImpl = makeMockFetch();
  const quote = await buildCheckoutQuote({
    fiatAmount: 24,
    fiatCurrency: "GBP",
    payTokenMint: "USDC",
    coingecko: new CoinGeckoFxClient({ fetchImpl }),
    solana: new SolanaPayRpcClient({ fetchImpl }),
  });
  assert.equal(quote.customerPay.estimatedSlippagePct, 0);
  assert.equal(quote.payment.jupiterSwapUrl, null);
  assert.equal(quote.safety.verdict, "SAFE");
});

test("6. Generates valid 32-byte Base58 Solana Pay reference keys and compliant Solana Pay URI", () => {
  const ref = generateReferenceKey();
  assert.equal(isValidSolanaAddress(ref), true);
  const uri = buildSolanaPayUri({
    recipient: VALID_WALLET,
    amount: 5.75,
    splToken: USDC_SOLANA_MINT,
    reference: ref,
    label: "Saigon Coffee",
  });
  assert.ok(uri.startsWith(`solana:${VALID_WALLET}?`));
  assert.ok(uri.includes("amount=5.75"));
  assert.ok(uri.includes(`spl-token=${USDC_SOLANA_MINT}`));
  assert.ok(uri.includes(`reference=${ref}`));
});

test("7. Pure-JS QR encoder builds valid ISO/IEC 18004 matrix with 7x7 finders and crisp SVG", () => {
  const uri = buildSolanaPayUri({ recipient: VALID_WALLET, amount: 5.75, reference: generateReferenceKey() });
  const { version, size, matrix } = encodeQrMatrix(uri);
  assert.ok(version >= 4 && version <= 10);
  assert.equal(size, version * 4 + 17);
  // Top-left 7x7 finder outer border must be dark (1)
  for (let i = 0; i < 7; i++) {
    assert.equal(matrix[0][i], 1);
    assert.equal(matrix[6][i], 1);
  }
  const svg = renderQrSvg(uri);
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.includes('aria-label="Solana Pay QR Code"'));
});

test("8. Checks customer wallet SPL balance affordability (canPay true vs shortfall)", async () => {
  const fetchImpl = makeMockFetch();
  const canQuote = await buildCheckoutQuote({
    fiatAmount: 150000,
    fiatCurrency: "VND",
    payTokenMint: "JUP",
    customWalletAddress: VALID_WALLET,
    coingecko: new CoinGeckoFxClient({ fetchImpl }),
    solana: new SolanaPayRpcClient({ fetchImpl }),
  });
  assert.equal(canQuote.walletCheck.heldAmount, 500);
  assert.equal(canQuote.walletCheck.canPay, true);
  assert.equal(canQuote.walletCheck.shortfallAmount, 0);

  const shortQuote = await buildCheckoutQuote({
    fiatAmount: 2000,
    fiatCurrency: "USD",
    payTokenMint: "JUP",
    customWalletAddress: VALID_WALLET,
    coingecko: new CoinGeckoFxClient({ fetchImpl }),
    solana: new SolanaPayRpcClient({ fetchImpl }),
  });
  assert.equal(shortQuote.walletCheck.canPay, false);
  assert.ok(shortQuote.walletCheck.shortfallAmount > 10000);
});

test("9. Verifies payment reference status via Solana getSignaturesForAddress", async () => {
  const ref = generateReferenceKey();
  const pendingRpc = new SolanaPayRpcClient({ fetchImpl: makeMockFetch({ refPaid: false }) });
  const p = await pendingRpc.checkPaymentReference(ref);
  assert.equal(p.paid, false);

  const paidRpc = new SolanaPayRpcClient({ fetchImpl: makeMockFetch({ refPaid: true }) });
  const ok = await paidRpc.checkPaymentReference(ref);
  assert.equal(ok.paid, true);
  assert.match(ok.signature, /^5SigPaid/);
});

test("10. Generates valid Solana Actions / Blinks v2.2 manifests (/actions.json & /api/actions/pay)", () => {
  const aj = buildActionsJson();
  assert.equal(aj.rules[0].pathPattern, "/pay/**");
  const getAct = buildPayActionGet({ amount: 150000, currency: "VND", label: "Saigon Coffee" });
  assert.equal(getAct.type, "action");
  assert.equal(getAct.links.actions.length, 3);
  const postAct = buildPayActionPost({ amount: 150000, currency: "VND", token: "USDC", usdcSettlementAmount: 5.75 });
  assert.equal(postAct.type, "post");
  assert.ok(postAct.payUri.startsWith("solana:"));
});

test("11. Rejects unsupported fiat currencies, non-positive bills, and invalid Solana addresses", async () => {
  const fetchImpl = makeMockFetch();
  const cg = new CoinGeckoFxClient({ fetchImpl });
  const sol = new SolanaPayRpcClient({ fetchImpl });
  await assert.rejects(() => buildCheckoutQuote({ fiatCurrency: "ZZZ", coingecko: cg, solana: sol }), /Unsupported currency/);
  await assert.rejects(() => buildCheckoutQuote({ fiatAmount: -5, coingecko: cg, solana: sol }), /positive/);
  await assert.rejects(() => buildCheckoutQuote({ merchantAddress: "bad", coingecko: cg, solana: sol }), /Invalid merchant/);
});

test("12. CoinGeckoFxClient sends x-cg-demo-api-key or x-cg-pro-api-key when configured", async () => {
  let seen = null;
  const spy = async (_u, opts) => {
    seen = opts.headers;
    return new Response(JSON.stringify({ "usd-coin": { usd: 1 } }), { status: 200 });
  };
  const cgDemo = new CoinGeckoFxClient({ fetchImpl: spy, apiKey: "CG-DEMO-123" });
  await cgDemo.getMultiFiatRates();
  assert.equal(seen["x-cg-demo-api-key"], "CG-DEMO-123");

  const cgPro = new CoinGeckoFxClient({ fetchImpl: spy, apiKey: "CG-PRO-999", usePro: true });
  await cgPro.getMultiFiatRates();
  assert.equal(seen["x-cg-pro-api-key"], "CG-PRO-999");
});

test("13. Trending tokens loader deduplicates and returns clean pool cards", async () => {
  const cg = new CoinGeckoFxClient({ fetchImpl: makeMockFetch() });
  const tr = await cg.getTrendingSolanaTokens();
  assert.equal(tr.tokens.length, 1);
  assert.equal(tr.tokens[0].symbol, "THIN");
});

test("14. HTTP server serves UI, QR script, /api/fx, /api/quote & Blinks with Solana Action headers", async () => {
  const { server } = createGeckoPayApp({ fetchImpl: makeMockFetch() });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get("x-action-version"), "2.2");

    const qrRes = await fetch(`${base}/qr-browser.js`);
    assert.equal(qrRes.status, 200);

    const qRes = await fetch(`${base}/api/quote?amount=150000&currency=VND&token=JUP`).then((r) => r.json());
    assert.equal(qRes.customerPay.symbol, "JUP");
    assert.equal(qRes.safety.verdict, "SAFE");

    const bRes = await fetch(`${base}/actions.json`).then((r) => r.json());
    assert.ok(Array.isArray(bRes.rules));
  } finally {
    await new Promise((r) => server.close(r));
  }
});
