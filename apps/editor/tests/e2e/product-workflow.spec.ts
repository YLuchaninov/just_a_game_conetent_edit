import { expect, test } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";

test.describe.configure({ mode: "serial" });

test("shows empty workspace and blocked export gates before generation", async ({ page }) => {
  await page.goto("/?section=workspace");
  await expect(page.getByRole("heading", { name: "Graph-first authoring surface" })).toBeVisible();
  await expect(page.getByText("Generate a pack to populate the tree.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Validate" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export blocked" })).toBeDisabled();

  await page.getByRole("link", { name: /Export/i }).click();
  await expect(page.getByText(/Validation/i).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Export blocked" }).last()).toBeDisabled();
});

test("shows structured Gemini generation failure diagnostics", async ({ page }) => {
  await page.route("**/api/packs/generate", async (route) => {
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({
        error: "Gemini generation returned invalid content after 3 attempts. No pack was saved.",
        provider: "gemini",
        runId: "run_generation_failed_trace",
        traceId: "trace_run_generation_failed_trace",
        traceAvailable: true,
        attemptCount: 3,
        finalFailureStage: "content_validation_failed_after_repair",
        failureKind: "content_validation",
        validationIssues: [
          {
            code: "graph.unreachable_node",
            severity: "error",
            message: "Node mine is unreachable.",
            entityId: "mine"
          }
        ],
        attemptSummaries: [
          {
            attempt: 1,
            status: "failed",
            failureKind: "content_validation",
            failureStage: "content_validation_failed_after_repair",
            message: "Gemini content failed validation and repair did not produce a valid pack.",
            issueCodes: ["graph.unreachable_node"],
            issueMessages: ["Node mine is unreachable."],
            repairApplied: false,
            repairSummary: []
          }
        ],
        stageSummaries: [
          {
            stage: "graph_scaffold",
            status: "failed",
            attemptCount: 3,
            issueCodes: ["graph.unreachable_node"],
            repairApplied: false,
            message: "Graph scaffold failed validation after retry feedback.",
            checkpointId: "checkpoint_graph_scaffold_failed"
          }
        ]
      })
    });
  });
  await page.route("**/api/runs/run_generation_failed_trace/generation-trace", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        trace: {
          id: "trace_run_generation_failed_trace",
          runId: "run_generation_failed_trace",
          provider: "gemini",
          model: "gemini-2.5-pro",
          promptTemplateVersion: "gemini-stage-scaffold-v1",
          schemaVersion: "0.4.0",
          settingsHash: "abc123456789",
          projectContextHash: "def123456789",
          createdAt: "2026-05-21T00:00:00.000Z",
          updatedAt: "2026-05-21T00:00:01.000Z",
          finalFailureStage: "content_validation_failed_after_repair",
          finalMessage: "Gemini generation returned invalid content after 3 attempts. No pack was saved.",
          attempts: [
            {
              attempt: 1,
              stage: "graph_scaffold",
              stageAttempt: 3,
              startedAt: "2026-05-21T00:00:00.000Z",
              finishedAt: "2026-05-21T00:00:01.000Z",
              providerStatus: 200,
              latencyMs: 1000,
              inputHash: "input123",
              promptHash: "prompt123",
              promptBytes: 2400,
              outputHash: "output123",
              responseHash: "response123",
              responseBytes: 6400,
              checkpointId: "checkpoint_graph_scaffold_failed",
              parseStatus: "pass",
              schemaStatus: "pass",
              validationStatus: "failed",
              repairStatus: "failed",
              persistenceStatus: "pending",
              failureStage: "content_validation_failed_after_repair",
              failureKind: "content_validation",
              message: "Node mine is unreachable.",
              issues: [{ code: "graph.unreachable_node", severity: "error", message: "Node mine is unreachable.", entityId: "mine", attempt: 1 }],
              repairSummary: []
            }
          ]
        }
      })
    });
  });

  await page.goto("/?section=generation");
  await page.getByRole("button", { name: /Generate new draft/i }).click();
  await expect(page.getByText("generation failed")).toBeVisible();
  await expect(page.getByText("No pack was saved", { exact: true })).toBeVisible();
  await expect(page.getByText(/Stage graph_scaffold: failed/i)).toBeVisible();
  await expect(page.getByText(/Attempt 1: failed/i)).toBeVisible();
  await expect(page.getByText("graph.unreachable_node", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("content_validation_failed_after_repair").first()).toBeVisible();
  await page.getByRole("button", { name: "View generation trace" }).click();
  await expect(page.getByText("gemini / gemini-2.5-pro")).toBeVisible();
  await expect(page.getByText("prompt123")).toBeVisible();
  await expect(page.getByText("checkpoint_graph_scaffold_failed", { exact: true })).toBeVisible();
});

test("creates, validates, simulates, approves, and exports a pack", async ({ page }) => {
  await page.goto("/?section=generation");
  await expect(page.getByRole("heading", { name: "Generation studio" })).toBeVisible();
  await page.getByLabel("Target nodes").fill("8");
  await page.getByLabel("Target activities").fill("12");
  await page.getByLabel("Target clues").fill("10");
  await page.getByLabel("Target finales").fill("4");
  await page.getByLabel("Must include").fill("a silver bell");

  await page.getByRole("button", { name: /Generate new draft/i }).click();
  await expect(page.getByText(/Generated v1/i)).toBeVisible();
  await expect(page.getByText(/8 nodes \/ 12 activities \/ 10 clues \/ 4 finales/i)).toBeVisible();
  await expect(page.getByText("Provider satisfied requested counts.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Workspace" })).toBeVisible();
  await page.getByRole("button", { name: "Workspace" }).click();
  await expect(page.getByRole("heading", { name: "Graph-first authoring surface" })).toBeVisible();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();

  await page.getByRole("link", { name: /Generation/i }).click();
  await page.getByRole("button", { name: /Regenerate current/i }).click();
  await expect(page.getByText(/new version/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Versions" })).toBeVisible();
  await page.getByRole("button", { name: "Versions" }).click();
  await expect(page.getByRole("heading", { name: "Versions and generation diff" })).toBeVisible();
  await expect(page.getByText(/v2/i).first()).toBeVisible();

  await page.getByRole("link", { name: /Projects/i }).click();
  await expect(page.getByRole("heading", { name: "Projects and campaigns" })).toBeVisible();
  await page.getByLabel("Project name", { exact: true }).fill("Local Frontier Forge Project Prod");
  await page.getByRole("button", { name: /Save project/i }).click();
  await expect(page.getByText(/Working: save project/i)).toBeHidden();
  const sourceLink = page.getByRole("link", { name: "Source JSON" }).first();
  await expect(sourceLink).toBeVisible();
  const sourceHref = await sourceLink.getAttribute("href");
  if (sourceHref === null) {
    throw new Error("Source JSON link did not expose an href.");
  }
  const sourceText = await page.evaluate(async (href) => {
    const response = await fetch(href);
    return response.text();
  }, sourceHref);
  const sourcePack = JSON.parse(sourceText) as { nodes: unknown[]; activities: unknown[] };
  expect(sourcePack.nodes).toHaveLength(8);
  expect(sourcePack.activities).toHaveLength(12);
  await page.getByLabel("Campaign source JSON").fill(sourceText);
  await page.getByRole("button", { name: /Preview import/i }).click();
  await expect(page.getByText(/Incoming \/ resolved/i)).toBeVisible();
  await page.getByRole("button", { name: /Commit import/i }).click();
  await expect(page.getByText(/Working: import campaign/i)).toBeHidden();

  await page.getByRole("link", { name: /Validation/i }).click();
  await page.getByRole("button", { name: /Validate/i }).click();
  await expect(page.getByText("pass").first()).toBeVisible();

  await page.getByRole("link", { name: /Entities/i }).click();
  await expect(page.getByLabel("Description")).toBeVisible();
  await page.getByLabel("Description").fill("The broken gate now has a readable trail marker and a clear opening pressure.");
  await page.getByRole("button", { name: /Save entity/i }).click();
  await expect(page.getByText(/Working: save entity/i)).toBeHidden();

  await page.getByRole("button", { name: /Read the tracks/i }).click();
  await page.getByLabel("Label").first().fill("Read the gate and mark the safest trail");
  await page.getByRole("button", { name: /Add effect/i }).first().click();
  await page.getByRole("button", { name: /Save entity/i }).click();
  await expect(page.getByText(/Working: save entity/i)).toBeHidden();

  await page.getByRole("link", { name: /Validation/i }).click();
  await page.getByRole("button", { name: /Validate/i }).click();
  await expect(page.getByText("No validation issues.")).toBeVisible();

  await page.getByRole("link", { name: /Simulation/i }).click();
  await page.getByRole("button", { name: /Run 50 simulations/i }).click();
  await expect(page.getByText("100%").first()).toBeVisible();

  await page.getByRole("link", { name: /Review/i }).click();
  await page.getByRole("button", { name: /Approve pack/i }).click();
  await expect(page.getByText(/Reviewed in the product editor/i)).toBeVisible();

  await page.getByRole("link", { name: /Export/i }).click();
  await page.getByRole("button", { name: /Create ZIP export/i }).click();
  const zipLink = page.getByRole("link", { name: /Download .*\.zip/i });
  await expect(zipLink).toBeVisible();
  await expect(page.getByRole("link", { name: /Download editable campaign JSON/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Download v\d+ JSON/i })).toBeVisible();
  const zipHref = await zipLink.getAttribute("href");
  if (zipHref === null) {
    throw new Error("ZIP download link did not expose an href.");
  }
  const zipBytes = await page.evaluate(async (href) => {
    const response = await fetch(href);
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  }, zipHref);
  const zipPath = join(tmpdir(), `frontier-forge-export-${String(Date.now())}.zip`);
  await writeFile(zipPath, Buffer.from(zipBytes));

  await page.getByRole("link", { name: /Projects/i }).click();
  await page.getByLabel("Upload campaign JSON").setInputFiles(zipPath);
  await page.getByRole("button", { name: /Preview import/i }).click();
  await expect(page.getByText("zip").first()).toBeVisible();
  await page.getByRole("button", { name: /Commit import/i }).click();
  await expect(page.getByText(/Working: import campaign/i)).toBeHidden();

  await page.getByRole("link", { name: /Ops/i }).click();
  await expect(page.getByText(/Prompt registry/i)).toBeVisible();
  await expect(page.getByText(/frontier-forge-prompts/i)).toBeVisible();
});
