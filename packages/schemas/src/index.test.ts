import { describe, expect, it } from "vitest";

import {
  AdventureBriefSchema,
  CONTENT_PACK_SCHEMA_VERSION,
  ExportManifestSchema,
  getHealthSchemaSummary,
  SimulationSummarySchema,
  ValidationIssueSchema
} from "./index.js";

describe("schema boundary contracts", () => {
  it("coerces and defaults adventure brief fields", () => {
    expect(
      AdventureBriefSchema.parse({
        title: "Singing Mine",
        premise: "A frontier mine sings at night and witnesses vanish.",
        playerLevel: "2",
        targetRunMinutes: "120"
      })
    ).toEqual({
      title: "Singing Mine",
      premise: "A frontier mine sings at night and witnesses vanish.",
      tone: "frontier mystery",
      playerLevel: 2,
      targetRunMinutes: 120
    });
  });

  it("rejects invalid brief and issue shapes", () => {
    expect(() =>
      AdventureBriefSchema.parse({
        title: "No",
        premise: "short",
        playerLevel: 99,
        targetRunMinutes: 10
      })
    ).toThrow();
    expect(() =>
      ValidationIssueSchema.parse({
        code: "",
        severity: "fatal",
        message: ""
      })
    ).toThrow();
  });

  it("validates simulation and export metadata boundaries", () => {
    expect(
      SimulationSummarySchema.parse({
        runs: 1,
        completionRate: 0,
        visitedNodeIds: ["arrival"],
        reachedFinalOutcomeIds: [],
        pathCoverage: 0.25,
        finaleDistribution: [],
        eventTrace: [{ run: 1, step: 0, nodeId: "arrival", event: "Start" }],
        averageThreat: 1,
        generatedAt: "2026-05-20T00:00:00.000Z"
      }).warnings
    ).toEqual([]);

    expect(
      ExportManifestSchema.parse({
        exportId: "export_1",
        packId: "pack_1",
        schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
        generatedAt: "2026-05-20T00:00:00.000Z",
        files: [{ path: "content_pack.json", sha256: "abc", bytes: 3 }]
      })
    ).toMatchObject({ exportId: "export_1" });

    expect(getHealthSchemaSummary()).toEqual({
      contentPackSchemaVersion: CONTENT_PACK_SCHEMA_VERSION
    });
  });
});
