import { describe, expect, it } from "vitest";
import { auditPermissionLevel } from "./engines";
import type { PermissionLevel } from "./types";

function active(weight: number, wait?: number): PermissionLevel {
  return {
    name: "active",
    parent: "owner",
    threshold: 2,
    keys: [{ publicKey: "PUB_K1_test", weight }],
    accounts: [],
    waits: wait === undefined ? [] : [{ waitSec: 60, weight: wait }],
  };
}

describe("weight equal to the threshold is reachable", () => {
  it("does not call a single weight-2 key a single point of failure", () => {
    const exact = auditPermissionLevel(active(2)).map((f) => f.id);
    expect(exact).not.toContain("active-unreachable");
    expect(exact).not.toContain("active-spf");
    const short = auditPermissionLevel(active(1)).map((f) => f.id);
    expect(short).toContain("active-unreachable");
    expect(short).not.toContain("active-spf");
    const withWait = auditPermissionLevel(active(2, 1)).map((f) => f.id);
    expect(withWait).not.toContain("active-wait-gated");
    const needsWait = auditPermissionLevel(active(1, 1)).map((f) => f.id);
    expect(needsWait).toContain("active-wait-gated");
    expect(needsWait).not.toContain("active-unreachable");
  });
});
