import { Queue, Worker, type JobsOptions } from "bullmq";

import type { AppEnv } from "./env.js";

export type ProductJobName = "generation" | "validation" | "simulation" | "export";

export type ProductJobPayload = {
  readonly runId: string;
  readonly packId?: string;
  readonly detail: string;
};

export type ProductJobQueue = {
  readonly mode: "inline-local" | "bullmq";
  enqueue(name: ProductJobName, payload: ProductJobPayload): Promise<{ readonly id: string }>;
  getQueueSummary(): Promise<readonly QueueSummary[]>;
  close(): Promise<void>;
};

export type QueueSummary = {
  readonly name: ProductJobName;
  readonly status: "ready" | "degraded" | "unavailable";
  readonly queued: number;
  readonly running: number;
  readonly failed: number;
};

const jobNames = ["generation", "validation", "simulation", "export"] as const;
const jobOptions: JobsOptions = {
  attempts: 2,
  backoff: {
    type: "exponential",
    delay: 500
  },
  removeOnComplete: 100,
  removeOnFail: 100
};

export function createInlineJobQueue(): ProductJobQueue {
  const jobs: { readonly name: ProductJobName; readonly payload: ProductJobPayload }[] = [];
  return {
    mode: "inline-local",
    enqueue(name, payload) {
      jobs.push({ name, payload });
      return Promise.resolve({ id: payload.runId });
    },
    getQueueSummary() {
      return Promise.resolve(
        jobNames.map((name) => ({
          name,
          status: "ready" as const,
          queued: jobs.filter((job) => job.name === name).length,
          running: 0,
          failed: 0
        }))
      );
    },
    close() {
      return Promise.resolve();
    }
  };
}

export function createBullMqJobQueue(env: AppEnv): ProductJobQueue {
  const queues = new Map<ProductJobName, Queue<ProductJobPayload>>();
  for (const name of jobNames) {
    queues.set(
      name,
      new Queue<ProductJobPayload>(queueName(name), {
        connection: {
          url: env.REDIS_URL
        }
      })
    );
  }

  return {
    mode: "bullmq",
    async enqueue(name, payload) {
      const queue = requireQueue(queues, name);
      const job = await queue.add(name, payload, jobOptions);
      return { id: job.id ?? payload.runId };
    },
    async getQueueSummary() {
      return Promise.all(
        jobNames.map(async (name) => {
          const queue = requireQueue(queues, name);
          try {
            const counts = await queue.getJobCounts("waiting", "active", "failed");
            return {
              name,
              status: "ready" as const,
              queued: counts.waiting ?? 0,
              running: counts.active ?? 0,
              failed: counts.failed ?? 0
            };
          } catch {
            return {
              name,
              status: "degraded" as const,
              queued: 0,
              running: 0,
              failed: 0
            };
          }
        })
      );
    },
    async close() {
      await Promise.all([...queues.values()].map((queue) => queue.close()));
    }
  };
}

export function startBullMqWorker(env: AppEnv) {
  const workers = jobNames.map(
    (name) =>
      new Worker<ProductJobPayload>(
        queueName(name),
        (job) => Promise.resolve({
            runId: job.data.runId,
            detail: job.data.detail,
            processedAt: new Date().toISOString()
          }),
        {
          connection: {
            url: env.REDIS_URL
          }
        }
      )
  );

  return {
    close: async () => {
      await Promise.all(workers.map((worker) => worker.close()));
    }
  };
}

function queueName(name: ProductJobName): string {
  return `frontier-forge-${name}`;
}

function requireQueue(
  queues: ReadonlyMap<ProductJobName, Queue<ProductJobPayload>>,
  name: ProductJobName
) {
  const queue = queues.get(name);
  if (queue === undefined) {
    throw new Error(`Queue ${name} is not configured.`);
  }
  return queue;
}
