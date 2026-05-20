import { readEnv } from "./env.js";
import { startBullMqWorker } from "./job-queue.js";
import { writeOpsLog } from "./observability.js";

const env = readEnv();

writeOpsLog({
  event: "worker.started",
  environment: env.NODE_ENV,
  databaseConfigured: Boolean(env.DATABASE_URL),
  redisConfigured: Boolean(env.REDIS_URL),
  objectStorageConfigured: Boolean(env.S3_ENDPOINT),
  bucket: env.S3_BUCKET,
  aiProvider: "gemini",
  geminiApiKeyConfigured: Boolean(env.GEMINI_API_KEY),
  generationModel: env.DEFAULT_GENERATION_MODEL,
  criticModel: env.DEFAULT_CRITIC_MODEL,
  embeddingModel: env.EMBEDDING_MODEL
});

const worker = startBullMqWorker(env);

const heartbeat = setInterval(() => {
  writeOpsLog({ event: "worker.heartbeat", environment: env.NODE_ENV });
}, 30_000);

process.on("SIGTERM", () => {
  clearInterval(heartbeat);
  void worker.close().then(() => {
    process.exit(0);
  });
});
