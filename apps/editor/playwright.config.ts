import { defineConfig, devices } from "@playwright/test";

const useExistingProductStack = process.env.PRODUCT_TEST_STACK === "1";
const isolated = process.env.PRODUCT_TEST_ISOLATED === "1";
const editorPort = isolated ? 3100 : Number(process.env.E2E_EDITOR_PORT ?? 3000);
const apiPort = isolated ? 4100 : Number(process.env.E2E_API_PORT ?? 4000);
const editorUrl = `http://127.0.0.1:${String(editorPort)}`;
const apiUrl = `http://127.0.0.1:${String(apiPort)}`;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: {
    timeout: 10_000
  },
  use: {
    baseURL: editorUrl,
    trace: "retain-on-failure"
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] }
    }
  ],
  ...(useExistingProductStack
    ? {}
    : {
        webServer: [
        {
          command: `NODE_ENV=test API_PORT=${String(apiPort)} CORS_ORIGINS=${editorUrl} pnpm --dir ../.. dev:api`,
          url: `${apiUrl}/health`,
          reuseExistingServer: !isolated,
          timeout: 60_000
        },
        {
          command: `NEXT_PUBLIC_API_BASE_URL=${apiUrl} pnpm --dir ../.. --filter @frontier-forge/editor exec next dev -H 127.0.0.1 -p ${String(editorPort)}`,
          url: editorUrl,
          reuseExistingServer: !isolated,
          timeout: 60_000
        }
        ]
      })
});
