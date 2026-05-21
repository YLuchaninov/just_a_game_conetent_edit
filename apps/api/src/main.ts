import { createDrizzleProductRepository, createInMemoryProductRepository } from "@frontier-forge/db";
import { createGeminiAdapter, generateDeterministicPack } from "@frontier-forge/generator-core";

import { readEnv } from "./env.js";
import { createInMemoryExportStorage, createMinioExportStorage } from "./export-storage.js";
import { createBullMqJobQueue, createInlineJobQueue } from "./job-queue.js";
import { opsEvent } from "./observability.js";
import { createProductService } from "./product-service.js";
import { buildServer } from "./server.js";

const env = readEnv();
const database =
  env.NODE_ENV === "test"
    ? {
        repository: createInMemoryProductRepository(),
        close: () => Promise.resolve()
      }
    : createDrizzleProductRepository(env.DATABASE_URL);
const queue = env.NODE_ENV === "test" ? createInlineJobQueue() : createBullMqJobQueue(env);
const storage =
  env.NODE_ENV === "test"
    ? createInMemoryExportStorage(env.S3_BUCKET)
    : createMinioExportStorage({
        endpoint: env.S3_ENDPOINT,
        region: env.S3_REGION,
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        bucket: env.S3_BUCKET
      });
const generator =
  env.NODE_ENV === "test"
    ? {
        kind: "deterministic" as const,
        generatePack(brief: Parameters<typeof generateDeterministicPack>[0], context?: { readonly settings?: Parameters<typeof generateDeterministicPack>[1] }) {
          return Promise.resolve(generateDeterministicPack(brief, context?.settings));
        }
      }
    : createGeminiAdapter({
        apiKey: env.GEMINI_API_KEY,
        model: env.DEFAULT_GENERATION_MODEL
      });
const service = createProductService(database.repository, queue, storage, generator);
const server = buildServer(env, service);

try {
  await server.listen({
    host: env.API_HOST,
    port: env.API_PORT
  });
  server.log.info(opsEvent({
    event: "api.started",
    environment: env.NODE_ENV,
    host: env.API_HOST,
    port: env.API_PORT,
    databaseMode: env.NODE_ENV === "test" ? "memory" : "postgres",
    queueMode: queue.mode,
    storageMode: storage.mode,
    aiProvider: generator.kind
  }));
} catch (error) {
  server.log.error(error);
  process.exitCode = 1;
}

const close = async () => {
  await queue.close();
  await database.close();
  await server.close();
};

process.on("SIGTERM", () => {
  void close().then(() => {
    process.exit(0);
  });
});
