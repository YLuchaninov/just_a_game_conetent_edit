import { describe, expect, it } from "vitest";

import { validateContentPack } from "@frontier-forge/generator-core";

import { FIXTURE_PACK_KEYS, getFixturePack } from "./index.js";

describe("golden content pack fixtures", () => {
  it("keeps the valid fixture passing", () => {
    const report = validateContentPack(getFixturePack("singing_mine_minimal"));

    expect(report.status).toBe("pass");
  });

  it("keeps invalid fixtures failing with targeted validation codes", () => {
    const expectedCodes = new Map([
      ["invalid_dead_end_pack", "graph.dead_end_node"],
      ["invalid_missing_reference_pack", "reference.clue_missing"],
      ["invalid_missing_finale_pack", "reference.finale_missing"],
      ["invalid_claim_without_finale_pack", "design.claim_without_finale"],
      [
        "invalid_conflict_without_environment_pack",
        "design.conflict_without_environment"
      ],
      ["invalid_clue_without_payoff_pack", "design.clue_without_claim_support"],
      ["invalid_export_private_fields_pack", "export.private_content"]
    ]);

    for (const key of FIXTURE_PACK_KEYS.filter(
      (fixtureKey) => fixtureKey !== "singing_mine_minimal"
    )) {
      const report = validateContentPack(getFixturePack(key));
      expect(report.status).toBe("fail");
      expect(report.issues.map((issue) => issue.code)).toContain(
        expectedCodes.get(key)
      );
    }
  });
});
