export type PromptMetadata = {
  readonly key: string;
  readonly version: string;
  readonly purpose: string;
  readonly outputContract: string;
};

export type WorkflowNodeMetadata = {
  readonly key: string;
  readonly promptKey: string;
  readonly order: number;
  readonly purpose: string;
  readonly humanReviewAfter: boolean;
};

export type RepairPolicy = {
  readonly maxAttempts: number;
  readonly issueCode: string;
  readonly strategy: string;
};

export const PROMPT_REGISTRY_VERSION = "frontier-forge-prompts-0.1.0" as const;
export const MAX_REPAIR_ATTEMPTS = 3 as const;

export const BASE_PROMPT_REGISTRY: readonly PromptMetadata[] = [
  {
    key: "brief.parser",
    version: "0.1.0",
    purpose: "Normalize an author brief into structured crisis-planning inputs.",
    outputContract: "AdventureBrief"
  },
  {
    key: "crisis.architect",
    version: "0.1.0",
    purpose: "Draft crisis stakes, threat clock, and finale pressure.",
    outputContract: "Crisis"
  },
  {
    key: "graph.designer",
    version: "0.1.0",
    purpose: "Create playable map nodes and graph edges.",
    outputContract: "MapNode[] + GraphEdge[]"
  },
  {
    key: "activity.designer",
    version: "0.1.0",
    purpose: "Create activities with options, failure progress, and recap effects.",
    outputContract: "NodeActivity[]"
  },
  {
    key: "prop.clue.claim.designer",
    version: "0.1.0",
    purpose: "Create environment props, clues, claims, and claim evidence links.",
    outputContract: "EnvironmentProp[] + Clue[] + Claim[]"
  },
  {
    key: "finale.recap.designer",
    version: "0.1.0",
    purpose: "Create finales, recap atoms, and story badges.",
    outputContract: "FinalOutcome[] + RecapAtom[] + StoryBadge[]"
  },
  {
    key: "critic.repair",
    version: "0.1.0",
    purpose: "Repair validation issues without changing approved product boundaries.",
    outputContract: "ContentPack"
  }
];

export const PRODUCT_WORKFLOW_NODES: readonly WorkflowNodeMetadata[] = [
  { key: "parseBrief", promptKey: "brief.parser", order: 10, purpose: "Parse and normalize the brief.", humanReviewAfter: false },
  { key: "crisisArchitect", promptKey: "crisis.architect", order: 20, purpose: "Draft crisis and stakes.", humanReviewAfter: false },
  { key: "mapDesigner", promptKey: "graph.designer", order: 30, purpose: "Draft graph nodes and edges.", humanReviewAfter: false },
  { key: "activityDesigner", promptKey: "activity.designer", order: 40, purpose: "Draft activities and outcomes.", humanReviewAfter: false },
  { key: "propClueClaimDesigner", promptKey: "prop.clue.claim.designer", order: 50, purpose: "Draft props, clues, and claims.", humanReviewAfter: false },
  { key: "finaleRecapDesigner", promptKey: "finale.recap.designer", order: 60, purpose: "Draft endings and chronicles.", humanReviewAfter: true },
  { key: "criticRepair", promptKey: "critic.repair", order: 70, purpose: "Repair validator issues.", humanReviewAfter: true }
];

export const PRODUCT_REPAIR_POLICIES: readonly RepairPolicy[] = [
  {
    maxAttempts: MAX_REPAIR_ATTEMPTS,
    issueCode: "graph.dead_end_node",
    strategy: "Add an outgoing edge to a reachable finale path or convert the node into a finale."
  },
  {
    maxAttempts: MAX_REPAIR_ATTEMPTS,
    issueCode: "design.failure_dead_end",
    strategy: "Add threat, costly progress, unlock, time advance, enemy movement, or finale modifier on failure."
  },
  {
    maxAttempts: MAX_REPAIR_ATTEMPTS,
    issueCode: "design.conflict_without_environment",
    strategy: "Attach at least two usable environment props with state transitions to the conflict."
  },
  {
    maxAttempts: MAX_REPAIR_ATTEMPTS,
    issueCode: "design.claim_without_finale",
    strategy: "Reference the claim from at least one final outcome."
  }
];
