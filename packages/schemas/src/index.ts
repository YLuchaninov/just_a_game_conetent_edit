import { z } from "zod";

export const CONTENT_PACK_SCHEMA_VERSION = "0.4.0" as const;

const idPattern = /^[a-z][a-z0-9_-]*$/;

export const EntityIdSchema = z.string().min(1).regex(idPattern);

export const AdventureBriefSchema = z.object({
  title: z.string().min(3).max(120),
  premise: z.string().min(10).max(2_000),
  tone: z.string().min(3).max(80).default("frontier mystery"),
  playerLevel: z.coerce.number().int().min(1).max(20).default(1),
  targetRunMinutes: z.coerce.number().int().min(20).max(240).default(90)
});

export const GenerationSettingsSchema = z.object({
  targetNodeCount: z.coerce.number().int().min(3).max(20).default(7),
  targetActivityCount: z.coerce.number().int().min(3).max(40).default(10),
  targetClueCount: z.coerce.number().int().min(3).max(40).default(8),
  targetFinaleCount: z.coerce.number().int().min(1).max(8).default(3),
  mustInclude: z.string().max(1_000).default(""),
  avoid: z.string().max(1_000).default(""),
  designNotes: z.string().max(2_000).default("")
});

export const MapNodeSchema = z.object({
  id: EntityIdSchema,
  title: z.string().min(1),
  kind: z.enum(["start", "investigation", "conflict", "finale"]),
  description: z.string().min(1)
});

export const GraphEdgeSchema = z.object({
  from: EntityIdSchema,
  to: EntityIdSchema,
  condition: z.string().min(1).optional()
});

export const CrisisSchema = z.object({
  id: EntityIdSchema,
  title: z.string().min(1),
  threat: z.string().min(1),
  clock: z.object({
    current: z.number().int().min(0).default(0),
    max: z.number().int().min(1).default(6)
  }),
  stakes: z.array(z.string().min(1)).min(1)
});

export const EffectSchema = z.object({
  type: z.enum([
    "threat",
    "unlockNode",
    "unlockClue",
    "addClaim",
    "recap",
    "finaleModifier",
    "costlyProgress",
    "advanceTime",
    "enemyMoves"
  ]),
  targetId: EntityIdSchema.optional(),
  value: z.number().int().optional(),
  text: z.string().min(1).optional()
});

export const ActivityOptionSchema = z.object({
  id: EntityIdSchema,
  label: z.string().min(1),
  approach: z
    .enum(["force", "social", "stealth", "technical", "exploration"])
    .default("technical"),
  check: z.string().min(1).optional(),
  successEffects: z.array(EffectSchema).min(1),
  failureEffects: z.array(EffectSchema).min(1)
});

export const NodeActivitySchema = z.object({
  id: EntityIdSchema,
  nodeId: EntityIdSchema,
  type: z.enum(["investigation", "social", "conflict", "travel", "finale"]),
  title: z.string().min(1),
  stake: z.string().min(1),
  actor: z.string().min(1),
  environmentPropIds: z.array(EntityIdSchema).default([]),
  options: z.array(ActivityOptionSchema).min(1)
});

export const ClueSchema = z.object({
  id: EntityIdSchema,
  title: z.string().min(1),
  reveals: z.string().min(1),
  supportsClaimIds: z.array(EntityIdSchema).default([])
});

export const ClaimSchema = z.object({
  id: EntityIdSchema,
  title: z.string().min(1),
  statement: z.string().min(1),
  sourceClueIds: z.array(EntityIdSchema).default([])
});

export const FinalOutcomeSchema = z.object({
  id: EntityIdSchema,
  title: z.string().min(1),
  requiredClaimIds: z.array(EntityIdSchema).default([]),
  consequenceLevel: z.enum(["best", "mixed", "costly"]).default("mixed"),
  recapAtomIds: z.array(EntityIdSchema).default([]),
  summary: z.string().min(1)
});

export const RecapAtomSchema = z.object({
  id: EntityIdSchema,
  trigger: z.string().min(1),
  text: z.string().min(1)
});

export const EnvironmentPropSchema = z.object({
  id: EntityIdSchema,
  nodeId: EntityIdSchema,
  kind: z.enum([
    "cover",
    "throwable",
    "breakable",
    "hazard",
    "mechanism",
    "high_ground",
    "darkness",
    "ritual_object",
    "resource_cache",
    "npc_objective",
    "escape_route",
    "unstable_structure"
  ]),
  title: z.string().min(1),
  stateTransitions: z
    .array(
      z.object({
        from: z.string().min(1),
        to: z.string().min(1),
        trigger: z.string().min(1),
        effect: z.string().min(1)
      })
    )
    .default([])
});

export const StoryBadgeSchema = z.object({
  id: EntityIdSchema,
  title: z.string().min(1),
  unlockCondition: z.string().min(1)
});

export const GenerationProvenanceSchema = z.object({
  provider: z.enum(["deterministic", "gemini"]).default("deterministic"),
  workflowVersion: z.string().min(1).default("deterministic-v1"),
  promptRegistryVersion: z.string().min(1).default("none"),
  generatedAt: z.string().datetime()
});

export const ContentPackSchema = z.object({
  schemaVersion: z.literal(CONTENT_PACK_SCHEMA_VERSION),
  packId: EntityIdSchema,
  title: z.string().min(1),
  brief: AdventureBriefSchema,
  crisis: CrisisSchema,
  nodes: z.array(MapNodeSchema).min(1),
  edges: z.array(GraphEdgeSchema),
  activities: z.array(NodeActivitySchema).min(1),
  environmentProps: z.array(EnvironmentPropSchema).default([]),
  clues: z.array(ClueSchema).min(1),
  claims: z.array(ClaimSchema).min(1),
  finalOutcomes: z.array(FinalOutcomeSchema).min(1),
  recapAtoms: z.array(RecapAtomSchema).min(1),
  storyBadges: z.array(StoryBadgeSchema).default([]),
  provenance: GenerationProvenanceSchema
});

export const ValidationIssueSchema = z.object({
  code: z.string().min(1),
  severity: z.enum(["critical", "error", "warning", "info"]),
  message: z.string().min(1),
  entityId: EntityIdSchema.optional(),
  suggestion: z.string().min(1).optional()
});

export const ValidationReportSchema = z.object({
  status: z.enum(["pass", "fail"]),
  score: z.number().int().min(0).max(100),
  categoryScores: z
    .object({
      schema: z.number().int().min(0).max(100),
      references: z.number().int().min(0).max(100),
      graph: z.number().int().min(0).max(100),
      design: z.number().int().min(0).max(100),
      exportReadiness: z.number().int().min(0).max(100)
    })
    .optional(),
  issues: z.array(ValidationIssueSchema),
  checkedAt: z.string().datetime()
});

export const SimulationSummarySchema = z.object({
  runs: z.number().int().positive(),
  completionRate: z.number().min(0).max(1),
  visitedNodeIds: z.array(EntityIdSchema),
  reachedFinalOutcomeIds: z.array(EntityIdSchema),
  pathCoverage: z.number().min(0).max(1),
  finaleDistribution: z.array(
    z.object({
      outcomeId: EntityIdSchema,
      count: z.number().int().nonnegative(),
      percentage: z.number().min(0).max(1)
    })
  ),
  eventTrace: z.array(
    z.object({
      run: z.number().int().positive(),
      step: z.number().int().nonnegative(),
      nodeId: EntityIdSchema,
      event: z.string().min(1)
    })
  ),
  warnings: z.array(z.string().min(1)).default([]),
  averageThreat: z.number().min(0),
  generatedAt: z.string().datetime()
});

export const ExportManifestSchema = z.object({
  exportId: EntityIdSchema,
  packId: EntityIdSchema,
  schemaVersion: z.literal(CONTENT_PACK_SCHEMA_VERSION),
  generatedAt: z.string().datetime(),
  files: z.array(
    z.object({
      path: z.string().min(1),
      sha256: z.string().min(1),
      bytes: z.number().int().nonnegative()
    })
  )
});

export type ContentPackSchemaVersion = typeof CONTENT_PACK_SCHEMA_VERSION;
export type AdventureBrief = z.infer<typeof AdventureBriefSchema>;
export type GenerationSettings = z.infer<typeof GenerationSettingsSchema>;
export type Crisis = z.infer<typeof CrisisSchema>;
export type ContentPack = z.infer<typeof ContentPackSchema>;
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;
export type ValidationReport = z.infer<typeof ValidationReportSchema>;
export type SimulationSummary = z.infer<typeof SimulationSummarySchema>;
export type ExportManifest = z.infer<typeof ExportManifestSchema>;
export type StoryBadge = z.infer<typeof StoryBadgeSchema>;
export type GenerationProvenance = z.infer<typeof GenerationProvenanceSchema>;

export type HealthSchemaSummary = {
  readonly contentPackSchemaVersion: ContentPackSchemaVersion;
};

export function getHealthSchemaSummary(): HealthSchemaSummary {
  return {
    contentPackSchemaVersion: CONTENT_PACK_SCHEMA_VERSION
  };
}
