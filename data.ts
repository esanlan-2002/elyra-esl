/*
 * DATA · where your agent's information comes from.
 * This module pulls the data needed for the wallet‑performance analysis:
 *   • transaction history of an EVM address (via a public JSON‑RPC node)
 *   • historic USD price of each token involved (CoinGecko market_chart)
 *   • token total supply when required (DefiLlama price endpoint gives supply info)
 *   • the latest Fear & Greed index (sentiment reference)
 * All calls use free public endpoints; secrets such as the RPC URL are read
 * from the environment. Errors are thrown with a clear message so the agent
 * never continues with fabricated numbers.
 */

import { ethers } from "ethers";

export type Tx = {
  hash: string;
  from: string;
  to: string;
  token: string; // token contract address or "ETH"
  amount: string; // raw amount in token decimals
  timestamp: number; // unix seconds
};

export type PricePoint = {
  timestamp: number; // unix seconds
  priceUsd: number;
};

export type Data = {
  address: string;
  transactions: Tx[];
  tokenPrices: Record<string, PricePoint[]>; // token address → price history
  fearGreed: number;
};

/** Helper: simple fetch with JSON response and error handling */
async function fetchJson(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Failed fetch ${url}: ${res.status} ${res.statusText} – ${txt}`);
  }
  return res.json();
}

/** Retrieve all normal ETH transfers and ERC‑20 Transfer events for the address.
 *  For simplicity we request the last 10000 blocks; a production version would
 *  paginate or use a third‑party indexer.
 */
async function getTransactions(address: string, rpcUrl: string): Promise<Tx[]> {
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const latest = await provider.getBlockNumber();
  const start = latest - 10000; // approx recent activity, adjust as needed

  const txs: Tx[] = [];

  // ETH transfers via getBlock and filter by from/to
  for (let b = start; b <= latest; b++) {
    const block = await provider.getBlockWithTransactions(b);
    for (const tx of block.transactions) {
      if (tx.from?.toLowerCase() === address.toLowerCase() || tx.to?.toLowerCase() === address.toLowerCase()) {
        const receipt = await provider.getTransactionReceipt(tx.hash);
        const timestamp = (await provider.getBlock(b)).timestamp;
        txs.push({
          hash: tx.hash,
          from: tx.from ?? "",
          to: tx.to ?? "",
          token: "ETH",
          amount: tx.value.toString(),
          timestamp,
        });
      }
    }
  }

  // ERC‑20 Transfer events – we query logs with the standard Transfer signature
  const iface = new ethers.Interface(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
  const transferTopic = iface.getEventTopic("Transfer");
  const logs = await provider.getLogs({
    fromBlock: start,
    toBlock: latest,
    topics: [transferTopic, null, null],
    address: null,
  });

  for (const log of logs) {
    const parsed = iface.parseLog(log);
    const from = parsed.args.from as string;
    const to = parsed.args.to as string;
    if (from.toLowerCase() === address.toLowerCase() || to.toLowerCase() === address.toLowerCase()) {
      const block = await provider.getBlock(log.blockNumber);
      txs.push({
        hash: log.transactionHash,
        from,
        to,
        token: log.address, // contract address of the token
        amount: parsed.args.value.toString(),
        timestamp: block.timestamp,
      });
    }
  }

  return txs;
}

/** Get historic USD price for a token using CoinGecko market_chart endpoint.
 *  CoinGecko identifies tokens by their platform ID and contract address.
 *  For native ETH we use the "ethereum" id and "eth" as the token.
 */
async function getTokenPriceHistory(token: string, days: number = 365): Promise<PricePoint[]> {
  // Detect native ETH
  if (token === "ETH") {
    const data = await fetchJson(
      `https://api.coingecko.com/api/v3/coins/ethereum/market_chart?vs_currency=usd&days=${days}`
    );
    return data.prices.map((p: [number, number]) => ({ timestamp: Math.floor(p[0] / 1000), priceUsd: p[1] }));
  }

  // ERC‑20 token – use contract address endpoint
  const data = await fetchJson(
    `https://api.coingecko.com/api/v3/coins/ethereum/contract/${token}/market_chart?vs_currency=usd&days=${days}`
  );
  return data.prices.map((p: [number, number]) => ({ timestamp: Math.floor(p[0] / 1000), priceUsd: p[1] }));
}

/** Fetch the latest Fear & Greed index value. */
async function getFearGreed(): Promise<number> {
  const data = await fetchJson("https://api.alternative.me/fng/?limit=1");
  const valueStr = data.data?.[0]?.value;
  if (!valueStr) throw new Error("Fear & Greed index response missing value");
  return Number(valueStr);
}

/** Main entry: given a request string, extract the wallet address and pull data. */
export async function fetchData(request: string): Promise<Data> {
  // Very simple extraction – expect the address as the first word.
  const addressMatch = request.trim().match(/^(0x[a-fA-F0-9]{40})/);
  if (!addressMatch) {
    throw new Error("Request must start with a valid EVM address");
  }
  const address = addressMatch[1];

  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) throw new Error("Environment variable RPC_URL not set");

  const transactions = await getTransactions(address, rpcUrl);

  // Gather unique token identifiers to fetch price histories.
  const tokenSet = new Set<string>();
  for (const tx of transactions) tokenSet.add(tx.token);

  const tokenPrices: Record<string, PricePoint[]> = {};
  for (const token of tokenSet) {
    tokenPrices[token] = await getTokenPriceHistory(token);
  }

  const fearGreed = await getFearGreed();

  return { address, transactions, tokenPrices, fearGreed };
}
