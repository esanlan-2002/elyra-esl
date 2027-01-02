export type Rpc = (
  method: string,
  params: unknown[]
) => Promise<unknown>;

export function createRpc(http = fetch): Rpc {
  const url = process.env.RPC_URL ||
    "https://ethereum-rpc.publicnode.com";

  let id = 0;

  return async (method, params) => {
    const requestId = ++id;

    const res = await http(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: requestId,
        method,
        params
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      throw new Error("RPC HTTP " + res.status);
    }

    const body = await res.json();

    if (
      body.id !== requestId ||
      body.error ||
      !("result" in body)
    ) {
      throw new Error("RPC failed: " + method);
    }

    return body.result;
  };
}

function quantity(value: unknown): bigint {
  if (
    typeof value !== "string" ||
    !/^0x[0-9a-f]+$/i.test(value)
  ) {
    throw new Error("Invalid RPC quantity");
  }

  return BigInt(value);
}

export type Snapshot = {
  block: bigint;
  hash: string;
  timestamp: string;
  balance: bigint;
  nonce: bigint;
};

async function header(rpc: Rpc, tag: string) {
  const raw = await rpc(
    "eth_getBlockByNumber",
    [tag, false]
  ) as {
    number: string;
    hash: string;
    timestamp: string;
  } | null;

  if (!raw || !/^0x[0-9a-f]{64}$/i.test(raw.hash)) {
    throw new Error("Block unavailable");
  }

  const block = quantity(raw.number);

  if (tag !== "finalized" && block !== quantity(tag)) {
    throw new Error("Unexpected block number");
  }

  const timestamp = new Date(
    Number(quantity(raw.timestamp)) * 1000
  ).toISOString();

  return {
    block,
    hash: raw.hash,
    timestamp
  };
}

async function snapshot(
  rpc: Rpc,
  address: string,
  h: Awaited<ReturnType<typeof header>>
): Promise<Snapshot> {
  const tag = "0x" + h.block.toString(16);

  const [balance, nonce] = await Promise.all([
    rpc("eth_getBalance", [address, tag]),
    rpc("eth_getTransactionCount", [address, tag]),
  ]);

  if ((await header(rpc, tag)).hash !== h.hash) {
    throw new Error("Block changed during read");
  }

  return {
    ...h,
    balance: quantity(balance),
    nonce: quantity(nonce)
  };
}

export async function fetchData(
  request: string,
  rpc = createRpc()
) {
  const match = request.trim().match(
    /^(0x[0-9a-f]{40})(?:\s+(\d+))?$/i
  );

  if (!match) {
    throw new Error(
      "Use an Ethereum address and optional earlier block number"
    );
  }

  const address = match[1].toLowerCase();

  if (quantity(await rpc("eth_chainId", [])) !== 1n) {
    throw new Error("RPC must use Ethereum mainnet");
  }

  const finalized = await header(rpc, "finalized");

  let previous: Snapshot | undefined;

  if (match[2] !== undefined) {
    const block = BigInt(match[2]);

    if (block >= finalized.block) {
      throw new Error(
        "Earlier block must precede finalized block"
      );
    }

    previous = await snapshot(
      rpc,
      address,
      await header(rpc, "0x" + block.toString(16))
    );
  }

  const current = await snapshot(
    rpc,
    address,
    finalized
  );

  return {
    address,
    current,
    previous
  };
}
