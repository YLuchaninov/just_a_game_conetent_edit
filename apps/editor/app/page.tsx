"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Archive,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileJson,
  FileUp,
  GitBranch,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Network,
  Play,
  Plus,
  Rocket,
  Save,
  Search,
  Settings,
  ShieldAlert,
  SquarePen,
  WandSparkles
} from "lucide-react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler
} from "@xyflow/react";

import styles from "./product.module.css";

type SectionId =
  | "dashboard"
  | "projects"
  | "workspace"
  | "generation"
  | "graph"
  | "entities"
  | "versions"
  | "validation"
  | "simulation"
  | "review"
  | "export"
  | "ops";

type Brief = {
  title: string;
  premise: string;
  tone: string;
  playerLevel: number;
  targetRunMinutes: number;
};

type GenerationSettings = {
  targetNodeCount: number;
  targetActivityCount: number;
  targetClueCount: number;
  targetFinaleCount: number;
  mustInclude: string;
  avoid: string;
  designNotes: string;
};

type ContentPack = {
  schemaVersion: string;
  packId: string;
  title: string;
  brief: Brief;
  crisis?: { id: string; title: string; threat: string; stakes: string[] };
  nodes: PackNode[];
  edges: Array<{ from: string; to: string; condition?: string }>;
  activities: ActivityEntity[];
  environmentProps: Array<{ id: string; nodeId: string; kind: string; title: string; stateTransitions?: unknown[] }>;
  clues: Array<{ id: string; title: string; reveals: string; supportsClaimIds?: string[] }>;
  claims: Array<{ id: string; title: string; statement: string; sourceClueIds?: string[] }>;
  finalOutcomes: Array<{ id: string; title: string; requiredClaimIds: string[]; consequenceLevel?: string; recapAtomIds?: string[]; summary: string }>;
  recapAtoms: Array<{ id: string; trigger: string; text: string }>;
  storyBadges?: Array<{ id: string; title: string; unlockCondition: string }>;
  provenance?: { provider: string; workflowVersion: string; promptRegistryVersion: string; generatedAt: string };
};

type PackNode = {
  id: string;
  title: string;
  kind: "start" | "investigation" | "conflict" | "finale";
  description: string;
};

type ActivityEntity = {
  id: string;
  nodeId: string;
  type: string;
  title: string;
  stake: string;
  actor: string;
  environmentPropIds: string[];
  options: unknown[];
};

type ActivityEffect = {
  type: string;
  targetId?: string | undefined;
  value?: number | undefined;
  text?: string | undefined;
};

type ActivityOption = {
  id: string;
  label: string;
  approach: string;
  check?: string | undefined;
  successEffects: ActivityEffect[];
  failureEffects: ActivityEffect[];
};

type PropStateTransition = {
  from: string;
  to: string;
  trigger: string;
  effect: string;
};

type ValidationIssue = {
  code: string;
  severity: "critical" | "error" | "warning" | "info";
  message: string;
  entityId?: string;
  suggestion?: string;
};

type ValidationReport = {
  status: "pass" | "fail";
  score: number;
  issues: ValidationIssue[];
  checkedAt: string;
};

type SimulationSummary = {
  runs: number;
  completionRate: number;
  visitedNodeIds: string[];
  reachedFinalOutcomeIds: string[];
  pathCoverage?: number;
  finaleDistribution?: Array<{ outcomeId: string; count: number; percentage: number }>;
  eventTrace?: Array<{ run: number; step: number; nodeId: string; event: string }>;
  warnings?: string[];
  averageThreat: number;
  generatedAt: string;
};

type ProjectRecord = {
  id: string;
  name: string;
  worldBible: string;
  styleBible: string;
  createdAt: string;
  updatedAt: string;
};

type PackRecord = {
  id: string;
  projectId: string;
  status: "draft" | "validated" | "approved" | "exported";
  brief: Brief;
  pack: ContentPack;
  validationReport?: ValidationReport;
  simulationSummary?: SimulationSummary;
  approvedAt?: string;
  exportedAt?: string;
  updatedAt: string;
};

type RunRecord = {
  id: string;
  type: "generation" | "validation" | "simulation" | "export";
  status: "queued" | "running" | "succeeded" | "failed";
  packId?: string;
  progress: number;
  detail: string;
  createdAt: string;
  finishedAt?: string;
  error?: string;
  stale?: boolean;
  staleReason?: string;
};

type PackVersionRecord = {
  id: string;
  packId: string;
  version: number;
  reason: string;
  pack: ContentPack;
  createdAt: string;
};

type ChangeSummary = {
  changed: boolean;
  comparedToPackId?: string;
  summary: string;
  counts: Record<"nodes" | "edges" | "activities" | "clues" | "claims" | "finalOutcomes" | "recapAtoms", number>;
  deltas: Record<"nodes" | "edges" | "activities" | "clues" | "claims" | "finalOutcomes" | "recapAtoms", number>;
  addedNodeTitles: string[];
  removedNodeTitles: string[];
  renamedNodeTitles: string[];
};

type GenerationAttemptSummary = {
  attempt: number;
  status: "succeeded" | "repaired" | "failed";
  failureKind?: string;
  failureStage?: string;
  message: string;
  issueCodes: string[];
  issueMessages: string[];
  repairApplied: boolean;
  repairSummary: string[];
};

type GenerationStageSummary = {
  stage: string;
  status: "succeeded" | "repaired" | "failed";
  attemptCount: number;
  issueCodes: string[];
  repairApplied: boolean;
  message: string;
  checkpointId?: string;
};

type GenerationResponse = {
  run: RunRecord;
  pack: PackRecord;
  version: PackVersionRecord;
  createdNewPack: boolean;
  changedSummary: ChangeSummary;
  provider: string;
  workflowVersion: string;
  generationMode: "staged";
  durationMs: number;
  appliedSettings: GenerationSettings;
  settingsWarnings: string[];
  traceId?: string;
  traceAvailable: boolean;
  finalFailureStage?: string;
  attemptCount: number;
  repairApplied: boolean;
  repairSummary: string[];
  attemptSummaries: GenerationAttemptSummary[];
  stageSummaries: GenerationStageSummary[];
};

type GenerationFailureResponse = {
  error: string;
  runId?: string;
  provider?: string;
  traceId?: string;
  traceAvailable?: boolean;
  attemptCount?: number;
  finalFailureStage?: string;
  failureKind?: string;
  validationIssues?: ValidationIssue[];
  attemptSummaries?: GenerationAttemptSummary[];
  stageSummaries?: GenerationStageSummary[];
};

type GenerationTraceAttempt = {
  attempt: number;
  stage?: string;
  stageAttempt?: number;
  startedAt: string;
  finishedAt?: string;
  providerStatus?: number;
  latencyMs?: number;
  promptHash?: string;
  promptExcerpt?: string;
  promptBytes?: number;
  inputHash?: string;
  responseHash?: string;
  responseExcerpt?: string;
  responseBytes?: number;
  outputHash?: string;
  checkpointId?: string;
  parseStatus?: string;
  schemaStatus?: string;
  validationStatus?: string;
  repairStatus?: string;
  persistenceStatus?: string;
  failureStage?: string;
  failureKind?: string;
  message?: string;
  issues: Array<{ code: string; severity?: string; message: string; entityId?: string; path?: string; attempt?: number }>;
  repairSummary: string[];
};

type GenerationTrace = {
  id: string;
  runId: string;
  provider: string;
  model: string;
  promptTemplateVersion: string;
  schemaVersion: string;
  settingsHash: string;
  projectContextHash: string;
  createdAt: string;
  updatedAt: string;
  finalFailureStage?: string;
  finalMessage?: string;
  attempts: GenerationTraceAttempt[];
};

type ExportSummary = {
  id: string;
  packId: string;
  filename: string;
  contentType: string;
  size: number;
  manifest: {
    exportId: string;
    packId: string;
    schemaVersion: string;
    generatedAt: string;
    files: Array<{ path: string; sha256: string; bytes: number }>;
  };
  createdAt: string;
  downloadUrl: string;
};

type ApprovalRecord = {
  id: string;
  packId: string;
  checklist: GateRow[];
  comment: string;
  approvedAt: string;
};

type GateRow = {
  id: string;
  label: string;
  status: "pass" | "blocked" | "warning" | "queued";
  detail: string;
};

type AuditEvent = {
  id: string;
  type: string;
  entityId?: string;
  summary: string;
  createdAt: string;
};

type WorkspaceState = {
  projects: ProjectRecord[];
  packs: PackRecord[];
  selectedProject?: ProjectRecord;
  selectedPack?: PackRecord;
  runs: RunRecord[];
  exports: ExportSummary[];
  approvals: ApprovalRecord[];
  auditEvents: AuditEvent[];
  exportGate: GateRow[];
};

type ImportPreview = {
  dryRun: boolean;
  mode: "create_new_pack" | "new_version_existing";
  fileKind: "json" | "zip";
  manifestSummary?: { fileCount: number; paths: string[] };
  projectId: string;
  targetPackId?: string;
  incomingPackId: string;
  resolvedPackId: string;
  createdNewPack: boolean;
  validationReport: ValidationReport;
  conflicts: string[];
  warnings: string[];
  changedSummary: ChangeSummary;
  diffSummary: ChangeSummary;
  canCommit: boolean;
  commitBlockedReason?: string;
  pack?: PackRecord;
  version?: PackVersionRecord;
};

type ProjectArchiveImportPreview = {
  dryRun: boolean;
  fileKind: "json" | "zip";
  manifestSummary?: { fileCount: number; paths: string[] };
  incomingProjectId: string;
  resolvedProjectId: string;
  conflicts: string[];
  warnings: string[];
  canCommit: boolean;
  commitBlockedReason?: string;
  project?: ProjectRecord;
  packs: Array<{
    incomingPackId?: string;
    resolvedPackId?: string;
    validationReport?: ValidationReport;
    versionCount?: number;
    approvalCount?: number;
    id?: string;
  }>;
};

type OpsState = {
  database: { status: string; detail?: string };
  queueMode?: string;
  queues: Array<{
    name: string;
    status: string;
    queued: number;
    running: number;
    failed: number;
  }>;
  storage: { status: string; bucket: string };
  prompts?: {
    registryVersion: string;
    prompts: Array<{ key: string; version: string; purpose: string; outputContract: string }>;
    workflowNodes: Array<{ key: string; promptKey: string; order: number; purpose: string; humanReviewAfter: boolean }>;
    repairPolicies: Array<{ issueCode: string; maxAttempts: number; strategy: string }>;
  };
  recentRuns: RunRecord[];
  staleRuns?: RunRecord[];
  recentAuditEvents: AuditEvent[];
};

type EntityView = {
  kind: "node" | "edge" | "activity" | "clue" | "claim" | "finale" | "prop" | "recap" | "story_badge";
  id: string;
  title: string;
  body: unknown;
};

const apiBase =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ??
  "http://localhost:4000";

const sections: Array<{
  id: SectionId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "projects", label: "Projects", icon: Database },
  { id: "workspace", label: "Workspace", icon: Network },
  { id: "generation", label: "Generation", icon: WandSparkles },
  { id: "graph", label: "Graph", icon: GitBranch },
  { id: "entities", label: "Entities", icon: FileJson },
  { id: "versions", label: "Versions", icon: ListChecks },
  { id: "validation", label: "Validation", icon: ShieldAlert },
  { id: "simulation", label: "Simulation", icon: Bot },
  { id: "review", label: "Review", icon: ClipboardCheck },
  { id: "export", label: "Export", icon: Archive },
  { id: "ops", label: "Ops", icon: Settings }
];

const defaultBrief: Brief = {
  title: "Singing Mine",
  premise:
    "A frontier mine sings at night, witnesses vanish, and the town needs a playable investigation before panic wins.",
  tone: "frontier mystery",
  playerLevel: 1,
  targetRunMinutes: 90
};

const defaultGenerationSettings: GenerationSettings = {
  targetNodeCount: 7,
  targetActivityCount: 10,
  targetClueCount: 8,
  targetFinaleCount: 3,
  mustInclude: "",
  avoid: "",
  designNotes: ""
};

export default function HomePage() {
  const [activeSection, setActiveSection] = useState<SectionId>("dashboard");
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [ops, setOps] = useState<OpsState | null>(null);
  const [versions, setVersions] = useState<PackVersionRecord[]>([]);
  const [generationResult, setGenerationResult] = useState<GenerationResponse | null>(null);
  const [generationFailure, setGenerationFailure] = useState<GenerationFailureResponse | null>(null);
  const [generationTrace, setGenerationTrace] = useState<GenerationTrace | null>(null);
  const [brief, setBrief] = useState<Brief>(defaultBrief);
  const [generationSettings, setGenerationSettings] = useState<GenerationSettings>(defaultGenerationSettings);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectDraft, setProjectDraft] = useState({ name: "", worldBible: "", styleBible: "" });
  const [newProjectName, setNewProjectName] = useState("New Frontier Project");
  const [importSource, setImportSource] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importFilename, setImportFilename] = useState("");
  const [importMode, setImportMode] = useState<"create_new_pack" | "new_version_existing">("create_new_pack");
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [projectArchiveFile, setProjectArchiveFile] = useState<File | null>(null);
  const [projectArchiveFilename, setProjectArchiveFilename] = useState("");
  const [projectArchivePreview, setProjectArchivePreview] = useState<ProjectArchiveImportPreview | null>(null);
  const [manualEntityKind, setManualEntityKind] = useState<EntityView["kind"]>("node");
  const [manualEntityJson, setManualEntityJson] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [entityJson, setEntityJson] = useState("");
  const [issueFilter, setIssueFilter] = useState<"all" | "critical" | "error" | "warning" | "info">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedPack = workspace?.selectedPack;
  const selectedProject = workspace?.selectedProject ?? workspace?.projects.find((project) => project.id === selectedProjectId) ?? workspace?.projects[0];
  const pack = selectedPack?.pack;
  const entities = useMemo(() => buildEntityViews(pack), [pack]);
  const selectedEntity =
    entities.find((entity) => entity.id === selectedEntityId) ?? entities[0];
  const selectedNode =
    pack?.nodes.find((node) => node.id === selectedNodeId) ?? pack?.nodes[0];
  const selectedActivities =
    pack?.activities.filter((activity) => activity.nodeId === selectedNode?.id) ?? [];
  const issues = selectedPack?.validationReport?.issues ?? [];
  const sortedVersions = useMemo(
    () => [...versions].sort((left, right) => right.version - left.version),
    [versions]
  );
  const changedNodeIds = useMemo(
    () => collectChangedNodeIds(sortedVersions[0]?.pack, sortedVersions[1]?.pack),
    [sortedVersions]
  );
  const filteredIssues =
    issueFilter === "all"
      ? issues
      : issues.filter((issue) => issue.severity === issueFilter);
  const selectedIssue =
    filteredIssues.find((issue) => issue.entityId === selectedIssueId || issue.code === selectedIssueId) ??
    filteredIssues[0];
  const graph = useMemo(
    () => buildGraph(pack, issues, selectedNode?.id, selectedIssue?.entityId, changedNodeIds),
    [changedNodeIds, issues, pack, selectedIssue?.entityId, selectedNode?.id]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("section");
    if (isSection(requested)) {
      setActiveSection(requested);
    }
    void refresh();
  }, []);

  useEffect(() => {
    if (selectedEntity !== undefined) {
      setSelectedEntityId(selectedEntity.id);
      setEntityJson(JSON.stringify(selectedEntity.body, null, 2));
    }
  }, [selectedEntity?.id]);

  useEffect(() => {
    if (manualEntityJson.trim() === "" && entities.length > 0) {
      setManualEntityJson(JSON.stringify(defaultEntityDraft(manualEntityKind, entities), null, 2));
    }
  }, [entities.length, manualEntityKind, manualEntityJson]);

  useEffect(() => {
    if (selectedProject !== undefined) {
      setSelectedProjectId(selectedProject.id);
      setProjectDraft({
        name: selectedProject.name,
        worldBible: selectedProject.worldBible,
        styleBible: selectedProject.styleBible
      });
    }
  }, [selectedProject?.id, selectedProject?.name, selectedProject?.worldBible, selectedProject?.styleBible]);

  async function loadWorkspaceState(selection: { readonly projectId?: string; readonly packId?: string } = {}) {
    const query = new URLSearchParams();
    if (selection.projectId !== undefined) query.set("projectId", selection.projectId);
    if (selection.packId !== undefined) query.set("packId", selection.packId);
    const [nextWorkspace, nextOps] = await Promise.all([
      getJson<WorkspaceState>(`/api/workspace${query.size === 0 ? "" : `?${query.toString()}`}`),
      getJson<OpsState>("/api/ops")
    ]);
    setWorkspace(nextWorkspace);
    setOps(nextOps);
    setSelectedProjectId(nextWorkspace.selectedProject?.id ?? selection.projectId ?? nextWorkspace.projects[0]?.id ?? null);
    if (nextWorkspace.selectedPack === undefined) {
      setVersions([]);
    } else {
      const nextVersions = await getJson<{ versions: PackVersionRecord[] }>(
        `/api/packs/${nextWorkspace.selectedPack.id}/versions`
      );
      setVersions(nextVersions.versions);
    }
    const firstNodeId = nextWorkspace.selectedPack?.pack.nodes[0]?.id;
    if (selectedNodeId === null && firstNodeId !== undefined) {
      setSelectedNodeId(firstNodeId);
    }
  }

  async function refresh(selection: { readonly projectId?: string; readonly packId?: string } = {}) {
    await run("refresh", async () => {
      const projectId = selection.projectId ?? selectedProjectId ?? undefined;
      await loadWorkspaceState({
        ...(projectId === undefined ? {} : { projectId }),
        ...(selection.packId === undefined ? {} : { packId: selection.packId })
      });
    });
  }

  async function generatePack(mode: "new" | "regenerate" = "new") {
    setGenerationFailure(null);
    setGenerationResult(null);
    setGenerationTrace(null);
    await run("generate", async () => {
      let result: GenerationResponse;
      try {
        result = await postJson<GenerationResponse>("/api/packs/generate", {
          brief,
          mode,
          generationSettings,
          ...(selectedProject?.id === undefined ? {} : { projectId: selectedProject.id }),
          ...(mode === "regenerate" && selectedPack !== undefined ? { packId: selectedPack.id } : {})
        });
      } catch (caught) {
        if (caught instanceof ApiRequestError && isGenerationFailurePayload(caught.payload)) {
          setGenerationFailure(caught.payload);
          if (typeof caught.payload.runId === "string" && caught.payload.traceAvailable === true) {
            await loadGenerationTrace(caught.payload.runId);
          }
        }
        throw caught;
      }
      setGenerationResult(result);
      if (result.traceAvailable) {
        await loadGenerationTrace(result.run.id);
      }
      await refresh({ projectId: result.pack.projectId, packId: result.pack.id });
      setActiveSection("generation");
      setUrlSection("generation");
      setSelectedNodeId(result.pack.pack.nodes[0]?.id ?? null);
    });
  }

  async function loadGenerationTrace(runId: string) {
    const response = await getJson<{ trace: GenerationTrace }>(`/api/runs/${runId}/generation-trace`);
    setGenerationTrace(response.trace);
  }

  async function createProject() {
    await run("create project", async () => {
      const response = await postJson<{ project: ProjectRecord }>("/api/projects", {
        name: newProjectName,
        worldBible: "New campaign world bible.",
        styleBible: "Playable, concise adventure-room authoring style."
      });
      setSelectedProjectId(response.project.id);
      await refresh({ projectId: response.project.id });
      setActiveSection("projects");
      setUrlSection("projects");
    });
  }

  async function saveProject() {
    if (selectedProject === undefined) return;
    await run("save project", async () => {
      await patchJson(`/api/projects/${selectedProject.id}`, projectDraft);
      await refresh({
        projectId: selectedProject.id,
        ...(selectedPack?.id === undefined ? {} : { packId: selectedPack.id })
      });
    });
  }

  async function openProject(projectId: string) {
    setSelectedProjectId(projectId);
    setSelectedNodeId(null);
    setSelectedEntityId(null);
    await refresh({ projectId });
  }

  async function openPack(packId: string, projectId = selectedProject?.id) {
    await refresh({
      ...(projectId === undefined ? {} : { projectId }),
      packId
    });
    setActiveSection("workspace");
    setUrlSection("workspace");
  }

  async function previewImport() {
    if (selectedProject === undefined || (importSource.trim() === "" && importFile === null)) return;
    await run("preview import", async () => {
      const preview = await sendImportRequest(selectedProject.id, true);
      setImportPreview(preview);
    });
  }

  async function commitImport() {
    if (selectedProject === undefined || (importSource.trim() === "" && importFile === null)) return;
    await run("import campaign", async () => {
      const result = await sendImportRequest(selectedProject.id, false);
      setImportPreview(result);
      await refresh({ projectId: result.projectId, packId: result.resolvedPackId });
      setActiveSection("projects");
      setUrlSection("projects");
    });
  }

  async function exportProjectArchive() {
    if (selectedProject === undefined) return;
    await run("export project archive", async () => {
      const response = await fetch(`${apiBase}/api/projects/${selectedProject.id}/export`, {
        method: "POST"
      });
      if (!response.ok) {
        await readJsonResponse(response, `${apiBase}/api/projects/${selectedProject.id}/export`);
        return;
      }
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = `${selectedProject.id}.frontier-forge-project.zip`;
      link.click();
      URL.revokeObjectURL(href);
    });
  }

  async function deleteProject() {
    if (selectedProject === undefined) return;
    const confirmed = window.confirm(`Delete project ${selectedProject.name} and all of its campaigns, versions, approvals, runs, and export objects?`);
    if (!confirmed) return;
    await run("delete project", async () => {
      await deleteJson(`/api/projects/${selectedProject.id}`, {});
      setSelectedProjectId(null);
      setSelectedNodeId(null);
      setSelectedEntityId(null);
      await loadWorkspaceState();
      setActiveSection("projects");
      setUrlSection("projects");
    });
  }

  async function previewProjectArchiveImport() {
    if (projectArchiveFile === null) return;
    await run("preview project archive", async () => {
      const preview = await sendProjectArchiveImportRequest(true);
      setProjectArchivePreview(preview);
    });
  }

  async function commitProjectArchiveImport() {
    if (projectArchiveFile === null) return;
    await run("import project archive", async () => {
      const result = await sendProjectArchiveImportRequest(false);
      setProjectArchivePreview(result);
      await refresh({ projectId: result.resolvedProjectId });
      setActiveSection("projects");
      setUrlSection("projects");
    });
  }

  async function sendProjectArchiveImportRequest(dryRun: boolean) {
    if (projectArchiveFile === null) {
      throw new Error("Choose a project archive ZIP or JSON file first.");
    }
    const form = new FormData();
    form.set("file", projectArchiveFile);
    form.set("dryRun", String(dryRun));
    return postForm<ProjectArchiveImportPreview>("/api/projects/import", form);
  }

  async function sendImportRequest(projectId: string, dryRun: boolean) {
    const targetPackId = importMode === "new_version_existing" && selectedPack !== undefined ? selectedPack.id : undefined;
    if (importFile !== null) {
      const form = new FormData();
      form.set("file", importFile);
      form.set("dryRun", String(dryRun));
      form.set("mode", importMode);
      if (targetPackId !== undefined) form.set("targetPackId", targetPackId);
      return postForm<ImportPreview>(`/api/projects/${projectId}/packs/import`, form);
    }
    return postJson<ImportPreview>(`/api/projects/${projectId}/packs/import`, {
      source: importSource,
      dryRun,
      mode: importMode,
      filename: importFilename,
      ...(targetPackId === undefined ? {} : { targetPackId })
    });
  }

  async function validatePack() {
    if (selectedPack === undefined) return;
    await run("validate", async () => {
      await postJson(`/api/packs/${selectedPack.id}/validate`, {});
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
      setActiveSection("validation");
      setUrlSection("validation");
    });
  }

  async function repairPack() {
    if (selectedPack === undefined) return;
    await run("repair", async () => {
      await postJson(`/api/packs/${selectedPack.id}/repair`, {});
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
      setActiveSection("validation");
      setUrlSection("validation");
    });
  }

  async function simulatePack() {
    if (selectedPack === undefined) return;
    await run("simulate", async () => {
      await postJson(`/api/packs/${selectedPack.id}/simulate`, { runs: 50 });
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
      setActiveSection("simulation");
      setUrlSection("simulation");
    });
  }

  async function approvePack() {
    if (selectedPack === undefined) return;
    await run("approve", async () => {
      await postJson(`/api/packs/${selectedPack.id}/approve`, {
        comment: "Reviewed in the product editor and approved for local export."
      });
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
      setActiveSection("review");
      setUrlSection("review");
    });
  }

  async function exportPack() {
    if (selectedPack === undefined) return;
    await run("export", async () => {
      await postJson(`/api/packs/${selectedPack.id}/export`, {});
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
      setActiveSection("export");
      setUrlSection("export");
    });
  }

  async function saveEntity() {
    if (selectedPack === undefined || selectedEntity === undefined) return;
    await run("save entity", async () => {
      const body = JSON.parse(entityJson) as unknown;
      await patchJson(`/api/packs/${selectedPack.id}/entities`, {
        entityKind: selectedEntity.kind,
        entityId: selectedEntity.id,
        body
      });
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
    });
  }

  async function createManualEntity() {
    if (selectedPack === undefined) return;
    await run("create entity", async () => {
      const body = JSON.parse(manualEntityJson) as unknown;
      await postJson(`/api/packs/${selectedPack.id}/entities`, {
        entityKind: manualEntityKind,
        body
      });
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
    });
  }

  async function deleteSelectedEntity() {
    if (selectedPack === undefined || selectedEntity === undefined) return;
    const confirmed = window.confirm(`Delete ${selectedEntity.kind} ${selectedEntity.id}?`);
    if (!confirmed) return;
    await run("delete entity", async () => {
      await deleteJson(`/api/packs/${selectedPack.id}/entities`, {
        entityKind: selectedEntity.kind,
        entityId: selectedEntity.id,
        ...(selectedEntity.kind === "edge" ? { body: selectedEntity.body } : {})
      });
      setSelectedEntityId(null);
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
    });
  }

  async function savePackBody(nextPack: ContentPack) {
    if (selectedPack === undefined) return;
    await run("save pack", async () => {
      await patchJson(`/api/packs/${selectedPack.id}`, nextPack);
      await refresh({ projectId: selectedPack.projectId, packId: selectedPack.id });
    });
  }

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Request failed";
      if (label !== "refresh") {
        await loadWorkspaceState({
          ...(selectedProjectId === null ? {} : { projectId: selectedProjectId }),
          ...(selectedPack?.id === undefined ? {} : { packId: selectedPack.id })
        }).catch(() => undefined);
      }
      setError(message);
    } finally {
      setBusy(null);
    }
  }

  function go(section: SectionId) {
    setActiveSection(section);
    setUrlSection(section);
  }

  const packStatus = selectedPack?.status ?? "empty";
  const validationStatus = selectedPack?.validationReport?.status ?? "pending";
  const latestVersion = sortedVersions[0];
  const canApprove =
    selectedPack === undefined ? false : selectedPack.validationReport?.status === "pass";
  const canExport =
    selectedPack === undefined
      ? false
      : canApprove && selectedPack.approvedAt !== undefined && selectedPack.simulationSummary !== undefined;
  const handleNodeClick: NodeMouseHandler = (_event, node) => {
    setSelectedNodeId(node.id);
    setSelectedEntityId(node.id);
  };

  return (
    <main className={styles.shell} data-testid="product-shell">
      <aside className={styles.sidebar} data-testid="product-nav">
        <div className={styles.brand}>
          <GitBranch size={22} />
          <div>
            <strong>Frontier Forge</strong>
            <span>Authoring Console</span>
          </div>
        </div>
        <nav className={styles.nav} aria-label="Product sections">
          {sections.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`/?section=${item.id}`}
                className={isActive ? styles.navActive : styles.navItem}
                aria-current={isActive ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  go(item.id);
                }}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
        <div className={styles.sidebarFooter}>
          <StatusBadge tone={packStatus === "exported" ? "good" : packStatus === "empty" ? "neutral" : "warning"}>
            {packStatus}
          </StatusBadge>
          <StatusBadge tone={validationStatus === "pass" ? "good" : validationStatus === "fail" ? "danger" : "neutral"}>
            {validationStatus}
          </StatusBadge>
        </div>
      </aside>

      <section className={styles.main}>
        <header className={styles.topbar}>
          <div>
            <p className={styles.eyebrow}>Real product system</p>
            <h1>{workspace === null ? "Loading workspace..." : selectedPack?.pack.title ?? "No campaign selected"}</h1>
          </div>
          <div className={styles.topActions}>
            <button type="button" className={styles.secondaryButton} onClick={() => { void refresh(); }} disabled={busy !== null}>
              <Loader2 size={16} />
              Refresh
            </button>
            <button type="button" className={styles.secondaryButton} onClick={() => { void validatePack(); }} disabled={selectedPack === undefined || busy !== null}>
              <ListChecks size={16} />
              Validate
            </button>
            <button type="button" className={styles.secondaryButton} onClick={() => { void simulatePack(); }} disabled={selectedPack === undefined || busy !== null}>
              <Play size={16} />
              Simulate
            </button>
            <button type="button" className={styles.primaryButton} onClick={() => { void exportPack(); }} disabled={!canExport || busy !== null}>
              <Download size={16} />
              {canExport ? "Export ZIP" : "Export blocked"}
            </button>
          </div>
        </header>

        <div className={styles.statusbar}>
          <Status label="Project" value={selectedProject?.name ?? "No project"} />
          <Status label="Schema" value={pack?.schemaVersion ?? "0.4.0"} />
          <Status label="Campaign" value={selectedPack?.id ?? "none"} />
          <Status label="Version" value={latestVersion === undefined ? "none" : `v${String(latestVersion.version)}`} />
          <Status label="Generated" value={pack?.provenance?.generatedAt ?? "not generated"} />
        </div>

        {error === null ? null : <div className={styles.error}>{error}</div>}
        {busy === null ? null : <div className={styles.busy}>Working: {busy}</div>}

        <section className={styles.content} data-section={activeSection}>
          {activeSection === "dashboard" ? (
            <DashboardSection workspace={workspace} selectedPack={selectedPack} go={go} />
          ) : null}
          {activeSection === "projects" ? (
            <ProjectsSection
              workspace={workspace}
              selectedProject={selectedProject}
              selectedPack={selectedPack}
              projectDraft={projectDraft}
              setProjectDraft={setProjectDraft}
              newProjectName={newProjectName}
              setNewProjectName={setNewProjectName}
              createProject={createProject}
              saveProject={saveProject}
              exportProjectArchive={exportProjectArchive}
              deleteProject={deleteProject}
              openProject={openProject}
              openPack={openPack}
              importSource={importSource}
              setImportSource={setImportSource}
              setImportFile={setImportFile}
              importFilename={importFilename}
              setImportFilename={setImportFilename}
              importMode={importMode}
              setImportMode={setImportMode}
              importPreview={importPreview}
              previewImport={previewImport}
              commitImport={commitImport}
              projectArchiveFilename={projectArchiveFilename}
              setProjectArchiveFile={setProjectArchiveFile}
              setProjectArchiveFilename={setProjectArchiveFilename}
              projectArchivePreview={projectArchivePreview}
              previewProjectArchiveImport={previewProjectArchiveImport}
              commitProjectArchiveImport={commitProjectArchiveImport}
              busy={busy !== null}
            />
          ) : null}
          {activeSection === "workspace" ? (
            <WorkspaceSection
              selectedPack={selectedPack}
              graph={graph}
              selectedNode={selectedNode}
              selectedActivities={selectedActivities}
              onNodeClick={handleNodeClick}
              latestVersion={latestVersion}
              go={go}
            />
          ) : null}
          {activeSection === "generation" ? (
            <GenerationSection
              brief={brief}
              setBrief={setBrief}
              generationSettings={generationSettings}
              setGenerationSettings={setGenerationSettings}
              generatePack={generatePack}
              selectedProject={selectedProject}
              selectedPack={selectedPack}
              latestVersion={latestVersion}
              generationResult={generationResult}
              generationFailure={generationFailure}
              generationTrace={generationTrace}
              loadGenerationTrace={loadGenerationTrace}
              ops={ops}
              runs={workspace?.runs ?? []}
              busy={busy !== null}
              go={go}
            />
          ) : null}
          {activeSection === "graph" ? (
            <GraphSection graph={graph} selectedPack={selectedPack} selectedNode={selectedNode} issues={issues} onNodeClick={handleNodeClick} savePack={savePackBody} busy={busy} />
          ) : null}
          {activeSection === "entities" ? (
            <EntitiesSection
              entities={entities}
              selectedEntity={selectedEntity}
              setSelectedEntityId={setSelectedEntityId}
              manualEntityKind={manualEntityKind}
              setManualEntityKind={setManualEntityKind}
              manualEntityJson={manualEntityJson}
              setManualEntityJson={setManualEntityJson}
              createManualEntity={createManualEntity}
              deleteSelectedEntity={deleteSelectedEntity}
              entityJson={entityJson}
              setEntityJson={setEntityJson}
              saveEntity={saveEntity}
              busy={busy}
            />
          ) : null}
          {activeSection === "versions" ? (
            <VersionsSection versions={sortedVersions} selectedPack={selectedPack} go={go} />
          ) : null}
          {activeSection === "validation" ? (
            <ValidationSection
              report={selectedPack?.validationReport}
              filteredIssues={filteredIssues}
              selectedIssue={selectedIssue}
              issueFilter={issueFilter}
              setIssueFilter={setIssueFilter}
              setSelectedIssueId={setSelectedIssueId}
              setSelectedEntityId={setSelectedEntityId}
              repairPack={repairPack}
              go={go}
            />
          ) : null}
          {activeSection === "simulation" ? (
            <SimulationSection summary={selectedPack?.simulationSummary} simulatePack={simulatePack} />
          ) : null}
          {activeSection === "review" ? (
            <ReviewSection
              selectedPack={selectedPack}
              approvals={workspace?.approvals ?? []}
              gate={workspace?.exportGate ?? []}
              approvePack={approvePack}
              canApprove={canApprove}
            />
          ) : null}
          {activeSection === "export" ? (
            <ExportSection selectedPack={selectedPack} versions={sortedVersions} gate={workspace?.exportGate ?? []} exports={workspace?.exports ?? []} exportPack={exportPack} canExport={canExport} />
          ) : null}
          {activeSection === "ops" ? <OpsSection ops={ops} workspace={workspace} /> : null}
        </section>
      </section>
    </main>
  );
}

function DashboardSection(props: {
  readonly workspace: WorkspaceState | null;
  readonly selectedPack: PackRecord | undefined;
  readonly go: (section: SectionId) => void;
}) {
  const issues = props.selectedPack?.validationReport?.issues ?? [];
  const blockers = issues.filter((issue) => issue.severity === "critical" || issue.severity === "error").length;
  return (
    <Screen title="Pack production dashboard" subtitle="Current authoring health, blocked gates, running jobs, and next actions.">
      <div className={styles.metricsGrid}>
        <MetricTile label="Validation score" value={String(props.selectedPack?.validationReport?.score ?? "pending")} tone={blockers > 0 ? "danger" : "good"} />
        <MetricTile label="Open blockers" value={String(blockers)} tone={blockers > 0 ? "danger" : "good"} />
        <MetricTile label="Simulation runs" value={String(props.selectedPack?.simulationSummary?.runs ?? 0)} tone="neutral" />
        <MetricTile label="Exports" value={String(props.workspace?.exports.length ?? 0)} tone={props.workspace?.exports.length ? "good" : "warning"} />
      </div>
      <div className={styles.twoColumn}>
        <Panel title="Next actions">
          <ActionRow label="Generate or refresh a pack" detail="Use Generation Studio to create a Gemini-backed draft." action="Open generation" onClick={() => { props.go("generation"); }} />
          <ActionRow label="Resolve validation blockers" detail={`${String(blockers)} blocking issues currently affect export.`} action="Open validation" onClick={() => { props.go("validation"); }} />
          <ActionRow label="Review export gate" detail="Approval and ZIP export remain explicit human actions." action="Open export" onClick={() => { props.go("export"); }} />
        </Panel>
        <Panel title="Recent runs">
          <Timeline runs={props.workspace?.runs.slice(0, 5) ?? []} />
        </Panel>
      </div>
    </Screen>
  );
}

function ProjectsSection(props: {
  readonly workspace: WorkspaceState | null;
  readonly selectedProject: ProjectRecord | undefined;
  readonly selectedPack: PackRecord | undefined;
  readonly projectDraft: { readonly name: string; readonly worldBible: string; readonly styleBible: string };
  readonly setProjectDraft: (draft: { readonly name: string; readonly worldBible: string; readonly styleBible: string }) => void;
  readonly newProjectName: string;
  readonly setNewProjectName: (name: string) => void;
  readonly createProject: () => Promise<void>;
  readonly saveProject: () => Promise<void>;
  readonly exportProjectArchive: () => Promise<void>;
  readonly deleteProject: () => Promise<void>;
  readonly openProject: (projectId: string) => Promise<void>;
  readonly openPack: (packId: string, projectId?: string) => Promise<void>;
  readonly importSource: string;
  readonly setImportSource: (source: string) => void;
  readonly setImportFile: (file: File | null) => void;
  readonly importFilename: string;
  readonly setImportFilename: (name: string) => void;
  readonly importMode: "create_new_pack" | "new_version_existing";
  readonly setImportMode: (mode: "create_new_pack" | "new_version_existing") => void;
  readonly importPreview: ImportPreview | null;
  readonly previewImport: () => Promise<void>;
  readonly commitImport: () => Promise<void>;
  readonly projectArchiveFilename: string;
  readonly setProjectArchiveFile: (file: File | null) => void;
  readonly setProjectArchiveFilename: (name: string) => void;
  readonly projectArchivePreview: ProjectArchiveImportPreview | null;
  readonly previewProjectArchiveImport: () => Promise<void>;
  readonly commitProjectArchiveImport: () => Promise<void>;
  readonly busy: boolean;
}) {
  const projectPacks = props.workspace?.packs ?? [];
  const canCommitImport = props.importPreview?.canCommit === true;
  const canCommitProjectArchive = props.projectArchivePreview?.canCommit === true;
  return (
    <Screen title="Projects and campaigns" subtitle="Select the active project, edit its bibles, open campaigns, and import or download editable campaign source.">
      <div className={styles.twoColumnWide}>
        <Panel title="Project list">
          {(props.workspace?.projects ?? []).map((project) => (
            <button
              key={project.id}
              className={project.id === props.selectedProject?.id ? styles.entityActive : styles.entityItem}
              type="button"
              onClick={() => { void props.openProject(project.id); }}
            >
              <span>{project.name}</span>
              <small>{project.id}</small>
            </button>
          ))}
          <div className={styles.inlineForm}>
            <input value={props.newProjectName} onChange={(event) => { props.setNewProjectName(event.target.value); }} aria-label="New project name" />
            <button className={styles.secondaryButton} type="button" onClick={() => { void props.createProject(); }} disabled={props.busy}>
              <Plus size={16} />
              Create project
            </button>
          </div>
        </Panel>
        <Panel title="Project bibles">
          <Field label="Project name" value={props.projectDraft.name} onChange={(name) => { props.setProjectDraft({ ...props.projectDraft, name }); }} />
          <label className={styles.field}>
            <span>World bible</span>
            <textarea rows={6} value={props.projectDraft.worldBible} onChange={(event) => { props.setProjectDraft({ ...props.projectDraft, worldBible: event.target.value }); }} />
          </label>
          <label className={styles.field}>
            <span>Style bible</span>
            <textarea rows={6} value={props.projectDraft.styleBible} onChange={(event) => { props.setProjectDraft({ ...props.projectDraft, styleBible: event.target.value }); }} />
          </label>
          <button className={styles.primaryButton} type="button" onClick={() => { void props.saveProject(); }} disabled={props.busy || props.selectedProject === undefined}>
            <Save size={16} />
            Save project
          </button>
          <div className={styles.buttonRow}>
            <button className={styles.secondaryButton} type="button" onClick={() => { void props.exportProjectArchive(); }} disabled={props.busy || props.selectedProject === undefined}>
              <Archive size={16} />
              Export project archive
            </button>
            <button className={styles.secondaryButton} type="button" onClick={() => { void props.deleteProject(); }} disabled={props.busy || props.selectedProject === undefined}>
              Delete project
            </button>
          </div>
        </Panel>
      </div>
      <div className={styles.twoColumnWide}>
        <Panel title="Campaign list">
          {projectPacks.map((pack) => (
            <div key={pack.id} className={styles.actionRow}>
              <div>
                <strong>{pack.pack.title}</strong>
                <span>{pack.id} / {pack.status} / {String(pack.pack.nodes.length)} nodes / updated {pack.updatedAt}</span>
              </div>
              <div className={styles.compactActions}>
                <a className={styles.downloadLink} href={`${apiBase}/api/packs/${pack.id}/source.json`}>Source JSON</a>
                <button className={styles.secondaryButton} type="button" onClick={() => { void props.openPack(pack.id, pack.projectId); }}>
                  Open
                </button>
              </div>
            </div>
          ))}
          {projectPacks.length === 0 ? <EmptyState text="No campaigns in this project yet. Generate or import one." /> : null}
        </Panel>
        <Panel title="Import project archive">
          <label className={styles.field}>
            <span>Upload project ZIP or JSON</span>
            <input
              type="file"
              accept="application/json,application/zip,.json,.zip"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0] ?? null;
                props.setProjectArchiveFile(file);
                props.setProjectArchiveFilename(file?.name ?? "");
              }}
            />
          </label>
          <div className={styles.buttonRow}>
            <button className={styles.secondaryButton} type="button" onClick={() => { void props.previewProjectArchiveImport(); }} disabled={props.busy || props.projectArchiveFilename === ""}>
              <FileUp size={16} />
              Preview archive
            </button>
            <button className={styles.primaryButton} type="button" onClick={() => { void props.commitProjectArchiveImport(); }} disabled={props.busy || !canCommitProjectArchive}>
              <CheckCircle2 size={16} />
              Commit archive
            </button>
          </div>
          {props.projectArchivePreview === null ? (
            <EmptyState text="Dry-run a project archive to verify hashes, conflicts, resolved ids, and pack validation before saving." />
          ) : (
            <div className={styles.resultCard}>
              <TextBlock title="File" body={props.projectArchiveFilename} />
              <TextBlock title="Incoming / resolved" body={`${props.projectArchivePreview.incomingProjectId} -> ${props.projectArchivePreview.resolvedProjectId}`} />
              <TextBlock title="Manifest" body={props.projectArchivePreview.manifestSummary === undefined ? "No manifest." : `${String(props.projectArchivePreview.manifestSummary.fileCount)} files`} />
              <TextBlock title="Packs" body={props.projectArchivePreview.packs.map(formatProjectArchivePackPreview).join(", ") || "No packs."} />
              <TextBlock title="Conflicts" body={props.projectArchivePreview.conflicts.join(" ") || "No conflicts."} />
              <TextBlock title="Warnings" body={props.projectArchivePreview.warnings.join(" ") || "No warnings."} />
              <TextBlock title="Commit" body={props.projectArchivePreview.canCommit ? "Ready to commit." : props.projectArchivePreview.commitBlockedReason ?? "Commit is blocked."} />
            </div>
          )}
        </Panel>
        <Panel title="Import campaign">
          <div className={styles.segmented}>
            <button type="button" className={props.importMode === "create_new_pack" ? styles.segmentActive : styles.segment} onClick={() => { props.setImportMode("create_new_pack"); }}>
              New campaign
            </button>
            <button type="button" className={props.importMode === "new_version_existing" ? styles.segmentActive : styles.segment} onClick={() => { props.setImportMode("new_version_existing"); }} disabled={props.selectedPack === undefined}>
              New version
            </button>
          </div>
          <label className={styles.field}>
            <span>Upload campaign JSON</span>
            <input
              type="file"
              accept="application/json,application/zip,.json,.zip"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                props.setImportFile(file ?? null);
                if (file === undefined) return;
                props.setImportFilename(file.name);
                if (file.name.toLowerCase().endsWith(".json")) {
                  void file.text().then(props.setImportSource);
                } else {
                  props.setImportSource("");
                }
              }}
            />
          </label>
          <label className={styles.field}>
            <span>Campaign source JSON</span>
            <textarea rows={7} value={props.importSource} onChange={(event) => { props.setImportSource(event.target.value); }} placeholder="Paste content_pack.json here or upload a JSON file." />
          </label>
          <div className={styles.buttonRow}>
            <button className={styles.secondaryButton} type="button" onClick={() => { void props.previewImport(); }} disabled={props.busy || props.selectedProject === undefined || (props.importSource.trim() === "" && props.importFilename === "")}>
              <FileUp size={16} />
              Preview import
            </button>
            <button className={styles.primaryButton} type="button" onClick={() => { void props.commitImport(); }} disabled={props.busy || !canCommitImport}>
              <CheckCircle2 size={16} />
              Commit import
            </button>
          </div>
          {props.importPreview === null ? (
            <EmptyState text="Dry-run an upload to see validation, conflicts, resolved campaign id, and version behavior before saving." />
          ) : (
            <div className={styles.resultCard}>
              <TextBlock title="File" body={props.importFilename || "pasted JSON"} />
              <TextBlock title="Kind" body={props.importPreview.fileKind} />
              <TextBlock title="Manifest" body={props.importPreview.manifestSummary === undefined ? "No ZIP manifest." : `${String(props.importPreview.manifestSummary.fileCount)} files: ${props.importPreview.manifestSummary.paths.join(", ")}`} />
              <TextBlock title="Incoming / resolved" body={`${props.importPreview.incomingPackId} -> ${props.importPreview.resolvedPackId}`} />
              <TextBlock title="Validation" body={`${props.importPreview.validationReport.status} / ${String(props.importPreview.validationReport.score)}`} />
              <TextBlock title="Diff" body={formatChangeSummary(props.importPreview.diffSummary)} />
              <TextBlock title="Conflicts" body={props.importPreview.conflicts.join(" ") || "No blocking conflicts."} />
              <TextBlock title="Warnings" body={props.importPreview.warnings.join(" ") || "No warnings."} />
              <TextBlock title="Commit" body={props.importPreview.canCommit ? "Ready to commit." : props.importPreview.commitBlockedReason ?? "Commit is blocked."} />
              {props.importPreview.dryRun ? null : (
                <div className={styles.buttonRow}>
                  <button className={styles.secondaryButton} type="button" onClick={() => { void props.openPack(props.importPreview?.resolvedPackId ?? ""); }}>Open Workspace</button>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </Screen>
  );
}

function WorkspaceSection(props: {
  readonly selectedPack: PackRecord | undefined;
  readonly graph: { readonly nodes: Node[]; readonly edges: Edge[] };
  readonly selectedNode: PackNode | undefined;
  readonly selectedActivities: readonly ActivityEntity[];
  readonly onNodeClick: NodeMouseHandler;
  readonly latestVersion: PackVersionRecord | undefined;
  readonly go: (section: SectionId) => void;
}) {
  return (
    <Screen title="Graph-first authoring surface" subtitle="The live pack graph, content tree, issue overlay, and selected entity inspector.">
      <div className={styles.workspaceGrid}>
        <Panel title="Content tree">
          {props.selectedPack === undefined ? (
            <EmptyState text="Generate a pack to populate the tree." />
          ) : (
            <>
              <TextBlock title="Nodes" body={String(props.selectedPack.pack.nodes.length)} />
              <TextBlock title="Activities" body={String(props.selectedPack.pack.activities.length)} />
              <TextBlock title="Clues / claims / finales" body={`${String(props.selectedPack.pack.clues.length)} / ${String(props.selectedPack.pack.claims.length)} / ${String(props.selectedPack.pack.finalOutcomes.length)}`} />
              <TextBlock title="Pack/version" body={`${props.selectedPack.id} / ${props.latestVersion === undefined ? "no version" : `v${String(props.latestVersion.version)}`}`} />
              <TextBlock title="Provider" body={provenanceLabel(props.selectedPack.pack)} />
              <button className={styles.secondaryButton} type="button" onClick={() => { props.go("entities"); }}>
                <SquarePen size={16} />
                Edit entities
              </button>
              <button className={styles.secondaryButton} type="button" onClick={() => { props.go("versions"); }}>
                <ListChecks size={16} />
                View versions
              </button>
            </>
          )}
        </Panel>
        <div className={styles.graphFrame}>
          <GraphCanvas graph={props.graph} onNodeClick={props.onNodeClick} />
        </div>
        <Panel title="Inspector">
          <NodeInspector node={props.selectedNode} activities={props.selectedActivities} />
        </Panel>
      </div>
    </Screen>
  );
}

function GenerationSection(props: {
  readonly brief: Brief;
  readonly setBrief: (brief: Brief) => void;
  readonly generationSettings: GenerationSettings;
  readonly setGenerationSettings: (settings: GenerationSettings) => void;
  readonly generatePack: (mode?: "new" | "regenerate") => Promise<void>;
  readonly selectedProject: ProjectRecord | undefined;
  readonly selectedPack: PackRecord | undefined;
  readonly latestVersion: PackVersionRecord | undefined;
  readonly generationResult: GenerationResponse | null;
  readonly generationFailure: GenerationFailureResponse | null;
  readonly generationTrace: GenerationTrace | null;
  readonly loadGenerationTrace: (runId: string) => Promise<void>;
  readonly ops: OpsState | null;
  readonly runs: readonly RunRecord[];
  readonly busy: boolean;
  readonly go: (section: SectionId) => void;
}) {
  return (
    <Screen title="Generation studio" subtitle="Generate a new pack, regenerate the current pack, and inspect the exact result before moving on.">
      <div className={styles.twoColumn}>
        <Panel title="Brief builder">
          <TextBlock title="Active project" body={props.selectedProject?.name ?? "No project selected"} />
          <TextBlock title="Generation context" body={props.selectedPack === undefined ? "New campaign will be created." : `Regeneration target: ${props.selectedPack.id}`} />
          <Field label="Title" value={props.brief.title} onChange={(title) => { props.setBrief({ ...props.brief, title }); }} />
          <label className={styles.field}>
            <span>Premise</span>
            <textarea value={props.brief.premise} rows={7} onChange={(event) => { props.setBrief({ ...props.brief, premise: event.target.value }); }} />
          </label>
          <Field label="Tone" value={props.brief.tone} onChange={(tone) => { props.setBrief({ ...props.brief, tone }); }} />
          <div className={styles.formGrid}>
            <NumberField label="Level" value={props.brief.playerLevel} onChange={(playerLevel) => { props.setBrief({ ...props.brief, playerLevel }); }} />
            <NumberField label="Minutes" value={props.brief.targetRunMinutes} onChange={(targetRunMinutes) => { props.setBrief({ ...props.brief, targetRunMinutes }); }} />
          </div>
          <div className={styles.formGrid}>
            <NumberField label="Target nodes" value={props.generationSettings.targetNodeCount} onChange={(targetNodeCount) => { props.setGenerationSettings({ ...props.generationSettings, targetNodeCount }); }} />
            <NumberField label="Target activities" value={props.generationSettings.targetActivityCount} onChange={(targetActivityCount) => { props.setGenerationSettings({ ...props.generationSettings, targetActivityCount }); }} />
            <NumberField label="Target clues" value={props.generationSettings.targetClueCount} onChange={(targetClueCount) => { props.setGenerationSettings({ ...props.generationSettings, targetClueCount }); }} />
            <NumberField label="Target finales" value={props.generationSettings.targetFinaleCount} onChange={(targetFinaleCount) => { props.setGenerationSettings({ ...props.generationSettings, targetFinaleCount }); }} />
          </div>
          <label className={styles.field}>
            <span>Must include</span>
            <textarea rows={3} value={props.generationSettings.mustInclude} onChange={(event) => { props.setGenerationSettings({ ...props.generationSettings, mustInclude: event.target.value }); }} />
          </label>
          <label className={styles.field}>
            <span>Avoid</span>
            <textarea rows={3} value={props.generationSettings.avoid} onChange={(event) => { props.setGenerationSettings({ ...props.generationSettings, avoid: event.target.value }); }} />
          </label>
          <label className={styles.field}>
            <span>Design notes</span>
            <textarea rows={4} value={props.generationSettings.designNotes} onChange={(event) => { props.setGenerationSettings({ ...props.generationSettings, designNotes: event.target.value }); }} />
          </label>
          <div className={styles.buttonRow}>
            <button className={styles.primaryButton} type="button" onClick={() => { void props.generatePack("new"); }} disabled={props.busy}>
              <Rocket size={16} />
              Generate new draft
            </button>
            <button className={styles.secondaryButton} type="button" onClick={() => { void props.generatePack("regenerate"); }} disabled={props.busy || props.selectedPack === undefined}>
              <WandSparkles size={16} />
              Regenerate current
            </button>
          </div>
        </Panel>
        <Panel title="Generation result">
          <TextBlock title="Provider state" body={`queue ${props.ops?.queueMode ?? "unknown"} / storage ${props.ops?.storage.status ?? "unknown"}`} />
          <TextBlock title="Current pack" body={props.selectedPack === undefined ? "No selected pack yet." : `${props.selectedPack.id} / ${props.latestVersion === undefined ? "no version" : `v${String(props.latestVersion.version)}`} / ${props.selectedPack.pack.provenance?.provider ?? "unknown"}`} />
          {props.generationFailure === null ? null : (
            <GenerationFailureCard
              failure={props.generationFailure}
              loadGenerationTrace={props.loadGenerationTrace}
            />
          )}
          {props.generationResult === null ? (
            <EmptyState text="Run generation to see pack id, version, provider, duration, and change summary here." />
          ) : (
            <GenerationResultCard result={props.generationResult} go={props.go} loadGenerationTrace={props.loadGenerationTrace} />
          )}
          {props.generationTrace === null ? null : <GenerationTracePanel trace={props.generationTrace} />}
        </Panel>
      </div>
      <div className={styles.singlePanel}>
        <Panel title="Workflow timeline">
          <Timeline runs={props.runs.filter((run) => run.type === "generation").slice(0, 6)} />
        </Panel>
      </div>
    </Screen>
  );
}

function GenerationResultCard(props: {
  readonly result: GenerationResponse;
  readonly go: (section: SectionId) => void;
  readonly loadGenerationTrace: (runId: string) => Promise<void>;
}) {
  const result = props.result;
  return (
    <div className={styles.resultCard}>
      <div className={styles.resultHeader}>
        <StatusBadge tone={result.changedSummary.changed ? "good" : "warning"}>
          {result.createdNewPack ? "new pack" : "new version"}
        </StatusBadge>
        <strong>Generated v{String(result.version.version)}</strong>
      </div>
      <TextBlock title="Pack id" body={result.pack.id} />
      <TextBlock title="Provider" body={`${result.provider} - ${result.workflowVersion}`} />
      <TextBlock title="Duration" body={`${String(Math.round(result.durationMs / 100) / 10)}s`} />
      <TextBlock title="Change summary" body={formatChangeSummary(result.changedSummary)} />
      <TextBlock title="Generation workflow" body={`${result.generationMode} / ${String(result.stageSummaries.length)} stage checkpoint(s)`} />
      <TextBlock
        title="Applied settings"
        body={`${String(result.appliedSettings.targetNodeCount)} nodes / ${String(result.appliedSettings.targetActivityCount)} activities / ${String(result.appliedSettings.targetClueCount)} clues / ${String(result.appliedSettings.targetFinaleCount)} finales`}
      />
      <TextBlock title="Settings warnings" body={result.settingsWarnings.join(" ") || "Provider satisfied requested counts."} />
      <TextBlock title="Generation attempts" body={`${String(result.attemptCount)} attempt(s). ${result.repairApplied ? `Repair applied: ${result.repairSummary.join(" ")}` : "No repair needed."}`} />
      <TextBlock title="Trace" body={result.traceAvailable ? `${result.traceId ?? result.run.id} available` : "No trace recorded."} />
      <StageSummaryList stages={result.stageSummaries} />
      <AttemptSummaryList attempts={result.attemptSummaries} />
      <div className={styles.resultMetrics}>
        {Object.entries(result.changedSummary.counts).map(([key, value]) => (
          <MetricTile key={key} label={key} value={String(value)} tone="neutral" />
        ))}
      </div>
      <div className={styles.buttonRow}>
        <button className={styles.secondaryButton} type="button" onClick={() => { props.go("workspace"); }}>Workspace</button>
        <button className={styles.secondaryButton} type="button" onClick={() => { props.go("graph"); }}>Graph</button>
        <button className={styles.secondaryButton} type="button" onClick={() => { props.go("versions"); }}>Versions</button>
        <button className={styles.secondaryButton} type="button" onClick={() => { props.go("validation"); }}>Validation</button>
        <button className={styles.secondaryButton} type="button" onClick={() => { void props.loadGenerationTrace(result.run.id); }} disabled={!result.traceAvailable}>View generation trace</button>
      </div>
    </div>
  );
}

function GenerationFailureCard(props: {
  readonly failure: GenerationFailureResponse;
  readonly loadGenerationTrace: (runId: string) => Promise<void>;
}) {
  const attempts = props.failure.attemptSummaries ?? [];
  const stages = props.failure.stageSummaries ?? [];
  const issues = props.failure.validationIssues ?? [];
  const canLoadTrace = props.failure.traceAvailable === true && typeof props.failure.runId === "string";
  const traceRunId = canLoadTrace ? props.failure.runId : undefined;
  return (
    <div className={styles.failureCard}>
      <div className={styles.resultHeader}>
        <StatusBadge tone="danger">generation failed</StatusBadge>
        <strong>No pack was saved</strong>
      </div>
      <TextBlock title="Reason" body={props.failure.error} />
      <TextBlock title="Provider / attempts" body={`${props.failure.provider ?? "unknown"} / ${String(props.failure.attemptCount ?? attempts.length)} attempt(s) / ${props.failure.failureKind ?? "unknown"}`} />
      <TextBlock title="Failure stage" body={props.failure.finalFailureStage ?? "unknown"} />
      <TextBlock title="Trace" body={props.failure.traceAvailable === true ? props.failure.traceId ?? props.failure.runId ?? "available" : "No trace recorded."} />
      <StageSummaryList stages={stages} />
      <AttemptSummaryList attempts={attempts} />
      {issues.length === 0 ? null : (
        <div className={styles.structuredList}>
          {issues.slice(0, 6).map((issue) => (
            <CompactRow key={`${issue.code}-${issue.entityId ?? issue.message}`} title={issue.code} meta={issue.message} badge={issue.entityId ?? issue.severity} />
          ))}
        </div>
      )}
      <div className={styles.buttonRow}>
        <button
          className={styles.secondaryButton}
          type="button"
          disabled={!canLoadTrace}
          onClick={() => {
            if (traceRunId !== undefined) {
              void props.loadGenerationTrace(traceRunId);
            }
          }}
        >
          View generation trace
        </button>
        {traceRunId === undefined ? null : (
          <a className={styles.secondaryButton} href={`/api/runs/${traceRunId}/generation-trace.json`}>
            Download trace JSON
          </a>
        )}
      </div>
    </div>
  );
}

function StageSummaryList(props: { readonly stages: readonly GenerationStageSummary[] }) {
  if (props.stages.length === 0) return null;
  return (
    <div className={styles.structuredList}>
      {props.stages.map((stage, index) => (
        <CompactRow
          key={`${stage.stage}-${String(stage.attemptCount)}-${stage.checkpointId ?? String(index)}`}
          title={`Stage ${stage.stage}: ${stage.status}`}
          meta={[stage.message, stage.issueCodes.slice(0, 4).join(", "), stage.checkpointId].filter(Boolean).join(" ")}
          badge={stage.repairApplied ? "repair" : `${String(stage.attemptCount)} try`}
        />
      ))}
    </div>
  );
}

function AttemptSummaryList(props: { readonly attempts: readonly GenerationAttemptSummary[] }) {
  if (props.attempts.length === 0) return null;
  return (
    <div className={styles.structuredList}>
      {props.attempts.map((attempt) => (
        <CompactRow
          key={attempt.attempt}
          title={`Attempt ${String(attempt.attempt)}: ${attempt.status}`}
          meta={[attempt.message, attempt.failureStage, attempt.issueCodes.slice(0, 4).join(", "), attempt.repairSummary.slice(0, 2).join(" ")].filter(Boolean).join(" ")}
          badge={attempt.failureKind ?? (attempt.repairApplied ? "repair" : "ok")}
        />
      ))}
    </div>
  );
}

function GenerationTracePanel(props: { readonly trace: GenerationTrace }) {
  const latestAttempt = props.trace.attempts.at(-1);
  return (
    <div className={styles.tracePanel}>
      <div className={styles.resultHeader}>
        <StatusBadge tone={props.trace.finalFailureStage === undefined ? "good" : "warning"}>trace</StatusBadge>
        <strong>{props.trace.runId}</strong>
      </div>
      <TextBlock title="Provider / model" body={`${props.trace.provider} / ${props.trace.model}`} />
      <TextBlock title="Prompt / schema" body={`${props.trace.promptTemplateVersion} / ${props.trace.schemaVersion}`} />
      <TextBlock title="Context hashes" body={`settings ${props.trace.settingsHash.slice(0, 12)} / project ${props.trace.projectContextHash.slice(0, 12)}`} />
      <TextBlock title="Final blocker" body={props.trace.finalMessage ?? latestAttempt?.message ?? "Trace recorded without a final blocker."} />
      <div className={styles.structuredList}>
        {props.trace.attempts.map((attempt) => (
          <div key={attempt.attempt} className={styles.traceAttempt}>
            <CompactRow
              title={`Attempt ${String(attempt.attempt)}${attempt.stage === undefined ? "" : ` / ${attempt.stage}`}`}
              meta={`${attempt.failureStage ?? "no failure stage"} / stage try ${String(attempt.stageAttempt ?? attempt.attempt)} / parse ${attempt.parseStatus ?? "n/a"} / schema ${attempt.schemaStatus ?? "n/a"} / validation ${attempt.validationStatus ?? "n/a"} / repair ${attempt.repairStatus ?? "n/a"} / persist ${attempt.persistenceStatus ?? "n/a"}`}
              badge={attempt.failureKind ?? attempt.providerStatus?.toString() ?? "ok"}
            />
            <TextBlock title="Latency / size" body={`${String(attempt.latencyMs ?? 0)}ms / prompt ${String(attempt.promptBytes ?? 0)}b / response ${String(attempt.responseBytes ?? 0)}b`} />
            <TextBlock title="Checkpoint" body={attempt.checkpointId ?? "not captured"} />
            <TextBlock title="Input / prompt hash" body={`${attempt.inputHash ?? "not captured"} / ${attempt.promptHash ?? "not captured"}`} />
            <TextBlock title="Output / response hash" body={`${attempt.outputHash ?? "not captured"} / ${attempt.responseHash ?? "not captured"}`} />
            {attempt.issues.length === 0 ? null : (
              <div className={styles.structuredList}>
                {attempt.issues.slice(0, 5).map((issue) => (
                  <CompactRow
                    key={`${String(attempt.attempt)}-${issue.code}-${issue.entityId ?? issue.message}`}
                    title={issue.code}
                    meta={issue.message}
                    badge={issue.entityId ?? issue.severity ?? "issue"}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className={styles.buttonRow}>
        <a className={styles.secondaryButton} href={`/api/runs/${props.trace.runId}/generation-trace.json`}>
          Download trace JSON
        </a>
      </div>
    </div>
  );
}

function GraphSection(props: {
  readonly graph: { readonly nodes: Node[]; readonly edges: Edge[] };
  readonly selectedPack: PackRecord | undefined;
  readonly selectedNode: PackNode | undefined;
  readonly issues: readonly ValidationIssue[];
  readonly onNodeClick: NodeMouseHandler;
  readonly savePack: (pack: ContentPack) => Promise<void>;
  readonly busy: string | null;
}) {
  const pack = props.selectedPack?.pack;
  const [edgeDrafts, setEdgeDrafts] = useState<Array<{ from: string; to: string; condition: string }>>([]);
  const edgeKey = pack === undefined ? "empty" : `${pack.packId}:${JSON.stringify(pack.edges)}`;

  useEffect(() => {
    setEdgeDrafts((pack?.edges ?? []).map((edge) => ({ from: edge.from, to: edge.to, condition: edge.condition ?? "" })));
  }, [edgeKey, pack?.edges]);

  const nodeIds = pack?.nodes.map((node) => node.id) ?? [];
  const canSaveEdges = pack !== undefined && edgeDrafts.every((edge) => edge.from.length > 0 && edge.to.length > 0);
  const updateEdge = (index: number, next: { from: string; to: string; condition: string }) => {
    setEdgeDrafts(edgeDrafts.map((edge, itemIndex) => (itemIndex === index ? next : edge)));
  };
  const saveEdges = async () => {
    if (pack === undefined) return;
    await props.savePack({
      ...pack,
      edges: edgeDrafts.map((edge) => ({
        from: edge.from,
        to: edge.to,
        ...(edge.condition.trim().length === 0 ? {} : { condition: edge.condition.trim() })
      }))
    });
  };

  return (
    <Screen title="Interactive adventure topology" subtitle="Node statuses, issue badges, edge labels, minimap, filters, and selected node context.">
      <div className={styles.graphPage}>
        <div className={styles.graphFrameLarge}>
          <GraphCanvas graph={props.graph} onNodeClick={props.onNodeClick} minimap />
        </div>
        <Panel title="Graph filters">
          <div className={styles.searchBox}>
            <Search size={15} />
            <input aria-label="Search graph" placeholder="Search nodes" />
          </div>
          <NodeInspector node={props.selectedNode} activities={[]} />
          <TextBlock title="Issue overlay" body={`${String(props.issues.length)} validation issues mapped to graph entities.`} />
        </Panel>
        <Panel title="Graph edges">
          {pack === undefined ? (
            <EmptyState text="Select or generate a campaign before editing graph edges." />
          ) : (
            <>
              <div className={styles.structuredList}>
                {edgeDrafts.map((edge, index) => (
                  <div key={`${edge.from}-${edge.to}-${String(index)}`} className={styles.structuredItem}>
                    <div className={styles.formGrid}>
                      <SelectField label="From node" value={edge.from} options={nodeIds} onChange={(from) => { updateEdge(index, { ...edge, from }); }} />
                      <SelectField label="To node" value={edge.to} options={nodeIds} onChange={(to) => { updateEdge(index, { ...edge, to }); }} />
                    </div>
                    <Field label="Condition" value={edge.condition} onChange={(condition) => { updateEdge(index, { ...edge, condition }); }} />
                    <button className={styles.secondaryButton} type="button" onClick={() => { setEdgeDrafts(edgeDrafts.filter((_, itemIndex) => itemIndex !== index)); }} disabled={props.busy !== null}>
                      Remove edge
                    </button>
                  </div>
                ))}
              </div>
              <div className={styles.buttonRow}>
                <button className={styles.secondaryButton} type="button" onClick={() => { setEdgeDrafts([...edgeDrafts, { from: nodeIds[0] ?? "", to: nodeIds[1] ?? nodeIds[0] ?? "", condition: "path" }]); }} disabled={props.busy !== null || nodeIds.length === 0}>
                  <Plus size={16} />
                  Add edge
                </button>
                <button className={styles.primaryButton} type="button" onClick={() => { void saveEdges(); }} disabled={props.busy !== null || !canSaveEdges}>
                  <Save size={16} />
                  Save edges
                </button>
              </div>
            </>
          )}
        </Panel>
      </div>
    </Screen>
  );
}

function EntitiesSection(props: {
  readonly entities: readonly EntityView[];
  readonly selectedEntity: EntityView | undefined;
  readonly setSelectedEntityId: (id: string) => void;
  readonly manualEntityKind: EntityView["kind"];
  readonly setManualEntityKind: (kind: EntityView["kind"]) => void;
  readonly manualEntityJson: string;
  readonly setManualEntityJson: (json: string) => void;
  readonly createManualEntity: () => Promise<void>;
  readonly deleteSelectedEntity: () => Promise<void>;
  readonly entityJson: string;
  readonly setEntityJson: (json: string) => void;
  readonly saveEntity: () => Promise<void>;
  readonly busy: string | null;
}) {
  const body = entityBodyRecord(props.entityJson, props.selectedEntity?.body);
  const jsonError = getJsonParseError(props.entityJson);
  const manualJsonError = getJsonParseError(props.manualEntityJson);
  const setField = (key: string, value: unknown) => {
    props.setEntityJson(JSON.stringify({ ...body, [key]: value }, null, 2));
  };
  return (
    <Screen title="Structured editor and JSON view" subtitle="Entity list, structured metadata, and canonical JSON save path.">
      <div className={styles.entityGrid}>
        <Panel title="Entities">
          {props.entities.map((entity) => (
            <button
              key={`${entity.kind}-${entity.id}`}
              className={props.selectedEntity?.id === entity.id ? styles.entityActive : styles.entityItem}
              type="button"
              onClick={() => { props.setSelectedEntityId(entity.id); }}
            >
              <span>{entity.title}</span>
              <small>{entity.kind}</small>
            </button>
          ))}
        </Panel>
        <Panel title="Structured form">
          <TextBlock title="Entity" body={props.selectedEntity?.title ?? "No entity selected"} />
          <TextBlock title="Kind" body={props.selectedEntity?.kind ?? "none"} />
          {props.selectedEntity === undefined ? (
            <EmptyState text="Select an entity to edit structured fields." />
          ) : (
            <StructuredEntityFields kind={props.selectedEntity.kind} body={body} entities={props.entities} setField={setField} />
          )}
          <TextBlock title="Save behavior" body="Saving replaces the entity in the real pack, creates a version, and resets validation, approval, and export state." />
        </Panel>
        <Panel title="JSON preview">
          <TextBlock title="Advanced source" body="Canonical entity JSON with parse validation. Structured controls above cover the normal authoring flow." />
          <textarea className={styles.jsonEditor} value={props.entityJson} onChange={(event) => { props.setEntityJson(event.target.value); }} />
          {jsonError === null ? null : <div className={styles.error}>JSON parse error: {jsonError}</div>}
          <button className={styles.primaryButton} type="button" onClick={() => { void props.saveEntity(); }} disabled={props.busy !== null || props.selectedEntity === undefined || jsonError !== null}>
            <CheckCircle2 size={16} />
            Save entity
          </button>
          <button className={styles.secondaryButton} type="button" onClick={() => { void props.deleteSelectedEntity(); }} disabled={props.busy !== null || props.selectedEntity === undefined}>
            Delete entity
          </button>
        </Panel>
        <Panel title="Create entity">
          <SelectField
            label="Kind"
            value={props.manualEntityKind}
            options={["node", "edge", "activity", "clue", "claim", "finale", "prop", "recap", "story_badge"]}
            onChange={(kind) => {
              const nextKind = kind as EntityView["kind"];
              props.setManualEntityKind(nextKind);
              props.setManualEntityJson(JSON.stringify(defaultEntityDraft(nextKind, props.entities), null, 2));
            }}
          />
          <textarea className={styles.jsonEditor} value={props.manualEntityJson} onChange={(event) => { props.setManualEntityJson(event.target.value); }} placeholder="Choose a kind to generate a draft, then edit JSON before creating." />
          {manualJsonError === null ? null : <div className={styles.error}>JSON parse error: {manualJsonError}</div>}
          <button className={styles.primaryButton} type="button" onClick={() => { void props.createManualEntity(); }} disabled={props.busy !== null || props.manualEntityJson.trim() === "" || manualJsonError !== null}>
            <Plus size={16} />
            Create entity
          </button>
        </Panel>
      </div>
    </Screen>
  );
}

function VersionsSection(props: {
  readonly versions: readonly PackVersionRecord[];
  readonly selectedPack: PackRecord | undefined;
  readonly go: (section: SectionId) => void;
}) {
  const latest = props.versions[0];
  const previous = props.versions[1];
  const summary = latest === undefined ? undefined : summarizeVersions(previous?.pack, latest.pack);
  return (
    <Screen title="Versions and generation diff" subtitle="Every generated, repaired, or manually edited pack version with a compact content diff.">
      <div className={styles.twoColumnWide}>
        <Panel title="Version history">
          {props.versions.map((version) => (
            <CompactRow
              key={version.id}
              title={`v${String(version.version)} - ${version.reason}`}
              meta={`${version.pack.provenance?.provider ?? "unknown"} / ${version.createdAt} / ${version.packId}`}
              badge={version.pack.provenance?.provider ?? "unknown"}
            />
          ))}
          {props.versions.length === 0 ? <EmptyState text="No versions recorded yet." /> : null}
        </Panel>
        <Panel title="Latest diff">
          {latest === undefined || summary === undefined ? (
            <EmptyState text="Generate or edit a pack to create version history." />
          ) : (
            <>
              <TextBlock title="Selected pack" body={props.selectedPack?.id ?? latest.packId} />
              <TextBlock title="Compared to" body={previous === undefined ? "No previous version." : `v${String(previous.version)} / ${previous.packId}`} />
              <TextBlock title="Summary" body={formatChangeSummary(summary)} />
              <div className={styles.resultMetrics}>
                {Object.entries(summary.counts).map(([key, value]) => (
                  <MetricTile key={key} label={key} value={String(value)} tone={summary.deltas[key as keyof ChangeSummary["deltas"]] === 0 ? "neutral" : "warning"} />
                ))}
              </div>
              <TextBlock title="Added/renamed nodes" body={[...summary.addedNodeTitles, ...summary.renamedNodeTitles].join(", ") || "No node title changes."} />
              <TextBlock title="Removed nodes" body={summary.removedNodeTitles.join(", ") || "No removed node titles."} />
              <div className={styles.buttonRow}>
                <button className={styles.secondaryButton} type="button" onClick={() => { props.go("workspace"); }}>Workspace</button>
                <button className={styles.secondaryButton} type="button" onClick={() => { props.go("graph"); }}>Graph</button>
              </div>
            </>
          )}
        </Panel>
      </div>
    </Screen>
  );
}

function ValidationSection(props: {
  readonly report: ValidationReport | undefined;
  readonly filteredIssues: readonly ValidationIssue[];
  readonly selectedIssue: ValidationIssue | undefined;
  readonly issueFilter: "all" | "critical" | "error" | "warning" | "info";
  readonly setIssueFilter: (filter: "all" | "critical" | "error" | "warning" | "info") => void;
  readonly setSelectedIssueId: (id: string) => void;
  readonly setSelectedEntityId: (id: string) => void;
  readonly repairPack: () => Promise<void>;
  readonly go: (section: SectionId) => void;
}) {
  return (
    <Screen title="Validation center" subtitle="Rule results, severity filters, affected entities, and suggested fixes.">
      <div className={styles.twoColumnWide}>
        <Panel title="Issue list">
          <div className={styles.segmented}>
            {(["all", "critical", "error", "warning", "info"] as const).map((filter) => (
              <button key={filter} type="button" className={props.issueFilter === filter ? styles.segmentActive : styles.segment} onClick={() => { props.setIssueFilter(filter); }}>
                {filter}
              </button>
            ))}
          </div>
          {props.filteredIssues.map((issue) => (
            <button
              key={`${issue.code}-${issue.entityId ?? issue.message}`}
              className={styles.issueRow}
              type="button"
              onClick={() => {
                props.setSelectedIssueId(issue.entityId ?? issue.code);
                if (issue.entityId !== undefined) props.setSelectedEntityId(issue.entityId);
              }}
            >
              <StatusBadge tone={issue.severity === "critical" || issue.severity === "error" ? "danger" : issue.severity === "warning" ? "warning" : "neutral"}>{issue.severity}</StatusBadge>
              <span>{issue.code}</span>
              <small>{issue.entityId ?? "pack"}</small>
            </button>
          ))}
          {props.report === undefined ? <EmptyState text="Run validation to see rule results." /> : null}
          {props.report?.issues.length === 0 ? <EmptyState text="No validation issues." /> : null}
        </Panel>
        <Panel title="Issue detail">
          <TextBlock title="Status" body={props.report?.status ?? "pending"} />
          <TextBlock title="Score" body={String(props.report?.score ?? "pending")} />
          <TextBlock title="Message" body={props.selectedIssue?.message ?? "Select an issue."} />
          <TextBlock title="Suggested fix" body={props.selectedIssue?.suggestion ?? "No fix needed yet."} />
          <button className={styles.secondaryButton} type="button" onClick={() => { void props.repairPack(); }} disabled={props.report === undefined || props.report.issues.length === 0}>
            <WandSparkles size={16} />
            Apply repair
          </button>
          <button className={styles.secondaryButton} type="button" onClick={() => { props.go("entities"); }}>
            <SquarePen size={16} />
            Open affected entity
          </button>
        </Panel>
      </div>
    </Screen>
  );
}

function SimulationSection(props: {
  readonly summary: SimulationSummary | undefined;
  readonly simulatePack: () => Promise<void>;
}) {
  return (
    <Screen title="Simulation lab" subtitle="Run config, bot policy, graph coverage, finale distribution, and event trace.">
      <div className={styles.twoColumn}>
        <Panel title="Run config">
          <TextBlock title="Policy" body="Deterministic coverage policy: reachable graph traversal, finale reach, and average threat." />
          <TextBlock title="Run count" body={String(props.summary?.runs ?? 50)} />
          <button className={styles.primaryButton} type="button" onClick={() => { void props.simulatePack(); }}>
            <Play size={16} />
            Run 50 simulations
          </button>
        </Panel>
        <Panel title="Coverage and finales">
          <MetricTile label="Completion" value={`${String(Math.round((props.summary?.completionRate ?? 0) * 100))}%`} tone={(props.summary?.completionRate ?? 0) >= 1 ? "good" : "warning"} />
          <MetricTile label="Visited nodes" value={String(props.summary?.visitedNodeIds.length ?? 0)} tone="neutral" />
          <MetricTile label="Finales reached" value={String(props.summary?.reachedFinalOutcomeIds.length ?? 0)} tone="neutral" />
          <MetricTile label="Path coverage" value={`${String(Math.round((props.summary?.pathCoverage ?? 0) * 100))}%`} tone="neutral" />
          <MetricTile label="Average threat" value={String(props.summary?.averageThreat ?? 0)} tone="warning" />
          {(props.summary?.finaleDistribution ?? []).map((item) => (
            <CompactRow key={item.outcomeId} title={item.outcomeId} meta={`${String(item.count)} runs / ${String(Math.round(item.percentage * 100))}%`} badge="finale" />
          ))}
          {(props.summary?.eventTrace ?? []).slice(0, 5).map((event) => (
            <CompactRow key={`${String(event.run)}-${String(event.step)}-${event.nodeId}`} title={event.nodeId} meta={event.event} badge={`step ${String(event.step)}`} />
          ))}
        </Panel>
      </div>
    </Screen>
  );
}

function ReviewSection(props: {
  readonly selectedPack: PackRecord | undefined;
  readonly approvals: readonly ApprovalRecord[];
  readonly gate: readonly GateRow[];
  readonly approvePack: () => Promise<void>;
  readonly canApprove: boolean;
}) {
  return (
    <Screen title="Review and approval" subtitle="Diff summary, comments, approval checklist, and unresolved warnings.">
      <div className={styles.twoColumn}>
        <Panel title="Approval checklist">
          <GateChecklist rows={props.gate} />
          <button className={styles.primaryButton} type="button" onClick={() => { void props.approvePack(); }} disabled={!props.canApprove}>
            <ClipboardCheck size={16} />
            Approve pack
          </button>
        </Panel>
        <Panel title="Approval history">
          {props.approvals.map((approval) => (
            <CompactRow key={approval.id} title={approval.comment} meta={approval.approvedAt} badge="approved" />
          ))}
          {props.approvals.length === 0 ? <EmptyState text="No approval recorded yet." /> : null}
          <TextBlock title="Current status" body={props.selectedPack?.approvedAt ?? "Awaiting human approval."} />
        </Panel>
      </div>
    </Screen>
  );
}

function ExportSection(props: {
  readonly selectedPack: PackRecord | undefined;
  readonly versions: readonly PackVersionRecord[];
  readonly gate: readonly GateRow[];
  readonly exports: readonly ExportSummary[];
  readonly exportPack: () => Promise<void>;
  readonly canExport: boolean;
}) {
  const latest = props.exports[0];
  return (
    <Screen title="Export center" subtitle="Gate status, manifest preview, ZIP contents, hash metadata, artifact history, and download.">
      <div className={styles.twoColumnWide}>
        <Panel title="Export gate">
          <GateChecklist rows={props.gate} />
          <button className={styles.primaryButton} type="button" onClick={() => { void props.exportPack(); }} disabled={!props.canExport}>
            <Download size={16} />
            {props.canExport ? "Create ZIP export" : "Export blocked"}
          </button>
          {props.selectedPack === undefined ? null : (
            <div className={styles.buttonRow}>
              <a className={styles.downloadLink} href={`${apiBase}/api/packs/${props.selectedPack.id}/source.json`}>
                Download editable campaign JSON
              </a>
              {props.versions[0] === undefined ? null : (
                <a className={styles.downloadLink} href={`${apiBase}/api/packs/${props.selectedPack.id}/versions/${String(props.versions[0].version)}/source.json`}>
                  Download v{String(props.versions[0].version)} JSON
                </a>
              )}
            </div>
          )}
        </Panel>
        <Panel title="Manifest and artifacts">
          {latest === undefined ? (
            <EmptyState text="No export artifact yet." />
          ) : (
            <>
              <TextBlock title="Artifact" body={latest.filename} />
              <TextBlock title="Size" body={`${String(latest.size)} bytes`} />
              {latest.manifest.files.map((file) => (
                <CompactRow key={file.path} title={file.path} meta={`${String(file.bytes)} bytes - ${file.sha256.slice(0, 12)}`} badge="hashed" />
              ))}
              <a className={styles.downloadLink} href={`${apiBase}${latest.downloadUrl}`}>
                Download {latest.filename}
              </a>
            </>
          )}
        </Panel>
      </div>
    </Screen>
  );
}

function OpsSection(props: { readonly ops: OpsState | null; readonly workspace: WorkspaceState | null }) {
  return (
    <Screen title="Jobs, queues, prompts, health, and audit" subtitle="Real service health, local queue boundary, stale runs, storage state, recent runs, and audit trail.">
      <div className={styles.twoColumn}>
        <Panel title="Service health">
          <TextBlock title="Database" body={props.ops?.database.status ?? "unknown"} />
          <TextBlock title="Queue mode" body={props.ops?.queueMode ?? "inline-local"} />
          <TextBlock title="Storage" body={`${props.ops?.storage.status ?? "unknown"} / ${props.ops?.storage.bucket ?? "frontier-forge"}`} />
          {(props.ops?.queues ?? []).map((queue) => (
            <CompactRow key={queue.name} title={queue.name} meta={`queued ${String(queue.queued)} / running ${String(queue.running)} / failed ${String(queue.failed)}`} badge={queue.status} />
          ))}
          <TextBlock title="Prompt registry" body={props.ops?.prompts?.registryVersion ?? "not configured"} />
          {(props.ops?.prompts?.workflowNodes ?? []).slice(0, 5).map((node) => (
            <CompactRow key={node.key} title={node.key} meta={node.purpose} badge={node.promptKey} />
          ))}
        </Panel>
        <Panel title="Stale runs">
          {(props.ops?.staleRuns ?? []).map((run) => (
            <CompactRow key={run.id} title={`${run.type} ${run.id}`} meta={run.staleReason ?? run.detail} badge="stale" />
          ))}
          {(props.ops?.staleRuns ?? []).length === 0 ? <EmptyState text="No stale queued or running jobs." /> : null}
          <Timeline runs={(props.ops?.recentRuns ?? props.workspace?.runs ?? []).slice(0, 8)} />
        </Panel>
        <Panel title="Audit log">
          {(props.ops?.recentAuditEvents ?? props.workspace?.auditEvents ?? []).map((event) => (
            <CompactRow key={event.id} title={event.summary} meta={`${event.type} - ${event.createdAt}`} badge={event.entityId ?? "system"} />
          ))}
        </Panel>
      </div>
    </Screen>
  );
}

function GraphCanvas(props: {
  readonly graph: { readonly nodes: Node[]; readonly edges: Edge[] };
  readonly onNodeClick: NodeMouseHandler;
  readonly minimap?: boolean;
}) {
  if (props.graph.nodes.length === 0) {
    return <EmptyState text="Generate a pack to render the graph." />;
  }
  return (
    <ReactFlow
      nodes={props.graph.nodes}
      edges={props.graph.edges}
      fitView
      onNodeClick={props.onNodeClick}
      nodesDraggable={false}
      nodesConnectable={false}
    >
      <Background />
      <Controls />
      {props.minimap ? <MiniMap pannable zoomable /> : null}
    </ReactFlow>
  );
}

function StructuredEntityFields(props: {
  readonly kind: EntityView["kind"];
  readonly body: Record<string, unknown>;
  readonly entities: readonly EntityView[];
  readonly setField: (key: string, value: unknown) => void;
}) {
  const get = (key: string) => stringValue(props.body[key]);
  const getList = (key: string) => listValue(props.body[key]).join(", ");
  const options = activityOptionsValue(props.body.options);
  const transitions = stateTransitionsValue(props.body.stateTransitions);
  const entityIds = props.entities.map((entity) => entity.id);
  const nodeIds = props.entities.filter((entity) => entity.kind === "node").map((entity) => entity.id);
  const setOption = (index: number, option: ActivityOption) => {
    props.setField("options", options.map((item, itemIndex) => (itemIndex === index ? option : item)));
  };
  const removeOption = (index: number) => {
    props.setField("options", options.filter((_, itemIndex) => itemIndex !== index));
  };
  const addOption = () => {
    props.setField("options", [
      ...options,
      {
        id: nextEntityId("option", options.map((option) => option.id)),
        label: "New option",
        approach: "technical",
        check: "DC 12",
        successEffects: [{ type: "advanceTime", value: 0, text: "Progress without extra cost." }],
        failureEffects: [{ type: "advanceTime", value: 1, text: "Time pressure increases." }]
      }
    ]);
  };
  const setTransition = (index: number, transition: PropStateTransition) => {
    props.setField("stateTransitions", transitions.map((item, itemIndex) => (itemIndex === index ? transition : item)));
  };
  return (
    <div className={styles.structuredFields}>
      <ReadonlyField label="Id" value={get("id")} />
      {["node", "activity", "clue", "claim", "finale", "prop", "story_badge"].includes(props.kind) ? (
        <Field label="Title" value={get("title")} onChange={(title) => { props.setField("title", title); }} />
      ) : null}
      {props.kind === "edge" ? (
        <>
          <SelectField label="From node" value={get("from")} options={nodeIds} onChange={(from) => { props.setField("from", from); }} />
          <SelectField label="To node" value={get("to")} options={nodeIds} onChange={(to) => { props.setField("to", to); }} />
          <Field label="Condition" value={get("condition")} onChange={(condition) => { props.setField("condition", condition); }} />
        </>
      ) : null}
      {props.kind === "node" ? (
        <>
          <SelectField label="Kind" value={get("kind")} options={["start", "investigation", "conflict", "finale"]} onChange={(kind) => { props.setField("kind", kind); }} />
          <TextareaField label="Description" value={get("description")} rows={6} onChange={(description) => { props.setField("description", description); }} />
        </>
      ) : null}
      {props.kind === "activity" ? (
        <>
          <SelectField label="Node id" value={get("nodeId")} options={nodeIds} onChange={(nodeId) => { props.setField("nodeId", nodeId); }} />
          <SelectField label="Type" value={get("type")} options={["investigation", "social", "conflict", "travel", "finale"]} onChange={(type) => { props.setField("type", type); }} />
          <TextareaField label="Stake" value={get("stake")} rows={3} onChange={(stake) => { props.setField("stake", stake); }} />
          <Field label="Actor" value={get("actor")} onChange={(actor) => { props.setField("actor", actor); }} />
          <Field label="Environment prop ids" value={getList("environmentPropIds")} onChange={(value) => { props.setField("environmentPropIds", splitList(value)); }} />
          <StructuredActivityOptions
            options={options}
            entityIds={entityIds}
            setOption={setOption}
            removeOption={removeOption}
            addOption={addOption}
          />
        </>
      ) : null}
      {props.kind === "clue" ? (
        <>
          <TextareaField label="Reveals" value={get("reveals")} rows={5} onChange={(reveals) => { props.setField("reveals", reveals); }} />
          <Field label="Supports claim ids" value={getList("supportsClaimIds")} onChange={(value) => { props.setField("supportsClaimIds", splitList(value)); }} />
        </>
      ) : null}
      {props.kind === "claim" ? (
        <>
          <TextareaField label="Statement" value={get("statement")} rows={5} onChange={(statement) => { props.setField("statement", statement); }} />
          <Field label="Source clue ids" value={getList("sourceClueIds")} onChange={(value) => { props.setField("sourceClueIds", splitList(value)); }} />
        </>
      ) : null}
      {props.kind === "finale" ? (
        <>
          <SelectField label="Consequence" value={get("consequenceLevel")} options={["best", "mixed", "costly"]} onChange={(consequenceLevel) => { props.setField("consequenceLevel", consequenceLevel); }} />
          <Field label="Required claim ids" value={getList("requiredClaimIds")} onChange={(value) => { props.setField("requiredClaimIds", splitList(value)); }} />
          <Field label="Recap atom ids" value={getList("recapAtomIds")} onChange={(value) => { props.setField("recapAtomIds", splitList(value)); }} />
          <TextareaField label="Summary" value={get("summary")} rows={5} onChange={(summary) => { props.setField("summary", summary); }} />
        </>
      ) : null}
      {props.kind === "prop" ? (
        <>
          <SelectField label="Node id" value={get("nodeId")} options={nodeIds} onChange={(nodeId) => { props.setField("nodeId", nodeId); }} />
          <SelectField label="Kind" value={get("kind")} options={["cover", "throwable", "breakable", "hazard", "mechanism", "high_ground", "darkness", "ritual_object", "resource_cache", "npc_objective", "escape_route", "unstable_structure"]} onChange={(kind) => { props.setField("kind", kind); }} />
          <div className={styles.structuredList}>
            {transitions.map((transition, index) => (
              <div key={`${transition.from}-${transition.to}-${String(index)}`} className={styles.structuredItem}>
                <div className={styles.formGrid}>
                  <Field label="From" value={transition.from} onChange={(from) => { setTransition(index, { ...transition, from }); }} />
                  <Field label="To" value={transition.to} onChange={(to) => { setTransition(index, { ...transition, to }); }} />
                </div>
                <Field label="Trigger" value={transition.trigger} onChange={(trigger) => { setTransition(index, { ...transition, trigger }); }} />
                <TextareaField label="Effect" value={transition.effect} rows={2} onChange={(effect) => { setTransition(index, { ...transition, effect }); }} />
                <button className={styles.secondaryButton} type="button" onClick={() => { props.setField("stateTransitions", transitions.filter((_, itemIndex) => itemIndex !== index)); }}>
                  Remove transition
                </button>
              </div>
            ))}
            <button className={styles.secondaryButton} type="button" onClick={() => { props.setField("stateTransitions", [...transitions, { from: "idle", to: "changed", trigger: "player action", effect: "Changes the tactical state." }]); }}>
              <Plus size={16} />
              Add transition
            </button>
          </div>
        </>
      ) : null}
      {props.kind === "recap" ? (
        <>
          <Field label="Trigger" value={get("trigger")} onChange={(trigger) => { props.setField("trigger", trigger); }} />
          <TextareaField label="Text" value={get("text")} rows={5} onChange={(text) => { props.setField("text", text); }} />
        </>
      ) : null}
      {props.kind === "story_badge" ? (
        <TextareaField label="Unlock condition" value={get("unlockCondition")} rows={3} onChange={(unlockCondition) => { props.setField("unlockCondition", unlockCondition); }} />
      ) : null}
    </div>
  );
}

function StructuredActivityOptions(props: {
  readonly options: readonly ActivityOption[];
  readonly entityIds: readonly string[];
  readonly setOption: (index: number, option: ActivityOption) => void;
  readonly removeOption: (index: number) => void;
  readonly addOption: () => void;
}) {
  return (
    <div className={styles.structuredList}>
      {props.options.map((option, index) => (
        <div key={option.id} className={styles.structuredItem}>
          <ReadonlyField label="Option id" value={option.id} />
          <Field label="Label" value={option.label} onChange={(label) => { props.setOption(index, { ...option, label }); }} />
          <div className={styles.formGrid}>
            <SelectField label="Approach" value={option.approach} options={["force", "social", "stealth", "technical", "exploration"]} onChange={(approach) => { props.setOption(index, { ...option, approach }); }} />
            <Field label="Check" value={option.check ?? ""} onChange={(check) => { props.setOption(index, { ...option, ...(check.trim().length === 0 ? { check: undefined } : { check }) }); }} />
          </div>
          <EffectList
            label="Success effects"
            effects={option.successEffects}
            entityIds={props.entityIds}
            setEffects={(successEffects) => { props.setOption(index, { ...option, successEffects }); }}
          />
          <EffectList
            label="Failure effects"
            effects={option.failureEffects}
            entityIds={props.entityIds}
            setEffects={(failureEffects) => { props.setOption(index, { ...option, failureEffects }); }}
          />
          <button className={styles.secondaryButton} type="button" onClick={() => { props.removeOption(index); }} disabled={props.options.length <= 1}>
            Remove option
          </button>
        </div>
      ))}
      <button className={styles.secondaryButton} type="button" onClick={props.addOption}>
        <Plus size={16} />
        Add option
      </button>
    </div>
  );
}

function EffectList(props: {
  readonly label: string;
  readonly effects: readonly ActivityEffect[];
  readonly entityIds: readonly string[];
  readonly setEffects: (effects: ActivityEffect[]) => void;
}) {
  const setEffect = (index: number, effect: ActivityEffect) => {
    props.setEffects(props.effects.map((item, itemIndex) => (itemIndex === index ? effect : item)));
  };
  return (
    <div className={styles.effectGroup}>
      <strong>{props.label}</strong>
      {props.effects.map((effect, index) => (
        <div key={`${effect.type}-${String(index)}`} className={styles.effectRow}>
          <SelectField
            label="Type"
            value={effect.type}
            options={["threat", "unlockNode", "unlockClue", "addClaim", "recap", "finaleModifier", "costlyProgress", "advanceTime", "enemyMoves"]}
            onChange={(type) => { setEffect(index, { ...effect, type }); }}
          />
          <SelectField
            label="Target"
            value={effect.targetId ?? ""}
            options={["", ...props.entityIds]}
            onChange={(targetId) => { setEffect(index, { ...effect, ...(targetId.length === 0 ? { targetId: undefined } : { targetId }) }); }}
          />
          <NumberField label="Value" value={effect.value ?? 0} onChange={(value) => { setEffect(index, { ...effect, value }); }} />
          <TextareaField label="Text" value={effect.text ?? ""} rows={2} onChange={(text) => { setEffect(index, { ...effect, ...(text.trim().length === 0 ? { text: undefined } : { text }) }); }} />
          <button className={styles.secondaryButton} type="button" onClick={() => { props.setEffects(props.effects.filter((_, itemIndex) => itemIndex !== index)); }} disabled={props.effects.length <= 1}>
            Remove effect
          </button>
        </div>
      ))}
      <button className={styles.secondaryButton} type="button" onClick={() => { props.setEffects([...props.effects, { type: "advanceTime", value: 1, text: "Time pressure changes." }]); }}>
        <Plus size={16} />
        Add effect
      </button>
    </div>
  );
}

function NodeInspector(props: {
  readonly node: PackNode | undefined;
  readonly activities: readonly ActivityEntity[];
}) {
  if (props.node === undefined) {
    return <EmptyState text="Select a node." />;
  }
  return (
    <>
      <TextBlock title={props.node.kind} body={props.node.title} />
      <p className={styles.bodyText}>{props.node.description}</p>
      {props.activities.map((activity) => (
        <CompactRow key={activity.id} title={activity.title} meta={activity.stake} badge={activity.type} />
      ))}
    </>
  );
}

function Timeline(props: { readonly runs: readonly RunRecord[] }) {
  if (props.runs.length === 0) {
    return <EmptyState text="No runs recorded yet." />;
  }
  return (
    <div className={styles.timeline}>
      {props.runs.map((run) => (
        <div key={run.id} className={styles.timelineItem}>
          <StatusBadge tone={run.stale ? "danger" : run.status === "succeeded" ? "good" : run.status === "failed" ? "danger" : "warning"}>{run.stale ? "stale" : run.status}</StatusBadge>
          <strong>{run.type}</strong>
          <span>{run.detail}</span>
          <small>{run.packId ?? "no pack"} / {run.finishedAt ?? run.createdAt}</small>
          {run.error === undefined ? null : <small>{run.error}</small>}
        </div>
      ))}
    </div>
  );
}

function GateChecklist(props: { readonly rows: readonly GateRow[] }) {
  if (props.rows.length === 0) {
    return <EmptyState text="Gate rows appear after a pack exists." />;
  }
  return (
    <div className={styles.gateList}>
      {props.rows.map((row) => (
        <div key={row.id} className={styles.gateRow}>
          <StatusBadge tone={row.status === "pass" ? "good" : row.status === "blocked" ? "danger" : row.status === "warning" ? "warning" : "neutral"}>{row.status}</StatusBadge>
          <div>
            <strong>{row.label}</strong>
            <span>{row.detail}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Screen(props: { readonly title: string; readonly subtitle: string; readonly children: ReactNode }) {
  return (
    <>
      <div className={styles.screenHeader}>
        <h2>{props.title}</h2>
        <p>{props.subtitle}</p>
      </div>
      {props.children}
    </>
  );
}

function Panel(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className={styles.panel}>
      <h3>{props.title}</h3>
      {props.children}
    </section>
  );
}

function MetricTile(props: { readonly label: string; readonly value: string; readonly tone: "good" | "warning" | "danger" | "neutral" }) {
  return (
    <div className={`${styles.metricTile ?? ""} ${toneClass(props.tone)}`}>
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

function Status(props: { readonly label: string; readonly value: string }) {
  return (
    <div className={styles.statusItem}>
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

function StatusBadge(props: { readonly tone: "good" | "warning" | "danger" | "neutral"; readonly children: ReactNode }) {
  return <span className={`${styles.badge ?? ""} ${toneClass(props.tone)}`}>{props.children}</span>;
}

function toneClass(tone: "good" | "warning" | "danger" | "neutral"): string {
  if (tone === "good") return styles.good ?? "";
  if (tone === "warning") return styles.warning ?? "";
  if (tone === "danger") return styles.danger ?? "";
  return styles.neutral ?? "";
}

function TextBlock(props: { readonly title: string; readonly body: string }) {
  return (
    <div className={styles.textBlock}>
      <span>{props.title}</span>
      <p>{props.body}</p>
    </div>
  );
}

function CompactRow(props: { readonly title: string; readonly meta: string; readonly badge: string }) {
  return (
    <div className={styles.compactRow}>
      <div>
        <strong>{props.title}</strong>
        <span>{props.meta}</span>
      </div>
      <small>{props.badge}</small>
    </div>
  );
}

function ActionRow(props: { readonly label: string; readonly detail: string; readonly action: string; readonly onClick: () => void }) {
  return (
    <div className={styles.actionRow}>
      <div>
        <strong>{props.label}</strong>
        <span>{props.detail}</span>
      </div>
      <button type="button" className={styles.secondaryButton} onClick={props.onClick}>
        {props.action}
      </button>
    </div>
  );
}

function EmptyState(props: { readonly text: string }) {
  return <p className={styles.empty}>{props.text}</p>;
}

function Field(props: { readonly label: string; readonly value: string; readonly onChange: (value: string) => void }) {
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <input value={props.value} onChange={(event) => { props.onChange(event.target.value); }} />
    </label>
  );
}

function ReadonlyField(props: { readonly label: string; readonly value: string }) {
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <input value={props.value} readOnly />
    </label>
  );
}

function TextareaField(props: { readonly label: string; readonly value: string; readonly rows: number; readonly onChange: (value: string) => void }) {
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <textarea rows={props.rows} value={props.value} onChange={(event) => { props.onChange(event.target.value); }} />
    </label>
  );
}

function SelectField(props: { readonly label: string; readonly value: string; readonly options: readonly string[]; readonly onChange: (value: string) => void }) {
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <select value={props.value} onChange={(event) => { props.onChange(event.target.value); }}>
        {props.options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function NumberField(props: { readonly label: string; readonly value: number; readonly onChange: (value: number) => void }) {
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <input type="number" value={props.value} onChange={(event) => { props.onChange(Number(event.target.value)); }} />
    </label>
  );
}

function entityBodyRecord(json: string, fallback: unknown): Record<string, unknown> {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Keep structured controls usable while the advanced JSON panel has a parse error.
  }
  if (fallback !== null && typeof fallback === "object" && !Array.isArray(fallback)) {
    return fallback as Record<string, unknown>;
  }
  return {};
}

function getJsonParseError(json: string): string | null {
  try {
    JSON.parse(json);
    return null;
  } catch (caught) {
    return caught instanceof Error ? caught.message : "Invalid JSON";
  }
}

function stringValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function listValue(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function splitList(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function objectList(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => item !== null && typeof item === "object" && !Array.isArray(item))
    : [];
}

function activityOptionsValue(value: unknown): ActivityOption[] {
  return objectList(value).map((option, index) => ({
    id: stringValue(option.id) || `option_${String(index + 1)}`,
    label: stringValue(option.label) || "Untitled option",
    approach: stringValue(option.approach) || "technical",
    check: stringValue(option.check) || undefined,
    successEffects: activityEffectsValue(option.successEffects),
    failureEffects: activityEffectsValue(option.failureEffects)
  }));
}

function activityEffectsValue(value: unknown): ActivityEffect[] {
  const effects = objectList(value).map((effect) => ({
    type: stringValue(effect.type) || "advanceTime",
    targetId: stringValue(effect.targetId) || undefined,
    value: typeof effect.value === "number" ? effect.value : undefined,
    text: stringValue(effect.text) || undefined
  }));
  return effects.length > 0 ? effects : [{ type: "advanceTime", value: 1, text: "Time pressure changes." }];
}

function stateTransitionsValue(value: unknown): PropStateTransition[] {
  return objectList(value).map((transition) => ({
    from: stringValue(transition.from) || "idle",
    to: stringValue(transition.to) || "changed",
    trigger: stringValue(transition.trigger) || "player action",
    effect: stringValue(transition.effect) || "Changes the tactical state."
  }));
}

function nextEntityId(prefix: string, existingIds: readonly string[]): string {
  const taken = new Set(existingIds);
  for (let index = existingIds.length + 1; index < existingIds.length + 100; index += 1) {
    const candidate = `${prefix}_${String(index)}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${prefix}_${String(Date.now())}`;
}

function buildEntityViews(pack: ContentPack | undefined): EntityView[] {
  if (pack === undefined) return [];
  return [
    ...pack.nodes.map((node) => ({ kind: "node" as const, id: node.id, title: node.title, body: node })),
    ...pack.edges.map((edge) => ({ kind: "edge" as const, id: `${edge.from}->${edge.to}`, title: `${edge.from} -> ${edge.to}`, body: edge })),
    ...pack.activities.map((activity) => ({ kind: "activity" as const, id: activity.id, title: activity.title, body: activity })),
    ...pack.clues.map((clue) => ({ kind: "clue" as const, id: clue.id, title: clue.title, body: clue })),
    ...pack.claims.map((claim) => ({ kind: "claim" as const, id: claim.id, title: claim.title, body: claim })),
    ...pack.finalOutcomes.map((finale) => ({ kind: "finale" as const, id: finale.id, title: finale.title, body: finale })),
    ...pack.environmentProps.map((prop) => ({ kind: "prop" as const, id: prop.id, title: prop.title, body: prop })),
    ...pack.recapAtoms.map((recap) => ({ kind: "recap" as const, id: recap.id, title: recap.id, body: recap })),
    ...(pack.storyBadges ?? []).map((badge) => ({ kind: "story_badge" as const, id: badge.id, title: badge.title, body: badge }))
  ];
}

function defaultEntityDraft(kind: EntityView["kind"], entities: readonly EntityView[]): unknown {
  const nodeIds = entities.filter((entity) => entity.kind === "node").map((entity) => entity.id);
  const firstNodeId = nodeIds[0] ?? "start";
  const secondNodeId = nodeIds[1] ?? firstNodeId;
  const id = nextEntityId(kind === "story_badge" ? "badge" : kind, entities.map((entity) => entity.id));
  switch (kind) {
    case "node":
      return { id, title: "Manual node", kind: "investigation", description: "A hand-authored playable beat." };
    case "edge":
      return { from: firstNodeId, to: secondNodeId, condition: "manual path" };
    case "activity":
      return {
        id,
        nodeId: firstNodeId,
        type: "investigation",
        title: "Manual activity",
        stake: "What changes if the heroes act here.",
        actor: "Local witness",
        environmentPropIds: [],
        options: [{
          id: "option_manual",
          label: "Investigate carefully",
          approach: "technical",
          check: "DC 12",
          successEffects: [{ type: "advanceTime", value: 0, text: "The group gains useful ground." }],
          failureEffects: [{ type: "advanceTime", value: 1, text: "The situation worsens but play advances." }]
        }]
      };
    case "clue":
      return { id, title: "Manual clue", reveals: "A concrete fact the players can use.", supportsClaimIds: [] };
    case "claim":
      return { id, title: "Manual claim", statement: "A conclusion players can prove.", sourceClueIds: [] };
    case "finale":
      return { id, title: "Manual finale", requiredClaimIds: [], consequenceLevel: "mixed", recapAtomIds: [], summary: "A manually authored resolution." };
    case "prop":
      return { id, nodeId: firstNodeId, kind: "mechanism", title: "Manual prop", stateTransitions: [{ from: "idle", to: "changed", trigger: "player action", effect: "Changes the tactical situation." }] };
    case "recap":
      return { id, trigger: "manual event", text: "A chronicle atom for a manually authored moment." };
    case "story_badge":
      return { id, title: "Manual badge", unlockCondition: "Unlocked by a manual story choice." };
  }
}

function formatProjectArchivePackPreview(pack: ProjectArchiveImportPreview["packs"][number]): string {
  const incoming = pack.incomingPackId ?? pack.id ?? "unknown";
  const resolved = pack.resolvedPackId ?? pack.id ?? "unknown";
  return `${incoming} -> ${resolved}`;
}

function collectChangedNodeIds(
  latest: ContentPack | undefined,
  previous: ContentPack | undefined
): ReadonlySet<string> {
  if (latest === undefined || previous === undefined) return new Set();
  const previousById = new Map(previous.nodes.map((node) => [node.id, node]));
  return new Set(
    latest.nodes
      .filter((node) => {
        const old = previousById.get(node.id);
        return old === undefined || old.title !== node.title || old.description !== node.description || old.kind !== node.kind;
      })
      .map((node) => node.id)
  );
}

function summarizeVersions(previous: ContentPack | undefined, next: ContentPack): ChangeSummary {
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
    summary: changed ? "Latest version differs from previous version." : "Latest version matches previous version.",
    counts,
    deltas,
    addedNodeTitles,
    removedNodeTitles,
    renamedNodeTitles
  };
}

function formatChangeSummary(summary: ChangeSummary): string {
  const deltaText = Object.entries(summary.deltas)
    .filter(([, delta]) => delta !== 0)
    .map(([key, delta]) => `${key} ${delta > 0 ? "+" : ""}${String(delta)}`)
    .join(", ");
  const nodeText = [...summary.addedNodeTitles, ...summary.renamedNodeTitles]
    .slice(0, 4)
    .join(", ");
  return [
    summary.summary,
    deltaText.length > 0 ? deltaText : "Counts unchanged.",
    nodeText.length > 0 ? `Node changes: ${nodeText}.` : "No node title changes."
  ].join(" ");
}

function provenanceLabel(pack: ContentPack): string {
  return pack.provenance === undefined
    ? "unknown provider"
    : `${pack.provenance.provider} - ${pack.provenance.workflowVersion}`;
}

function buildGraph(
  pack: ContentPack | undefined,
  issues: readonly ValidationIssue[],
  selectedNodeId: string | undefined,
  issueEntityId: string | undefined,
  changedNodeIds: ReadonlySet<string>
): { readonly nodes: Node[]; readonly edges: Edge[] } {
  if (pack === undefined) return { nodes: [], edges: [] };
  const issueCounts = new Map<string, number>();
  for (const issue of issues) {
    if (issue.entityId !== undefined) {
      issueCounts.set(issue.entityId, (issueCounts.get(issue.entityId) ?? 0) + 1);
    }
  }
  return {
    nodes: pack.nodes.map((node, index) => {
      const issueCount = issueCounts.get(node.id) ?? pack.activities.filter((activity) => activity.nodeId === node.id && issueCounts.has(activity.id)).length;
      const selected = selectedNodeId === node.id || issueEntityId === node.id;
      const changed = changedNodeIds.has(node.id);
      return {
        id: node.id,
        position: {
          x: (index % 4) * 250,
          y: Math.floor(index / 4) * 170
        },
        data: {
          label: `${node.title}${issueCount > 0 ? ` (${String(issueCount)})` : ""}`
        },
        type: "default",
        style: {
          border: selected ? "2px solid #2457d6" : issueCount > 0 ? "2px solid #c2410c" : changed ? "2px dashed #0f766e" : "1px solid #8aa0b8",
          borderRadius: 6,
          color: "#162033",
          fontSize: 12,
          width: 180,
          background: changed ? "#ecfdf5" : node.kind === "finale" ? "#f2f7ff" : "#ffffff"
        }
      };
    }),
    edges: pack.edges.map((edge) => ({
      id: `${edge.from}-${edge.to}`,
      source: edge.from,
      target: edge.to,
      label: edge.condition ?? "path",
      animated: true
    }))
  };
}

async function getJson<ResponseBody extends object>(path: string): Promise<ResponseBody> {
  return requestJson<ResponseBody>(path, { cache: "no-store" });
}

async function postJson<ResponseBody extends object>(path: string, body: unknown): Promise<ResponseBody> {
  return requestJson<ResponseBody>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function postForm<ResponseBody extends object>(path: string, body: FormData): Promise<ResponseBody> {
  return requestJson<ResponseBody>(path, {
    method: "POST",
    body
  });
}

async function patchJson<ResponseBody extends object>(path: string, body: unknown): Promise<ResponseBody> {
  return requestJson<ResponseBody>(path, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function deleteJson<ResponseBody extends object>(path: string, body: unknown): Promise<ResponseBody> {
  return requestJson<ResponseBody>(path, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function requestJson<ResponseBody extends object>(path: string, init: RequestInit): Promise<ResponseBody> {
  const url = `${apiBase}${path}`;
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (caught) {
    const detail = caught instanceof Error ? ` ${caught.message}` : "";
    throw new Error(
      `Cannot reach API at ${url}. Check that the API dev server is running and CORS allows this editor origin.${detail}`
    );
  }
  return readJsonResponse<ResponseBody>(response, url);
}

async function readJsonResponse<ResponseBody extends object>(response: Response, url: string): Promise<ResponseBody> {
  const text = await response.text();
  let payload: unknown = {};
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new Error(`API returned invalid JSON from ${url} with status ${String(response.status)}.`);
    }
  }
  if (!response.ok) {
    throw new ApiRequestError(
      isApiErrorPayload(payload)
        ? payload.error
        : `Request to ${url} failed with status ${String(response.status)}`,
      response.status,
      payload
    );
  }
  return payload as ResponseBody;
}

class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly payload: unknown
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

function isApiErrorPayload(payload: unknown): payload is { error: string } {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  );
}

function isGenerationFailurePayload(payload: unknown): payload is GenerationFailureResponse {
  return (
    isApiErrorPayload(payload) &&
    ("attemptSummaries" in payload || "failureKind" in payload || "attemptCount" in payload)
  );
}

function setUrlSection(section: SectionId) {
  window.history.replaceState(null, "", `/?section=${section}`);
}

function isSection(value: string | null): value is SectionId {
  return sections.some((section) => section.id === value);
}
