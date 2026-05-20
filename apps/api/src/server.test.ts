import { describe, expect, it } from "vitest";

import { GeminiGenerationError, generateDeterministicPack } from "@frontier-forge/generator-core";

import { readEnv } from "./env.js";
import type { ExportStorage } from "./export-storage.js";
import { createProductService } from "./product-service.js";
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
    const generatedBody = generated.json<{ pack: { id: string } }>();
    const packId = generatedBody.pack.id;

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
    expect(response.json<{ error: string }>().error).toContain("gemini generation failed");

    const runs = await server.inject({
      method: "GET",
      url: "/api/runs"
    });
    expect(runs.json<{ runs: Array<{ status: string; error?: string }> }>().runs[0]).toMatchObject({
      status: "failed",
      error: "Gemini generation failed with 503."
    });
  });

  it("returns 422 when an injected generator creates invalid content", async () => {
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

    const response = await server.inject({
      method: "POST",
      url: "/api/packs/generate",
      payload: brief
    });

    expect(response.statusCode).toBe(422);
    expect(response.json<{ error: string }>().error).toContain("invalid content");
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
});
