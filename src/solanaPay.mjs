import crypto from "node:crypto";
import dns from "node:dns";
import { ipv4HttpsFetch } from "./coingeckoFx.mjs";

dns.setDefaultResultOrder("ipv4first");

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const DEFAULT_SOLANA_RPC = "https://api.mainnet-beta.solana.com";
export const USDC_SOLANA_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const SOL_WRAPPED_MINT = "So11111111111111111111111111111111111111112";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function encodeBase58(bytes) {
  if (!bytes || bytes.length === 0) return "";
  const digits = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "";
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out += "1";
  for (let i = digits.length - 1; i >= 0; i--) out += BASE58_ALPHABET[digits[i]];
  return out;
}

export function isValidSolanaAddress(addr) {
  return typeof addr === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim());
}

export function generateReferenceKey() {
  return encodeBase58(crypto.randomBytes(32));
}

export function buildSolanaPayUri({
  recipient,
  amount,
  splToken = USDC_SOLANA_MINT,
  reference,
  label = "GeckoPay Merchant",
  message = "Instant CoinGecko FX Checkout",
  memo,
}) {
  if (!isValidSolanaAddress(recipient)) {
    throw new Error(`Invalid merchant Solana address: ${recipient}`);
  }
  const params = new URLSearchParams();
  if (amount !== undefined && Number(amount) > 0) {
    params.set("amount", String(Number(Number(amount).toFixed(6))));
  }
  if (splToken && splToken !== "NATIVE_SOL" && splToken !== SOL_WRAPPED_MINT) {
    params.set("spl-token", splToken);
  }
  if (reference && isValidSolanaAddress(reference)) {
    params.set("reference", reference);
  }
  if (label) params.set("label", label);
  if (message) params.set("message", message);
  if (memo) params.set("memo", memo);
  return `solana:${recipient}?${params.toString()}`;
}

export class SolanaPayRpcClient {
  constructor({
    fetchImpl = ipv4HttpsFetch,
    rpcUrl = process.env.SOLANA_RPC_URL || DEFAULT_SOLANA_RPC,
  } = {}) {
    this.fetchImpl = fetchImpl;
    this.rpcUrl = rpcUrl;
  }

  async rpcCall(method, params = []) {
    const res = await this.fetchImpl(this.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if (!res.ok) {
      throw new Error(`Solana RPC HTTP ${res.status} on ${method}`);
    }
    const json = await res.json();
    if (json.error) {
      throw new Error(`Solana RPC ${method} error: ${json.error.message || JSON.stringify(json.error)}`);
    }
    return json.result;
  }

  async inspectMintSafety(mintAddress) {
    if (!isValidSolanaAddress(mintAddress)) {
      throw new Error(`Invalid Solana token mint: ${mintAddress}`);
    }
    if (mintAddress === USDC_SOLANA_MINT || mintAddress === SOL_WRAPPED_MINT) {
      return {
        mintAddress,
        programOwner: SPL_TOKEN_PROGRAM,
        mintAuthority: null,
        freezeAuthority: mintAddress === USDC_SOLANA_MINT ? "Circle-USDC" : null,
        isToken2022: false,
        checkedOnChain: false,
      };
    }
    const infoRes = await this.rpcCall("getAccountInfo", [mintAddress, { encoding: "jsonParsed" }]);
    const owner = infoRes?.value?.owner || SPL_TOKEN_PROGRAM;
    const parsed = infoRes?.value?.data?.parsed?.info || {};
    return {
      mintAddress,
      programOwner: owner,
      decimals: Number(parsed.decimals ?? 6),
      mintAuthority: parsed.mintAuthority || null,
      freezeAuthority: parsed.freezeAuthority || null,
      isToken2022: owner === TOKEN_2022_PROGRAM,
      checkedOnChain: true,
    };
  }

  async getWalletBalances(walletAddress) {
    if (!isValidSolanaAddress(walletAddress)) {
      throw new Error(`Invalid Solana wallet address: ${walletAddress}`);
    }
    const [bal, spl, t22] = await Promise.all([
      this.rpcCall("getBalance", [walletAddress]),
      this.rpcCall("getTokenAccountsByOwner", [
        walletAddress,
        { programId: SPL_TOKEN_PROGRAM },
        { encoding: "jsonParsed" },
      ]).catch(() => ({ value: [] })),
      this.rpcCall("getTokenAccountsByOwner", [
        walletAddress,
        { programId: TOKEN_2022_PROGRAM },
        { encoding: "jsonParsed" },
      ]).catch(() => ({ value: [] })),
    ]);

    const balances = new Map();
    balances.set("SOL", Number(bal?.value ?? 0) / 1e9);
    balances.set(SOL_WRAPPED_MINT, balances.get("SOL"));

    for (const acc of [...(spl?.value || []), ...(t22?.value || [])]) {
      const info = acc?.account?.data?.parsed?.info;
      const mint = info?.mint;
      const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
      if (mint && amt > 0) {
        balances.set(mint, (balances.get(mint) || 0) + amt);
      }
    }

    return {
      walletAddress,
      solBalance: balances.get("SOL"),
      tokenBalances: Object.fromEntries([...balances.entries()].filter(([k]) => k !== "SOL")),
    };
  }

  async checkPaymentReference(referencePubkey) {
    if (!isValidSolanaAddress(referencePubkey)) {
      throw new Error(`Invalid Solana Pay reference key: ${referencePubkey}`);
    }
    const sigs = await this.rpcCall("getSignaturesForAddress", [referencePubkey, { limit: 5 }]);
    const confirmed = (sigs || []).find((s) => !s.err);
    return {
      reference: referencePubkey,
      paid: Boolean(confirmed),
      signature: confirmed?.signature || null,
      confirmationStatus: confirmed?.confirmationStatus || "awaiting_payment",
      checkedAt: new Date().toISOString(),
    };
  }
}
