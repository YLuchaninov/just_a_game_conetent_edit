import { describe, expect, it, vi } from "vitest";

import {
  asBrandedId,
  canonicalJson,
  createExportFiles,
  createGeminiAdapter,
  createGeminiUnavailableAdapter,
  GeminiGenerationError,
  generateDeterministicPack,
  runStagedGeneration,
  repairContentPack,
  simulateContentPack,
  assembleContentPack,
  validateEvidenceLayer,
  validateExportReadiness,
  validateGraphScaffold,
  validateResolutionLayer,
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

  it("uses generation settings for deterministic fixture shape", () => {
    const pack = generateDeterministicPack(brief, {
      targetNodeCount: 9,
      targetActivityCount: 12,
      targetClueCount: 11,
      targetFinaleCount: 4,
      mustInclude: "silver bell",
      avoid: "dead ends",
      designNotes: "More optional investigation beats."
    });
    const report = validateContentPack(pack, new Date("2026-05-19T00:00:00.000Z"));

    expect(pack.nodes).toHaveLength(9);
    expect(pack.activities).toHaveLength(12);
    expect(pack.clues).toHaveLength(11);
    expect(pack.finalOutcomes).toHaveLength(4);
    expect(pack.provenance.workflowVersion).toContain("settings-9-12-11-4");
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

  it("covers targeted validation issue codes", () => {
    const pack = generateDeterministicPack(brief);
    const conflictId = pack.activities.find((activity) => activity.type === "conflict")?.id ?? "hold_bridge";
    const cases = [
      {
        code: "schema.invalid",
        candidate: {}
      },
      {
        code: "schema.duplicate_node",
        candidate: { ...pack, nodes: [pack.nodes[0], { ...pack.nodes[1], id: pack.nodes[0]?.id ?? "arrival" }, ...pack.nodes.slice(2)] }
      },
      {
        code: "schema.duplicate_activity",
        candidate: { ...pack, activities: [pack.activities[0], { ...pack.activities[1], id: pack.activities[0]?.id ?? "read_tracks" }, ...pack.activities.slice(2)] }
      },
      {
        code: "schema.duplicate_clue",
        candidate: { ...pack, clues: [pack.clues[0], { ...pack.clues[1], id: pack.clues[0]?.id ?? "clue_ash" }, ...pack.clues.slice(2)] }
      },
      {
        code: "schema.duplicate_claim",
        candidate: { ...pack, claims: [pack.claims[0], { ...pack.claims[1], id: pack.claims[0]?.id ?? "claim_rivals" }, ...pack.claims.slice(2)] }
      },
      {
        code: "schema.duplicate_finale",
        candidate: { ...pack, finalOutcomes: [pack.finalOutcomes[0], { ...pack.finalOutcomes[1], id: pack.finalOutcomes[0]?.id ?? "finale_saved" }, ...pack.finalOutcomes.slice(2)] }
      },
      {
        code: "schema.duplicate_story_badge",
        candidate: { ...pack, storyBadges: [pack.storyBadges[0], { ...pack.storyBadges[1], id: pack.storyBadges[0]?.id ?? "badge_witness_guardian" }] }
      },
      {
        code: "graph.invalid_start_count",
        candidate: { ...pack, nodes: pack.nodes.map((node) => node.kind === "start" ? { ...node, kind: "investigation" as const } : node) }
      },
      {
        code: "graph.missing_finale_node",
        candidate: { ...pack, nodes: pack.nodes.map((node) => node.kind === "finale" ? { ...node, kind: "investigation" as const } : node) }
      },
      {
        code: "design.too_few_final_outcomes",
        candidate: { ...pack, finalOutcomes: pack.finalOutcomes.slice(0, 1) }
      },
      {
        code: "reference.edge_from_missing",
        candidate: { ...pack, edges: [{ ...pack.edges[0], from: "missing_node" }, ...pack.edges.slice(1)] }
      },
      {
        code: "reference.edge_to_missing",
        candidate: { ...pack, edges: [{ ...pack.edges[0], to: "missing_node" }, ...pack.edges.slice(1)] }
      },
      {
        code: "reference.activity_node_missing",
        candidate: { ...pack, activities: pack.activities.map((activity, index) => index === 0 ? { ...activity, nodeId: "missing_node" } : activity) }
      },
      {
        code: "reference.environment_prop_missing",
        candidate: { ...pack, activities: pack.activities.map((activity) => activity.id === conflictId ? { ...activity, environmentPropIds: ["missing_prop"] } : activity) }
      },
      {
        code: "design.conflict_without_noncombat_option",
        candidate: { ...pack, activities: pack.activities.map((activity) => activity.id === conflictId ? { ...activity, options: activity.options.map((option) => ({ ...option, approach: "force" as const })) } : activity) }
      },
      {
        code: "design.activity_without_recap",
        candidate: { ...pack, activities: pack.activities.map((activity, index) => index === 0 ? { ...activity, options: activity.options.map((option) => ({ ...option, successEffects: option.successEffects.filter((effect) => effect.type !== "recap"), failureEffects: option.failureEffects.filter((effect) => effect.type !== "recap") })) } : activity) }
      },
      {
        code: "design.failure_dead_end",
        candidate: { ...pack, activities: pack.activities.map((activity, index) => index === 0 ? { ...activity, options: activity.options.map((option) => ({ ...option, failureEffects: [{ type: "recap" as const, targetId: "recap_cost" }] })) } : activity) }
      },
      {
        code: "reference.clue_missing",
        candidate: { ...pack, activities: pack.activities.map((activity, index) => index === 0 ? { ...activity, options: activity.options.map((option) => ({ ...option, successEffects: [{ type: "unlockClue" as const, targetId: "clue_missing" }] })) } : activity) }
      },
      {
        code: "reference.claim_missing",
        candidate: { ...pack, activities: pack.activities.map((activity, index) => index === 0 ? { ...activity, options: activity.options.map((option) => ({ ...option, successEffects: [{ type: "addClaim" as const, targetId: "claim_missing" }] })) } : activity) }
      },
      {
        code: "reference.recap_missing",
        candidate: { ...pack, activities: pack.activities.map((activity, index) => index === 0 ? { ...activity, options: activity.options.map((option) => ({ ...option, successEffects: [{ type: "recap" as const, targetId: "recap_missing" }] })) } : activity) }
      },
      {
        code: "graph.unreachable_node",
        candidate: { ...pack, edges: pack.edges.filter((edge) => edge.to !== "market") }
      },
      {
        code: "design.claim_not_acquireable",
        candidate: { ...pack, activities: pack.activities.map((activity) => ({ ...activity, options: activity.options.map((option) => ({ ...option, successEffects: option.successEffects.filter((effect) => !(effect.type === "addClaim" && effect.targetId === "claim_escape")) })) })) }
      },
      {
        code: "reference.claim_source_clue_missing",
        candidate: { ...pack, claims: pack.claims.map((claim, index) => index === 0 ? { ...claim, sourceClueIds: ["clue_missing"] } : claim) }
      },
      {
        code: "reference.finale_claim_missing",
        candidate: { ...pack, finalOutcomes: pack.finalOutcomes.map((finale, index) => index === 0 ? { ...finale, requiredClaimIds: ["claim_missing"] } : finale) }
      },
      {
        code: "reference.finale_recap_missing",
        candidate: { ...pack, finalOutcomes: pack.finalOutcomes.map((finale, index) => index === 0 ? { ...finale, recapAtomIds: ["recap_missing"] } : finale) }
      },
      {
        code: "design.clue_without_discovery",
        candidate: { ...pack, activities: pack.activities.map((activity) => ({ ...activity, options: activity.options.map((option) => ({ ...option, successEffects: option.successEffects.filter((effect) => !(effect.type === "unlockClue" && effect.targetId === "clue_escape")) })) })) }
      },
      {
        code: "reference.clue_claim_missing",
        candidate: { ...pack, clues: pack.clues.map((clue, index) => index === 0 ? { ...clue, supportsClaimIds: ["claim_missing"] } : clue) }
      },
      {
        code: "reference.environment_prop_node_missing",
        candidate: { ...pack, environmentProps: pack.environmentProps.map((prop, index) => index === 0 ? { ...prop, nodeId: "missing_node" } : prop) }
      },
      {
        code: "design.environment_prop_without_state_transition",
        candidate: { ...pack, environmentProps: pack.environmentProps.map((prop, index) => index === 0 ? { ...prop, stateTransitions: [] } : prop) }
      },
      {
        code: "design.story_badge_id_unclear",
        candidate: { ...pack, storyBadges: pack.storyBadges.map((badge, index) => index === 0 ? { ...badge, id: "unclear_badge" } : badge) }
      },
      {
        code: "design.recap_coverage_low",
        candidate: { ...pack, recapAtoms: pack.recapAtoms.slice(0, 9) }
      }
    ];

    for (const item of cases) {
      expect(validateContentPack(item.candidate).issues.map((issue) => issue.code), item.code).toContain(item.code);
    }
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

  it("simulates partial and blocked finale coverage deterministically", () => {
    const pack = generateDeterministicPack(brief);
    const blocked = {
      ...pack,
      edges: pack.edges.filter((edge) => edge.to !== "council")
    };
    const summary = simulateContentPack(blocked, 7, new Date("2026-05-19T00:00:00.000Z"));

    expect(summary.completionRate).toBe(0);
    expect(summary.pathCoverage).toBeLessThan(1);
    expect(summary.reachedFinalOutcomeIds).toEqual([]);
    expect(summary.finaleDistribution).toEqual([]);
    expect(summary.warnings).toContain("No reachable finale node was found.");
  });

  it("keeps finale distribution counts aligned with run count", () => {
    const pack = generateDeterministicPack(brief);
    const summary = simulateContentPack(pack, 8, new Date("2026-05-19T00:00:00.000Z"));

    expect(summary.finaleDistribution.reduce((total, item) => total + item.count, 0)).toBe(8);
    expect(summary.finaleDistribution.reduce((total, item) => total + item.percentage, 0)).toBeCloseTo(1, 4);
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

    const blocked = validateExportReadiness({ pack });
    expect(blocked.status).toBe("fail");
    expect(blocked.issues.map((issue) => issue.code)).toEqual([
      "export.validation_required",
      "export.approval_required",
      "export.simulation_missing"
    ]);
    expect(
      validateExportReadiness({
        pack,
        validationReport,
        approvedAt: "2026-05-19T00:00:00.000Z"
      }).status
    ).toBe("fail");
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

  it("repairs recurring Gemini domain validation gaps", () => {
    const pack = generateDeterministicPack(brief);
    const firstActivityId = pack.activities[0]?.id;
    const secondActivityId = pack.activities[1]?.id;
    const conflictId = pack.activities.find((activity) => activity.type === "conflict")?.id;
    const broken = {
      ...pack,
      clues: pack.clues.map((clue, index) =>
        index === 0 ? { ...clue, supportsClaimIds: [] } : clue
      ),
      activities: pack.activities.map((activity) => ({
        ...activity,
        options: activity.options.map((option) => ({
          ...option,
          approach: activity.id === conflictId ? "force" as const : option.approach,
          successEffects: option.successEffects
            .filter((effect) => !(effect.type === "addClaim" && effect.targetId === "claim_escape"))
            .filter((effect) => activity.id === firstActivityId ? effect.type !== "recap" : true),
          failureEffects: activity.id === firstActivityId
            ? option.failureEffects.filter((effect) => effect.type !== "recap")
            : activity.id === secondActivityId
            ? [{ type: "recap" as const, targetId: "recap_cost" }]
            : option.failureEffects
        }))
      }))
    };

    const report = validateContentPack(broken);
    expect(report.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        "design.activity_without_recap",
        "design.failure_dead_end",
        "design.conflict_without_noncombat_option",
        "design.claim_not_acquireable",
        "design.clue_without_claim_support"
      ])
    );

    const repair = repairContentPack(broken, report, new Date("2026-05-19T00:00:00.000Z"));

    expect(repair.applied).toEqual(expect.arrayContaining([
      expect.stringContaining("Added recap"),
      expect.stringContaining("Added costly failure progress"),
      expect.stringContaining("Converted one option"),
      expect.stringContaining("Granted claim claim_escape"),
      expect.stringContaining("Linked clue")
    ]));
    expect(validateContentPack(repair.pack).status).toBe("pass");
  });

  it("validates staged scaffold, evidence, and resolution layers", () => {
    const pack = generateDeterministicPack(brief);
    const scaffold = {
      packId: pack.packId,
      title: pack.title,
      brief: pack.brief,
      crisis: pack.crisis,
      nodes: pack.nodes,
      edges: pack.edges,
      roughStoryBeats: pack.nodes.map((node) => node.title)
    };
    const evidence = {
      activities: pack.activities,
      environmentProps: pack.environmentProps,
      clues: pack.clues,
      claims: pack.claims
    };
    const resolution = {
      finalOutcomes: pack.finalOutcomes,
      recapAtoms: pack.recapAtoms,
      storyBadges: pack.storyBadges
    };

    expect(validateGraphScaffold({ ...scaffold, edges: [] }).issues.map((issue) => issue.code))
      .toContain("graph.dead_end_node");
    expect(validateEvidenceLayer(scaffold, {
      ...evidence,
      clues: evidence.clues.map((clue, index) => index === 0 ? { ...clue, supportsClaimIds: [] } : clue)
    }).issues.map((issue) => issue.code)).toContain("design.clue_without_claim_support");
    expect(validateResolutionLayer(evidence, {
      ...resolution,
      finalOutcomes: resolution.finalOutcomes.slice(0, 1)
    }).issues.map((issue) => issue.code)).toContain("design.too_few_final_outcomes");
  });

  it("runs deterministic staged generation through the LangGraph workflow", async () => {
    const stageEvents: string[] = [];
    const state = await runStagedGeneration({
      generator: {
        kind: "deterministic",
        generatePack(input, context) {
          return Promise.resolve(generateDeterministicPack(input, context?.settings));
        }
      },
      brief,
      context: {
        settings: {
          targetNodeCount: 8,
          targetActivityCount: 10,
          targetClueCount: 9,
          targetFinaleCount: 3,
          mustInclude: "bell ore",
          avoid: "",
          designNotes: ""
        }
      },
      onStageEvent(event) {
        stageEvents.push(event.stage);
      }
    });

    expect(stageEvents).toEqual(expect.arrayContaining([
      "graph_scaffold",
      "evidence",
      "resolution",
      "final_validation",
      "persist_pack_version"
    ]));
    expect(state.pack).toBeDefined();
    expect(validateContentPack(state.pack).status).toBe("pass");
    if (state.scaffold === undefined || state.evidence === undefined || state.resolution === undefined) {
      throw new Error("Staged generation did not return complete staged outputs.");
    }
    expect(assembleContentPack({
      brief,
      scaffold: state.scaffold,
      evidence: state.evidence,
      resolution: state.resolution,
      provider: "deterministic"
    })).toMatchObject({ provenance: { workflowVersion: "deterministic-langgraph-staged-v1" } });
  });

  it("repairs final-pack-only claim finale issues inside the staged workflow", async () => {
    const valid = generateDeterministicPack(brief);
    const orphanClaimId = valid.claims[0]?.id;
    if (orphanClaimId === undefined) {
      throw new Error("Deterministic fixture did not include a claim to orphan.");
    }
    const broken = {
      ...valid,
      finalOutcomes: valid.finalOutcomes.map((finale) => ({
        ...finale,
        requiredClaimIds: finale.requiredClaimIds.filter((claimId) => claimId !== orphanClaimId)
      }))
    };
    expect(validateContentPack(broken).issues.map((issue) => issue.code)).toContain("design.claim_without_finale");

    const state = await runStagedGeneration({
      generator: {
        kind: "gemini",
        generatePack() {
          return Promise.resolve(broken);
        }
      },
      brief
    });

    expect(state.stageSummaries).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "final_validation", status: "failed" }),
      expect.objectContaining({ stage: "final_repair", status: "repaired", repairApplied: true })
    ]));
    expect(validateContentPack(state.pack).status).toBe("pass");
  });

  it("keeps Gemini optional for local tests", async () => {
    await expect(
      createGeminiUnavailableAdapter().generatePack(brief)
    ).rejects.toThrow("Gemini generation is not configured");
    await expect(
      createGeminiAdapter({ model: "gemini-2.5-pro" }).generatePack(brief)
    ).rejects.toThrow("Gemini generation is not configured");
  });

  it("adapts successful Gemini JSON into a validated pack with provenance", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      geminiResponse(JSON.stringify(geminiPack()))
    );
    const adapter = createGeminiAdapter({
      apiKey: "test-key",
      fetchImpl,
      model: "gemini-2.5-pro"
    });

    const pack = await adapter.generatePack(brief);

    expect(pack.provenance).toMatchObject({
      provider: "gemini",
      workflowVersion: "gemini-content-pack-v1:gemini-2.5-pro",
      promptRegistryVersion: "frontier-forge-prompts@0.1.0"
    });
    expect(validateContentPack(pack).status).toBe("pass");
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl.mock.calls[0]?.[0]).toEqual(expect.stringContaining("gemini-2.5-pro"));
    const rawBody = fetchImpl.mock.calls[0]?.[1]?.body;
    expect(typeof rawBody).toBe("string");
    const requestBody = JSON.parse(rawBody as string) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
      generationConfig: {
        responseMimeType?: string;
        responseJsonSchema?: {
          required?: string[];
          propertyOrdering?: string[];
        };
      };
    };
    expect(requestBody.generationConfig.responseMimeType).toBe("application/json");
    expect(requestBody.generationConfig.responseJsonSchema?.required).toEqual([
      "schemaVersion",
      "packId",
      "title",
      "brief",
      "crisis",
      "nodes",
      "edges",
      "activities",
      "environmentProps",
      "clues",
      "claims",
      "finalOutcomes",
      "recapAtoms",
      "storyBadges",
      "provenance"
    ]);
    expect(requestBody.generationConfig.responseJsonSchema?.propertyOrdering?.[0]).toBe("schemaVersion");
    expect(requestBody.contents[0]?.parts[0]?.text).toContain("Generation settings:");
    expect(requestBody.contents[0]?.parts[0]?.text).toContain("Validation contract:");
    expect(requestBody.contents[0]?.parts[0]?.text).toContain("Every claim must be granted by an addClaim effect");
  });

  it("includes generation settings and project context in the Gemini prompt", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      geminiResponse(JSON.stringify(geminiPack()))
    );
    const adapter = createGeminiAdapter({
      apiKey: "test-key",
      fetchImpl,
      model: "gemini-2.5-pro"
    });

    await adapter.generatePack(brief, {
      settings: {
        targetNodeCount: 8,
        targetActivityCount: 12,
        targetClueCount: 10,
        targetFinaleCount: 4,
        mustInclude: "a bell tower",
        avoid: "railroads",
        designNotes: "Keep scenes short."
      },
      project: {
        id: "project_prompt",
        name: "Prompt Project",
        worldBible: "The mine is under the old ridge.",
        styleBible: "Clear tactical options."
      }
    });

    const rawBody = fetchImpl.mock.calls[0]?.[1]?.body;
    const requestBody = JSON.parse(rawBody as string) as { contents: Array<{ parts: Array<{ text: string }> }> };
    const prompt = requestBody.contents[0]?.parts[0]?.text ?? "";
    expect(prompt).toContain('"targetNodeCount": 8');
    expect(prompt).toContain('"mustInclude": "a bell tower"');
    expect(prompt).toContain('"worldBible": "The mine is under the old ridge."');
    expect(prompt).toContain('"styleBible": "Clear tactical options."');
  });

  it("emits provider trace events for Gemini requests and parsed responses", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      geminiResponse(JSON.stringify(geminiPack()))
    );
    const requests: string[] = [];
    const responses: Array<{ status: number; ok: boolean; responseText: string }> = [];
    const parses: string[] = [];
    const adapter = createGeminiAdapter({
      apiKey: "test-key",
      fetchImpl,
      model: "gemini-2.5-pro"
    });

    await adapter.generatePack(brief, {
      trace: {
        recordProviderRequest(event) {
          requests.push(event.prompt);
        },
        recordProviderResponse(event) {
          responses.push(event);
        },
        recordProviderParse(event) {
          parses.push(event.stage);
        }
      }
    });

    expect(requests[0]).toContain("Generation settings:");
    expect(responses[0]).toMatchObject({ status: 200, ok: true });
    expect(responses[0]?.responseText).toContain("candidates");
    expect(parses).toContain("schema_passed");
  });

  it("retries retryable Gemini responses before succeeding", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(geminiResponse("{}", 503))
      .mockResolvedValueOnce(geminiResponse(JSON.stringify(geminiPack())));
    const adapter = createGeminiAdapter({
      apiKey: "test-key",
      fetchImpl,
      maxAttempts: 2,
      model: "gemini-2.5-pro",
      retryDelayMs: 0
    });

    await expect(adapter.generatePack(brief)).resolves.toMatchObject({
      provenance: { provider: "gemini" }
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("retries malformed Gemini output with feedback before succeeding", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(geminiResponse("{"))
      .mockResolvedValueOnce(geminiResponse(JSON.stringify({ title: "x" })))
      .mockResolvedValueOnce(geminiResponse(JSON.stringify(geminiPack())));
    const adapter = createGeminiAdapter({
      apiKey: "test-key",
      fetchImpl,
      maxAttempts: 3,
      model: "gemini-2.5-pro",
      retryDelayMs: 0
    });

    await expect(adapter.generatePack(brief)).resolves.toMatchObject({
      provenance: { provider: "gemini" }
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const thirdBody = JSON.parse(fetchImpl.mock.calls[2]?.[1]?.body as string) as { contents: Array<{ parts: Array<{ text: string }> }> };
    const prompt = thirdBody.contents[0]?.parts[0]?.text ?? "";
    expect(prompt).toContain("Previous attempt feedback");
    expect(prompt).toContain('"failureKind": "json_parse"');
    expect(prompt).toContain('"failureKind": "schema_invalid"');
  });

  it("does not retry non-retryable Gemini responses", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(geminiResponse("{}", 400));
    const adapter = createGeminiAdapter({
      apiKey: "test-key",
      fetchImpl,
      maxAttempts: 3,
      model: "gemini-2.5-pro",
      retryDelayMs: 0
    });

    await expect(adapter.generatePack(brief)).rejects.toMatchObject({
      status: 400,
      retryable: false
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("rejects malformed, schema-invalid, missing, and timed-out Gemini output", async () => {
    await expect(
      createGeminiAdapter({
        apiKey: "test-key",
        fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(geminiResponse("{")),
        model: "gemini-2.5-pro",
        maxAttempts: 1
      }).generatePack(brief)
    ).rejects.toThrow("Gemini response was not valid JSON");

    await expect(
      createGeminiAdapter({
        apiKey: "test-key",
        fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(geminiResponse(JSON.stringify({ title: "x" }))),
        model: "gemini-2.5-pro",
        maxAttempts: 1
      }).generatePack(brief)
    ).rejects.toThrow("Gemini response did not match the content pack schema");

    await expect(
      createGeminiAdapter({
        apiKey: "test-key",
        fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ candidates: [] }), { status: 200 })),
        model: "gemini-2.5-pro",
        maxAttempts: 1
      }).generatePack(brief)
    ).rejects.toThrow("Gemini response did not include JSON text");

    const abortingFetch = vi.fn<typeof fetch>((_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      })
    );
    await expect(
      createGeminiAdapter({
        apiKey: "test-key",
        fetchImpl: abortingFetch,
        model: "gemini-2.5-pro",
        timeoutMs: 1,
        maxAttempts: 1
      }).generatePack(brief)
    ).rejects.toBeInstanceOf(GeminiGenerationError);
  });
});

function geminiResponse(text: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text }]
          }
        }
      ]
    }),
    { status }
  );
}

function geminiPack() {
  const pack = generateDeterministicPack(brief);
  return {
    ...pack,
    packId: "gemini_singing_mine_pack",
    title: "Gemini Singing Mine",
    nodes: pack.nodes.map((node) =>
      node.id === "mine"
        ? { ...node, title: "Echoing Mine" }
        : node
    ),
    provenance: {
      provider: "gemini",
      workflowVersion: "gemini-test-output",
      promptRegistryVersion: "frontier-forge-prompts@0.1.0",
      generatedAt: new Date("2026-05-20T00:00:00.000Z").toISOString()
    }
  };
}
