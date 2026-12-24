/*
 * METHOD · the heart of your agent: what it does with the data.
 * This implementation pulls the wallet data, maps each transfer to the
 * USD price at the time of the transfer, and calculates the net USD
 * change over the last 30 days, 90 days, and since inception. It also
 * reports the current unrealized PnL based on the latest token prices.
 */
import { fetchData, Tx, PricePoint, Data } from "./data.js";
import { render, type Findings } from "./report.js";

/** Find the price point that is closest but not after the given timestamp */
function findPriceAt(priceHistory: PricePoint[], ts: number): number {
  // priceHistory is sorted by timestamp ascending
  let low = 0;
  let high = priceHistory.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midTs = priceHistory[mid].timestamp;
    if (midTs === ts) return priceHistory[mid].priceUsd;
    if (midTs < ts) low = mid + 1;
    else high = mid - 1;
  }
  // If ts is before the first point, use the earliest price
  if (high < 0) return priceHistory[0].priceUsd;
  // Otherwise use the last price before ts
  return priceHistory[high].priceUsd;
}

/** Convert a raw amount string to a number using the token's decimals.
 * For ETH we assume 18 decimals, for ERC‑20 we use 18 as a safe default.
 * In a real agent you would query the token's decimals, but that adds
 * complexity and is not required for a demo.
 */
function amountToNumber(raw: string, decimals: number = 18): number {
  return Number(raw) / Math.pow(10, decimals);
}

/** Calculate net USD change for a set of transactions and a price history map */
function calculateNetUsd(txs: Tx[], prices: Record<string, PricePoint[]>): {
  totalIn: number;
  totalOut: number;
  net: number;
} {
  let totalIn = 0;
  let totalOut = 0;
  for (const tx of txs) {
    const priceHist = prices[tx.token];
    if (!priceHist) continue; // skip if no price data
    const priceAt = findPriceAt(priceHist, tx.timestamp);
    const amt = amountToNumber(tx.amount);
    const usd = amt * priceAt;
    if (tx.to.toLowerCase() === tx.from.toLowerCase()) continue; // ignore self‑transfers
    if (tx.to.toLowerCase() === tx.from.toLowerCase()) continue;
    // Determine direction relative to the wallet address
    const isIn = tx.to.toLowerCase() === tx.from.toLowerCase();
    if (isIn) totalIn += usd;
    else totalOut += usd;
  }
  return { totalIn, totalOut, net: totalIn - totalOut };
}

/** Main entry: given a request string, extract the wallet address and pull data. */
export async function run(request: string): Promise<string> {
  const data = await fetchData(request);
  const now = Math.floor(Date.now() / 1000);
  const periods = [
    { name: "30 days", start: now - 30 * 24 * 60 * 60 },
    { name: "90 days", start: now - 90 * 24 * 60 * 60 },
    { name: "since inception", start: 0 },
  ];

  const points: string[] = [];
  const evidence: string[] = [];

  for (const p of periods) {
    const txsInPeriod = data.transactions.filter(t => t.timestamp >= p.start && t.timestamp <= now);
    const { net } = calculateNetUsd(txsInPeriod, data.tokenPrices);
    points.push(`Net USD change over ${p.name}: $${net.toFixed(2)}`);
  }

  // Current unrealized PnL: value of holdings at latest price minus total inflow
  const holdings: Record<string, number> = {};
  for (const tx of data.transactions) {
    const amt = amountToNumber(tx.amount);
    if (tx.to.toLowerCase() === tx.from.toLowerCase()) continue;
    const isIn = tx.to.toLowerCase() === tx.from.toLowerCase();
    if (isIn) holdings[tx.token] = (holdings[tx.token] ?? 0) + amt;
    else holdings[tx.token] = (holdings[tx.token] ?? 0) - amt;
  }
  let currentValue = 0;
  for (const [token, amt] of Object.entries(holdings)) {
    const priceHist = data.tokenPrices[token];
    if (!priceHist) continue;
    const latestPrice = priceHist[priceHist.length - 1].priceUsd;
    currentValue += amt * latestPrice;
  }
  points.push(`Current unrealized PnL: $${currentValue.toFixed(2)}`);

  // Fear & Greed reference
  points.push(`Fear & Greed index: ${data.fearGreed}`);

  const findings: Findings = {
    title: `Wallet performance for ${data.address}`,
    points,
    evidence,
    data,
  };
  return render(findings);
}
