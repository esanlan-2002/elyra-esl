import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fetchData,
  createRpc,
  type Rpc
} from "./data.js";

import { formatEth, run } from "./method.js";

const address = "0x" + "1".repeat(40);

const mock: Rpc = async (method, params) => {
  const tag = params[0] === "finalized"
    ? "0x64"
    : params[0];

  const block = tag === "0x63" ? 99 : 100;

  switch (method) {
    case "eth_chainId":
      return "0x1";

    case "eth_getBlockByNumber":
      return {
        number: tag,
        timestamp: "0x67760000",
        hash: "0x" +
          (block === 99 ? "a" : "b").repeat(64)
      };

    case "eth_getBalance":
      return "0x" + (
        (params[1] === "0x63" ? 3n : 2n) *
        10n ** 18n
      ).toString(16);

    case "eth_getTransactionCount":
      return params[1] === "0x63"
        ? "0x4"
        : "0x5";

    default:
      throw new Error("Unexpected RPC call");
  }
};

test("finalized balance snapshot", async () => {
  const data = await fetchData(address, mock);

  assert.equal(
    data.current.balance,
    2n * 10n ** 18n
  );

  assert.equal(data.current.block, 100n);
  assert.equal(data.current.nonce, 5n);
});

test("historical comparison negative balance change", async () => {
  assert.match(
    await run(address + " 99", mock),
    /Net ETH balance change: -1 ETH/
  );
});

test("exact wei formatting", () => {
  assert.equal(formatEth(1n), "0.000000000000000001");
  assert.equal(formatEth(-1n), "-0.000000000000000001");
});

test("invalid wallet address", async () =>
  assert.rejects(
    fetchData(address + "x", mock),
    /Ethereum address/
  )
);

test("wrong network", async () =>
  assert.rejects(
    fetchData(address, async () => "0xaa36a7"),
    /mainnet/
  )
);

test("future block rejected", async () =>
  assert.rejects(
    fetchData(address + " 101", mock),
    /precede/
  )
);

test("historic RPC failure is not a zero balance", async () =>
  assert.rejects(
    fetchData(address + " 99", async (m, p) => {
      if (
        m === "eth_getBalance" &&
        p[1] === "0x63"
      ) {
        throw new Error("Archive unavailable");
      }

      return mock(m, p);
    }),
    /Archive unavailable/
  )
);

test("invalid balance response", async () =>
  assert.rejects(
    fetchData(address, async (m, p) =>
      m === "eth_getBalance" ? null : mock(m, p)
    ),
    /Invalid RPC quantity/
  )
);

test("report explicitly excludes PnL", async () =>
  assert.match(
    await run(address, mock),
    /Not PnL/
  )
);

test("block hash change rejected", async () =>
  assert.rejects(
    fetchData(address, async (m, p) =>
      m === "eth_getBlockByNumber" &&
      p[0] !== "finalized"
        ? {
            number: "0x64",
            timestamp: "0x67760000",
            hash: "0x" + "f".repeat(64)
          }
        : mock(m, p)
    ),
    /Block changed/
  )
);

test("RPC HTTP failure", async () =>
  assert.rejects(
    createRpc(async () =>
      new Response("", { status: 429 })
    )("eth_chainId", []),
    /HTTP 429/
  )
);

test("RPC error response", async () =>
  assert.rejects(
    createRpc(async () =>
      new Response(JSON.stringify({
        id: 1,
        error: { code: -32000 }
      }))
    )("eth_chainId", []),
    /RPC failed/
  )
);
