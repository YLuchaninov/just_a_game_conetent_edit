import {
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  type S3Client
} from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";

import { createMinioExportStorage } from "./export-storage.js";

function createMockS3Client() {
  const objects = new Map<string, Uint8Array>();

  const send = vi.fn((command: unknown) => {
    if (command instanceof HeadBucketCommand) {
      return Promise.resolve({});
    }

    if (command instanceof PutObjectCommand) {
      const key = command.input.Key;
      if (key === undefined) {
        throw new Error("Missing key");
      }
      objects.set(key, command.input.Body as Uint8Array);
      return Promise.resolve({});
    }

    if (command instanceof GetObjectCommand) {
      const key = command.input.Key;
      const bytes = key === undefined ? undefined : objects.get(key);
      if (bytes === undefined) {
        throw Object.assign(new Error("Not Found"), { name: "NotFound" });
      }
      return Promise.resolve({
        Body: {
          transformToByteArray: () => Promise.resolve(bytes)
        }
      });
    }

    if (command instanceof HeadObjectCommand) {
      const key = command.input.Key;
      const bytes = key === undefined ? undefined : objects.get(key);
      if (bytes === undefined) {
        throw Object.assign(new Error("Not Found"), { name: "NotFound" });
      }
      return Promise.resolve({ ContentLength: bytes.byteLength });
    }

    if (command instanceof ListObjectsV2Command) {
      const prefix = command.input.Prefix ?? "";
      return Promise.resolve({
        Contents: [...objects.entries()]
          .filter(([key]) => key.startsWith(prefix))
          .map(([Key, bytes]) => ({ Key, Size: bytes.byteLength, LastModified: new Date("2026-05-20T00:00:00.000Z") }))
      });
    }

    throw new Error("Unexpected S3 command");
  });

  return {
    client: { send } as unknown as S3Client,
    send,
    objects
  };
}

describe("MinIO export storage", () => {
  it("stores, reads, heads, lists, and health-checks objects through the S3 contract", async () => {
    const mock = createMockS3Client();
    const storage = createMinioExportStorage({
      endpoint: "http://minio:9000",
      region: "us-east-1",
      accessKeyId: "minio",
      secretAccessKey: "minio123",
      bucket: "frontier-forge",
      client: mock.client
    });

    const bytes = new Uint8Array([1, 2, 3, 4]);
    await storage.putObject("exports/test.zip", bytes);

    await expect(storage.getObject("exports/test.zip")).resolves.toEqual(bytes);
    await expect(storage.headObject("exports/test.zip")).resolves.toEqual({
      key: "exports/test.zip",
      size: 4
    });
    await expect(storage.listObjects("exports/")).resolves.toEqual([
      {
        key: "exports/test.zip",
        lastModified: "2026-05-20T00:00:00.000Z",
        size: 4
      }
    ]);
    await expect(storage.getHealth()).resolves.toEqual({
      status: "ready",
      detail: "MinIO bucket frontier-forge is reachable."
    });

    expect(mock.objects.get("exports/test.zip")).toEqual(bytes);
    expect(mock.send).toHaveBeenCalledWith(expect.any(PutObjectCommand));
  });

  it("returns undefined for missing objects", async () => {
    const mock = createMockS3Client();
    const storage = createMinioExportStorage({
      endpoint: "http://minio:9000",
      region: "us-east-1",
      accessKeyId: "minio",
      secretAccessKey: "minio123",
      bucket: "frontier-forge",
      client: mock.client
    });

    await expect(storage.getObject("exports/missing.zip")).resolves.toBeUndefined();
    await expect(storage.headObject("exports/missing.zip")).resolves.toBeUndefined();
  });
});
