import dns from "node:dns";
import http from "node:http";
import https from "node:https";

dns.setDefaultResultOrder("ipv4first");

const COINGECKO_V3 = "https://api.coingecko.com/api/v3";
const COINGECKO_PRO = "https://pro-api.coingecko.com/api/v3";
const GECKOTERMINAL_V2 = "https://api.geckoterminal.com/api/v2";

export const FIAT_CURRENCIES = {
  VND: { code: "VND", name: "Vietnamese Dong", symbol: "₫", decimals: 0, sampleAmount: 150000, store: "Saigon Specialty Coffee" },
  USD: { code: "USD", name: "US Dollar", symbol: "$", decimals: 2, sampleAmount: 18.5, store: "Harbor Bagel Co." },
  EUR: { code: "EUR", name: "Euro", symbol: "€", decimals: 2, sampleAmount: 22.0, store: "Lisbon Roastery" },
  GBP: { code: "GBP", name: "British Pound", symbol: "£", decimals: 2, sampleAmount: 24.0, store: "Camden Bookshop" },
  MYR: { code: "MYR", name: "Malaysian Ringgit", symbol: "RM", decimals: 2, sampleAmount: 42.0, store: "KL Kopitiam" },
  PHP: { code: "PHP", name: "Philippine Peso", symbol: "₱", decimals: 2, sampleAmount: 850, store: "Manila Coworking" },
  NGN: { code: "NGN", name: "Nigerian Naira", symbol: "₦", decimals: 0, sampleAmount: 25000, store: "Lagos Design Studio" },
  SGD: { code: "SGD", name: "Singapore Dollar", symbol: "S$", decimals: 2, sampleAmount: 16.0, store: "Tiong Bahru Bakery" },
  JPY: { code: "JPY", name: "Japanese Yen", symbol: "¥", decimals: 0, sampleAmount: 2400, store: "Shibuya Matcha Bar" },
  CAD: { code: "CAD", name: "Canadian Dollar", symbol: "CA$", decimals: 2, sampleAmount: 28.0, store: "Vancouver Bike Repair" },
  AUD: { code: "AUD", name: "Australian Dollar", symbol: "A$", decimals: 2, sampleAmount: 26.0, store: "Melbourne Espresso" },
};

export const POPULAR_SOLANA_TOKENS = [
  {
    symbol: "USDC",
    name: "USD Coin",
    coingeckoId: "usd-coin",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    decimals: 6,
    isNative: false,
    isStable: true,
    trustedReserveUsd: 100_000_000,
  },
  {
    symbol: "SOL",
    name: "Solana",
    coingeckoId: "solana",
    mint: "So11111111111111111111111111111111111111112",
    decimals: 9,
    isNative: true,
    isStable: false,
    trustedReserveUsd: 150_000_000,
  },
  {
    symbol: "JUP",
    name: "Jupiter",
    coingeckoId: "jupiter-exchange-solana",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    decimals: 6,
    isNative: false,
    isStable: false,
  },
  {
    symbol: "BONK",
    name: "Bonk",
    coingeckoId: "bonk",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    decimals: 5,
    isNative: false,
    isStable: false,
  },
  {
    symbol: "WIF",
    name: "dogwifhat",
    coingeckoId: "dogwifcoin",
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    decimals: 6,
    isNative: false,
    isStable: false,
  },
];

export function ipv4HttpsFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const transport = parsed.protocol === "http:" ? http : https;
    const req = transport.request(
      parsed,
      {
        method: options.method || "GET",
        headers: options.headers || {},
        family: 4,
        timeout: 18_000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const bodyStr = Buffer.concat(chunks).toString("utf8");
          const status = res.statusCode || 500;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: { get: (k) => res.headers?.[String(k).toLowerCase()] ?? null },
            text: async () => bodyStr,
            json: async () => JSON.parse(bodyStr),
          });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error(`Timeout contacting ${url}`)));
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function fetchWithBackoff(fetchImpl, url, options, retries = 2) {
  let lastErr;
  const isDefaultLive = fetchImpl === ipv4HttpsFetch || fetchImpl === globalThis.fetch;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, options);
      if ((res.status === 429 || res.status >= 502) && attempt < retries) {
        const ra = Number(res.headers?.get?.("retry-after") || 0);
        const waitMs = ra > 0 ? Math.min(18_000, ra * 1000) : 3000 * (attempt + 1);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isDefaultLive) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export class CoinGeckoFxClient {
  constructor({
    fetchImpl = ipv4HttpsFetch,
    apiKey = process.env.COINGECKO_API_KEY || "",
    usePro = process.env.COINGECKO_PRO === "1",
    cacheTtlMs = 60_000,
  } = {}) {
    this.fetchImpl = fetchImpl;
    this.apiKey = apiKey;
    this.usePro = usePro;
    this.cacheTtlMs = cacheTtlMs;
    this.cache = new Map();
  }

  _cgHeaders() {
    if (!this.apiKey) return {};
    return this.usePro
      ? { "x-cg-pro-api-key": this.apiKey }
      : { "x-cg-demo-api-key": this.apiKey };
  }

  async _getJson(url, headers = {}) {
    const now = Date.now();
    const cached = this.cache.get(url);
    if (cached && now - cached.ts < this.cacheTtlMs) {
      return cached.data;
    }
    const res = await fetchWithBackoff(this.fetchImpl, url, {
      headers: { Accept: "application/json", "User-Agent": "GeckoPay/1.0", ...headers },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`CoinGecko HTTP ${res.status} (${url}): ${body.slice(0, 160)}`);
    }
    const data = await res.json();
    this.cache.set(url, { ts: now, data });
    return data;
  }

  async getMultiFiatRates() {
    const ids = POPULAR_SOLANA_TOKENS.map((t) => t.coingeckoId).join(",");
    const vs = Object.keys(FIAT_CURRENCIES).map((c) => c.toLowerCase()).join(",");
    const base = this.usePro ? COINGECKO_PRO : COINGECKO_V3;
    const url = `${base}/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=${encodeURIComponent(vs)}`;
    const payload = await this._getJson(url, this._cgHeaders());
    return { sourceUrl: url, payload };
  }

  async getSolanaTokenLiquidity(mintAddress) {
    const url = `${GECKOTERMINAL_V2}/networks/solana/tokens/${encodeURIComponent(mintAddress)}?include=top_pools`;
    const payload = await this._getJson(url);
    const attrs = payload?.data?.attributes || {};
    const included = payload?.included || [];
    const pools = included
      .filter((x) => x.type === "pool")
      .map((p) => {
        const a = p.attributes || {};
        return {
          poolAddress: a.address || "",
          name: a.name || "Pool",
          dex: p.relationships?.dex?.data?.id || "solana-dex",
          reserveUsd: Number(a.reserve_in_usd || 0),
          volume24hUsd: Number(a.volume_usd?.h24 || 0),
          priceChange24h: Number(a.price_change_percentage?.h24 || 0),
          buys1h: Number(a.transactions?.h1?.buys || 0),
          sells1h: Number(a.transactions?.h1?.sells || 0),
          poolCreatedAt: a.pool_created_at || null,
        };
      })
      .sort((a, b) => b.reserveUsd - a.reserveUsd);

    const bestPool = pools[0] || null;
    const totalReserveUsd =
      Number(attrs.total_reserve_in_usd || 0) ||
      pools.reduce((sum, p) => sum + p.reserveUsd, 0);

    return {
      sourceUrl: url,
      mintAddress,
      symbol: attrs.symbol || "TOKEN",
      name: attrs.name || attrs.symbol || "Solana Token",
      decimals: Number(attrs.decimals ?? 6),
      priceUsd: Number(attrs.price_usd || 0),
      fdvUsd: Number(attrs.fdv_usd || 0),
      totalReserveUsd,
      volume24hUsd: Number(attrs.volume_usd?.h24 || bestPool?.volume24hUsd || 0),
      bestPool,
      poolCount: pools.length,
    };
  }

  async getTrendingSolanaTokens() {
    const url = `${GECKOTERMINAL_V2}/networks/solana/trending_pools?include=base_token,dex&page=1`;
    const payload = await this._getJson(url);
    const tokenMap = new Map((payload?.included || []).map((i) => [i.id, i.attributes || {}]));
    const seen = new Set();
    const tokens = [];

    for (const pool of payload?.data || []) {
      const baseId = pool?.relationships?.base_token?.data?.id || "";
      const baseAttrs = tokenMap.get(baseId) || {};
      const mint = baseAttrs.address || (baseId.startsWith("solana_") ? baseId.slice(7) : "");
      if (!mint || seen.has(mint)) continue;
      seen.add(mint);
      const pa = pool.attributes || {};
      tokens.push({
        mint,
        symbol: baseAttrs.symbol || (pa.name ? pa.name.split(" / ")[0] : "TOKEN"),
        name: baseAttrs.name || baseAttrs.symbol || "Solana Token",
        priceUsd: Number(pa.base_token_price_usd || 0),
        reserveUsd: Number(pa.reserve_in_usd || 0),
        volume24hUsd: Number(pa.volume_usd?.h24 || 0),
        dex: pool?.relationships?.dex?.data?.id || "dex",
      });
      if (tokens.length >= 6) break;
    }

    return { sourceUrl: url, tokens };
  }
}
