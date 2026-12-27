import type { Session, Household, Card } from "../../../packages/shared/schema"
export const ttl = 86400000
type Entry = {
  name: string
  category: string
  owner: string | null
  balance: number
  lastFour: string | null
  type: Card["type"]
}
export type Snapshot = {
  v: 1
  account: string
  generation: string
  at: number
  currency: string
  entries: Entry[]
}
// One record for the entire origin. Reads and opt-in changes serialize in IndexedDB.
export function cache(
  session?: Session,
  h?: Household,
  action: "sync" | "clear" | "enable" = "sync",
) {
  return new Promise<Snapshot | undefined>((resolve, reject) => {
    const request = indexedDB.open("cardstack", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("private")
    request.onerror = () => reject(Error("Device storage unavailable."))
    request.onsuccess = () => {
      const db = request.result,
        tx = db.transaction("private", "readwrite"),
        store = tx.objectStore("private")
      const read = store.get("snapshot")
      let snap: Snapshot | undefined
      tx.oncomplete = () => {
        db.close()
        resolve(snap)
      }
      tx.onabort = () => {
        db.close()
        reject(Error("Could not access device storage."))
      }
      read.onsuccess = () => {
        snap = read.result
        if (
          action === "clear" ||
          (snap &&
            (snap.v !== 1 ||
              Date.now() - snap.at >= ttl ||
              snap.at > Date.now() ||
              (session &&
                (session.user.mustChange ||
                  session.user.id !== snap.account ||
                  session.generation !== snap.generation))))
        ) {
          store.clear()
          snap = undefined
        }
        if (action !== "clear" && session && h && (snap || action === "enable")) {
          const entries = h.cards.map((c) => {
            const r = h.retailers.find((a) => a.id === c.retailerId)!
            return {
              name: r.name,
              category: h.categories.find((a) => a.id === r.categoryId)!.name,
              owner: h.people.find((p) => p.id === c.ownerId)?.name ?? null,
              balance: c.balance,
              lastFour: c.lastFour,
              type: c.type,
            }
          })
          snap = {
            v: 1,
            account: session.user.id,
            generation: session.generation,
            at: Date.now(),
            currency: session.currency,
            entries,
          }
          store.put(snap, "snapshot")
        }
      }
    }
  })
}
export const clearCache = () => cache(undefined, undefined, "clear")
export function expand({ entries }: Snapshot): Household {
  const h: Household = { categories: [], people: [], cards: [], retailers: [] }
  for (const [i, e] of entries.entries()) {
    const categoryId = "c" + e.category,
      retailerId = "r" + e.name,
      ownerId = e.owner ? "u" + e.owner : null
    if (!h.categories.some((c) => c.id === categoryId))
      h.categories.push({ id: categoryId, name: e.category, icon: "tag", sortOrder: 0, seed: null })
    if (ownerId && !h.people.some((p) => p.id === ownerId))
      h.people.push({ id: ownerId, name: e.owner! })
    if (!h.retailers.some((r) => r.id === retailerId))
      h.retailers.push({
        id: retailerId,
        name: e.name,
        categoryId,
        assetId: null,
        siteUrl: null,
        balanceUrl: null,
        color: "#4f46e5",
        slug: "",
        disabledAt: null,
      })
    h.cards.push({
      id: String(i),
      retailerId,
      ownerId,
      type: e.type,
      lastFour: e.lastFour,
      balance: e.balance,
      version: 0,
      creatorId: null,
      notes: "",
      location: "",
      createdAt: "",
      updatedAt: "",
      expires: null,
      acquired: null,
      original: null,
    })
  }
  return h
}
