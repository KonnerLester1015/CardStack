import { Router, json } from "express"
import { randomUUID } from "node:crypto"
import { join } from "node:path"
import { z } from "zod"
import {
  category,
  cardFields,
  retailer,
  currency,
  username,
  safe,
  id,
  timestamp,
  minor,
  eventType,
  version,
  normalize,
  type Person,
} from "../../../packages/shared/schema.js"
import { sql, type Store } from "./db.js"
import { admin, check, settings } from "./http.js"
import { household, logo } from "./directory.js"
import { digest } from "./accounts.js"

const ref = id.nullable()
const backup = z.strictObject({
  format: z.literal("CardStack"),
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: timestamp,
  currency,
  total: z.int().nonnegative(),
  people: z.array(z.strictObject({ id, name: username })),
  categories: z.array(
    category.extend({
      id,
      seed: z
        .string()
        .regex(/^category-[a-z]+$/)
        .nullable(),
    }),
  ),
  retailers: z.array(
    retailer.extend({
      id,
      slug: z.string().regex(/^[a-z0-9-]{1,100}$/),
      disabledAt: timestamp.nullable(),
    }),
  ),
  cards: z
    .array(
      cardFields.extend({
        id,
        creatorId: ref,
        balance: minor,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: timestamp.nullable().optional(),
        reason: z.enum(["manual", "depleted"]).nullable().optional(),
        version,
      }),
    )
    .max(7999),
  events: z.array(
    z.strictObject({
      id,
      cardId: ref,
      retailerId: ref,
      actorId: ref,
      actorName: z.union([username, safe(64).min(1)]),
      retailerName: safe(64).min(1),
      kind: eventType,
      occurredAt: timestamp,
      requestId: ref,
      before: minor.nullable(),
      delta: z.int().nullable(),
      after: minor.nullable(),
      note: safe(160),
    }),
  ),
  assets: z.array(z.strictObject({ id, image: z.string().max(400000) })),
})
type Data = z.infer<typeof backup>
const maxBytes = 16 * 1024 * 1024
const size = (v: unknown) =>
  check(
    Buffer.byteLength(JSON.stringify(v)) <= maxBytes,
    "Portable backup exceeds 16 MiB. Use a full instance backup.",
    413,
  )
const total = (cards: Data["cards"]) => cards.reduce((sum, c) => sum + c.balance, 0)
function exportData(s: Store) {
  const h = household(s)
  const refs = new Set(h.cards.flatMap((c) => [c.creatorId, c.ownerId]))
  const events = s.all<Data["events"][number]>(
    sql`select id,cardId,actorId,actorName,retailerId,retailerName,kind,occurredAt,requestId,before,delta,after,note from events order by rowid`,
  )
  events.forEach((e) => refs.add(e.actorId))
  const assets = s
    .all<{ id: string; png: Buffer }>(
      sql`select id,png from assets where id in (select assetId from retailers)`,
    )
    .map((a) => ({ id: a.id, image: a.png.toString("base64") }))
  const file = {
    ...h,
    people: s.all<Person>(sql`select id,name from users`).filter((p) => refs.has(p.id)),
    events,
    assets,
    format: "CardStack",
    version: 2,
    exportedAt: new Date().toISOString(),
    currency: settings(s)!.currency,
    total: total(h.cards),
  }
  size(file)
  return backup.parse(file)
}
function unique(values: string[]) {
  const set = new Set(values)
  check(set.size === values.length, "Duplicate backup identifier or name.")
  return set
}
function validate(file: Data) {
  const ids = (items: { id: string }[]) => unique(items.map((i) => i.id))
  const cats = ids(file.categories),
    shops = ids(file.retailers),
    assets = ids(file.assets),
    people = ids(file.people),
    cards = ids(file.cards)
  ids(file.events)
  unique(file.people.map((p) => normalize(p.name)))
  unique(file.categories.map((c) => normalize(c.name)))
  unique(file.retailers.map((r) => normalize(r.name)))
  unique(file.retailers.map((r) => r.slug))
  unique(file.categories.flatMap((c) => (c.seed ? [c.seed] : [])))
  unique(file.events.flatMap((e) => (e.requestId ? [e.requestId] : [])))
  check(
    file.categories.some((c) => c.seed === "category-tag" && c.name === "Other"),
    "Missing Other category.",
  )
  check(total(file.cards) === file.total, "Backup totals differ.")
  for (const r of file.retailers)
    check(
      cats.has(r.categoryId) && (!r.assetId || assets.has(r.assetId)),
      "Unknown category or asset.",
    )
  const balances = new Map<string, number>(),
    archived = new Set<string>()
  for (const e of file.events) {
    check(!e.actorId || people.has(e.actorId), "Unknown actor.")
    if (e.cardId)
      check(
        cards.has(e.cardId) && e.retailerId && shops.has(e.retailerId) && e.kind !== "delete",
        "Unknown card or retailer.",
      )
    else
      check(
        !e.note && e.retailerId === null && e.retailerName === "Deleted card",
        "Deleted records must be redacted.",
      )
    if (["purchase", "reload", "adjust", "opening"].includes(e.kind)) {
      check(
        e.before !== null &&
          e.delta !== null &&
          e.after !== null &&
          e.before + e.delta === e.after &&
          e.requestId,
        "Invalid financial event.",
      )
      check(
        e.kind === "opening"
          ? e.before === 0
          : e.kind === "reload"
            ? e.delta > 0
            : e.kind === "purchase"
              ? e.delta < 0
              : e.delta !== 0,
        "Invalid ledger amount.",
      )
      if (e.cardId) {
        check(
          e.kind === "opening" ? !balances.has(e.cardId) : balances.get(e.cardId) === e.before,
          "Discontinuous ledger.",
        )
        if (file.version === 1)
          check(e.kind !== "purchase" || !archived.has(e.cardId), "Purchase on archived card.")
        balances.set(e.cardId, e.after)
      }
    } else {
      check(
        !e.requestId && e.before === null && e.after === null && e.delta === null && !e.note,
        "Invalid activity.",
      )
      if (e.cardId) {
        check(balances.has(e.cardId), "Missing opening event.")
        if (e.kind === "archive") {
          check(!archived.has(e.cardId), "Duplicate archive.")
          archived.add(e.cardId)
        }
        if (e.kind === "restore")
          check(archived.delete(e.cardId) && balances.get(e.cardId)! > 0, "Invalid restore.")
      }
    }
  }
  for (const c of file.cards) {
    check(
      shops.has(c.retailerId) &&
        (!c.ownerId || people.has(c.ownerId)) &&
        (!c.creatorId || people.has(c.creatorId)),
      "Unresolved card reference.",
    )
    check(
      balances.get(c.id) === c.balance &&
        (file.version === 2 || archived.has(c.id) === !!c.archivedAt),
      "Card does not match history.",
    )
    if (file.version === 2) {
      check(
        c.archivedAt === undefined && c.reason === undefined,
        "Choose an unmodified CardStack backup.",
      )
      continue
    }
    check(
      c.archivedAt
        ? c.reason === (c.balance ? "manual" : "depleted")
        : c.reason === null && c.balance > 0,
      "Invalid archive state.",
    )
  }
}
function preview(s: Store, file: Data) {
  check(file.currency === settings(s)!.currency, "Backup currency differs from household currency.")
  const local = s.all<Person>(sql`select id,name from users`)
  const mapping = file.people.map((p) => {
    const target =
      local.find((u) => u.id === p.id) ?? local.find((u) => normalize(u.name) === normalize(p.name))
    return {
      source: p.name,
      target: target?.name ?? "Shared",
      id: p.id,
      localId: target?.id ?? null,
    }
  })
  return {
    mapping,
    cards: file.cards.length,
    retailers: file.retailers.length,
    categories: file.categories.length,
    events: file.events.length,
    total: file.total,
    currency: file.currency,
    token: digest(JSON.stringify([file, mapping, settings(s)!.generation])),
  }
}
async function inspect(file: Data) {
  size(file)
  validate(file)
  const assets = []
  for (const a of file.assets) assets.push({ id: a.id, png: await logo(a.image) })
  return assets
}
function replace(
  s: Store,
  file: Data,
  assets: { id: string; png: Buffer }[],
  token: string,
  session: string,
) {
  const plan = preview(s, file)
  check(plan.token === token, "Validate this backup again.", 409)
  check(
    s.one(
      sql`select users.id from sessions join users on users.id=userId where digest=${session} and role='admin' and expires>${Date.now()} and disabledAt is null`,
    ),
    "Sign in again.",
    401,
    "session",
  )
  const refs = new Map(plan.mapping.map((m) => [m.id, m.localId]))
  const map = (uid: string | null) => (uid ? (refs.get(uid) ?? null) : null)
  // VACUUM INTO takes a consistent, self-contained snapshot including committed WAL data.
  s.raw.prepare("VACUUM INTO ?").run(join(s.dir, "before-restore-" + Date.now() + ".sqlite"))
  s.atomic(() => {
    s.raw.exec(
      "delete from events;delete from cards;delete from retailers;delete from categories;delete from assets;",
    )
    for (const a of assets) s.insert("assets", a)
    for (const c of file.categories) s.insert("categories", { ...c, normalized: normalize(c.name) })
    for (const r of file.retailers) s.insert("retailers", { ...r, normalized: normalize(r.name) })
    for (const c of file.cards) {
      const card = { ...c }
      delete card.archivedAt
      delete card.reason
      s.insert("cards", {
        ...card,
        type: c.type === "unspecified" ? "physical" : c.type,
        ownerId: map(c.ownerId),
        creatorId: map(c.creatorId),
      })
    }
    for (const e of file.events) s.insert("events", { ...e, actorId: map(e.actorId) })
    s.run(sql`delete from sessions where digest!=${session}`)
    s.run(sql`update settings set generation=${randomUUID()}`)
  })
}
export function backups(s: Store) {
  const r = Router()
  r.use("/backups", admin)
  r.get("/backups/export", (_req, res) => {
    const file = exportData(s)
    res.attachment("cardstack-" + file.exportedAt.slice(0, 10) + ".json").json(file)
  })
  r.post("/backups/validate", json({ limit: "17mb" }), async (req, res) => {
    const file = backup.parse(req.body)
    await inspect(file)
    res.json(preview(s, file))
  })
  r.post("/backups/restore", json({ limit: "17mb" }), async (req, res) => {
    const { file, token } = z
      .strictObject({ file: backup, token: z.string().length(64), confirm: z.literal("RESTORE") })
      .parse(req.body)
    const assets = await inspect(file)
    replace(s, file, assets, token, res.locals.session)
    res.json({ ok: true })
  })
  return r
}
