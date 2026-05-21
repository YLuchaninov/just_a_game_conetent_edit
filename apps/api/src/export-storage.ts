import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig
} from "@aws-sdk/client-s3";

export type ExportStorageMode = "minio" | "memory-test";

export type ExportStorageHealth = {
  readonly status: "ready" | "unavailable";
  readonly detail: string;
};

export type ExportStorageObject = {
  readonly key: string;
  readonly size: number;
  readonly lastModified?: string;
};

export type ExportStorage = {
  readonly mode: ExportStorageMode;
  readonly bucket: string;
  putObject(key: string, bytes: Uint8Array): Promise<void>;
  getObject(key: string): Promise<Uint8Array | undefined>;
  headObject(key: string): Promise<{ readonly key: string; readonly size: number } | undefined>;
  deleteObject(key: string): Promise<void>;
  listObjects(prefix?: string): Promise<readonly ExportStorageObject[]>;
  getHealth(): Promise<ExportStorageHealth>;
};

export type MinioExportStorageConfig = {
  readonly endpoint: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucket: string;
  readonly client?: S3Client;
};

export function createMinioExportStorage(config: MinioExportStorageConfig): ExportStorage {
  const clientConfig: S3ClientConfig = {
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey
    }
  };
  const client = config.client ?? new S3Client(clientConfig);

  return {
    mode: "minio",
    bucket: config.bucket,
    async putObject(key, bytes) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: bytes,
          ContentType: "application/zip"
        })
      );
    },
    async getObject(key) {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: key
          })
        );
        return response.Body === undefined
          ? undefined
          : await response.Body.transformToByteArray();
      } catch (error) {
        if (isMissingObjectError(error)) {
          return undefined;
        }
        throw error;
      }
    },
    async headObject(key) {
      try {
        const response = await client.send(
          new HeadObjectCommand({
            Bucket: config.bucket,
            Key: key
          })
        );
        return {
          key,
          size: response.ContentLength ?? 0
        };
      } catch (error) {
        if (isMissingObjectError(error)) {
          return undefined;
        }
        throw error;
      }
    },
    async deleteObject(key) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: config.bucket,
          Key: key
        })
      );
    },
    async listObjects(prefix = "") {
      const response = await client.send(
        new ListObjectsV2Command({
          Bucket: config.bucket,
          Prefix: prefix
        })
      );
      return (response.Contents ?? []).map((item) => ({
        key: item.Key ?? "",
        size: item.Size ?? 0,
        ...(item.LastModified === undefined
          ? {}
          : { lastModified: item.LastModified.toISOString() })
      }));
    },
    async getHealth() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
        return {
          status: "ready",
          detail: `MinIO bucket ${config.bucket} is reachable.`
        };
      } catch (error) {
        return {
          status: "unavailable",
          detail: error instanceof Error ? error.message : "MinIO health check failed."
        };
      }
    }
  };
}

export function createInMemoryExportStorage(bucket = "frontier-forge-test"): ExportStorage {
  const objects = new Map<string, Uint8Array>();
  return {
    mode: "memory-test",
    bucket,
    putObject(key, bytes) {
      objects.set(key, bytes);
      return Promise.resolve();
    },
    getObject(key) {
      return Promise.resolve(objects.get(key));
    },
    headObject(key) {
      const bytes = objects.get(key);
      return Promise.resolve(bytes === undefined ? undefined : { key, size: bytes.byteLength });
    },
    deleteObject(key) {
      objects.delete(key);
      return Promise.resolve();
    },
    listObjects(prefix = "") {
      return Promise.resolve(
        [...objects.entries()]
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, bytes]) => ({ key, size: bytes.byteLength }))
      );
    },
    getHealth() {
      return Promise.resolve({
        status: "ready",
        detail: `In-memory test bucket ${bucket} is ready.`
      });
    }
  };
}

function isMissingObjectError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const name = error.name;
  return name === "NoSuchKey" || name === "NotFound" || error.message.includes("Not Found");
}
