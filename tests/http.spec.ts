import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import type { Server } from "node:http"
import { Store } from "../apps/server/src/db"
import { application } from "../apps/server/src/app"
// A hostname other than localhost makes the browser treat plain HTTP as an insecure context.
const origin = "http://cardstack.test:18346"
test.skip(!!process.env.WEBKIT_TEST, "Host mapping needs Chromium.")
test.use({
  launchOptions: {
    executablePath: process.env.CHROME_PATH,
    args: ["--host-resolver-rules=MAP cardstack.test 127.0.0.1"],
  },
})
let db: Store, server: Server
test.beforeEach(async () => {
  db = new Store(".tmp/e2e-" + randomUUID())
  const app = application(db, origin, process.env.E2E_SECRET!, undefined, 0, true)
  await new Promise<void>((resolve, reject) => {
    server = app.listen(18346, "127.0.0.1", (e) => (e ? reject(e) : resolve()))
  })
})
test.afterEach(() => {
  server.close()
  db.raw.close()
})
test("cards and purchases work over private HTTP, without offline access", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  await page.goto(origin)
  expect(await page.evaluate(() => isSecureContext)).toBe(false)
  await page.getByLabel("One-time setup secret").fill(process.env.E2E_SECRET!)
  await page.getByLabel("Username").fill("Alex")
  await page.getByLabel("New password").fill(randomUUID())
  await button("Create administrator").click()
  await button("Add gift card").click()
  await page.getByRole("combobox", { name: "Retailer", exact: true }).click()
  const search = page.getByRole("combobox", { name: "Search retailer" })
  await search.fill("Target")
  await search.press("Enter")
  await page.getByLabel("Available balance (USD)").fill("40.25")
  await page.getByLabel("Last four").fill("0024")
  await button("Save gift card").click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.reload()
  await page.getByRole("navigation").getByText("Collection").click()
  await page.locator(".groups summary").filter({ hasText: "Target" }).click()
  await page.getByText(/•••• 0024/).click()
  await button("Record purchase").click()
  await page.getByLabel("Amount").fill("10.25")
  await page.locator("dialog dialog").getByRole("button", { name: "Record purchase" }).click()
  await expect(page.getByRole("button", { name: /0024.*\$30\.00/ })).toBeVisible()
  await page.keyboard.press("Escape")
  await button("Settings").click()
  await expect(page.getByRole("switch", { name: "Offline access" })).toBeDisabled()
  await expect(page.getByText("Unavailable · Requires HTTPS")).toBeVisible()
  expect(errors).toEqual([])
})
