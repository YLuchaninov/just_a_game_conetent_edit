import {
  canonicalJson,
  createExportFiles,
  GeminiGenerationError,
  generateDeterministicPack,
  repairContentPack,
  runStagedGeneration,
  simulateContentPack,
  validateExportReadiness,
  validateContentPack,
  type ExportFile,
  type GenerationFailureKind,
  type GenerationStage,
  type GenerationStageSummary,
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
  type ApprovalRecord,
  type GenerationFailureStage,
  type GenerationTraceAttempt,
  type GenerationTraceIssue,
  type GenerationTraceRecord,
  type GateChecklistRow,
  type ProductRepository,
  type ProjectRecord,
  type PackVersionRecord,
  type RunRecord,
  type RunType
} from "@frontier-forge/db";
import {
  AdventureBriefSchema,
  ClaimSchema,
  ClueSchema,
  CONTENT_PACK_SCHEMA_VERSION,
  ContentPackSchema,
  EnvironmentPropSchema,
  FinalOutcomeSchema,
  GenerationSettingsSchema,
  GraphEdgeSchema,
  MapNodeSchema,
  NodeActivitySchema,
  RecapAtomSchema,
  SimulationSummarySchema,
  StoryBadgeSchema,
  ValidationReportSchema,
  type AdventureBrief,
  type ContentPack,
  type GenerationSettings,
  type SimulationSummary,
  type ValidationIssue,
  type ValidationReport
} from "@frontier-forge/schemas";
import { z } from "zod";

import { createStoredZip, sha256 } from "./product-zip.js";
import { createInlineJobQueue, type ProductJobQueue } from "./job-queue.js";
import { createInMemoryExportStorage, type ExportStorage } from "./export-storage.js";

export type ProductService = ReturnType<typeof createProductService>;

type GenerationAttemptSummary = {
  readonly attempt: number;
  readonly status: "succeeded" | "repaired" | "failed";
  readonly failureKind?: GenerationFailureKind;
  readonly message: string;
  readonly issueCodes: readonly string[];
  readonly issueMessages: readonly string[];
  readonly repairApplied: boolean;
  readonly repairSummary: readonly string[];
  readonly failureStage?: GenerationFailureStage;
};

type GenerationRecoveryResult = {
  readonly pack: ContentPack;
  readonly traceId?: string;
  readonly attemptCount: number;
  readonly repairApplied: boolean;
  readonly repairSummary: readonly string[];
  readonly attemptSummaries: readonly GenerationAttemptSummary[];
  readonly stageSummaries: readonly GenerationStageSummary[];
  readonly finalFailureStage?: GenerationFailureStage;
};

const staleRunMs = 15 * 60 * 1000;
const traceExcerptLimit = 1_200;
const PROJECT_ARCHIVE_SCHEMA_VERSION = "frontier-forge-project-archive-v1" as const;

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
    generatePack(brief, context) {
      return Promise.resolve(generateDeterministicPack(brief, context?.settings));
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
    async deleteProject(projectId: string) {
      await requireProject(repository, projectId);
      const deletion = await repository.deleteProject(projectId);
      const storageErrors: string[] = [];
      for (const key of deletion.exportStorageKeys) {
        try {
          await exportStorage.deleteObject(key);
        } catch (error) {
          storageErrors.push(error instanceof Error ? error.message : `Could not delete ${key}.`);
        }
      }
      if (storageErrors.length > 0) {
        throw new ProductHttpError(503, "Project database rows were deleted, but some export objects could not be removed.", {
          projectId,
          storageErrors
        });
      }
      return {
        projectId,
        deletedPackIds: deletion.packIds,
        deletedRunIds: deletion.runIds,
        deletedExportObjectKeys: deletion.exportStorageKeys
      };
    },
    async exportProjectArchive(projectId: string) {
      const project = await requireProject(repository, projectId);
      const packs = await repository.listPacks(project.id);
      const filesWithoutManifest: ExportFile[] = [
        { path: "project.json", body: canonicalJson(project) }
      ];

      for (const record of packs) {
        const prefix = `packs/${record.id}`;
        filesWithoutManifest.push({ path: `${prefix}/content_pack.json`, body: canonicalJson(record.pack) });
        if (record.validationReport !== undefined) {
          filesWithoutManifest.push({ path: `${prefix}/validation_report.json`, body: canonicalJson(record.validationReport) });
        }
        if (record.simulationSummary !== undefined) {
          filesWithoutManifest.push({ path: `${prefix}/simulation_report.json`, body: canonicalJson(record.simulationSummary) });
        }
        const approvals = await repository.listApprovals(record.id);
        if (approvals.length > 0) {
          filesWithoutManifest.push({ path: `${prefix}/approvals.json`, body: canonicalJson(approvals) });
        }
        const versions = [...(await repository.listPackVersions(record.id))].sort((left, right) => left.version - right.version);
        for (const version of versions) {
          filesWithoutManifest.push({
            path: `${prefix}/versions/v${String(version.version).padStart(4, "0")}.json`,
            body: canonicalJson(version)
          });
        }
      }

      const manifest = {
        archiveSchemaVersion: PROJECT_ARCHIVE_SCHEMA_VERSION,
        projectId: project.id,
        projectName: project.name,
        exportedAt: new Date().toISOString(),
        files: filesWithoutManifest.map((file) => ({
          path: file.path,
          sha256: sha256(file.body),
          bytes: new TextEncoder().encode(file.body).byteLength
        }))
      };
      const files = [{ path: "manifest.json", body: canonicalJson(manifest) }, ...filesWithoutManifest];
      return {
        filename: `${project.id}.frontier-forge-project.zip`,
        contentType: "application/zip" as const,
        bytes: createStoredZip(files),
        manifest
      };
    },
    async importProjectArchive(input: unknown) {
      const parsed = ProjectArchiveImportRequestSchema.parse(input);
      const archive = parseProjectArchiveSource(parsed.source, parsed.fileKind);
      const existingProject = await repository.getProject(archive.project.id);
      const resolvedProjectId =
        existingProject === undefined ? archive.project.id : await uniqueProjectId(repository, archive.project.id);
      const conflicts: string[] = [];
      const warnings: string[] = [];
      if (existingProject !== undefined) {
        conflicts.push(`Project ${archive.project.id} already exists; commit will allocate ${resolvedProjectId}.`);
      }

      const packIdMap = new Map<string, string>();
      for (const item of archive.packs) {
        const existingPack = await repository.getPack(item.pack.packId);
        const resolvedPackId = existingPack === undefined ? item.pack.packId : await uniquePackId(repository, item.pack.packId);
        packIdMap.set(item.pack.packId, resolvedPackId);
        if (existingPack !== undefined) {
          conflicts.push(`Pack ${item.pack.packId} already exists; commit will allocate ${resolvedPackId}.`);
        }
      }

      const preparedPacks = archive.packs.map((item) => prepareArchivedPack(item, packIdMap.get(item.pack.packId) ?? item.pack.packId));
      const blockingIssues = preparedPacks.flatMap((item) =>
        item.validationReport.status === "pass"
          ? []
          : [`Pack ${item.pack.packId} must pass validation before project archive import.`]
      );
      const canCommit = blockingIssues.length === 0;
      if (parsed.dryRun) {
        return {
          dryRun: true,
          fileKind: parsed.fileKind,
          manifestSummary: parsed.manifestSummary ?? archive.manifestSummary,
          incomingProjectId: archive.project.id,
          resolvedProjectId,
          conflicts,
          warnings,
          canCommit,
          commitBlockedReason: blockingIssues[0],
          packs: preparedPacks.map((item) => ({
            incomingPackId: item.incomingPackId,
            resolvedPackId: item.pack.packId,
            validationReport: item.validationReport,
            versionCount: item.versions.length,
            approvalCount: item.approvals.length
          }))
        };
      }
      if (!canCommit) {
        throw new ProductHttpError(422, blockingIssues.join(" "));
      }

      const timestamp = new Date().toISOString();
      const project = await repository.saveProject({
        ...archive.project,
        id: resolvedProjectId,
        createdAt: timestamp,
        updatedAt: timestamp
      });
      const savedPacks = [];
      for (const item of preparedPacks) {
        const approvedAt = item.approvals[0]?.approvedAt;
        const hasRetainedValidation = item.retainedValidationReport !== undefined;
        const hasRetainedSimulation = item.retainedSimulationSummary !== undefined;
        const status =
          approvedAt !== undefined && hasRetainedValidation && hasRetainedSimulation
            ? "approved"
            : hasRetainedValidation
              ? "validated"
              : "draft";
        const record = await repository.savePack({
          id: item.pack.packId,
          projectId: project.id,
          status,
          brief: item.pack.brief,
          pack: item.pack,
          ...(item.retainedValidationReport === undefined ? {} : { validationReport: item.retainedValidationReport }),
          ...(item.retainedSimulationSummary === undefined ? {} : { simulationSummary: item.retainedSimulationSummary }),
          ...(approvedAt === undefined ? {} : { approvedAt }),
          updatedAt: timestamp
        });
        const versions = item.versions.length === 0
          ? [{
              id: `version_${item.pack.packId}_${String(Date.now())}`,
              packId: item.pack.packId,
              version: 1,
              reason: "Imported project archive",
              pack: item.pack,
              createdAt: timestamp
            }]
          : item.versions;
        for (const version of versions) {
          await repository.savePackVersion(version);
        }
        for (const approval of item.approvals) {
          await repository.saveApproval(approval);
        }
        savedPacks.push(record);
      }
      await audit(repository, "project.imported", project.id, `Imported project archive ${project.name}.`);
      return {
        dryRun: false,
        fileKind: parsed.fileKind,
        manifestSummary: parsed.manifestSummary ?? archive.manifestSummary,
        incomingProjectId: archive.project.id,
        resolvedProjectId: project.id,
        conflicts,
        warnings,
        canCommit: true,
        project,
        packs: savedPacks
      };
    },
    async generatePack(input: unknown) {
      const parsed = parseGenerationRequest(input);
      const { mode, packId: requestedPackId, projectId, brief } = parsed;
      const project =
        projectId === undefined
          ? await repository.ensureLocalProject("Local Frontier Forge Project")
          : await requireProject(repository, projectId);
      const previousRecord =
        mode === "regenerate"
          ? await requirePack(repository, requestedPackId ?? "")
          : undefined;
      if (mode === "regenerate" && previousRecord === undefined) {
        throw new ProductHttpError(404, `Pack ${requestedPackId ?? ""} was not found.`);
      }
      const regenerationPackId =
        mode === "regenerate"
          ? requireRegenerationPackId(previousRecord?.id, requestedPackId)
          : undefined;
      const regenerationPackLabel = regenerationPackId ?? "new pack";
      const run = await createRun(
        repository,
        jobQueue,
        "generation",
        regenerationPackId,
        mode === "regenerate"
          ? `Queued ${generator.kind} regeneration for ${regenerationPackLabel}.`
          : `Queued new ${generator.kind} draft generation.`
      );
      const startedAt = Date.now();
      await repository.updateRun(run.id, {
        status: "running",
        progress: 35,
        detail:
          mode === "regenerate"
            ? `Regenerating ${generator.kind} draft entities for ${regenerationPackLabel}.`
            : `Generating new ${generator.kind} draft entities.`
      });

      let recovery: GenerationRecoveryResult;
      try {
        recovery = await generateValidatedPackWithRecovery({
          generator,
          brief,
          generationSettings: parsed.generationSettings,
          project,
          repository,
          runId: run.id
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : `${generator.kind} generation failed.`;
        const details = error instanceof ProductHttpError ? error.details : undefined;
        await repository.updateRun(run.id, {
          status: "failed",
          progress: 100,
          detail: `${generator.kind} generation failed; no pack was saved.`,
          error: summarizeGenerationFailure(message, details),
          finishedAt: new Date().toISOString()
        });
        if (error instanceof ProductHttpError) {
          throw error;
        }
        throw new ProductHttpError(
          error instanceof GeminiGenerationError ? 503 : 502,
          `${generator.kind} generation failed: ${message}`
        );
      }
      const generatedPack = recovery.pack;
      const existingGeneratedRecord =
        mode === "new" ? await repository.getPack(generatedPack.packId) : undefined;
      const pack = ContentPackSchema.parse({
        ...generatedPack,
        packId: regenerationPackId ?? await uniquePackId(repository, generatedPack.packId)
      });
      const validationReport = validateContentPack(pack);
      if (validationReport.status !== "pass") {
        const trace = await repository.getGenerationTrace(run.id);
        if (trace !== undefined) {
          const lastAttempt = recovery.attemptCount;
          await repository.saveGenerationTrace(updateTrace(upsertTraceAttempt(trace, lastAttempt, {
            finishedAt: new Date().toISOString(),
            validationStatus: "failed",
            persistenceStatus: "failed",
            failureStage: "content_validation_failed_after_packid_rewrite",
            failureKind: "content_validation",
            message: `${generator.kind} generation returned invalid content after final pack id normalization.`,
            issues: traceIssuesFromValidation(validationReport.issues, lastAttempt)
          }), {
            finalFailureStage: "content_validation_failed_after_packid_rewrite",
            finalMessage: `${generator.kind} generation returned invalid content after final pack id normalization.`
          }));
        }
        await repository.updateRun(run.id, {
          status: "failed",
          progress: 100,
          detail: `${generator.kind} generation returned invalid content.`,
          error: validationReport.issues.map((issue) => issue.message).join(" "),
          finishedAt: new Date().toISOString()
        });
        throw new ProductHttpError(422, `${generator.kind} generation returned invalid content.`, {
          provider: generator.kind,
          runId: run.id,
          traceId: recovery.traceId,
          traceAvailable: recovery.traceId !== undefined,
          attemptCount: recovery.attemptCount,
          finalFailureStage: "content_validation_failed_after_packid_rewrite",
          failureKind: "content_validation",
          validationIssues: validationReport.issues,
          attemptSummaries: recovery.attemptSummaries,
          stageSummaries: recovery.stageSummaries
        });
      }
      const timestamp = new Date().toISOString();
      const previousPack = previousRecord?.pack ?? existingGeneratedRecord?.pack;
      const record =
        mode === "regenerate" && previousRecord !== undefined
          ? await repository.updatePack(previousRecord.id, {
              brief,
              pack,
              status: "draft",
              validationReport: undefined,
              simulationSummary: undefined,
              approvedAt: undefined,
              exportedAt: undefined,
              updatedAt: timestamp
            })
          : await repository.savePack({
              id: pack.packId,
              projectId: project.id,
              status: "draft",
              brief,
              pack,
              updatedAt: timestamp
            });
      const versionNumber = (await repository.listPackVersions(record.id)).length + 1;
      const version = await repository.savePackVersion({
        id: `version_${pack.packId}_${String(Date.now())}`,
        packId: pack.packId,
        version: versionNumber,
        reason:
          mode === "regenerate"
            ? `Regenerated ${generator.kind} draft`
            : `Generated new ${generator.kind} draft`,
        pack,
        createdAt: timestamp
      });
      const durationMs = Date.now() - startedAt;
      const changedSummary = summarizePackChange(previousPack, pack);
      const finished = await repository.updateRun(run.id, {
        status: "succeeded",
        packId: pack.packId,
        progress: 100,
        detail: `${generator.kind} draft generated as ${pack.packId} v${String(version.version)} in ${String(durationMs)}ms.`,
        finishedAt: timestamp
      });
      await audit(
        repository,
        "pack.generated",
        pack.packId,
        `${mode === "regenerate" ? "Regenerated" : "Generated"} pack ${pack.title} with ${generator.kind} as version ${String(version.version)}.`
      );
      const trace = await repository.getGenerationTrace(run.id);
      if (trace !== undefined) {
        await repository.saveGenerationTrace(upsertTraceAttempt(trace, recovery.attemptCount, {
          persistenceStatus: "pass",
          message: `${generator.kind} draft persisted as ${pack.packId} v${String(version.version)}.`
        }));
      }
      return {
        run: finished,
        pack: record,
        version,
        createdNewPack: mode === "new",
        changedSummary,
        provider: pack.provenance.provider,
        workflowVersion: pack.provenance.workflowVersion,
        durationMs,
        appliedSettings: parsed.generationSettings,
        settingsWarnings: generationSettingsWarnings(pack, parsed.generationSettings),
        generationMode: "staged",
        ...(recovery.traceId === undefined ? {} : { traceId: recovery.traceId }),
        traceAvailable: recovery.traceId !== undefined,
        ...(recovery.finalFailureStage === undefined ? {} : { finalFailureStage: recovery.finalFailureStage }),
        attemptCount: recovery.attemptCount,
        repairApplied: recovery.repairApplied,
        repairSummary: recovery.repairSummary,
        attemptSummaries: recovery.attemptSummaries,
        stageSummaries: recovery.stageSummaries
      };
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
      const { updated, validationReport } = await persistManualPackMutation(repository, packId, pack, `Updated ${parsed.entityKind} ${parsed.entityId}`);
      await audit(repository, "entity.updated", parsed.entityId, `Updated ${parsed.entityKind} ${parsed.entityId}.`);
      return { pack: updated, validationReport };
    },
    async createEntity(packId: string, input: unknown) {
      const parsed = EntityCreateSchema.parse(input);
      const record = await requirePack(repository, packId);
      const pack = appendEntity(record.pack, parsed.entityKind, parsed.body);
      const createdId = getEntityBodyId(parsed.entityKind, parsed.body);
      const { updated, validationReport } = await persistManualPackMutation(repository, packId, pack, `Created ${parsed.entityKind} ${createdId}`);
      await audit(repository, "entity.created", createdId, `Created ${parsed.entityKind} ${createdId}.`);
      return { pack: updated, validationReport };
    },
    async deleteEntity(packId: string, input: unknown) {
      const parsed = EntityDeleteSchema.parse(input);
      const record = await requirePack(repository, packId);
      const pack = removeEntity(record.pack, parsed.entityKind, parsed.entityId, parsed.body);
      const { updated, validationReport } = await persistManualPackMutation(repository, packId, pack, `Deleted ${parsed.entityKind} ${parsed.entityId}`);
      await audit(repository, "entity.deleted", parsed.entityId, `Deleted ${parsed.entityKind} ${parsed.entityId}.`);
      return { pack: updated, validationReport };
    },
    async listPackVersions(packId: string) {
      return repository.listPackVersions(packId);
    },
    async getPackSource(packId: string) {
      const record = await requirePack(repository, packId);
      return {
        filename: `${record.id}.content-pack.json`,
        pack: record.pack
      };
    },
    async getPackVersionSource(packId: string, version: number) {
      const versions = await repository.listPackVersions(packId);
      const record = versions.find((item) => item.version === version);
      if (record === undefined) {
        throw new ProductHttpError(404, `Version ${String(version)} for pack ${packId} was not found.`);
      }
      return {
        filename: `${packId}.v${String(version)}.content-pack.json`,
        pack: record.pack
      };
    },
    async importPack(projectId: string, input: unknown) {
      const project = await requireProject(repository, projectId);
      const parsed = ImportPackRequestSchema.parse(input);
      const source = parseImportSource(parsed.source);
      const incomingPack = ContentPackSchema.parse(source);
      const validationReport = validateContentPack(incomingPack);
      const timestamp = new Date().toISOString();
      const conflicts: string[] = [];
      const warnings: string[] = [];
      let targetPackId = parsed.targetPackId;
      let resolvedPackId = incomingPack.packId;
      let previousPack: ContentPack | undefined;
      let createdNewPack = parsed.mode === "create_new_pack";

      if (parsed.mode === "new_version_existing") {
        if (targetPackId === undefined) {
          throw new ProductHttpError(400, "targetPackId is required when importing as a new version.");
        }
        const existing = await requirePack(repository, targetPackId);
        if (existing.projectId !== project.id) {
          throw new ProductHttpError(409, `Pack ${targetPackId} does not belong to project ${project.id}.`);
        }
        previousPack = existing.pack;
        resolvedPackId = existing.id;
        createdNewPack = false;
        if (incomingPack.packId !== existing.id) {
          warnings.push(`Imported pack id ${incomingPack.packId} will be saved as version of ${existing.id}.`);
        }
      } else {
        const existing = await repository.getPack(incomingPack.packId);
        if (existing !== undefined) {
          conflicts.push(`Pack ${incomingPack.packId} already exists; commit will allocate a unique pack id.`);
          resolvedPackId = await uniquePackId(repository, incomingPack.packId);
        }
        targetPackId = resolvedPackId;
      }

      const pack = ContentPackSchema.parse({
        ...incomingPack,
        packId: resolvedPackId,
        provenance: {
          ...incomingPack.provenance,
          workflowVersion: `${incomingPack.provenance.workflowVersion}+imported`,
          generatedAt: timestamp
        }
      });
      const changedSummary = summarizePackChange(previousPack, pack);
      const commitBlockedReason =
        validationReport.status !== "pass"
          ? "Imported campaign must pass validation before it can be saved."
          : undefined;
      const canCommit = commitBlockedReason === undefined;
      if (parsed.dryRun) {
        return {
          dryRun: true,
          mode: parsed.mode,
          fileKind: parsed.fileKind,
          manifestSummary: parsed.manifestSummary,
          projectId: project.id,
          targetPackId,
          incomingPackId: incomingPack.packId,
          resolvedPackId,
          createdNewPack,
          validationReport,
          conflicts,
          warnings,
          changedSummary,
          diffSummary: changedSummary,
          canCommit,
          commitBlockedReason
        };
      }
      if (validationReport.status !== "pass") {
        throw new ProductHttpError(422, "Imported campaign must pass validation before it can be saved.");
      }

      const record =
        parsed.mode === "new_version_existing"
          ? await repository.updatePack(resolvedPackId, {
              brief: pack.brief,
              pack,
              status: "draft",
              validationReport: undefined,
              simulationSummary: undefined,
              approvedAt: undefined,
              exportedAt: undefined,
              updatedAt: timestamp
            })
          : await repository.savePack({
              id: resolvedPackId,
              projectId: project.id,
              status: "draft",
              brief: pack.brief,
              pack,
              updatedAt: timestamp
            });
      const version = await repository.savePackVersion({
        id: `version_${resolvedPackId}_${String(Date.now())}`,
        packId: resolvedPackId,
        version: (await repository.listPackVersions(resolvedPackId)).length + 1,
        reason: parsed.mode === "new_version_existing" ? "Imported campaign as new version" : "Imported campaign source",
        pack,
        createdAt: timestamp
      });
      await audit(repository, "pack.imported", resolvedPackId, `Imported campaign ${pack.title} into ${project.name}.`);
      return {
        dryRun: false,
        mode: parsed.mode,
        fileKind: parsed.fileKind,
        manifestSummary: parsed.manifestSummary,
        projectId: project.id,
        targetPackId: resolvedPackId,
        incomingPackId: incomingPack.packId,
        resolvedPackId,
        createdNewPack,
        validationReport,
        conflicts,
        warnings,
        changedSummary,
        diffSummary: changedSummary,
        canCommit: true,
        pack: record,
        version
      };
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
      return decorateRuns(await repository.listRuns(packId));
    },
    async getRun(runId: string) {
      return repository.getRun(runId);
    },
    async getGenerationTrace(runId: string) {
      return repository.getGenerationTrace(runId);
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
    async buildPackState(input?: { readonly projectId?: string; readonly packId?: string } | string) {
      await repository.ensureLocalProject("Local Frontier Forge Project");
      const query = typeof input === "string" ? { packId: input } : input ?? {};
      const projects = await repository.listProjects();
      const selectedProject =
        query.projectId === undefined
          ? projects[0]
          : projects.find((project) => project.id === query.projectId);
      if (query.projectId !== undefined && selectedProject === undefined) {
        throw new ProductHttpError(404, `Project ${query.projectId} was not found.`);
      }
      const packs = await repository.listPacks(selectedProject?.id);
      const selectedPack = query.packId === undefined ? packs[0] : await repository.getPack(query.packId);
      if (query.packId !== undefined && selectedPack === undefined) {
        throw new ProductHttpError(404, `Pack ${query.packId} was not found.`);
      }
      const selectedRuns = await repository.listRuns(selectedPack?.id);
      const unassignedGenerationRuns = (await repository.listRuns()).filter(
        (run) => run.type === "generation" && run.packId === undefined
      );
      const runs = decorateRuns(uniqueRuns([...unassignedGenerationRuns, ...selectedRuns]));
      const exports = sanitizeExports(await repository.listExports(selectedPack?.id));
      const approvals = selectedPack === undefined ? [] : await repository.listApprovals(selectedPack.id);
      const auditEvents = await repository.listAuditEvents();
      return {
        projects,
        packs,
        selectedProject,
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
      const decoratedRuns = decorateRuns(runs);
      const queueSummaries = await jobQueue.getQueueSummary();
      const storageHealth = await exportStorage.getHealth();
      return {
        database,
        queueMode: jobQueue.mode,
        queues: queueSummaries.map((summary) => ({
          ...summary,
          queued: summary.queued + decoratedRuns.filter((run) => run.type === summary.name && run.status === "queued" && !run.stale).length,
          running: summary.running + decoratedRuns.filter((run) => run.type === summary.name && run.status === "running" && !run.stale).length,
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
        recentRuns: decoratedRuns.slice(0, 20),
        staleRuns: decoratedRuns.filter((run) => run.stale).slice(0, 20),
        recentAuditEvents: await repository.listAuditEvents(20)
      };
    }
  };
}

export class ProductHttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly details?: Record<string, unknown>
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

const GenerationRequestSchema = AdventureBriefSchema.extend({
  mode: z.enum(["new", "regenerate"]).default("new"),
  packId: zodId().optional()
}).superRefine((value, context) => {
  if (value.mode === "regenerate" && value.packId === undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["packId"],
      message: "packId is required when regenerating a pack."
    });
  }
});

const StructuredGenerationRequestSchema = z.object({
  projectId: zodId().optional(),
  mode: z.enum(["new", "regenerate"]).default("new"),
  packId: zodId().optional(),
  brief: AdventureBriefSchema.optional(),
  title: z.string().optional(),
  premise: z.string().optional(),
  tone: z.string().optional(),
  playerLevel: z.coerce.number().optional(),
  targetRunMinutes: z.coerce.number().optional(),
  generationSettings: GenerationSettingsSchema.optional(),
  generationMode: z.never().optional()
});

const ImportPackRequestSchema = z.object({
  source: z.unknown(),
  dryRun: z.boolean().default(true),
  mode: z.enum(["create_new_pack", "new_version_existing"]).default("create_new_pack"),
  targetPackId: zodId().optional(),
  filename: z.string().max(240).optional(),
  fileKind: z.enum(["json", "zip"]).default("json"),
  manifestSummary: z.object({
    fileCount: z.number().int().nonnegative(),
    paths: z.array(z.string())
  }).optional()
});

const ProjectArchiveImportRequestSchema = z.object({
  source: z.unknown(),
  dryRun: z.boolean().default(true),
  fileKind: z.enum(["json", "zip"]).default("json"),
  manifestSummary: z.object({
    fileCount: z.number().int().nonnegative(),
    paths: z.array(z.string())
  }).optional()
});

const ApprovalRequestSchema = z.object({
  comment: z.string().max(1_000).default("Approved for local export.")
});

const EntityCreateSchema = z.object({
  entityKind: ContentEntityKindSchema(),
  body: z.unknown()
});

const EntityDeleteSchema = z.object({
  entityKind: ContentEntityKindSchema(),
  entityId: z.string().min(1),
  body: z.unknown().optional()
});

const ProjectArchiveManifestSchema = z.object({
  archiveSchemaVersion: z.literal(PROJECT_ARCHIVE_SCHEMA_VERSION),
  projectId: zodId(),
  projectName: z.string().min(1),
  exportedAt: z.string().datetime(),
  files: z.array(z.object({
    path: z.string().min(1),
    sha256: z.string().min(1),
    bytes: z.number().int().nonnegative()
  }))
});

const ArchivedProjectRecordSchema = z.object({
  id: zodId(),
  name: z.string().min(3).max(120),
  worldBible: z.string().max(4_000).default(""),
  styleBible: z.string().max(4_000).default(""),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

const ArchivedPackVersionSchema = z.object({
  id: z.string().min(1),
  packId: zodId(),
  version: z.number().int().positive(),
  reason: z.string().min(1),
  pack: ContentPackSchema,
  createdAt: z.string().datetime()
});

const ArchivedApprovalSchema = z.object({
  id: z.string().min(1),
  packId: zodId(),
  checklist: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    status: z.enum(["pass", "blocked", "warning", "queued"]),
    detail: z.string().min(1)
  })),
  comment: z.string(),
  approvedAt: z.string().datetime()
});

const ProjectArchiveJsonSchema = z.object({
  archiveSchemaVersion: z.literal(PROJECT_ARCHIVE_SCHEMA_VERSION),
  project: ArchivedProjectRecordSchema,
  packs: z.array(z.object({
    pack: ContentPackSchema,
    versions: z.array(ArchivedPackVersionSchema).default([]),
    validationReport: ValidationReportSchema.optional(),
    simulationSummary: SimulationSummarySchema.optional(),
    approvals: z.array(ArchivedApprovalSchema).default([])
  }))
});

function zodId() {
  return z.string().min(1).regex(/^[a-z][a-z0-9_-]*$/);
}

function requireRegenerationPackId(value: string | undefined, requestedPackId: string | undefined): string {
  if (value === undefined) {
    throw new ProductHttpError(404, `Pack ${requestedPackId ?? ""} was not found.`);
  }
  return value;
}

async function requireProject(repository: ProductRepository, projectId: string) {
  const project = await repository.getProject(projectId);
  if (project === undefined) {
    throw new ProductHttpError(404, `Project ${projectId} was not found.`);
  }
  return project;
}

function parseGenerationRequest(input: unknown) {
  const parsed = StructuredGenerationRequestSchema.parse(input);
  const brief = parsed.brief ?? AdventureBriefSchema.parse({
    title: parsed.title,
    premise: parsed.premise,
    tone: parsed.tone,
    playerLevel: parsed.playerLevel,
    targetRunMinutes: parsed.targetRunMinutes
  });
  const legacy = GenerationRequestSchema.parse({
    ...brief,
    mode: parsed.mode,
    packId: parsed.packId
  });
  return {
    projectId: parsed.projectId,
    mode: legacy.mode,
    packId: legacy.packId,
    brief,
    generationSettings: parsed.generationSettings ?? GenerationSettingsSchema.parse({})
  };
}

function createGenerationTrace(input: {
  readonly runId: string;
  readonly provider: string;
  readonly brief: AdventureBrief;
  readonly generationSettings: GenerationSettings;
  readonly project: { readonly id: string; readonly name: string; readonly worldBible: string; readonly styleBible: string };
}): GenerationTraceRecord {
  const timestamp = new Date().toISOString();
  return {
    id: `trace_${input.runId}`,
    runId: input.runId,
    provider: input.provider,
    model: "unknown",
    promptTemplateVersion: "unknown",
    schemaVersion: CONTENT_PACK_SCHEMA_VERSION,
    settingsHash: sha256(canonicalJson(input.generationSettings)),
    projectContextHash: sha256(canonicalJson({
      id: input.project.id,
      name: input.project.name,
      worldBible: input.project.worldBible,
      styleBible: input.project.styleBible,
      brief: input.brief
    })),
    createdAt: timestamp,
    updatedAt: timestamp,
    attempts: []
  };
}

function updateTrace(
  trace: GenerationTraceRecord,
  update: Partial<Omit<GenerationTraceRecord, "id" | "runId" | "createdAt" | "attempts">> & {
    readonly attempts?: readonly GenerationTraceAttempt[];
  }
): GenerationTraceRecord {
  return {
    ...trace,
    ...update,
    updatedAt: new Date().toISOString()
  };
}

function upsertTraceAttempt(
  trace: GenerationTraceRecord,
  attemptNumber: number,
  update: Partial<Omit<GenerationTraceAttempt, "attempt" | "startedAt" | "issues" | "repairSummary">> & {
    readonly issues?: readonly GenerationTraceIssue[];
    readonly repairSummary?: readonly string[];
  }
): GenerationTraceRecord {
  const existing = trace.attempts.find((attempt) => attempt.attempt === attemptNumber);
  const nextAttempt: GenerationTraceAttempt = {
    attempt: attemptNumber,
    startedAt: existing?.startedAt ?? new Date().toISOString(),
    issues: update.issues ?? existing?.issues ?? [],
    repairSummary: update.repairSummary ?? existing?.repairSummary ?? [],
    ...existing,
    ...update
  };
  const attempts = [
    ...trace.attempts.filter((attempt) => attempt.attempt !== attemptNumber),
    nextAttempt
  ].sort((left, right) => left.attempt - right.attempt);
  return updateTrace(trace, { attempts });
}

function sanitizedTextSnapshot(text: string) {
  const sanitized = text
    .replace(/key=[^&\s"]+/g, "key=[redacted]")
    .replace(/GEMINI_API_KEY\s*[:=]\s*["']?[^"',\s]+/gi, "GEMINI_API_KEY=[redacted]");
  return {
    hash: sha256(sanitized),
    excerpt: sanitized.length > traceExcerptLimit
      ? `${sanitized.slice(0, traceExcerptLimit)}...`
      : sanitized,
    bytes: Buffer.byteLength(sanitized, "utf8")
  };
}

function traceIssuesFromValidation(
  issues: readonly ValidationIssue[],
  attempt: number
): GenerationTraceIssue[] {
  return issues.slice(0, 20).map((issue) => ({
    code: issue.code,
    severity: issue.severity,
    message: issue.message,
    ...(issue.entityId === undefined ? {} : { entityId: issue.entityId }),
    attempt
  }));
}

async function generateValidatedPackWithRecovery(input: {
  readonly generator: PackGeneratorAdapter;
  readonly brief: AdventureBrief;
  readonly generationSettings: GenerationSettings;
  readonly project: { readonly id: string; readonly name: string; readonly worldBible: string; readonly styleBible: string };
  readonly repository: ProductRepository;
  readonly runId: string;
}): Promise<GenerationRecoveryResult> {
  let trace = createGenerationTrace({
    runId: input.runId,
    provider: input.generator.kind,
    brief: input.brief,
    generationSettings: input.generationSettings,
    project: input.project
  });
  const persistTrace = async () => {
    trace = await input.repository.saveGenerationTrace(trace);
  };
  await persistTrace();

  return generateStagedValidatedPackWithRecovery({
    ...input,
    trace,
    persistTrace: async (nextTrace) => {
      trace = await input.repository.saveGenerationTrace(nextTrace);
      return trace;
    }
  });
}

async function generateStagedValidatedPackWithRecovery(input: {
  readonly generator: PackGeneratorAdapter;
  readonly brief: AdventureBrief;
  readonly generationSettings: GenerationSettings;
  readonly project: { readonly id: string; readonly name: string; readonly worldBible: string; readonly styleBible: string };
  readonly repository: ProductRepository;
  readonly runId: string;
  readonly trace: GenerationTraceRecord;
  readonly persistTrace: (trace: GenerationTraceRecord) => Promise<GenerationTraceRecord>;
}): Promise<GenerationRecoveryResult> {
  let trace = input.trace;
  let attemptSequence = 0;
  let checkpointSequence = 0;
  const attemptByStage = new Map<string, number>();
  const stageSummaries: GenerationStageSummary[] = [];

  const attemptFor = (stage: GenerationStage, stageAttempt: number) => {
    const key = `${stage}:${String(stageAttempt)}`;
    const existing = attemptByStage.get(key);
    if (existing !== undefined) return existing;
    attemptSequence += 1;
    attemptByStage.set(key, attemptSequence);
    return attemptSequence;
  };

  const persistTrace = async () => {
    trace = await input.persistTrace(trace);
  };

  try {
    const state = await runStagedGeneration({
      generator: input.generator,
      brief: input.brief,
      context: {
        settings: input.generationSettings,
        project: input.project
      },
      async onStageEvent(event) {
        const attempt = attemptFor(event.stage, event.attempt);
        checkpointSequence += 1;
        const checkpointId = `checkpoint_${input.runId}_${String(checkpointSequence)}_${event.stage}`;
        let savedCheckpointId: string | undefined = checkpointId;
        let checkpointPersistenceStatus: GenerationTraceAttempt["persistenceStatus"] = "pending";
        let checkpointPersistenceSummary: readonly string[] = event.repairSummary ?? [];
        try {
          await input.repository.saveGenerationCheckpoint({
            id: checkpointId,
            runId: input.runId,
            nodeName: event.stage,
            state: sanitizedCheckpointState(event.state),
            createdAt: new Date().toISOString()
          });
        } catch (error) {
          savedCheckpointId = undefined;
          checkpointPersistenceStatus = "failed";
          checkpointPersistenceSummary = [
            ...checkpointPersistenceSummary,
            sanitizeInternalFailureMessage(error)
          ];
        }
        const summary: GenerationStageSummary = {
          stage: event.stage,
          status: event.status,
          attemptCount: event.attempt,
          issueCodes: event.issues?.map((issue) => issue.code) ?? [],
          repairApplied: (event.repairSummary?.length ?? 0) > 0 || event.status === "repaired",
          message: event.message,
          ...(savedCheckpointId === undefined ? {} : { checkpointId: savedCheckpointId })
        };
        stageSummaries.push(summary);
        trace = upsertTraceAttempt(trace, attempt, {
          stage: event.stage,
          stageAttempt: event.attempt,
          ...(savedCheckpointId === undefined ? {} : { checkpointId: savedCheckpointId }),
          inputHash: sha256(canonicalJson({ stage: event.stage, stageAttempt: event.attempt })),
          outputHash: sha256(canonicalJson(sanitizedCheckpointState(event.state))),
          finishedAt: new Date().toISOString(),
          parseStatus: event.status === "failed" ? "pending" : "pass",
          schemaStatus: event.status === "failed" ? "pending" : "pass",
          validationStatus: event.status === "failed" ? "failed" : "pass",
          repairStatus: event.status === "repaired" ? "pass" : event.status === "failed" ? "failed" : "not_attempted",
          ...(event.status === "failed" ? {
            failureKind: "content_validation",
            failureStage: "content_validation_failed_before_repair" as const
          } : {}),
          message: event.message,
          issues: traceIssuesFromValidation(event.issues ?? [], attempt),
          persistenceStatus: checkpointPersistenceStatus,
          repairSummary: checkpointPersistenceSummary
        });
        await persistTrace();
        await input.repository.updateRun(input.runId, {
          status: "running",
          progress: progressForStage(event.stage),
          detail: `Staged generation ${event.stage}: ${event.message}`
        });
      },
      createTraceSink(stage, stageAttempt) {
        const attempt = attemptFor(stage, stageAttempt);
        return {
          recordProviderRequest(event) {
            const snapshot = sanitizedTextSnapshot(event.prompt);
            trace = updateTrace(trace, {
              model: event.model,
              promptTemplateVersion: event.promptTemplateVersion,
              schemaVersion: event.schemaVersion
            });
            trace = upsertTraceAttempt(trace, attempt, {
              stage,
              stageAttempt,
              promptHash: snapshot.hash,
              promptExcerpt: snapshot.excerpt,
              promptBytes: snapshot.bytes,
              parseStatus: "pending",
              schemaStatus: "pending",
              validationStatus: "pending",
              repairStatus: "not_attempted",
              persistenceStatus: "pending"
            });
          },
          recordProviderResponse(event) {
            const snapshot = sanitizedTextSnapshot(event.responseText);
            trace = upsertTraceAttempt(trace, attempt, {
              stage,
              stageAttempt,
              providerStatus: event.status,
              latencyMs: event.latencyMs,
              responseHash: snapshot.hash,
              responseExcerpt: snapshot.excerpt,
              responseBytes: snapshot.bytes
            });
          },
          recordProviderParse(event) {
            const snapshot = event.candidateText === undefined ? undefined : sanitizedTextSnapshot(event.candidateText);
            const failureStage: GenerationFailureStage | undefined =
              event.stage === "missing_output"
                ? "provider_empty_output"
                : event.stage === "json_parse_failed"
                  ? "json_parse_failed"
                  : event.stage === "schema_parse_failed"
                    ? "schema_parse_failed"
                    : undefined;
            trace = upsertTraceAttempt(trace, attempt, {
              stage,
              stageAttempt,
              ...(snapshot === undefined ? {} : {
                responseHash: snapshot.hash,
                responseExcerpt: snapshot.excerpt,
                responseBytes: snapshot.bytes
              }),
              parseStatus: event.stage === "json_parse_failed" || event.stage === "missing_output" ? "failed" : "pass",
              schemaStatus: event.stage === "schema_parse_failed" ? "failed" : event.stage === "schema_passed" ? "pass" : "pending",
              ...(failureStage === undefined ? {} : { failureStage }),
              message: event.message
            });
          }
        };
      }
    });
    const pack = ContentPackSchema.parse(state.pack);
    const validationReport = validateContentPack(pack);
    if (validationReport.status !== "pass") {
      trace = updateTrace(trace, {
        finalFailureStage: "content_validation_failed_after_repair",
        finalMessage: "Staged generation returned invalid content after final validation."
      });
      await persistTrace();
      throw new ProductHttpError(422, "Staged generation returned invalid content. No pack was saved.", {
        provider: input.generator.kind,
        runId: input.runId,
        traceId: trace.id,
        traceAvailable: true,
        attemptCount: attemptSequence,
        finalFailureStage: "content_validation_failed_after_repair",
        failureKind: "content_validation",
        validationIssues: validationReport.issues,
        attemptSummaries: attemptSummariesFromStages(stageSummaries),
        stageSummaries
      });
    }
    return {
      pack,
      traceId: trace.id,
      attemptCount: attemptSequence,
      repairApplied: state.repairSummary.length > 0 || stageSummaries.some((summary) => summary.repairApplied),
      repairSummary: state.repairSummary,
      attemptSummaries: attemptSummariesFromStages(stageSummaries),
      stageSummaries
    };
  } catch (error) {
    if (error instanceof ProductHttpError) {
      throw error;
    }
    const failureKind = error instanceof GeminiGenerationError ? error.failureKind : "content_validation";
    const finalFailureStage = error instanceof GeminiGenerationError ? failureStageFromKind(failureKind) : "persistence_failed";
    const message = error instanceof GeminiGenerationError
      ? sanitizeProviderFailureMessage(error)
      : sanitizeInternalFailureMessage(error);
    trace = updateTrace(trace, {
      finalFailureStage,
      finalMessage: message
    });
    await persistTrace();
    throw new ProductHttpError(
      failureKind === "transport" ? 503 : 422,
      `Staged generation failed after ${String(Math.max(1, attemptSequence))} attempt(s). No pack was saved.`,
      {
        provider: input.generator.kind,
        runId: input.runId,
        traceId: trace.id,
        traceAvailable: true,
        attemptCount: Math.max(1, attemptSequence),
        finalFailureStage,
        failureKind,
        validationIssues: [],
        attemptSummaries: attemptSummariesFromStages(stageSummaries),
        stageSummaries
      }
    );
  }
}

function attemptSummariesFromStages(stageSummaries: readonly GenerationStageSummary[]): GenerationAttemptSummary[] {
  return stageSummaries.map((summary, index) => ({
    attempt: index + 1,
    status: summary.status === "failed" ? "failed" : summary.repairApplied ? "repaired" : "succeeded",
    ...(summary.status === "failed" ? { failureKind: "content_validation" as const, failureStage: "content_validation_failed_before_repair" as const } : {}),
    message: summary.message,
    issueCodes: summary.issueCodes,
    issueMessages: summary.issueCodes,
    repairApplied: summary.repairApplied,
    repairSummary: summary.repairApplied ? [`${summary.stage} repair/checkpoint ${summary.checkpointId ?? "n/a"}`] : []
  }));
}

function progressForStage(stage: GenerationStage): number {
  const progress: Record<GenerationStage, number> = {
    initialize_context: 10,
    graph_scaffold: 20,
    graph_scaffold_validation: 28,
    graph_scaffold_repair: 32,
    evidence: 45,
    evidence_validation: 55,
    evidence_repair: 60,
    resolution: 72,
    assemble_content_pack: 82,
    final_validation: 88,
    final_repair: 92,
    pack_id_normalization: 95,
    persist_pack_version: 98
  };
  return progress[stage];
}

function failureStageFromKind(kind: GenerationFailureKind): GenerationFailureStage {
  if (kind === "timeout") return "provider_timeout";
  if (kind === "missing_output") return "provider_empty_output";
  if (kind === "json_parse") return "json_parse_failed";
  if (kind === "schema_invalid") return "schema_parse_failed";
  if (kind === "transport") return "provider_transport";
  return "content_validation_failed_after_repair";
}

function sanitizedCheckpointState(state: unknown): unknown {
  return JSON.parse(canonicalJson(state)) as unknown;
}

function sanitizeProviderFailureMessage(error: GeminiGenerationError): string {
  return truncateDiagnostic(error.message);
}

function sanitizeInternalFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (
    message.includes("Failed query:") ||
    message.includes("params:") ||
    message.includes("insert into") ||
    message.includes("generation_checkpoints")
  ) {
    return "Staged generation orchestration failed while persisting generation state.";
  }
  return truncateDiagnostic(message.length === 0 ? "Staged generation orchestration failed." : message);
}

function truncateDiagnostic(message: string): string {
  return message.length <= 300 ? message : `${message.slice(0, 297)}...`;
}

function summarizeGenerationFailure(message: string, details: Record<string, unknown> | undefined): string {
  if (details === undefined) return message;
  const attemptCount = typeof details.attemptCount === "number" ? ` after ${String(details.attemptCount)} attempt(s)` : "";
  const failureKind = typeof details.failureKind === "string" ? ` (${details.failureKind})` : "";
  const summaries = Array.isArray(details.attemptSummaries)
    ? details.attemptSummaries
        .map((item) => {
          if (!isAttemptSummaryLike(item)) return undefined;
          const label = item.failureKind ?? item.status ?? "unknown";
          return `${String(item.attempt)}:${label}`;
        })
        .filter((item): item is string => item !== undefined)
        .join(", ")
    : "";
  return `${message}${attemptCount}${failureKind}${summaries.length === 0 ? "" : `; attempts ${summaries}`}`;
}

function isAttemptSummaryLike(value: unknown): value is { attempt: number; status?: string; failureKind?: string } {
  return typeof value === "object" && value !== null && "attempt" in value && typeof value.attempt === "number";
}

function parseImportSource(source: unknown): unknown {
  if (typeof source === "string") {
    try {
      return JSON.parse(source) as unknown;
    } catch {
      throw new ProductHttpError(400, "Imported campaign source is not valid JSON.");
    }
  }
  return source;
}

type ParsedProjectArchive = {
  readonly project: ProjectRecord;
  readonly packs: readonly ArchivedPackInput[];
  readonly manifestSummary?: { readonly fileCount: number; readonly paths: readonly string[] };
};

type ArchivedPackInput = {
  readonly pack: ContentPack;
  readonly versions: readonly PackVersionRecord[];
  readonly validationReport?: ValidationReport;
  readonly simulationSummary?: SimulationSummary;
  readonly approvals: readonly ApprovalRecord[];
};

type PreparedArchivedPack = {
  readonly incomingPackId: string;
  readonly pack: ContentPack;
  readonly versions: readonly PackVersionRecord[];
  readonly validationReport: ValidationReport;
  readonly retainedValidationReport?: ValidationReport;
  readonly retainedSimulationSummary?: SimulationSummary;
  readonly approvals: readonly ApprovalRecord[];
};

function parseProjectArchiveSource(source: unknown, fileKind: "json" | "zip"): ParsedProjectArchive {
  if (fileKind === "zip") {
    const files = parseArchiveFileList(source);
    return parseProjectArchiveFiles(files);
  }
  const parsedSource = parseImportSource(source);
  if (isArchiveFileListCarrier(parsedSource)) {
    return parseProjectArchiveFiles(parsedSource.files);
  }
  const parsed = ProjectArchiveJsonSchema.parse(parsedSource);
  return {
    project: parsed.project,
    packs: parsed.packs.map((item) => ({
      pack: item.pack,
      versions: item.versions,
      ...(item.validationReport === undefined ? {} : { validationReport: item.validationReport }),
      ...(item.simulationSummary === undefined ? {} : { simulationSummary: item.simulationSummary }),
      approvals: item.approvals
    })),
    manifestSummary: {
      fileCount: parsed.packs.length + 1,
      paths: ["project.json", ...parsed.packs.map((item) => `packs/${item.pack.packId}/content_pack.json`)]
    }
  };
}

function parseArchiveFileList(source: unknown): readonly ExportFile[] {
  if (!isArchiveFileListCarrier(source)) {
    throw new ProductHttpError(400, "Project archive ZIP payload could not be read.");
  }
  return source.files;
}

function isArchiveFileListCarrier(value: unknown): value is { readonly files: readonly ExportFile[] } {
  return (
    typeof value === "object" &&
    value !== null &&
    "files" in value &&
    Array.isArray(value.files) &&
    value.files.every((file: unknown) => isArchiveFile(file))
  );
}

function isArchiveFile(file: unknown): file is ExportFile {
  if (typeof file !== "object" || file === null) {
    return false;
  }
  const candidate = file as Record<string, unknown>;
  return typeof candidate.path === "string" && typeof candidate.body === "string";
}

function parseProjectArchiveFiles(files: readonly ExportFile[]): ParsedProjectArchive {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const manifestFile = byPath.get("manifest.json");
  if (manifestFile === undefined) {
    throw new ProductHttpError(422, "Project archive ZIP must contain manifest.json.");
  }
  const manifest = ProjectArchiveManifestSchema.parse(parseImportSource(manifestFile.body));
  for (const entry of manifest.files) {
    const file = byPath.get(entry.path);
    if (file === undefined) {
      throw new ProductHttpError(422, `Project archive manifest references missing file ${entry.path}.`);
    }
    const bytes = new TextEncoder().encode(file.body).byteLength;
    if (bytes !== entry.bytes || sha256(file.body) !== entry.sha256) {
      throw new ProductHttpError(422, `Project archive file ${entry.path} failed manifest hash validation.`);
    }
  }
  const projectFile = byPath.get("project.json");
  if (projectFile === undefined) {
    throw new ProductHttpError(422, "Project archive ZIP must contain project.json.");
  }
  const project = ArchivedProjectRecordSchema.parse(parseImportSource(projectFile.body));
  const packIds = [...new Set(
    files
      .map((file) => /^packs\/([^/]+)\/content_pack\.json$/.exec(file.path)?.[1])
      .filter((packId): packId is string => packId !== undefined)
  )];
  if (packIds.length === 0) {
    throw new ProductHttpError(422, "Project archive ZIP must contain at least one pack content_pack.json.");
  }

  return {
    project,
    packs: packIds.map((packId) => {
      const prefix = `packs/${packId}`;
      const packFile = requireArchiveFile(byPath, `${prefix}/content_pack.json`);
      const validationFile = byPath.get(`${prefix}/validation_report.json`);
      const simulationFile = byPath.get(`${prefix}/simulation_report.json`);
      const approvalsFile = byPath.get(`${prefix}/approvals.json`);
      const versionFiles = files
        .filter((file) => file.path.startsWith(`${prefix}/versions/`) && file.path.endsWith(".json"))
        .sort((left, right) => left.path.localeCompare(right.path));
      return {
        pack: ContentPackSchema.parse(parseImportSource(packFile.body)),
        versions: versionFiles.map((file) => ArchivedPackVersionSchema.parse(parseImportSource(file.body))),
        ...(validationFile === undefined ? {} : { validationReport: ValidationReportSchema.parse(parseImportSource(validationFile.body)) }),
        ...(simulationFile === undefined ? {} : { simulationSummary: SimulationSummarySchema.parse(parseImportSource(simulationFile.body)) }),
        approvals: approvalsFile === undefined
          ? []
          : z.array(ArchivedApprovalSchema).parse(parseImportSource(approvalsFile.body))
      };
    }),
    manifestSummary: {
      fileCount: files.length,
      paths: files.map((file) => file.path)
    }
  };
}

function requireArchiveFile(files: ReadonlyMap<string, ExportFile>, path: string): ExportFile {
  const file = files.get(path);
  if (file === undefined) {
    throw new ProductHttpError(422, `Project archive ZIP must contain ${path}.`);
  }
  return file;
}

function prepareArchivedPack(item: ArchivedPackInput, resolvedPackId: string): PreparedArchivedPack {
  const pack = ContentPackSchema.parse({
    ...item.pack,
    packId: resolvedPackId,
    provenance: {
      ...item.pack.provenance,
      workflowVersion: `${item.pack.provenance.workflowVersion}+project-imported`,
      generatedAt: new Date().toISOString()
    }
  });
  const validationReport = validateContentPack(pack);
  const retainedValidationReport =
    item.validationReport !== undefined && item.validationReport.status === validationReport.status
      ? item.validationReport
      : undefined;
  const retainedSimulationSummary = item.simulationSummary;
  return {
    incomingPackId: item.pack.packId,
    pack,
    versions: item.versions.map((version) => ({
      ...version,
      id: `version_${resolvedPackId}_imported_${String(version.version)}`,
      packId: resolvedPackId,
      pack: ContentPackSchema.parse({ ...version.pack, packId: resolvedPackId })
    })),
    validationReport,
    ...(retainedValidationReport === undefined ? {} : { retainedValidationReport }),
    ...(retainedSimulationSummary === undefined ? {} : { retainedSimulationSummary }),
    approvals: item.approvals.map((approval) => ({
      ...approval,
      id: `approval_${resolvedPackId}_imported_${approval.approvedAt.replace(/[^0-9]/g, "") || String(Date.now())}`,
      packId: resolvedPackId
    }))
  };
}

async function uniquePackId(repository: ProductRepository, requestedPackId: string): Promise<string> {
  const base = slug(requestedPackId);
  if ((await repository.getPack(base)) === undefined) {
    return base;
  }
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `${base}_draft_${Date.now().toString(36)}${attempt === 0 ? "" : `_${String(attempt)}`}`;
    if ((await repository.getPack(candidate)) === undefined) {
      return candidate;
    }
  }
  throw new ProductHttpError(409, `Could not allocate a unique pack id for ${base}.`);
}

async function uniqueProjectId(repository: ProductRepository, requestedProjectId: string): Promise<string> {
  const base = slug(requestedProjectId);
  if ((await repository.getProject(base)) === undefined) {
    return base;
  }
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = `${base}_import_${Date.now().toString(36)}${attempt === 0 ? "" : `_${String(attempt)}`}`;
    if ((await repository.getProject(candidate)) === undefined) {
      return candidate;
    }
  }
  throw new ProductHttpError(409, `Could not allocate a unique project id for ${base}.`);
}

function summarizePackChange(previous: ContentPack | undefined, next: ContentPack) {
  const counts = {
    nodes: next.nodes.length,
    edges: next.edges.length,
    activities: next.activities.length,
    clues: next.clues.length,
    claims: next.claims.length,
    finalOutcomes: next.finalOutcomes.length,
    recapAtoms: next.recapAtoms.length
  };
  if (previous === undefined) {
    return {
      changed: true,
      comparedToPackId: undefined,
      summary: "Created a new pack.",
      counts,
      deltas: counts,
      addedNodeTitles: next.nodes.map((node) => node.title),
      removedNodeTitles: [],
      renamedNodeTitles: []
    };
  }

  const previousNodeTitles = new Set(previous.nodes.map((node) => node.title));
  const nextNodeTitles = new Set(next.nodes.map((node) => node.title));
  const renamedNodeTitles = next.nodes
    .filter((node) => {
      const old = previous.nodes.find((item) => item.id === node.id);
      return old !== undefined && old.title !== node.title;
    })
    .map((node) => node.title);
  const addedNodeTitles = next.nodes
    .filter((node) => !previousNodeTitles.has(node.title))
    .map((node) => node.title);
  const removedNodeTitles = previous.nodes
    .filter((node) => !nextNodeTitles.has(node.title))
    .map((node) => node.title);
  const deltas = {
    nodes: next.nodes.length - previous.nodes.length,
    edges: next.edges.length - previous.edges.length,
    activities: next.activities.length - previous.activities.length,
    clues: next.clues.length - previous.clues.length,
    claims: next.claims.length - previous.claims.length,
    finalOutcomes: next.finalOutcomes.length - previous.finalOutcomes.length,
    recapAtoms: next.recapAtoms.length - previous.recapAtoms.length
  };
  const changed =
    Object.values(deltas).some((delta) => delta !== 0) ||
    addedNodeTitles.length > 0 ||
    removedNodeTitles.length > 0 ||
    renamedNodeTitles.length > 0 ||
    previous.title !== next.title;
  return {
    changed,
    comparedToPackId: previous.packId,
    summary: changed
      ? "Generated content differs from the previous comparable pack."
      : "Generated content matches the previous comparable pack.",
    counts,
    deltas,
    addedNodeTitles,
    removedNodeTitles,
    renamedNodeTitles
  };
}

function decorateRuns<T extends RunRecord>(runs: readonly T[]) {
  const now = Date.now();
  return runs.map((run) => {
    const ageMs = now - new Date(run.createdAt).getTime();
    const stale =
      (run.status === "running" || run.status === "queued") &&
      Number.isFinite(ageMs) &&
      ageMs > staleRunMs;
    return stale
      ? {
          ...run,
          stale: true,
          staleReason: `Run has been ${run.status} for more than ${String(Math.round(staleRunMs / 60_000))} minutes.`
        }
      : { ...run, stale: false };
  });
}

function uniqueRuns<T extends RunRecord>(runs: readonly T[]): T[] {
  const seen = new Set<string>();
  return runs
    .filter((run) => {
      if (seen.has(run.id)) {
        return false;
      }
      seen.add(run.id);
      return true;
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function ContentEntityKindSchema() {
  return z.enum(["node", "edge", "activity", "clue", "claim", "finale", "prop", "recap", "story_badge"]);
}

async function persistManualPackMutation(
  repository: ProductRepository,
  packId: string,
  pack: ContentPack,
  reason: string
) {
  const validationReport = validateContentPack(pack);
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
    reason,
    pack,
    createdAt: timestamp
  });
  return { updated, validationReport };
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
    case "edge":
      next.edges = replaceEdge(next.edges, entityId, body);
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
    case "story_badge":
      next.storyBadges = replaceById(next.storyBadges, entityId, body);
      break;
  }
  return ContentPackSchema.parse(next);
}

function appendEntity(
  pack: ContentPack,
  kind: z.infer<ReturnType<typeof ContentEntityKindSchema>>,
  body: unknown
): ContentPack {
  const next = structuredClone(pack);
  switch (kind) {
    case "node":
      next.nodes = appendUniqueById(next.nodes, MapNodeSchema.parse(body));
      break;
    case "edge":
      next.edges = appendUniqueEdge(next.edges, GraphEdgeSchema.parse(body));
      break;
    case "activity":
      next.activities = appendUniqueById(next.activities, NodeActivitySchema.parse(body));
      break;
    case "clue":
      next.clues = appendUniqueById(next.clues, ClueSchema.parse(body));
      break;
    case "claim":
      next.claims = appendUniqueById(next.claims, ClaimSchema.parse(body));
      break;
    case "finale":
      next.finalOutcomes = appendUniqueById(next.finalOutcomes, FinalOutcomeSchema.parse(body));
      break;
    case "prop":
      next.environmentProps = appendUniqueById(next.environmentProps, EnvironmentPropSchema.parse(body));
      break;
    case "recap":
      next.recapAtoms = appendUniqueById(next.recapAtoms, RecapAtomSchema.parse(body));
      break;
    case "story_badge":
      next.storyBadges = appendUniqueById(next.storyBadges, StoryBadgeSchema.parse(body));
      break;
  }
  return ContentPackSchema.parse(next);
}

function removeEntity(
  pack: ContentPack,
  kind: z.infer<ReturnType<typeof ContentEntityKindSchema>>,
  entityId: string,
  body: unknown
): ContentPack {
  const next = structuredClone(pack);
  switch (kind) {
    case "node":
      next.nodes = removeById(next.nodes, entityId);
      break;
    case "edge":
      next.edges = removeEdge(next.edges, entityId, body);
      break;
    case "activity":
      next.activities = removeById(next.activities, entityId);
      break;
    case "clue":
      next.clues = removeById(next.clues, entityId);
      break;
    case "claim":
      next.claims = removeById(next.claims, entityId);
      break;
    case "finale":
      next.finalOutcomes = removeById(next.finalOutcomes, entityId);
      break;
    case "prop":
      next.environmentProps = removeById(next.environmentProps, entityId);
      break;
    case "recap":
      next.recapAtoms = removeById(next.recapAtoms, entityId);
      break;
    case "story_badge":
      next.storyBadges = removeById(next.storyBadges, entityId);
      break;
  }
  return ContentPackSchema.parse(next);
}

function getEntityBodyId(kind: z.infer<ReturnType<typeof ContentEntityKindSchema>>, body: unknown): string {
  if (kind === "edge") {
    const edge = GraphEdgeSchema.parse(body);
    return edgeId(edge);
  }
  const parsed = z.object({ id: zodId() }).parse(body);
  return parsed.id;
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

function appendUniqueById<T extends { readonly id: string }>(items: readonly T[], item: T): T[] {
  if (items.some((existing) => existing.id === item.id)) {
    throw new ProductHttpError(409, `Entity ${item.id} already exists.`);
  }
  return [...items, item];
}

function removeById<T extends { readonly id: string }>(items: readonly T[], entityId: string): T[] {
  if (!items.some((item) => item.id === entityId)) {
    throw new ProductHttpError(404, `Entity ${entityId} was not found.`);
  }
  return items.filter((item) => item.id !== entityId);
}

function appendUniqueEdge(
  items: readonly ContentPack["edges"][number][],
  edge: ContentPack["edges"][number]
): ContentPack["edges"] {
  if (items.some((item) => edgeId(item) === edgeId(edge))) {
    throw new ProductHttpError(409, `Edge ${edgeId(edge)} already exists.`);
  }
  return [...items, edge];
}

function replaceEdge(
  items: readonly ContentPack["edges"][number][],
  entityId: string,
  body: unknown
): ContentPack["edges"] {
  const edge = GraphEdgeSchema.parse(body);
  if (!items.some((item) => edgeId(item) === entityId)) {
    throw new ProductHttpError(404, `Edge ${entityId} was not found.`);
  }
  return items.map((item) => (edgeId(item) === entityId ? edge : item));
}

function removeEdge(
  items: readonly ContentPack["edges"][number][],
  entityId: string,
  body: unknown
): ContentPack["edges"] {
  const resolvedId =
    body === undefined
      ? entityId
      : edgeId(GraphEdgeSchema.parse(body));
  if (!items.some((item) => edgeId(item) === resolvedId)) {
    throw new ProductHttpError(404, `Edge ${resolvedId} was not found.`);
  }
  return items.filter((item) => edgeId(item) !== resolvedId);
}

function edgeId(edge: Pick<ContentPack["edges"][number], "from" | "to">): string {
  return `${edge.from}->${edge.to}`;
}

function generationSettingsWarnings(pack: ContentPack, settings: GenerationSettings): string[] {
  const checks = [
    { label: "nodes", requested: settings.targetNodeCount, actual: pack.nodes.length },
    { label: "activities", requested: settings.targetActivityCount, actual: pack.activities.length },
    { label: "clues", requested: settings.targetClueCount, actual: pack.clues.length },
    { label: "finales", requested: settings.targetFinaleCount, actual: pack.finalOutcomes.length }
  ];
  return checks
    .filter((check) => check.requested !== check.actual)
    .map((check) => `Requested ${String(check.requested)} ${check.label}, generated ${String(check.actual)}.`);
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}
