import Database from "better-sqlite3"
import { test } from "node:test"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import assert from "node:assert/strict"
import { Store, sql } from "../apps/server/src/db.js"
test("upgrade a version 1 installation without resetting settings", () => {
  const dir = mkdtempSync(join(tmpdir(), "stack-"))
  const raw = new Database(join(dir, "cardstack.sqlite"))
  raw.exec(readFileSync("migrations/001.sql", "utf8"))
  raw.exec("pragma user_version=1; insert into settings values(1,'JPY','preserved')")
  raw.exec(
    "insert into users values('legacy','existing','unused','admin',null,0,'old','old');insert into preferences values('legacy','dark','list','balance')",
  )
  raw.close()
  const s = new Store(dir)
  assert.equal(s.raw.pragma("user_version", { simple: true }), 11)
  assert.equal(s.one<{ currency: string }>(sql`select currency from settings`)!.currency, "JPY")
  assert.deepEqual(
    s.one(
      sql`select theme,view,sort,accent,name,displayName from preferences join users on id=userId`,
    ),
    {
      theme: "dark",
      view: "list",
      sort: "balance",
      accent: "indigo",
      name: "existing",
      displayName: null,
    },
  )
  s.raw.close()
  rmSync(dir, { recursive: true })
})
