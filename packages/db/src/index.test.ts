import { describe, expect, it } from "vitest";

import { CONTENT_PACK_SCHEMA_VERSION, type ContentPack, type SimulationSummary, type ValidationReport } from "@frontier-forge/schemas";

import { createInMemoryProductRepository } from "./index.js";

const now = new Date("2026-05-20T00:00:00.000Z");
const brief = {
  title: "Singing Mine",
  premise: "A frontier mine sings at night, witnesses vanish, and the town needs a playable investigation.",
  tone: "frontier mystery",
  playerLevel: 1,
  targetRunMinutes: 90
};
const pack: ContentPack = {
  schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
  packId: "singing_mine_pack",
  title: brief.title,
  brief,
  crisis: {
    id: "crisis_mine",
    title: "Mine Song",
    threat: "The town fractures.",
    clock: { current: 1, max: 6 },
    stakes: ["Witnesses vanish."]
  },
  nodes: [
    { id: "arrival", title: "Arrival", kind: "start", description: "Arrive." },
    { id: "finale", title: "Finale", kind: "finale", description: "Resolve." }
  ],
  edges: [{ from: "arrival", to: "finale" }],
  activities: [
    {
      id: "read_tracks",
      nodeId: "arrival",
      type: "investigation",
      title: "Read tracks",
      stake: "Find the path.",
      actor: "Scout",
      environmentPropIds: [],
      options: [
        {
          id: "read_tracks_main",
          label: "Read",
          approach: "exploration",
          successEffects: [{ type: "recap", targetId: "recap_arrival" }],
          failureEffects: [{ type: "costlyProgress", text: "Move forward at a cost." }]
        }
      ]
    }
  ],
  environmentProps: [],
  clues: [{ id: "clue_ash", title: "Ash", reveals: "Blue ash.", supportsClaimIds: ["claim_cult"] }],
  claims: [{ id: "claim_cult", title: "Cult", statement: "A cult acted.", sourceClueIds: ["clue_ash"] }],
  finalOutcomes: [
    {
      id: "finale_saved",
      title: "Saved",
      requiredClaimIds: ["claim_cult"],
      consequenceLevel: "best",
      recapAtomIds: ["recap_arrival"],
      summary: "Saved."
    }
  ],
  recapAtoms: [{ id: "recap_arrival", trigger: "read_tracks", text: "They arrived." }],
  storyBadges: [],
  provenance: {
    provider: "deterministic",
    workflowVersion: "test",
    promptRegistryVersion: "none",
    generatedAt: now.toISOString()
  }
};
const validationReport: ValidationReport = {
  status: "pass",
  score: 100,
  categoryScores: {
    schema: 100,
    references: 100,
    graph: 100,
    design: 100,
    exportReadiness: 100
  },
  issues: [],
  checkedAt: now.toISOString()
};
const simulationSummary: SimulationSummary = {
  runs: 3,
  completionRate: 1,
  visitedNodeIds: ["arrival", "finale"],
  reachedFinalOutcomeIds: ["finale_saved"],
  pathCoverage: 1,
  finaleDistribution: [{ outcomeId: "finale_saved", count: 3, percentage: 1 }],
  eventTrace: [{ run: 1, step: 0, nodeId: "arrival", event: "Start" }],
  warnings: [],
  averageThreat: 1,
  generatedAt: now.toISOString()
};

describe("in-memory product repository contract", () => {
  it("stores projects, packs, versions, runs, exports, approvals, and audit events", async () => {
    const repository = createInMemoryProductRepository(() => now);
    const project = await repository.ensureLocalProject("Local Frontier Forge Project");

    await expect(repository.getHealth()).resolves.toEqual({
      status: "local-memory",
      pgvectorRequired: true
    });
    await expect(repository.getProject(project.id)).resolves.toMatchObject({ id: project.id });
    await expect(repository.updateProject(project.id, { name: "Updated", updatedAt: now.toISOString() })).resolves.toMatchObject({
      name: "Updated"
    });

    await repository.savePack({
      id: pack.packId,
      projectId: project.id,
      status: "draft",
      brief,
      pack,
      updatedAt: now.toISOString()
    });
    await repository.savePackVersion({
      id: "version_1",
      packId: pack.packId,
      version: 1,
      reason: "test",
      pack,
      createdAt: now.toISOString()
    });
    await expect(repository.listPacks(project.id)).resolves.toHaveLength(1);
    await expect(repository.listPackVersions(pack.packId)).resolves.toHaveLength(1);

    await repository.updatePack(pack.packId, {
      status: "approved",
      validationReport,
      simulationSummary,
      approvedAt: now.toISOString(),
      updatedAt: now.toISOString()
    });
    await expect(repository.getPack(pack.packId)).resolves.toMatchObject({
      status: "approved",
      approvedAt: now.toISOString()
    });

    await repository.saveRun({
      id: "run_1",
      type: "generation",
      status: "queued",
      packId: pack.packId,
      progress: 0,
      detail: "Queued",
      createdAt: now.toISOString()
    });
    await repository.updateRun("run_1", {
      status: "succeeded",
      progress: 100,
      finishedAt: now.toISOString()
    });
    await expect(repository.listRuns(pack.packId)).resolves.toEqual([
      expect.objectContaining({ id: "run_1", status: "succeeded" })
    ]);

    await repository.saveExport({
      id: "export_1",
      packId: pack.packId,
      filename: "pack.zip",
      contentType: "application/zip",
      bytes: new Uint8Array([1, 2, 3]),
      storageKey: "exports/pack.zip",
      manifest: {
        exportId: "export_1",
        packId: pack.packId,
        schemaVersion: pack.schemaVersion,
        generatedAt: now.toISOString(),
        files: []
      },
      createdAt: now.toISOString()
    });
    await expect(repository.getExport("export_1")).resolves.toMatchObject({
      storageKey: "exports/pack.zip"
    });

    await repository.saveApproval({
      id: "approval_1",
      packId: pack.packId,
      checklist: [],
      comment: "Approved",
      approvedAt: now.toISOString()
    });
    await expect(repository.listApprovals(pack.packId)).resolves.toHaveLength(1);

    await repository.saveAuditEvent({
      id: "audit_1",
      type: "pack.tested",
      entityId: pack.packId,
      summary: "Tested repository contract.",
      createdAt: now.toISOString()
    });
    await expect(repository.listAuditEvents()).resolves.toHaveLength(1);
  });

  it("throws on updates for missing records", async () => {
    const repository = createInMemoryProductRepository(() => now);

    await expect(repository.updateProject("missing", { name: "Nope" })).rejects.toThrow("Project missing was not found.");
    await expect(repository.updatePack("missing", { status: "draft" })).rejects.toThrow("Pack missing was not found.");
    await expect(repository.updateRun("missing", { status: "failed" })).rejects.toThrow("Run missing was not found.");
  });
});
