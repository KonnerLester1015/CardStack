import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import express from "express"
import { readFileSync } from "node:fs"
let workerRevision = 0
import { Store } from "../apps/server/src/db"
import { application } from "../apps/server/src/app"
import type { Server } from "node:http"
let db: Store, server: Server
test.beforeEach(async ({ baseURL }) => {
  db = new Store(".tmp/e2e-" + randomUUID())
  await new Promise<void>((resolve, reject) => {
    const app = express()
    app.get("/sw.js", (_req, res) =>
      res
        .type("application/javascript")
        .send(readFileSync("dist/web/sw.js", "utf8") + "\n// " + workerRevision),
    )
    app.use(application(db, baseURL!, process.env.E2E_SECRET!))
    server = app.listen(Number(new URL(baseURL!).port), "127.0.0.1", (e) =>
      e ? reject(e) : resolve(),
    )
  })
})
test.afterEach(() => {
  server.close()
  db.raw.close()
})
test("household, ledger, responsive shell, offline privacy, expiry and logout", async ({
  page,
  context,
}) => {
  const password = randomUUID(),
    errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const snapshot = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const db = indexedDB.open("cardstack")
          db.onsuccess = () => {
            const read = db.result.transaction("private").objectStore("private").get("snapshot")
            read.onsuccess = () => {
              db.result.close()
              resolve(read.result ?? null)
            }
          }
        }),
    )
  await page.goto("/")
  await page.getByLabel("One-time setup secret").fill(process.env.E2E_SECRET!)
  await page.getByLabel("Username").fill("Alex")
  await page.getByLabel("New password").fill(password)
  await button("Create administrator").click()
  await expect(page.getByText("Add a gift card to start tracking balances.")).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await button("Add gift card").click()
  await page.keyboard.press("Tab")
  await expect(page.locator("dialog :focus")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  for (const [retailer, balance, number] of [
    ["Target", "40.25", "0024"],
    ["Starbucks", "18", "0031"],
    ["Steam", "65", "0042"],
    ["Target", "55", "0045"],
  ]) {
    await button("Add gift card").click()
    await page.getByRole("combobox", { name: "Retailer", exact: true }).click()
    const search = page.getByRole("combobox", { name: "Search retailer" })
    await search.fill(retailer.toUpperCase())
    await search.press("Enter")
    await page.getByLabel("Available balance").fill(balance)
    await page.getByLabel("Last four").fill(number)
    await page.getByLabel("Location").fill("Kitchen drawer")
    await page.getByLabel("Notes").fill("private memo")
    await button("Save gift card").click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
  }
  await page.getByRole("navigation").getByText("Collection").click()
  await page.locator(".groups summary").filter({ hasText: "Target" }).click()
  await page.getByText(/•••• 0024/).click()
  await button("Record purchase").click()
  await page.getByLabel("Amount").fill("10.25")
  await page.locator("dialog dialog").getByRole("button", { name: "Record purchase" }).click()
  await expect(page.getByText("$30.00", { exact: true })).toBeVisible()
  await expect(page.getByText("Purchase recorded.")).toHaveCount(0, { timeout: 10000 })
  for (const width of [320, 375, 390, 1280]) {
    await page.setViewportSize({ width, height: 860 })
    await fits()
    await button("Home").click()
    await expect(page.getByText("$168.00", { exact: true })).toBeVisible()
    await fits()
    await page.mouse.move(0, 0)
    await expect(page.locator(".event")).toHaveCount(5)
    if (!process.env.WEBKIT_TEST && (width === 390 || width === 1280))
      await page.screenshot({
        path: "docs/images/dashboard-" + width + ".png",
        fullPage: width === 1280,
      })
    await page.getByRole("navigation").getByText("Collection").click()
  }
  // Phones scroll only the content, so the bar cannot drift with the document.
  await page.setViewportSize({ width: 375, height: 420 })
  await button("Home").click()
  const main = page.locator("main")
  await main.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  expect(await main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect(
    await page.evaluate(() => ({
      document: document.documentElement.scrollHeight <= innerHeight,
      gap: innerHeight - document.querySelector("aside")!.getBoundingClientRect().bottom,
    })),
  ).toEqual({ document: true, gap: 0 })
  await page.getByRole("navigation").getByText("Collection").click()
  expect(await main.evaluate((el) => el.scrollTop)).toBe(0)
  await page.setViewportSize({ width: 375, height: 812 })
  await button("Account").click()
  await button("dark").click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  await page.getByRole("switch", { name: "Offline access" }).click()
  await button("Cancel").click()
  expect(await snapshot()).toBeNull()
  await page.getByRole("switch", { name: "Offline access" }).click()
  await expect(page.getByText("Trusted devices only")).toBeVisible()
  await button("Enable offline access").click()
  await expect(button("Clear offline data")).toBeVisible()
  const stored = JSON.stringify(await snapshot())
  expect(stored).toContain("0024")
  expect(stored).not.toMatch(/Kitchen|memo|location|notes|password|hash|actorName/)
  const paths = await page.evaluate(async () => {
    const urls = []
    for (const key of await caches.keys())
      for (const req of await (await caches.open(key)).keys()) urls.push(req.url)
    return urls
  })
  expect(paths.length).toBeGreaterThan(2)
  expect(paths.every((p) => !p.includes("/api/"))).toBeTruthy()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText("Offline · Read only")).toBeVisible()
  await page.getByLabel("Search cards").fill("0024")
  await expect(page.getByText("1 card · $30.00")).toBeVisible()
  await expect(button("Add gift card")).toHaveCount(0)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const db = indexedDB.open("cardstack")
        db.onsuccess = () => {
          const tx = db.result.transaction("private", "readwrite"),
            store = tx.objectStore("private")
          const read = store.get("snapshot")
          read.onsuccess = () => store.put({ ...read.result, at: 1 }, "snapshot")
          tx.oncomplete = () => {
            db.result.close()
            resolve()
          }
        }
      }),
  )
  await page.reload()
  await expect(button("Retry")).toBeVisible()
  expect(await snapshot()).toBeNull()
  await context.setOffline(false)
  await button("Account").click()
  await page.getByRole("switch", { name: "Offline access" }).click()
  await expect(page.getByText("Trusted devices only")).toBeVisible()
  await button("Enable offline access").click()
  await expect(button("Clear offline data")).toBeVisible()
  await button("Sign out").click()
  await expect(button("Sign in")).toBeVisible()
  expect(await snapshot()).toBeNull()
  await page.getByLabel("Username").fill("alex")
  await page.getByLabel("Password").fill(password)
  await button("Sign in").click()
  await button("Account").click()
  await page.getByRole("switch", { name: "Offline access" }).click()
  await expect(page.getByText("Trusted devices only")).toBeVisible()
  await button("Enable offline access").click()
  await expect(button("Clear offline data")).toBeVisible()
  const origin = new URL(page.url()).origin
  const post = (name: string, data: object) =>
    page.request.post("/api/v1/" + name, { headers: { Origin: origin }, data })
  const other = { username: "kim", password: randomUUID() }
  expect((await post("users", { ...other, role: "user" })).ok()).toBe(true)
  expect((await post("auth/login", other)).ok()).toBe(true)
  await page.reload()
  await expect(page.getByText("Change temporary password")).toBeVisible()
  expect(await snapshot()).toBeNull()
  await page.getByLabel("Current password").fill(other.password)
  await page.getByLabel("New password").fill(randomUUID())
  await button("Change password").click()
  await button("Account").click()
  await page.getByRole("switch", { name: "Offline access" }).click()
  await expect(page.getByText("Trusted devices only")).toBeVisible()
  await button("Enable offline access").click()
  await expect(button("Clear offline data")).toBeVisible()
  await context.clearCookies()
  await page.reload()
  await expect(button("Sign in")).toBeVisible()
  expect(await snapshot()).toBeNull()
  workerRevision++
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update()
  })
  await expect(button("Update now")).toBeVisible({ timeout: 10000 })
  await button("Update now").click()
  await expect(button("Update now")).toHaveCount(0, { timeout: 10000 })
  expect(errors).toEqual([])
})
test("custom retailer, card edits, purchase by balance, preferences and backup preview", async ({
  page,
  baseURL,
}) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const setup = await page.request.post("/api/v1/setup", {
    headers: { Origin: baseURL! },
    data: {
      username: "jules",
      password: randomUUID(),
      currency: "USD",
      secret: process.env.E2E_SECRET,
    },
  })
  expect(setup.ok()).toBe(true)
  await page.goto("/")
  await button("Add gift card").click()
  await page.getByRole("combobox", { name: "Retailer", exact: true }).click()
  await button("Create custom retailer").click()
  await page.getByLabel("Retailer name").fill("Neighborhood cafe")
  await page.getByRole("combobox", { name: "Category", exact: true }).click()
  await page.getByRole("option", { name: "Dining", exact: true }).click()
  const website = page.getByLabel("Website", { exact: true })
  await website.fill("not a website")
  await button("Save retailer").click()
  await expect(website).toBeFocused()
  await expect(website).toHaveAccessibleDescription(/Enter a valid website address/)
  await website.fill("example.com")
  await expect(website).not.toHaveAttribute("aria-invalid", "true")
  await button("Save retailer").click()
  await expect(page.getByText("Neighborhood cafe")).toBeVisible()
  await expect(page.getByRole("button", { name: "$10", exact: true })).toBeVisible()
  await page.getByLabel("Available balance").fill("3.505")
  await button("Save gift card").click()
  await expect(page.getByRole("alert")).toContainText("decimal places")
  await page.getByLabel("Available balance").fill("350")
  await button("Save gift card").click()
  await page.getByRole("button", { name: /Dining/ }).click()
  await expect(page.getByRole("combobox", { name: "Category", exact: true })).toContainText(
    "Dining",
  )
  // Phones have no layout choice; wider screens keep it.
  await expect(button("List")).toBeHidden()
  await page.setViewportSize({ width: 1280, height: 844 })
  await button("List").click()
  const open = async () => {
    const group = page.locator(".groups details")
    if (!(await group.evaluate((el) => el.hasAttribute("open"))))
      await group.locator("summary").click()
    await group.locator(".cardrow").click()
  }
  await open()
  await button("Edit").click()
  await page.getByLabel("Last four").fill("0090")
  await button("Save changes").click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  // A retailer with a list of stores is a multi-store card.
  await button("Retailers").click()
  await button("Edit Neighborhood cafe").click()
  await page.getByRole("combobox", { name: "Accepted at", exact: true }).click()
  await page.getByRole("option", { name: "Kroger", exact: true }).click()
  await button("Done").click()
  await button("Save retailer").click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(button("Edit Neighborhood cafe")).toContainText("1 store")
  await button("CardStack home").click()
  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: /Multi-store/ })).toBeVisible()
  await button("Transactions").click()
  await expect(button("Add gift card")).toHaveCount(0)
  // One tap opens a filter and the next applies it.
  await page.getByRole("combobox", { name: "Date", exact: true }).click()
  await page.getByRole("option", { name: "Last 7 days", exact: true }).click()
  await expect(page.locator(".event").first()).toBeVisible()
  await page.getByRole("combobox", { name: "Date", exact: true }).click()
  await page.getByRole("option", { name: "Custom dates", exact: true }).click()
  await expect(page.getByRole("button", { name: "Through", exact: true })).toBeVisible()
  await button("Clear").click()
  await expect(page.getByRole("button", { name: "Through", exact: true })).toHaveCount(0)
  await button("New transaction").click()
  await page.getByRole("combobox", { name: "Card", exact: true }).last().click()
  await page.getByRole("combobox", { name: "Search card" }).fill("0090")
  await page.getByRole("option", { name: /0090/ }).click()
  await expect(page.getByLabel("Amount", { exact: true })).toBeVisible()
  await button("Close").click()
  await page.getByRole("navigation").getByText("Collection").click()
  await page.getByLabel("Search cards").fill("kroger")
  await expect(page.getByText("Accepted at Kroger")).toBeAttached()
  await page.getByLabel("Search cards").fill("")
  await open()
  await expect(button("Archive")).toHaveCount(0)
  await button("Record purchase").click()
  await button("New balance").click()
  await page.getByLabel("New balance", { exact: true }).fill("0")
  await page.locator("dialog dialog").getByRole("button", { name: "Record purchase" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.reload()
  await page.getByRole("navigation").getByText("Collection").click()
  await expect(button("List")).toHaveAttribute("aria-pressed", "true")
  await page.setViewportSize({ width: 390, height: 844 })
  await open()
  await expect(page.locator("dialog").getByText(/•••• 0090/)).toBeVisible()
  await button("Close").click()
  await button("Add gift card").click()
  await page.getByRole("combobox", { name: "Retailer", exact: true }).click()
  await page.getByRole("option", { name: "Chili's", exact: true }).click()
  await page.getByLabel("I don't know the balance").check()
  await expect(page.getByLabel("Available balance")).toHaveCount(0)
  await button("Save gift card").click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  const chilis = page.locator(".groups details", { hasText: "Chili's" })
  await chilis.locator("summary").click()
  await chilis.locator(".cardrow").click()
  await button("Set balance").click()
  await page.getByLabel("Current balance", { exact: true }).fill("40")
  await page.locator("dialog dialog").getByRole("button", { name: "Set balance" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(chilis.locator(".cardrow")).toContainText("$40.00")
  await expect(page.getByRole("heading", { name: "Dining", exact: true })).toBeVisible()
  // Household card fields and the calendar.
  await button("Account").click()
  await button("Card fields").click()
  await button("Hide Location").click()
  await expect(button("Show Location")).toBeVisible()
  await button("Close").click()
  await button("Home").click()
  await button("Add gift card").click()
  await expect(page.getByLabel("Location")).toHaveCount(0)
  await button("Expiration date").click()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: /^Expiration date, / })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 844 })
  expect(
    await page.locator("dialog[open]").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy()
  await page.setViewportSize({ width: 390, height: 844 })
  await button("Close").click()
  await button("Account").click()
  await button("Card fields").click()
  await button("Show Location").click()
  await expect(button("Hide Location")).toBeVisible()
  await button("Close").click()
  await page.getByText("Replace collection from backup").click()
  const file = await page.request.get("/api/v1/backups/export")
  await page
    .getByLabel("CardStack JSON")
    .setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: await file.body() })
  await button("Validate and preview").click()
  await expect(page.getByText(/2 cards/)).toBeVisible()
  await page.getByLabel("Type RESTORE").fill("RESTORE")
  await button("Replace entire collection").click()
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible()
})
test("appearance contrast, mobile picker keyboard, shortcuts and permanent deletion", async ({
  page,
  baseURL,
}) => {
  const origin = baseURL!
  const setup = await page.request.post("/api/v1/setup", {
    headers: { origin },
    data: {
      username: "Jordan",
      password: randomUUID(),
      secret: process.env.E2E_SECRET,
      currency: "USD",
    },
  })
  expect(setup.ok()).toBeTruthy()
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const fits = async () =>
    expect(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll("dialog[open],.retailer-strip"),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    ).toBeTruthy()
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" })
  await page.goto("/")
  await button("Account").click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  await expect(page.getByText("@Jordan", { exact: false })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 680 })
  for (const theme of ["light", "dark", "system"]) {
    await button(theme).click()
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      theme === "system" ? "dark" : theme,
    )
    for (const accent of ["indigo", "purple", "pink", "blue", "green", "orange", "red", "slate"]) {
      const saved = page.waitForResponse(
        (r) =>
          r.url().endsWith("/preferences") &&
          r.request().method() === "PATCH" &&
          r.request().postData()?.includes(accent) === true,
      )
      await button(accent).click()
      expect((await saved).ok()).toBe(true)
      await expect(button(accent)).toHaveAttribute("aria-pressed", "true")
      await expect(page.locator("html")).toHaveAttribute("data-accent", accent)
      const ratios = await page.evaluate(() => {
        const ctx = document.createElement("canvas").getContext("2d")!
        const lum = (value: string) => {
          ctx.fillStyle = value
          ctx.fillRect(0, 0, 1, 1)
          const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data)
            .map((x) => x / 255)
            .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        // Settings has no navigation item, so mark one to measure the selected style.
        document.querySelector("nav button")!.setAttribute("aria-current", "page")
        return [".preview", "nav [aria-current]"].map((selector) => {
          const style = getComputedStyle(document.querySelector(selector)!)
          const a = lum(style.color),
            b = lum(style.backgroundColor)
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        })
      })
      expect(Math.min(...ratios), theme + " " + accent).toBeGreaterThanOrEqual(4.5)
      await fits()
    }
  }
  await page.reload()
  await expect(page.locator("html")).toHaveAttribute("data-accent", "slate")
  await button("Account").click()
  await page.screenshot({ path: ".tmp/settings.png", fullPage: true })
  // Confirmations stay above an open dialog, and long sheets keep Close in view.
  await button("Household accounts").click()
  await page.getByLabel("Username").fill("casey")
  await page.getByLabel("New password").fill(randomUUID())
  await button("Create account").click()
  await expect(page.locator(".notice:popover-open")).toHaveText("Changes saved.")
  await expect(page.getByRole("dialog")).toBeVisible()
  await button("Close").click()
  await button("Retailers").click()
  await expect(button("New retailer")).toBeVisible()
  const tiles = page.locator(".retailer-tile")
  const all = await tiles.count()
  await page.getByRole("combobox", { name: "Category", exact: true }).click()
  await page.getByRole("option", { name: "Shopping", exact: true }).click()
  await expect(button("Edit Target")).toBeVisible()
  expect(await tiles.count()).toBeLessThan(all)
  await fits()
  await page.screenshot({ path: ".tmp/retailers.png" })
  await button("Clear").click()
  await expect(tiles).toHaveCount(all)
  await fits()
  await button("Home").click()
  await button("Add gift card").click()
  const retailer = page.getByRole("combobox", { name: "Retailer", exact: true })
  await expect(page.getByRole("option")).toHaveCount(0)
  // One save attempt reports every missing field.
  await button("Save gift card").click()
  await expect(page.getByText("Choose a retailer first.")).toBeVisible()
  await expect(page.getByLabel("Available balance")).toHaveAttribute("aria-invalid", "true")
  await retailer.press("ArrowDown")
  await page.keyboard.press("Escape")
  await expect(retailer).toBeFocused()
  await retailer.click()
  const search = page.getByRole("combobox", { name: "Search retailer" })
  // The search box holds its place as results change and as the keyboard covers the page.
  const top = async () => Math.round((await search.boundingBox())!.y)
  const keyboard = (height: number) =>
    page.evaluate((height) => {
      const view = window.visualViewport!
      Object.defineProperty(view, "height", { configurable: true, value: innerHeight - height })
      view.dispatchEvent(new Event("resize"))
    }, height)
  const before = await top()
  await keyboard(320)
  expect(await top()).toBe(before)
  await search.fill("target")
  expect(await top()).toBe(before)
  const row = (await page.getByRole("option").first().boundingBox())!
  expect(row.y + row.height).toBeLessThanOrEqual(680 - 320)
  await search.fill("zzzzz")
  expect(await top()).toBe(before)
  await keyboard(0)
  await expect(page.getByText("No matching retailers.")).toBeVisible()
  await search.fill("targte")
  await fits()
  await page.screenshot({ path: ".tmp/retailer.png" })
  await search.press("Home")
  await search.press("Enter")
  await expect(retailer).toContainText("Target")
  await button("$15").click()
  await expect(page.getByLabel("Available balance")).toHaveValue("15")
  await page.getByLabel("Last four").fill("0013")
  await button("Save gift card").click()
  await button("Donut chart").click()
  await expect(page.locator(".donut circle")).toHaveCount(1)
  await page.locator(".retailer-strip button").click()
  await fits()
  await button("Record purchase for Target 0013").click()
  await page.getByLabel("Amount").fill("2")
  await button("Record purchase").click()
  await expect(page.locator(".cardrow")).toContainText("$13.00")
  await page.screenshot({ path: ".tmp/collection.png" })
  await page.locator(".cardrow").click()
  await button("Delete permanently").click()
  await expect(page.getByText(/This card still has/)).toContainText("$13.00")
  await page.getByLabel("Type DELETE").fill("DELETE")
  await page.locator("dialog dialog").getByRole("button", { name: "Delete permanently" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await button("Home").click()
  await expect(page.locator(".amount")).toHaveText("$0.00")
})
