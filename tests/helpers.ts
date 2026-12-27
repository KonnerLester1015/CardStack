import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { TestContext } from "node:test"
import request from "supertest"
import { application } from "../apps/server/src/app.js"
import { Store } from "../apps/server/src/db.js"
export const origin = "http://localhost:8080"
export const secret = randomUUID(),
  password = randomUUID()
export const initial = { secret, currency: "USD", username: "admin", password }
export async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "stack-"))
  const s = new Store(dir)
  t.after(() => {
    s.raw.close()
    rmSync(dir, { recursive: true })
  })
  const app = application(s, origin, secret)
  const client = () => request.agent(app).set("Origin", origin)
  const admin = client()
  const { body } = await admin.post("/api/v1/setup").send(initial).expect(200)
  return { s, admin, client, user: body.user, app }
}
