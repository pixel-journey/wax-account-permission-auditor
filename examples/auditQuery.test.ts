import { describe, expect, it } from "vitest";
import {
  auditDoesNotBroadcast,
  auditLinkedActions,
  buildGetAccountRequest,
  chainIdMustBeWax,
  WAX_MAINNET_CHAIN_ID,
} from "./auditQuery";

describe("auditQuery", () => {
  it("builds get_account and flags dangerous session links", () => {
    const req = buildGetAccountRequest({
      origin: "https://wax.greymass.com",
      account: "alice.wam",
    });
    expect(req.ok).toBe(true);
    if (req.ok) {
      expect(req.request.executed).toBe(false);
      expect(req.request.family).toBe("chain");
      expect(req.request.url).toContain("/v1/chain/get_account");
      expect(req.request.body.account_name).toBe("alice.wam");
    }

    expect(chainIdMustBeWax(WAX_MAINNET_CHAIN_ID)).toBe(true);
    expect(chainIdMustBeWax("wrong")).toBe(false);

    const findings = auditLinkedActions("alice.wam", [
      {
        account: "alice.wam",
        requirement: "gameplay",
        code: "eosio.token",
        type: "transfer",
      },
      {
        account: "alice.wam",
        requirement: "gameplay",
        code: "pxfarm.game",
        type: "claim",
      },
    ]);
    expect(findings.some((f) => f.message.includes("transfer"))).toBe(true);
    expect(findings.some((f) => f.message.includes("claim"))).toBe(false);

    expect(auditDoesNotBroadcast()).toBe(true);
  });
});
