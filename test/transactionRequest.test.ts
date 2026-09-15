import { describe, expect, it } from "vitest";
import { parseTransactionRequest } from "../src/client.js";
import { GainsApiError } from "../src/errors.js";

const to = "0xFF162c694eAA571f685030649814282eA457f169";

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof GainsApiError) return error.code;
    throw error;
  }
  throw new Error("expected a GainsApiError");
}

describe("parseTransactionRequest", () => {
  it("keeps a well-formed request and types its hex fields", () => {
    const parsed = parseTransactionRequest({ to, data: "0xabc123", chainId: 42161 });
    expect(parsed).toEqual({ to, data: "0xabc123", chainId: 42161 });
  });

  it("passes null through, the shape the API uses when no transaction is needed", () => {
    expect(parseTransactionRequest(null)).toBeNull();
  });

  it("accepts empty calldata", () => {
    expect(parseTransactionRequest({ to, data: "0x", chainId: 1 })?.data).toBe("0x");
  });

  it.each([
    ["a string", "0xabc"],
    ["a missing address", { data: "0x", chainId: 1 }],
    ["a short address", { to: "0x1234", data: "0x", chainId: 1 }],
    ["non-hex calldata", { to, data: "hello", chainId: 1 }],
    ["a fractional chain id", { to, data: "0x", chainId: 1.5 }],
    ["a string chain id", { to, data: "0x", chainId: "42161" }],
  ])("refuses %s as INTERNAL rather than handing it to a wallet", (_name, raw) => {
    expect(codeOf(() => parseTransactionRequest(raw))).toBe("INTERNAL");
  });
});
