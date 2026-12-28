import { Choice } from "./Choice"
import { useState, type ReactNode } from "react"
import {
  ChartPie,
  ChartBar,
  Receipt,
  LayoutGrid,
  List,
  ChevronRight,
  Search,
  SlidersHorizontal,
  WalletCards,
  Store,
  Inbox,
  X,
} from "lucide-react"
import {
  defaults,
  type Filters,
  type Card,
  type Household,
  type Prefs,
  type CardProperty,
} from "../../../packages/shared/schema"
import { select, totals } from "../../../packages/shared/collection"
import { money } from "../../../packages/shared/money"
import { icons, Mark } from "./Directory"
import { day, expiry } from "./ui"
export const owner = (h: Household, id: string | null) =>
  h.people.find((p) => p.id === id)?.name ?? "Shared"
export function Empty({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox />
      <p>{children}</p>
      {action}
    </div>
  )
}
export function Dashboard({
  h,
  currency,
  open,
  add,
}: {
  h: Household
  currency: string
  add: () => void
  open: (id: string, shop?: string) => void
}) {
  const { balance, count, retailers, categories } = totals(h)
  const [donut, showDonut] = useState(false)
  const shops = select(h, { ...defaults, sort: "balance" })
    .filter((g) => g.balance > 0)
    .slice(0, 4)
  const list = h.categories
    .filter((c) => categories[c.id])
    .sort((a, b) => categories[b.id] - categories[a.id])
  return (
    <>
      <section className="hero">
        <div className="art" aria-hidden>
          <i />
          <i />
          <i>
            <span>
              <svg viewBox="0 0 100 60" fill="none" aria-hidden>
                <path
                  d="M50 48C28 -12 2 15 15 32Q24 47 50 48C72 -12 98 15 85 32Q76 47 50 48L29 59M50 48L71 59"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </i>
        </div>
        <div className="relative">
          <div className="row text-sm">Total available balance</div>
          <div className="amount">{money(balance, currency)}</div>
          <div className="row flex-wrap text-sm">
            <WalletCards />
            {count} active {count === 1 ? "card" : "cards"}
            <span className="divider" />
            <Store />
            {retailers} {retailers === 1 ? "retailer" : "retailers"}
          </div>
        </div>
      </section>
      {shops.length > 0 && (
        <section className="shortcuts">
          <div className="row between">
            <h2>Your retailers</h2>
            <button className="link" onClick={() => open("")}>
              Collection <ChevronRight />
            </button>
          </div>
          <div className="retailer-strip">
            {shops.map(({ retailer: r, balance, cards }) => (
              <button key={r.id} onClick={() => open("", r.id)}>
                <Mark r={r} />
                <span>
                  <span className="shop-name">{r.name}</span>
                  <strong>{money(balance, currency)}</strong>
                  {cards.length > 1 && <small>{cards.length} cards</small>}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="panel breakdown">
        <div className="row between">
          <h2>By category</h2>
          {balance > 0 && (
            <button
              className="icon secondary chart-toggle"
              aria-label="Donut chart"
              aria-pressed={donut}
              onClick={() => showDonut(!donut)}
            >
              {donut ? <ChartBar /> : <ChartPie />}
            </button>
          )}
        </div>
        {donut && balance > 0 && (
          <svg className="donut" viewBox="0 0 100 100" aria-hidden>
            {list.map((cat, index) => {
              const share = (categories[cat.id] / balance) * 100
              const offset =
                (list.slice(0, index).reduce((sum, item) => sum + categories[item.id], 0) /
                  balance) *
                100
              return (
                <circle
                  key={cat.id}
                  className={"tone" + Object.keys(icons).indexOf(cat.icon)}
                  cx="50"
                  cy="50"
                  r="40"
                  pathLength="100"
                  fill="none"
                  stroke="var(--tone)"
                  strokeWidth="16"
                  strokeDasharray={share + " " + (100 - share)}
                  strokeDashoffset={-offset}
                />
              )
            })}
          </svg>
        )}
        {list.length ? (
          list.map((cat) => {
            const i = Object.keys(icons).indexOf(cat.icon)
            const Icon = icons[cat.icon]
            return (
              <button key={cat.id} className="category" onClick={() => open(cat.id)}>
                <span className={"symbol tone" + i}>
                  <Icon />
                </span>
                <span className="grow min-w-0 text-left">
                  {cat.name}
                  {donut ? (
                    <small> {Math.round((categories[cat.id] / balance) * 100)}%</small>
                  ) : (
                    <span className="bar">
                      <span
                        className={"tone" + i}
                        style={{ width: (categories[cat.id] / balance) * 100 + "%" }}
                      />
                    </span>
                  )}
                </span>
                <strong>{money(categories[cat.id], currency)}</strong>
                <ChevronRight />
              </button>
            )
          })
        ) : (
          <Empty
            action={
              <button className="secondary" onClick={add}>
                Add your first card
              </button>
            }
          >
            Add a gift card to start tracking balances.
          </Empty>
        )}
      </section>
    </>
  )
}
export function Collection({
  h,
  currency,
  focus,
  retailer = "",
  prefs,
  save,
  detail,
  offline = false,
}: {
  h: Household
  currency: string
  focus: string
  retailer?: string
  prefs: Prefs
  save: (p: Partial<Prefs>) => void
  detail: (c: Card, quick?: boolean) => void
  offline?: boolean
}) {
  const [f, set] = useState<Filters>({ ...defaults, sort: prefs.sort, category: focus })
  const visible = (key: CardProperty) => !prefs.hidden.includes(key)
  const update = (p: Partial<Filters>) => set({ ...f, ...p })
  const [show, toggle] = useState(!!focus)
  const [shop, restrict] = useState(retailer)
  const groups = select(h, f).filter((g) => !shop || g.retailer.id === shop),
    count = groups.reduce((n, g) => n + g.cards.length, 0)
  const filtered = !!(shop || f.category || f.owner || f.type || f.search)
  const clear = () => {
    restrict("")
    set({ ...defaults, sort: f.sort })
  }
  return (
    <div className="stack">
      <div className="row">
        <div className="search grow min-w-0">
          <Search />
          <input
            type="search"
            value={f.search}
            aria-label="Search cards"
            placeholder="Retailer or last four"
            maxLength={64}
            onChange={(e) => {
              restrict("")
              update({ search: e.target.value })
            }}
          />
        </div>
        <button
          className="secondary icon"
          aria-label="Filters"
          aria-expanded={show}
          onClick={() => toggle(!show)}
        >
          <SlidersHorizontal />
        </button>
      </div>
      {shop && (
        <button className="secondary chip" title="Show all retailers" onClick={() => restrict("")}>
          {h.retailers.find((r) => r.id === shop)?.name}
          <X />
        </button>
      )}
      {show && (
        <div className="panel filters">
          <label>
            Category
            <Choice
              label="Category"
              value={f.category}
              onChange={(e) => update({ category: e.target.value })}
            >
              <option value="">All categories</option>
              {h.categories.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Owner
            <Choice
              label="Owner"
              value={f.owner}
              onChange={(e) => update({ owner: e.target.value })}
            >
              <option value="">Everyone</option>
              <option value="shared">Shared</option>
              {h.people.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Type
            <Choice
              label="Type"
              value={f.type}
              onChange={(e) => update({ type: e.target.value as Filters["type"] })}
            >
              <option value="">All types</option>
              <option value="physical">Physical</option>
              <option value="digital">Digital</option>
            </Choice>
          </label>
          <label>
            Sort
            <Choice
              label="Sort"
              value={f.sort}
              onChange={(e) => {
                const sort = e.target.value as Prefs["sort"]
                update({ sort })
                save({ sort })
              }}
            >
              <option value="name">Name</option>
              <option value="balance">Highest balance</option>
              {!offline && (
                <>
                  <option value="added">Newest card</option>
                  <option value="updated">Last updated</option>
                </>
              )}
            </Choice>
          </label>
        </div>
      )}
      <div className="row between">
        <small role="status">
          {count} {count === 1 ? "card" : "cards"} ·{" "}
          {money(
            groups.reduce((sum, g) => sum + g.balance, 0),
            currency,
          )}
        </small>
        {filtered && (
          <button className="link ml-auto" onClick={clear}>
            Reset filters
          </button>
        )}
        <div className="switch" role="group" aria-label="Layout">
          <button
            className="icon"
            aria-label="Grid"
            aria-pressed={prefs.view === "grid"}
            onClick={() => save({ view: "grid" })}
          >
            <LayoutGrid />
          </button>
          <button
            className="icon"
            aria-label="List"
            aria-pressed={prefs.view === "list"}
            onClick={() => save({ view: "list" })}
          >
            <List />
          </button>
        </div>
      </div>
      <div className={"groups " + prefs.view}>
        {groups.map(({ retailer: r, cards, balance }) => (
          <details className="panel" key={r.id} open={shop === r.id || undefined}>
            <summary>
              <Mark r={r} />
              <div className="grow min-w-0">
                <strong>{r.name}</strong>
                <small>
                  {h.categories.find((c) => c.id === r.categoryId)?.name} · {cards.length}{" "}
                  {cards.length === 1 ? "card" : "cards"}
                </small>
              </div>
              <strong>{money(balance, currency)}</strong>
              <ChevronRight />
            </summary>
            {/* Spent cards sink below the ones that can still be used. */}
            {[...cards]
              .sort((a, b) => +!a.balance - +!b.balance)
              .map((c) => (
                <div className="cardline row" key={c.id}>
                  <button className="cardrow" disabled={offline} onClick={() => detail(c)}>
                    <span className="grow min-w-0">
                      {c.lastFour ? "•••• " + c.lastFour : "Gift card"}
                      <small>
                        {[
                          visible("owner") && owner(h, c.ownerId),
                          visible("type") &&
                            { unspecified: "", physical: "Physical", digital: "Digital" }[c.type],
                          visible("location") && c.location,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      {c.expires && visible("expires") && (
                        <small
                          className={
                            { expired: "error", soon: "soon", later: "" }[expiry(c.expires)]
                          }
                        >
                          {expiry(c.expires) === "expired" ? "Expired" : "Expires"} {day(c.expires)}
                        </small>
                      )}
                    </span>
                    <strong>{money(c.balance, currency)}</strong>
                    {!offline && <ChevronRight />}
                  </button>
                  {!offline && c.balance > 0 && (
                    <button
                      className="icon quick"
                      aria-label={"Record purchase for " + r.name + " " + (c.lastFour ?? "")}
                      title="Record purchase"
                      onClick={() => detail(c, true)}
                    >
                      <Receipt />
                    </button>
                  )}
                </div>
              ))}
          </details>
        ))}
      </div>
      {!count && (
        <Empty>
          {!h.cards.length && !offline
            ? "Add a gift card to start your collection."
            : "No cards match. Try another search or reset filters."}
        </Empty>
      )}
    </div>
  )
}
