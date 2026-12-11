import { describe, expect, it } from "vitest";
import { isCritical, riskScoreLabel } from "./severityLabel";

describe("isCritical", () => {
  it("starts at 75", () => {
    expect(riskScoreLabel(74)).toBe("high");
    expect(isCritical(74)).toBe(false);
    expect(riskScoreLabel(75)).toBe("critical");
    expect(isCritical(75)).toBe(true);
  });
});
