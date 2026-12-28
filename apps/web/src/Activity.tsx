import { RetailerPicker } from "./RetailerPicker"
import { Choice } from "./Choice"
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
    [page, move] = useState(1)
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
    "data-empty": q[name] ? undefined : "",
    onChange: (e: { target: { value: string } }) => {
      move(1)
      set({ ...q, [name]: e.target.value })
    },
  })
  return (
    <div className="feed" aria-busy={busy}>
      {!recent && !card && (
        <details>
          <summary>Filter activity</summary>
          <div className="filters mb-4">
            <RetailerPicker
              h={h}
              value={q.retailer ?? ""}
              pick={(value) => field("retailer").onChange({ target: { value } })}
            />
            <label>
              Card
              <Choice label="Card" {...field("card")}>
                <option value="">All cards</option>
                {h.cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {h.retailers.find((r) => r.id === c.retailerId)?.name} {c.lastFour} ·{" "}
                    {c.id.slice(0, 6)}
                  </option>
                ))}
              </Choice>
            </label>
            <label>
              Member
              <Choice label="Member" {...field("actor")}>
                <option value="">All members</option>
                {h.people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Choice>
            </label>
            <label>
              Event
              <Choice label="Event" {...field("type")}>
                <option value="">All events</option>
                {eventType.options
                  .filter((k) => k !== "archive" && k !== "restore")
                  .map((k) => (
                    <option key={k} value={k}>
                      {names[k]}
                    </option>
                  ))}
              </Choice>
            </label>
            <label>
              From
              <input type="date" {...field("from")} />
            </label>
            <label>
              Through
              <input type="date" {...field("until")} />
            </label>
            <button
              className="link"
              onClick={() => {
                set({})
                move(1)
              }}
            >
              Reset
            </button>
          </div>
        </details>
      )}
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
          const Icon = symbols[e.kind],
            credit = (e.delta ?? 0) > 0
          return (
            <div className="event row" key={e.id}>
              <span className={"symbol " + (credit ? "tone1" : "tone0")}>
                <Icon />
              </span>
              <div className="grow min-w-0">
                <strong>{card ? names[e.kind] : e.retailerName}</strong>
                <small>
                  {!card && names[e.kind] + " · "}
                  {e.actorName} · <LocalTime value={e.occurredAt} />
                </small>
                {!recent && e.note && <small>{e.note}</small>}
              </div>
              {e.delta !== null && (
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
}
