import type { Card, Filters, Household, Retailer } from "./schema.js"
import { matches, rankScore, searchScore } from "./search.js"
export type Group = {
  retailer: Retailer
  cards: Card[]
  balance: number
  added: string
  updated: string
}
export const namesOf = (r: Retailer) => [r.name, ...(r.aliases ?? [])]
// The stores a multi-store card works at. Empty for an ordinary retailer.
export const storesOf = (retailers: Retailer[], r?: Retailer) =>
  r?.accepts?.flatMap((uid) => retailers.find((store) => store.id === uid) ?? []) ?? []
export const acceptedAt = (retailers: Retailer[], r?: Retailer) => {
  const names = storesOf(retailers, r).map((store) => store.name)
  return names.length ? "Accepted at " + names.join(", ") : ""
}
// Retailers that match the search, best match first.
export const findRetailers = (retailers: Retailer[], search: string) =>
  matches(retailers, (r) => rankScore(namesOf(r), storesOf(retailers, r).flatMap(namesOf), search))
    .sort((a, b) => a.score - b.score)
    .map((m) => m.item)
// Everything a card can be found by: its retailer, the stores it works at, and the last four.
export function cardTerms(h: Household, c: Card) {
  const shop = h.retailers.find((r) => r.id === c.retailerId)
  const shops = shop ? [shop, ...storesOf(h.retailers, shop)] : []
  const digits = c.lastFour ?? ""
  return [digits, ...shops.flatMap(namesOf).flatMap((n) => [n, n + " " + digits])]
}
export function select(h: Household, f: Filters): Group[] {
  const map = new Map<string, Group>()
  const retailers = new Map(h.retailers.map((r) => [r.id, r]))
  const filtered = h.cards.filter((c) => {
    const r = retailers.get(c.retailerId)
    return (
      r &&
      (!f.owner || f.owner === (c.ownerId ?? "shared")) &&
      (!f.type || c.type === f.type) &&
      (!f.category || r.categoryId === f.category)
    )
  })
  for (const { item: c } of matches(filtered, (c) => searchScore(cardTerms(h, c), f.search))) {
    const r = retailers.get(c.retailerId)!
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
