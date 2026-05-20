import { describe, expect, it } from "vitest";

import {
  asBrandedId,
  canonicalJson,
  createExportFiles,
  createGeminiAdapter,
  createGeminiUnavailableAdapter,
  generateDeterministicPack,
  repairContentPack,
  simulateContentPack,
  validateExportReadiness,
  validateContentPack
} from "./index.js";

const brief = {
  title: "Singing Mine",
  premise:
    "A frontier mine sings at night, witnesses vanish, and the town needs a playable investigation.",
  tone: "frontier mystery",
  playerLevel: 1,
  targetRunMinutes: 90
};

describe("asBrandedId", () => {
  it("rejects empty identifiers", () => {
    expect(() => asBrandedId("", "ProjectId")).toThrow(
      "Cannot create ProjectId from an empty value."
    );
  });

  it("returns the original identifier value", () => {
    expect(asBrandedId("project_01", "ProjectId")).toBe("project_01");
  });
});

describe("deterministic product fixture generation", () => {
  it("creates a valid playable pack", () => {
    const pack = generateDeterministicPack(brief);
    const report = validateContentPack(pack, new Date("2026-05-19T00:00:00.000Z"));

    expect(pack.nodes).toHaveLength(7);
    expect(pack.activities.length).toBeGreaterThanOrEqual(8);
    expect(pack.clues.length).toBeGreaterThanOrEqual(8);
    expect(pack.claims.length).toBeGreaterThanOrEqual(4);
    expect(pack.finalOutcomes.length).toBeGreaterThanOrEqual(3);
    expect(pack.recapAtoms.length).toBeGreaterThanOrEqual(10);
    expect(pack.environmentProps.every((prop) => prop.stateTransitions.length > 0)).toBe(true);
    expect(pack.crisis.stakes.length).toBeGreaterThan(0);
    expect(pack.storyBadges.length).toBeGreaterThan(0);
    expect(report).toMatchObject({ status: "pass", score: 100, issues: [] });
  });

  it("detects missing references and design errors", () => {
    const pack = generateDeterministicPack(brief);
    const broken = {
      ...pack,
      finalOutcomes: pack.finalOutcomes.filter(
        (outcome) => outcome.id !== "finale_saved"
      ),
      activities: pack.activities.map((activity) =>
        activity.type === "conflict"
          ? { ...activity, environmentPropIds: [] }
          : activity
      )
    };

    const report = validateContentPack(broken);

    expect(report.status).toBe("fail");
    expect(report.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        "reference.finale_missing",
        "design.conflict_without_environment"
      ])
    );
  });

  it("simulates completion for reachable finale packs", () => {
    const pack = generateDeterministicPack(brief);
    const summary = simulateContentPack(
      pack,
      50,
      new Date("2026-05-19T00:00:00.000Z")
    );

    expect(summary.runs).toBe(50);
    expect(summary.completionRate).toBe(1);
    expect(summary.pathCoverage).toBe(1);
    expect(summary.reachedFinalOutcomeIds).toContain("finale_saved");
    expect(summary.finaleDistribution.length).toBeGreaterThan(0);
    expect(summary.eventTrace.length).toBeGreaterThan(0);
  });

  it("creates canonical export files with stable ordering", () => {
    const pack = generateDeterministicPack(brief);
    const validationReport = validateContentPack(
      pack,
      new Date("2026-05-19T00:00:00.000Z")
    );
    const simulationSummary = simulateContentPack(
      pack,
      50,
      new Date("2026-05-19T00:00:00.000Z")
    );
    const exportFiles = createExportFiles({
      exportId: "export_01",
      pack,
      validationReport,
      simulationSummary,
      hash: (body) => `hash-${String(body.length)}`,
      now: new Date("2026-05-19T00:00:00.000Z")
    });

    expect(exportFiles.files.map((file) => file.path)).toEqual([
      "manifest.json",
      "content_pack.json",
      "validation_report.json",
      "simulation_report.json"
    ]);
    expect(canonicalJson({ b: 1, a: 2 }).startsWith('{\n  "a"')).toBe(true);
  });

  it("blocks export readiness until validation, simulation, and approval exist", () => {
    const pack = generateDeterministicPack(brief);
    const validationReport = validateContentPack(pack);
    const simulationSummary = simulateContentPack(pack);

    expect(validateExportReadiness({ pack }).status).toBe("fail");
    expect(
      validateExportReadiness({
        pack,
        validationReport,
        simulationSummary,
        approvedAt: "2026-05-19T00:00:00.000Z"
      }).status
    ).toBe("pass");
  });

  it("repairs supported design issues deterministically", () => {
    const pack = generateDeterministicPack(brief);
    const broken = {
      ...pack,
      activities: pack.activities.map((activity) =>
        activity.type === "conflict"
          ? { ...activity, environmentPropIds: [] }
          : activity
      )
    };
    const report = validateContentPack(broken);
    const repair = repairContentPack(broken, report, new Date("2026-05-19T00:00:00.000Z"));

    expect(repair.applied.length).toBeGreaterThan(0);
    expect(validateContentPack(repair.pack).status).toBe("pass");
  });

  it("keeps Gemini optional for local tests", async () => {
    await expect(
      createGeminiUnavailableAdapter().generatePack(brief)
    ).rejects.toThrow("Gemini generation is not configured");
    await expect(
      createGeminiAdapter({ model: "gemini-2.5-pro" }).generatePack(brief)
    ).rejects.toThrow("Gemini generation is not configured");
  });
});
