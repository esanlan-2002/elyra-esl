import { fetchData, type Rpc } from "./data.js";
import { render } from "./report.js";

export function formatEth(wei: bigint): string {
  const sign = wei < 0n ? "-" : "";
  const n = wei < 0n ? -wei : wei;
  const unit = 10n ** 18n;

  const fraction = (n % unit)
    .toString()
    .padStart(18, "0")
    .replace(/0+$/, "");

  return sign +
    (n / unit).toString() +
    (fraction ? "." + fraction : "");
}

export async function run(
  request: string,
  rpc?: Rpc
): Promise<string> {
  const {
    address,
    current,
    previous
  } = await fetchData(request, rpc);

  const numbers = [
    "Address: " + address,
    "Finalized block: " + current.block,
    "Block time: " + current.timestamp,
    "Native ETH balance: " +
      formatEth(current.balance) + " ETH",
    "Account nonce: " + current.nonce,
  ];

  const evidence = [
    "Ethereum mainnet",
    current.hash,
    "eth_getBlockByNumber",
    "eth_getBalance",
    "eth_getTransactionCount",
  ];

  if (previous) {
    numbers.push(
      "Earlier block: " +
        previous.block + " at " + previous.timestamp,

      "Earlier ETH balance: " +
        formatEth(previous.balance) + " ETH",

      "Net ETH balance change: " +
        formatEth(current.balance - previous.balance) +
        " ETH",

      "Nonce change: " +
        (current.nonce - previous.nonce),
    );

    evidence.push(
      previous.hash,
      "eth_getBalance",
      "Difference of balances",
      "Difference of nonces"
    );
  }

  numbers.push(
    "Not PnL: balance changes include transfers, fees " +
    "and other state changes. No ERC-20, USD or " +
    "trading performance calculation."
  );

  return render({
    verdict: "Ethereum wallet balance report",
    numbers,
    evidence
  });
}
