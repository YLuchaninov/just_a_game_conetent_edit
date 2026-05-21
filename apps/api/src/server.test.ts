import { describe, expect, it } from "vitest";

import { GeminiGenerationError, generateDeterministicPack } from "@frontier-forge/generator-core";
import { createInMemoryProductRepository } from "@frontier-forge/db";

import { readEnv } from "./env.js";
import type { ExportStorage } from "./export-storage.js";
import { createProductService } from "./product-service.js";
import { createStoredZip, readStoredZip } from "./product-zip.js";
import { buildServer } from "./server.js";

const env = readEnv({
  NODE_ENV: "test",
  API_HOST: "127.0.0.1",
  API_PORT: "4000",
  CORS_ORIGINS: "",
  DATABASE_URL: "postgresql://frontier:frontier@postgres:5432/frontier_forge",
  REDIS_URL: "redis://redis:6379",
  S3_ENDPOINT: "http://minio:9000",
  S3_BUCKET: "frontier-forge",
  GEMINI_API_KEY: "",
  DEFAULT_GENERATION_MODEL: "gemini-2.5-pro",
  DEFAULT_CRITIC_MODEL: "gemini-2.5-flash",
  EMBEDDING_MODEL: "gemini-embedding-001"
});

const brief = {
  title: "Singing Mine",
  premise:
    "A frontier mine sings at night, witnesses vanish, and the town needs a playable investigation.",
  tone: "frontier mystery",
  playerLevel: 1,
  targetRunMinutes: 90
};

function multipartPayload(
  fields: Record<string, string>,
  file: { readonly name: string; readonly filename: string; readonly contentType: string; readonly body: Buffer }
) {
  const boundary = `----frontier-forge-${String(Date.now())}-${String(Math.random()).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    chunks.push(Buffer.from(`Content-Disposition: form-data; name="${name}"\r\n\r\n`));
    chunks.push(Buffer.from(`${value}\r\n`));
  }
  chunks.push(Buffer.from(`--${boundary}\r\n`));
  chunks.push(Buffer.from(`Content-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\n`));
  chunks.push(Buffer.from(`Content-Type: ${file.contentType}\r\n\r\n`));
  chunks.push(file.body);
  chunks.push(Buffer.from("\r\n"));
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat(chunks)
  };
}

describe("api health route", () => {
  it("returns the scaffold health payload", async () => {
    const server = buildServer(env);

    const response = await server.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "ok",
      service: "frontier-forge-api",
      environment: "test",
      schema: {
        contentPackSchemaVersion: "0.4.0"
      },
      dependencies: {
        database: "local-memory",
        objectStorage: "ready"
      },
      ai: {
        provider: "gemini",
        geminiApiKeyConfigured: false,
        generationModel: "gemini-2.5-pro",
        criticModel: "gemini-2.5-flash",
        embeddingModel: "gemini-embedding-001"
      }
    });
  });

  it("allows only configured browser origins through CORS", async () => {
    const server = buildServer({
      ...env,
      CORS_ORIGINS: "http://editor.localhost:3000"
    });

    const allowed = await server.inject({
      method: "GET",
      url: "/health",
      headers: { origin: "http://editor.localhost:3000" }
    });
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://editor.localhost:3000");

    const rejected = await server.inject({
      method: "GET",
      url: "/health",
      headers: { origin: "http://evil.localhost:3000" }
    });
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("allows the 0.0.0.0 editor origin in local development defaults", async () => {
    const server = buildServer({
      ...env,
      NODE_ENV: "development",
      CORS_ORIGINS: ""
    });

    const response = await server.inject({
      method: "OPTIONS",
      url: "/api/packs/generate",
      headers: {
        origin: "http://0.0.0.0:3000",
        "access-control-request-method": "POST"
      }
    });

    expect(response.headers["access-control-allow-origin"]).toBe("http://0.0.0.0:3000");
  });

  it("reports degraded health when product-mode Gemini config is not ready", async () => {
    const server = buildServer({
      ...env,
      NODE_ENV: "development",
      GEMINI_API_KEY: ""
    });

    const response = await server.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      status: "degraded",
      ai: {
        provider: "gemini",
        geminiApiKeyConfigured: false
      }
    });
  });
});

describe("product pack workflow", () => {
  it("serves OpenAPI and project endpoints with validation and not-found errors", async () => {
    const server = buildServer(env);

    const openapi = await server.inject({
      method: "GET",
      url: "/api/openapi.json"
    });
    expect(openapi.statusCode).toBe(200);
    const openapiBody = openapi.json<{
      paths: Record<string, { post?: { responses?: Record<string, unknown> }; get?: { responses?: Record<string, unknown> } }>;
      components: { schemas: Record<string, unknown> };
    }>();
    expect(openapiBody.paths).toHaveProperty("/api/packs/{packId}/export");
    expect(openapiBody.paths["/api/packs/{packId}/export"]?.post?.responses).toHaveProperty("409");
    expect(openapiBody.paths["/api/exports/{exportId}/download"]?.get?.responses).toHaveProperty("200");
    expect(openapiBody.components.schemas).toHaveProperty("ErrorResponse");
    expect(JSON.stringify(openapiBody.paths["/api/packs/{packId}/export"])).toContain("ExportWorkflowResponse");

    const invalidProject = await server.inject({
      method: "POST",
      url: "/api/projects",
      payload: { name: "x" }
    });
    expect(invalidProject.statusCode).toBe(400);

    const createdProject = await server.inject({
      method: "POST",
      url: "/api/projects",
      payload: { id: "project_test", name: "Test Frontier", worldBible: "World", styleBible: "Style" }
    });
    expect(createdProject.statusCode).toBe(200);

    const project = await server.inject({
      method: "GET",
      url: "/api/projects/project_test"
    });
    expect(project.statusCode).toBe(200);

    const updated = await server.inject({
      method: "PATCH",
      url: "/api/projects/project_test",
      payload: { name: "Updated Frontier" }
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<{ project: { name: string } }>().project.name).toBe("Updated Frontier");

    const packs = await server.inject({
      method: "GET",
      url: "/api/projects/project_test/packs"
    });
    expect(packs.statusCode).toBe(200);

    const missingProject = await server.inject({
      method: "GET",
      url: "/api/projects/missing_project"
    });
    expect(missingProject.statusCode).toBe(404);
  });

  it("generates, validates, simulates, approves, exports, and downloads a ZIP", async () => {
    const server = buildServer(env);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    expect(generated.statusCode).toBe(200);
    const generatedBody = generated.json<{
      pack: { id: string };
      version: { version: number; reason: string };
      createdNewPack: boolean;
      changedSummary: { changed: boolean; counts: { nodes: number } };
      provider: string;
      durationMs: number;
      appliedSettings: { targetNodeCount: number };
      settingsWarnings: string[];
    }>();
    const packId = generatedBody.pack.id;
    expect(generatedBody).toMatchObject({
      createdNewPack: true,
      provider: "deterministic",
      version: { version: 1 }
    });
    expect(generatedBody.changedSummary.counts.nodes).toBe(7);
    expect(generatedBody.durationMs).toBeGreaterThanOrEqual(0);
    expect(generatedBody.appliedSettings.targetNodeCount).toBe(7);
    expect(generatedBody.settingsWarnings).toEqual([]);

    const blockedExport = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/export`
    });
    expect(blockedExport.statusCode).toBe(409);

    const validation = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/validate`
    });
    expect(validation.statusCode).toBe(200);
    expect(
      validation.json<{ validationReport: { status: string } }>().validationReport
        .status
    ).toBe("pass");

    const blockedWithoutSimulation = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/export`
    });
    expect(blockedWithoutSimulation.statusCode).toBe(409);
    expect(blockedWithoutSimulation.json<{ error: string }>().error).toContain(
      "simulation"
    );

    const simulation = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/simulate`,
      payload: { runs: 50 }
    });
    expect(simulation.statusCode).toBe(200);
    expect(
      simulation.json<{ simulationSummary: { completionRate: number } }>()
        .simulationSummary.completionRate
    ).toBe(1);

    const approval = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/approve`
    });
    expect(approval.statusCode).toBe(200);
    expect(approval.json<{ pack: { status: string } }>().pack.status).toBe(
      "approved"
    );

    const exported = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/export`
    });
    expect(exported.statusCode).toBe(200);
    const exportedBody = exported.json<{
      export: {
        downloadUrl: string;
        manifest: { files: Array<{ path: string }> };
        storageKey?: string;
      };
    }>();
    expect(exportedBody.export.storageKey).toBeUndefined();
    expect(exportedBody.export.manifest.files.map((file: { path: string }) => file.path)).toEqual([
      "content_pack.json",
      "validation_report.json",
      "simulation_report.json"
    ]);
    const workspaceAfterExport = await server.inject({
      method: "GET",
      url: "/api/workspace"
    });
    expect(
      workspaceAfterExport.json<{ exports: Array<{ storageKey?: string }> }>().exports[0]?.storageKey
    ).toBeUndefined();

    const download = await server.inject({
      method: "GET",
      url: exportedBody.export.downloadUrl
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers["content-type"]).toBe("application/zip");
    expect(download.rawPayload.subarray(0, 4)).toEqual(
      Buffer.from([0x50, 0x4b, 0x03, 0x04])
    );
  });

  it("makes repeated generation and regeneration observable", async () => {
    const server = buildServer(env);

    const first = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    const firstBody = first.json<{ pack: { id: string }; version: { version: number }; createdNewPack: boolean }>();

    const second = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    const secondBody = second.json<{ pack: { id: string }; version: { version: number }; createdNewPack: boolean; changedSummary: { changed: boolean; summary: string } }>();

    expect(secondBody.createdNewPack).toBe(true);
    expect(secondBody.pack.id).not.toBe(firstBody.pack.id);
    expect(secondBody.version.version).toBe(1);
    expect(secondBody.changedSummary.summary).toContain("previous comparable pack");

    const regenerated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: { ...brief, mode: "regenerate", packId: firstBody.pack.id }
    });
    const regeneratedBody = regenerated.json<{ pack: { id: string }; version: { version: number; reason: string }; createdNewPack: boolean }>();

    expect(regenerated.statusCode).toBe(200);
    expect(regeneratedBody.createdNewPack).toBe(false);
    expect(regeneratedBody.pack.id).toBe(firstBody.pack.id);
    expect(regeneratedBody.version).toMatchObject({
      version: 2,
      reason: "Regenerated deterministic draft"
    });
  });

  it("passes generation settings through to deterministic generation", async () => {
    const server = buildServer(env);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: {
        brief,
        generationSettings: {
          targetNodeCount: 9,
          targetActivityCount: 12,
          targetClueCount: 11,
          targetFinaleCount: 4,
          mustInclude: "a silver bell",
          avoid: "dead ends",
          designNotes: "Lean into investigation choices."
        }
      }
    });

    expect(generated.statusCode).toBe(200);
    expect(generated.json<{
      pack: { pack: { nodes: unknown[]; activities: unknown[]; clues: unknown[]; finalOutcomes: unknown[] } };
      appliedSettings: { targetNodeCount: number; targetActivityCount: number };
      settingsWarnings: string[];
    }>()).toMatchObject({
      appliedSettings: { targetNodeCount: 9, targetActivityCount: 12 },
      settingsWarnings: []
    });
    const body = generated.json<{ pack: { pack: { nodes: unknown[]; activities: unknown[]; clues: unknown[]; finalOutcomes: unknown[] } } }>();
    expect(body.pack.pack.nodes).toHaveLength(9);
    expect(body.pack.pack.activities).toHaveLength(12);
    expect(body.pack.pack.clues).toHaveLength(11);
    expect(body.pack.pack.finalOutcomes).toHaveLength(4);
  });

  it("downloads editable source, imports campaigns, and selects workspace by project and pack", async () => {
    const server = buildServer(env);

    const project = await server.inject({
      method: "POST",
      url: "/api/projects",
      payload: { id: "project_import", name: "Import Project", worldBible: "World", styleBible: "Style" }
    });
    expect(project.statusCode).toBe(200);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: { projectId: "project_import", brief, generationSettings: { targetNodeCount: 7 } }
    });
    expect(generated.statusCode).toBe(200);
    const generatedBody = generated.json<{ pack: { id: string; projectId: string }; version: { version: number } }>();
    const packId = generatedBody.pack.id;
    expect(generatedBody.pack.projectId).toBe("project_import");

    const source = await server.inject({
      method: "GET",
      url: `/api/packs/${packId}/source.json`
    });
    expect(source.statusCode).toBe(200);
    expect(source.headers["content-disposition"]).toContain(`${packId}.content-pack.json`);
    const sourcePack = JSON.parse(source.body) as { packId: string; title: string };
    expect(sourcePack.packId).toBe(packId);

    const versionSource = await server.inject({
      method: "GET",
      url: `/api/packs/${packId}/versions/${String(generatedBody.version.version)}/source.json`
    });
    expect(versionSource.statusCode).toBe(200);
    expect(JSON.parse(versionSource.body) as { packId: string }).toMatchObject({ packId });

    const preview = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      payload: {
        source: source.body,
        dryRun: true,
        mode: "create_new_pack"
      }
    });
    expect(preview.statusCode).toBe(200);
    const previewBody = preview.json<{
      dryRun: boolean;
      fileKind: string;
      incomingPackId: string;
      resolvedPackId: string;
      conflicts: string[];
      canCommit: boolean;
      diffSummary: { counts: { nodes: number } };
      validationReport: { status: string };
    }>();
    expect(previewBody).toMatchObject({
      dryRun: true,
      fileKind: "json",
      canCommit: true,
      incomingPackId: packId,
      validationReport: { status: "pass" }
    });
    expect(previewBody.diffSummary.counts.nodes).toBeGreaterThan(0);
    expect(previewBody.resolvedPackId).not.toBe(packId);
    expect(previewBody.conflicts[0]).toContain("already exists");

    const committed = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      payload: {
        source: sourcePack,
        dryRun: false,
        mode: "create_new_pack"
      }
    });
    expect(committed.statusCode).toBe(200);
    const committedBody = committed.json<{ dryRun: boolean; resolvedPackId: string; pack: { id: string }; version: { version: number } }>();
    expect(committedBody.dryRun).toBe(false);
    expect(committedBody.pack.id).toBe(committedBody.resolvedPackId);
    expect(committedBody.version.version).toBe(1);

    const versionImport = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      payload: {
        source: source.body,
        dryRun: false,
        mode: "new_version_existing",
        targetPackId: packId
      }
    });
    expect(versionImport.statusCode).toBe(200);
    expect(versionImport.json<{ version: { version: number }; createdNewPack: boolean }>())
      .toMatchObject({ version: { version: 2 }, createdNewPack: false });

    const multipartJson = multipartPayload(
      {
        dryRun: "true",
        mode: "create_new_pack"
      },
      {
        name: "file",
        filename: "campaign.json",
        contentType: "application/json",
        body: Buffer.from(source.body)
      }
    );
    const multipartPreview = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      headers: multipartJson.headers,
      payload: multipartJson.payload
    });
    expect(multipartPreview.statusCode).toBe(200);
    expect(multipartPreview.json<{ fileKind: string; canCommit: boolean }>())
      .toMatchObject({ fileKind: "json", canCommit: true });

    const zipBytes = Buffer.from(createStoredZip([
      { path: "content_pack.json", body: source.body },
      { path: "manifest.json", body: JSON.stringify({ packId }) }
    ]));
    const multipartZip = multipartPayload(
      {
        dryRun: "false",
        mode: "create_new_pack"
      },
      {
        name: "file",
        filename: "campaign.zip",
        contentType: "application/zip",
        body: zipBytes
      }
    );
    const zipImport = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      headers: multipartZip.headers,
      payload: multipartZip.payload
    });
    expect(zipImport.statusCode).toBe(200);
    expect(zipImport.json<{ fileKind: string; dryRun: boolean; manifestSummary: { fileCount: number; paths: string[] }; pack: { id: string } }>())
      .toMatchObject({
        fileKind: "zip",
        dryRun: false,
        manifestSummary: { fileCount: 2 }
      });

    const workspace = await server.inject({
      method: "GET",
      url: `/api/workspace?projectId=project_import&packId=${committedBody.resolvedPackId}`
    });
    expect(workspace.statusCode).toBe(200);
    expect(workspace.json<{ selectedProject: { id: string }; selectedPack: { id: string }; packs: unknown[] }>())
      .toMatchObject({
        selectedProject: { id: "project_import" },
        selectedPack: { id: committedBody.resolvedPackId }
      });

    const invalid = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      payload: {
        source: "{bad json",
        dryRun: true,
        mode: "create_new_pack"
      }
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json<{ error: string }>().error).toContain("not valid JSON");

    const missingContentZip = multipartPayload(
      { dryRun: "true" },
      {
        name: "file",
        filename: "bad.zip",
        contentType: "application/zip",
        body: Buffer.from(createStoredZip([{ path: "manifest.json", body: "{}" }]))
      }
    );
    const missingContent = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      headers: missingContentZip.headers,
      payload: missingContentZip.payload
    });
    expect(missingContent.statusCode).toBe(422);

    const unsupported = multipartPayload(
      { dryRun: "true" },
      {
        name: "file",
        filename: "campaign.txt",
        contentType: "text/plain",
        body: Buffer.from(source.body)
      }
    );
    const unsupportedResponse = await server.inject({
      method: "POST",
      url: "/api/projects/project_import/packs/import",
      headers: unsupported.headers,
      payload: unsupported.payload
    });
    expect(unsupportedResponse.statusCode).toBe(415);
  });

  it("exports imports and deletes project archives with cleanup", async () => {
    const server = buildServer(env);

    const project = await server.inject({
      method: "POST",
      url: "/api/projects",
      payload: { id: "project_archive", name: "Archive Project", worldBible: "World", styleBible: "Style" }
    });
    expect(project.statusCode).toBe(200);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: { projectId: "project_archive", brief, generationSettings: { targetNodeCount: 7 } }
    });
    expect(generated.statusCode).toBe(200);
    const packId = generated.json<{ pack: { id: string } }>().pack.id;

    expect((await server.inject({ method: "POST", url: `/api/packs/${packId}/validate`, payload: {} })).statusCode).toBe(200);
    expect((await server.inject({ method: "POST", url: `/api/packs/${packId}/simulate`, payload: { runs: 5 } })).statusCode).toBe(200);
    expect((await server.inject({ method: "POST", url: `/api/packs/${packId}/approve`, payload: { comment: "ready" } })).statusCode).toBe(200);
    const exportedPack = await server.inject({ method: "POST", url: `/api/packs/${packId}/export`, payload: {} });
    expect(exportedPack.statusCode).toBe(200);
    const exportId = exportedPack.json<{ export: { id: string } }>().export.id;

    const archiveResponse = await server.inject({
      method: "POST",
      url: "/api/projects/project_archive/export",
      payload: {}
    });
    expect(archiveResponse.statusCode).toBe(200);
    expect(archiveResponse.headers["content-type"]).toContain("application/zip");
    const files = readStoredZip(Buffer.from(archiveResponse.rawPayload));
    expect(files.map((file) => file.path)).toEqual(expect.arrayContaining([
      "manifest.json",
      "project.json",
      `packs/${packId}/content_pack.json`,
      `packs/${packId}/validation_report.json`,
      `packs/${packId}/simulation_report.json`,
      `packs/${packId}/approvals.json`,
      `packs/${packId}/versions/v0001.json`
    ]));
    const manifest = JSON.parse(files.find((file) => file.path === "manifest.json")?.body ?? "{}") as { archiveSchemaVersion: string; files: unknown[] };
    expect(manifest.archiveSchemaVersion).toBe("frontier-forge-project-archive-v1");
    expect(manifest.files.length).toBeGreaterThan(0);

    const dryRun = await server.inject({
      method: "POST",
      url: "/api/projects/import",
      payload: {
        source: { files },
        dryRun: true,
        fileKind: "zip"
      }
    });
    expect(dryRun.statusCode).toBe(200);
    expect(dryRun.json<{ canCommit: boolean; conflicts: string[]; resolvedProjectId: string }>())
      .toMatchObject({ canCommit: true });
    expect(dryRun.json<{ conflicts: string[] }>().conflicts[0]).toContain("Project project_archive already exists");

    const committed = await server.inject({
      method: "POST",
      url: "/api/projects/import",
      payload: {
        source: { files },
        dryRun: false,
        fileKind: "zip"
      }
    });
    expect(committed.statusCode).toBe(200);
    const committedBody = committed.json<{ project: { id: string }; packs: Array<{ id: string }> }>();
    expect(committedBody.project.id).not.toBe("project_archive");
    expect(committedBody.packs).toHaveLength(1);

    const corruptFiles = files.map((file) =>
      file.path === "project.json" ? { ...file, body: file.body.replace("Archive Project", "Broken Archive") } : file
    );
    const corrupt = await server.inject({
      method: "POST",
      url: "/api/projects/import",
      payload: {
        source: { files: corruptFiles },
        dryRun: true,
        fileKind: "zip"
      }
    });
    expect(corrupt.statusCode).toBe(422);

    const deleted = await server.inject({
      method: "DELETE",
      url: "/api/projects/project_archive"
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json<{ deletedPackIds: string[]; deletedExportObjectKeys: string[] }>())
      .toMatchObject({ deletedPackIds: [packId] });
    expect(deleted.json<{ deletedExportObjectKeys: string[] }>().deletedExportObjectKeys[0]).toContain(`exports/${packId}/`);

    expect((await server.inject({ method: "GET", url: "/api/projects/project_archive" })).statusCode).toBe(404);
    expect((await server.inject({ method: "GET", url: `/api/packs/${packId}` })).statusCode).toBe(404);
    expect((await server.inject({ method: "GET", url: `/api/exports/${exportId}/download` })).statusCode).toBe(404);
    expect((await server.inject({ method: "GET", url: "/api/workspace?projectId=project_archive" })).statusCode).toBe(404);
  });

  it("creates and deletes manual nodes and edges through entity mutations", async () => {
    const server = buildServer(env);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: { brief, generationSettings: { targetNodeCount: 7 } }
    });
    expect(generated.statusCode).toBe(200);
    const generatedBody = generated.json<{ pack: { id: string; pack: { nodes: Array<{ id: string }> } } }>();
    const packId = generatedBody.pack.id;
    const startNodeId = generatedBody.pack.pack.nodes[0]?.id ?? "node_0";

    const nodeCreate = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/entities`,
      payload: {
        entityKind: "node",
        body: {
          id: "manual_node",
          title: "Manual Node",
          kind: "investigation",
          description: "A hand-authored investigation beat."
        }
      }
    });
    expect(nodeCreate.statusCode).toBe(200);
    expect(nodeCreate.json<{ pack: { pack: { nodes: Array<{ id: string }> } }; validationReport: { status: string } }>().pack.pack.nodes)
      .toEqual(expect.arrayContaining([expect.objectContaining({ id: "manual_node" })]));

    const edgeCreate = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/entities`,
      payload: {
        entityKind: "edge",
        body: {
          from: startNodeId,
          to: "manual_node",
          condition: "manual path"
        }
      }
    });
    expect(edgeCreate.statusCode).toBe(200);
    expect(edgeCreate.json<{ pack: { pack: { edges: Array<{ to: string }> } } }>().pack.pack.edges)
      .toEqual(expect.arrayContaining([expect.objectContaining({ to: "manual_node" })]));

    const edgeDelete = await server.inject({
      method: "DELETE",
      url: `/api/packs/${packId}/entities`,
      payload: {
        entityKind: "edge",
        entityId: `${startNodeId}->manual_node`
      }
    });
    expect(edgeDelete.statusCode).toBe(200);
    expect(edgeDelete.json<{ pack: { pack: { edges: Array<{ to: string }> } } }>().pack.pack.edges)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ to: "manual_node" })]));
  });

  it("marks export runs failed when object storage rejects the ZIP", async () => {
    const failingStorage: ExportStorage = {
      mode: "memory-test",
      bucket: "frontier-forge",
      putObject() {
        return Promise.reject(new Error("storage unavailable"));
      },
      getObject() {
        return Promise.resolve(undefined);
      },
      headObject() {
        return Promise.resolve(undefined);
      },
      deleteObject() {
        return Promise.resolve();
      },
      listObjects() {
        return Promise.resolve([]);
      },
      getHealth() {
        return Promise.resolve({ status: "ready", detail: "test storage" });
      }
    };
    const service = createProductService(undefined, undefined, failingStorage);
    const server = buildServer(env, service);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    const packId = generated.json<{ pack: { id: string } }>().pack.id;

    await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/validate`
    });
    await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/simulate`,
      payload: { runs: 50 }
    });
    await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/approve`
    });

    const exported = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/export`
    });
    expect(exported.statusCode).toBe(503);
    expect(exported.json<{ error: string }>().error).toContain("storage unavailable");

    const runs = await server.inject({
      method: "GET",
      url: `/api/runs?packId=${packId}`
    });
    expect(
      runs.json<{ runs: Array<{ type: string; status: string; error?: string }> }>()
        .runs.find((run) => run.type === "export")
    ).toMatchObject({
      status: "failed",
      error: "storage unavailable"
    });
  });

  it("returns controlled errors for missing resources and invalid commands", async () => {
    const server = buildServer(env);

    for (const request of [
      { method: "GET", url: "/api/packs/missing_pack" },
      { method: "GET", url: "/api/runs/missing_run" },
      { method: "GET", url: "/api/runs/missing_run/events" },
      { method: "GET", url: "/api/exports/missing_export/download" }
    ] as const) {
      const response = await server.inject(request);
      expect(response.statusCode, request.url).toBe(404);
      expect(response.json<{ error: string }>().error).toContain("was not found");
    }

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    const packId = generated.json<{ pack: { id: string } }>().pack.id;

    const invalidSimulation = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/simulate`,
      payload: { runs: 999 }
    });
    expect(invalidSimulation.statusCode).toBe(400);

    const invalidEntity = await server.inject({
      method: "PATCH",
      url: `/api/packs/${packId}/entities`,
      payload: {
        entityKind: "node",
        entityId: "missing_node",
        body: { id: "missing_node" }
      }
    });
    expect(invalidEntity.statusCode).toBe(404);

    const approveBeforeValidation = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/approve`
    });
    expect(approveBeforeValidation.statusCode).toBe(409);
  });

  it("records failed runs and returns 503 for Gemini provider failures", async () => {
    const service = createProductService(undefined, undefined, undefined, {
      kind: "gemini",
      generatePack() {
        return Promise.reject(
          new GeminiGenerationError("Gemini generation failed with 503.", {
            status: 503,
            retryable: true
          })
        );
      }
    });
    const server = buildServer(env, service);

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    expect(response.statusCode).toBe(503);
    expect(response.json<{ error: string; attemptCount: number; failureKind: string }>()).toMatchObject({
      failureKind: "transport"
    });
    expect(response.json<{ attemptCount: number }>().attemptCount).toBeGreaterThanOrEqual(3);

    const runs = await server.inject({
      method: "GET",
      url: "/api/runs"
    });
    expect(runs.json<{ runs: Array<{ status: string; error?: string }> }>().runs[0]).toMatchObject({
      status: "failed"
    });
    expect(runs.json<{ runs: Array<{ error?: string }> }>().runs[0]?.error).toContain("No pack was saved");
  });

  it("repairs invalid Gemini content before saving", async () => {
    const service = createProductService(undefined, undefined, undefined, {
      kind: "gemini",
      generatePack() {
        const pack = generateDeterministicPack(brief);
        return Promise.resolve({
          ...pack,
          activities: pack.activities.map((activity) =>
            activity.type === "conflict"
              ? { ...activity, environmentPropIds: [] }
              : activity
          )
        });
      }
    });
    const server = buildServer(env, service);

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      attemptCount: number;
      repairApplied: boolean;
      repairSummary: string[];
      attemptSummaries: Array<{ status: string; failureKind?: string; repairApplied: boolean }>;
      stageSummaries: Array<{ stage: string; status: string; repairApplied: boolean }>;
      run: { id: string };
      pack: { id: string; pack: { environmentProps: unknown[] } };
    }>();
    expect(body.repairApplied).toBe(true);
    expect(body.stageSummaries).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "evidence", status: "repaired", repairApplied: true }),
      expect.objectContaining({ stage: "persist_pack_version", status: "succeeded" })
    ]));
    expect(body.repairSummary.join(" ")).toContain("repair prop");
    expect(body.pack.pack.environmentProps.length).toBeGreaterThan(0);

    const traceResponse = await server.inject({
      method: "GET",
      url: `/api/runs/${body.run.id}/generation-trace`
    });
    expect(traceResponse.statusCode).toBe(200);
    const traceBody = traceResponse.json<{ trace: { provider: string; attempts: Array<{ stage?: string; repairStatus?: string; failureStage?: string; issues: unknown[] }> } }>();
    expect(traceBody.trace.provider).toBe("gemini");
    expect(traceBody.trace.attempts).toEqual(expect.arrayContaining([expect.objectContaining({
      stage: "evidence",
      repairStatus: "pass"
    })]));
    expect(JSON.stringify(traceBody.trace)).not.toContain("test-key");
  });

  it("continues generation and sanitizes trace data when checkpoint persistence fails", async () => {
    const repository = createInMemoryProductRepository();
    const leakyError = "Failed query: insert into generation_checkpoints params: SECRET_CHECKPOINT_STATE";
    const service = createProductService({
      ...repository,
      saveGenerationCheckpoint() {
        return Promise.reject(new Error(leakyError));
      }
    }, undefined, undefined, {
      kind: "gemini",
      generatePack() {
        return Promise.resolve(generateDeterministicPack(brief));
      }
    });
    const server = buildServer(env, service);

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ run: { id: string }; stageSummaries: Array<{ checkpointId?: string }> }>();
    expect(body.stageSummaries.every((stage) => stage.checkpointId === undefined)).toBe(true);

    const traceResponse = await server.inject({
      method: "GET",
      url: `/api/runs/${body.run.id}/generation-trace`
    });
    expect(traceResponse.statusCode).toBe(200);
    const traceText = traceResponse.body;
    expect(traceText).toContain("Staged generation orchestration failed while persisting generation state.");
    expect(traceText).not.toContain("Failed query:");
    expect(traceText).not.toContain("SECRET_CHECKPOINT_STATE");
  });

  it("retries unrepaired Gemini validation failures and saves only the successful candidate", async () => {
    let calls = 0;
    const service = createProductService(undefined, undefined, undefined, {
      kind: "gemini",
      generatePack() {
        calls += 1;
        const pack = generateDeterministicPack(brief);
        return Promise.resolve(calls === 1 ? { ...pack, edges: [] } : pack);
      }
    });
    const server = buildServer(env, service);

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ attemptCount: number; stageSummaries: Array<{ stage: string; status: string }>; pack: { id: string } }>();
    expect(body.stageSummaries).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "graph_scaffold", status: "failed" }),
      expect.objectContaining({ stage: "graph_scaffold", status: "succeeded" })
    ]));
    expect(calls).toBe(4);

    const versions = await server.inject({
      method: "GET",
      url: `/api/packs/${body.pack.id}/versions`
    });
    expect(versions.json<{ versions: unknown[] }>().versions).toHaveLength(1);
  });

  it("hard-fails after three invalid Gemini attempts without saving a pack", async () => {
    const service = createProductService(undefined, undefined, undefined, {
      kind: "gemini",
      generatePack() {
        const pack = generateDeterministicPack(brief);
        return Promise.resolve({ ...pack, edges: [] });
      }
    });
    const server = buildServer(env, service);

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });

    expect(response.statusCode).toBe(422);
    const body = response.json<{
      error: string;
      attemptCount: number;
      failureKind: string;
      runId: string;
      traceAvailable: boolean;
      finalFailureStage: string;
      validationIssues: unknown[];
      attemptSummaries: Array<{ status: string; failureKind?: string }>;
    }>();
    expect(body).toMatchObject({
      failureKind: "content_validation"
    });
    expect(body.attemptCount).toBeGreaterThanOrEqual(3);
    expect(body.error).toContain("No pack was saved");
    expect(body.traceAvailable).toBe(true);
    expect(typeof body.finalFailureStage).toBe("string");

    const traceResponse = await server.inject({
      method: "GET",
      url: `/api/runs/${body.runId}/generation-trace`
    });
    expect(traceResponse.statusCode).toBe(200);
    const trace = traceResponse.json<{ trace: { finalFailureStage?: string; attempts: Array<{ stage?: string; failureStage?: string; validationStatus?: string }> } }>().trace;
    expect(trace.finalFailureStage).toBeDefined();
    expect(trace.attempts).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "graph_scaffold", validationStatus: "failed" })
    ]));

    const packs = await server.inject({
      method: "GET",
      url: "/api/packs"
    });
    expect(packs.json<{ packs: unknown[] }>().packs).toHaveLength(0);
  });

  it("rejects removed one-shot generation mode and uses staged repair for injected invalid content", async () => {
    const service = createProductService(undefined, undefined, undefined, {
      kind: "deterministic",
      generatePack() {
        const pack = generateDeterministicPack(brief);
        return Promise.resolve({
          ...pack,
          activities: pack.activities.map((activity) =>
            activity.type === "conflict"
              ? { ...activity, environmentPropIds: [] }
              : activity
          )
        });
      }
    });
    const server = buildServer(env, service);

    const oneShot = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: { brief, generationMode: "one_shot" }
    });
    expect(oneShot.statusCode).toBe(400);

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ run: { id: string }; repairApplied: boolean; stageSummaries: Array<{ stage: string; status: string }> }>();
    expect(body.repairApplied).toBe(true);
    expect(body.stageSummaries).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "evidence", status: "repaired" })
    ]));

    const traceResponse = await server.inject({
      method: "GET",
      url: `/api/runs/${body.run.id}/generation-trace.json`
    });
    expect(traceResponse.statusCode).toBe(200);
    expect(traceResponse.headers["content-disposition"]).toContain("generation_trace.json");
    expect(traceResponse.body).toContain("evidence");
  });

  it("applies deterministic repairs and serves run SSE events", async () => {
    const server = buildServer(env);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    const packId = generated.json<{ pack: { id: string; pack: { activities: unknown[] } } }>().pack.id;

    const packResponse = await server.inject({
      method: "GET",
      url: `/api/packs/${packId}`
    });
    const pack = packResponse.json<{ pack: { pack: { activities: Array<{ type: string; environmentPropIds: string[] }> } } }>().pack.pack;
    const broken = {
      ...pack,
      activities: pack.activities.map((activity) =>
        activity.type === "conflict" ? { ...activity, environmentPropIds: [] } : activity
      )
    };
    await server.inject({
      method: "PATCH",
      url: `/api/packs/${packId}`,
      payload: broken
    });

    const failedValidation = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/validate`
    });
    expect(
      failedValidation.json<{ validationReport: { status: string } }>().validationReport.status
    ).toBe("fail");

    const repaired = await server.inject({
      method: "POST",
      url: `/api/packs/${packId}/repair`
    });
    expect(repaired.statusCode).toBe(200);
    expect(repaired.json<{ applied: string[] }>().applied.length).toBeGreaterThan(0);

    const runs = await server.inject({
      method: "GET",
      url: `/api/runs?packId=${packId}`
    });
    const runId = runs.json<{ runs: Array<{ id: string }> }>().runs[0]?.id;
    expect(runId).toBeDefined();

    const events = await server.inject({
      method: "GET",
      url: `/api/runs/${String(runId)}/events`
    });
    expect(events.statusCode).toBe(200);
    expect(events.headers["content-type"]).toContain("text/event-stream");
    expect(events.body).toContain("event: run");
  });

  it("serves real workspace, ops, entity update, and version state", async () => {
    const server = buildServer(env);

    const generated = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });
    expect(generated.statusCode).toBe(200);
    const generatedBody = generated.json<{
      pack: {
        id: string;
        pack: {
          nodes: Array<{ id: string; title: string; kind: string; description: string }>;
        };
      };
    }>();
    const packId = generatedBody.pack.id;
    const firstNode = generatedBody.pack.pack.nodes[0];
    expect(firstNode).toBeDefined();

    const workspace = await server.inject({
      method: "GET",
      url: "/api/workspace"
    });
    expect(workspace.statusCode).toBe(200);
    expect(
      workspace.json<{ selectedPack: { id: string }; exportGate: unknown[] }>()
        .selectedPack.id
    ).toBe(packId);

    const updatedEntity = await server.inject({
      method: "PATCH",
      url: `/api/packs/${packId}/entities`,
      payload: {
        entityKind: "node",
        entityId: firstNode?.id,
        body: {
          ...firstNode,
          title: "Updated arrival"
        }
      }
    });
    expect(updatedEntity.statusCode).toBe(200);
    expect(
      updatedEntity.json<{ pack: { pack: { nodes: Array<{ title: string }> } } }>()
        .pack.pack.nodes[0]?.title
    ).toBe("Updated arrival");

    const versions = await server.inject({
      method: "GET",
      url: `/api/packs/${packId}/versions`
    });
    expect(versions.statusCode).toBe(200);
    expect(versions.json<{ versions: unknown[] }>().versions.length).toBe(2);

    const ops = await server.inject({
      method: "GET",
      url: "/api/ops"
    });
    expect(ops.statusCode).toBe(200);
    expect(ops.json<{ queues: unknown[]; storage: { status: string; health: { status: string } } }>())
      .toMatchObject({
        storage: {
          status: "memory-test",
          health: {
            status: "ready"
          }
        }
      });
  });

  it("surfaces stale queued or running runs in ops without counting them as active", async () => {
    const repository = createInMemoryProductRepository();
    await repository.saveRun({
      id: "run_generation_stale",
      type: "generation",
      status: "running",
      progress: 35,
      detail: "Generating stale draft entities.",
      createdAt: new Date("2026-05-20T10:23:46.278Z").toISOString()
    });
    const server = buildServer(env, createProductService(repository));

    const ops = await server.inject({
      method: "GET",
      url: "/api/ops"
    });

    expect(ops.statusCode).toBe(200);
    const body = ops.json<{
      queues: Array<{ name: string; running: number }>;
      staleRuns: Array<{ id: string; stale: boolean; staleReason: string }>;
    }>();
    expect(body.staleRuns[0]).toMatchObject({
      id: "run_generation_stale",
      stale: true
    });
    expect(body.staleRuns[0]?.staleReason).toContain("more than 15 minutes");
    expect(body.queues.find((queue) => queue.name === "generation")?.running).toBe(0);
  });
});
