import {
  createExportFiles,
  GeminiGenerationError,
  generateDeterministicPack,
  repairContentPack,
  simulateContentPack,
  validateExportReadiness,
  validateContentPack,
  type PackGeneratorAdapter
} from "@frontier-forge/generator-core";
import {
  BASE_PROMPT_REGISTRY,
  PRODUCT_REPAIR_POLICIES,
  PRODUCT_WORKFLOW_NODES,
  PROMPT_REGISTRY_VERSION
} from "@frontier-forge/prompts";
import {
  createInMemoryProductRepository,
  type GateChecklistRow,
  type ProductRepository,
  type RunRecord,
  type RunType
} from "@frontier-forge/db";
import {
  AdventureBriefSchema,
  ContentPackSchema,
  type AdventureBrief,
  type ContentPack,
  type SimulationSummary,
  type ValidationReport
} from "@frontier-forge/schemas";
import { z } from "zod";

import { createStoredZip, sha256 } from "./product-zip.js";
import { createInlineJobQueue, type ProductJobQueue } from "./job-queue.js";
import { createInMemoryExportStorage, type ExportStorage } from "./export-storage.js";

export type ProductService = ReturnType<typeof createProductService>;

const issueSuggestions: Record<string, string> = {
  "schema.invalid": "Open the JSON panel, fix the invalid field, and save a new pack version.",
  "reference.edge_from_missing": "Reconnect or remove the edge that starts from a missing node.",
  "reference.edge_to_missing": "Reconnect the edge to an existing node or add the missing node.",
  "reference.activity_node_missing": "Move the activity to an existing graph node.",
  "reference.environment_prop_missing": "Add the missing environment prop or remove the stale prop reference.",
  "reference.clue_missing": "Create the clue or change the effect target to an existing clue.",
  "reference.claim_missing": "Create the claim or change the effect target to an existing claim.",
  "reference.finale_missing": "Create the finale outcome or change the finale modifier target.",
  "reference.recap_missing": "Create the recap atom or remove the stale recap effect.",
  "graph.unreachable_node": "Add an incoming path from the start branch or remove the orphan node.",
  "graph.dead_end_node": "Add an outgoing edge or convert this node to a finale.",
  "design.failure_dead_end": "Add costly progress, threat, time advance, unlock, or enemy movement on failure.",
  "design.claim_without_finale": "Use the claim in at least one final outcome requirement.",
  "design.conflict_without_environment": "Attach 2-4 usable environment props to this conflict activity.",
  "design.conflict_without_noncombat_option": "Add a social, stealth, technical, or exploration option to the conflict.",
  "design.environment_prop_without_state_transition": "Add a from/to state transition so the prop changes play state.",
  "design.clue_without_claim_support": "Connect the clue to at least one claim it supports.",
  "design.clue_without_discovery": "Add an activity effect that unlocks this clue.",
  "design.claim_not_acquireable": "Add an activity effect that grants this claim before finale resolution.",
  "design.too_few_final_outcomes": "Create at least three final outcomes with distinct consequences.",
  "graph.invalid_start_count": "Keep exactly one start node in the graph.",
  "graph.missing_finale_node": "Add a finale node and connect reachable paths to it.",
  "export.private_content": "Remove private notes, chain-of-thought, and secret-key material from exportable pack JSON.",
  "export.validation_required": "Run validation and resolve blocking issues before export.",
  "export.approval_required": "Record human approval before export.",
  "export.simulation_missing": "Run simulation so export includes current coverage data.",
  "design.activity_without_recap": "Add a recap effect so the post-game chronicle can mention this activity.",
  "design.recap_coverage_low": "Add more recap atoms for major activities and consequences."
};

export function createProductService(
  repository: ProductRepository = createInMemoryProductRepository(),
  jobQueue: ProductJobQueue = createInlineJobQueue(),
  exportStorage: ExportStorage = createInMemoryExportStorage(),
  generator: PackGeneratorAdapter = {
    kind: "deterministic",
    generatePack(brief) {
      return Promise.resolve(generateDeterministicPack(brief));
    }
  }
) {
  return {
    repository,
    exportStorage,
    generator,
    async getHealthSnapshot() {
      return {
        database: await repository.getHealth(),
        projects: await repository.listProjects(),
        packs: await repository.listPacks(),
        runs: await repository.listRuns(),
        exports: sanitizeExports(await repository.listExports()),
        auditEvents: await repository.listAuditEvents()
      };
    },
    async listProjects() {
      await repository.ensureLocalProject("Local Frontier Forge Project");
      return repository.listProjects();
    },
    async createProject(input: unknown) {
      const parsed = ProjectInputSchema.parse(input);
      const timestamp = new Date().toISOString();
      const id = parsed.id ?? `project_${slug(parsed.name)}_${String(Date.now())}`;
      const project = await repository.saveProject({
        id,
        name: parsed.name,
        worldBible: parsed.worldBible ?? "",
        styleBible: parsed.styleBible ?? "",
        createdAt: timestamp,
        updatedAt: timestamp
      });
      await audit(repository, "project.created", project.id, `Created project ${project.name}.`);
      return project;
    },
    async updateProject(projectId: string, input: unknown) {
      const parsed = ProjectInputSchema.partial().parse(input);
      const update: {
        name?: string;
        worldBible?: string;
        styleBible?: string;
        updatedAt: string;
      } = {
        updatedAt: new Date().toISOString()
      };
      if (parsed.name !== undefined) update.name = parsed.name;
      if (parsed.worldBible !== undefined) update.worldBible = parsed.worldBible;
      if (parsed.styleBible !== undefined) update.styleBible = parsed.styleBible;
      const project = await repository.updateProject(projectId, update);
      await audit(repository, "project.updated", project.id, `Updated project ${project.name}.`);
      return project;
    },
    async generatePack(input: unknown) {
      const brief = AdventureBriefSchema.parse(input);
      const project = await repository.ensureLocalProject("Local Frontier Forge Project");
      const run = await createRun(repository, jobQueue, "generation", undefined, `Queued ${generator.kind} generation.`);
      await repository.updateRun(run.id, {
        status: "running",
        progress: 35,
        detail: `Generating ${generator.kind} draft entities.`
      });

      let pack: ContentPack;
      try {
        pack = await generator.generatePack(brief);
      } catch (error) {
        const message = error instanceof Error ? error.message : `${generator.kind} generation failed.`;
        await repository.updateRun(run.id, {
          status: "failed",
          progress: 100,
          detail: `${generator.kind} generation failed.`,
          error: message,
          finishedAt: new Date().toISOString()
        });
        throw new ProductHttpError(
          error instanceof GeminiGenerationError ? 503 : 502,
          `${generator.kind} generation failed: ${message}`
        );
      }
      const validationReport = validateContentPack(pack);
      if (validationReport.status !== "pass") {
        await repository.updateRun(run.id, {
          status: "failed",
          progress: 100,
          detail: `${generator.kind} generation returned invalid content.`,
          error: validationReport.issues.map((issue) => issue.message).join(" "),
          finishedAt: new Date().toISOString()
        });
        throw new ProductHttpError(422, `${generator.kind} generation returned invalid content.`);
      }
      const timestamp = new Date().toISOString();
      const record = await repository.savePack({
        id: pack.packId,
        projectId: project.id,
        status: "draft",
        brief,
        pack,
        updatedAt: timestamp
      });
      await repository.savePackVersion({
        id: `version_${pack.packId}_${String(Date.now())}`,
        packId: pack.packId,
        version: (await repository.listPackVersions(pack.packId)).length + 1,
        reason: `Generated ${generator.kind} draft`,
        pack,
        createdAt: timestamp
      });
      const finished = await repository.updateRun(run.id, {
        status: "succeeded",
        packId: pack.packId,
        progress: 100,
        detail: `${generator.kind} draft generated.`,
        finishedAt: timestamp
      });
      await audit(repository, "pack.generated", pack.packId, `Generated pack ${pack.title} with ${generator.kind}.`);
      return { run: finished, pack: record };
    },
    async listPacks(projectId?: string) {
      await repository.ensureLocalProject("Local Frontier Forge Project");
      return repository.listPacks(projectId);
    },
    async getPack(packId: string) {
      return repository.getPack(packId);
    },
    async updatePack(packId: string, input: unknown) {
      const existing = await requirePack(repository, packId);
      const pack = ContentPackSchema.parse(input);
      const timestamp = new Date().toISOString();
      const updated = await repository.updatePack(packId, {
        pack,
        status: "draft",
        validationReport: undefined,
        simulationSummary: undefined,
        approvedAt: undefined,
        exportedAt: undefined,
        updatedAt: timestamp
      });
      await repository.savePackVersion({
        id: `version_${packId}_${String(Date.now())}`,
        packId,
        version: (await repository.listPackVersions(packId)).length + 1,
        reason: "Updated pack body",
        pack,
        createdAt: timestamp
      });
      await audit(repository, "pack.updated", packId, `Updated pack ${existing.pack.title}.`);
      return updated;
    },
    async updateEntity(packId: string, input: unknown) {
      const parsed = EntityUpdateSchema.parse(input);
      const record = await requirePack(repository, packId);
      const pack = replaceEntity(record.pack, parsed.entityKind, parsed.entityId, parsed.body);
      const timestamp = new Date().toISOString();
      const updated = await repository.updatePack(packId, {
        pack,
        status: "draft",
        validationReport: undefined,
        simulationSummary: undefined,
        approvedAt: undefined,
        exportedAt: undefined,
        updatedAt: timestamp
      });
      await repository.savePackVersion({
        id: `version_${packId}_${String(Date.now())}`,
        packId,
        version: (await repository.listPackVersions(packId)).length + 1,
        reason: `Updated ${parsed.entityKind} ${parsed.entityId}`,
        pack,
        createdAt: timestamp
      });
      await audit(repository, "entity.updated", parsed.entityId, `Updated ${parsed.entityKind} ${parsed.entityId}.`);
      return updated;
    },
    async listPackVersions(packId: string) {
      return repository.listPackVersions(packId);
    },
    async validatePack(packId: string) {
      const record = await requirePack(repository, packId);
      const run = await createRun(repository, jobQueue, "validation", packId, "Queued validation gates.");
      await repository.updateRun(run.id, {
        status: "running",
        progress: 45,
        detail: "Running schema, reference, graph, and design validation."
      });
      const validationReport = validateContentPack(record.pack);
      const enrichedReport = {
        ...validationReport,
        issues: validationReport.issues.map((issue) => ({
          ...issue,
          suggestion: issueSuggestions[issue.code] ?? "Inspect the affected entity and rerun validation after the fix."
        }))
      };
      const updated = await repository.updatePack(packId, {
        validationReport: enrichedReport,
        status: validationReport.status === "pass" ? "validated" : "draft",
        updatedAt: new Date().toISOString()
      });
      const finished = await repository.updateRun(run.id, {
        status: "succeeded",
        progress: 100,
        detail: validationReport.status === "pass" ? "Validation passed." : "Validation found blocking issues.",
        finishedAt: new Date().toISOString()
      });
      await audit(repository, "pack.validated", packId, `Validation ${validationReport.status} with score ${String(validationReport.score)}.`);
      return { run: finished, pack: updated, validationReport: enrichedReport };
    },
    async repairPack(packId: string) {
      const record = await requirePack(repository, packId);
      const validationReport = validateContentPack(record.pack);
      const repair = repairContentPack(record.pack, validationReport);
      const timestamp = new Date().toISOString();
      const updated = await repository.updatePack(packId, {
        pack: repair.pack,
        status: "draft",
        validationReport: undefined,
        simulationSummary: undefined,
        approvedAt: undefined,
        exportedAt: undefined,
        updatedAt: timestamp
      });
      await repository.savePackVersion({
        id: `version_${packId}_${String(Date.now())}`,
        packId,
        version: (await repository.listPackVersions(packId)).length + 1,
        reason: `Applied deterministic repair: ${repair.applied.join("; ") || "no changes"}`,
        pack: repair.pack,
        createdAt: timestamp
      });
      await audit(repository, "pack.repaired", packId, repair.applied.join("; ") || "No deterministic repairs applied.");
      return { pack: updated, applied: repair.applied };
    },
    async simulatePack(packId: string, runs = 50) {
      const record = await requirePack(repository, packId);
      const run = await createRun(repository, jobQueue, "simulation", packId, `Queued ${String(runs)} simulation runs.`);
      await repository.updateRun(run.id, {
        status: "running",
        progress: 50,
        detail: "Running deterministic simulation policy."
      });
      const simulationSummary = simulateContentPack(record.pack, runs);
      const updated = await repository.updatePack(packId, {
        simulationSummary,
        updatedAt: new Date().toISOString()
      });
      const finished = await repository.updateRun(run.id, {
        status: "succeeded",
        progress: 100,
        detail: `Simulation completed with ${String(Math.round(simulationSummary.completionRate * 100))}% completion.`,
        finishedAt: new Date().toISOString()
      });
      await audit(repository, "pack.simulated", packId, `Simulated ${String(runs)} runs.`);
      return { run: finished, pack: updated, simulationSummary };
    },
    async approvePack(packId: string, input: unknown = {}) {
      const record = await requirePack(repository, packId);
      if (record.validationReport?.status !== "pass") {
        throw new ProductHttpError(409, "Pack must pass validation before approval.");
      }

      const { comment } = ApprovalRequestSchema.parse(input);
      const checklist = buildExportGate(record);
      const timestamp = new Date().toISOString();
      await repository.saveApproval({
        id: `approval_${packId}_${String(Date.now())}`,
        packId,
        checklist,
        comment,
        approvedAt: timestamp
      });
      const updated = await repository.updatePack(packId, {
        status: "approved",
        approvedAt: timestamp,
        updatedAt: timestamp
      });
      await audit(repository, "pack.approved", packId, "Human approval recorded.");
      return updated;
    },
    async exportPack(packId: string) {
      const record = await requirePack(repository, packId);
      const exportReadiness = validateExportReadiness({
        pack: record.pack,
        ...(record.validationReport === undefined ? {} : { validationReport: record.validationReport }),
        ...(record.approvedAt === undefined ? {} : { approvedAt: record.approvedAt }),
        ...(record.simulationSummary === undefined ? {} : { simulationSummary: record.simulationSummary })
      });
      if (exportReadiness.status !== "pass") {
        throw new ProductHttpError(409, exportReadiness.issues.map((item) => item.message).join(" "));
      }
      const validationReport = record.validationReport;
      const simulationSummary = record.simulationSummary;
      if (validationReport === undefined || simulationSummary === undefined) {
        throw new ProductHttpError(409, "Pack must pass validation and simulation before export.");
      }

      const run = await createRun(repository, jobQueue, "export", packId, "Queued canonical ZIP export.");
      await repository.updateRun(run.id, {
        status: "running",
        progress: 55,
        detail: "Building canonical JSON and ZIP manifest."
      });
      const timestamp = Date.now();
      const exportId = `export_${packId}_${String(timestamp)}`;
      const { manifest, files } = createExportFiles({
        exportId,
        pack: record.pack,
        validationReport,
        simulationSummary,
        hash: sha256
      });
      const bytes = createStoredZip(files);
      const storageKey = `exports/${packId}/${exportId}.zip`;
      try {
        await exportStorage.putObject(storageKey, bytes);
        const stored = await exportStorage.headObject(storageKey);
        if (stored === undefined || stored.size !== bytes.byteLength) {
          throw new ProductHttpError(503, "MinIO export object was not stored correctly.");
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Export storage failed.";
        await repository.updateRun(run.id, {
          status: "failed",
          progress: 100,
          detail: "Export ZIP failed.",
          error: message,
          finishedAt: new Date().toISOString()
        });
        if (error instanceof ProductHttpError) {
          throw error;
        }
        throw new ProductHttpError(503, `Export storage failed: ${message}`);
      }
      const exportRecord = await repository.saveExport({
        id: exportId,
        packId,
        filename: `${packId}.zip`,
        contentType: "application/zip",
        bytes,
        storageKey,
        manifest,
        createdAt: new Date().toISOString()
      });
      const finished = await repository.updateRun(run.id, {
        status: "succeeded",
        progress: 100,
        detail: "Export ZIP is ready.",
        finishedAt: new Date().toISOString()
      });
      const updated = await repository.updatePack(packId, {
        status: "exported",
        exportedAt: new Date().toISOString(),
        simulationSummary,
        updatedAt: new Date().toISOString()
      });
      await audit(repository, "pack.exported", packId, `Exported ${exportRecord.filename}.`);
      return { run: finished, pack: updated, export: exportRecord };
    },
    async listRuns(packId?: string) {
      return repository.listRuns(packId);
    },
    async getRun(runId: string) {
      return repository.getRun(runId);
    },
    async getExportDownload(exportId: string) {
      const record = await repository.getExport(exportId);
      if (record === undefined) {
        return undefined;
      }
      const bytes = await exportStorage.getObject(record.storageKey);
      if (bytes === undefined) {
        throw new ProductHttpError(503, `Export object ${record.storageKey} is missing from MinIO.`);
      }
      return { record, bytes };
    },
    async listExports(packId?: string) {
      return sanitizeExports(await repository.listExports(packId));
    },
    async listApprovals(packId: string) {
      return repository.listApprovals(packId);
    },
    async buildPackState(packId?: string) {
      await repository.ensureLocalProject("Local Frontier Forge Project");
      const projects = await repository.listProjects();
      const packs = await repository.listPacks();
      const selectedPack = packId === undefined ? packs[0] : await repository.getPack(packId);
      const runs = await repository.listRuns(selectedPack?.id);
      const exports = sanitizeExports(await repository.listExports(selectedPack?.id));
      const approvals = selectedPack === undefined ? [] : await repository.listApprovals(selectedPack.id);
      const auditEvents = await repository.listAuditEvents();
      return {
        projects,
        packs,
        selectedPack,
        runs,
        exports,
        approvals,
        auditEvents,
        exportGate: selectedPack === undefined ? [] : buildExportGate(selectedPack)
      };
    },
    async buildOpsSnapshot(bucket: string) {
      const database = await repository.getHealth();
      const runs = await repository.listRuns();
      const queueSummaries = await jobQueue.getQueueSummary();
      const storageHealth = await exportStorage.getHealth();
      return {
        database,
        queueMode: jobQueue.mode,
        queues: queueSummaries.map((summary) => ({
          ...summary,
          queued: summary.queued + runs.filter((run) => run.type === summary.name && run.status === "queued").length,
          running: summary.running + runs.filter((run) => run.type === summary.name && run.status === "running").length,
          failed: summary.failed + runs.filter((run) => run.type === summary.name && run.status === "failed").length
        })),
        storage: {
          status: exportStorage.mode,
          bucket: exportStorage.bucket || bucket,
          health: storageHealth
        },
        prompts: {
          registryVersion: PROMPT_REGISTRY_VERSION,
          prompts: BASE_PROMPT_REGISTRY,
          workflowNodes: PRODUCT_WORKFLOW_NODES,
          repairPolicies: PRODUCT_REPAIR_POLICIES
        },
        recentRuns: runs.slice(0, 20),
        recentAuditEvents: await repository.listAuditEvents(20)
      };
    }
  };
}

export class ProductHttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string
  ) {
    super(message);
  }
}

export function parseBrief(input: unknown): AdventureBrief {
  return AdventureBriefSchema.parse(input);
}

export function parsePack(input: unknown): ContentPack {
  return ContentPackSchema.parse(input);
}

const ProjectInputSchema = z.object({
  id: zodId().optional(),
  name: z.string().min(3).max(120),
  worldBible: z.string().max(4_000).optional(),
  styleBible: z.string().max(4_000).optional()
});

const EntityUpdateSchema = z.object({
  entityKind: ContentEntityKindSchema(),
  entityId: zodId(),
  body: z.unknown()
});

const ApprovalRequestSchema = z.object({
  comment: z.string().max(1_000).default("Approved for local export.")
});

function zodId() {
  return z.string().min(1).regex(/^[a-z][a-z0-9_-]*$/);
}

function ContentEntityKindSchema() {
  return z.enum(["node", "activity", "clue", "claim", "finale", "prop", "recap"]);
}

async function requirePack(repository: ProductRepository, packId: string) {
  const record = await repository.getPack(packId);
  if (record === undefined) {
    throw new ProductHttpError(404, `Pack ${packId} was not found.`);
  }
  return record;
}

async function createRun(
  repository: ProductRepository,
  jobQueue: ProductJobQueue,
  type: RunType,
  packId: string | undefined,
  detail: string
): Promise<RunRecord> {
  const run = await repository.saveRun({
    id: `run_${type}_${String(Date.now())}_${Math.random().toString(16).slice(2, 8)}`,
    type,
    status: "queued",
    ...(packId === undefined ? {} : { packId }),
    progress: 0,
    detail,
    createdAt: new Date().toISOString()
  });
  await jobQueue.enqueue(type, {
    runId: run.id,
    ...(packId === undefined ? {} : { packId }),
    detail
  });
  return run;
}

async function audit(
  repository: ProductRepository,
  type: string,
  entityId: string | undefined,
  summary: string
) {
  await repository.saveAuditEvent({
    id: `audit_${String(Date.now())}_${Math.random().toString(16).slice(2, 8)}`,
    type,
    ...(entityId === undefined ? {} : { entityId }),
    summary,
    createdAt: new Date().toISOString()
  });
}

function buildExportGate(record: {
  readonly pack: ContentPack;
  readonly validationReport?: ValidationReport;
  readonly simulationSummary?: SimulationSummary;
  readonly approvedAt?: string;
}): readonly GateChecklistRow[] {
  return [
    {
      id: "validation",
      label: "Validation",
      status: record.validationReport?.status === "pass" ? "pass" : "blocked",
      detail:
        record.validationReport?.status === "pass"
          ? "Schema, references, graph, and design gates passed."
          : "Run validation and resolve blocking issues."
    },
    {
      id: "simulation",
      label: "Simulation",
      status:
        record.simulationSummary === undefined
          ? "queued"
          : record.simulationSummary.completionRate >= 1
            ? "pass"
            : "warning",
      detail:
        record.simulationSummary === undefined
          ? "Simulation has not run for the latest pack state."
          : `${String(record.simulationSummary.runs)} runs, ${String(Math.round(record.simulationSummary.completionRate * 100))}% completion.`
    },
    {
      id: "approval",
      label: "Human approval",
      status: record.approvedAt === undefined ? "blocked" : "pass",
      detail:
        record.approvedAt === undefined
          ? "A human reviewer must approve before export."
          : `Approved at ${record.approvedAt}.`
    },
    {
      id: "export",
      label: "Export readiness",
      status: validateExportReadiness({
        pack: record.pack,
        ...(record.validationReport === undefined ? {} : { validationReport: record.validationReport }),
        ...(record.approvedAt === undefined ? {} : { approvedAt: record.approvedAt }),
        ...(record.simulationSummary === undefined ? {} : { simulationSummary: record.simulationSummary })
      }).status === "pass"
        ? "pass"
        : "blocked",
      detail: "Export requires validation pass, current simulation, and human approval."
    }
  ];
}

function sanitizeExports<
  T extends {
    readonly id: string;
    readonly bytes: Uint8Array;
    readonly storageKey: string;
  }
>(records: readonly T[]) {
  return records.map((record) => {
    const { bytes: _bytes, storageKey, ...rest } = record;
    void storageKey;
    return {
      ...rest,
      size: _bytes.byteLength,
      downloadUrl: `/api/exports/${rest.id}/download`
    };
  });
}

function replaceEntity(
  pack: ContentPack,
  kind: z.infer<ReturnType<typeof ContentEntityKindSchema>>,
  entityId: string,
  body: unknown
): ContentPack {
  const next = structuredClone(pack);
  switch (kind) {
    case "node":
      next.nodes = replaceById(next.nodes, entityId, body);
      break;
    case "activity":
      next.activities = replaceById(next.activities, entityId, body);
      break;
    case "clue":
      next.clues = replaceById(next.clues, entityId, body);
      break;
    case "claim":
      next.claims = replaceById(next.claims, entityId, body);
      break;
    case "finale":
      next.finalOutcomes = replaceById(next.finalOutcomes, entityId, body);
      break;
    case "prop":
      next.environmentProps = replaceById(next.environmentProps, entityId, body);
      break;
    case "recap":
      next.recapAtoms = replaceById(next.recapAtoms, entityId, body);
      break;
  }
  return ContentPackSchema.parse(next);
}

function replaceById<T extends { readonly id: string }>(
  items: readonly T[],
  entityId: string,
  body: unknown
): T[] {
  const parsed = body as T;
  if (!items.some((item) => item.id === entityId)) {
    throw new ProductHttpError(404, `Entity ${entityId} was not found.`);
  }
  return items.map((item) => (item.id === entityId ? { ...parsed, id: entityId } : item));
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}
