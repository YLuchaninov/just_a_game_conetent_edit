import { describe, expect, it } from "vitest";

import { getAllowedCorsOrigins, readEnv } from "./env.js";

describe("runtime env", () => {
  it("allows test mode without a real Gemini key", () => {
    expect(
      readEnv({
        NODE_ENV: "test",
        GEMINI_API_KEY: ""
      }).GEMINI_API_KEY
    ).toBe("");
  });

  it("requires Gemini and MinIO config for product modes", () => {
    expect(() =>
      readEnv({
        NODE_ENV: "development",
        GEMINI_API_KEY: "",
        S3_ENDPOINT: "http://localhost:9000",
        S3_ACCESS_KEY_ID: "minio",
        S3_SECRET_ACCESS_KEY: "minio123",
        S3_BUCKET: "frontier-forge",
        S3_REGION: "us-east-1"
      })
    ).toThrow("GEMINI_API_KEY is required");

    expect(() =>
      readEnv({
        NODE_ENV: "production",
        GEMINI_API_KEY: "replace_me"
      })
    ).toThrow("GEMINI_API_KEY is required");
  });

  it("requires explicit CORS origins for staging and production", () => {
    expect(() =>
      readEnv({
        NODE_ENV: "production",
        GEMINI_API_KEY: "test-key",
        S3_ENDPOINT: "http://localhost:9000",
        S3_ACCESS_KEY_ID: "minio",
        S3_SECRET_ACCESS_KEY: "minio123",
        S3_BUCKET: "frontier-forge",
        S3_REGION: "us-east-1",
        CORS_ORIGINS: ""
      })
    ).toThrow("CORS_ORIGINS is required");
  });

  it("parses configured CORS origins and keeps local defaults for test/dev", () => {
    expect(
      getAllowedCorsOrigins({
        NODE_ENV: "production",
        CORS_ORIGINS: "https://editor.example.com, https://ops.example.com"
      })
    ).toEqual(["https://editor.example.com", "https://ops.example.com"]);
    expect(getAllowedCorsOrigins({ NODE_ENV: "test", CORS_ORIGINS: "" })).toContain("http://localhost:3000");
    expect(getAllowedCorsOrigins({ NODE_ENV: "development", CORS_ORIGINS: "" })).toContain("http://0.0.0.0:3000");
  });
});
