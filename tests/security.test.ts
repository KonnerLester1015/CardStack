import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import request from "supertest"
import { Store, sql } from "../apps/server/src/db.js"
import { application } from "../apps/server/src/app.js"
import { initial, secret, password, fixture } from "./helpers.js"
test("secret and JSON required, racing setup, HTTPS cookie flags and generic failures", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "stack-")),
    s = new Store(dir)
  t.after(() => {
    s.raw.close()
    rmSync(dir, { recursive: true })
  })
  const origin = "https://home.test"
  const setup = () =>
    request(application(s, origin, secret))
      .post("/api/v1/setup")
      .set("Origin", origin)
  await request(application(s, origin, ""))
    .post("/api/v1/setup")
    .set("Origin", origin)
    .send(initial)
    .expect(403)
  await setup()
    .send({ ...initial, secret: randomUUID() })
    .expect(403)
  await setup().send("wrong format").expect(415)
  const pair = await Promise.all([setup().send(initial), setup().send(initial)])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409])
  const cookie = pair.find((r) => r.status === 200)!.headers["set-cookie"][0]
  for (const part of ["HttpOnly", "Secure", "SameSite=Strict", "__Host-"])
    assert.ok(cookie.includes(part))
  assert.equal(s.all(sql`select * from users`).length, 1)
  const app = application(s, origin, secret)
  for (let i = 0; i < 10; i++) {
    await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-Forwarded-For", "10.0.0." + i)
      .send({ username: "missing" + i, password })
      .expect(401)
  }
  await request(app)
    .post("/api/v1/auth/login")
    .set("Origin", origin)
    .send({ username: "admin", password })
    .expect(429)
})
test("expired session cannot read cards", async (t) => {
  const { admin, s } = await fixture(t)
  s.run(sql`update sessions set expires=0`)
  await admin.get("/api/v1/cards").expect(401)
})
