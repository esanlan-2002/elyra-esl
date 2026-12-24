/*
 * TEST · runs your method on real example requests, without Elyra.
 * Run it with: npm test
 * This script calls the method with a few typical client queries and
 * prints the Markdown report returned by the agent.
 */
import { run } from "./method.js";

// Example wallet addresses – replace with any address you want to test.
const examples = [
  "0x742d35Cc6634C0532925a3b844Bc454e4438f44e", // large ETH holder
  "0x000000000000000000000000000000000000dead", // burn address (no activity)
  "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE", // placeholder (invalid, will error)
];

for (const addr of examples) {
  console.log(`\n=== Running analysis for address ${addr} ===`);
  try {
    const result = await run(addr);
    console.log(result);
  } catch (e) {
    console.error(`Error processing ${addr}:`, (e as Error).message);
  }
}
