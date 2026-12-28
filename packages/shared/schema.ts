import { z } from "zod"
import { maxMinor } from "./money.js"
export const id = z.uuid()
export const timestamp = z.iso.datetime()
export const minor = z.int().min(0).max(maxMinor)
export const currency = z.literal("USD")
export const safe = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      (s) => !/(?:\p{Nd}[\s.\p{Pd}]*){12}/u.test(s.normalize("NFKC")),
      "Remove long numbers. Never enter gift card credentials.",
    )
export const label = safe(64).min(1)
export const normalize = (v: string) =>
  v.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")
export const role = z.enum(["admin", "user"])
export const username = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_.-]{3,40}$/, "Use 3–40 letters, digits, dots, underscores or hyphens.")

export const password = z.string().min(12).max(256)
export const credentials = z.strictObject({ username, password })
export const setup = credentials.extend({
  secret: z.string().min(1).max(512),
  currency: currency.default("USD"),
})
export const accents = {
  indigo: "#4F46E5",
  purple: "#9333EA",
  pink: "#DB2777",
  blue: "#2563EB",
  green: "#059669",
  orange: "#EA580C",
  red: "#DC2626",
  slate: "#475569",
} as const
export const canDelete = (user: User, card: Card) =>
  user.role === "admin" || card.ownerId === null || card.ownerId === user.id
// Optional card properties a person can hide on cards and in card details.
export const cardProperties = {
  owner: "Owner",
  category: "Category",
  type: "Type",
  location: "Location",
  acquired: "Acquired",
  expires: "Expiration",
  notes: "Notes",
  added: "Added",
  updated: "Updated",
} as const
export type CardProperty = keyof typeof cardProperties
// Card fields the household has chosen to leave off.
export const hiddenFields = z
  .array(z.enum(Object.keys(cardProperties) as [CardProperty, ...CardProperty[]]))
  .transform((list) => [...new Set(list)])
export const preferences = z.strictObject({
  accent: z.enum(Object.keys(accents) as (keyof typeof accents)[]),
  theme: z.enum(["light", "dark", "system"]),
  view: z.enum(["grid", "list"]),
  sort: z.enum(["name", "balance", "added", "updated"]),
})
// Multi-store cards all belong to one seeded category.
export const storesSeed = "category-stores"
// Categories the app relies on, so they cannot be renamed or deleted.
export const reservedCategory = (seed: string | null | undefined) =>
  seed === "category-tag" || seed === storesSeed
export const category = z.strictObject({
  name: label,
  icon: z.enum([
    "bag",
    "coffee",
    "cart",
    "film",
    "fuel",
    "card",
    "heart",
    "house",
    "game",
    "shirt",
    "tag",
    "stores",
  ]),
  sortOrder: z.int().min(0).max(9999),
})
// Accepts a bare host such as acehardware.com and stores it as https://acehardware.com.
const link = z
  .string()
  .trim()
  .max(500)
  .transform((s) => (/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : "https://" + s))
  .pipe(
    z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).refine((s) => {
      const url = URL.parse(s)
      return !!url && !url.username && !url.password
    }),
  )
  .nullable()
export const retailer = z.strictObject({
  name: label,
  categoryId: id,
  color: z.string().regex(/^#[\da-fA-F]{6}$/),
  siteUrl: link,
  balanceUrl: link,
  assetId: id.nullable(),
  aliases: z.array(label).max(10).optional(),
  // The stores a multi-store card works at. Empty for an ordinary retailer.
  accepts: z.array(id).max(100).optional(),
})
export const cardType = z.enum(["unspecified", "physical", "digital"])
export const cardFields = z.strictObject({
  retailerId: id,
  ownerId: id.nullable(),
  lastFour: z
    .string()
    .regex(/^[0-9]{4}$/, "Use exactly four digits.")
    .nullable(),
  type: cardType,
  location: safe(80),
  acquired: z.iso.date().nullable(),
  expires: z.iso.date().nullable(),
  notes: safe(600),
})
export const version = z.int().positive()
export const opening = cardFields.extend({
  balance: minor,
  // Only set when adding a card. A balance adjustment clears it.
  balanceUnknown: z.boolean().default(false),
  requestId: id,
  currency: currency.optional(),
})
export const edit = cardFields.partial().extend({ version })
export const change = z.strictObject({
  version,
  requestId: id,
  amount: minor,
  note: safe(160).default(""),
})
export const eventType = z.enum([
  "opening",
  "purchase",
  "reload",
  "adjust",
  "archive",
  "restore",
  "edit",
  "delete",
])
export const filters = z.strictObject({
  search: safe(64),
  category: z.union([id, z.literal("")]),
  owner: z.union([id, z.literal("shared"), z.literal("")]),
  type: z.union([cardType, z.literal("")]),
  sort: preferences.shape.sort,
})
export const defaults: z.infer<typeof filters> = {
  search: "",
  category: "",
  owner: "",
  type: "",
  sort: "name",
}
export type Prefs = z.infer<typeof preferences>
export type Filters = z.infer<typeof filters>
export type Person = { id: string; name: string }
export type User = Person & {
  role: "admin" | "user"
  disabledAt: string | null
  displayName: string | null
  mustChange: number
}
export type Category = z.infer<typeof category> & { id: string; seed: string | null }
export type Retailer = z.infer<typeof retailer> & {
  id: string
  slug: string
  disabledAt: string | null
}
export type Card = z.infer<typeof cardFields> & {
  id: string
  balance: number
  balanceUnknown: boolean
  version: number
  creatorId: string | null
  createdAt: string
  updatedAt: string
}
export type Activity = {
  id: string
  cardId: string | null
  retailerId: string | null
  retailerName: string
  actorId: string | null
  actorName: string
  kind: z.infer<typeof eventType>
  occurredAt: string
  before: number | null
  delta: number | null
  after: number | null
  note: string
}
export type Household = {
  people: Person[]
  categories: Category[]
  retailers: Retailer[]
  cards: Card[]
  hidden: CardProperty[]
}
export type Session = { user: User; prefs: Prefs; currency: string; generation: string }
