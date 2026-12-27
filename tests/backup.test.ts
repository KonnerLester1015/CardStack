import { test } from "node:test"
import { randomUUID } from "node:crypto"
import { readdirSync } from "node:fs"
import assert from "node:assert/strict"
import sharp from "sharp"
import { fixture, password, secret } from "./helpers.js"
import { sql } from "../apps/server/src/db.js"
test("portable backups, asset sanitization, corruption checks, owner mapping and rollback", async (t) => {
  const { s, client, admin, user } = await fixture(t)
  const other = client(),
    member = client()
  const route = "/api/v1/backups/"
  await other
    .post(route + "restore")
    .send({})
    .expect(401)
  await other.post("/api/v1/auth/login").send({ username: "admin", password }).expect(200)
  await admin.post("/api/v1/users").send({ username: "member", role: "user", password }).expect(201)
  await member.post("/api/v1/auth/login").send({ username: "member", password }).expect(200)
  await member
    .post("/api/v1/auth/password")
    .send({ current: password, password: randomUUID() })
    .expect(200)
  await member
    .post(route + "restore")
    .send({})
    .expect(403)
  const assets = "/api/v1/retailers/assets"
  const svg = (body: string) =>
    Buffer.from(
      `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`,
    ).toString("base64")
  for (const unsafe of [
    '<image href="file:///etc/passwd" width="24" height="24"/>',
    '<image href="https://tracker.example/x.png" width="24" height="24"/>',
    '<rect width="24" height="24" style="fill:url(https://x.example/p)"/>',
  ])
    await admin
      .post(assets)
      .send({ image: svg(unsafe) })
      .expect(422)
  // SVGs are drawn to a sharp PNG, and any household member may upload a logo.
  const { body: drawn } = await member
    .post(assets)
    .send({ image: svg('<circle cx="12" cy="12" r="10" fill="#c01829"/>') })
    .expect(201)
  const png = (await admin.get(assets + "/" + drawn.id).expect(200)).body as Buffer
  assert.equal((await sharp(png).metadata()).width, 192)
  const image = await sharp({
    create: { width: 30, height: 30, channels: 3, background: "#123456" },
  })
    .jpeg()
    .toBuffer()
  const { body: asset } = await admin
    .post(assets)
    .send({ image: image.toString("base64") })
    .expect(201)
  await admin
    .get(assets + "/" + asset.id)
    .expect("Content-Type", "image/png")
    .expect(200)
  const retailerId = (await admin.get("/api/v1/retailers")).body[0].id
  await admin
    .patch("/api/v1/retailers/" + retailerId)
    .send({ assetId: asset.id })
    .expect(200)
  await admin
    .post("/api/v1/cards")
    .send({
      retailerId,
      requestId: randomUUID(),
      balance: 300,
      lastFour: null,
      notes: "",
      location: "",
      type: "unspecified",
      ownerId: user.id,
      original: null,
      acquired: null,
      expires: null,
    })
    .expect(201)
  const { body: file } = await admin
    .get(route + "export")
    .expect("Cache-Control", "no-store")
    .expect(200)
  // Check keys and actual sensitive values without flagging retailer names such as Victoria's Secret.
  const encoded = JSON.stringify(file)
  assert.doesNotMatch(encoded, /"[^"]*(?:password|secret|hash|fingerprint|session|token)[^"]*":/i)
  for (const value of [
    password,
    secret,
    ...s.all<{ hash: string }>(sql`select hash from users`).map((row) => row.hash),
    ...s.all<{ digest: string }>(sql`select digest from sessions`).map((row) => row.digest),
  ])
    assert.equal(encoded.includes(value), false)
  assert.equal(file.assets.length, 1)
  for (const bad of [
    { version: 9 },
    { currency: "EUR" },
    { total: 1 },
    { credentials: {} },
    { events: [] },
    { assets: [] },
    { assets: [{ id: asset.id, image: "fake" }] },
    { cards: [{ ...file.cards[0], archivedAt: file.exportedAt }] },
  ])
    await admin
      .post(route + "validate")
      .send({ ...file, ...bad })
      .expect(422)
  file.people[0].id = randomUUID()
  file.cards[0].ownerId = file.cards[0].creatorId = file.events[0].actorId = file.people[0].id
  const preview = () =>
    admin
      .post(route + "validate")
      .send(file)
      .expect(200)
  assert.equal((await preview()).body.mapping[0].target, "admin")
  file.people[0].name = "absent"
  const { body: plan } = await preview()
  assert.equal(plan.mapping[0].target, "Shared")
  const restore = () =>
    admin.post(route + "restore").send({ confirm: "RESTORE", file, token: plan.token })
  s.raw.exec("create trigger fail before insert on cards begin select raise(abort,'failure'); end")
  await restore().expect(500)
  assert.equal(s.one<{ ownerId: string }>(sql`select ownerId from cards`)!.ownerId, user.id)
  s.raw.exec("drop trigger fail")
  await restore().expect(200)
  assert.ok(readdirSync(s.dir).some((f) => f.startsWith("before-restore-")))
  await other.get("/api/v1/auth/me").expect(401)
  assert.equal((await admin.get(route + "export")).body.cards[0].ownerId, null)
  await restore().expect(409)
})
