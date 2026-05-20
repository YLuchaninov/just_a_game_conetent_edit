import { readEnv } from "./env.js";
import { startBullMqWorker } from "./job-queue.js";

const env = readEnv();

console.log("frontier-forge-worker starting", {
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
  console.log("frontier-forge-worker heartbeat", {
    at: new Date().toISOString()
  });
}, 30_000);

process.on("SIGTERM", () => {
  clearInterval(heartbeat);
  void worker.close().then(() => {
    process.exit(0);
  });
});
