import { describe, expect, it } from "vitest";
import { CHAINS, GainsClient } from "../src/client.js";
import { GainsApiError } from "../src/errors.js";

const stagingDiamond = "0x88F842CC9973bFbe0100028b5e4dD405b6B63B63";

function chainInfoFetch(
  chainId: number,
  diamond: string,
): { fetch: typeof fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl: typeof fetch = (input) => {
    calls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return Promise.resolve(
      new Response(
        JSON.stringify({ chain: "arbitrum", chainId, diamond, testnet: false, relayer: null }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
    );
  };
  return { fetch: fetchImpl, calls };
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GainsApiError) return error.code;
    throw error;
  }
  throw new Error("expected a GainsApiError");
}

describe("GainsClient signing domain", () => {
  it("signs for the public deployment without asking the endpoint", async () => {
    const { fetch, calls } = chainInfoFetch(1, stagingDiamond);
    const client = new GainsClient({ chain: "arbitrum", fetch });
    expect(await client.signingChain()).toEqual(CHAINS.arbitrum);
    expect(calls).toHaveLength(0);
  });

  it("accepts a custom base URL whose deployment matches the pinned domain", async () => {
    const { fetch, calls } = chainInfoFetch(
      CHAINS.arbitrum.chainId,
      CHAINS.arbitrum.diamond.toLowerCase(),
    );
    const client = new GainsClient({ chain: "arbitrum", baseUrl: "https://mirror.example", fetch });
    expect(await client.signingChain()).toEqual(CHAINS.arbitrum);
    expect(calls).toHaveLength(1);
  });

  it("refuses a custom base URL whose Diamond differs, before anything is signed", async () => {
    const { fetch } = chainInfoFetch(CHAINS.arbitrum.chainId, stagingDiamond);
    const client = new GainsClient({
      chain: "arbitrum",
      baseUrl: "https://preview.example",
      fetch,
    });
    expect(await codeOf(client.signingChain())).toBe("SIGNING_CHAIN_MISMATCH");
  });

  it("signs for the deployment when its domain is given explicitly", async () => {
    const { fetch, calls } = chainInfoFetch(CHAINS.arbitrum.chainId, stagingDiamond);
    const explicit = { chainId: CHAINS.arbitrum.chainId, diamond: stagingDiamond } as const;
    const client = new GainsClient({
      chain: "arbitrum",
      baseUrl: "https://preview.example",
      signingChain: explicit,
      fetch,
    });
    expect(await client.signingChain()).toEqual(explicit);
    expect(calls).toHaveLength(0);
  });
});
