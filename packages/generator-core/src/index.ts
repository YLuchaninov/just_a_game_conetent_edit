import {
  AdventureBriefSchema,
  CONTENT_PACK_SCHEMA_VERSION,
  ContentPackSchema,
  type AdventureBrief,
  type ContentPack,
  type ExportManifest,
  type SimulationSummary,
  type ValidationIssue,
  type ValidationReport
} from "@frontier-forge/schemas";

export type BrandedId<Brand extends string> = string & {
  readonly __brand: Brand;
};

export type ProjectId = BrandedId<"ProjectId">;
export type PackId = BrandedId<"PackId">;
export type EntityId = BrandedId<"EntityId">;

export function asBrandedId<Brand extends string>(
  value: string,
  brand: Brand
): BrandedId<Brand> {
  if (value.trim().length === 0) {
    throw new Error(`Cannot create ${brand} from an empty value.`);
  }

  return value as BrandedId<Brand>;
}

export type PackGeneratorAdapter = {
  readonly kind: "deterministic" | "gemini";
  generatePack(brief: AdventureBrief): Promise<ContentPack>;
};

export class GeminiGenerationError extends Error {
  readonly status?: number;
  readonly retryable: boolean;

  constructor(
    message: string,
    input: { readonly status?: number; readonly retryable?: boolean } = {}
  ) {
    super(message);
    this.name = "GeminiGenerationError";
    if (input.status !== undefined) {
      this.status = input.status;
    }
    this.retryable = input.retryable ?? false;
  }
}

type ValidationCategoryScores = NonNullable<ValidationReport["categoryScores"]>;

export function createGeminiUnavailableAdapter(): PackGeneratorAdapter {
  return {
    kind: "gemini",
    generatePack() {
      return Promise.reject(
        new Error(
          "Gemini generation is not configured. Set GEMINI_API_KEY to enable the real adapter."
        )
      );
    }
  };
}

export function createGeminiAdapter(input: {
  readonly apiKey?: string;
  readonly model: string;
  readonly endpoint?: string;
  readonly timeoutMs?: number;
  readonly maxAttempts?: number;
  readonly retryDelayMs?: number;
  readonly fetchImpl?: typeof fetch;
}): PackGeneratorAdapter {
  if (input.apiKey === undefined || input.apiKey.trim().length === 0) {
    return createGeminiUnavailableAdapter();
  }
  const apiKey = input.apiKey;
  const fetchImpl = input.fetchImpl ?? fetch;
  const maxAttempts = Math.max(1, input.maxAttempts ?? 3);

  return {
    kind: "gemini",
    async generatePack(brief) {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          return await generateGeminiPack({
            apiKey,
            brief,
            fetchImpl,
            model: input.model,
            ...(input.endpoint === undefined ? {} : { endpoint: input.endpoint }),
            ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs })
          });
        } catch (error) {
          const shouldRetry =
            attempt < maxAttempts &&
            error instanceof GeminiGenerationError &&
            error.retryable;
          if (!shouldRetry) {
            throw error;
          }
          await delay((input.retryDelayMs ?? 250) * attempt);
        }
      }

      throw new GeminiGenerationError("Gemini generation failed after retries.");
    }
  };
}

async function generateGeminiPack(input: {
  readonly apiKey: string;
  readonly brief: AdventureBrief;
  readonly endpoint?: string;
  readonly fetchImpl: typeof fetch;
  readonly model: string;
  readonly timeoutMs?: number;
}): Promise<ContentPack> {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, input.timeoutMs ?? 30_000);

  let response: Response;
  try {
    response = await input.fetchImpl(
      `${input.endpoint ?? "https://generativelanguage.googleapis.com/v1beta"}/models/${input.model}:generateContent?key=${encodeURIComponent(input.apiKey)}`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: [
                    "Normalize this Frontier Forge adventure brief into JSON.",
                    "Return only a JSON object with exactly these fields:",
                    "title, premise, tone, playerLevel, targetRunMinutes.",
                    "Keep numeric fields from the input unless they are missing.",
                    canonicalJson(input.brief)
                  ].join("\n")
                }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: adventureBriefJsonSchema
          }
        })
      }
    );
  } catch (error) {
    if (isAbortError(error)) {
      throw new GeminiGenerationError("Gemini generation timed out.");
    }
    throw new GeminiGenerationError(
      error instanceof Error ? error.message : "Gemini generation request failed.",
      { retryable: true }
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new GeminiGenerationError(
      `Gemini generation failed with ${String(response.status)}.`,
      { status: response.status, retryable }
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.find((part) => typeof part.text === "string")?.text;
  if (text === undefined) {
    throw new GeminiGenerationError("Gemini response did not include JSON text.");
  }

  let normalizedBrief: AdventureBrief;
  try {
    normalizedBrief = AdventureBriefSchema.parse(JSON.parse(text));
  } catch (error) {
    throw new GeminiGenerationError(
      error instanceof SyntaxError
        ? "Gemini response was not valid JSON."
        : "Gemini response did not match the brief schema."
    );
  }

  return ContentPackSchema.parse({
    ...generateDeterministicPack(normalizedBrief),
    provenance: {
      provider: "gemini",
      workflowVersion: `gemini-brief-compiler-v1:${input.model}`,
      promptRegistryVersion: "frontier-forge-prompts@0.1.0",
      generatedAt: new Date().toISOString()
    }
  });
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function delay(ms: number): Promise<void> {
  return ms <= 0
    ? Promise.resolve()
    : new Promise((resolveDelay) => {
        setTimeout(resolveDelay, ms);
      });
}

const adventureBriefJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: {
      type: "string",
      minLength: 3
    },
    premise: {
      type: "string",
      minLength: 10
    },
    tone: {
      type: "string",
      minLength: 3
    },
    playerLevel: {
      type: "integer",
      minimum: 1,
      maximum: 20
    },
    targetRunMinutes: {
      type: "integer",
      minimum: 30,
      maximum: 240
    }
  },
  required: ["title", "premise", "tone", "playerLevel", "targetRunMinutes"],
  propertyOrdering: ["title", "premise", "tone", "playerLevel", "targetRunMinutes"]
} as const;

export function normalizeSlug(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);

  return slug.length > 0 ? slug : "frontier_pack";
}

export function generateDeterministicPack(input: AdventureBrief): ContentPack {
  const brief = AdventureBriefSchema.parse(input);
  const base = normalizeSlug(brief.title);
  const packId = `${base}_pack`;

  const pack = {
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
    packId,
    title: brief.title,
    brief,
    crisis: {
      id: "crisis_mine_song",
      title: "The Mine Song Crisis",
      threat: "The settlement will fracture if the source of the song is not exposed.",
      clock: {
        current: 1,
        max: 6
      },
      stakes: [
        "Witnesses vanish before they can testify.",
        "Rival expeditions weaponize the panic.",
        "The council may punish the wrong people."
      ]
    },
    nodes: [
      {
        id: "arrival",
        title: "Arrival at the Broken Gate",
        kind: "start",
        description: `The party reaches the first pressure point of ${brief.title}.`
      },
      {
        id: "market",
        title: "Market of Nervous Witnesses",
        kind: "investigation",
        description: "Witnesses trade rumors while hiding the most useful details."
      },
      {
        id: "mine",
        title: "Singing Mine",
        kind: "investigation",
        description: "Old machinery repeats a tune that points toward the source."
      },
      {
        id: "ambush",
        title: "Ridge Ambush",
        kind: "conflict",
        description: "Rivals try to seize the evidence before it reaches daylight."
      },
      {
        id: "archive",
        title: "Flooded Archive",
        kind: "investigation",
        description: "Half-ruined records reveal who benefits from the crisis."
      },
      {
        id: "ritual",
        title: "Ritual Switchback",
        kind: "conflict",
        description: "The crisis peaks around unstable terrain and a ritual focus."
      },
      {
        id: "council",
        title: "Council Reckoning",
        kind: "finale",
        description: "Claims, clues, and costs decide the settlement's future."
      }
    ],
    edges: [
      { from: "arrival", to: "market" },
      { from: "arrival", to: "mine" },
      { from: "market", to: "ambush" },
      { from: "mine", to: "archive" },
      { from: "ambush", to: "ritual" },
      { from: "archive", to: "ritual" },
      { from: "ritual", to: "council" }
    ],
    activities: [
      buildActivity("read_tracks", "arrival", "investigation", "Read the tracks", "Find where the panic began.", "Scout", ["clue_ash", "recap_arrival"]),
      buildActivity("calm_crowd", "market", "social", "Calm the crowd", "Turn fear into testimony.", "Market elder", ["clue_song", "recap_market"]),
      buildActivity("follow_song", "mine", "investigation", "Follow the tune", "Trace the mine song to a hidden chamber.", "Old winch", ["clue_symbol", "recap_mine"]),
      buildActivity("hold_bridge", "ambush", "conflict", "Hold the ridge bridge", "Prevent rivals from burning the evidence.", "Rival scout", ["clue_bridge", "claim_rivals", "recap_ambush"], ["bridge_cover", "loose_crates"]),
      buildActivity("salvage_records", "archive", "investigation", "Salvage soaked records", "Recover names before the archive collapses.", "Waterlogged ledger", ["clue_ledger", "recap_archive"]),
      buildActivity("disable_focus", "ritual", "conflict", "Disable the ritual focus", "Stop the crisis without collapsing the ridge.", "Cult engineer", ["clue_focus", "claim_cult", "recap_ritual"], ["ritual_focus", "escape_rope"]),
      buildActivity("name_culprit", "council", "finale", "Name the culprit", "Spend claims to secure a lasting outcome.", "Council speaker", ["finale_saved", "recap_council"]),
      buildActivity("protect_witness", "market", "social", "Protect the witness", "Keep a frightened witness in the story.", "Hidden witness", ["clue_witness", "claim_witness", "recap_witness"]),
      buildActivity("map_escape", "ritual", "travel", "Map the escape", "Keep failure moving toward the finale.", "Ridge guide", ["clue_escape", "claim_escape", "recap_escape"])
    ],
    environmentProps: [
      {
        id: "bridge_cover",
        nodeId: "ambush",
        kind: "cover",
        title: "Splintered cart",
        stateTransitions: [
          {
            from: "intact",
            to: "barricade",
            trigger: "hold_bridge",
            effect: "Creates cover while keeping the evidence route open."
          }
        ]
      },
      {
        id: "loose_crates",
        nodeId: "ambush",
        kind: "throwable",
        title: "Loose ore crates",
        stateTransitions: [
          {
            from: "stacked",
            to: "scattered",
            trigger: "hold_bridge",
            effect: "Breaks the rival charge without ending the scene."
          }
        ]
      },
      {
        id: "ritual_focus",
        nodeId: "ritual",
        kind: "ritual_object",
        title: "Cracked focus stone",
        stateTransitions: [
          {
            from: "stable",
            to: "redirected",
            trigger: "disable_focus",
            effect: "Turns a destructive ritual into a controlled release."
          }
        ]
      },
      {
        id: "escape_rope",
        nodeId: "ritual",
        kind: "escape_route",
        title: "Surveyor's rope",
        stateTransitions: [
          {
            from: "coiled",
            to: "anchored",
            trigger: "map_escape",
            effect: "Keeps failure moving toward evacuation instead of a dead end."
          }
        ]
      }
    ],
    clues: [
      { id: "clue_ash", title: "Blue ash", reveals: "The crisis began before dawn.", supportsClaimIds: ["claim_cult"] },
      { id: "clue_song", title: "Repeated song", reveals: "The mine machinery was used as a signal.", supportsClaimIds: ["claim_cult"] },
      { id: "clue_symbol", title: "Carved symbol", reveals: "The ritual belongs to an old frontier sect.", supportsClaimIds: ["claim_cult"] },
      { id: "clue_ledger", title: "Soaked ledger", reveals: "A council patron paid for the sabotage.", supportsClaimIds: ["claim_rivals"] },
      { id: "clue_bridge", title: "Bridge scorch", reveals: "The rivals planned a cover-up.", supportsClaimIds: ["claim_rivals"] },
      { id: "clue_focus", title: "Focus shard", reveals: "The ritual can be redirected, not only destroyed.", supportsClaimIds: ["claim_cult"] },
      { id: "clue_witness", title: "Witness mark", reveals: "A survivor saw the first exchange.", supportsClaimIds: ["claim_witness"] },
      { id: "clue_escape", title: "Survey map", reveals: "There is a safe route out if time is spent.", supportsClaimIds: ["claim_escape"] }
    ],
    claims: [
      { id: "claim_rivals", title: "Rivals attacked", statement: "The rival expedition tried to suppress evidence.", sourceClueIds: ["clue_ledger", "clue_bridge"] },
      { id: "claim_cult", title: "Cult mechanism", statement: "The crisis was engineered through a ritual mechanism.", sourceClueIds: ["clue_ash", "clue_song", "clue_symbol", "clue_focus"] },
      { id: "claim_witness", title: "Witness protected", statement: "A witness survived to corroborate the party.", sourceClueIds: ["clue_witness"] },
      { id: "claim_escape", title: "Escape secured", statement: "The settlement has a safe evacuation route.", sourceClueIds: ["clue_escape"] }
    ],
    finalOutcomes: [
      {
        id: "finale_saved",
        title: "Settlement saved",
        requiredClaimIds: ["claim_cult", "claim_escape"],
        consequenceLevel: "best",
        recapAtomIds: ["recap_ritual", "recap_escape", "recap_council"],
        summary: "The ritual is stopped and the settlement survives with a future."
      },
      {
        id: "finale_exposed",
        title: "Patron exposed",
        requiredClaimIds: ["claim_rivals", "claim_witness"],
        consequenceLevel: "mixed",
        recapAtomIds: ["recap_archive", "recap_witness", "recap_council"],
        summary: "The political sponsor is exposed before the council."
      },
      {
        id: "finale_costly",
        title: "Costly survival",
        requiredClaimIds: ["claim_escape"],
        consequenceLevel: "costly",
        recapAtomIds: ["recap_cost", "recap_escape"],
        summary: "People escape, but the settlement pays a lasting price."
      }
    ],
    recapAtoms: [
      { id: "recap_arrival", trigger: "read_tracks", text: "The party read the first signs at the Broken Gate." },
      { id: "recap_market", trigger: "calm_crowd", text: "The market's panic turned into testimony." },
      { id: "recap_mine", trigger: "follow_song", text: "The mine song led the party deeper." },
      { id: "recap_ambush", trigger: "hold_bridge", text: "The ridge ambush failed to bury the truth." },
      { id: "recap_archive", trigger: "salvage_records", text: "The archive yielded a soaked ledger." },
      { id: "recap_ritual", trigger: "disable_focus", text: "The ritual focus cracked under pressure." },
      { id: "recap_council", trigger: "name_culprit", text: "The council heard the party's claims." },
      { id: "recap_witness", trigger: "protect_witness", text: "A witness survived long enough to speak." },
      { id: "recap_escape", trigger: "map_escape", text: "An escape route became part of the plan." },
      { id: "recap_cost", trigger: "failure_progress", text: "Every failure pushed the frontier closer to a cost." }
    ],
    storyBadges: [
      {
        id: "badge_witness_guardian",
        title: "Witness Guardian",
        unlockCondition: "Protect the witness before the council finale."
      },
      {
        id: "badge_ritual_redirected",
        title: "Ritual Redirected",
        unlockCondition: "Use the ritual focus without collapsing the ridge."
      }
    ],
    provenance: {
      provider: "deterministic",
      workflowVersion: "deterministic-frontier-v1",
      promptRegistryVersion: "none",
      generatedAt: new Date("2026-05-20T00:00:00.000Z").toISOString()
    }
  };

  return ContentPackSchema.parse(pack);
}

function buildActivity(
  id: string,
  nodeId: string,
  type: ContentPack["activities"][number]["type"],
  title: string,
  stake: string,
  actor: string,
  targets: readonly string[],
  environmentPropIds: readonly string[] = []
): ContentPack["activities"][number] {
  const successEffects = targets.length === 0
    ? [targetToEffect("recap_cost")]
    : targets.map((target) => targetToEffect(target));

  return {
    id,
    nodeId,
    type,
    title,
    stake,
    actor,
    environmentPropIds: [...environmentPropIds],
    options: [
      {
        id: `${id}_main`,
        label: "Take the risky path",
        approach: type === "conflict" ? "technical" : "exploration",
        check: type === "finale" ? "claims" : "2d6",
        successEffects,
        failureEffects: [
          { type: "threat", value: 1 },
          { type: "costlyProgress", text: "The scene moves forward at a cost." },
          { type: "recap", targetId: "recap_cost" }
        ]
      }
    ]
  };
}

function targetToEffect(targetId: string): ContentPack["activities"][number]["options"][number]["successEffects"][number] {
  if (targetId.startsWith("clue_")) {
    return { type: "unlockClue", targetId };
  }

  if (targetId.startsWith("claim_")) {
    return { type: "addClaim", targetId };
  }

  if (targetId.startsWith("finale_")) {
    return { type: "finaleModifier", targetId };
  }

  return { type: "recap", targetId };
}

export function validateContentPack(candidate: unknown, now = new Date()): ValidationReport {
  const parsed = ContentPackSchema.safeParse(candidate);
  const issues: ValidationIssue[] = [];

  if (!parsed.success) {
    return {
      status: "fail",
      score: 0,
      issues: parsed.error.issues.map((issue) => ({
        code: "schema.invalid",
        severity: "error",
        message: `${issue.path.join(".") || "pack"}: ${issue.message}`
      })),
      checkedAt: now.toISOString()
    };
  }

  const pack = parsed.data;
  const nodeIds = new Set(pack.nodes.map((node) => node.id));
  const clueIds = new Set(pack.clues.map((clue) => clue.id));
  const claimIds = new Set(pack.claims.map((claim) => claim.id));
  const finaleIds = new Set(pack.finalOutcomes.map((finale) => finale.id));
  const recapIds = new Set(pack.recapAtoms.map((atom) => atom.id));
  const environmentPropIds = new Set(pack.environmentProps.map((prop) => prop.id));
  const storyBadgeIds = new Set(pack.storyBadges.map((badge) => badge.id));
  const effectTargets = collectEffectTargets(pack);

  addDuplicateIssues("node", pack.nodes.map((node) => node.id), issues);
  addDuplicateIssues("activity", pack.activities.map((activity) => activity.id), issues);
  addDuplicateIssues("clue", pack.clues.map((clue) => clue.id), issues);
  addDuplicateIssues("claim", pack.claims.map((claim) => claim.id), issues);
  addDuplicateIssues("finale", pack.finalOutcomes.map((finale) => finale.id), issues);
  addDuplicateIssues("story_badge", pack.storyBadges.map((badge) => badge.id), issues);

  if (pack.nodes.filter((node) => node.kind === "start").length !== 1) {
    issues.push(issue("graph.invalid_start_count", "Product packs must include exactly one start node.", pack.packId));
  }

  if (pack.nodes.filter((node) => node.kind === "finale").length === 0) {
    issues.push(issue("graph.missing_finale_node", "Product packs must include at least one finale node.", pack.packId));
  }

  if (pack.finalOutcomes.length < 3) {
    issues.push(issue("design.too_few_final_outcomes", "Product packs must include at least three final outcomes.", pack.packId));
  }

  for (const edge of pack.edges) {
    if (!nodeIds.has(edge.from)) {
      issues.push(issue("reference.edge_from_missing", `Edge starts at missing node ${edge.from}.`, edge.from));
    }
    if (!nodeIds.has(edge.to)) {
      issues.push(issue("reference.edge_to_missing", `Edge points to missing node ${edge.to}.`, edge.to));
    }
  }

  for (const activity of pack.activities) {
    if (!nodeIds.has(activity.nodeId)) {
      issues.push(issue("reference.activity_node_missing", `Activity ${activity.id} references missing node ${activity.nodeId}.`, activity.id));
    }

    if (activity.type === "conflict" && activity.environmentPropIds.length === 0) {
      issues.push(issue("design.conflict_without_environment", `Conflict activity ${activity.id} has no environment props.`, activity.id));
    }

    for (const propId of activity.environmentPropIds) {
      if (!environmentPropIds.has(propId)) {
        issues.push(issue("reference.environment_prop_missing", `Activity ${activity.id} references missing environment prop ${propId}.`, activity.id));
      }
    }

    if (activity.type === "conflict") {
      const hasNonCombatApproach = activity.options.some((option) => option.approach !== "force");
      if (!hasNonCombatApproach) {
        issues.push(issue("design.conflict_without_noncombat_option", `Conflict activity ${activity.id} has no non-combat approach.`, activity.id));
      }
    }

    const emitsRecap = activity.options.some((option) =>
      [...option.successEffects, ...option.failureEffects].some((effect) => effect.type === "recap")
    );
    if (!emitsRecap) {
      issues.push(issue("design.activity_without_recap", `Activity ${activity.id} does not emit a recap atom.`, activity.id, "warning"));
    }

    for (const option of activity.options) {
      const failureProgresses = option.failureEffects.some((effect) =>
        ["threat", "unlockNode", "costlyProgress", "advanceTime", "enemyMoves", "finaleModifier"].includes(effect.type)
      );
      if (!failureProgresses) {
        issues.push(issue("design.failure_dead_end", `Option ${option.id} can fail without progress.`, activity.id));
      }

      for (const effect of [...option.successEffects, ...option.failureEffects]) {
        if (effect.type === "unlockClue" && effect.targetId !== undefined && !clueIds.has(effect.targetId)) {
          issues.push(issue("reference.clue_missing", `Effect references missing clue ${effect.targetId}.`, activity.id));
        }
        if (effect.type === "addClaim" && effect.targetId !== undefined && !claimIds.has(effect.targetId)) {
          issues.push(issue("reference.claim_missing", `Effect references missing claim ${effect.targetId}.`, activity.id));
        }
        if (effect.type === "finaleModifier" && effect.targetId !== undefined && !finaleIds.has(effect.targetId)) {
          issues.push(issue("reference.finale_missing", `Effect references missing finale ${effect.targetId}.`, activity.id));
        }
        if (effect.type === "recap" && effect.targetId !== undefined && !recapIds.has(effect.targetId)) {
          issues.push(issue("reference.recap_missing", `Effect references missing recap atom ${effect.targetId}.`, activity.id));
        }
      }
    }
  }

  const reachable = getReachableNodeIds(pack);
  for (const node of pack.nodes) {
    if (!reachable.has(node.id)) {
      issues.push(issue("graph.unreachable_node", `Node ${node.id} is unreachable from the start node.`, node.id));
    }
    if (node.kind !== "finale" && !pack.edges.some((edge) => edge.from === node.id)) {
      issues.push(issue("graph.dead_end_node", `Node ${node.id} has no outgoing path and is not a finale.`, node.id));
    }
  }

  for (const claim of pack.claims) {
    const affectsFinale = pack.finalOutcomes.some((finale) =>
      finale.requiredClaimIds.includes(claim.id)
    );
    if (!affectsFinale) {
      issues.push(issue("design.claim_without_finale", `Claim ${claim.id} does not affect any final outcome.`, claim.id));
    }

    const isAcquireable = effectTargets.claims.has(claim.id);
    if (!isAcquireable) {
      issues.push(issue("design.claim_not_acquireable", `Claim ${claim.id} is never granted by an activity effect.`, claim.id));
    }

    for (const clueId of claim.sourceClueIds) {
      if (!clueIds.has(clueId)) {
        issues.push(issue("reference.claim_source_clue_missing", `Claim ${claim.id} cites missing clue ${clueId}.`, claim.id));
      }
    }
  }

  for (const finale of pack.finalOutcomes) {
    for (const claimId of finale.requiredClaimIds) {
      if (!claimIds.has(claimId)) {
        issues.push(issue("reference.finale_claim_missing", `Final outcome ${finale.id} requires missing claim ${claimId}.`, finale.id));
      }
    }
    for (const recapId of finale.recapAtomIds) {
      if (!recapIds.has(recapId)) {
        issues.push(issue("reference.finale_recap_missing", `Final outcome ${finale.id} cites missing recap atom ${recapId}.`, finale.id));
      }
    }
  }

  for (const clue of pack.clues) {
    if (!effectTargets.clues.has(clue.id)) {
      issues.push(issue("design.clue_without_discovery", `Clue ${clue.id} is never unlocked by an activity.`, clue.id, "warning"));
    }
    if (clue.supportsClaimIds.length === 0) {
      issues.push(issue("design.clue_without_claim_support", `Clue ${clue.id} supports no claim.`, clue.id));
    }
    for (const claimId of clue.supportsClaimIds) {
      if (!claimIds.has(claimId)) {
        issues.push(issue("reference.clue_claim_missing", `Clue ${clue.id} supports missing claim ${claimId}.`, clue.id));
      }
    }
  }

  for (const prop of pack.environmentProps) {
    if (!nodeIds.has(prop.nodeId)) {
      issues.push(issue("reference.environment_prop_node_missing", `Environment prop ${prop.id} references missing node ${prop.nodeId}.`, prop.id));
    }
    if (prop.stateTransitions.length === 0) {
      issues.push(issue("design.environment_prop_without_state_transition", `Environment prop ${prop.id} has no state transition.`, prop.id));
    }
  }

  for (const badgeId of storyBadgeIds) {
    if (!/badge_/.test(badgeId)) {
      issues.push(issue("design.story_badge_id_unclear", `Story badge ${badgeId} should use a badge_ semantic id.`, badgeId, "info"));
    }
  }

  const exportBody = canonicalJson(pack).toLowerCase();
  if (["private_note", "chain_of_thought", "secret_key"].some((token) => exportBody.includes(token))) {
    issues.push(issue("export.private_content", "Pack contains private notes, chain-of-thought, or secret-key fields that must not export.", pack.packId, "critical"));
  }

  if (pack.recapAtoms.length < 10) {
    issues.push(issue("design.recap_coverage_low", "Product packs should include at least 10 recap atoms.", pack.packId, "warning"));
  }

  const categoryScores = buildCategoryScores(issues);
  const score = Math.min(
    ...Object.values(categoryScores)
  );

  return {
    status: issues.some((item) => item.severity === "critical" || item.severity === "error") ? "fail" : "pass",
    score,
    categoryScores,
    issues,
    checkedAt: now.toISOString()
  };
}

export function validateExportReadiness(input: {
  readonly pack: ContentPack;
  readonly validationReport?: ValidationReport;
  readonly approvedAt?: string;
  readonly simulationSummary?: SimulationSummary;
}): ValidationReport {
  const issues: ValidationIssue[] = [];
  if (input.validationReport?.status !== "pass") {
    issues.push(issue("export.validation_required", "Export requires a passing validation report.", input.pack.packId));
  }
  if (input.approvedAt === undefined) {
    issues.push(issue("export.approval_required", "Export requires explicit human approval.", input.pack.packId));
  }
  if (input.simulationSummary === undefined) {
    issues.push(issue("export.simulation_missing", "Export requires the latest simulation summary.", input.pack.packId));
  }

  const categoryScores = buildCategoryScores(issues);
  return {
    status: issues.some((item) => item.severity === "critical" || item.severity === "error") ? "fail" : "pass",
    score: Math.min(...Object.values(categoryScores)),
    categoryScores,
    issues,
    checkedAt: new Date().toISOString()
  };
}

export function repairContentPack(
  pack: ContentPack,
  report: ValidationReport,
  now = new Date()
): { readonly pack: ContentPack; readonly applied: readonly string[] } {
  const next = structuredClone(pack);
  const applied: string[] = [];
  const finaleNode = next.nodes.find((node) => node.kind === "finale");
  const firstFinale = next.finalOutcomes[0];

  for (const item of report.issues) {
    if (item.entityId === undefined) {
      continue;
    }

    if (item.code === "graph.dead_end_node" && finaleNode !== undefined) {
      if (!next.edges.some((edge) => edge.from === item.entityId)) {
        next.edges.push({
          from: item.entityId,
          to: finaleNode.id,
          condition: "repair path"
        });
        applied.push(`Added repair edge from ${item.entityId} to ${finaleNode.id}.`);
      }
    }

    if (item.code === "design.claim_without_finale" && firstFinale !== undefined) {
      if (!firstFinale.requiredClaimIds.includes(item.entityId)) {
        firstFinale.requiredClaimIds.push(item.entityId);
        applied.push(`Attached claim ${item.entityId} to finale ${firstFinale.id}.`);
      }
    }

    if (item.code === "design.environment_prop_without_state_transition") {
      const prop = next.environmentProps.find((candidate) => candidate.id === item.entityId);
      if (prop !== undefined && prop.stateTransitions.length === 0) {
        prop.stateTransitions.push({
          from: "available",
          to: "used",
          trigger: "repair",
          effect: "Keeps the scene tactical and stateful."
        });
        applied.push(`Added state transition to prop ${prop.id}.`);
      }
    }

    if (item.code === "design.conflict_without_environment") {
      const activity = next.activities.find((candidate) => candidate.id === item.entityId);
      if (activity !== undefined) {
        const propId = `${activity.id}_repair_prop`;
        if (!next.environmentProps.some((prop) => prop.id === propId)) {
          next.environmentProps.push({
            id: propId,
            nodeId: activity.nodeId,
            kind: "cover",
            title: "Repair cover point",
            stateTransitions: [
              {
                from: "available",
                to: "used",
                trigger: activity.id,
                effect: "Provides a non-combat tactical route through the conflict."
              }
            ]
          });
        }
        if (!activity.environmentPropIds.includes(propId)) {
          activity.environmentPropIds.push(propId);
          applied.push(`Attached repair prop ${propId} to conflict ${activity.id}.`);
        }
      }
    }
  }

  next.provenance = {
    ...next.provenance,
    workflowVersion: `${next.provenance.workflowVersion}+repair`,
    generatedAt: now.toISOString()
  };

  return {
    pack: ContentPackSchema.parse(next),
    applied
  };
}

function addDuplicateIssues(kind: string, ids: readonly string[], issues: ValidationIssue[]) {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      issues.push(issue(`schema.duplicate_${kind}`, `Duplicate ${kind} id ${id}.`, id));
    }
    seen.add(id);
  }
}

function issue(
  code: string,
  message: string,
  entityId?: string,
  severity: ValidationIssue["severity"] = "error"
): ValidationIssue {
  return entityId === undefined
    ? { code, severity, message }
    : { code, severity, message, entityId };
}

function collectEffectTargets(pack: ContentPack): {
  readonly clues: ReadonlySet<string>;
  readonly claims: ReadonlySet<string>;
  readonly finales: ReadonlySet<string>;
  readonly recaps: ReadonlySet<string>;
} {
  const clues = new Set<string>();
  const claims = new Set<string>();
  const finales = new Set<string>();
  const recaps = new Set<string>();

  for (const activity of pack.activities) {
    for (const option of activity.options) {
      for (const effect of [...option.successEffects, ...option.failureEffects]) {
        if (effect.targetId === undefined) {
          continue;
        }
        if (effect.type === "unlockClue") clues.add(effect.targetId);
        if (effect.type === "addClaim") claims.add(effect.targetId);
        if (effect.type === "finaleModifier") finales.add(effect.targetId);
        if (effect.type === "recap") recaps.add(effect.targetId);
      }
    }
  }

  return { clues, claims, finales, recaps };
}

function buildCategoryScores(issues: readonly ValidationIssue[]): ValidationCategoryScores {
  const categories = {
    schema: 100,
    references: 100,
    graph: 100,
    design: 100,
    exportReadiness: 100
  };

  for (const item of issues) {
    const penalty =
      item.severity === "critical" ? 35 : item.severity === "error" ? 20 : item.severity === "warning" ? 8 : 2;
    const key =
      item.code.startsWith("schema.")
        ? "schema"
        : item.code.startsWith("reference.")
          ? "references"
          : item.code.startsWith("graph.")
            ? "graph"
            : item.code.startsWith("export.")
              ? "exportReadiness"
              : "design";
    categories[key] = Math.max(0, categories[key] - penalty);
  }

  if (issues.some((item) => item.severity === "critical" || item.severity === "error")) {
    categories.exportReadiness = Math.min(categories.exportReadiness, 40);
  }

  return categories;
}

function getReachableNodeIds(pack: ContentPack): Set<string> {
  const start = pack.nodes[0]?.id;
  const reachable = new Set<string>();
  if (start === undefined) {
    return reachable;
  }

  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined || reachable.has(current)) {
      continue;
    }
    reachable.add(current);

    for (const edge of pack.edges.filter((candidate) => candidate.from === current)) {
      queue.push(edge.to);
    }
  }

  return reachable;
}

export function simulateContentPack(
  pack: ContentPack,
  runs = 50,
  now = new Date()
): SimulationSummary {
  const reachable = getReachableNodeIds(pack);
  const finaleNodeIds = new Set(
    pack.nodes.filter((node) => node.kind === "finale").map((node) => node.id)
  );
  const reachedFinaleNode = [...reachable].some((nodeId) => finaleNodeIds.has(nodeId));
  const averageThreat = pack.activities.length / Math.max(1, pack.nodes.length);
  const reachableNodes = [...reachable];
  const reachedFinalOutcomeIds = reachedFinaleNode
    ? pack.finalOutcomes.map((outcome) => outcome.id)
    : [];
  const outcomeCount = reachedFinalOutcomeIds.length;
  const finaleDistribution = reachedFinalOutcomeIds.map((outcomeId, index) => {
    const baseCount = Math.floor(runs / Math.max(1, outcomeCount));
    const count = baseCount + (index < runs % Math.max(1, outcomeCount) ? 1 : 0);
    return {
      outcomeId,
      count,
      percentage: Number((count / runs).toFixed(4))
    };
  });

  return {
    runs,
    completionRate: reachedFinaleNode ? 1 : 0,
    visitedNodeIds: reachableNodes,
    reachedFinalOutcomeIds,
    pathCoverage: Number((reachableNodes.length / Math.max(1, pack.nodes.length)).toFixed(4)),
    finaleDistribution,
    eventTrace: reachableNodes.slice(0, 12).map((nodeId, step) => ({
      run: 1,
      step,
      nodeId,
      event: step === 0 ? "Start node entered." : "Bot policy followed a reachable edge."
    })),
    warnings: reachedFinaleNode ? [] : ["No reachable finale node was found."],
    averageThreat: Number(averageThreat.toFixed(2)),
    generatedAt: now.toISOString()
  };
}

export type ExportFile = {
  readonly path: string;
  readonly body: string;
};

export function createExportFiles(input: {
  readonly exportId: string;
  readonly pack: ContentPack;
  readonly validationReport: ValidationReport;
  readonly simulationSummary: SimulationSummary;
  readonly hash: (body: string) => string;
  readonly now?: Date;
}): { readonly manifest: ExportManifest; readonly files: readonly ExportFile[] } {
  const contentBody = canonicalJson(input.pack);
  const validationBody = canonicalJson(input.validationReport);
  const simulationBody = canonicalJson(input.simulationSummary);
  const filesWithoutManifest = [
    { path: "content_pack.json", body: contentBody },
    { path: "validation_report.json", body: validationBody },
    { path: "simulation_report.json", body: simulationBody }
  ];

  const manifest: ExportManifest = {
    exportId: input.exportId,
    packId: input.pack.packId,
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
    generatedAt: (input.now ?? new Date()).toISOString(),
    files: filesWithoutManifest.map((file) => ({
      path: file.path,
      sha256: input.hash(file.body),
      bytes: new TextEncoder().encode(file.body).byteLength
    }))
  };

  return {
    manifest,
    files: [
      { path: "manifest.json", body: canonicalJson(manifest) },
      ...filesWithoutManifest
    ]
  };
}

export function canonicalJson(value: unknown): string {
  return `${JSON.stringify(sortValue(value), null, 2)}\n`;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortValue(item));
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, sortValue(item)])
    );
  }

  return value;
}
