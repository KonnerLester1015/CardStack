import { defineConfig, devices } from "@playwright/test"
import { randomUUID } from "node:crypto"
const port = process.env.WEBKIT_TEST ? "18344" : "18345"
const baseURL = "http://127.0.0.1:" + port
process.env.E2E_SECRET ??= randomUUID()
export default defineConfig({
  testDir: "tests",
  outputDir: process.env.WEBKIT_TEST ? ".tmp/webkit-results" : "test-results",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 75000,
  use: {
    baseURL,
    actionTimeout: 10000,
    ...(process.env.WEBKIT_TEST
      ? { ...devices["iPhone 13"], browserName: "webkit" as const }
      : {
          viewport: { width: 390, height: 844 },
          launchOptions: { executablePath: process.env.CHROME_PATH },
        }),
  },
})
