import {
  Annotation,
  END,
  START,
  StateGraph
} from "@langchain/langgraph";

import {
  AdventureBriefSchema,
  CONTENT_PACK_SCHEMA_VERSION,
  ClaimSchema,
  ClueSchema,
  ContentPackSchema,
  CrisisSchema,
  EnvironmentPropSchema,
  FinalOutcomeSchema,
  GenerationSettingsSchema,
  GraphEdgeSchema,
  MapNodeSchema,
  NodeActivitySchema,
  RecapAtomSchema,
  StoryBadgeSchema,
  type AdventureBrief,
  type ContentPack,
  type ExportManifest,
  type GenerationSettings,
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
  generatePack(brief: AdventureBrief, context?: GenerationContext): Promise<ContentPack>;
  generateGraphScaffold?(brief: AdventureBrief, context?: GenerationContext): Promise<GraphScaffold>;
  generateEvidenceLayer?(brief: AdventureBrief, scaffold: GraphScaffold, context?: GenerationContext): Promise<EvidenceLayer>;
  generateResolutionLayer?(brief: AdventureBrief, scaffold: GraphScaffold, evidence: EvidenceLayer, context?: GenerationContext): Promise<ResolutionLayer>;
};

const GEMINI_VALIDATION_CONTRACT = [
  "Validation contract:",
  "- Every activity must emit at least one recap effect that targets an existing recapAtom id.",
  "- Every option failureEffects list must include progress: threat, unlockNode, costlyProgress, advanceTime, enemyMoves, or finaleModifier.",
  "- Every conflict activity must include at least one non-force option approach and at least one environment prop.",
  "- Every claim must be granted by an addClaim effect and affect at least one final outcome.",
  "- Every clue must support at least one existing claim, and each claim sourceClueIds entry must exist.",
  "- Final outcome requiredClaimIds and recapAtomIds must reference existing claims and recap atoms.",
  "- Story badge ids should use semantic badge_ ids.",
  "- Prefer fixing references and design blockers over adding disconnected filler content."
].join("\n");

export type GenerationFailureKind =
  | "transport"
  | "json_parse"
  | "schema_invalid"
  | "missing_output"
  | "content_validation"
  | "timeout";

export type GenerationAttemptFeedback = {
  readonly attempt: number;
  readonly failureKind: GenerationFailureKind;
  readonly message: string;
  readonly issueCodes?: readonly string[];
  readonly issueMessages?: readonly string[];
};

export type GenerationProviderTraceSink = {
  readonly recordProviderRequest?: (event: {
    readonly prompt: string;
    readonly model: string;
    readonly promptTemplateVersion: string;
    readonly schemaVersion: string;
  }) => void;
  readonly recordProviderResponse?: (event: {
    readonly status: number;
    readonly ok: boolean;
    readonly latencyMs: number;
    readonly responseText: string;
  }) => void;
  readonly recordProviderParse?: (event: {
    readonly stage: "missing_output" | "json_parse_failed" | "schema_parse_failed" | "schema_passed";
    readonly message: string;
    readonly candidateText?: string;
  }) => void;
};

export type GenerationContext = {
  readonly settings?: GenerationSettings;
  readonly project?: {
    readonly id: string;
    readonly name: string;
    readonly worldBible: string;
    readonly styleBible: string;
  };
  readonly attemptFeedback?: readonly GenerationAttemptFeedback[];
  readonly maxProviderAttempts?: number;
  readonly trace?: GenerationProviderTraceSink;
};

export type GenerationStage =
  | "initialize_context"
  | "graph_scaffold"
  | "graph_scaffold_validation"
  | "graph_scaffold_repair"
  | "evidence"
  | "evidence_validation"
  | "evidence_repair"
  | "resolution"
  | "assemble_content_pack"
  | "final_validation"
  | "final_repair"
  | "pack_id_normalization"
  | "persist_pack_version";

export type GraphScaffold = {
  readonly packId: string;
  readonly title: string;
  readonly brief: AdventureBrief;
  readonly crisis: ContentPack["crisis"];
  readonly nodes: ContentPack["nodes"];
  readonly edges: ContentPack["edges"];
  readonly roughStoryBeats: readonly string[];
};

export type EvidenceLayer = {
  readonly activities: ContentPack["activities"];
  readonly environmentProps: ContentPack["environmentProps"];
  readonly clues: ContentPack["clues"];
  readonly claims: ContentPack["claims"];
};

export type ResolutionLayer = {
  readonly finalOutcomes: ContentPack["finalOutcomes"];
  readonly recapAtoms: ContentPack["recapAtoms"];
  readonly storyBadges: ContentPack["storyBadges"];
};

export type GenerationStageSummary = {
  readonly stage: GenerationStage;
  readonly status: "pending" | "succeeded" | "repaired" | "failed";
  readonly attemptCount: number;
  readonly issueCodes: readonly string[];
  readonly repairApplied: boolean;
  readonly message: string;
  readonly checkpointId?: string;
};

export type StagedGenerationState = {
  readonly brief: AdventureBrief;
  readonly settings: GenerationSettings;
  readonly project?: GenerationContext["project"];
  readonly provider: "deterministic" | "gemini";
  readonly scaffold?: GraphScaffold;
  readonly evidence?: EvidenceLayer;
  readonly resolution?: ResolutionLayer;
  readonly pack?: ContentPack;
  readonly stageSummaries: readonly GenerationStageSummary[];
  readonly attemptFeedback: readonly GenerationAttemptFeedback[];
  readonly repairSummary: readonly string[];
  readonly checkpointIds: readonly string[];
};

export type StagedGenerationEvent = {
  readonly stage: GenerationStage;
  readonly status: GenerationStageSummary["status"];
  readonly attempt: number;
  readonly message: string;
  readonly state: StagedGenerationState;
  readonly issues?: readonly ValidationIssue[];
  readonly repairSummary?: readonly string[];
};

export class GeminiGenerationError extends Error {
  readonly status?: number;
  readonly retryable: boolean;
  readonly failureKind: GenerationFailureKind;

  constructor(
    message: string,
    input: {
      readonly status?: number;
      readonly retryable?: boolean;
      readonly failureKind?: GenerationFailureKind;
    } = {}
  ) {
    super(message);
    this.name = "GeminiGenerationError";
    if (input.status !== undefined) {
      this.status = input.status;
    }
    this.retryable = input.retryable ?? false;
    this.failureKind = input.failureKind ?? "transport";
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

  return {
    kind: "gemini",
    async generatePack(brief, context) {
      const maxAttempts = Math.max(1, context?.maxProviderAttempts ?? input.maxAttempts ?? 3);
      const attemptFeedback: GenerationAttemptFeedback[] = [...(context?.attemptFeedback ?? [])];
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          return await generateGeminiPack({
            apiKey,
            brief,
            fetchImpl,
            model: input.model,
            ...(context === undefined
              ? attemptFeedback.length === 0
                ? {}
                : { context: { attemptFeedback } }
              : { context: { ...context, attemptFeedback } }),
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
          attemptFeedback.push({
            attempt,
            failureKind: error.failureKind,
            message: error.message
          });
          await delay((input.retryDelayMs ?? 250) * attempt);
        }
      }

      throw new GeminiGenerationError("Gemini generation failed after retries.");
    },
    async generateGraphScaffold(brief, context) {
      return generateGeminiGraphScaffold({
        apiKey,
        brief,
        fetchImpl,
        model: input.model,
        ...(context === undefined ? {} : { context }),
        ...(input.endpoint === undefined ? {} : { endpoint: input.endpoint }),
        ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs })
      });
    },
    async generateEvidenceLayer(brief, scaffold, context) {
      return generateGeminiEvidenceLayer({
        apiKey,
        brief,
        scaffold,
        fetchImpl,
        model: input.model,
        ...(context === undefined ? {} : { context }),
        ...(input.endpoint === undefined ? {} : { endpoint: input.endpoint }),
        ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs })
      });
    },
    async generateResolutionLayer(brief, scaffold, evidence, context) {
      return generateGeminiResolutionLayer({
        apiKey,
        brief,
        scaffold,
        evidence,
        fetchImpl,
        model: input.model,
        ...(context === undefined ? {} : { context }),
        ...(input.endpoint === undefined ? {} : { endpoint: input.endpoint }),
        ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs })
      });
    }
  };
}

async function generateGeminiPack(input: {
  readonly apiKey: string;
  readonly brief: AdventureBrief;
  readonly context?: GenerationContext;
  readonly endpoint?: string;
  readonly fetchImpl: typeof fetch;
  readonly model: string;
  readonly timeoutMs?: number;
}): Promise<ContentPack> {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, input.timeoutMs ?? 90_000);
  const prompt = [
    "Generate a complete Frontier Forge adventure ContentPack as JSON.",
    "Return only one JSON object. Do not include markdown or commentary.",
    "All ids must match ^[a-z][a-z0-9_-]*$ and be internally consistent.",
    "Use the generation settings as product constraints. If counts conflict with playability, keep playability and validation first.",
    "Create a playable graph with the requested target node count where possible, exactly one start node, at least one finale node, and reachable paths.",
    "Include activities, clues, claims, final outcomes, recap atoms, and environment props that pass schema/reference/design validation.",
    GEMINI_VALIDATION_CONTRACT,
    "Preserve the input brief values exactly in the brief field.",
    "Brief:",
    canonicalJson(input.brief),
    "Generation settings:",
    canonicalJson(input.context?.settings ?? GenerationSettingsSchema.parse({})),
    "Project context:",
    canonicalJson(input.context?.project ?? {}),
    "Previous attempt feedback:",
    canonicalJson(input.context?.attemptFeedback ?? []),
    "If previous attempt feedback is present, fix those blockers specifically while preserving the brief, settings, and project context."
  ].join("\n");
  input.context?.trace?.recordProviderRequest?.({
    prompt,
    model: input.model,
    promptTemplateVersion: "gemini-content-pack-v1",
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION
  });

  let response: Response;
  const requestStartedAt = Date.now();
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
                  text: prompt
                }
              ]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: contentPackJsonSchema
          }
        })
      }
    );
  } catch (error) {
    if (isAbortError(error)) {
      throw new GeminiGenerationError("Gemini generation timed out.", {
        failureKind: "timeout",
        retryable: true
      });
    }
    throw new GeminiGenerationError(
      error instanceof Error ? error.message : "Gemini generation request failed.",
      { failureKind: "transport", retryable: true }
    );
  } finally {
    clearTimeout(timeout);
  }

  const responseText = await response.text();
  input.context?.trace?.recordProviderResponse?.({
    status: response.status,
    ok: response.ok,
    latencyMs: Date.now() - requestStartedAt,
    responseText
  });

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new GeminiGenerationError(
      `Gemini generation failed with ${String(response.status)}.`,
      { status: response.status, failureKind: "transport", retryable }
    );
  }

  let payload: {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  try {
    payload = JSON.parse(responseText) as typeof payload;
  } catch {
    input.context?.trace?.recordProviderParse?.({
      stage: "json_parse_failed",
      message: "Gemini provider response envelope was not valid JSON.",
      candidateText: responseText
    });
    throw new GeminiGenerationError("Gemini provider response envelope was not valid JSON.", {
      failureKind: "json_parse",
      retryable: true
    });
  }
  const text = payload.candidates?.[0]?.content?.parts?.find((part) => typeof part.text === "string")?.text;
  if (text === undefined) {
    input.context?.trace?.recordProviderParse?.({
      stage: "missing_output",
      message: "Gemini response did not include JSON text.",
      candidateText: responseText
    });
    throw new GeminiGenerationError("Gemini response did not include JSON text.", {
      failureKind: "missing_output",
      retryable: true
    });
  }

  let generatedPack: ContentPack;
  try {
    generatedPack = ContentPackSchema.parse(JSON.parse(text));
  } catch (error) {
    input.context?.trace?.recordProviderParse?.({
      stage: error instanceof SyntaxError ? "json_parse_failed" : "schema_parse_failed",
      message: error instanceof SyntaxError
        ? "Gemini response was not valid JSON."
        : "Gemini response did not match the content pack schema.",
      candidateText: text
    });
    throw new GeminiGenerationError(
      error instanceof SyntaxError
        ? "Gemini response was not valid JSON."
        : "Gemini response did not match the content pack schema.",
      {
        failureKind: error instanceof SyntaxError ? "json_parse" : "schema_invalid",
        retryable: true
      }
    );
  }
  input.context?.trace?.recordProviderParse?.({
    stage: "schema_passed",
    message: "Gemini response parsed and matched ContentPackSchema.",
    candidateText: text
  });

  return ContentPackSchema.parse({
    ...generatedPack,
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
    brief: input.brief,
    provenance: {
      provider: "gemini",
      workflowVersion: `gemini-content-pack-v1:${input.model}`,
      promptRegistryVersion: "frontier-forge-prompts@0.1.0",
      generatedAt: new Date().toISOString()
    }
  });
}

async function generateGeminiGraphScaffold(input: {
  readonly apiKey: string;
  readonly brief: AdventureBrief;
  readonly context?: GenerationContext;
  readonly endpoint?: string;
  readonly fetchImpl: typeof fetch;
  readonly model: string;
  readonly timeoutMs?: number;
}): Promise<GraphScaffold> {
  const prompt = [
    "Generate only the Frontier Forge graph scaffold as JSON.",
    "Return one JSON object with packId, title, brief, crisis, nodes, edges, and roughStoryBeats.",
    "Do not include activities, clues, claims, final outcomes, recaps, or badges in this stage.",
    "The graph must have exactly one start node, at least one finale node, valid edge references, reachable nodes, and no non-finale dead ends.",
    "All ids must match ^[a-z][a-z0-9_-]*$.",
    "Brief:",
    canonicalJson(input.brief),
    "Generation settings:",
    canonicalJson(input.context?.settings ?? GenerationSettingsSchema.parse({})),
    "Project context:",
    canonicalJson(input.context?.project ?? {}),
    "Previous attempt feedback:",
    canonicalJson(input.context?.attemptFeedback ?? [])
  ].join("\n");

  return callGeminiStructuredJson({
    ...input,
    prompt,
    promptTemplateVersion: "gemini-stage-scaffold-v1",
    responseJsonSchema: graphScaffoldJsonSchema,
    parse: parseGraphScaffold
  });
}

async function generateGeminiEvidenceLayer(input: {
  readonly apiKey: string;
  readonly brief: AdventureBrief;
  readonly scaffold: GraphScaffold;
  readonly context?: GenerationContext;
  readonly endpoint?: string;
  readonly fetchImpl: typeof fetch;
  readonly model: string;
  readonly timeoutMs?: number;
}): Promise<EvidenceLayer> {
  const prompt = [
    "Generate only the Frontier Forge evidence layer as JSON.",
    "Return one JSON object with activities, environmentProps, clues, and claims.",
    "Use only node ids from the validated scaffold. Do not create nodes, edges, finales, recaps, or badges in this stage.",
    GEMINI_VALIDATION_CONTRACT,
    "Every activity must reference an existing scaffold node. Every clue must support a claim. Every claim must be granted by an addClaim effect.",
    "Brief:",
    canonicalJson(input.brief),
    "Generation settings:",
    canonicalJson(input.context?.settings ?? GenerationSettingsSchema.parse({})),
    "Validated scaffold:",
    canonicalJson(input.scaffold),
    "Project context:",
    canonicalJson(input.context?.project ?? {}),
    "Previous attempt feedback:",
    canonicalJson(input.context?.attemptFeedback ?? [])
  ].join("\n");

  return callGeminiStructuredJson({
    ...input,
    prompt,
    promptTemplateVersion: "gemini-stage-evidence-v1",
    responseJsonSchema: evidenceLayerJsonSchema,
    parse: parseEvidenceLayer
  });
}

async function generateGeminiResolutionLayer(input: {
  readonly apiKey: string;
  readonly brief: AdventureBrief;
  readonly scaffold: GraphScaffold;
  readonly evidence: EvidenceLayer;
  readonly context?: GenerationContext;
  readonly endpoint?: string;
  readonly fetchImpl: typeof fetch;
  readonly model: string;
  readonly timeoutMs?: number;
}): Promise<ResolutionLayer> {
  const prompt = [
    "Generate only the Frontier Forge resolution layer as JSON.",
    "Return one JSON object with finalOutcomes, recapAtoms, and storyBadges.",
    "Use only claim ids from the validated evidence layer. Recap ids must exist before final outcomes cite them.",
    "Create at least three final outcomes even if settings requested fewer; validation and playability win.",
    "Every activity trigger should have a recap atom where possible.",
    "Brief:",
    canonicalJson(input.brief),
    "Generation settings:",
    canonicalJson(input.context?.settings ?? GenerationSettingsSchema.parse({})),
    "Validated scaffold:",
    canonicalJson(input.scaffold),
    "Validated evidence:",
    canonicalJson(input.evidence),
    "Project context:",
    canonicalJson(input.context?.project ?? {}),
    "Previous attempt feedback:",
    canonicalJson(input.context?.attemptFeedback ?? [])
  ].join("\n");

  return callGeminiStructuredJson({
    ...input,
    prompt,
    promptTemplateVersion: "gemini-stage-resolution-v1",
    responseJsonSchema: resolutionLayerJsonSchema,
    parse: parseResolutionLayer
  });
}

async function callGeminiStructuredJson<T>(input: {
  readonly apiKey: string;
  readonly prompt: string;
  readonly promptTemplateVersion: string;
  readonly responseJsonSchema: unknown;
  readonly parse: (candidate: unknown) => T;
  readonly context?: GenerationContext;
  readonly endpoint?: string;
  readonly fetchImpl: typeof fetch;
  readonly model: string;
  readonly timeoutMs?: number;
}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, input.timeoutMs ?? 90_000);
  input.context?.trace?.recordProviderRequest?.({
    prompt: input.prompt,
    model: input.model,
    promptTemplateVersion: input.promptTemplateVersion,
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION
  });

  let response: Response;
  const requestStartedAt = Date.now();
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
              parts: [{ text: input.prompt }]
            }
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: input.responseJsonSchema
          }
        })
      }
    );
  } catch (error) {
    if (isAbortError(error)) {
      throw new GeminiGenerationError("Gemini generation timed out.", {
        failureKind: "timeout",
        retryable: true
      });
    }
    throw new GeminiGenerationError(
      error instanceof Error ? error.message : "Gemini generation request failed.",
      { failureKind: "transport", retryable: true }
    );
  } finally {
    clearTimeout(timeout);
  }

  const responseText = await response.text();
  input.context?.trace?.recordProviderResponse?.({
    status: response.status,
    ok: response.ok,
    latencyMs: Date.now() - requestStartedAt,
    responseText
  });

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new GeminiGenerationError(`Gemini generation failed with ${String(response.status)}.`, {
      status: response.status,
      failureKind: "transport",
      retryable
    });
  }

  let payload: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  try {
    payload = JSON.parse(responseText) as typeof payload;
  } catch {
    input.context?.trace?.recordProviderParse?.({
      stage: "json_parse_failed",
      message: "Gemini provider response envelope was not valid JSON.",
      candidateText: responseText
    });
    throw new GeminiGenerationError("Gemini provider response envelope was not valid JSON.", {
      failureKind: "json_parse",
      retryable: true
    });
  }

  const text = payload.candidates?.[0]?.content?.parts?.find((part) => typeof part.text === "string")?.text;
  if (text === undefined) {
    input.context?.trace?.recordProviderParse?.({
      stage: "missing_output",
      message: "Gemini response did not include JSON text.",
      candidateText: responseText
    });
    throw new GeminiGenerationError("Gemini response did not include JSON text.", {
      failureKind: "missing_output",
      retryable: true
    });
  }

  try {
    const parsed = input.parse(JSON.parse(text));
    input.context?.trace?.recordProviderParse?.({
      stage: "schema_passed",
      message: "Gemini staged response parsed and matched the stage schema.",
      candidateText: text
    });
    return parsed;
  } catch (error) {
    input.context?.trace?.recordProviderParse?.({
      stage: error instanceof SyntaxError ? "json_parse_failed" : "schema_parse_failed",
      message: error instanceof SyntaxError
        ? "Gemini response was not valid JSON."
        : "Gemini response did not match the staged schema.",
      candidateText: text
    });
    throw new GeminiGenerationError(
      error instanceof SyntaxError
        ? "Gemini response was not valid JSON."
        : "Gemini response did not match the staged schema.",
      {
        failureKind: error instanceof SyntaxError ? "json_parse" : "schema_invalid",
        retryable: true
      }
    );
  }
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

const effectJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    type: {
      type: "string",
      enum: [
        "threat",
        "unlockNode",
        "unlockClue",
        "addClaim",
        "recap",
        "finaleModifier",
        "costlyProgress",
        "advanceTime",
        "enemyMoves"
      ]
    },
    targetId: { type: "string" },
    value: { type: "integer" },
    text: { type: "string" }
  },
  required: ["type"]
} as const;

const contentPackJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    schemaVersion: { type: "string", enum: [CONTENT_PACK_SCHEMA_VERSION] },
    packId: { type: "string" },
    title: { type: "string" },
    brief: adventureBriefJsonSchema,
    crisis: {
      type: "object",
      additionalProperties: false,
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        threat: { type: "string" },
        clock: {
          type: "object",
          additionalProperties: false,
          properties: {
            current: { type: "integer" },
            max: { type: "integer" }
          },
          required: ["current", "max"]
        },
        stakes: { type: "array", items: { type: "string" } }
      },
      required: ["id", "title", "threat", "clock", "stakes"]
    },
    nodes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          kind: { type: "string", enum: ["start", "investigation", "conflict", "finale"] },
          description: { type: "string" }
        },
        required: ["id", "title", "kind", "description"]
      }
    },
    edges: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          from: { type: "string" },
          to: { type: "string" },
          condition: { type: "string" }
        },
        required: ["from", "to"]
      }
    },
    activities: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          nodeId: { type: "string" },
          type: { type: "string", enum: ["investigation", "social", "conflict", "travel", "finale"] },
          title: { type: "string" },
          stake: { type: "string" },
          actor: { type: "string" },
          environmentPropIds: { type: "array", items: { type: "string" } },
          options: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string" },
                label: { type: "string" },
                approach: { type: "string", enum: ["force", "social", "stealth", "technical", "exploration"] },
                check: { type: "string" },
                successEffects: { type: "array", items: effectJsonSchema },
                failureEffects: { type: "array", items: effectJsonSchema }
              },
              required: ["id", "label", "approach", "successEffects", "failureEffects"]
            }
          }
        },
        required: ["id", "nodeId", "type", "title", "stake", "actor", "environmentPropIds", "options"]
      }
    },
    environmentProps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          nodeId: { type: "string" },
          kind: {
            type: "string",
            enum: [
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
            ]
          },
          title: { type: "string" },
          stateTransitions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                from: { type: "string" },
                to: { type: "string" },
                trigger: { type: "string" },
                effect: { type: "string" }
              },
              required: ["from", "to", "trigger", "effect"]
            }
          }
        },
        required: ["id", "nodeId", "kind", "title", "stateTransitions"]
      }
    },
    clues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          reveals: { type: "string" },
          supportsClaimIds: { type: "array", items: { type: "string" } }
        },
        required: ["id", "title", "reveals", "supportsClaimIds"]
      }
    },
    claims: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          statement: { type: "string" },
          sourceClueIds: { type: "array", items: { type: "string" } }
        },
        required: ["id", "title", "statement", "sourceClueIds"]
      }
    },
    finalOutcomes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          requiredClaimIds: { type: "array", items: { type: "string" } },
          consequenceLevel: { type: "string", enum: ["best", "mixed", "costly"] },
          recapAtomIds: { type: "array", items: { type: "string" } },
          summary: { type: "string" }
        },
        required: ["id", "title", "requiredClaimIds", "consequenceLevel", "recapAtomIds", "summary"]
      }
    },
    recapAtoms: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          trigger: { type: "string" },
          text: { type: "string" }
        },
        required: ["id", "trigger", "text"]
      }
    },
    storyBadges: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          unlockCondition: { type: "string" }
        },
        required: ["id", "title", "unlockCondition"]
      }
    },
    provenance: {
      type: "object",
      additionalProperties: false,
      properties: {
        provider: { type: "string", enum: ["deterministic", "gemini"] },
        workflowVersion: { type: "string" },
        promptRegistryVersion: { type: "string" },
        generatedAt: { type: "string" }
      },
      required: ["provider", "workflowVersion", "promptRegistryVersion", "generatedAt"]
    }
  },
  required: [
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
  ],
  propertyOrdering: [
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
  ]
} as const;

const graphScaffoldJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    packId: { type: "string" },
    title: { type: "string" },
    brief: adventureBriefJsonSchema,
    crisis: contentPackJsonSchema.properties.crisis,
    nodes: contentPackJsonSchema.properties.nodes,
    edges: contentPackJsonSchema.properties.edges,
    roughStoryBeats: { type: "array", items: { type: "string" } }
  },
  required: ["packId", "title", "brief", "crisis", "nodes", "edges", "roughStoryBeats"],
  propertyOrdering: ["packId", "title", "brief", "crisis", "nodes", "edges", "roughStoryBeats"]
} as const;

const evidenceLayerJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    activities: contentPackJsonSchema.properties.activities,
    environmentProps: contentPackJsonSchema.properties.environmentProps,
    clues: contentPackJsonSchema.properties.clues,
    claims: contentPackJsonSchema.properties.claims
  },
  required: ["activities", "environmentProps", "clues", "claims"],
  propertyOrdering: ["activities", "environmentProps", "clues", "claims"]
} as const;

const resolutionLayerJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    finalOutcomes: contentPackJsonSchema.properties.finalOutcomes,
    recapAtoms: contentPackJsonSchema.properties.recapAtoms,
    storyBadges: contentPackJsonSchema.properties.storyBadges
  },
  required: ["finalOutcomes", "recapAtoms", "storyBadges"],
  propertyOrdering: ["finalOutcomes", "recapAtoms", "storyBadges"]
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

const StagedGraphAnnotation = Annotation.Root({
  state: Annotation<StagedGenerationState>()
});

export async function runStagedGeneration(input: {
  readonly generator: PackGeneratorAdapter;
  readonly brief: AdventureBrief;
  readonly context?: GenerationContext;
  readonly maxStageAttempts?: number;
  readonly onStageEvent?: (event: StagedGenerationEvent) => Promise<void> | void;
  readonly createTraceSink?: (stage: GenerationStage, stageAttempt: number) => GenerationProviderTraceSink;
}): Promise<StagedGenerationState> {
  const initialState: StagedGenerationState = {
    brief: AdventureBriefSchema.parse(input.brief),
    settings: GenerationSettingsSchema.parse(input.context?.settings ?? {}),
    ...(input.context?.project === undefined ? {} : { project: input.context.project }),
    provider: input.generator.kind,
    stageSummaries: [],
    attemptFeedback: [],
    repairSummary: [],
    checkpointIds: []
  };

  const graph = new StateGraph(StagedGraphAnnotation)
    .addNode("initialize_context", async ({ state }) => ({
      state: await recordStage(input, state, {
        stage: "initialize_context",
        status: "succeeded",
        attemptCount: 1,
        issueCodes: [],
        repairApplied: false,
        message: "Initialized staged generation context."
      })
    }))
    .addNode("generate_graph_scaffold", async ({ state }) => ({
      state: await generateScaffoldStage(input, state)
    }))
    .addNode("validate_graph_scaffold", async ({ state }) => ({
      state: await requireStageValidation(input, state, "graph_scaffold_validation", validateGraphScaffold(state.scaffold))
    }))
    .addNode("repair_graph_scaffold", async ({ state }) => ({
      state: await recordStage(input, state, {
        stage: "graph_scaffold_repair",
        status: "succeeded",
        attemptCount: 1,
        issueCodes: [],
        repairApplied: false,
        message: "Graph scaffold needed no additional repair after staged recovery."
      })
    }))
    .addNode("generate_activities_clues_claims", async ({ state }) => ({
      state: await generateEvidenceStage(input, state)
    }))
    .addNode("validate_evidence_layer", async ({ state }) => ({
      state: await requireStageValidation(input, state, "evidence_validation", validateEvidenceLayer(state.scaffold, state.evidence))
    }))
    .addNode("repair_evidence_layer", async ({ state }) => ({
      state: await recordStage(input, state, {
        stage: "evidence_repair",
        status: "succeeded",
        attemptCount: 1,
        issueCodes: [],
        repairApplied: false,
        message: "Evidence layer needed no additional repair after staged recovery."
      })
    }))
    .addNode("generate_finales_recaps", async ({ state }) => ({
      state: await generateResolutionStage(input, state)
    }))
    .addNode("assemble_content_pack", async ({ state }) => {
      const pack = assembleContentPack({
        brief: state.brief,
        scaffold: requireValue(state.scaffold, "graph scaffold"),
        evidence: requireValue(state.evidence, "evidence layer"),
        resolution: requireValue(state.resolution, "resolution layer"),
        provider: state.provider
      });
      return {
        state: await recordStage(input, { ...state, pack }, {
          stage: "assemble_content_pack",
          status: "succeeded",
          attemptCount: 1,
          issueCodes: [],
          repairApplied: false,
          message: "Assembled staged layers into a complete ContentPack."
        })
      };
    })
    .addNode("validate_final_pack", async ({ state }) => {
      const report = validateContentPack(state.pack);
      if (report.status === "pass") {
        return {
          state: await recordStage(input, state, {
            stage: "final_validation",
            status: "succeeded",
            attemptCount: 1,
            issueCodes: [],
            repairApplied: false,
            message: "final_validation passed."
          })
        };
      }
      return {
        state: await recordStage(input, state, {
          stage: "final_validation",
          status: "failed",
          attemptCount: 1,
          issueCodes: report.issues.map((issue) => issue.code),
          repairApplied: false,
          message: "final_validation found repairable content issues."
        }, report.issues)
      };
    })
    .addNode("repair_final_pack", async ({ state }) => {
      const pack = requireValue(state.pack, "content pack");
      const report = validateContentPack(pack);
      if (report.status === "pass") {
        return {
          state: await recordStage(input, state, {
            stage: "final_repair",
            status: "succeeded",
            attemptCount: 1,
            issueCodes: [],
            repairApplied: false,
            message: "Final pack needed no deterministic repair."
          })
        };
      }
      const repair = repairContentPack(pack, report);
      const repairedReport = validateContentPack(repair.pack);
      if (repairedReport.status !== "pass") {
        throw new GeminiGenerationError("Staged final pack repair did not produce valid content.", {
          failureKind: "content_validation",
          retryable: false
        });
      }
      return {
        state: await recordStage(input, {
          ...state,
          pack: repair.pack,
          repairSummary: [...state.repairSummary, ...repair.applied]
        }, {
          stage: "final_repair",
          status: "repaired",
          attemptCount: 1,
          issueCodes: report.issues.map((issue) => issue.code),
          repairApplied: true,
          message: `Repaired final pack with ${String(repair.applied.length)} deterministic patch(es).`
        })
      };
    })
    .addNode("normalize_pack_id_and_validate", async ({ state }) => ({
      state: await requireStageValidation(input, state, "pack_id_normalization", validateContentPack(state.pack))
    }))
    .addNode("persist_pack_version", async ({ state }) => ({
      state: await recordStage(input, state, {
        stage: "persist_pack_version",
        status: "succeeded",
        attemptCount: 1,
        issueCodes: [],
        repairApplied: false,
        message: "Staged generation is ready for API persistence."
      })
    }))
    .addEdge(START, "initialize_context")
    .addEdge("initialize_context", "generate_graph_scaffold")
    .addEdge("generate_graph_scaffold", "validate_graph_scaffold")
    .addEdge("validate_graph_scaffold", "repair_graph_scaffold")
    .addEdge("repair_graph_scaffold", "generate_activities_clues_claims")
    .addEdge("generate_activities_clues_claims", "validate_evidence_layer")
    .addEdge("validate_evidence_layer", "repair_evidence_layer")
    .addEdge("repair_evidence_layer", "generate_finales_recaps")
    .addEdge("generate_finales_recaps", "assemble_content_pack")
    .addEdge("assemble_content_pack", "validate_final_pack")
    .addEdge("validate_final_pack", "repair_final_pack")
    .addEdge("repair_final_pack", "normalize_pack_id_and_validate")
    .addEdge("normalize_pack_id_and_validate", "persist_pack_version")
    .addEdge("persist_pack_version", END)
    .compile();

  const result = await graph.invoke({ state: initialState });
  return result.state;
}

export function parseGraphScaffold(candidate: unknown): GraphScaffold {
  const value = candidate as Partial<GraphScaffold>;
  return {
    packId: EntityIdFromUnknown(value.packId, "packId"),
    title: stringFromUnknown(value.title, "title"),
    brief: AdventureBriefSchema.parse(value.brief),
    crisis: CrisisSchema.parse(value.crisis),
    nodes: MapNodeSchema.array().parse(value.nodes),
    edges: GraphEdgeSchema.array().parse(value.edges),
    roughStoryBeats: stringArrayFromUnknown(value.roughStoryBeats, "roughStoryBeats")
  };
}

export function parseEvidenceLayer(candidate: unknown): EvidenceLayer {
  const value = candidate as Partial<EvidenceLayer>;
  return {
    activities: NodeActivitySchema.array().parse(value.activities),
    environmentProps: EnvironmentPropSchema.array().parse(value.environmentProps ?? []),
    clues: ClueSchema.array().parse(value.clues),
    claims: ClaimSchema.array().parse(value.claims)
  };
}

export function parseResolutionLayer(candidate: unknown): ResolutionLayer {
  const value = candidate as Partial<ResolutionLayer>;
  return {
    finalOutcomes: FinalOutcomeSchema.array().parse(value.finalOutcomes),
    recapAtoms: RecapAtomSchema.array().parse(value.recapAtoms),
    storyBadges: StoryBadgeSchema.array().parse(value.storyBadges ?? [])
  };
}

export function validateGraphScaffold(scaffold: GraphScaffold | undefined, now = new Date()): ValidationReport {
  const issues: ValidationIssue[] = [];
  if (scaffold === undefined) {
    issues.push(issue("stage.scaffold_missing", "Graph scaffold has not been generated."));
    return validationReportFromIssues(issues, now);
  }

  addDuplicateIssues("node", scaffold.nodes.map((node) => node.id), issues);
  const nodeIds = new Set(scaffold.nodes.map((node) => node.id));
  if (scaffold.nodes.filter((node) => node.kind === "start").length !== 1) {
    issues.push(issue("graph.invalid_start_count", "Graph scaffold must include exactly one start node.", scaffold.packId));
  }
  if (scaffold.nodes.filter((node) => node.kind === "finale").length === 0) {
    issues.push(issue("graph.missing_finale_node", "Graph scaffold must include at least one finale node.", scaffold.packId));
  }
  for (const edge of scaffold.edges) {
    if (!nodeIds.has(edge.from)) {
      issues.push(issue("reference.edge_from_missing", `Edge starts at missing node ${edge.from}.`, edge.from));
    }
    if (!nodeIds.has(edge.to)) {
      issues.push(issue("reference.edge_to_missing", `Edge points to missing node ${edge.to}.`, edge.to));
    }
  }
  const reachable = getReachableNodeIdsFromGraph(scaffold.nodes, scaffold.edges);
  for (const node of scaffold.nodes) {
    if (!reachable.has(node.id)) {
      issues.push(issue("graph.unreachable_node", `Node ${node.id} is unreachable from the start node.`, node.id));
    }
    if (node.kind !== "finale" && !scaffold.edges.some((edge) => edge.from === node.id)) {
      issues.push(issue("graph.dead_end_node", `Node ${node.id} has no outgoing path and is not a finale.`, node.id));
    }
  }
  return validationReportFromIssues(issues, now);
}

export function validateEvidenceLayer(scaffold: GraphScaffold | undefined, evidence: EvidenceLayer | undefined, now = new Date()): ValidationReport {
  const issues: ValidationIssue[] = [];
  if (scaffold === undefined) issues.push(issue("stage.scaffold_missing", "Evidence validation requires a graph scaffold."));
  if (evidence === undefined) issues.push(issue("stage.evidence_missing", "Evidence layer has not been generated."));
  if (scaffold === undefined || evidence === undefined) return validationReportFromIssues(issues, now);

  const nodeIds = new Set(scaffold.nodes.map((node) => node.id));
  const clueIds = new Set(evidence.clues.map((clue) => clue.id));
  const claimIds = new Set(evidence.claims.map((claim) => claim.id));
  const propIds = new Set(evidence.environmentProps.map((prop) => prop.id));
  const effectTargets = collectEvidenceEffectTargets(evidence);
  addDuplicateIssues("activity", evidence.activities.map((activity) => activity.id), issues);
  addDuplicateIssues("clue", evidence.clues.map((clue) => clue.id), issues);
  addDuplicateIssues("claim", evidence.claims.map((claim) => claim.id), issues);

  for (const activity of evidence.activities) {
    if (!nodeIds.has(activity.nodeId)) {
      issues.push(issue("reference.activity_node_missing", `Activity ${activity.id} references missing node ${activity.nodeId}.`, activity.id));
    }
    if (activity.type === "conflict" && activity.environmentPropIds.length === 0) {
      issues.push(issue("design.conflict_without_environment", `Conflict activity ${activity.id} has no environment props.`, activity.id));
    }
    if (activity.type === "conflict" && !activity.options.some((option) => option.approach !== "force")) {
      issues.push(issue("design.conflict_without_noncombat_option", `Conflict activity ${activity.id} has no non-combat approach.`, activity.id));
    }
    for (const propId of activity.environmentPropIds) {
      if (!propIds.has(propId)) {
        issues.push(issue("reference.environment_prop_missing", `Activity ${activity.id} references missing environment prop ${propId}.`, activity.id));
      }
    }
    if (!activity.options.some((option) => [...option.successEffects, ...option.failureEffects].some((effect) => effect.type === "recap"))) {
      issues.push(issue("design.activity_without_recap", `Activity ${activity.id} does not emit a recap atom.`, activity.id, "warning"));
    }
    for (const option of activity.options) {
      if (!option.failureEffects.some((effect) => ["threat", "unlockNode", "costlyProgress", "advanceTime", "enemyMoves", "finaleModifier"].includes(effect.type))) {
        issues.push(issue("design.failure_dead_end", `Option ${option.id} can fail without progress.`, activity.id));
      }
      for (const effect of [...option.successEffects, ...option.failureEffects]) {
        if (effect.type === "unlockClue" && effect.targetId !== undefined && !clueIds.has(effect.targetId)) {
          issues.push(issue("reference.clue_missing", `Effect references missing clue ${effect.targetId}.`, activity.id));
        }
        if (effect.type === "addClaim" && effect.targetId !== undefined && !claimIds.has(effect.targetId)) {
          issues.push(issue("reference.claim_missing", `Effect references missing claim ${effect.targetId}.`, activity.id));
        }
      }
    }
  }

  for (const clue of evidence.clues) {
    if (clue.supportsClaimIds.length === 0) {
      issues.push(issue("design.clue_without_claim_support", `Clue ${clue.id} supports no claim.`, clue.id));
    }
    for (const claimId of clue.supportsClaimIds) {
      if (!claimIds.has(claimId)) {
        issues.push(issue("reference.clue_claim_missing", `Clue ${clue.id} supports missing claim ${claimId}.`, clue.id));
      }
    }
  }
  for (const claim of evidence.claims) {
    if (!effectTargets.claims.has(claim.id)) {
      issues.push(issue("design.claim_not_acquireable", `Claim ${claim.id} is never granted by an activity effect.`, claim.id));
    }
    for (const clueId of claim.sourceClueIds) {
      if (!clueIds.has(clueId)) {
        issues.push(issue("reference.claim_source_clue_missing", `Claim ${claim.id} cites missing clue ${clueId}.`, claim.id));
      }
    }
  }
  for (const prop of evidence.environmentProps) {
    if (!nodeIds.has(prop.nodeId)) {
      issues.push(issue("reference.environment_prop_node_missing", `Environment prop ${prop.id} references missing node ${prop.nodeId}.`, prop.id));
    }
    if (prop.stateTransitions.length === 0) {
      issues.push(issue("design.environment_prop_without_state_transition", `Environment prop ${prop.id} has no state transition.`, prop.id));
    }
  }
  return validationReportFromIssues(issues, now);
}

export function validateResolutionLayer(evidence: EvidenceLayer | undefined, resolution: ResolutionLayer | undefined, now = new Date()): ValidationReport {
  const issues: ValidationIssue[] = [];
  if (evidence === undefined) issues.push(issue("stage.evidence_missing", "Resolution validation requires an evidence layer."));
  if (resolution === undefined) issues.push(issue("stage.resolution_missing", "Resolution layer has not been generated."));
  if (evidence === undefined || resolution === undefined) return validationReportFromIssues(issues, now);

  const claimIds = new Set(evidence.claims.map((claim) => claim.id));
  const recapIds = new Set(resolution.recapAtoms.map((recap) => recap.id));
  addDuplicateIssues("finale", resolution.finalOutcomes.map((finale) => finale.id), issues);
  addDuplicateIssues("story_badge", resolution.storyBadges.map((badge) => badge.id), issues);
  if (resolution.finalOutcomes.length < 3) {
    issues.push(issue("design.too_few_final_outcomes", "Product packs must include at least three final outcomes."));
  }
  if (resolution.recapAtoms.length < 10) {
    issues.push(issue("design.recap_coverage_low", "Product packs should include at least 10 recap atoms.", undefined, "warning"));
  }
  for (const finale of resolution.finalOutcomes) {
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
  return validationReportFromIssues(issues, now);
}

export function assembleContentPack(input: {
  readonly brief: AdventureBrief;
  readonly scaffold: GraphScaffold;
  readonly evidence: EvidenceLayer;
  readonly resolution: ResolutionLayer;
  readonly provider: "deterministic" | "gemini";
  readonly now?: Date;
}): ContentPack {
  return ContentPackSchema.parse({
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
    packId: normalizeSlug(input.scaffold.packId),
    title: input.scaffold.title,
    brief: input.brief,
    crisis: input.scaffold.crisis,
    nodes: input.scaffold.nodes,
    edges: input.scaffold.edges,
    activities: input.evidence.activities,
    environmentProps: input.evidence.environmentProps,
    clues: input.evidence.clues,
    claims: input.evidence.claims,
    finalOutcomes: input.resolution.finalOutcomes,
    recapAtoms: input.resolution.recapAtoms,
    storyBadges: input.resolution.storyBadges,
    provenance: {
      provider: input.provider,
      workflowVersion: `${input.provider}-langgraph-staged-v1`,
      promptRegistryVersion: input.provider === "gemini" ? "frontier-forge-prompts@0.1.0" : "none",
      generatedAt: (input.now ?? new Date()).toISOString()
    }
  });
}

async function generateScaffoldStage(
  input: Parameters<typeof runStagedGeneration>[0],
  state: StagedGenerationState
): Promise<StagedGenerationState> {
  return generateStageWithRecovery({
    input,
    state,
    stage: "graph_scaffold",
    produce: async (context) => {
      if (input.generator.generateGraphScaffold !== undefined) {
        return input.generator.generateGraphScaffold(state.brief, context);
      }
      return decomposePack(await input.generator.generatePack(state.brief, context)).scaffold;
    },
    validate: validateGraphScaffold,
    repair: repairGraphScaffold,
    assign: (current, scaffold) => ({ ...current, scaffold })
  });
}

async function generateEvidenceStage(
  input: Parameters<typeof runStagedGeneration>[0],
  state: StagedGenerationState
): Promise<StagedGenerationState> {
  const scaffold = requireValue(state.scaffold, "graph scaffold");
  return generateStageWithRecovery({
    input,
    state,
    stage: "evidence",
    produce: async (context) => {
      if (input.generator.generateEvidenceLayer !== undefined) {
        return input.generator.generateEvidenceLayer(state.brief, scaffold, context);
      }
      return decomposePack(await input.generator.generatePack(state.brief, context)).evidence;
    },
    validate: (evidence) => validateEvidenceLayer(scaffold, evidence),
    repair: (evidence, report) => repairEvidenceLayer(scaffold, evidence, report),
    assign: (current, evidence) => ({ ...current, evidence })
  });
}

async function generateResolutionStage(
  input: Parameters<typeof runStagedGeneration>[0],
  state: StagedGenerationState
): Promise<StagedGenerationState> {
  const scaffold = requireValue(state.scaffold, "graph scaffold");
  const evidence = requireValue(state.evidence, "evidence layer");
  return generateStageWithRecovery({
    input,
    state,
    stage: "resolution",
    produce: async (context) => {
      if (input.generator.generateResolutionLayer !== undefined) {
        return input.generator.generateResolutionLayer(state.brief, scaffold, evidence, context);
      }
      return decomposePack(await input.generator.generatePack(state.brief, context)).resolution;
    },
    validate: (resolution) => validateResolutionLayer(evidence, resolution),
    repair: (resolution, report) => repairResolutionLayer(evidence, resolution, report),
    assign: (current, resolution) => ({ ...current, resolution })
  });
}

async function generateStageWithRecovery<T>(params: {
  readonly input: Parameters<typeof runStagedGeneration>[0];
  readonly state: StagedGenerationState;
  readonly stage: GenerationStage;
  readonly produce: (context: GenerationContext) => Promise<T>;
  readonly validate: (candidate: T) => ValidationReport;
  readonly repair: (candidate: T, report: ValidationReport) => { readonly value: T; readonly applied: readonly string[] };
  readonly assign: (state: StagedGenerationState, value: T) => StagedGenerationState;
}): Promise<StagedGenerationState> {
  const maxAttempts = Math.max(1, params.input.maxStageAttempts ?? 3);
  let attemptFeedback = [...params.state.attemptFeedback];
  let lastState = params.state;

  for (let stageAttempt = 1; stageAttempt <= maxAttempts; stageAttempt += 1) {
    try {
      const candidate = await params.produce({
        settings: params.state.settings,
        ...(params.state.project === undefined ? {} : { project: params.state.project }),
        maxProviderAttempts: 1,
        attemptFeedback,
        ...(params.input.createTraceSink === undefined ? {} : { trace: params.input.createTraceSink(params.stage, stageAttempt) })
      });
      const report = params.validate(candidate);
      if (report.status === "pass") {
        return await recordStage(params.input, params.assign(lastState, candidate), {
          stage: params.stage,
          status: "succeeded",
          attemptCount: stageAttempt,
          issueCodes: [],
          repairApplied: false,
          message: `${params.stage} passed validation.`
        });
      }

      const repaired = params.repair(candidate, report);
      const repairedReport = params.validate(repaired.value);
      if (repairedReport.status === "pass") {
        return await recordStage(params.input, {
          ...params.assign(lastState, repaired.value),
          repairSummary: [...lastState.repairSummary, ...repaired.applied]
        }, {
          stage: params.stage,
          status: "repaired",
          attemptCount: stageAttempt,
          issueCodes: report.issues.map((item) => item.code),
          repairApplied: repaired.applied.length > 0,
          message: `${params.stage} passed after deterministic repair.`
        }, report.issues, repaired.applied);
      }

      attemptFeedback = [
        ...attemptFeedback,
        {
          attempt: stageAttempt,
          failureKind: "content_validation" as const,
          message: `${params.stage} failed validation.`,
          issueCodes: repairedReport.issues.map((item) => item.code).slice(0, 8),
          issueMessages: repairedReport.issues.map((item) => item.message).slice(0, 8)
        }
      ];
      lastState = await recordStage(params.input, lastState, {
        stage: params.stage,
        status: "failed",
        attemptCount: stageAttempt,
        issueCodes: repairedReport.issues.map((item) => item.code),
        repairApplied: repaired.applied.length > 0,
        message: `${params.stage} failed validation on attempt ${String(stageAttempt)}.`
      }, repairedReport.issues, repaired.applied);
    } catch (error) {
      const failureKind = error instanceof GeminiGenerationError ? error.failureKind : "transport";
      const message = error instanceof Error ? error.message : `${params.stage} generation failed.`;
      attemptFeedback = [
        ...attemptFeedback,
        {
          attempt: stageAttempt,
          failureKind,
          message
        }
      ];
      lastState = await recordStage(params.input, lastState, {
        stage: params.stage,
        status: "failed",
        attemptCount: stageAttempt,
        issueCodes: [],
        repairApplied: false,
        message
      });
      if (!(error instanceof GeminiGenerationError) || !error.retryable || stageAttempt === maxAttempts) {
        throw error;
      }
    }
  }

  throw new GeminiGenerationError(`${params.stage} failed after ${String(maxAttempts)} attempt(s).`, {
    failureKind: "content_validation",
    retryable: false
  });
}

async function requireStageValidation(
  input: Parameters<typeof runStagedGeneration>[0],
  state: StagedGenerationState,
  stage: GenerationStage,
  report: ValidationReport
): Promise<StagedGenerationState> {
  if (report.status !== "pass") {
    await recordStage(input, state, {
      stage,
      status: "failed",
      attemptCount: 1,
      issueCodes: report.issues.map((item) => item.code),
      repairApplied: false,
      message: `${stage} failed.`
    }, report.issues);
    throw new GeminiGenerationError(`${stage} failed validation.`, {
      failureKind: "content_validation",
      retryable: false
    });
  }
  return recordStage(input, state, {
    stage,
    status: "succeeded",
    attemptCount: 1,
    issueCodes: [],
    repairApplied: false,
    message: `${stage} passed.`
  });
}

async function recordStage(
  input: Parameters<typeof runStagedGeneration>[0],
  state: StagedGenerationState,
  summary: GenerationStageSummary,
  issues: readonly ValidationIssue[] = [],
  repairSummary: readonly string[] = []
): Promise<StagedGenerationState> {
  const next: StagedGenerationState = {
    ...state,
    stageSummaries: [...state.stageSummaries, summary]
  };
  await input.onStageEvent?.({
    stage: summary.stage,
    status: summary.status,
    attempt: summary.attemptCount,
    message: summary.message,
    state: next,
    issues,
    repairSummary
  });
  return next;
}

function decomposePack(pack: ContentPack): {
  readonly scaffold: GraphScaffold;
  readonly evidence: EvidenceLayer;
  readonly resolution: ResolutionLayer;
} {
  return {
    scaffold: {
      packId: pack.packId,
      title: pack.title,
      brief: pack.brief,
      crisis: pack.crisis,
      nodes: pack.nodes,
      edges: pack.edges,
      roughStoryBeats: pack.nodes.map((node) => node.title)
    },
    evidence: {
      activities: pack.activities,
      environmentProps: pack.environmentProps,
      clues: pack.clues,
      claims: pack.claims
    },
    resolution: {
      finalOutcomes: pack.finalOutcomes,
      recapAtoms: pack.recapAtoms,
      storyBadges: pack.storyBadges
    }
  };
}

function repairGraphScaffold(scaffold: GraphScaffold, report: ValidationReport): { readonly value: GraphScaffold; readonly applied: readonly string[] } {
  const next = structuredClone(scaffold);
  const applied: string[] = [];
  const finale = next.nodes.find((node) => node.kind === "finale");
  for (const item of report.issues) {
    if (item.code === "graph.dead_end_node" && item.entityId !== undefined && finale !== undefined) {
      next.edges.push({ from: item.entityId, to: finale.id, condition: "repair path" });
      applied.push(`Added scaffold repair edge from ${item.entityId} to ${finale.id}.`);
    }
  }
  return { value: parseGraphScaffold(next), applied };
}

function repairEvidenceLayer(scaffold: GraphScaffold, evidence: EvidenceLayer, report: ValidationReport): { readonly value: EvidenceLayer; readonly applied: readonly string[] } {
  const pack = assembleContentPack({
    brief: scaffold.brief,
    scaffold,
    evidence,
    resolution: minimalResolutionFromEvidence(evidence),
    provider: "gemini"
  });
  const repair = repairContentPack(pack, report);
  return {
    value: {
      activities: repair.pack.activities,
      environmentProps: repair.pack.environmentProps,
      clues: repair.pack.clues,
      claims: repair.pack.claims
    },
    applied: repair.applied
  };
}

function repairResolutionLayer(evidence: EvidenceLayer, resolution: ResolutionLayer, report: ValidationReport): { readonly value: ResolutionLayer; readonly applied: readonly string[] } {
  const next = structuredClone(resolution);
  const applied: string[] = [];
  while (next.finalOutcomes.length < 3) {
    const suffix = String(next.finalOutcomes.length + 1);
    const claimId = evidence.claims[0]?.id ?? "claim_missing";
    const recapId = next.recapAtoms[0]?.id ?? `recap_repair_${suffix}`;
    if (!next.recapAtoms.some((recap) => recap.id === recapId)) {
      next.recapAtoms.push({ id: recapId, trigger: `repair_${suffix}`, text: "A repaired recap keeps the ending explainable." });
    }
    next.finalOutcomes.push({
      id: `finale_repair_${suffix}`,
      title: `Repair finale ${suffix}`,
      requiredClaimIds: [claimId],
      consequenceLevel: "mixed",
      recapAtomIds: [recapId],
      summary: "A repaired final outcome keeps the adventure exportable."
    });
    applied.push(`Added repaired finale ${suffix}.`);
  }
  if (report.issues.some((item) => item.code === "design.recap_coverage_low")) {
    while (next.recapAtoms.length < 10) {
      const suffix = String(next.recapAtoms.length + 1);
      next.recapAtoms.push({
        id: `recap_repair_${suffix}`,
        trigger: `repair_${suffix}`,
        text: `Repair recap ${suffix} preserves table memory.`
      });
      applied.push(`Added repaired recap ${suffix}.`);
    }
  }
  return { value: parseResolutionLayer(next), applied };
}

function minimalResolutionFromEvidence(evidence: EvidenceLayer): ResolutionLayer {
  const claimId = evidence.claims[0]?.id ?? "claim_missing";
  return {
    finalOutcomes: [
      { id: "finale_stage_placeholder_a", title: "Placeholder A", requiredClaimIds: [claimId], consequenceLevel: "best", recapAtomIds: ["recap_stage_placeholder"], summary: "Placeholder ending." },
      { id: "finale_stage_placeholder_b", title: "Placeholder B", requiredClaimIds: [claimId], consequenceLevel: "mixed", recapAtomIds: ["recap_stage_placeholder"], summary: "Placeholder ending." },
      { id: "finale_stage_placeholder_c", title: "Placeholder C", requiredClaimIds: [claimId], consequenceLevel: "costly", recapAtomIds: ["recap_stage_placeholder"], summary: "Placeholder ending." }
    ],
    recapAtoms: [{ id: "recap_stage_placeholder", trigger: "stage_validation", text: "Stage validation placeholder recap." }],
    storyBadges: []
  };
}

function requireValue<T>(value: T | undefined, label: string): T {
  if (value === undefined) {
    throw new Error(`Missing ${label}.`);
  }
  return value;
}

function EntityIdFromUnknown(value: unknown, path: string): string {
  try {
    return MapNodeSchema.shape.id.parse(value);
  } catch (error) {
    throw new Error(`${path}: ${error instanceof Error ? error.message : "invalid id"}`);
  }
}

function stringFromUnknown(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${path}: expected non-empty string`);
  }
  return value;
}

function stringArrayFromUnknown(value: unknown, path: string): readonly string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${path}: expected non-empty string array`);
  }
  const items: readonly unknown[] = value;
  if (!items.every((item) => typeof item === "string" && item.trim().length > 0)) {
    throw new Error(`${path}: expected non-empty string array`);
  }
  return items.map((item) => item as string);
}

function validationReportFromIssues(issues: readonly ValidationIssue[], now: Date): ValidationReport {
  const categoryScores = buildCategoryScores(issues);
  return {
    status: issues.some((item) => item.severity === "critical" || item.severity === "error") ? "fail" : "pass",
    score: Math.min(...Object.values(categoryScores)),
    categoryScores,
    issues: [...issues],
    checkedAt: now.toISOString()
  };
}

function getReachableNodeIdsFromGraph(
  nodes: readonly ContentPack["nodes"][number][],
  edges: readonly ContentPack["edges"][number][]
): Set<string> {
  const start = nodes.find((node) => node.kind === "start")?.id ?? nodes[0]?.id;
  const reachable = new Set<string>();
  if (start === undefined) return reachable;

  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined || reachable.has(current)) continue;
    reachable.add(current);
    for (const edge of edges.filter((candidate) => candidate.from === current)) {
      queue.push(edge.to);
    }
  }
  return reachable;
}

function collectEvidenceEffectTargets(evidence: EvidenceLayer): {
  readonly clues: ReadonlySet<string>;
  readonly claims: ReadonlySet<string>;
} {
  const clues = new Set<string>();
  const claims = new Set<string>();
  for (const activity of evidence.activities) {
    for (const option of activity.options) {
      for (const effect of [...option.successEffects, ...option.failureEffects]) {
        if (effect.targetId === undefined) continue;
        if (effect.type === "unlockClue") clues.add(effect.targetId);
        if (effect.type === "addClaim") claims.add(effect.targetId);
      }
    }
  }
  return { clues, claims };
}

export function generateDeterministicPack(input: AdventureBrief, settingsInput: Partial<GenerationSettings> = {}): ContentPack {
  const brief = AdventureBriefSchema.parse(input);
  const settings = GenerationSettingsSchema.parse(settingsInput);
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

  return applyDeterministicSettings(ContentPackSchema.parse(pack), settings);
}

function applyDeterministicSettings(pack: ContentPack, settings: GenerationSettings): ContentPack {
  const next = structuredClone(pack);
  const requestedNodes = Math.max(next.nodes.length, settings.targetNodeCount);
  const requestedActivities = Math.max(next.activities.length, settings.targetActivityCount);
  const requestedClues = Math.max(next.clues.length, settings.targetClueCount);
  const requestedFinales = Math.max(next.finalOutcomes.length, settings.targetFinaleCount);

  for (let index = next.nodes.length; index < requestedNodes; index += 1) {
    const suffix = String(index - 6);
    const nodeId = `optional_site_${suffix}`;
    const clueId = `clue_optional_${suffix}`;
    const recapId = `recap_optional_${suffix}`;
    const activityId = `inspect_optional_${suffix}`;
    const previous = next.nodes.at(-2)?.id ?? "ritual";
    next.edges = next.edges.filter((edge) => !(edge.from === previous && edge.to === "council"));
    next.nodes.splice(next.nodes.length - 1, 0, {
      id: nodeId,
      kind: "investigation",
      title: `Optional Site ${suffix}`,
      description: settings.mustInclude.trim().length > 0
        ? `A configurable investigation beat that includes ${settings.mustInclude.trim()}.`
        : "A configurable investigation beat created from generation settings."
    });
    next.edges.push({ from: previous, to: nodeId }, { from: nodeId, to: "council" });
    next.clues.push({
      id: clueId,
      title: `Optional clue ${suffix}`,
      reveals: settings.designNotes.trim().length > 0
        ? settings.designNotes.trim()
        : "The optional site creates another route into the council claims.",
      supportsClaimIds: ["claim_escape"]
    });
    next.recapAtoms.push({
      id: recapId,
      trigger: activityId,
      text: `The party investigated optional site ${suffix}.`
    });
    next.activities.push(buildActivity(
      activityId,
      nodeId,
      "investigation",
      `Inspect optional site ${suffix}`,
      "Turn generated constraints into playable evidence.",
      "Local guide",
      [clueId, recapId]
    ));
  }

  for (let index = next.activities.length; index < requestedActivities; index += 1) {
    const suffix = String(index + 1);
    const clueId = next.clues.length < requestedClues ? `clue_setting_${suffix}` : "clue_escape";
    const recapId = `recap_setting_${suffix}`;
    if (!next.clues.some((clue) => clue.id === clueId)) {
      next.clues.push({
        id: clueId,
        title: `Setting clue ${suffix}`,
        reveals: settings.mustInclude.trim() || "A generated constraint becomes concrete evidence.",
        supportsClaimIds: ["claim_escape"]
      });
    }
    next.recapAtoms.push({
      id: recapId,
      trigger: `setting_activity_${suffix}`,
      text: `The party followed a generated setting constraint ${suffix}.`
    });
    next.activities.push(buildActivity(
      `setting_activity_${suffix}`,
      "market",
      "social",
      `Resolve setting constraint ${suffix}`,
      settings.avoid.trim().length > 0
        ? `Avoid ${settings.avoid.trim()} while keeping the scenario playable.`
        : "Convert generation settings into table action.",
      "Campaign editor",
      [clueId, recapId]
    ));
  }

  for (let index = next.clues.length; index < requestedClues; index += 1) {
    const suffix = String(index + 1);
    const clueId = `clue_extra_${suffix}`;
    next.clues.push({
      id: clueId,
      title: `Extra clue ${suffix}`,
      reveals: "Additional evidence requested by generation settings.",
      supportsClaimIds: ["claim_escape"]
    });
    const recapId = `recap_extra_clue_${suffix}`;
    next.recapAtoms.push({
      id: recapId,
      trigger: `discover_extra_${suffix}`,
      text: `The party discovered extra clue ${suffix}.`
    });
    next.activities.push(buildActivity(
      `discover_extra_${suffix}`,
      "archive",
      "investigation",
      `Discover extra clue ${suffix}`,
      "Keep additional clues discoverable in play.",
      "Archive clerk",
      [clueId, recapId]
    ));
  }

  for (let index = next.finalOutcomes.length; index < requestedFinales; index += 1) {
    const suffix = String(index + 1);
    const recapId = `recap_finale_extra_${suffix}`;
    next.recapAtoms.push({
      id: recapId,
      trigger: `finale_extra_${suffix}`,
      text: `The council resolved extra finale ${suffix}.`
    });
    next.finalOutcomes.push({
      id: `finale_extra_${suffix}`,
      title: `Extra finale ${suffix}`,
      requiredClaimIds: ["claim_escape"],
      consequenceLevel: index % 2 === 0 ? "mixed" : "costly",
      recapAtomIds: [recapId, "recap_council"],
      summary: "An additional ending branch requested by generation settings."
    });
  }

  return ContentPackSchema.parse({
    ...next,
    provenance: {
      ...next.provenance,
      workflowVersion: `${next.provenance.workflowVersion}:settings-${String(settings.targetNodeCount)}-${String(settings.targetActivityCount)}-${String(settings.targetClueCount)}-${String(settings.targetFinaleCount)}`
    }
  });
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

    if (item.code === "design.activity_without_recap") {
      const activity = next.activities.find((candidate) => candidate.id === item.entityId);
      if (activity !== undefined && activity.options.length > 0) {
        const recapId = `${activity.id}_repair_recap`;
        if (!next.recapAtoms.some((recap) => recap.id === recapId)) {
          next.recapAtoms.push({
            id: recapId,
            trigger: activity.id,
            text: `The ${activity.title.toLowerCase()} changes the frontier situation.`
          });
        }
        const hasRecap = activity.options.some((option) =>
          [...option.successEffects, ...option.failureEffects].some((effect) => effect.type === "recap")
        );
        if (!hasRecap) {
          activity.options[0]?.successEffects.push({ type: "recap", targetId: recapId });
          applied.push(`Added recap ${recapId} to activity ${activity.id}.`);
        }
      }
    }

    if (item.code === "design.failure_dead_end") {
      const activity = next.activities.find((candidate) => candidate.id === item.entityId);
      if (activity !== undefined) {
        for (const option of activity.options) {
          const failureProgresses = option.failureEffects.some((effect) =>
            ["threat", "unlockNode", "costlyProgress", "advanceTime", "enemyMoves", "finaleModifier"].includes(effect.type)
          );
          if (!failureProgresses) {
            option.failureEffects.push({
              type: "costlyProgress",
              text: "Failure still advances the scene at a cost.",
              value: 1
            });
          }
        }
        applied.push(`Added costly failure progress to activity ${activity.id}.`);
      }
    }

    if (item.code === "design.conflict_without_noncombat_option") {
      const activity = next.activities.find((candidate) => candidate.id === item.entityId);
      const option = activity?.options[0];
      if (activity !== undefined && option !== undefined) {
        option.approach = "technical";
        option.label = option.label.trim().length > 0 ? option.label : "Use the environment";
        applied.push(`Converted one option in conflict ${activity.id} to a non-combat approach.`);
      }
    }

    if (item.code === "design.claim_without_finale" && firstFinale !== undefined) {
      if (!firstFinale.requiredClaimIds.includes(item.entityId)) {
        firstFinale.requiredClaimIds.push(item.entityId);
        applied.push(`Attached claim ${item.entityId} to finale ${firstFinale.id}.`);
      }
    }

    if (item.code === "design.claim_not_acquireable") {
      const activity = next.activities[0];
      if (activity !== undefined && activity.options[0] !== undefined) {
        activity.options[0].successEffects.push({ type: "addClaim", targetId: item.entityId });
        applied.push(`Granted claim ${item.entityId} from activity ${activity.id}.`);
      }
    }

    if (item.code === "design.clue_without_claim_support") {
      const clue = next.clues.find((candidate) => candidate.id === item.entityId);
      const claim = next.claims[0];
      if (clue !== undefined && claim !== undefined) {
        if (!clue.supportsClaimIds.includes(claim.id)) {
          clue.supportsClaimIds.push(claim.id);
        }
        if (!claim.sourceClueIds.includes(clue.id)) {
          claim.sourceClueIds.push(clue.id);
        }
        applied.push(`Linked clue ${clue.id} to claim ${claim.id}.`);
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
