import { resolve } from "node:path";
import { loadEnvFile } from "node:process";

import { z } from "zod";

const EnvBaseSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "staging", "production"])
    .default("development"),
  API_HOST: z.string().min(1).default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default(""),
  DATABASE_URL: z
    .string()
    .url()
    .default("postgresql://frontier:frontier@localhost:5432/frontier_forge"),
  REDIS_URL: z.string().url().default("redis://localhost:6379"),
  S3_ENDPOINT: z.string().url().default("http://localhost:9000"),
  S3_ACCESS_KEY_ID: z.string().min(1).default("minio"),
  S3_SECRET_ACCESS_KEY: z.string().min(1).default("minio123"),
  S3_BUCKET: z.string().min(1).default("frontier-forge"),
  S3_REGION: z.string().min(1).default("us-east-1"),
  GEMINI_API_KEY: z.string().default(""),
  DEFAULT_GENERATION_MODEL: z.string().min(1).default("gemini-2.5-pro"),
  DEFAULT_CRITIC_MODEL: z.string().min(1).default("gemini-2.5-flash"),
  EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-001")
});

const EnvSchema = EnvBaseSchema.superRefine((value, context) => {
  if (value.NODE_ENV === "test") {
    return;
  }

  const requiredProductFields = [
    "S3_ENDPOINT",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "S3_BUCKET",
    "S3_REGION",
    "GEMINI_API_KEY"
  ] as const;

  for (const field of requiredProductFields) {
    if (value[field].trim().length === 0 || value[field] === "replace_me") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: `${field} is required for development/staging/production product stack.`
      });
    }
  }

  if (
    (value.NODE_ENV === "staging" || value.NODE_ENV === "production") &&
    value.CORS_ORIGINS.trim().length === 0
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["CORS_ORIGINS"],
      message: "CORS_ORIGINS is required for staging/production product stack."
    });
  }
});

const localCorsOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://0.0.0.0:3000"
];

export type AppEnv = z.infer<typeof EnvBaseSchema>;

export function readEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  loadLocalEnvFile(source);
  return EnvSchema.parse(source);
}

export function getAllowedCorsOrigins(env: Pick<AppEnv, "CORS_ORIGINS" | "NODE_ENV">): string[] {
  const configured = env.CORS_ORIGINS
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (configured.length > 0) {
    return configured;
  }

  if (env.NODE_ENV === "development" || env.NODE_ENV === "test") {
    return localCorsOrigins;
  }

  return [];
}

function loadLocalEnvFile(source: NodeJS.ProcessEnv): void {
  if (source !== process.env) {
    return;
  }

  const candidates = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env")
  ];
  const checked = new Set<string>();

  for (const candidate of candidates) {
    if (checked.has(candidate)) {
      continue;
    }
    checked.add(candidate);

    try {
      loadEnvFile(candidate);
      return;
    } catch (error) {
      if (isMissingFileError(error)) {
        continue;
      }
      throw error;
    }
  }
}

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
