import { Router, json } from "express"
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { z } from "zod"
import {
  id,
  normalize,
  category,
  retailer,
  type Category,
  type Retailer,
  type Household,
  type Card,
  hiddenFields,
  reservedCategory,
} from "../../../packages/shared/schema.js"
import { sql, storesCategory, type Store } from "./db.js"
import { admin, check } from "./http.js"
import { drawSvg, hostOf, icon, isSvg, warm } from "./icons.js"
export const categories = (s: Store) =>
  s.all<Category>(
    sql`select id,name,icon,sortOrder,seed from categories order by sortOrder,normalized`,
  )
type RetailerRow = Omit<Retailer, "aliases" | "accepts"> & { aliases: string; accepts: string }
export const retailers = (s: Store): Retailer[] =>
  s
    .all<RetailerRow>(
      sql`select id,name,slug,categoryId,color,siteUrl,balanceUrl,assetId,disabledAt,aliases,accepts from retailers order by normalized`,
    )
    .map((r) => ({
      ...r,
      aliases: JSON.parse(r.aliases) as string[],
      accepts: JSON.parse(r.accepts) as string[],
    }))
export type CardRow = Omit<Card, "balanceUnknown"> & { balanceUnknown: number }
// The original column is no longer part of a card. It stays in the database, unread.
export const readCard = ({
  original: _original,
  ...row
}: CardRow & { original?: unknown }): Card => ({ ...row, balanceUnknown: !!row.balanceUnknown })
export function cardRow<T extends { balanceUnknown: boolean }>(card: T) {
  const { balanceUnknown, ...rest } = card
  return { ...rest, balanceUnknown: Number(balanceUnknown) }
}
function hidden(s: Store) {
  const row = s.one<{ hidden: string }>(sql`select hidden from settings`)
  // Names that are no longer properties are dropped rather than failing the whole household.
  return (JSON.parse(row?.hidden ?? "[]") as string[]).flatMap(
    (name) => hiddenFields.safeParse([name]).data ?? [],
  )
}
export function household(s: Store): Household {
  return {
    hidden: hidden(s),
    people: s.all(
      sql`select id,coalesce(displayName,name) as name from users where disabledAt is null or id in (select ownerId from cards) or id in (select creatorId from cards) or id in (select actorId from events) order by name`,
    ),
    categories: categories(s),
    retailers: retailers(s),
    cards: s.all<CardRow>(sql`select * from cards order by createdAt desc,id`).map(readCard),
  }
}
export async function logo(value: string) {
  try {
    const bytes = Buffer.from(value, "base64")
    check(bytes.length <= 1024 * 1024 && bytes.toString("base64") === value, "Invalid file.")
    if (isSvg(bytes)) return await drawSvg(bytes, 192)
    const image = sharp(bytes, { limitInputPixels: 2048 * 2048, failOn: "warning" })
    const meta = await image.metadata()
    check(
      ["png", "jpeg", "webp"].includes(meta.format) &&
        meta.width <= 2048 &&
        meta.height <= 2048 &&
        (meta.pages ?? 1) === 1,
      "Invalid format.",
    )
    return await image
      .rotate()
      .resize(192, 192, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer()
  } catch {
    check(
      false,
      "Use a valid single-frame PNG, JPEG, WebP or SVG up to 1 MiB and 2048 × 2048, without external links.",
    )
  }
}
export function directory(s: Store, iconDays = 0) {
  const r = Router()
  r.get("/categories", (_req, res) => res.json(categories(s)))
  r.get("/retailers", (_req, res) => res.json(retailers(s)))
  r.get("/household", (_req, res) => res.json(household(s)))
  r.post("/categories", admin, (req, res) => {
    const fields = category.parse(req.body),
      uid = randomUUID()
    s.insert("categories", { ...fields, id: uid, normalized: normalize(fields.name) })
    res.status(201).json({ id: uid })
  })
  r.patch("/categories/:id", admin, (req, res) => {
    const uid = id.parse(req.params.id),
      fields = category.partial().parse(req.body)
    const current = categories(s).find((c) => c.id === uid)
    check(current, "Category not found.", 404)
    check(
      !reservedCategory(current.seed) || !fields.name || fields.name === current.name,
      current.name + " is reserved.",
    )
    s.update(
      "categories",
      { ...fields, normalized: normalize(fields.name ?? current.name) },
      sql`id=${uid}`,
    )
    res.json({ ok: true })
  })
  r.delete("/categories/:id", admin, (req, res) => {
    const uid = id.parse(req.params.id),
      { to } = z.strictObject({ to: id }).parse(req.body)
    s.atomic(() => {
      const all = categories(s),
        cat = all.find((c) => c.id === uid)
      check(cat, "Category not found.", 404)
      check(
        !reservedCategory(cat.seed) && to !== uid && all.some((c) => c.id === to),
        "Choose another category. Other and Multi-store are protected.",
      )
      s.run(sql`update retailers set categoryId=${to} where categoryId=${uid}`)
      s.run(sql`delete from categories where id=${uid}`)
    })
    res.json({ ok: true })
  })
  r.post("/retailers/assets", json({ limit: "1450kb" }), async (req, res) => {
    const { image } = z.strictObject({ image: z.string().max(1398104) }).parse(req.body)
    const png = await logo(image),
      uid = randomUUID()
    s.insert("assets", { id: uid, png })
    res.status(201).json({ id: uid })
  })
  r.get("/retailers/assets/:id", (req, res) => {
    const asset = s.one<{ png: Buffer }>(
      sql`select png from assets where id=${id.parse(req.params.id)}`,
    )
    check(asset, "Logo not found.", 404)
    res.type("png").send(asset.png)
  })
  // Only hosts already used by a retailer, so this cannot fetch arbitrary sites.
  r.get("/retailers/icons/:host", async (req, res) => {
    const host = req.params.host.toLowerCase()
    check(
      retailers(s).some((a) => hostOf(a.siteUrl) === host),
      "Icon not found.",
      404,
      "missing",
    )
    const png = await icon(s, host, iconDays)
    check(png, "Icon not found.", 404, "missing")
    res
      .set("Cache-Control", "private, max-age=" + (iconDays || 30) * 86400)
      .type("png")
      .send(png)
  })
  function valid(fields: { categoryId: string; assetId: string | null }) {
    check(
      categories(s).some((c) => c.id === fields.categoryId),
      "Unknown category.",
    )
    check(
      !fields.assetId || s.one(sql`select id from assets where id=${fields.assetId}`),
      "Unknown logo.",
    )
  }
  // A multi-store card lists ordinary stores only, so a list is never followed twice.
  function validStores(uid: string, accepts: string[], had: string[] = []) {
    if (!accepts.length) return
    const all = retailers(s)
    check(
      !all.some((a) => a.accepts?.includes(uid)),
      "A multi-store card already lists this retailer.",
    )
    check(new Set(accepts).size === accepts.length, "List each store once.")
    for (const store of accepts.map((a) => all.find((r) => r.id === a)))
      check(
        store &&
          store.id !== uid &&
          !store.accepts?.length &&
          (!store.disabledAt || had.includes(store.id)),
        "Choose active, single stores.",
      )
  }
  r.post("/retailers", (req, res) => {
    const fields = retailer.parse(req.body),
      uid = randomUUID()
    valid(fields)
    validStores(uid, fields.accepts ?? [])
    s.insert("retailers", {
      ...fields,
      aliases: JSON.stringify(fields.aliases ?? []),
      accepts: JSON.stringify(fields.accepts ?? []),
      ...(fields.accepts?.length ? { categoryId: storesCategory(s) } : {}),
      id: uid,
      normalized: normalize(fields.name),
      slug: "custom-" + uid,
    })
    warm(s, iconDays, [hostOf(fields.siteUrl)]).catch(() => {})
    res.status(201).json({ id: uid })
  })
  r.patch("/retailers/:id", admin, (req, res) => {
    const uid = id.parse(req.params.id)
    const { retired, aliases, accepts, ...fields } = retailer
      .partial()
      .extend({ retired: z.boolean().optional() })
      .parse(req.body)
    const current = retailers(s).find((a) => a.id === uid)
    check(current, "Retailer not found.", 404)
    const next = { ...current, ...fields }
    valid(next)
    if (accepts) validStores(uid, accepts, current.accepts)
    s.update(
      "retailers",
      {
        ...fields,
        ...(aliases ? { aliases: JSON.stringify(aliases) } : {}),
        ...(accepts ? { accepts: JSON.stringify(accepts) } : {}),
        ...((accepts ?? current.accepts)?.length ? { categoryId: storesCategory(s) } : {}),
        normalized: normalize(next.name),
        disabledAt:
          retired === undefined ? current.disabledAt : retired ? new Date().toISOString() : null,
      },
      sql`id=${uid}`,
    )
    warm(s, iconDays, [hostOf(next.siteUrl)]).catch(() => {})
    res.json({ ok: true })
  })
  return r
}
