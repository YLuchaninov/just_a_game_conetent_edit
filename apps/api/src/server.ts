import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";

import { getHealthSchemaSummary } from "@frontier-forge/schemas";

import { getAllowedCorsOrigins, type AppEnv } from "./env.js";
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

  const allowedCorsOrigins = getAllowedCorsOrigins(env);
  void server.register(cors, {
    origin: allowedCorsOrigins.length > 0 ? allowedCorsOrigins : false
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
      "/api/projects/{id}": {
        get: operation("Get project", { parameters: [idParam] }, response("200", "Project", "ProjectResponse"), notFoundResponse()),
        patch: operation("Update project", { parameters: [idParam], requestBody: request("ProjectInput") }, response("200", "Updated project", "ProjectResponse"), errorResponses())
      },
      "/api/projects/{id}/packs": {
        get: operation("List project packs", { parameters: [idParam] }, response("200", "Pack list", "PacksResponse"))
      },
      "/api/packs": {
        get: operation("List packs", { parameters: [projectIdQuery] }, response("200", "Pack list", "PacksResponse")),
        post: operation("Generate pack", request("AdventureBrief"), response("200", "Generated pack", "PackWorkflowResponse"), errorResponses("422", "503"))
      },
      "/api/packs/generate": {
        post: operation("Generate pack", request("AdventureBrief"), response("200", "Generated pack", "PackWorkflowResponse"), errorResponses("422", "503"))
      },
      "/api/packs/{packId}": {
        get: operation("Get pack", { parameters: [packIdParam] }, response("200", "Pack", "PackResponse"), notFoundResponse()),
        patch: operation("Replace pack content", { parameters: [packIdParam], requestBody: request("ContentPack") }, response("200", "Updated pack", "PackResponse"), errorResponses())
      },
      "/api/packs/{packId}/entities": {
        patch: operation("Update one pack entity", { parameters: [packIdParam], requestBody: request("EntityUpdate") }, response("200", "Updated pack", "PackResponse"), errorResponses("404"))
      },
      "/api/packs/{packId}/versions": {
        get: operation("List pack versions", { parameters: [packIdParam] }, response("200", "Pack versions", "VersionsResponse"), notFoundResponse())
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
        get: operation("Get editor workspace state", { parameters: [packIdQuery] }, response("200", "Workspace state", "WorkspaceResponse"))
      },
      "/api/ops": {
        get: operation("Get operational snapshot", {}, response("200", "Operations snapshot", "OpsResponse"))
      }
    },
    components: {
      schemas: {
        ErrorResponse: objectSchema({ error: { type: "string" } }, ["error"]),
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
          error: { type: "string" }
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
          targetRunMinutes: { type: "integer" }
        }, ["title", "premise", "tone", "playerLevel", "targetRunMinutes"]),
        ContentPack: recordSchema(),
        EntityUpdate: objectSchema({
          entityKind: { type: "string" },
          entityId: { type: "string" },
          body: { type: "object", additionalProperties: true }
        }, ["entityKind", "entityId", "body"]),
        SimulationRequest: objectSchema({ runs: { type: "integer", minimum: 1, maximum: 500, default: 50 } }),
        ApprovalInput: objectSchema({ comment: { type: "string" } }),
        ValidationReport: recordSchema(),
        SimulationSummary: recordSchema(),
        ProjectResponse: objectSchema({ project: ref("Project") }, ["project"]),
        ProjectsResponse: objectSchema({ projects: arrayOf("Project") }, ["projects"]),
        PackResponse: objectSchema({ pack: ref("PackRecord") }, ["pack"]),
        PacksResponse: objectSchema({ packs: arrayOf("PackRecord") }, ["packs"]),
        PackWorkflowResponse: objectSchema({ run: ref("Run"), pack: ref("PackRecord") }, ["run", "pack"]),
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
