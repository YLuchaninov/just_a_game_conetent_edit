import { integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import type {
  AdventureBrief,
  ContentPack,
  ExportManifest,
  SimulationSummary,
  ValidationReport
} from "@frontier-forge/schemas";

import type { GateChecklistRow, GenerationTraceRecord, RunStatus, RunType } from "./index.js";

export const projectsTable = pgTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  worldBible: text("world_bible").notNull().default(""),
  styleBible: text("style_bible").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export const packsTable = pgTable("packs", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projectsTable.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  brief: jsonb("brief").$type<AdventureBrief>().notNull(),
  pack: jsonb("pack").$type<ContentPack>().notNull(),
  validationReport: jsonb("validation_report").$type<ValidationReport>(),
  simulationSummary: jsonb("simulation_summary").$type<SimulationSummary>(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  exportedAt: timestamp("exported_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export const packVersionsTable = pgTable("pack_versions", {
  id: text("id").primaryKey(),
  packId: text("pack_id").notNull().references(() => packsTable.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  reason: text("reason").notNull(),
  pack: jsonb("pack").$type<ContentPack>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const runsTable = pgTable("runs", {
  id: text("id").primaryKey(),
  type: text("type").$type<RunType>().notNull(),
  status: text("status").$type<RunStatus>().notNull(),
  packId: text("pack_id"),
  progress: integer("progress").notNull(),
  detail: text("detail").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  error: text("error")
});

export const exportsTable = pgTable("exports", {
  id: text("id").primaryKey(),
  packId: text("pack_id").notNull().references(() => packsTable.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  bytes: text("bytes_base64").notNull(),
  storageKey: text("storage_key").notNull(),
  manifest: jsonb("manifest").$type<ExportManifest>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const approvalsTable = pgTable("approvals", {
  id: text("id").primaryKey(),
  packId: text("pack_id").notNull().references(() => packsTable.id, { onDelete: "cascade" }),
  checklist: jsonb("checklist").$type<readonly GateChecklistRow[]>().notNull(),
  comment: text("comment").notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }).notNull()
});

export const auditEventsTable = pgTable("audit_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  entityId: text("entity_id"),
  summary: text("summary").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const contentEntitiesTable = pgTable("content_entities", {
  id: text("id").primaryKey(),
  packId: text("pack_id").notNull().references(() => packsTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  semanticId: text("semantic_id").notNull(),
  body: jsonb("body").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export const graphEdgesTable = pgTable("graph_edges", {
  id: text("id").primaryKey(),
  packId: text("pack_id").notNull().references(() => packsTable.id, { onDelete: "cascade" }),
  fromNodeId: text("from_node_id").notNull(),
  toNodeId: text("to_node_id").notNull(),
  condition: text("condition"),
  body: jsonb("body").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const generationCheckpointsTable = pgTable("generation_checkpoints", {
  id: text("id").primaryKey(),
  runId: text("run_id").notNull().references(() => runsTable.id, { onDelete: "cascade" }),
  nodeName: text("node_name").notNull(),
  state: jsonb("state").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});

export const generationTracesTable = pgTable(
  "generation_traces",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull().references(() => runsTable.id, { onDelete: "cascade" }),
    body: jsonb("body").$type<GenerationTraceRecord>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
  },
  (table) => [uniqueIndex("generation_traces_run_id_idx").on(table.runId)]
);

export const promptWorkflowVersionsTable = pgTable("prompt_workflow_versions", {
  id: text("id").primaryKey(),
  registryVersion: text("registry_version").notNull(),
  workflowVersion: text("workflow_version").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  body: jsonb("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull()
});
