import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";

import { getHealthSchemaSummary } from "@frontier-forge/schemas";

import type { AppEnv } from "./env.js";
import { createProductService, ProductHttpError, type ProductService } from "./product-service.js";

const IdParamSchema = z.object({
  id: z.string().min(1)
});

const PackParamsSchema = z.object({
  packId: z.string().min(1)
});

const ExportParamsSchema = z.object({
  exportId: z.string().min(1)
});

const SimulationRequestSchema = z.object({
  runs: z.coerce.number().int().min(1).max(500).default(50)
});

const ListQuerySchema = z.object({
  projectId: z.string().min(1).optional(),
  packId: z.string().min(1).optional()
});

export function buildServer(env: AppEnv, service: ProductService = createProductService()) {
  const server = Fastify({
    logger: env.NODE_ENV !== "test"
  });

  void server.register(cors, {
    origin: true
  });

  server.get("/health", async (_request, reply) => {
    const database = await service.repository.getHealth();
    const storage = await service.exportStorage.getHealth();
    const geminiReady = env.NODE_ENV === "test" || Boolean(env.GEMINI_API_KEY);
    const dependenciesReady =
      database.status !== "unavailable" && storage.status === "ready" && geminiReady;
    return reply.code(dependenciesReady ? 200 : 503).send({
      status: dependenciesReady ? "ok" : "degraded",
      service: "frontier-forge-api",
      environment: env.NODE_ENV,
      schema: getHealthSchemaSummary(),
      dependencies: {
        database: database.status,
        redis: Boolean(env.REDIS_URL),
        objectStorage: storage.status,
        bucket: env.S3_BUCKET
      },
      ai: {
        provider: "gemini",
        geminiApiKeyConfigured: Boolean(env.GEMINI_API_KEY),
        generationModel: env.DEFAULT_GENERATION_MODEL,
        criticModel: env.DEFAULT_CRITIC_MODEL,
        embeddingModel: env.EMBEDDING_MODEL
      }
    });
  });

  server.get("/api/openapi.json", () => ({
    openapi: "3.1.0",
    info: {
      title: "Frontier Forge Product API",
      version: "0.2.0"
    },
    paths: {
      "/api/projects": { get: {}, post: {} },
      "/api/projects/{id}": { get: {}, patch: {} },
      "/api/projects/{id}/packs": { get: {} },
      "/api/packs": { get: {}, post: {} },
      "/api/packs/generate": { post: {} },
      "/api/packs/{packId}": { get: {}, patch: {} },
      "/api/packs/{packId}/entities": { patch: {} },
      "/api/packs/{packId}/versions": { get: {} },
      "/api/packs/{packId}/validate": { post: {} },
      "/api/packs/{packId}/repair": { post: {} },
      "/api/packs/{packId}/simulate": { post: {} },
      "/api/packs/{packId}/approve": { post: {} },
      "/api/packs/{packId}/export": { post: {} },
      "/api/runs": { get: {} },
      "/api/runs/{id}": { get: {} },
      "/api/runs/{id}/events": { get: {} },
      "/api/exports": { get: {} },
      "/api/exports/{exportId}/download": { get: {} },
      "/api/workspace": { get: {} },
      "/api/ops": { get: {} }
    }
  }));

  server.get("/api/projects", async () => ({
    projects: await service.listProjects()
  }));

  server.post("/api/projects", async (request) => ({
    project: await service.createProject(request.body)
  }));

  server.get("/api/projects/:id", async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const project = await service.repository.getProject(id);
    if (project === undefined) {
      return reply.code(404).send({ error: `Project ${id} was not found.` });
    }
    return { project };
  });

  server.patch("/api/projects/:id", async (request) => {
    const { id } = IdParamSchema.parse(request.params);
    return { project: await service.updateProject(id, request.body) };
  });

  server.get("/api/projects/:id/packs", async (request) => {
    const { id } = IdParamSchema.parse(request.params);
    return { packs: await service.listPacks(id) };
  });

  server.get("/api/packs", async (request) => {
    const { projectId } = ListQuerySchema.parse(request.query);
    return { packs: await service.listPacks(projectId) };
  });

  server.post("/api/packs", async (request) => service.generatePack(request.body));

  server.post("/api/packs/generate", async (request) => service.generatePack(request.body));

  server.get("/api/packs/:packId", async (request, reply) => {
    const { packId } = PackParamsSchema.parse(request.params);
    const pack = await service.getPack(packId);
    if (pack === undefined) {
      return reply.code(404).send({ error: `Pack ${packId} was not found.` });
    }
    return { pack };
  });

  server.patch("/api/packs/:packId", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return { pack: await service.updatePack(packId, request.body) };
  });

  server.patch("/api/packs/:packId/entities", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return { pack: await service.updateEntity(packId, request.body) };
  });

  server.get("/api/packs/:packId/versions", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return { versions: await service.listPackVersions(packId) };
  });

  server.post("/api/packs/:packId/validate", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return service.validatePack(packId);
  });

  server.post("/api/packs/:packId/repair", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return service.repairPack(packId);
  });

  server.post("/api/packs/:packId/simulate", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    const { runs } = SimulationRequestSchema.parse(request.body ?? {});
    return service.simulatePack(packId, runs);
  });

  server.post("/api/packs/:packId/approve", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return { pack: await service.approvePack(packId, request.body ?? {}) };
  });

  server.post("/api/packs/:packId/export", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    const result = await service.exportPack(packId);
    return {
      run: result.run,
      pack: result.pack,
      export: {
        id: result.export.id,
        packId: result.export.packId,
        filename: result.export.filename,
        contentType: result.export.contentType,
        size: result.export.bytes.byteLength,
        storageKey: result.export.storageKey,
        manifest: result.export.manifest,
        createdAt: result.export.createdAt,
        downloadUrl: `/api/exports/${result.export.id}/download`
      }
    };
  });

  server.get("/api/runs", async (request) => {
    const { packId } = ListQuerySchema.parse(request.query);
    return { runs: await service.listRuns(packId) };
  });

  server.get("/api/runs/:id", async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const run = await service.getRun(id);
    if (run === undefined) {
      return reply.code(404).send({ error: `Run ${id} was not found.` });
    }
    return { run };
  });

  server.get("/api/runs/:id/events", async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const run = await service.getRun(id);
    if (run === undefined) {
      return reply.code(404).send({ error: `Run ${id} was not found.` });
    }

    return reply
      .header("content-type", "text/event-stream")
      .header("cache-control", "no-cache")
      .send(`event: run\nid: ${run.id}\ndata: ${JSON.stringify(run)}\n\n`);
  });

  server.get("/api/exports", async (request) => {
    const { packId } = ListQuerySchema.parse(request.query);
    return { exports: await service.listExports(packId) };
  });

  server.get("/api/exports/:exportId/download", async (request, reply) => {
    const { exportId } = ExportParamsSchema.parse(request.params);
    const download = await service.getExportDownload(exportId);
    if (download === undefined) {
      return reply.code(404).send({ error: `Export ${exportId} was not found.` });
    }

    return reply
      .header("content-type", download.record.contentType)
      .header("content-disposition", `attachment; filename="${download.record.filename}"`)
      .send(Buffer.from(download.bytes));
  });

  server.get("/api/workspace", async (request) => {
    const { packId } = ListQuerySchema.parse(request.query);
    return service.buildPackState(packId);
  });

  server.get("/api/ops", async () => service.buildOpsSnapshot(env.S3_BUCKET));

  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof ProductHttpError) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    if (error instanceof z.ZodError) {
      return reply.code(400).send({
        error: "Invalid request",
        issues: error.issues
      });
    }
    return reply.send(error);
  });

  return server;
}
