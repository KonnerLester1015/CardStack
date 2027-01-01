import { Choice } from "./Choice"
import { useEffect, useRef, useState, type ReactNode } from "react"
import {
  ChartPie,
  CircleQuestionMark,
  ChartBar,
  Receipt,
  LayoutGrid,
  List,
  ChevronRight,
  Search,
  ArrowDownUp,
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
import { acceptedAt, select, totals } from "../../../packages/shared/collection"
import { money } from "../../../packages/shared/money"
import { icons, Mark } from "./Directory"
import { day, expiry, Rolling, searching } from "./ui"
import { BudgetDonut } from "./BudgetDonut"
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
// A category's share, which grows from the left once it is on screen, each after the one above.
function Bar({ share, tone, turn }: { share: number; tone: number; turn: number }) {
  const track = useRef<HTMLSpanElement>(null)
  const [shown, show] = useState(false)
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          show(true)
          seen.disconnect()
        }
      },
      { threshold: 1 },
    )
    seen.observe(track.current!)
    return () => seen.disconnect()
  }, [])
  return (
    <span className="bar" ref={track}>
      <span
        className={"tone" + tone}
        style={{ width: shown ? share * 100 + "%" : 0, transitionDelay: 120 + turn * 90 + "ms" }}
      />
    </span>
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
  const unknown = h.cards.filter((c) => c.balanceUnknown).length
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
          <div className="amount">
            <Rolling value={money(balance, currency)} />
          </div>
          <div className="metrics">
            <div className="row text-sm">
              <span>
                <WalletCards />
                {count} active {count === 1 ? "card" : "cards"}
              </span>
              {unknown > 0 && (
                <span>
                  <CircleQuestionMark />
                  {unknown} unknown {unknown === 1 ? "card" : "cards"}
                </span>
              )}
              <span>
                <Store />
                {retailers} {retailers === 1 ? "retailer" : "retailers"}
              </span>
            </div>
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
          <BudgetDonut
            currency={currency}
            slices={list.map((cat) => ({
              id: cat.id,
              name: cat.name,
              value: categories[cat.id],
              tone: Object.keys(icons).indexOf(cat.icon),
            }))}
          />
        )}
        {list.length ? (
          list.map((cat, turn) => {
            const i = Object.keys(icons).indexOf(cat.icon)
            const Icon = icons[cat.icon]
            return (
              <button key={cat.id} className="category" onClick={() => open(cat.id)}>
                <span className={"symbol tone" + i}>
                  <Icon />
                </span>
                <span className="grow min-w-0 text-left">
                  {cat.name}
                  {!donut && <Bar share={categories[cat.id] / balance} tone={i} turn={turn} />}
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
  const visible = (key: CardProperty) => !h.hidden.includes(key)
  const update = (p: Partial<Filters>) => set({ ...f, ...p })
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
      <div className="search">
        <Search />
        <input
          {...searching}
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
      <div className="filterbar" role="group" aria-label="Filters">
        {shop && (
          <button
            className="choice pill on"
            title="Show all retailers"
            onClick={() => restrict("")}
          >
            <span>{h.retailers.find((r) => r.id === shop)?.name}</span>
            <X />
          </button>
        )}
        <Choice
          pill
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
        {visible("owner") && (
          <Choice
            pill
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
        )}
        {visible("type") && (
          <Choice
            pill
            label="Type"
            value={f.type}
            onChange={(e) => update({ type: e.target.value as Filters["type"] })}
          >
            <option value="">All types</option>
            <option value="physical">Physical</option>
            <option value="digital">Digital</option>
          </Choice>
        )}
        {filtered && (
          <button className="link" onClick={clear}>
            Clear
          </button>
        )}
      </div>
      <div className="row between">
        <small role="status">
          {count} {count === 1 ? "card" : "cards"} ·{" "}
          {money(
            groups.reduce((sum, g) => sum + g.balance, 0),
            currency,
          )}
        </small>
        <div className="row ml-auto">
          <Choice
            pill
            label="Sort"
            icon={<ArrowDownUp />}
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
          <div className="switch layouts" role="group" aria-label="Layout">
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
      </div>
      {/* One section per category, in the household's category order. */}
      <div className={"sections " + prefs.view}>
        {h.categories.map((category) => {
          const inside = groups.filter((g) => g.retailer.categoryId === category.id)
          const heading = "category-" + category.id
          return (
            inside.length > 0 && (
              <section
                key={category.id}
                aria-labelledby={heading}
                style={{ "--n": inside.length } as React.CSSProperties}
              >
                <h2 className="section-label" id={heading}>
                  {category.name}
                </h2>
                <div className={"groups " + prefs.view}>
                  {inside.map(({ retailer: r, cards, balance }) => (
                    <details className="panel" key={r.id} open={shop === r.id || undefined}>
                      <summary>
                        <Mark r={r} />
                        <div className="grow min-w-0">
                          <strong>{r.name}</strong>
                          <small>
                            {cards.length} {cards.length === 1 ? "card" : "cards"}
                          </small>
                          {!!r.accepts?.length && (
                            <small className="stores">{acceptedAt(h.retailers, r)}</small>
                          )}
                        </div>
                        <strong>
                          {cards.every((c) => c.balanceUnknown)
                            ? "Unknown"
                            : money(balance, currency)}
                        </strong>
                        <ChevronRight />
                      </summary>
                      {/* Spent cards sink below the ones that can still be used. */}
                      {[...cards]
                        .sort(
                          (a, b) =>
                            +!(a.balance || a.balanceUnknown) - +!(b.balance || b.balanceUnknown),
                        )
                        .map((c) => (
                          <div className="cardline row" key={c.id}>
                            <button
                              className="cardrow"
                              disabled={offline}
                              onClick={() => detail(c)}
                            >
                              <span className="grow min-w-0">
                                {c.lastFour ? "•••• " + c.lastFour : "Gift card"}
                                <small>
                                  {[
                                    visible("owner") && owner(h, c.ownerId),
                                    visible("type") &&
                                      { unspecified: "", physical: "Physical", digital: "Digital" }[
                                        c.type
                                      ],
                                    visible("location") && c.location,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </small>
                                {c.expires && visible("expires") && (
                                  <small
                                    className={
                                      { expired: "error", soon: "soon", later: "" }[
                                        expiry(c.expires)
                                      ]
                                    }
                                  >
                                    {expiry(c.expires) === "expired" ? "Expired" : "Expires"}{" "}
                                    {day(c.expires)}
                                  </small>
                                )}
                              </span>
                              <strong>
                                {c.balanceUnknown ? "Unknown" : money(c.balance, currency)}
                              </strong>
                              {!offline && <ChevronRight />}
                            </button>
                            {!offline && c.balance > 0 && (
                              <button
                                className="icon quick"
                                aria-label={
                                  "Record purchase for " + r.name + " " + (c.lastFour ?? "")
                                }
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
              </section>
            )
          )
        })}
      </div>
      {!count && (
        <Empty>
          {!h.cards.length && !offline
            ? "Add a gift card to start your collection."
            : "No cards match."}
        </Empty>
      )}
    </div>
  )
}
