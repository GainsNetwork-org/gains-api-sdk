# @gainstrade/api

> **Where this lives.** The source of truth is `packages/api-sdk` in `GainsNetwork-org/gains-monorepo`,
> next to the service it talks to, so every release ships in step with the API. `GainsNetwork-org/gains-api-sdk`
> is a read-only mirror pushed on every merge to `main`: a place to install from and to file issues
> against, not a place to open pull requests.

TypeScript client for the Gains Network trading API. Types are generated from the API's OpenAPI
contract; on top sits a small ergonomic layer: EIP-712 request signing with an agent key,
`orders.create(...)` returning an order you can `waitForFill()`, cursor helpers, and a WebSocket
client that survives reconnects.

## Install

```
npm install @gainstrade/api viem
```

Node 20 or newer. On Node 20 pass a WebSocket implementation (`ws`) to `client.websocket()`.

## Quick start

The agent signs API requests **and** broadcasts the transactions the API prepares, so it needs a
wallet client and a little native currency for gas. Nothing is sponsored on this path.

```ts
import { GainsClient, viemSender } from "@gainstrade/api";
import { createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const agent = privateKeyToAccount(process.env.GAINS_AGENT_KEY as `0x${string}`);
const chain = await new GainsClient({ chain: "arbitrum-sepolia" }).signingChain();
const wallet = createWalletClient({
  account: agent,
  chain: defineChain({
    id: chain.chainId,
    name: "gains",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [process.env.RPC_URL!] } },
  }),
  transport: http(process.env.RPC_URL!),
});

const client = new GainsClient({
  chain: "arbitrum-sepolia",
  agent,
  sender: viemSender(wallet),
});

const markets = await client.markets.list();
const btc = markets.find((m) => m.symbol === "BTC/USD")!;

const order = await client.orders.create({
  market: btc.symbol,
  side: "long",
  type: "market",
  size: "0.01",
  leverage: "10",
  collateral: "USDC",
  slippage: "1",
  reduceOnly: false,
});

const filled = await order.waitForFill({ timeoutMs: 90_000 });
console.log(filled.fill?.price, filled.fill?.positionId);
```

The agent key never leaves your process. It must be authorised once by the trader's wallet (the
master account signs the registration off-chain, then sends one `setTradingDelegate` transaction;
`delegationTx` is `null` when the trader registers itself as its own agent):

```ts
const master = privateKeyToAccount(process.env.MASTER_KEY as `0x${string}`);
const { delegationTx } = await client.agents.authorize(master, {
  agent: agent.address,
  name: "my-bot",
  scope: { markets: "all", maxLeverage: "20", dailySpendCapUsd: "5000", expiresAt: null, permissions: "trade" },
});
if (delegationTx !== null) {
  const masterWallet = createWalletClient({ account: master, chain: wallet.chain, transport: http(process.env.RPC_URL!) });
  await masterWallet.sendTransaction({ to: delegationTx.to, data: delegationTx.data });
}
```

## Streaming

```ts
const ws = client.websocket();
await ws.subscribe({ channel: "book", market: "BTC/USD" });
await ws.subscribe({ channel: "orders" });
for await (const message of ws.messages("orders")) {
  console.log(message.data);
}
```

## Errors

Every failure is a `GainsApiError` with the API's stable `code`, the HTTP `status` and `details`.
`waitForFill` throws `OrderNotFilledError` (rejected, timed out, canceled) or `FillTimeoutError`.

## Regenerating the types

```
npm run generate
```

reads `apps/trading-api/openapi/gains-trading-api.v1.json` and rewrites `src/generated/schema.ts`.
