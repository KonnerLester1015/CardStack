import { RetailerPicker } from "./RetailerPicker"
import { Choice } from "./Choice"
import { CardPicker } from "./CardPicker"
import { DateField } from "./DateField"
import { useEffect, useState } from "react"
import {
  ArrowUpRight,
  ArrowDownLeft,
  Archive,
  RotateCcw,
  Pencil,
  Plus,
  Trash2,
  Equal,
} from "lucide-react"
import { eventType, type Activity, type Household } from "../../../packages/shared/schema"
import { money } from "../../../packages/shared/money"
import { api, message } from "./ui"
import { Empty } from "./Collection"
const names = {
  opening: "Card added",
  purchase: "Purchase",
  adjust: "Adjustment",
  reload: "Reload",
  archive: "Archived",
  restore: "Restored",
  edit: "Details updated",
  delete: "Deleted",
}
const symbols = {
  opening: Plus,
  purchase: ArrowUpRight,
  adjust: Equal,
  reload: ArrowDownLeft,
  archive: Archive,
  restore: RotateCcw,
  edit: Pencil,
  delete: Trash2,
}
const ranges = {
  "": "Any time",
  "7": "Last 7 days",
  "30": "Last 30 days",
  year: "This year",
  custom: "Custom dates",
}
// The first local day a preset covers, as YYYY-MM-DD.
function since(range: string) {
  if (!range || range === "custom") return ""
  const d = new Date()
  if (range === "year") d.setMonth(0, 1)
  else d.setDate(d.getDate() - Number(range) + 1)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-")
}
function LocalTime({ value }: { value: string }) {
  const [exact, toggle] = useState(false)
  const d = new Date(value),
    today = new Date(),
    yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  const label =
    d.toDateString() === today.toDateString()
      ? "Today"
      : d.toDateString() === yesterday.toDateString()
        ? "Yesterday"
        : d.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
          })
  return (
    <button
      type="button"
      className="time"
      aria-pressed={exact}
      title={d.toLocaleString()}
      onClick={() => toggle(!exact)}
    >
      <time dateTime={value}>
        {exact
          ? d.toLocaleString()
          : label + ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
      </time>
    </button>
  )
}
export function Feed({
  h,
  currency,
  card,
  recent = false,
}: {
  h: Household
  currency: string
  card?: string
  recent?: boolean
}) {
  const [q, set] = useState<Record<string, string>>({}),
    [page, move] = useState(1),
    [range, span] = useState("")
  const filterable = !recent && !card
  const [result, load] = useState<{ events: Activity[]; more: boolean }>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(true)
  useEffect(() => {
    let live = true
    const params = new URLSearchParams({ page: String(page), limit: recent ? "5" : "25" })
    if (card) params.set("card", card)
    for (const [k, v] of Object.entries(q)) {
      if (!v) continue
      if (k === "from" || k === "until") {
        const date = new Date(v + "T00:00")
        if (k === "until") date.setDate(date.getDate() + 1)
        if (!Number.isNaN(date.getTime())) params.set(k, date.toISOString())
      } else params.set(k, v)
    }
    fail("")
    wait(true)
    api<{ events: Activity[]; more: boolean }>("/activity?" + params)
      .then((r) => {
        if (live) load(r)
      })
      .catch((e) => {
        if (live) fail(message(e))
      })
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [h, card, q, page, recent])
  const field = (name: string) => ({
    value: q[name] ?? "",
    onChange: (e: { target: { value: string } }) => {
      move(1)
      set({ ...q, [name]: e.target.value })
    },
  })
  const bar = filterable && (
    <div className="filterbar" role="group" aria-label="Filters">
      <RetailerPicker
        h={h}
        pill
        value={q.retailer ?? ""}
        pick={(value) => field("retailer").onChange({ target: { value } })}
      />
      <CardPicker
        h={h}
        pill
        cards={h.cards}
        currency={currency}
        value={q.card ?? ""}
        pick={(value) => field("card").onChange({ target: { value } })}
      />
      <Choice pill label="Member" {...field("actor")}>
        <option value="">All members</option>
        {h.people.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </Choice>
      <Choice pill label="Event" {...field("type")}>
        <option value="">All events</option>
        {eventType.options
          .filter((k) => k !== "archive" && k !== "restore")
          .map((k) => (
            <option key={k} value={k}>
              {names[k]}
            </option>
          ))}
      </Choice>
      <Choice
        pill
        label="Date"
        value={range}
        onChange={(e) => {
          const next = e.target.value
          span(next)
          move(1)
          set({ ...q, from: since(next), until: "" })
        }}
        options={Object.entries(ranges).map(([value, text]) => ({ value, text }))}
      />
      {range === "custom" && (
        <>
          <DateField
            pill
            label="From"
            value={q.from ?? ""}
            onChange={(value) => field("from").onChange({ target: { value } })}
          />
          <DateField
            pill
            label="Through"
            value={q.until ?? ""}
            onChange={(value) => field("until").onChange({ target: { value } })}
          />
        </>
      )}
      {(range || Object.values(q).some(Boolean)) && (
        <button
          className="link"
          onClick={() => {
            set({})
            span("")
            move(1)
          }}
        >
          Clear
        </button>
      )}
    </div>
  )
  const list = (
    <div className={"feed" + (filterable ? " panel" : "")} aria-busy={busy}>
      {error ? (
        <div role="alert" className="error">
          {error}
        </div>
      ) : !result ? (
        <div className="skeleton" role="status" aria-label="Loading activity" />
      ) : !result.events.length ? (
        <Empty>
          {Object.values(q).some(Boolean)
            ? "No events match these filters."
            : "Your card activity will appear here."}
        </Empty>
      ) : (
        result.events.map((e) => {
          // Looked up live, so a deleted card's history stays redacted.
          const digits = h.cards.find((c) => c.id === e.cardId)?.lastFour
          const number = digits ? "•••• " + digits : ""
          const Icon = symbols[e.kind],
            credit = (e.delta ?? 0) > 0
          return (
            <div className="event row" key={e.id}>
              <span className={"symbol " + (credit ? "tone1" : "tone0")}>
                <Icon />
              </span>
              <div className="grow min-w-0">
                <strong>{card ? names[e.kind] : (e.retailerName + " " + number).trim()}</strong>
                <small>
                  {!card && names[e.kind] + " · "}
                  {e.actorName} · <LocalTime value={e.occurredAt} />
                </small>
                {!recent && e.note && <small>{e.note}</small>}
              </div>
              {/* A card added at 0 may be of unknown balance, so no amount is claimed. */}
              {e.delta !== null && !(e.kind === "opening" && e.after === 0) && (
                <div className="text-right min-w-0">
                  <strong className={credit ? "credit" : e.delta < 0 ? "debit" : ""}>
                    {credit ? "+" : ""}
                    {money(e.delta, currency)}
                  </strong>
                  {!recent && (
                    <small>
                      {money(e.before!, currency)} → {money(e.after!, currency)}
                    </small>
                  )}
                </div>
              )}
            </div>
          )
        })
      )}
      {!recent && (page > 1 || result?.more) && (
        <div className="row between pager">
          <button
            className="secondary"
            disabled={busy || page === 1}
            onClick={() => move(page - 1)}
          >
            Previous
          </button>
          <small>Page {page}</small>
          <button
            className="secondary"
            disabled={busy || !result?.more}
            onClick={() => move(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
  if (!filterable) return list
  return (
    <div className="stack">
      {bar}
      {list}
    </div>
  )
}
