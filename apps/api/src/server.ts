import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import Fastify, { type FastifyRequest } from "fastify";
import { z } from "zod";

import { getHealthSchemaSummary } from "@frontier-forge/schemas";

import { getAllowedCorsOrigins, type AppEnv } from "./env.js";
import { createProductService, ProductHttpError, type ProductService } from "./product-service.js";
import { readStoredZip } from "./product-zip.js";

const IdParamSchema = z.object({
  id: z.string().min(1)
});

const PackParamsSchema = z.object({
  packId: z.string().min(1)
});

const PackVersionParamsSchema = z.object({
  packId: z.string().min(1),
  version: z.coerce.number().int().positive()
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

const maxImportFileBytes = 10 * 1024 * 1024;

export function buildServer(env: AppEnv, service: ProductService = createProductService()) {
  const server = Fastify({
    logger: env.NODE_ENV !== "test"
  });

  const allowedCorsOrigins = getAllowedCorsOrigins(env);
  void server.register(cors, {
    origin: allowedCorsOrigins.length > 0 ? allowedCorsOrigins : false
  });
  void server.register(multipart, {
    limits: {
      fileSize: maxImportFileBytes,
      files: 1
    }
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

  server.get("/api/openapi.json", () => buildOpenApiDocument());

  server.get("/api/projects", async () => ({
    projects: await service.listProjects()
  }));

  server.post("/api/projects", async (request) => ({
    project: await service.createProject(request.body)
  }));

  server.post("/api/projects/import", async (request) => {
    return service.importProjectArchive(await parseProjectArchiveRequestPayload(request));
  });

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

  server.delete("/api/projects/:id", async (request) => {
    const { id } = IdParamSchema.parse(request.params);
    return service.deleteProject(id);
  });

  server.post("/api/projects/:id/export", async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const archive = await service.exportProjectArchive(id);
    return reply
      .header("content-type", archive.contentType)
      .header("content-disposition", `attachment; filename="${archive.filename}"`)
      .send(Buffer.from(archive.bytes));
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

  server.post("/api/projects/:id/packs/import", async (request) => {
    const { id } = IdParamSchema.parse(request.params);
    return service.importPack(id, await parseImportRequestPayload(request));
  });

  server.get("/api/packs/:packId/source.json", async (request, reply) => {
    const { packId } = PackParamsSchema.parse(request.params);
    const source = await service.getPackSource(packId);
    return reply
      .header("content-type", "application/json; charset=utf-8")
      .header("content-disposition", `attachment; filename="${source.filename}"`)
      .send(JSON.stringify(source.pack, null, 2));
  });

  server.get("/api/packs/:packId/versions/:version/source.json", async (request, reply) => {
    const { packId, version } = PackVersionParamsSchema.parse(request.params);
    const source = await service.getPackVersionSource(packId, version);
    return reply
      .header("content-type", "application/json; charset=utf-8")
      .header("content-disposition", `attachment; filename="${source.filename}"`)
      .send(JSON.stringify(source.pack, null, 2));
  });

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
    return service.updateEntity(packId, request.body);
  });

  server.post("/api/packs/:packId/entities", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return service.createEntity(packId, request.body);
  });

  server.delete("/api/packs/:packId/entities", async (request) => {
    const { packId } = PackParamsSchema.parse(request.params);
    return service.deleteEntity(packId, request.body);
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

  server.get("/api/runs/:id/generation-trace", async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const trace = await service.getGenerationTrace(id);
    if (trace === undefined) {
      return reply.code(404).send({ error: `Generation trace for run ${id} was not found.` });
    }
    return { trace };
  });

  server.get("/api/runs/:id/generation-trace.json", async (request, reply) => {
    const { id } = IdParamSchema.parse(request.params);
    const trace = await service.getGenerationTrace(id);
    if (trace === undefined) {
      return reply.code(404).send({ error: `Generation trace for run ${id} was not found.` });
    }
    return reply
      .header("content-type", "application/json; charset=utf-8")
      .header("content-disposition", `attachment; filename="${id}_generation_trace.json"`)
      .send(JSON.stringify(trace, null, 2));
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
    const { projectId, packId } = ListQuerySchema.parse(request.query);
    return service.buildPackState({
      ...(projectId === undefined ? {} : { projectId }),
      ...(packId === undefined ? {} : { packId })
    });
  });

  server.get("/api/ops", async () => service.buildOpsSnapshot(env.S3_BUCKET));

  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof ProductHttpError) {
      return reply.code(error.statusCode).send({
        error: error.message,
        ...(error.details ?? {})
      });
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

async function parseImportRequestPayload(request: FastifyRequest): Promise<unknown> {
  if (!request.isMultipart()) {
    return request.body;
  }
  const file = await request.file();
  if (file === undefined) {
    throw new ProductHttpError(400, "Import upload must include one campaign file.");
  }
  const fields = file.fields as Record<string, { value?: unknown }>;
  const filename = file.filename;
  const fileKind = detectImportFileKind(filename, file.mimetype);
  let bytes: Buffer;
  try {
    bytes = await file.toBuffer();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import file could not be read.";
    if (message.toLowerCase().includes("maxfilesize") || message.toLowerCase().includes("too large")) {
      throw new ProductHttpError(413, `Import file exceeds ${String(maxImportFileBytes)} bytes.`);
    }
    throw new ProductHttpError(400, message);
  }
  if (bytes.byteLength > maxImportFileBytes) {
    throw new ProductHttpError(413, `Import file exceeds ${String(maxImportFileBytes)} bytes.`);
  }

  if (fileKind === "json") {
    return {
      source: bytes.toString("utf8"),
      dryRun: formBoolean(fields.dryRun?.value, true),
      mode: formString(fields.mode?.value) ?? "create_new_pack",
      targetPackId: formString(fields.targetPackId?.value),
      filename,
      fileKind
    };
  }

  let files;
  try {
    files = readStoredZip(bytes);
  } catch (error) {
    throw new ProductHttpError(400, error instanceof Error ? error.message : "ZIP import failed.");
  }
  const content = files.find((item) => item.path === "content_pack.json" || item.path.endsWith("/content_pack.json"));
  if (content === undefined) {
    throw new ProductHttpError(422, "ZIP import must contain content_pack.json.");
  }
  return {
    source: content.body,
    dryRun: formBoolean(fields.dryRun?.value, true),
    mode: formString(fields.mode?.value) ?? "create_new_pack",
    targetPackId: formString(fields.targetPackId?.value),
    filename,
    fileKind,
    manifestSummary: {
      fileCount: files.length,
      paths: files.map((item) => item.path)
    }
  };
}

async function parseProjectArchiveRequestPayload(request: FastifyRequest): Promise<unknown> {
  if (!request.isMultipart()) {
    return request.body;
  }
  const file = await request.file();
  if (file === undefined) {
    throw new ProductHttpError(400, "Project archive import must include one archive file.");
  }
  const fields = file.fields as Record<string, { value?: unknown }>;
  const filename = file.filename;
  const fileKind = detectImportFileKind(filename, file.mimetype);
  let bytes: Buffer;
  try {
    bytes = await file.toBuffer();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Project archive file could not be read.";
    if (message.toLowerCase().includes("maxfilesize") || message.toLowerCase().includes("too large")) {
      throw new ProductHttpError(413, `Project archive exceeds ${String(maxImportFileBytes)} bytes.`);
    }
    throw new ProductHttpError(400, message);
  }
  if (bytes.byteLength > maxImportFileBytes) {
    throw new ProductHttpError(413, `Project archive exceeds ${String(maxImportFileBytes)} bytes.`);
  }
  if (fileKind === "json") {
    return {
      source: bytes.toString("utf8"),
      dryRun: formBoolean(fields.dryRun?.value, true),
      filename,
      fileKind
    };
  }

  let files;
  try {
    files = readStoredZip(bytes);
  } catch (error) {
    throw new ProductHttpError(400, error instanceof Error ? error.message : "Project archive ZIP import failed.");
  }
  return {
    source: { files },
    dryRun: formBoolean(fields.dryRun?.value, true),
    filename,
    fileKind,
    manifestSummary: {
      fileCount: files.length,
      paths: files.map((item) => item.path)
    }
  };
}

function detectImportFileKind(filename: string, mimetype: string): "json" | "zip" {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json") || mimetype === "application/json" || mimetype === "text/json") {
    return "json";
  }
  if (lower.endsWith(".zip") || mimetype === "application/zip" || mimetype === "application/x-zip-compressed") {
    return "zip";
  }
  throw new ProductHttpError(415, "Import upload must be a .json or .zip file.");
}

function formString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function formBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value !== "string") return fallback;
  return value === "true" || value === "1";
}

function buildOpenApiDocument() {
  const idParam = {
    name: "id",
    in: "path",
    required: true,
    schema: { type: "string", minLength: 1 }
  };
  const packIdParam = {
    name: "packId",
    in: "path",
    required: true,
    schema: { type: "string", minLength: 1 }
  };
  const versionParam = {
    name: "version",
    in: "path",
    required: true,
    schema: { type: "integer", minimum: 1 }
  };
  const exportIdParam = {
    name: "exportId",
    in: "path",
    required: true,
    schema: { type: "string", minLength: 1 }
  };
  const packIdQuery = {
    name: "packId",
    in: "query",
    required: false,
    schema: { type: "string", minLength: 1 }
  };
  const projectIdQuery = {
    name: "projectId",
    in: "query",
    required: false,
    schema: { type: "string", minLength: 1 }
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "Frontier Forge Product API",
      version: "0.2.0"
    },
    paths: {
      "/health": {
        get: operation("Health check", {}, response("200", "Ready health payload", "Health"), response("503", "Degraded health payload", "Health"))
      },
      "/api/projects": {
        get: operation("List projects", {}, response("200", "Project list", "ProjectsResponse")),
        post: operation("Create project", request("ProjectInput"), response("200", "Created project", "ProjectResponse"), errorResponses())
      },
      "/api/projects/import": {
        post: operation("Import project archive", request("ProjectArchiveImportRequest"), response("200", "Project archive import preview or commit", "ProjectArchiveImportResponse"), errorResponses("400", "409", "422"))
      },
      "/api/projects/{id}": {
        get: operation("Get project", { parameters: [idParam] }, response("200", "Project", "ProjectResponse"), notFoundResponse()),
        patch: operation("Update project", { parameters: [idParam], requestBody: request("ProjectInput") }, response("200", "Updated project", "ProjectResponse"), errorResponses()),
        delete: operation("Delete project", { parameters: [idParam] }, response("200", "Deleted project", "ProjectDeletionResponse"), errorResponses("404", "503"))
      },
      "/api/projects/{id}/export": {
        post: {
          ...operation("Export project archive ZIP", { parameters: [idParam] }, {}, notFoundResponse()),
          responses: {
            "200": {
              description: "Project archive ZIP",
              content: { "application/zip": { schema: { type: "string", format: "binary" } } }
            },
            ...notFoundResponse()
          }
        }
      },
      "/api/projects/{id}/packs": {
        get: operation("List project packs", { parameters: [idParam] }, response("200", "Pack list", "PacksResponse"))
      },
      "/api/projects/{id}/packs/import": {
        post: operation("Import campaign source", { parameters: [idParam], requestBody: request("ImportPackRequest") }, response("200", "Import preview or commit", "ImportPackResponse"), errorResponses("400", "404", "409", "422"))
      },
      "/api/packs": {
        get: operation("List packs", { parameters: [projectIdQuery] }, response("200", "Pack list", "PacksResponse")),
        post: operation("Generate pack", request("GenerationRequest"), response("200", "Generated pack", "PackWorkflowResponse"), errorResponses("422", "503"))
      },
      "/api/packs/generate": {
        post: operation("Generate pack", request("GenerationRequest"), response("200", "Generated pack", "PackWorkflowResponse"), errorResponses("422", "503"))
      },
      "/api/packs/{packId}/source.json": {
        get: {
          ...operation("Download editable campaign source", { parameters: [packIdParam] }, {}, notFoundResponse()),
          responses: {
            "200": {
              description: "Editable content pack JSON",
              content: { "application/json": { schema: ref("ContentPack") } }
            },
            ...notFoundResponse()
          }
        }
      },
      "/api/packs/{packId}": {
        get: operation("Get pack", { parameters: [packIdParam] }, response("200", "Pack", "PackResponse"), notFoundResponse()),
        patch: operation("Replace pack content", { parameters: [packIdParam], requestBody: request("ContentPack") }, response("200", "Updated pack", "PackResponse"), errorResponses())
      },
      "/api/packs/{packId}/entities": {
        patch: operation("Update one pack entity", { parameters: [packIdParam], requestBody: request("EntityUpdate") }, response("200", "Updated pack", "EntityMutationResponse"), errorResponses("404")),
        post: operation("Create one pack entity", { parameters: [packIdParam], requestBody: request("EntityCreate") }, response("200", "Updated pack", "EntityMutationResponse"), errorResponses("404", "409")),
        delete: operation("Delete one pack entity", { parameters: [packIdParam], requestBody: request("EntityDelete") }, response("200", "Updated pack", "EntityMutationResponse"), errorResponses("404"))
      },
      "/api/packs/{packId}/versions": {
        get: operation("List pack versions", { parameters: [packIdParam] }, response("200", "Pack versions", "VersionsResponse"), notFoundResponse())
      },
      "/api/packs/{packId}/versions/{version}/source.json": {
        get: {
          ...operation("Download editable campaign version source", { parameters: [packIdParam, versionParam] }, {}, notFoundResponse()),
          responses: {
            "200": {
              description: "Editable content pack version JSON",
              content: { "application/json": { schema: ref("ContentPack") } }
            },
            ...notFoundResponse()
          }
        }
      },
      "/api/packs/{packId}/validate": {
        post: operation("Validate pack", { parameters: [packIdParam] }, response("200", "Validation report", "ValidationResponse"), notFoundResponse())
      },
      "/api/packs/{packId}/repair": {
        post: operation("Repair pack", { parameters: [packIdParam] }, response("200", "Repair result", "RepairResponse"), errorResponses("404", "409"))
      },
      "/api/packs/{packId}/simulate": {
        post: operation("Simulate pack", { parameters: [packIdParam], requestBody: request("SimulationRequest") }, response("200", "Simulation summary", "SimulationResponse"), errorResponses("404", "400"))
      },
      "/api/packs/{packId}/approve": {
        post: operation("Approve pack", { parameters: [packIdParam], requestBody: request("ApprovalInput") }, response("200", "Approved pack", "PackResponse"), errorResponses("404", "409"))
      },
      "/api/packs/{packId}/export": {
        post: operation("Export pack ZIP", { parameters: [packIdParam] }, response("200", "Export result", "ExportWorkflowResponse"), errorResponses("404", "409", "503"))
      },
      "/api/runs": {
        get: operation("List runs", { parameters: [packIdQuery] }, response("200", "Run list", "RunsResponse"))
      },
      "/api/runs/{id}": {
        get: operation("Get run", { parameters: [idParam] }, response("200", "Run", "RunResponse"), notFoundResponse())
      },
      "/api/runs/{id}/events": {
        get: {
          ...operation("Stream run events", { parameters: [idParam] }, {
            "200": {
              description: "Server-sent run event",
              content: { "text/event-stream": { schema: { type: "string" } } }
            }
          }, notFoundResponse()),
          responses: {
            "200": {
              description: "Server-sent run event",
              content: { "text/event-stream": { schema: { type: "string" } } }
            },
            ...notFoundResponse()
          }
        }
      },
      "/api/runs/{id}/generation-trace": {
        get: operation("Get sanitized generation trace", { parameters: [idParam] }, response("200", "Generation trace", "GenerationTraceResponse"), notFoundResponse())
      },
      "/api/runs/{id}/generation-trace.json": {
        get: {
          ...operation("Download sanitized generation trace JSON", { parameters: [idParam] }, {}, notFoundResponse()),
          responses: {
            "200": {
              description: "Sanitized generation trace JSON",
              content: { "application/json": { schema: ref("GenerationTrace") } }
            },
            ...notFoundResponse()
          }
        }
      },
      "/api/exports": {
        get: operation("List exports", { parameters: [packIdQuery] }, response("200", "Export list", "ExportsResponse"))
      },
      "/api/exports/{exportId}/download": {
        get: {
          ...operation("Download export ZIP", { parameters: [exportIdParam] }, {}, notFoundResponse()),
          responses: {
            "200": {
              description: "Canonical ZIP export",
              content: { "application/zip": { schema: { type: "string", format: "binary" } } }
            },
            ...notFoundResponse(),
            ...errorResponses("503")
          }
        }
      },
      "/api/workspace": {
        get: operation("Get editor workspace state", { parameters: [projectIdQuery, packIdQuery] }, response("200", "Workspace state", "WorkspaceResponse"))
      },
      "/api/ops": {
        get: operation("Get operational snapshot", {}, response("200", "Operations snapshot", "OpsResponse"))
      }
    },
    components: {
      schemas: {
        ErrorResponse: objectSchema({
          error: { type: "string" },
          provider: { type: "string" },
          traceId: { type: "string" },
          traceAvailable: { type: "boolean" },
          attemptCount: { type: "integer", minimum: 0 },
          finalFailureStage: { type: "string" },
          failureKind: { type: "string" },
          validationIssues: { type: "array", items: { type: "object", additionalProperties: true } },
          attemptSummaries: { type: "array", items: ref("GenerationAttemptSummary") },
          stageSummaries: { type: "array", items: ref("GenerationStageSummary") }
        }, ["error"]),
        ValidationErrorResponse: objectSchema({
          error: { type: "string" },
          issues: { type: "array", items: { type: "object", additionalProperties: true } }
        }, ["error", "issues"]),
        Health: objectSchema({
          status: { type: "string", enum: ["ok", "degraded"] },
          service: { type: "string" },
          environment: { type: "string" },
          schema: { type: "object", additionalProperties: true },
          dependencies: { type: "object", additionalProperties: true },
          ai: { type: "object", additionalProperties: true }
        }, ["status", "service", "environment", "schema", "dependencies", "ai"]),
        ProjectInput: objectSchema({
          id: { type: "string" },
          name: { type: "string", minLength: 3, maxLength: 120 },
          worldBible: { type: "string", maxLength: 4000 },
          styleBible: { type: "string", maxLength: 4000 }
        }, ["name"]),
        Project: recordSchema(),
        PackRecord: recordSchema(),
        PackVersion: recordSchema(),
        Run: objectSchema({
          id: { type: "string" },
          type: { type: "string", enum: ["generation", "validation", "simulation", "export"] },
          status: { type: "string", enum: ["queued", "running", "succeeded", "failed"] },
          progress: { type: "integer", minimum: 0, maximum: 100 },
          detail: { type: "string" },
          error: { type: "string" },
          stale: { type: "boolean" },
          staleReason: { type: "string" }
        }, ["id", "type", "status", "progress", "detail"]),
        ExportSummary: objectSchema({
          id: { type: "string" },
          packId: { type: "string" },
          filename: { type: "string" },
          contentType: { type: "string", enum: ["application/zip"] },
          size: { type: "integer", minimum: 0 },
          manifest: ref("ExportManifest"),
          createdAt: { type: "string", format: "date-time" },
          downloadUrl: { type: "string" }
        }, ["id", "packId", "filename", "contentType", "size", "manifest", "createdAt", "downloadUrl"]),
        ExportManifest: recordSchema(),
        AdventureBrief: objectSchema({
          title: { type: "string" },
          premise: { type: "string" },
          tone: { type: "string" },
          playerLevel: { type: "integer" },
          targetRunMinutes: { type: "integer" },
          mode: { type: "string", enum: ["new", "regenerate"], default: "new" },
          packId: { type: "string" }
        }, ["title", "premise", "tone", "playerLevel", "targetRunMinutes"]),
        GenerationSettings: objectSchema({
          targetNodeCount: { type: "integer", minimum: 3, maximum: 20 },
          targetActivityCount: { type: "integer", minimum: 3, maximum: 40 },
          targetClueCount: { type: "integer", minimum: 3, maximum: 40 },
          targetFinaleCount: { type: "integer", minimum: 1, maximum: 8 },
          mustInclude: { type: "string" },
          avoid: { type: "string" },
          designNotes: { type: "string" }
        }),
        GenerationRequest: objectSchema({
          projectId: { type: "string" },
          mode: { type: "string", enum: ["new", "regenerate"], default: "new" },
          packId: { type: "string" },
          brief: ref("AdventureBrief"),
          title: { type: "string" },
          premise: { type: "string" },
          tone: { type: "string" },
          playerLevel: { type: "integer" },
          targetRunMinutes: { type: "integer" },
          generationSettings: ref("GenerationSettings")
        }),
        ImportPackRequest: objectSchema({
          source: { oneOf: [{ type: "object", additionalProperties: true }, { type: "string" }] },
          dryRun: { type: "boolean", default: true },
          mode: { type: "string", enum: ["create_new_pack", "new_version_existing"] },
          targetPackId: { type: "string" },
          filename: { type: "string" }
        }, ["source"]),
        ProjectArchiveImportRequest: objectSchema({
          source: { oneOf: [{ type: "object", additionalProperties: true }, { type: "string" }] },
          dryRun: { type: "boolean", default: true },
          filename: { type: "string" },
          fileKind: { type: "string", enum: ["json", "zip"] }
        }, ["source"]),
        ProjectArchiveImportResponse: recordSchema(),
        ProjectDeletionResponse: objectSchema({
          projectId: { type: "string" },
          deletedPackIds: { type: "array", items: { type: "string" } },
          deletedRunIds: { type: "array", items: { type: "string" } },
          deletedExportObjectKeys: { type: "array", items: { type: "string" } }
        }, ["projectId", "deletedPackIds", "deletedRunIds", "deletedExportObjectKeys"]),
        ChangeSummary: objectSchema({
          changed: { type: "boolean" },
          comparedToPackId: { type: "string" },
          summary: { type: "string" },
          counts: { type: "object", additionalProperties: { type: "integer" } },
          deltas: { type: "object", additionalProperties: { type: "integer" } },
          addedNodeTitles: { type: "array", items: { type: "string" } },
          removedNodeTitles: { type: "array", items: { type: "string" } },
          renamedNodeTitles: { type: "array", items: { type: "string" } }
        }, ["changed", "summary", "counts", "deltas", "addedNodeTitles", "removedNodeTitles", "renamedNodeTitles"]),
        ContentPack: recordSchema(),
        EntityUpdate: objectSchema({
          entityKind: { type: "string" },
          entityId: { type: "string" },
          body: { type: "object", additionalProperties: true }
        }, ["entityKind", "entityId", "body"]),
        EntityCreate: objectSchema({
          entityKind: { type: "string" },
          body: { type: "object", additionalProperties: true }
        }, ["entityKind", "body"]),
        EntityDelete: objectSchema({
          entityKind: { type: "string" },
          entityId: { type: "string" },
          body: { type: "object", additionalProperties: true }
        }, ["entityKind", "entityId"]),
        EntityMutationResponse: objectSchema({
          pack: ref("PackRecord"),
          validationReport: ref("ValidationReport")
        }, ["pack", "validationReport"]),
        SimulationRequest: objectSchema({ runs: { type: "integer", minimum: 1, maximum: 500, default: 50 } }),
        ApprovalInput: objectSchema({ comment: { type: "string" } }),
        ValidationReport: recordSchema(),
        SimulationSummary: recordSchema(),
        GenerationAttemptSummary: objectSchema({
          attempt: { type: "integer", minimum: 1 },
          status: { type: "string", enum: ["succeeded", "repaired", "failed"] },
          failureKind: { type: "string" },
          message: { type: "string" },
          issueCodes: { type: "array", items: { type: "string" } },
          issueMessages: { type: "array", items: { type: "string" } },
          repairApplied: { type: "boolean" },
          repairSummary: { type: "array", items: { type: "string" } },
          failureStage: { type: "string" }
        }, ["attempt", "status", "message", "issueCodes", "issueMessages", "repairApplied", "repairSummary"]),
        GenerationStageSummary: objectSchema({
          stage: { type: "string" },
          status: { type: "string", enum: ["succeeded", "repaired", "failed"] },
          attemptCount: { type: "integer", minimum: 1 },
          issueCodes: { type: "array", items: { type: "string" } },
          repairApplied: { type: "boolean" },
          message: { type: "string" },
          checkpointId: { type: "string" }
        }, ["stage", "status", "attemptCount", "issueCodes", "repairApplied", "message"]),
        GenerationTrace: recordSchema(),
        GenerationTraceResponse: objectSchema({ trace: ref("GenerationTrace") }, ["trace"]),
        ProjectResponse: objectSchema({ project: ref("Project") }, ["project"]),
        ProjectsResponse: objectSchema({ projects: arrayOf("Project") }, ["projects"]),
        PackResponse: objectSchema({ pack: ref("PackRecord") }, ["pack"]),
        PacksResponse: objectSchema({ packs: arrayOf("PackRecord") }, ["packs"]),
        PackWorkflowResponse: objectSchema({
          run: ref("Run"),
          pack: ref("PackRecord"),
          version: ref("PackVersion"),
          createdNewPack: { type: "boolean" },
          changedSummary: ref("ChangeSummary"),
          provider: { type: "string" },
          workflowVersion: { type: "string" },
          generationMode: { type: "string", enum: ["staged"] },
          durationMs: { type: "integer", minimum: 0 },
          appliedSettings: ref("GenerationSettings"),
          settingsWarnings: { type: "array", items: { type: "string" } },
          traceId: { type: "string" },
          traceAvailable: { type: "boolean" },
          finalFailureStage: { type: "string" },
          attemptCount: { type: "integer", minimum: 1 },
          repairApplied: { type: "boolean" },
          repairSummary: { type: "array", items: { type: "string" } },
          attemptSummaries: { type: "array", items: ref("GenerationAttemptSummary") },
          stageSummaries: { type: "array", items: ref("GenerationStageSummary") }
        }, ["run", "pack", "version", "createdNewPack", "changedSummary", "provider", "workflowVersion", "generationMode", "durationMs", "appliedSettings", "settingsWarnings", "attemptCount", "repairApplied", "repairSummary", "attemptSummaries", "stageSummaries"]),
        ImportPackResponse: objectSchema({
          dryRun: { type: "boolean" },
          mode: { type: "string" },
          fileKind: { type: "string", enum: ["json", "zip"] },
          manifestSummary: objectSchema({
            fileCount: { type: "integer", minimum: 0 },
            paths: { type: "array", items: { type: "string" } }
          }, ["fileCount", "paths"]),
          projectId: { type: "string" },
          targetPackId: { type: "string" },
          incomingPackId: { type: "string" },
          resolvedPackId: { type: "string" },
          createdNewPack: { type: "boolean" },
          validationReport: ref("ValidationReport"),
          conflicts: { type: "array", items: { type: "string" } },
          warnings: { type: "array", items: { type: "string" } },
          changedSummary: ref("ChangeSummary"),
          diffSummary: ref("ChangeSummary"),
          canCommit: { type: "boolean" },
          commitBlockedReason: { type: "string" },
          pack: ref("PackRecord"),
          version: ref("PackVersion")
        }, ["dryRun", "mode", "fileKind", "projectId", "incomingPackId", "resolvedPackId", "createdNewPack", "validationReport", "conflicts", "warnings", "changedSummary", "diffSummary", "canCommit"]),
        VersionsResponse: objectSchema({ versions: arrayOf("PackVersion") }, ["versions"]),
        ValidationResponse: objectSchema({ run: ref("Run"), pack: ref("PackRecord"), validationReport: ref("ValidationReport") }, ["run", "pack", "validationReport"]),
        RepairResponse: objectSchema({ run: ref("Run"), pack: ref("PackRecord"), validationReport: ref("ValidationReport"), applied: { type: "array", items: { type: "string" } } }, ["run", "pack", "validationReport", "applied"]),
        SimulationResponse: objectSchema({ run: ref("Run"), pack: ref("PackRecord"), simulationSummary: ref("SimulationSummary") }, ["run", "pack", "simulationSummary"]),
        ExportWorkflowResponse: objectSchema({ run: ref("Run"), pack: ref("PackRecord"), export: ref("ExportSummary") }, ["run", "pack", "export"]),
        RunsResponse: objectSchema({ runs: arrayOf("Run") }, ["runs"]),
        RunResponse: objectSchema({ run: ref("Run") }, ["run"]),
        ExportsResponse: objectSchema({ exports: arrayOf("ExportSummary") }, ["exports"]),
        WorkspaceResponse: recordSchema(),
        OpsResponse: recordSchema()
      }
    }
  };
}

function operation(summary: string, options: Record<string, unknown>, ...responses: Array<Record<string, unknown>>) {
  const mergedResponses: Record<string, unknown> = {};
  for (const item of responses) {
    Object.assign(mergedResponses, item);
  }
  return {
    summary,
    ...options,
    responses: mergedResponses
  };
}

function response(status: string, description: string, schemaName: string) {
  return {
    [status]: {
      description,
      content: {
        "application/json": {
          schema: ref(schemaName)
        }
      }
    }
  };
}

function request(schemaName: string) {
  return {
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: ref(schemaName)
        }
      }
    }
  };
}

function errorResponses(...statuses: string[]) {
  const selected = statuses.length === 0 ? ["400"] : statuses;
  return Object.fromEntries(
    selected.map((status) => [
      status,
      {
        description: status === "400" ? "Invalid request" : "Classified error",
        content: {
          "application/json": {
            schema: ref(status === "400" ? "ValidationErrorResponse" : "ErrorResponse")
          }
        }
      }
    ])
  );
}

function notFoundResponse() {
  return errorResponses("404");
}

function ref(schemaName: string) {
  return { $ref: `#/components/schemas/${schemaName}` };
}

function arrayOf(schemaName: string) {
  return { type: "array", items: ref(schemaName) };
}

function objectSchema(properties: Record<string, unknown>, required: readonly string[] = []) {
  return {
    type: "object",
    properties,
    ...(required.length === 0 ? {} : { required }),
    additionalProperties: false
  };
}

function recordSchema() {
  return { type: "object", additionalProperties: true };
}
