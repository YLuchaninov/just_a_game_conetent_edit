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
  GitBranch,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Network,
  Play,
  Rocket,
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
};

type ExportSummary = {
  id: string;
  packId: string;
  filename: string;
  contentType: string;
  size: number;
  storageKey: string;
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
  selectedPack?: PackRecord;
  runs: RunRecord[];
  exports: ExportSummary[];
  approvals: ApprovalRecord[];
  auditEvents: AuditEvent[];
  exportGate: GateRow[];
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
  recentAuditEvents: AuditEvent[];
};

type EntityView = {
  kind: "node" | "activity" | "clue" | "claim" | "finale" | "prop" | "recap";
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

export default function HomePage() {
  const [activeSection, setActiveSection] = useState<SectionId>("dashboard");
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [ops, setOps] = useState<OpsState | null>(null);
  const [brief, setBrief] = useState<Brief>(defaultBrief);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [entityJson, setEntityJson] = useState("");
  const [issueFilter, setIssueFilter] = useState<"all" | "critical" | "error" | "warning" | "info">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedPack = workspace?.selectedPack;
  const pack = selectedPack?.pack;
  const entities = useMemo(() => buildEntityViews(pack), [pack]);
  const selectedEntity =
    entities.find((entity) => entity.id === selectedEntityId) ?? entities[0];
  const selectedNode =
    pack?.nodes.find((node) => node.id === selectedNodeId) ?? pack?.nodes[0];
  const selectedActivities =
    pack?.activities.filter((activity) => activity.nodeId === selectedNode?.id) ?? [];
  const issues = selectedPack?.validationReport?.issues ?? [];
  const filteredIssues =
    issueFilter === "all"
      ? issues
      : issues.filter((issue) => issue.severity === issueFilter);
  const selectedIssue =
    filteredIssues.find((issue) => issue.entityId === selectedIssueId || issue.code === selectedIssueId) ??
    filteredIssues[0];
  const graph = useMemo(
    () => buildGraph(pack, issues, selectedNode?.id, selectedIssue?.entityId),
    [issues, pack, selectedIssue?.entityId, selectedNode?.id]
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

  async function refresh() {
    await run("refresh", async () => {
      const [nextWorkspace, nextOps] = await Promise.all([
        getJson<WorkspaceState>("/api/workspace"),
        getJson<OpsState>("/api/ops")
      ]);
      setWorkspace(nextWorkspace);
      setOps(nextOps);
      const firstNodeId = nextWorkspace.selectedPack?.pack.nodes[0]?.id;
      if (selectedNodeId === null && firstNodeId !== undefined) {
        setSelectedNodeId(firstNodeId);
      }
    });
  }

  async function generatePack() {
    await run("generate", async () => {
      await postJson("/api/packs/generate", brief);
      await refresh();
      setActiveSection("workspace");
      setUrlSection("workspace");
    });
  }

  async function validatePack() {
    if (selectedPack === undefined) return;
    await run("validate", async () => {
      await postJson(`/api/packs/${selectedPack.id}/validate`, {});
      await refresh();
      setActiveSection("validation");
      setUrlSection("validation");
    });
  }

  async function repairPack() {
    if (selectedPack === undefined) return;
    await run("repair", async () => {
      await postJson(`/api/packs/${selectedPack.id}/repair`, {});
      await refresh();
      setActiveSection("validation");
      setUrlSection("validation");
    });
  }

  async function simulatePack() {
    if (selectedPack === undefined) return;
    await run("simulate", async () => {
      await postJson(`/api/packs/${selectedPack.id}/simulate`, { runs: 50 });
      await refresh();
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
      await refresh();
      setActiveSection("review");
      setUrlSection("review");
    });
  }

  async function exportPack() {
    if (selectedPack === undefined) return;
    await run("export", async () => {
      await postJson(`/api/packs/${selectedPack.id}/export`, {});
      await refresh();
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
      await refresh();
    });
  }

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed");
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
  const canApprove =
    selectedPack === undefined ? false : selectedPack.validationReport?.status === "pass";
  const canExport =
    selectedPack === undefined ? false : canApprove && selectedPack.approvedAt !== undefined;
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
            <h1>{selectedPack?.pack.title ?? "No pack generated yet"}</h1>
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
          <Status label="Project" value={workspace?.projects[0]?.name ?? "Local project"} />
          <Status label="Schema" value={pack?.schemaVersion ?? "0.4.0"} />
          <Status label="Runs" value={String(workspace?.runs.length ?? 0)} />
          <Status label="Exports" value={String(workspace?.exports.length ?? 0)} />
          <Status label="Queue" value={ops?.queueMode ?? "inline-local"} />
        </div>

        {error === null ? null : <div className={styles.error}>{error}</div>}
        {busy === null ? null : <div className={styles.busy}>Working: {busy}</div>}

        <section className={styles.content} data-section={activeSection}>
          {activeSection === "dashboard" ? (
            <DashboardSection workspace={workspace} selectedPack={selectedPack} go={go} />
          ) : null}
          {activeSection === "projects" ? <ProjectsSection workspace={workspace} /> : null}
          {activeSection === "workspace" ? (
            <WorkspaceSection
              selectedPack={selectedPack}
              graph={graph}
              selectedNode={selectedNode}
              selectedActivities={selectedActivities}
              onNodeClick={handleNodeClick}
              go={go}
            />
          ) : null}
          {activeSection === "generation" ? (
            <GenerationSection brief={brief} setBrief={setBrief} generatePack={generatePack} runs={workspace?.runs ?? []} />
          ) : null}
          {activeSection === "graph" ? (
            <GraphSection graph={graph} selectedNode={selectedNode} issues={issues} onNodeClick={handleNodeClick} />
          ) : null}
          {activeSection === "entities" ? (
            <EntitiesSection
              entities={entities}
              selectedEntity={selectedEntity}
              setSelectedEntityId={setSelectedEntityId}
              entityJson={entityJson}
              setEntityJson={setEntityJson}
              saveEntity={saveEntity}
              busy={busy}
            />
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
            <ExportSection gate={workspace?.exportGate ?? []} exports={workspace?.exports ?? []} exportPack={exportPack} canExport={canExport} />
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

function ProjectsSection(props: { readonly workspace: WorkspaceState | null }) {
  const project = props.workspace?.projects[0];
  return (
    <Screen title="Worlds, bibles, and content packs" subtitle="Persisted local project metadata and pack inventory.">
      <div className={styles.twoColumn}>
        <Panel title="Project overview">
          <TextBlock title="Name" body={project?.name ?? "No project loaded"} />
          <TextBlock title="World bible" body={project?.worldBible ?? "Empty until the local project is initialized."} />
          <TextBlock title="Style bible" body={project?.styleBible ?? "Empty until the local project is initialized."} />
        </Panel>
        <Panel title="Content packs">
          {(props.workspace?.packs ?? []).map((pack) => (
            <CompactRow key={pack.id} title={pack.pack.title} meta={`${pack.status} - ${String(pack.pack.nodes.length)} nodes`} badge={pack.status} />
          ))}
          {props.workspace?.packs.length === 0 ? <EmptyState text="No packs yet. Generate a Gemini draft first." /> : null}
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
              <button className={styles.secondaryButton} type="button" onClick={() => { props.go("entities"); }}>
                <SquarePen size={16} />
                Edit entities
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
  readonly generatePack: () => Promise<void>;
  readonly runs: readonly RunRecord[];
}) {
  return (
    <Screen title="Generation studio" subtitle="Gemini product generation path, provider state, draft output, and run timeline.">
      <div className={styles.twoColumn}>
        <Panel title="Brief builder">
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
          <button className={styles.primaryButton} type="button" onClick={() => { void props.generatePack(); }}>
            <Rocket size={16} />
            Generate Gemini draft
          </button>
        </Panel>
        <Panel title="Workflow timeline">
          <TextBlock title="Provider" body="Gemini is required in the product-test stack; deterministic generation is reserved for tests and fixtures." />
          <Timeline runs={props.runs.filter((run) => run.type === "generation").slice(0, 6)} />
        </Panel>
      </div>
    </Screen>
  );
}

function GraphSection(props: {
  readonly graph: { readonly nodes: Node[]; readonly edges: Edge[] };
  readonly selectedNode: PackNode | undefined;
  readonly issues: readonly ValidationIssue[];
  readonly onNodeClick: NodeMouseHandler;
}) {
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
      </div>
    </Screen>
  );
}

function EntitiesSection(props: {
  readonly entities: readonly EntityView[];
  readonly selectedEntity: EntityView | undefined;
  readonly setSelectedEntityId: (id: string) => void;
  readonly entityJson: string;
  readonly setEntityJson: (json: string) => void;
  readonly saveEntity: () => Promise<void>;
  readonly busy: string | null;
}) {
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
          <TextBlock title="Save behavior" body="Saving replaces the entity in the real pack, creates a version, and resets validation, approval, and export state." />
        </Panel>
        <Panel title="JSON preview">
          <textarea className={styles.jsonEditor} value={props.entityJson} onChange={(event) => { props.setEntityJson(event.target.value); }} />
          <button className={styles.primaryButton} type="button" onClick={() => { void props.saveEntity(); }} disabled={props.busy !== null || props.selectedEntity === undefined}>
            <CheckCircle2 size={16} />
            Save entity
          </button>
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
        </Panel>
        <Panel title="Manifest and artifacts">
          {latest === undefined ? (
            <EmptyState text="No export artifact yet." />
          ) : (
            <>
              <TextBlock title="Artifact" body={latest.filename} />
              <TextBlock title="Storage key" body={latest.storageKey} />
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
    <Screen title="Jobs, queues, prompts, health, and audit" subtitle="Real service health, local queue boundary, storage state, recent runs, and audit trail.">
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
          <StatusBadge tone={run.status === "succeeded" ? "good" : run.status === "failed" ? "danger" : "warning"}>{run.status}</StatusBadge>
          <strong>{run.type}</strong>
          <span>{run.detail}</span>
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

function NumberField(props: { readonly label: string; readonly value: number; readonly onChange: (value: number) => void }) {
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <input type="number" value={props.value} onChange={(event) => { props.onChange(Number(event.target.value)); }} />
    </label>
  );
}

function buildEntityViews(pack: ContentPack | undefined): EntityView[] {
  if (pack === undefined) return [];
  return [
    ...pack.nodes.map((node) => ({ kind: "node" as const, id: node.id, title: node.title, body: node })),
    ...pack.activities.map((activity) => ({ kind: "activity" as const, id: activity.id, title: activity.title, body: activity })),
    ...pack.clues.map((clue) => ({ kind: "clue" as const, id: clue.id, title: clue.title, body: clue })),
    ...pack.claims.map((claim) => ({ kind: "claim" as const, id: claim.id, title: claim.title, body: claim })),
    ...pack.finalOutcomes.map((finale) => ({ kind: "finale" as const, id: finale.id, title: finale.title, body: finale })),
    ...pack.environmentProps.map((prop) => ({ kind: "prop" as const, id: prop.id, title: prop.title, body: prop })),
    ...pack.recapAtoms.map((recap) => ({ kind: "recap" as const, id: recap.id, title: recap.id, body: recap }))
  ];
}

function buildGraph(
  pack: ContentPack | undefined,
  issues: readonly ValidationIssue[],
  selectedNodeId: string | undefined,
  issueEntityId: string | undefined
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
          border: selected ? "2px solid #2457d6" : issueCount > 0 ? "2px solid #c2410c" : "1px solid #8aa0b8",
          borderRadius: 6,
          color: "#162033",
          fontSize: 12,
          width: 180,
          background: node.kind === "finale" ? "#f2f7ff" : "#ffffff"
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
  const response = await fetch(`${apiBase}${path}`, { cache: "no-store" });
  return readJsonResponse<ResponseBody>(response);
}

async function postJson<ResponseBody extends object>(path: string, body: unknown): Promise<ResponseBody> {
  const response = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  return readJsonResponse<ResponseBody>(response);
}

async function patchJson<ResponseBody extends object>(path: string, body: unknown): Promise<ResponseBody> {
  const response = await fetch(`${apiBase}${path}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  return readJsonResponse<ResponseBody>(response);
}

async function readJsonResponse<ResponseBody extends object>(response: Response): Promise<ResponseBody> {
  const payload = (await response.json()) as ResponseBody | { error?: string };
  if (!response.ok) {
    throw new Error(
      "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Request failed with ${String(response.status)}`
    );
  }
  return payload as ResponseBody;
}

function setUrlSection(section: SectionId) {
  window.history.replaceState(null, "", `/?section=${section}`);
}

function isSection(value: string | null): value is SectionId {
  return sections.some((section) => section.id === value);
}
