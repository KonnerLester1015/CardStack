import { test } from "node:test"
import { randomUUID } from "node:crypto"
import assert from "node:assert/strict"
import { fixture } from "./helpers.js"
import { maxMinor } from "../packages/shared/money.js"
export const opening = (retailerId: string) => ({
  requestId: randomUUID(),
  balance: 1234,
  type: "physical",
  lastFour: "0001",
  ownerId: null,
  acquired: null,
  expires: null,
  original: null,
  location: "",
  notes: "",
  retailerId,
})
test("ledger retry, race, rollback, zero balance, adjustment and retained redaction", async (t) => {
  const { s, admin } = await fixture(t)
  const data = opening((await admin.get("/api/v1/retailers")).body[0].id)
  const { body: c } = await admin.post("/api/v1/cards").send(data).expect(201)
  assert.equal((await admin.post("/api/v1/cards").send(data)).body.id, c.id)
  const url = "/api/v1/cards/" + c.id
  const action = (kind: string, amount: number, version: number, requestId = randomUUID()) =>
    admin.post(url + "/" + kind).send({ amount, version, requestId, note: "private" })
  for (const invalid of [-1, 0, 0.01, 1235]) await action("purchase", invalid, 1).expect(422)
  await action("reload", maxMinor, 1).expect(422)
  s.raw.exec("create trigger fail before insert on events begin select raise(abort,'failure'); end")
  await action("purchase", 99, 1).expect(500)
  assert.equal((await admin.get(url)).body.balance, 1234)
  s.raw.exec("drop trigger fail")
  const key = randomUUID()
  await action("purchase", 34, 1, key).expect(200)
  await action("purchase", 34, 1, key).expect(200)
  await action("purchase", 35, 1, key).expect(409)
  assert.equal((await admin.get(url)).body.balance, 1200)
  const results = await Promise.all([action("purchase", 1200, 2), action("purchase", 1200, 2)])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  assert.equal((await admin.get(url)).body.balance, 0)
  await action("adjust", 10, 3).expect(200)
  await action("reload", 15, 4).expect(200)
  assert.equal((await admin.get("/api/v1/dashboard")).body.balance, 25)
  assert.equal((await admin.get(url + "/transactions")).body.events.length, 5)
  await admin.delete(url).send({ version: 5, confirm: "DELETE" }).expect(200)
  const events = (await admin.get("/api/v1/activity")).body.events
  assert.ok(
    events.length > 5 &&
      events.every((e: { cardId: string; note: string }) => !e.cardId && !e.note),
  )
})
