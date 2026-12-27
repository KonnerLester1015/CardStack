import { readFileSync } from "node:fs"
import { normalize } from "../../../packages/shared/schema.js"
import { Store, sql } from "./db.js"
import { reset } from "./accounts.js"
const s = new Store(process.env.DATA_DIR || "data")
try {
  const row = s.one<{ id: string }>(
    sql`select id from users where role='admin' and disabledAt is null and name=${normalize(process.argv[2] ?? "")} collate nocase`,
  )
  if (!row) throw Error("Specify an active admin username.")
  const password = readFileSync(0, "utf8").trimEnd()
  s.atomic(() => reset(s, row.id, password))
  console.log("Temporary password set. Sessions revoked.")
} finally {
  s.raw.close()
}
