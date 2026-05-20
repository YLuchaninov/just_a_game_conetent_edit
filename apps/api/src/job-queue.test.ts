import { describe, expect, it } from "vitest";

import { createInlineJobQueue } from "./job-queue.js";

describe("product job queue boundary", () => {
  it("records deterministic local jobs with queue summaries", async () => {
    const queue = createInlineJobQueue();

    await queue.enqueue("generation", {
      runId: "run_generation_01",
      detail: "Queued deterministic generation."
    });
    await queue.enqueue("validation", {
      runId: "run_validation_01",
      packId: "singing_mine_pack",
      detail: "Queued validation."
    });

    const summary = await queue.getQueueSummary();

    expect(summary.find((item) => item.name === "generation")).toMatchObject({
      status: "ready",
      queued: 1
    });
    expect(summary.find((item) => item.name === "validation")).toMatchObject({
      status: "ready",
      queued: 1
    });
  });
});
