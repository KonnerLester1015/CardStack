import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Store, sql } from "../apps/server/src/db.js"
import { parseMoney, decimal } from "../packages/shared/money.js"
test("currency precision and exact amounts", () => {
  assert.equal(parseMoney("1.01", "USD"), 101)
  assert.equal(parseMoney("1.001", "KWD"), 1001)
  assert.equal(decimal(1, "USD"), "0.01")
  for (const pasted of [" 14.62 ", "14.62\u00a0", "\u200e14.62\u200b", "$14.62", "$ 14.62"])
    assert.equal(parseMoney(pasted, "USD"), 1462)
  assert.throws(() => parseMoney("€14.62", "USD"))
  for (const bad of ["1.2", "1e2", "-1", "1,000", "NaN", "1000000000000"])
    assert.throws(() => parseMoney(bad, "JPY"))
})
test("fresh migration and restart keep edits", () => {
  const dir = mkdtempSync(join(tmpdir(), "stack-"))
  let s = new Store(dir)
  assert.equal(s.all(sql`select * from categories`).length, 12)
  s.run(sql`update retailers set name='Renamed' where slug='target'`)
  s.raw.close()
  s = new Store(dir)
  assert.equal(s.all(sql`select * from retailers where name='Renamed'`).length, 1)
  assert.equal(s.all(sql`select * from cards`).length, 0)
  s.raw.close()
  rmSync(dir, { recursive: true })
})
