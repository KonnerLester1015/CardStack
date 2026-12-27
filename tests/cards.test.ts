import { test } from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { fixture } from "./helpers.js"
test("real directory, duplicates, filtered totals and strict fields", async (t) => {
  const { admin } = await fixture(t)
  const { body: cat } = await admin
    .post("/api/v1/categories")
    .send({ name: "Pets", sortOrder: 1, icon: "tag" })
    .expect(201)
  const retailer = {
    name: "Pet corner",
    categoryId: cat.id,
    color: "#666666",
    assetId: null,
    siteUrl: null,
    balanceUrl: null,
  }
  const { body: r } = await admin.post("/api/v1/retailers").send(retailer).expect(201)
  await admin
    .post("/api/v1/retailers")
    .send({ ...retailer, name: " PET  CORNER" })
    .expect(409)
  const fields = {
    retailerId: r.id,
    balance: 100,
    lastFour: "0012",
    location: "",
    notes: "",
    acquired: null,
    expires: null,
    ownerId: null,
    original: null,
    type: "digital",
    requestId: randomUUID(),
  }
  const { body: c } = await admin.post("/api/v1/cards").send(fields).expect(201)
  await admin
    .post("/api/v1/cards")
    .send({ ...fields, type: "physical", requestId: randomUUID() })
    .expect(201)
  await admin
    .post("/api/v1/cards")
    .send({ ...fields, pin: "no" })
    .expect(422)
  await admin
    .post("/api/v1/cards")
    .send({ ...fields, notes: "0000 0000 0000 0000" })
    .expect(422)
  await admin
    .patch("/api/v1/cards/" + c.id)
    .send({ balance: 3, version: 1 })
    .expect(422)
  const result = await admin
    .get("/api/v1/cards")
    .query({ search: "001", category: cat.id, type: "digital" })
    .expect(200)
  assert.equal(result.body[0].balance, 100)
  assert.equal(result.body[0].cards[0].lastFour, "0012")
  assert.equal((await admin.get("/api/v1/dashboard")).body.balance, 200)
  await admin.patch("/api/v1/settings").send({ currency: "EUR" }).expect(409)
})
