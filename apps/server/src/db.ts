import { categories, retailers } from "./catalog.js"
import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import { sql, type SQL } from "drizzle-orm"
import { mkdirSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { normalize } from "../../../packages/shared/schema.js"

export { sql }
export class Store {
  readonly raw: Database.Database
  readonly db
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    this.raw = new Database(join(dir, "cardstack.sqlite"))
    this.db = drizzle(this.raw)
    this.raw.pragma("foreign_keys = ON")
    this.raw.pragma("journal_mode = WAL")
    this.raw.pragma("busy_timeout = 5000")
    this.atomic(() => {
      const files = readdirSync("migrations")
        .filter((f) => /^\d{3}.*\.sql$/.test(f))
        .sort()
      const current = Number(this.raw.pragma("user_version", { simple: true }))
      if (!files.length || current > files.length) throw Error("Unsupported schema")
      files.forEach((f, i) => {
        if (Number(f.slice(0, 3)) !== i + 1) throw Error("Migration order")
        if (i >= current) {
          this.raw.exec(readFileSync(join("migrations", f), "utf8"))
          this.raw.pragma("user_version = " + (i + 1))
        }
      })
      seed(this)
    })
  }
  atomic<T>(fn: () => T) {
    return this.raw.transaction(fn).immediate()
  }
  all<T>(query: SQL) {
    return this.db.all<T>(query)
  }
  one<T>(query: SQL) {
    return this.db.get<T | undefined>(query)
  }
  run(query: SQL) {
    return this.db.run(query)
  }
  // Table and column names come exclusively from internal records and strict schemas.
  insert(table: string, record: object) {
    const keys = Object.keys(record).map((k) => sql.identifier(k))
    const values = Object.values(record).map((v) => sql`${v}`)
    this.run(
      sql`insert into ${sql.identifier(table)} (${sql.join(keys, sql`,`)}) values (${sql.join(values, sql`,`)})`,
    )
  }
  update(table: string, fields: object, where: SQL) {
    const values = Object.entries(fields).map(([k, v]) => sql`${sql.identifier(k)}=${v}`)
    if (values.length)
      this.run(sql`update ${sql.identifier(table)} set ${sql.join(values, sql`,`)} where ${where}`)
  }
}

function seed(s: Store) {
  const ids = new Map<string, string>()
  categories.forEach(([name, icon], order) => {
    const key = "category-" + icon,
      normalized = normalize(name)
    if (s.run(sql`insert or ignore into seeds values (${key})`).changes)
      s.run(
        sql`insert or ignore into categories values (${randomUUID()},${name},${normalized},${icon},${order},${key})`,
      )
    const cat = s.one<{ id: string }>(
      sql`select id from categories where seed=${key} or normalized=${normalized} order by seed=${key} desc limit 1`,
    )
    if (cat) ids.set(icon, cat.id)
  })
  const key = (v: string) => normalize(v).replaceAll("’", "'")
  const names = new Set(
    s.all<{ name: string }>(sql`select name from retailers`).map((r) => key(r.name)),
  )
  for (const [slug, name, color, icon, site, url] of retailers) {
    if (!s.run(sql`insert or ignore into seeds values (${slug})`).changes || names.has(key(name)))
      continue
    const categoryId = ids.get(icon) ?? ids.get("tag")
    if (!categoryId) throw Error("Missing fallback category")
    s.run(
      sql`insert or ignore into retailers values (${randomUUID()},${name},${normalize(name)},${slug},${categoryId},${color},${"https://" + site},${url ?? null},null,null)`,
    )
    names.add(key(name))
  }
  // Earlier catalogs had no websites. Fill blanks once so later edits and removals stay as made.
  if (s.run(sql`insert or ignore into seeds values ('retailer-sites')`).changes)
    for (const [slug, , , , site] of retailers)
      s.run(
        sql`update retailers set siteUrl=${"https://" + site} where slug=${slug} and siteUrl is null`,
      )
}
