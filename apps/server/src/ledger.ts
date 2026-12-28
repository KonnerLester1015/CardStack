import { canDelete } from "../../../packages/shared/schema.js"
import { Router } from "express"
import { z } from "zod"
import {
  change,
  eventType,
  id,
  minor,
  version,
  type User,
  type Activity,
} from "../../../packages/shared/schema.js"
import { findCard, retry, event } from "./cards.js"
import { actor, check } from "./http.js"
import { cardRow } from "./directory.js"
import { sql, type Store } from "./db.js"

function post(
  s: Store,
  user: User,
  uid: string,
  kind: "purchase" | "adjust" | "reload",
  data: z.infer<typeof change>,
) {
  const { previous, fingerprint } = retry(s, user, kind, uid, data)
  if (previous) return previous
  const card = findCard(s, uid, data.version)
  const { amount, note, requestId } = data
  check(kind === "adjust" || !card.balanceUnknown, "Set the balance first.")
  check(kind === "adjust" || amount > 0, "Enter a positive amount.")
  const value = kind === "adjust" ? amount : card.balance + (kind === "purchase" ? -amount : amount)
  check(value >= 0, "That purchase exceeds the available balance.")
  check(minor.safeParse(value).success, "The new balance exceeds the limit.")
  // Finding out an unknown card is empty is a change, though the number stays 0.
  check(value !== card.balance || card.balanceUnknown, "Balance is unchanged.")
  const now = new Date().toISOString()
  const next = {
    ...card,
    balance: value,
    balanceUnknown: false,
    version: card.version + 1,
    updatedAt: now,
  }
  s.update("cards", cardRow(next), sql`id=${uid}`)
  event(s, user, next, kind, { before: card.balance, note, requestId, fingerprint })
  return next
}
const query = z.strictObject({
  card: id.optional(),
  retailer: id.optional(),
  actor: id.optional(),
  type: eventType.optional(),
  from: z.iso.datetime().optional(),
  until: z.iso.datetime().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})
function activity(s: Store, params: z.infer<typeof query>, ledger = false) {
  const { card, retailer, actor, type, from, until, page, limit } = params
  const where = [sql`1`]
  if (ledger) where.push(sql`before is not null`)
  if (card) where.push(sql`cardId=${card}`)
  if (retailer) where.push(sql`retailerId=${retailer}`)
  if (actor) where.push(sql`actorId=${actor}`)
  if (type) where.push(sql`kind=${type}`)
  if (from) where.push(sql`occurredAt>=${new Date(from).toISOString()}`)
  if (until) where.push(sql`occurredAt<${new Date(until).toISOString()}`)
  const rows = s.all<Activity>(
    sql`select id,cardId,retailerId,retailerName,actorId,actorName,kind,occurredAt,before,delta,after,note from events where ${sql.join(where, sql` and `)} order by occurredAt desc,rowid desc limit ${limit + 1} offset ${(page - 1) * limit}`,
  )
  return { events: rows.slice(0, limit), more: rows.length > limit }
}
export function ledger(s: Store) {
  const r = Router()
  for (const kind of ["purchase", "adjust", "reload"] as const)
    r.post("/cards/:id/" + kind, (req, res) => {
      res.json(
        s.atomic(() => post(s, actor(res), id.parse(req.params.id), kind, change.parse(req.body))),
      )
    })
  r.delete("/cards/:id", (req, res) => {
    const uid = id.parse(req.params.id),
      v = z.strictObject({ version, confirm: z.literal("DELETE") }).parse(req.body).version
    s.atomic(() => {
      const c = findCard(s, uid, v)
      check(
        canDelete(actor(res), c),
        "Only the owner or an administrator can delete this card.",
        403,
        "forbidden",
      )
      event(s, actor(res), { ...c, updatedAt: new Date().toISOString() }, "delete")
      s.run(
        sql`update events set cardId=null,note='',retailerName='Deleted card',retailerId=null,fingerprint=null where cardId=${uid}`,
      )
      s.run(sql`delete from cards where id=${uid}`)
    })
    res.json({ ok: true })
  })
  r.get("/activity", (req, res) => res.json(activity(s, query.parse(req.query))))
  r.get("/cards/:id/transactions", (req, res) => {
    const card = findCard(s, id.parse(req.params.id))
    res.json(activity(s, query.parse({ ...req.query, card: card.id }), true))
  })
  return r
}
