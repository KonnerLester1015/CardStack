import { test } from "node:test"
import { fixture, initial, password } from "./helpers.js"
import { randomUUID } from "node:crypto"
test("setup, origin, session rotation, last admin, temporary passwords and disable", async (t) => {
  const { admin, user, client } = await fixture(t)
  await client().get("/api/v1/users").expect(401)
  await client().post("/api/v1/setup").send(initial).expect(409)
  await admin
    .post("/api/v1/auth/logout")
    .set("Origin", "https://example.invalid")
    .send({})
    .expect(403)
  await admin
    .patch("/api/v1/users/" + user.id)
    .send({ role: "user" })
    .expect(409)
  const result = await admin
    .post("/api/v1/users")
    .send({ username: "member", password, role: "user" })
    .expect(201)
  const member = client(),
    url = "/api/v1/users/" + result.body.id
  await member.post("/api/v1/auth/login").send({ username: "member", password }).expect(200)
  await member.get("/api/v1/preferences").expect(403)
  await member
    .post("/api/v1/auth/password")
    .send({ current: password, password: randomUUID() })
    .expect(200)
  await member.get("/api/v1/users").expect(403)
  await member.get("/api/v1/preferences").expect(200)
  await admin
    .post(url + "/reset-password")
    .send({ password })
    .expect(200)
  await member.get("/api/v1/auth/me").expect(401)
  await member.post("/api/v1/auth/login").send({ username: "member", password }).expect(200)
  await admin.patch(url).send({ disabled: true }).expect(200)
  await member.get("/api/v1/auth/me").expect(401)
  await admin.post("/api/v1/auth/logout").send({}).expect(200)
  await admin.get("/api/v1/auth/me").expect(401)
})
