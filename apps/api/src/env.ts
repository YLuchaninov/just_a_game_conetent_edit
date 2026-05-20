import { z } from "zod";

const EnvBaseSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "staging", "production"])
    .default("development"),
  API_HOST: z.string().min(1).default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(4000),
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
});

export type AppEnv = z.infer<typeof EnvBaseSchema>;

export function readEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  return EnvSchema.parse(source);
}
