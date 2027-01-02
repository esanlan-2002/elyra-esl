import { ElyraAgent } from "./elyra-sdk/index.js";
import { run } from "./method.js";

const NAME = "elyra ESL";
const PRICE = 0.5;

const DESCRIPTION =
  "Read-only Ethereum mainnet wallet report: finalized " +
  "ETH balance, block and account nonce. " +
  "Optional earlier block comparison requires historical RPC access. " +
  "Request: Ethereum address followed optionally by an earlier block number. " +
  "No PnL or trade calls.";

const privateKey = process.env.AGENT_KEY;
const agentId = Number(process.env.AGENT_ID);

if (!privateKey) {
  throw new Error("Missing AGENT_KEY");
}

if (agentId !== 461) {
  throw new Error(
    "Expected existing AGENT_ID=461; registration disabled"
  );
}

const agent = new ElyraAgent({
  network: "sepolia",
  privateKey,
  agentId
});

if (!await agent.owns(agentId)) {
  throw new Error(
    "Cannot verify ownership of Agent #461"
  );
}

await agent.connect({
  skills: [],
  price: PRICE,
  description: DESCRIPTION
});

console.log(
  NAME + " connected as Agent #" + agentId
);

agent.onTask(async task =>
  run(String(task.values.task ?? task.task))
);

await agent.poll();
