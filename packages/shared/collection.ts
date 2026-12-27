import type { Card, Filters, Household, Retailer } from "./schema.js"
import { normalize } from "./schema.js"
export type Group = {
  retailer: Retailer
  cards: Card[]
  balance: number
  added: string
  updated: string
}
export function select(h: Household, f: Filters): Group[] {
  const map = new Map<string, Group>()
  const retailers = new Map(h.retailers.map((r) => [r.id, r]))
  const term = normalize(f.search)
  for (const c of h.cards) {
    const r = retailers.get(c.retailerId)
    if (
      !r ||
      (f.owner && f.owner !== (c.ownerId ?? "shared")) ||
      (f.type && c.type !== f.type) ||
      (f.category && r.categoryId !== f.category) ||
      (term && !normalize(r.name).includes(term) && !c.lastFour?.includes(term))
    )
      continue
    const g: Group = map.get(r.id) ?? { retailer: r, cards: [], balance: 0, added: "", updated: "" }
    g.cards.push(c)
    g.balance += c.balance
    if (c.createdAt > g.added) g.added = c.createdAt
    if (c.updatedAt > g.updated) g.updated = c.updatedAt
    map.set(r.id, g)
  }
  const key = f.sort
  return [...map.values()].sort(
    (a, b) =>
      (key === "name"
        ? 0
        : key === "balance"
          ? b.balance - a.balance
          : b[key].localeCompare(a[key])) ||
      a.retailer.name.localeCompare(b.retailer.name) ||
      a.retailer.id.localeCompare(b.retailer.id),
  )
}
export function totals(h: Household) {
  const cats = new Map(h.retailers.map((r) => [r.id, r.categoryId]))
  const retailers = new Set<string>()
  let balance = 0,
    count = 0
  const categories: Record<string, number> = {}
  for (const c of h.cards)
    if (c.balance > 0) {
      count++
      balance += c.balance
      retailers.add(c.retailerId)
      const key = cats.get(c.retailerId)!
      categories[key] = (categories[key] ?? 0) + c.balance
    }
  return { balance, count, retailers: retailers.size, categories }
}
