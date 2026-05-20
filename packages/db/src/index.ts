import type {
  AdventureBrief,
  ContentPack,
  ExportManifest,
  SimulationSummary,
  ValidationReport
} from "@frontier-forge/schemas";

/* eslint-disable @typescript-eslint/require-await */

export type DatabaseHealth = {
  readonly status: "local-memory" | "connected" | "unavailable";
  readonly pgvectorRequired: true;
  readonly detail?: string;
};

export type PackStatus = "draft" | "validated" | "approved" | "exported";
export type RunStatus = "queued" | "running" | "succeeded" | "failed";
export type RunType = "generation" | "validation" | "simulation" | "export";

export type ProjectRecord = {
  readonly id: string;
  readonly name: string;
  readonly worldBible: string;
  readonly styleBible: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type PackRecord = {
  readonly id: string;
  readonly projectId: string;
  readonly status: PackStatus;
  readonly brief: AdventureBrief;
  readonly pack: ContentPack;
  readonly validationReport?: ValidationReport;
  readonly simulationSummary?: SimulationSummary;
  readonly approvedAt?: string;
  readonly exportedAt?: string;
  readonly updatedAt: string;
};

export type PackVersionRecord = {
  readonly id: string;
  readonly packId: string;
  readonly version: number;
  readonly reason: string;
  readonly pack: ContentPack;
  readonly createdAt: string;
};

export type RunRecord = {
  readonly id: string;
  readonly type: RunType;
  readonly status: RunStatus;
  readonly packId?: string;
  readonly progress: number;
  readonly detail: string;
  readonly createdAt: string;
  readonly finishedAt?: string;
  readonly error?: string;
};

export type ExportRecord = {
  readonly id: string;
  readonly packId: string;
  readonly filename: string;
  readonly contentType: "application/zip";
  readonly bytes: Uint8Array;
  readonly storageKey: string;
  readonly manifest: ExportManifest;
  readonly createdAt: string;
};

export type ApprovalRecord = {
  readonly id: string;
  readonly packId: string;
  readonly checklist: readonly GateChecklistRow[];
  readonly comment: string;
  readonly approvedAt: string;
};

export type AuditEventRecord = {
  readonly id: string;
  readonly type: string;
  readonly entityId?: string;
  readonly summary: string;
  readonly createdAt: string;
};

export type GateChecklistRow = {
  readonly id: string;
  readonly label: string;
  readonly status: "pass" | "blocked" | "warning" | "queued";
  readonly detail: string;
};

export type OpsSnapshot = {
  readonly database: DatabaseHealth;
  readonly queues: readonly {
    readonly name: RunType;
    readonly status: "ready" | "degraded" | "unavailable";
    readonly queued: number;
    readonly running: number;
    readonly failed: number;
  }[];
  readonly storage: {
    readonly status: "minio" | "memory-test" | "unavailable";
    readonly bucket: string;
    readonly health?: {
      readonly status: "ready" | "unavailable";
      readonly detail: string;
    };
  };
  readonly recentRuns: readonly RunRecord[];
  readonly recentAuditEvents: readonly AuditEventRecord[];
};

export type ProductRepository = {
  getHealth(): Promise<DatabaseHealth>;
  ensureLocalProject(name: string): Promise<ProjectRecord>;
  listProjects(): Promise<readonly ProjectRecord[]>;
  getProject(projectId: string): Promise<ProjectRecord | undefined>;
  saveProject(project: ProjectRecord): Promise<ProjectRecord>;
  updateProject(projectId: string, update: ProjectRecordUpdate): Promise<ProjectRecord>;
  listPacks(projectId?: string): Promise<readonly PackRecord[]>;
  getPack(packId: string): Promise<PackRecord | undefined>;
  savePack(pack: PackRecord): Promise<PackRecord>;
  updatePack(packId: string, update: PackRecordUpdate): Promise<PackRecord>;
  savePackVersion(version: PackVersionRecord): Promise<PackVersionRecord>;
  listPackVersions(packId: string): Promise<readonly PackVersionRecord[]>;
  saveRun(run: RunRecord): Promise<RunRecord>;
  updateRun(runId: string, update: RunRecordUpdate): Promise<RunRecord>;
  listRuns(packId?: string): Promise<readonly RunRecord[]>;
  getRun(runId: string): Promise<RunRecord | undefined>;
  saveExport(record: ExportRecord): Promise<ExportRecord>;
  listExports(packId?: string): Promise<readonly ExportRecord[]>;
  getExport(exportId: string): Promise<ExportRecord | undefined>;
  saveApproval(record: ApprovalRecord): Promise<ApprovalRecord>;
  listApprovals(packId: string): Promise<readonly ApprovalRecord[]>;
  saveAuditEvent(record: AuditEventRecord): Promise<AuditEventRecord>;
  listAuditEvents(limit?: number): Promise<readonly AuditEventRecord[]>;
};

export type ProjectRecordUpdate = {
  readonly name?: string;
  readonly worldBible?: string;
  readonly styleBible?: string;
  readonly updatedAt?: string;
};

export type PackRecordUpdate = {
  readonly status?: PackStatus;
  readonly brief?: AdventureBrief;
  readonly pack?: ContentPack;
  readonly validationReport?: ValidationReport | undefined;
  readonly simulationSummary?: SimulationSummary | undefined;
  readonly approvedAt?: string | undefined;
  readonly exportedAt?: string | undefined;
  readonly updatedAt?: string;
};

export type RunRecordUpdate = {
  readonly status?: RunStatus;
  readonly packId?: string | undefined;
  readonly progress?: number;
  readonly detail?: string;
  readonly finishedAt?: string | undefined;
  readonly error?: string | undefined;
};

export function createInMemoryProductRepository(now = () => new Date()): ProductRepository {
  const projects = new Map<string, ProjectRecord>();
  const packs = new Map<string, PackRecord>();
  const versions = new Map<string, PackVersionRecord[]>();
  const runs = new Map<string, RunRecord>();
  const exports = new Map<string, ExportRecord>();
  const approvals = new Map<string, ApprovalRecord[]>();
  const auditEvents: AuditEventRecord[] = [];

  return {
    async getHealth() {
      return {
        status: "local-memory",
        pgvectorRequired: true
      };
    },
    async ensureLocalProject(name) {
      const id = "local_project";
      const existing = projects.get(id);
      if (existing !== undefined) {
        return existing;
      }

      const timestamp = now().toISOString();
      const project = {
        id,
        name,
        worldBible: "A frontier settlement network where mines, councils, rivals, and old rituals collide.",
        styleBible: "Concise, playable frontier mystery. Prefer actionable entities over prose-only lore.",
        createdAt: timestamp,
        updatedAt: timestamp
      };
      projects.set(id, project);
      return project;
    },
    async listProjects() {
      return [...projects.values()];
    },
    async getProject(projectId) {
      return projects.get(projectId);
    },
    async saveProject(project) {
      projects.set(project.id, project);
      return project;
    },
    async updateProject(projectId, update) {
      const existing = projects.get(projectId);
      if (existing === undefined) {
        throw new Error(`Project ${projectId} was not found.`);
      }
      const next = {
        ...existing,
        ...update,
        updatedAt: update.updatedAt ?? now().toISOString()
      };
      projects.set(projectId, next);
      return next;
    },
    async listPacks(projectId) {
      const values = [...packs.values()];
      return projectId === undefined
        ? values
        : values.filter((pack) => pack.projectId === projectId);
    },
    async getPack(packId) {
      return packs.get(packId);
    },
    async savePack(pack) {
      const next = { ...pack, updatedAt: pack.updatedAt };
      packs.set(pack.id, next);
      return next;
    },
    async updatePack(packId, update) {
      const existing = packs.get(packId);
      if (existing === undefined) {
        throw new Error(`Pack ${packId} was not found.`);
      }

      const next: PackRecord = {
        id: existing.id,
        projectId: existing.projectId,
        status: update.status ?? existing.status,
        brief: update.brief ?? existing.brief,
        pack: update.pack ?? existing.pack,
        updatedAt: update.updatedAt ?? now().toISOString()
      };

      copyOptional("validationReport", existing, update, next);
      copyOptional("simulationSummary", existing, update, next);
      copyOptional("approvedAt", existing, update, next);
      copyOptional("exportedAt", existing, update, next);

      packs.set(packId, next);
      return next;
    },
    async savePackVersion(version) {
      const list = versions.get(version.packId) ?? [];
      list.push(version);
      versions.set(version.packId, list);
      return version;
    },
    async listPackVersions(packId) {
      return versions.get(packId) ?? [];
    },
    async saveRun(run) {
      runs.set(run.id, run);
      return run;
    },
    async updateRun(runId, update) {
      const existing = runs.get(runId);
      if (existing === undefined) {
        throw new Error(`Run ${runId} was not found.`);
      }
      const next: RunRecord = {
        id: existing.id,
        type: existing.type,
        status: update.status ?? existing.status,
        progress: update.progress ?? existing.progress,
        detail: update.detail ?? existing.detail,
        createdAt: existing.createdAt
      };
      if ("packId" in update) {
        if (update.packId !== undefined) {
          Object.assign(next, { packId: update.packId });
        }
      } else if (existing.packId !== undefined) {
        Object.assign(next, { packId: existing.packId });
      }
      if ("finishedAt" in update) {
        if (update.finishedAt !== undefined) {
          Object.assign(next, { finishedAt: update.finishedAt });
        }
      } else if (existing.finishedAt !== undefined) {
        Object.assign(next, { finishedAt: existing.finishedAt });
      }
      if ("error" in update) {
        if (update.error !== undefined) {
          Object.assign(next, { error: update.error });
        }
      } else if (existing.error !== undefined) {
        Object.assign(next, { error: existing.error });
      }
      runs.set(runId, next);
      return next;
    },
    async listRuns(packId) {
      const values = [...runs.values()].sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt)
      );
      return packId === undefined
        ? values
        : values.filter((run) => run.packId === packId);
    },
    async getRun(runId) {
      return runs.get(runId);
    },
    async saveExport(record) {
      exports.set(record.id, record);
      return record;
    },
    async listExports(packId) {
      const values = [...exports.values()].sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt)
      );
      return packId === undefined
        ? values
        : values.filter((record) => record.packId === packId);
    },
    async getExport(exportId) {
      return exports.get(exportId);
    },
    async saveApproval(record) {
      const list = approvals.get(record.packId) ?? [];
      list.push(record);
      approvals.set(record.packId, list);
      return record;
    },
    async listApprovals(packId) {
      return approvals.get(packId) ?? [];
    },
    async saveAuditEvent(record) {
      auditEvents.unshift(record);
      return record;
    },
    async listAuditEvents(limit = 25) {
      return auditEvents.slice(0, limit);
    }
  };
}

function copyOptional(
  key: "validationReport" | "simulationSummary" | "approvedAt" | "exportedAt",
  existing: PackRecord,
  update: PackRecordUpdate,
  target: Record<string, unknown>
) {
  if (key in update) {
    const value = update[key];
    if (value !== undefined) {
      target[key] = value;
    }
  } else {
    const value = existing[key];
    if (value !== undefined) {
      target[key] = value;
    }
  }
}

export function getDatabaseHealthPlaceholder(): DatabaseHealth {
  return {
    status: "local-memory",
    pgvectorRequired: true
  };
}

export { createDrizzleProductRepository, type DrizzleRepositoryHandle } from "./drizzle-repository.js";
