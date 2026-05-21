import { desc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import type {
  ApprovalRecord,
  AuditEventRecord,
  DatabaseHealth,
  ExportRecord,
  GenerationTraceRecord,
  GenerationCheckpointRecord,
  ProductRepository,
  PackRecord,
  PackRecordUpdate,
  PackVersionRecord,
  ProjectRecord,
  RunRecord,
  RunRecordUpdate
} from "./index.js";
import {
  approvalsTable,
  auditEventsTable,
  contentEntitiesTable,
  exportsTable,
  graphEdgesTable,
  generationTracesTable,
  generationCheckpointsTable,
  packsTable,
  packVersionsTable,
  projectsTable,
  runsTable
} from "./schema.js";

type PgClient = ReturnType<typeof postgres>;
type DrizzleClient = ReturnType<typeof drizzle>;

export type DrizzleRepositoryHandle = {
  readonly repository: ProductRepository;
  readonly close: () => Promise<void>;
};

export function createDrizzleProductRepository(
  databaseUrl: string,
  now = () => new Date()
): DrizzleRepositoryHandle {
  const client = postgres(databaseUrl, {
    max: 5,
    prepare: false
  });
  const db = drizzle(client);

  return {
    repository: createRepository(db, client, now),
    close: async () => {
      await client.end();
    }
  };
}

function createRepository(
  db: DrizzleClient,
  client: PgClient,
  now: () => Date
): ProductRepository {
  return {
    async getHealth(): Promise<DatabaseHealth> {
      try {
        const extension = await client<{ extversion: string }[]>`
          select extversion from pg_extension where extname = 'vector' limit 1
        `;
        return {
          status: "connected",
          pgvectorRequired: true,
          detail: extension[0] === undefined ? "pgvector extension is not installed" : `pgvector ${extension[0].extversion}`
        };
      } catch (error) {
        return {
          status: "unavailable",
          pgvectorRequired: true,
          detail: error instanceof Error ? error.message : "database health check failed"
        };
      }
    },
    async ensureLocalProject(name) {
      const timestamp = now().toISOString();
      const existing = await db
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, "local_project"))
        .limit(1);
      if (existing[0] !== undefined) {
        return mapProject(existing[0]);
      }
      const [created] = await db
        .insert(projectsTable)
        .values({
          id: "local_project",
          name,
          worldBible: "A frontier settlement network where mines, councils, rivals, and old rituals collide.",
          styleBible: "Concise, playable frontier mystery. Prefer actionable entities over prose-only lore.",
          createdAt: new Date(timestamp),
          updatedAt: new Date(timestamp)
        })
        .returning();
      return mapProject(requireRow(created, "project"));
    },
    async listProjects() {
      return (await db.select().from(projectsTable).orderBy(desc(projectsTable.updatedAt))).map(mapProject);
    },
    async getProject(projectId) {
      const rows = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).limit(1);
      return rows[0] === undefined ? undefined : mapProject(rows[0]);
    },
    async saveProject(project) {
      const [row] = await db
        .insert(projectsTable)
        .values({
          ...project,
          createdAt: new Date(project.createdAt),
          updatedAt: new Date(project.updatedAt)
        })
        .onConflictDoUpdate({
          target: projectsTable.id,
          set: {
            name: project.name,
            worldBible: project.worldBible,
            styleBible: project.styleBible,
            updatedAt: new Date(project.updatedAt)
          }
        })
        .returning();
      return mapProject(requireRow(row, "project"));
    },
    async updateProject(projectId, update) {
      const [row] = await db
        .update(projectsTable)
        .set({
          ...update,
          updatedAt: new Date(update.updatedAt ?? now().toISOString())
        })
        .where(eq(projectsTable.id, projectId))
        .returning();
      return mapProject(requireRow(row, "project"));
    },
    async deleteProject(projectId) {
      const project = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).limit(1);
      if (project[0] === undefined) {
        throw new Error(`Project ${projectId} was not found.`);
      }
      const packRows = await db.select().from(packsTable).where(eq(packsTable.projectId, projectId));
      const packIds = packRows.map((row) => row.id);
      const runRows =
        packIds.length === 0
          ? []
          : await db.select().from(runsTable).where(inArray(runsTable.packId, packIds));
      const runIds = runRows.map((row) => row.id);
      const exportRows =
        packIds.length === 0
          ? []
          : await db.select().from(exportsTable).where(inArray(exportsTable.packId, packIds));
      const exportStorageKeys = exportRows.map((row) => row.storageKey);

      if (runIds.length > 0) {
        await db.delete(generationTracesTable).where(inArray(generationTracesTable.runId, runIds));
        await db.delete(generationCheckpointsTable).where(inArray(generationCheckpointsTable.runId, runIds));
        await db.delete(runsTable).where(inArray(runsTable.id, runIds));
      }
      if (packIds.length > 0) {
        await db.delete(auditEventsTable).where(inArray(auditEventsTable.entityId, [projectId, ...packIds]));
      } else {
        await db.delete(auditEventsTable).where(eq(auditEventsTable.entityId, projectId));
      }
      await db.delete(projectsTable).where(eq(projectsTable.id, projectId));
      return { projectId, packIds, runIds, exportStorageKeys };
    },
    async listPacks(projectId) {
      const rows =
        projectId === undefined
          ? await db.select().from(packsTable).orderBy(desc(packsTable.updatedAt))
          : await db
              .select()
              .from(packsTable)
              .where(eq(packsTable.projectId, projectId))
              .orderBy(desc(packsTable.updatedAt));
      return rows.map(mapPack);
    },
    async getPack(packId) {
      const rows = await db.select().from(packsTable).where(eq(packsTable.id, packId)).limit(1);
      return rows[0] === undefined ? undefined : mapPack(rows[0]);
    },
    async savePack(pack) {
      const [row] = await db
        .insert(packsTable)
        .values(serializePack(pack))
        .onConflictDoUpdate({
          target: packsTable.id,
          set: serializePack(pack)
        })
        .returning();
      const saved = mapPack(requireRow(row, "pack"));
      await syncPackDerivedTables(db, saved, now);
      return saved;
    },
    async updatePack(packId, update) {
      const set = serializePackUpdate(update, now);
      const [row] = await db.update(packsTable).set(set).where(eq(packsTable.id, packId)).returning();
      const saved = mapPack(requireRow(row, "pack"));
      await syncPackDerivedTables(db, saved, now);
      return saved;
    },
    async savePackVersion(version) {
      const [row] = await db
        .insert(packVersionsTable)
        .values({
          id: version.id,
          packId: version.packId,
          version: version.version,
          reason: version.reason,
          pack: version.pack,
          createdAt: new Date(version.createdAt)
        })
        .returning();
      return mapVersion(requireRow(row, "pack version"));
    },
    async listPackVersions(packId) {
      return (
        await db
          .select()
          .from(packVersionsTable)
          .where(eq(packVersionsTable.packId, packId))
          .orderBy(desc(packVersionsTable.createdAt))
      ).map(mapVersion);
    },
    async saveRun(run) {
      const [row] = await db
        .insert(runsTable)
        .values(serializeRun(run))
        .onConflictDoUpdate({
          target: runsTable.id,
          set: serializeRun(run)
        })
        .returning();
      return mapRun(requireRow(row, "run"));
    },
    async updateRun(runId, update) {
      const [row] = await db
        .update(runsTable)
        .set(serializeRunUpdate(update))
        .where(eq(runsTable.id, runId))
        .returning();
      return mapRun(requireRow(row, "run"));
    },
    async listRuns(packId) {
      const rows =
        packId === undefined
          ? await db.select().from(runsTable).orderBy(desc(runsTable.createdAt))
          : await db.select().from(runsTable).where(eq(runsTable.packId, packId)).orderBy(desc(runsTable.createdAt));
      return rows.map(mapRun);
    },
    async getRun(runId) {
      const rows = await db.select().from(runsTable).where(eq(runsTable.id, runId)).limit(1);
      return rows[0] === undefined ? undefined : mapRun(rows[0]);
    },
    async saveGenerationCheckpoint(checkpoint) {
      const [row] = await db
        .insert(generationCheckpointsTable)
        .values({
          id: checkpoint.id,
          runId: checkpoint.runId,
          nodeName: checkpoint.nodeName,
          state: checkpoint.state,
          createdAt: new Date(checkpoint.createdAt)
        })
        .returning();
      return mapGenerationCheckpoint(requireRow(row, "generation checkpoint"));
    },
    async listGenerationCheckpoints(runId) {
      return (
        await db
          .select()
          .from(generationCheckpointsTable)
          .where(eq(generationCheckpointsTable.runId, runId))
          .orderBy(desc(generationCheckpointsTable.createdAt))
      ).map(mapGenerationCheckpoint);
    },
    async saveGenerationTrace(trace) {
      const [row] = await db
        .insert(generationTracesTable)
        .values({
          id: trace.id,
          runId: trace.runId,
          body: trace,
          createdAt: new Date(trace.createdAt),
          updatedAt: new Date(trace.updatedAt)
        })
        .onConflictDoUpdate({
          target: generationTracesTable.runId,
          set: {
            body: trace,
            updatedAt: new Date(trace.updatedAt)
          }
        })
        .returning();
      return mapGenerationTrace(requireRow(row, "generation trace"));
    },
    async getGenerationTrace(runId) {
      const rows = await db.select().from(generationTracesTable).where(eq(generationTracesTable.runId, runId)).limit(1);
      return rows[0] === undefined ? undefined : mapGenerationTrace(rows[0]);
    },
    async saveExport(record) {
      const [row] = await db
        .insert(exportsTable)
        .values({
          id: record.id,
          packId: record.packId,
          filename: record.filename,
          contentType: record.contentType,
          bytes: Buffer.from(record.bytes).toString("base64"),
          storageKey: record.storageKey,
          manifest: record.manifest,
          createdAt: new Date(record.createdAt)
        })
        .returning();
      return mapExport(requireRow(row, "export"));
    },
    async listExports(packId) {
      const rows =
        packId === undefined
          ? await db.select().from(exportsTable).orderBy(desc(exportsTable.createdAt))
          : await db.select().from(exportsTable).where(eq(exportsTable.packId, packId)).orderBy(desc(exportsTable.createdAt));
      return rows.map(mapExport);
    },
    async getExport(exportId) {
      const rows = await db.select().from(exportsTable).where(eq(exportsTable.id, exportId)).limit(1);
      return rows[0] === undefined ? undefined : mapExport(rows[0]);
    },
    async saveApproval(record) {
      const [row] = await db
        .insert(approvalsTable)
        .values({
          id: record.id,
          packId: record.packId,
          checklist: record.checklist,
          comment: record.comment,
          approvedAt: new Date(record.approvedAt)
        })
        .returning();
      return mapApproval(requireRow(row, "approval"));
    },
    async listApprovals(packId) {
      return (
        await db.select().from(approvalsTable).where(eq(approvalsTable.packId, packId)).orderBy(desc(approvalsTable.approvedAt))
      ).map(mapApproval);
    },
    async saveAuditEvent(record) {
      const [row] = await db
        .insert(auditEventsTable)
        .values({
          id: record.id,
          type: record.type,
          entityId: record.entityId,
          summary: record.summary,
          createdAt: new Date(record.createdAt)
        })
        .returning();
      return mapAuditEvent(requireRow(row, "audit event"));
    },
    async listAuditEvents(limit = 25) {
      return (await db.select().from(auditEventsTable).orderBy(desc(auditEventsTable.createdAt)).limit(limit)).map(mapAuditEvent);
    }
  };
}

function requireRow<T>(row: T | undefined, entity: string): T {
  if (row === undefined) {
    throw new Error(`Expected ${entity} row.`);
  }
  return row;
}

function mapProject(row: typeof projectsTable.$inferSelect): ProjectRecord {
  return {
    id: row.id,
    name: row.name,
    worldBible: row.worldBible,
    styleBible: row.styleBible,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

function mapPack(row: typeof packsTable.$inferSelect): PackRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    status: row.status as PackRecord["status"],
    brief: row.brief,
    pack: row.pack,
    ...(row.validationReport === null ? {} : { validationReport: row.validationReport }),
    ...(row.simulationSummary === null ? {} : { simulationSummary: row.simulationSummary }),
    ...(row.approvedAt === null ? {} : { approvedAt: row.approvedAt.toISOString() }),
    ...(row.exportedAt === null ? {} : { exportedAt: row.exportedAt.toISOString() }),
    updatedAt: row.updatedAt.toISOString()
  };
}

function serializePack(pack: PackRecord): typeof packsTable.$inferInsert {
  return {
    id: pack.id,
    projectId: pack.projectId,
    status: pack.status,
    brief: pack.brief,
    pack: pack.pack,
    validationReport: pack.validationReport,
    simulationSummary: pack.simulationSummary,
    approvedAt: pack.approvedAt === undefined ? null : new Date(pack.approvedAt),
    exportedAt: pack.exportedAt === undefined ? null : new Date(pack.exportedAt),
    updatedAt: new Date(pack.updatedAt)
  };
}

function serializePackUpdate(update: PackRecordUpdate, now: () => Date): Partial<typeof packsTable.$inferInsert> {
  return {
    ...("status" in update ? { status: update.status } : {}),
    ...("brief" in update ? { brief: update.brief } : {}),
    ...("pack" in update ? { pack: update.pack } : {}),
    ...("validationReport" in update ? { validationReport: update.validationReport ?? null } : {}),
    ...("simulationSummary" in update ? { simulationSummary: update.simulationSummary ?? null } : {}),
    ...("approvedAt" in update ? { approvedAt: update.approvedAt === undefined ? null : new Date(update.approvedAt) } : {}),
    ...("exportedAt" in update ? { exportedAt: update.exportedAt === undefined ? null : new Date(update.exportedAt) } : {}),
    updatedAt: new Date(update.updatedAt ?? now().toISOString())
  };
}

function mapVersion(row: typeof packVersionsTable.$inferSelect): PackVersionRecord {
  return {
    id: row.id,
    packId: row.packId,
    version: row.version,
    reason: row.reason,
    pack: row.pack,
    createdAt: row.createdAt.toISOString()
  };
}

function serializeRun(run: RunRecord): typeof runsTable.$inferInsert {
  return {
    id: run.id,
    type: run.type,
    status: run.status,
    packId: run.packId,
    progress: run.progress,
    detail: run.detail,
    createdAt: new Date(run.createdAt),
    finishedAt: run.finishedAt === undefined ? null : new Date(run.finishedAt),
    error: run.error
  };
}

function serializeRunUpdate(update: RunRecordUpdate): Partial<typeof runsTable.$inferInsert> {
  return {
    ...("status" in update ? { status: update.status } : {}),
    ...("packId" in update ? { packId: update.packId } : {}),
    ...("progress" in update ? { progress: update.progress } : {}),
    ...("detail" in update ? { detail: update.detail } : {}),
    ...("finishedAt" in update ? { finishedAt: update.finishedAt === undefined ? null : new Date(update.finishedAt) } : {}),
    ...("error" in update ? { error: update.error } : {})
  };
}

function mapRun(row: typeof runsTable.$inferSelect): RunRecord {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    ...(row.packId === null ? {} : { packId: row.packId }),
    progress: row.progress,
    detail: row.detail,
    createdAt: row.createdAt.toISOString(),
    ...(row.finishedAt === null ? {} : { finishedAt: row.finishedAt.toISOString() }),
    ...(row.error === null ? {} : { error: row.error })
  };
}

function mapGenerationTrace(row: typeof generationTracesTable.$inferSelect): GenerationTraceRecord {
  return row.body;
}

function mapGenerationCheckpoint(row: typeof generationCheckpointsTable.$inferSelect): GenerationCheckpointRecord {
  return {
    id: row.id,
    runId: row.runId,
    nodeName: row.nodeName,
    state: row.state,
    createdAt: row.createdAt.toISOString()
  };
}

function mapExport(row: typeof exportsTable.$inferSelect): ExportRecord {
  return {
    id: row.id,
    packId: row.packId,
    filename: row.filename,
    contentType: "application/zip",
    bytes: Buffer.from(row.bytes, "base64"),
    storageKey: row.storageKey,
    manifest: row.manifest,
    createdAt: row.createdAt.toISOString()
  };
}

function mapApproval(row: typeof approvalsTable.$inferSelect): ApprovalRecord {
  return {
    id: row.id,
    packId: row.packId,
    checklist: row.checklist,
    comment: row.comment,
    approvedAt: row.approvedAt.toISOString()
  };
}

function mapAuditEvent(row: typeof auditEventsTable.$inferSelect): AuditEventRecord {
  return {
    id: row.id,
    type: row.type,
    ...(row.entityId === null ? {} : { entityId: row.entityId }),
    summary: row.summary,
    createdAt: row.createdAt.toISOString()
  };
}

async function syncPackDerivedTables(
  db: DrizzleClient,
  record: PackRecord,
  now: () => Date
) {
  const timestamp = now();
  await db.delete(contentEntitiesTable).where(eq(contentEntitiesTable.packId, record.id));
  await db.delete(graphEdgesTable).where(eq(graphEdgesTable.packId, record.id));

  const entities = [
    {
      id: `${record.id}:crisis:${record.pack.crisis.id}`,
      packId: record.id,
      kind: "crisis",
      semanticId: record.pack.crisis.id,
      body: record.pack.crisis,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    },
    ...record.pack.nodes.map((node) => ({
      id: `${record.id}:node:${node.id}`,
      packId: record.id,
      kind: "node",
      semanticId: node.id,
      body: node,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.activities.map((activity) => ({
      id: `${record.id}:activity:${activity.id}`,
      packId: record.id,
      kind: "activity",
      semanticId: activity.id,
      body: activity,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.environmentProps.map((prop) => ({
      id: `${record.id}:prop:${prop.id}`,
      packId: record.id,
      kind: "prop",
      semanticId: prop.id,
      body: prop,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.clues.map((clue) => ({
      id: `${record.id}:clue:${clue.id}`,
      packId: record.id,
      kind: "clue",
      semanticId: clue.id,
      body: clue,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.claims.map((claim) => ({
      id: `${record.id}:claim:${claim.id}`,
      packId: record.id,
      kind: "claim",
      semanticId: claim.id,
      body: claim,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.finalOutcomes.map((finale) => ({
      id: `${record.id}:finale:${finale.id}`,
      packId: record.id,
      kind: "finale",
      semanticId: finale.id,
      body: finale,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.recapAtoms.map((recap) => ({
      id: `${record.id}:recap:${recap.id}`,
      packId: record.id,
      kind: "recap",
      semanticId: recap.id,
      body: recap,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    ...record.pack.storyBadges.map((badge) => ({
      id: `${record.id}:story_badge:${badge.id}`,
      packId: record.id,
      kind: "story_badge",
      semanticId: badge.id,
      body: badge,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp
    }))
  ];

  if (entities.length > 0) {
    await db.insert(contentEntitiesTable).values(entities);
  }

  if (record.pack.edges.length > 0) {
    await db.insert(graphEdgesTable).values(
      record.pack.edges.map((edge, index) => ({
        id: `${record.id}:edge:${String(index)}:${edge.from}:${edge.to}`,
        packId: record.id,
        fromNodeId: edge.from,
        toNodeId: edge.to,
        condition: edge.condition,
        body: edge,
        createdAt: timestamp
      }))
    );
  }
}
