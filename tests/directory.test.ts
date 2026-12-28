import { test } from "node:test"
import { randomUUID } from "node:crypto"
import assert from "node:assert/strict"
import sharp from "sharp"
import { fixture } from "./helpers.js"
import { Store, sql } from "../apps/server/src/db.js"
import { candidates, decode, icon, manifestIcons } from "../apps/server/src/icons.js"
import type { Category, Retailer } from "../packages/shared/schema.js"
import { findRetailers } from "../packages/shared/collection.js"
import { searchScore } from "../packages/shared/search.js"

test("directory reassignment, retirement, USD only and activity pagination", async (t) => {
  const { admin, user } = await fixture(t)
  const getCategories = async () => (await admin.get("/api/v1/categories")).body as Category[]
  const getRetailers = async () => (await admin.get("/api/v1/retailers")).body as Retailer[]
  const cats = await getCategories()
  const other = cats.find((c) => c.name === "Other")!,
    shopping = cats.find((c) => c.name === "Shopping")!
  const target = (await getRetailers()).find((r) => r.slug === "target")!
  await admin
    .delete("/api/v1/categories/" + other.id)
    .send({ to: shopping.id })
    .expect(422)
  await admin
    .delete("/api/v1/categories/" + shopping.id)
    .send({ to: other.id })
    .expect(200)
  assert.ok(!(await getCategories()).find((c) => c.id === shopping.id))
  assert.equal((await getRetailers()).find((r) => r.id === target.id)?.categoryId, other.id)
  const fields = {
    retailerId: target.id,
    ownerId: user.id,
    requestId: randomUUID(),
    acquired: null,
    expires: null,
    lastFour: null,
    type: "unspecified",
    balance: 40,
    location: "",
    notes: "",
  }
  await admin
    .post("/api/v1/cards")
    .send({ ...fields, currency: "JPY" })
    .expect(422)
  const { body: card } = await admin
    .post("/api/v1/cards")
    .send({ ...fields, currency: "USD" })
    .expect(201)
  await admin
    .patch("/api/v1/retailers/" + target.id)
    .send({ retired: true })
    .expect(200)
  await admin
    .post("/api/v1/cards")
    .send({ ...fields, requestId: randomUUID() })
    .expect(422)
  await admin
    .patch("/api/v1/cards/" + card.id)
    .send({ version: 1, location: "Bag" })
    .expect(200)
  const filter = { limit: 1, retailer: target.id, actor: user.id, card: card.id }
  const { body: first } = await admin.get("/api/v1/activity").query(filter).expect(200)
  assert.equal(first.more, true)
  assert.equal(first.events[0].kind, "edit")
  assert.ok(!JSON.stringify(first).includes("Bag"))
  const { body: second } = await admin
    .get("/api/v1/activity")
    .query({ ...filter, page: 2 })
    .expect(200)
  assert.equal(second.events[0].kind, "opening")
  assert.equal(second.more, false)
})

test("retailer websites accept host names and seed blanks once", async (t) => {
  const { admin, s } = await fixture(t)
  const all = (await admin.get("/api/v1/retailers")).body as Retailer[]
  assert.ok(all.every((r) => r.siteUrl?.startsWith("https://")))
  assert.equal(all.find((r) => r.slug === "ace-hardware")?.siteUrl, "https://acehardware.com")
  const other = (await admin.get("/api/v1/categories")).body.find(
    (c: Category) => c.name === "Other",
  )
  const base = { categoryId: other.id, color: "#123456", balanceUrl: null, assetId: null }
  const { body } = await admin
    .post("/api/v1/retailers")
    .send({ ...base, name: "Corner shop", siteUrl: " corner-shop.example.com/gifts " })
    .expect(201)
  const saved = ((await admin.get("/api/v1/retailers")).body as Retailer[]).find(
    (r) => r.id === body.id,
  )
  assert.equal(saved?.siteUrl, "https://corner-shop.example.com/gifts")
  for (const siteUrl of ["not a website", "localhost:8080", "ftp://example.com", "javascript:x"]) {
    const { body: problem } = await admin
      .post("/api/v1/retailers")
      .send({ ...base, name: "Bad " + siteUrl, siteUrl })
      .expect(422)
    assert.equal(problem.error.message, "Enter a valid website address.")
  }
  // Existing installations get catalog websites once; later removals stay removed.
  s.run(sql`update retailers set siteUrl=null where slug='target'`)
  s.run(sql`delete from seeds where key='retailer-sites'`)
  const reopen = () => new Store(s.dir).raw.close()
  reopen()
  assert.equal(
    s.one<{ siteUrl: string }>(sql`select siteUrl from retailers where slug='target'`)?.siteUrl,
    "https://target.com",
  )
  s.run(sql`update retailers set siteUrl=null where slug='target'`)
  reopen()
  assert.equal(
    s.one<{ siteUrl: string }>(sql`select siteUrl from retailers where slug='target'`)?.siteUrl,
    null,
  )
})

test("retailer icons are fetched once per host, cached and limited to known hosts", async (t) => {
  const { admin, s } = await fixture(t)
  const png = await sharp({
    create: { width: 180, height: 180, channels: 4, background: "#c01829" },
  })
    .png()
    .toBuffer()
  let calls = 0
  const fetcher = async (host: string) => {
    calls++
    return host === "acehardware.com" ? decode(png) : null
  }
  const first = await icon(s, "acehardware.com", 30, fetcher)
  assert.equal((await sharp(first!).metadata()).width, 128)
  await icon(s, "acehardware.com", 30, fetcher)
  assert.equal(await icon(s, "missing.example", 30, fetcher), null)
  assert.equal(await icon(s, "missing.example", 30, fetcher), null)
  assert.equal(calls, 2)
  const res = await admin.get("/api/v1/retailers/icons/acehardware.com").expect(200)
  assert.equal(res.type, "image/png")
  assert.match(res.headers["cache-control"], /private/)
  await admin.get("/api/v1/retailers/icons/internal.example").expect(404)
  // Private and literal addresses are refused before any request is made.
  assert.equal(await icon(s, "localhost", 30), null)
  assert.equal(await icon(s, "127.0.0.1", 30), null)
  // With fetching off, stored icons are still served and nothing new is fetched.
  assert.ok(await icon(s, "acehardware.com", 0, fetcher))
  assert.equal(await icon(s, "new.example", 0, fetcher), null)
  assert.equal(calls, 2)
})

test("icon decoding keeps sharp raster icons and rejects tiny or unsupported ones", async () => {
  const frame = (size: number) => {
    const header = Buffer.alloc(40)
    header.writeUInt32LE(40, 0)
    header.writeInt32LE(size, 4)
    header.writeInt32LE(size * 2, 8)
    header.writeUInt16LE(1, 12)
    header.writeUInt16LE(32, 14)
    const pixels = Buffer.alloc(size * size * 4, 0)
    for (let i = 0; i < pixels.length; i += 4) pixels.set([0x29, 0x18, 0xc0, 0xff], i)
    const data = Buffer.concat([header, pixels, Buffer.alloc((size / 8) * size)])
    const dir = Buffer.alloc(22)
    dir.writeUInt16LE(1, 2)
    dir.writeUInt16LE(1, 4)
    dir[6] = size
    dir[7] = size
    dir.writeUInt16LE(32, 12)
    dir.writeUInt32LE(data.length, 14)
    dir.writeUInt32LE(22, 18)
    return Buffer.concat([dir, data])
  }
  const { data, info } = await sharp(await decode(frame(64)))
    .raw()
    .toBuffer({ resolveWithObject: true })
  assert.equal(info.width, 64)
  assert.deepEqual([...data.subarray(0, 4)], [0xc0, 0x18, 0x29, 0xff])
  await assert.rejects(decode(frame(32)))
  await assert.rejects(decode(Buffer.from("<html>not an icon</html>")))
  assert.deepEqual(
    candidates(
      `<link rel="icon" href="/f.ico"><link rel="apple-touch-icon" href="/a.png">
       <link rel="icon" type="image/svg+xml" href="/f.svg"><link rel="manifest" href="/m.json">
       <link sizes="192x192" rel=icon href=http://cdn.example/i.png>`,
      new URL("https://shop.example/"),
    ).map((c) => [c.href.href, c.size, c.kind]),
    [
      ["https://shop.example/f.ico", 0, "raster"],
      ["https://shop.example/a.png", 180, "raster"],
      ["https://shop.example/f.svg", 0, "svg"],
      ["https://shop.example/m.json", 0, "manifest"],
      ["https://cdn.example/i.png", 192, "raster"],
    ],
  )
  assert.deepEqual(
    manifestIcons(
      JSON.stringify({
        icons: [
          { src: "icon-512.png", sizes: "512x512" },
          { src: "icon.svg", type: "image/svg+xml" },
          { src: "javascript:alert(1)" },
        ],
      }),
      new URL("https://shop.example/app/manifest.json"),
    ).map((c) => [c.href.href, c.size]),
    [["https://shop.example/app/icon-512.png", 512]],
  )
  // Retailer SVG icons are drawn to PNG; ones that reach outside the file are refused.
  const circle = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8"/></svg>`,
  )
  assert.equal((await sharp(await decode(circle)).metadata()).width, 128)
  await assert.rejects(
    decode(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///etc/passwd"/></svg>`,
      ),
    ),
  )
})

test("only administrators hide card fields, for the whole household", async (t) => {
  const { admin, client } = await fixture(t)
  const hidden = async () => (await admin.get("/api/v1/household")).body.hidden
  assert.deepEqual(await hidden(), [])
  await admin
    .patch("/api/v1/settings")
    .send({ hidden: ["notes", "owner", "notes"] })
    .expect(200)
  assert.deepEqual(await hidden(), ["notes", "owner"])
  await admin
    .patch("/api/v1/settings")
    .send({ hidden: ["original"] })
    .expect(422)
  await admin.patch("/api/v1/preferences").send({ hidden: [] }).expect(422)
  const member = client(),
    password = randomUUID()
  await admin.post("/api/v1/users").send({ username: "member", role: "user", password }).expect(201)
  await member.post("/api/v1/auth/login").send({ username: "member", password }).expect(200)
  await member
    .post("/api/v1/auth/password")
    .send({ current: password, password: randomUUID() })
    .expect(200)
  await member.patch("/api/v1/settings").send({ hidden: [] }).expect(403)
  const [first] = (await member.get("/api/v1/retailers")).body as Retailer[]
  await member
    .patch("/api/v1/retailers/" + first.id)
    .send({ name: "Renamed by member", retired: true })
    .expect(200)
  await member
    .patch("/api/v1/categories/" + first.categoryId)
    .send({ name: "Nope" })
    .expect(403)
  assert.deepEqual((await member.get("/api/v1/household")).body.hidden, ["notes", "owner"])
  const { body: file } = await admin.get("/api/v1/backups/export").expect(200)
  await admin.patch("/api/v1/settings").send({ hidden: [] }).expect(200)
  const { body: plan } = await admin.post("/api/v1/backups/validate").send(file).expect(200)
  await admin
    .post("/api/v1/backups/restore")
    .send({ file, token: plan.token, confirm: "RESTORE" })
    .expect(200)
  assert.deepEqual(await hidden(), ["notes", "owner"])
})

test("retailer aliases are seeded, editable, preserved and searchable", async (t) => {
  const { admin } = await fixture(t)
  const list = async () => (await admin.get("/api/v1/retailers")).body as Retailer[]
  const bww = (await list()).find((r) => r.slug === "buffalo-wild-wings")!
  assert.equal(findRetailers([bww], "bw3").length, 1)
  const find = async () => (await list()).find((r) => r.id === bww.id)!
  await admin
    .patch("/api/v1/retailers/" + bww.id)
    .send({ aliases: ["Wings"] })
    .expect(200)
  await admin
    .patch("/api/v1/retailers/" + bww.id)
    .send({ color: "#000000" })
    .expect(200)
  assert.deepEqual((await find()).aliases, ["Wings"])
  assert.equal(findRetailers([await find()], "bw3").length, 0)
  assert.equal(findRetailers(await list(), "starbuks")[0]?.slug, "starbucks")
  assert.equal(searchScore(["0024"], "0025"), Infinity)
  // A near miss such as Panda is not offered beside what was actually typed.
  const found = async (q: string) => findRetailers(await list(), q).map((r) => r.slug)
  assert.ok((await found("panera")).every((slug) => !slug.startsWith("panda")))
})
