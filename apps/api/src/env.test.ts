import { describe, expect, it } from "vitest";

import { readEnv } from "./env.js";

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
});
