import http from "node:http";
import dns from "node:dns";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

dns.setDefaultResultOrder("ipv4first");

import { CoinGeckoFxClient, FIAT_CURRENCIES, POPULAR_SOLANA_TOKENS } from "./coingeckoFx.mjs";
import { SolanaPayRpcClient } from "./solanaPay.mjs";
import { DEFAULT_MERCHANT_ADDRESS, buildCheckoutQuote } from "./quoteEngine.mjs";
import { buildActionsJson, buildPayActionGet, buildPayActionPost } from "./actionsBlink.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..", "web");

const COMMON_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept-Encoding",
  "X-Action-Version": "2.2",
  "X-Blockchain-Ids": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

function sendJson(res, status, data) {
  res.writeHead(status, { ...COMMON_HEADERS, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data, null, 2));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function createGeckoPayApp({
  fetchImpl = undefined,
  baseUrl = "http://127.0.0.1:8798",
  apiKey = process.env.COINGECKO_API_KEY || "",
  solanaRpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
} = {}) {
  const coingecko = new CoinGeckoFxClient({ ...(fetchImpl ? { fetchImpl } : {}), apiKey });
  const solana = new SolanaPayRpcClient({ ...(fetchImpl ? { fetchImpl } : {}), rpcUrl: solanaRpcUrl });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      const p = url.pathname;

      if (req.method === "OPTIONS") {
        res.writeHead(204, COMMON_HEADERS);
        return res.end();
      }

      if (req.method === "GET" && p === "/api/health") {
        return sendJson(res, 200, {
          ok: true,
          service: "geckopay-consumer-solana",
          attribution: "Data powered by CoinGecko API",
          currencies: Object.keys(FIAT_CURRENCIES).length,
          popularTokens: POPULAR_SOLANA_TOKENS.map((t) => t.symbol),
        });
      }

      if (req.method === "GET" && p === "/api/fx") {
        const fx = await coingecko.getMultiFiatRates();
        return sendJson(res, 200, {
          attribution: "Rates powered by CoinGecko API",
          currencies: FIAT_CURRENCIES,
          tokens: POPULAR_SOLANA_TOKENS,
          rates: fx.payload,
        });
      }

      if (req.method === "GET" && p === "/api/trending") {
        const trending = await coingecko.getTrendingSolanaTokens();
        return sendJson(res, 200, {
          attribution: "Pool data powered by CoinGecko Onchain",
          tokens: trending.tokens,
        });
      }

      if (req.method === "GET" && p === "/api/quote") {
        const quote = await buildCheckoutQuote({
          merchantAddress: url.searchParams.get("merchant") || DEFAULT_MERCHANT_ADDRESS,
          merchantLabel: url.searchParams.get("label") || "Saigon Specialty Coffee",
          fiatAmount: Number(url.searchParams.get("amount") || 150000),
          fiatCurrency: url.searchParams.get("currency") || "VND",
          payTokenMint: url.searchParams.get("token") || "JUP",
          customWalletAddress: url.searchParams.get("wallet") || "",
          coingecko,
          solana,
        });
        return sendJson(res, 200, quote);
      }

      if (req.method === "GET" && p.startsWith("/api/wallet/")) {
        const addr = decodeURIComponent(p.slice("/api/wallet/".length));
        const bal = await solana.getWalletBalances(addr);
        return sendJson(res, 200, bal);
      }

      if (req.method === "GET" && p.startsWith("/api/verify/")) {
        const ref = decodeURIComponent(p.slice("/api/verify/".length));
        const status = await solana.checkPaymentReference(ref);
        return sendJson(res, 200, status);
      }

      if (req.method === "GET" && p === "/actions.json") {
        return sendJson(res, 200, buildActionsJson());
      }

      if (req.method === "GET" && p === "/api/actions/pay") {
        const merchant = url.searchParams.get("merchant") || DEFAULT_MERCHANT_ADDRESS;
        const label = url.searchParams.get("label") || "Saigon Specialty Coffee";
        const amount = Number(url.searchParams.get("amount") || 150000);
        const currency = url.searchParams.get("currency") || "VND";
        const quote = await buildCheckoutQuote({ merchantAddress: merchant, merchantLabel: label, fiatAmount: amount, fiatCurrency: currency, payTokenMint: "JUP", coingecko, solana }).catch(() => null);
        return sendJson(res, 200, buildPayActionGet({ merchant, label, amount, currency, baseUrl, quote }));
      }

      if (req.method === "POST" && p === "/api/actions/pay") {
        const body = await readJsonBody(req);
        const merchant = url.searchParams.get("merchant") || DEFAULT_MERCHANT_ADDRESS;
        const amount = Number(url.searchParams.get("amount") || 150000);
        const currency = url.searchParams.get("currency") || "VND";
        const token = url.searchParams.get("token") || "USDC";
        const quote = await buildCheckoutQuote({ merchantAddress: merchant, fiatAmount: amount, fiatCurrency: currency, payTokenMint: token, coingecko, solana }).catch(() => null);
        return sendJson(
          res,
          200,
          buildPayActionPost({
            merchant,
            amount,
            currency,
            token,
            usdcSettlementAmount: quote?.merchant?.settlementUsdc ?? 5.75,
            account: body.account,
          })
        );
      }

      if (req.method === "GET" && (p === "/" || p === "/index.html")) {
        const html = fs.readFileSync(path.join(WEB_DIR, "index.html"), "utf8");
        res.writeHead(200, { ...COMMON_HEADERS, "Content-Type": "text/html; charset=utf-8" });
        return res.end(html);
      }

      if (req.method === "GET" && p === "/qr-browser.js") {
        const js = fs.readFileSync(path.join(WEB_DIR, "qr-browser.js"), "utf8");
        res.writeHead(200, { ...COMMON_HEADERS, "Content-Type": "application/javascript; charset=utf-8" });
        return res.end(js);
      }

      if (req.method === "GET" && p === "/icon.svg") {
        const svg = fs.readFileSync(path.join(WEB_DIR, "icon.svg"), "utf8");
        res.writeHead(200, { ...COMMON_HEADERS, "Content-Type": "image/svg+xml" });
        return res.end(svg);
      }

      return sendJson(res, 404, { error: `Route not found: ${req.method} ${p}` });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  });

  return { server, coingecko, solana };
}

const argvPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
const modulePath = fileURLToPath(import.meta.url);
const isMain =
  Boolean(argvPath) &&
  (process.platform === "win32" ? argvPath.toLowerCase() === modulePath.toLowerCase() : argvPath === modulePath);

if (isMain) {
  const port = Number(process.env.PORT || 8798);
  const baseUrl = process.env.BASE_URL || `http://127.0.0.1:${port}`;
  const { server } = createGeckoPayApp({ baseUrl });
  server.listen(port, "127.0.0.1", () => {
    console.log(`GeckoPay running at ${baseUrl}`);
  });
}
