import { defineConfig, devices } from "@playwright/test";

const useExistingProductStack = process.env.PRODUCT_TEST_STACK === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: {
    timeout: 10_000
  },
  use: {
    baseURL: "http://127.0.0.1:3000",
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
          command: "NODE_ENV=test pnpm --dir ../.. dev:api",
          url: "http://127.0.0.1:4000/health",
          reuseExistingServer: true,
          timeout: 60_000
        },
        {
          command: "pnpm --dir ../.. dev:editor",
          url: "http://127.0.0.1:3000",
          reuseExistingServer: true,
          timeout: 60_000
        }
        ]
      })
});
