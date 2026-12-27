import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { fixture, password } from "./helpers.js"
import { accents } from "../packages/shared/schema.js"
import { Store, sql } from "../apps/server/src/db.js"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

test("case preservation, shared preferences and transaction-safe deletion permissions", async (t) => {
  const { user, admin, client } = await fixture(t)
  const account = { username: "JorDan", password, role: "user" }
  const { body: member } = await admin.post("/api/v1/users").send(account).expect(201)
  assert.equal(member.name, "JorDan")
  await admin
    .post("/api/v1/users")
    .send({ ...account, username: "jordan" })
    .expect(409)
  const first = client(),
    second = client(),
    pw = randomUUID()
  await first.post("/api/v1/auth/login").send({ username: "JORDAN", password }).expect(200)
  await first.post("/api/v1/auth/password").send({ current: password, password: pw }).expect(200)
  const { body: session } = await second
    .post("/api/v1/auth/login")
    .send({ username: "jordan", password: pw })
    .expect(200)
  assert.equal(session.user.name, "JorDan")
  assert.equal(session.prefs.accent, "indigo")
  for (const accent of Object.keys(accents)) {
    await first.patch("/api/v1/preferences").send({ accent }).expect(200)
    assert.equal((await second.get("/api/v1/auth/me")).body.prefs.accent, accent)
  }
  await first.patch("/api/v1/preferences").send({ accent: "unknown" }).expect(422)
  assert.equal((await admin.get("/api/v1/preferences")).body.accent, "indigo")
  await first.patch("/api/v1/auth/me").send({ displayName: "Jordan R" }).expect(200)
  const retailerId = (await admin.get("/api/v1/retailers")).body[0].id
  const create = async (ownerId: string | null) =>
    (
      await admin
        .post("/api/v1/cards")
        .send({
          retailerId,
          ownerId,
          requestId: randomUUID(),
          balance: 100,
          lastFour: "0002",
          original: null,
          acquired: null,
          expires: null,
          notes: "",
          location: "",
          type: "physical",
        })
        .expect(201)
    ).body.id
  const own = await create(member.id),
    shared = await create(null),
    other = await create(user.id)
  const del = { version: 1, confirm: "DELETE" },
    path = "/api/v1/cards/"
  await client()
    .delete(path + shared)
    .send(del)
    .expect(401)
  await first
    .delete(path + own)
    .send({ ...del, confirm: "" })
    .expect(422)
  await first
    .delete(path + other)
    .send(del)
    .expect(403)
  await first
    .delete(path + shared)
    .send(del)
    .expect(200)
  await first
    .delete(path + own)
    .send(del)
    .expect(200)
  assert.equal((await first.get("/api/v1/dashboard")).body.balance, 100)
  const events = (await first.get("/api/v1/activity?type=delete")).body.events
  assert.equal(events[0].actorName, "Jordan R")
  assert.equal(events[0].retailerName, "Deleted card")
  await first
    .post(path + other + "/archive")
    .send({ version: 1 })
    .expect(404)
  await first
    .post(path + other + "/restore")
    .send({ version: 2 })
    .expect(404)
  await admin
    .delete(path + other)
    .send({ ...del, version: 1 })
    .expect(200)
  assert.equal((await first.get("/api/v1/dashboard")).body.balance, 0)
  const file = (await admin.get("/api/v1/backups/export").expect(200)).body
  assert.equal(file.people.find((p: { id: string }) => p.id === member.id).name, "JorDan")
  await admin.post("/api/v1/backups/validate").send(file).expect(200)
})
test("directory upgrade keeps retired and renamed brands and existing custom references", () => {
  const dir = mkdtempSync(join(tmpdir(), "upgrade-"))
  let db = new Store(dir)
  const count = () => db.all(sql`select id from retailers`).length
  assert.equal(count(), 150)
  db.raw.exec(
    "update retailers set name='Favorite',normalized='favorite',disabledAt='2025-01-01T00:00:00.000Z' where slug='target';delete from retailers where slug='meijer';delete from seeds where key in ('meijer','culver-s');update retailers set slug='custom-cafe',name='Culver’s',normalized='culver’s' where slug='culver-s'",
  )
  db.raw.close()
  for (let i = 0; i < 2; i++) {
    db = new Store(dir)
    assert.equal(count(), 150)
    assert.ok(
      db.one(sql`select id from retailers where name='Favorite' and disabledAt is not null`),
    )
    assert.ok(db.one(sql`select id from retailers where slug='custom-cafe'`))
    assert.ok(db.one(sql`select id from retailers where slug='meijer'`))
    db.raw.close()
  }
  rmSync(dir, { recursive: true })
})
