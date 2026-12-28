import { Router } from "express"
import { randomUUID } from "node:crypto"
import type { z } from "zod"
import {
  id,
  opening,
  edit,
  filters,
  defaults,
  type Card,
  type User,
  type Activity,
} from "../../../packages/shared/schema.js"
import { select, totals } from "../../../packages/shared/collection.js"
import { sql, type Store } from "./db.js"
import { cardRow, household, readCard, type CardRow } from "./directory.js"
import { actor, check } from "./http.js"
import { digest } from "./accounts.js"

export function findCard(s: Store, uid: string, version?: number) {
  const row = s.one<CardRow>(sql`select * from cards where id=${uid}`)
  check(row, "Card not found.", 404, "missing")
  const card = readCard(row)
  check(
    !version || card.version === version,
    "This card changed. Reopen it and review the balance.",
    409,
    "stale",
  )
  return card
}
function verify(s: Store, c: Card, old?: Card) {
  check(
    s.one(
      sql`select id from retailers where id=${c.retailerId} and (disabledAt is null or id=${old?.retailerId ?? null})`,
    ),
    "Choose an active retailer.",
  )
  check(
    !c.ownerId ||
      s.one(
        sql`select id from users where id=${c.ownerId} and (disabledAt is null or id=${old?.ownerId ?? null})`,
      ),
    "Choose an active household member.",
  )
}
export function event(
  s: Store,
  user: User,
  c: Card,
  kind: Activity["kind"],
  finance?: { before: number; note: string; requestId: string; fingerprint: string },
) {
  const retailer = s.one<{ name: string }>(
    sql`select name from retailers where id=${c.retailerId}`,
  )!
  s.insert("events", {
    id: randomUUID(),
    cardId: c.id,
    retailerId: c.retailerId,
    retailerName: retailer.name,
    actorId: user.id,
    actorName: user.displayName ?? user.name,
    kind,
    occurredAt: c.updatedAt,
    note: "",
    ...finance,
    ...(finance ? { delta: c.balance - finance.before, after: c.balance } : {}),
  })
}
export function retry(
  s: Store,
  user: User,
  kind: string,
  uid: string,
  data: { requestId: string },
) {
  const fingerprint = digest(JSON.stringify([user.id, kind, uid, data]))
  const old = s.one<{ fingerprint: string; cardId: string | null }>(
    sql`select fingerprint,cardId from events where requestId=${data.requestId}`,
  )
  check(
    !old || (old.fingerprint === fingerprint && old.cardId),
    "Request ID is already used.",
    409,
    "conflict",
  )
  return { fingerprint, previous: old?.cardId ? findCard(s, old.cardId) : null }
}
function add(s: Store, user: User, data: z.infer<typeof opening>) {
  const { previous, fingerprint } = retry(s, user, "opening", "", data)
  if (previous) return previous
  const { requestId, currency: _currency, ...fields } = data
  check(
    !s.one(sql`select id from cards limit 1 offset 7999`),
    "Household limit of 7,999 cards reached.",
  )
  check(!fields.balanceUnknown || fields.balance === 0, "Leave out an unknown balance.")
  const now = new Date().toISOString()
  const card: Card = {
    ...fields,
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    version: 1,
    creatorId: user.id,
  }
  verify(s, card)
  s.insert("cards", cardRow(card))
  event(s, user, card, "opening", { before: 0, note: "", requestId, fingerprint })
  return card
}
function update(s: Store, user: User, uid: string, data: z.infer<typeof edit>) {
  const { version, ...fields } = data
  const old = findCard(s, uid, version)
  const next = { ...old, ...fields, version: version + 1, updatedAt: new Date().toISOString() }
  verify(s, next, old)
  s.update("cards", cardRow(next), sql`id=${uid}`)
  event(s, user, next, "edit")
  return next
}
export function cards(s: Store) {
  const r = Router()
  r.get("/dashboard", (_req, res) => res.json(totals(household(s))))
  r.get("/cards", (req, res) =>
    res.json(select(household(s), filters.parse({ ...defaults, ...req.query }))),
  )
  r.post("/cards", (req, res) =>
    res.status(201).json(s.atomic(() => add(s, actor(res), opening.parse(req.body)))),
  )
  r.get("/cards/:id", (req, res) => res.json(findCard(s, id.parse(req.params.id))))
  r.patch("/cards/:id", (req, res) =>
    res.json(s.atomic(() => update(s, actor(res), id.parse(req.params.id), edit.parse(req.body)))),
  )
  return r
}
