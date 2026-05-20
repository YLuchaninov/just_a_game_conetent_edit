import { describe, expect, it } from "vitest";

import {
  BASE_PROMPT_REGISTRY,
  MAX_REPAIR_ATTEMPTS,
  PRODUCT_REPAIR_POLICIES,
  PRODUCT_WORKFLOW_NODES,
  PROMPT_REGISTRY_VERSION
} from "./index.js";

describe("product prompt workflow registry", () => {
  it("defines versioned prompts and graph-structured workflow nodes", () => {
    expect(PROMPT_REGISTRY_VERSION).toContain("frontier-forge-prompts");
    expect(BASE_PROMPT_REGISTRY.length).toBeGreaterThanOrEqual(7);
    expect(PRODUCT_WORKFLOW_NODES.map((node) => node.key)).toEqual([
      "parseBrief",
      "crisisArchitect",
      "mapDesigner",
      "activityDesigner",
      "propClueClaimDesigner",
      "finaleRecapDesigner",
      "criticRepair"
    ]);
  });

  it("keeps repair loops bounded", () => {
    expect(MAX_REPAIR_ATTEMPTS).toBe(3);
    expect(PRODUCT_REPAIR_POLICIES.every((policy) => policy.maxAttempts === MAX_REPAIR_ATTEMPTS)).toBe(true);
  });
});
