import { test } from "node:test"
import { randomUUID } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import Database from "better-sqlite3"
import assert from "node:assert/strict"
import { fixture } from "./helpers.js"
import { findRetailers, select, totals } from "../packages/shared/collection.js"
import { Store } from "../apps/server/src/db.js"
import { household } from "../apps/server/src/directory.js"
import {
  defaults,
  id,
  type Card,
  type Category,
  type Household,
  type Retailer,
} from "../packages/shared/schema.js"

test("multi-store cards are saved once, search by their stores and survive backups", async (t) => {
  const { admin } = await fixture(t)
  const list = async () => (await admin.get("/api/v1/retailers")).body as Retailer[]
  const shops = await list()
  const shop = (slug: string) => shops.find((r) => r.slug === slug)!
  const garden = shop("olive-garden"),
    wings = shop("buffalo-wild-wings"),
    kroger = shop("kroger")
  const define = (name: string, accepts: string[]) =>
    admin.post("/api/v1/retailers").send({
      name,
      categoryId: garden.categoryId,
      color: "#112233",
      siteUrl: null,
      balanceUrl: null,
      assetId: null,
      accepts,
    })
  const darden = (await define("Darden", [garden.id, wings.id]).expect(201)).body.id as string
  for (const accepts of [[garden.id, garden.id], [randomUUID()], [darden]])
    await define("Broken", accepts).expect(422)
  // No list inside a list, and no list on a store that another list already holds.
  const route = "/api/v1/retailers/"
  await admin
    .patch(route + garden.id)
    .send({ accepts: [kroger.id] })
    .expect(422)
  await admin
    .patch(route + darden)
    .send({ accepts: [darden] })
    .expect(422)
  // A retired store stays on lists that have it, but cannot be added to others.
  await admin
    .patch(route + wings.id)
    .send({ retired: true })
    .expect(200)
  await admin
    .patch(route + darden)
    .send({ accepts: [wings.id, garden.id] })
    .expect(200)
  await define("Late", [wings.id]).expect(422)

  const open = async (retailerId: string, balance: number) =>
    (
      await admin
        .post("/api/v1/cards")
        .send({
          retailerId,
          requestId: randomUUID(),
          balance,
          lastFour: "0024",
          notes: "",
          location: "",
          type: "physical",
          ownerId: null,
          acquired: null,
          expires: null,
        })
        .expect(201)
    ).body as Card
  // Stores on the list decide the category, whatever was asked for.
  const grouped = (await admin.get("/api/v1/categories")).body.find(
    (c: Category) => c.seed === "category-stores",
  ) as Category
  assert.equal((await list()).find((r) => r.id === darden)!.categoryId, grouped.id)
  await admin
    .delete("/api/v1/categories/" + grouped.id)
    .send({ to: garden.categoryId })
    .expect(422)
  await admin
    .patch("/api/v1/categories/" + grouped.id)
    .send({ name: "Other name" })
    .expect(422)
  const multi = await open(darden, 500)
  const single = await open(garden.id, 100)
  const h = async () => (await admin.get("/api/v1/household")).body as Household
  assert.equal(totals(await h()).retailers, 2)
  const found = async (f: Partial<typeof defaults>) =>
    select(await h(), { ...defaults, ...f }).flatMap((g) => g.cards.map((c) => c.id))
  for (const search of ["olive garden", "bw3", "darden", "bw3 0024"])
    assert.ok((await found({ search })).includes(multi.id), search)
  assert.deepEqual(await found({ search: "bw3" }), [multi.id])
  assert.deepEqual(await found({ category: grouped.id }), [multi.id])
  assert.equal((await found({})).length, 2)
  // The store itself ranks ahead of the card that merely accepts it.
  assert.deepEqual(
    findRetailers((await h()).retailers, "olive").map((r) => r.id),
    [garden.id, darden],
  )
  const listedBy = await admin.get("/api/v1/cards?category=" + grouped.id)
  assert.equal(listedBy.body[0].cards[0].id, multi.id)

  const { body: file } = await admin.get("/api/v1/backups/export").expect(200)
  const restore = async (backup: object) => {
    const { body } = await admin.post("/api/v1/backups/validate").send(backup).expect(200)
    await admin
      .post("/api/v1/backups/restore")
      .send({ file: backup, token: body.token, confirm: "RESTORE" })
      .expect(200)
  }
  const stores = async () => (await list()).find((r) => r.id === darden)!.accepts
  await admin
    .patch(route + darden)
    .send({ accepts: [] })
    .expect(200)
  await restore(file)
  assert.deepEqual(await stores(), [wings.id, garden.id])
  for (const accepts of [[randomUUID()], [darden]]) {
    const broken = structuredClone(file)
    broken.retailers.find((r: Retailer) => r.id === darden).accepts = accepts
    await admin.post("/api/v1/backups/validate").send(broken).expect(422)
  }
  const listed = structuredClone(file)
  listed.cards[0].alsoAt = [kroger.id]
  await admin.post("/api/v1/backups/validate").send(listed).expect(422)
  const old = structuredClone(file)
  old.version = 2
  for (const c of old.cards) c.original = 900
  // A backup from before the category existed gets it back.
  old.categories = old.categories.filter((c: Category) => c.seed !== "category-stores")
  for (const r of old.retailers) {
    if (r.categoryId === grouped.id) r.categoryId = garden.categoryId
    delete r.aliases
    delete r.accepts
  }
  await restore(old)
  assert.ok((await list()).find((r) => r.id === wings.id)!.aliases!.includes("BW3"))
  assert.deepEqual(await stores(), [])
  assert.ok((await h()).cards.some((c) => c.id === single.id))
  assert.ok((await h()).categories.some((c) => c.seed === "category-stores"))
})

test("stores listed on single cards become saved multi-store cards", () => {
  const dir = mkdtempSync(join(tmpdir(), "stack-"))
  const raw = new Database(join(dir, "cardstack.sqlite"))
  for (let i = 1; i <= 10; i++)
    raw.exec(readFileSync("migrations/" + String(i).padStart(3, "0") + ".sql", "utf8"))
  const [main, other, category] = [randomUUID(), randomUUID(), randomUUID()]
  raw.exec("pragma user_version=10")
  raw.prepare("insert into categories values (?,'Dining','dining','coffee',0,null)").run(category)
  const shop = raw.prepare(
    "insert into retailers (id,name,normalized,slug,categoryId,color) values (?,?,?,?,?,'#112233')",
  )
  shop.run(main, "Main", "main", "main", category)
  shop.run(other, "Other store", "other store", "other-store", category)
  const card = raw.prepare(
    "insert into cards (id,retailerId,alsoAt,balance,type,location,notes,version,createdAt,updatedAt) values (?,?,?,100,'physical','','',1,'now','now')",
  )
  const list = JSON.stringify([other])
  card.run("first", main, list)
  card.run("second", main, list)
  card.run("plain", main, "[]")
  raw.close()
  const s = new Store(dir)
  const upgraded = household(s)
  const made = upgraded.retailers.find((r) => r.name === "Main multi-store")!
  assert.equal(upgraded.categories.find((c) => c.id === made.categoryId)!.name, "Multi-store")
  assert.equal(id.parse(made.id), made.id)
  assert.deepEqual(made.accepts, [main, other])
  assert.deepEqual(
    upgraded.cards.map((c) => [c.id, c.retailerId]),
    [
      ["first", made.id],
      ["plain", main],
      ["second", made.id],
    ],
  )
  s.raw.close()
  rmSync(dir, { recursive: true })
})

test("a card can be added with an unknown balance and set later", async (t) => {
  const { admin } = await fixture(t)
  const shops = (await admin.get("/api/v1/retailers")).body as Retailer[]
  const card = {
    retailerId: shops[0].id,
    balance: 0,
    balanceUnknown: true,
    lastFour: "0031",
    notes: "",
    location: "",
    type: "physical",
    ownerId: null,
    acquired: null,
    expires: null,
  }
  const open = (fields: object) =>
    admin.post("/api/v1/cards").send({ ...card, requestId: randomUUID(), ...fields })
  await open({ balance: 500 }).expect(422)
  const first = (await open({}).expect(201)).body as Card
  const second = (await open({}).expect(201)).body as Card
  assert.equal(first.balanceUnknown, true)
  const post = (uid: string, kind: string, amount: number) =>
    admin
      .post("/api/v1/cards/" + uid + "/" + kind)
      .send({ version: 1, requestId: randomUUID(), amount })
  await post(first.id, "purchase", 100).expect(422)
  await post(first.id, "reload", 100).expect(422)
  const set = (await post(first.id, "adjust", 2500).expect(200)).body as Card
  assert.deepEqual([set.balance, set.balanceUnknown], [2500, false])
  const empty = (await post(second.id, "adjust", 0).expect(200)).body as Card
  assert.deepEqual([empty.balance, empty.balanceUnknown], [0, false])
  await open({}).expect(201)
  const { body: file } = await admin.get("/api/v1/backups/export").expect(200)
  const { body: plan } = await admin.post("/api/v1/backups/validate").send(file).expect(200)
  await admin
    .post("/api/v1/backups/restore")
    .send({ file, token: plan.token, confirm: "RESTORE" })
    .expect(200)
  const after = (await admin.get("/api/v1/household")).body as Household
  assert.equal(after.cards.filter((c) => c.balanceUnknown).length, 1)
})
