import { expect, test } from "@playwright/test";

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

test("creates, validates, simulates, approves, and exports a pack", async ({ page }) => {
  await page.goto("/?section=generation");
  await expect(page.getByRole("heading", { name: "Generation studio" })).toBeVisible();

  await page.getByRole("button", { name: /Generate Gemini draft/i }).click();
  await expect(page.getByRole("heading", { name: "Graph-first authoring surface" })).toBeVisible();
  await expect(page.locator(".react-flow__node")).toHaveCount(7);

  await page.getByRole("link", { name: /Validation/i }).click();
  await page.getByRole("button", { name: /Validate/i }).click();
  await expect(page.getByText("pass").first()).toBeVisible();

  await page.getByRole("link", { name: /Entities/i }).click();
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
  await expect(page.getByRole("link", { name: /Download .*\.zip/i })).toBeVisible();

  await page.getByRole("link", { name: /Ops/i }).click();
  await expect(page.getByText(/Prompt registry/i)).toBeVisible();
  await expect(page.getByText(/frontier-forge-prompts/i)).toBeVisible();
});
