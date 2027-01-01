import { useState } from "react"
import { Pencil, Receipt, Scale, Trash2 } from "lucide-react"
import {
  cardProperties,
  type Card,
  type CardProperty,
  type Household,
} from "../../../packages/shared/schema"
import { decimal, money, parseMoney } from "../../../packages/shared/money"
import { api, data, day, expiry, Form, Field, Modal, plain, uuid, Rolling } from "./ui"

import { Feed } from "./Activity"
import { owner } from "./Collection"
import { acceptedAt } from "../../../packages/shared/collection"
import { Mark } from "./Directory"
const titles = {
  purchase: "Record purchase",
  adjust: "Adjust balance",
  delete: "Delete permanently",
}
type Kind = keyof typeof titles
function expiration(date: string) {
  return day(date) + { expired: " · Expired", soon: " · Expiring soon", later: "" }[expiry(date)]
}
export function Detail({
  h,
  c,
  currency,
  allowDelete,
  hidden = [],
  quick = false,
  refresh,
  edit,
  close,
}: {
  h: Household
  c: Card
  currency: string
  allowDelete: boolean
  hidden?: CardProperty[]
  quick?: boolean
  refresh: (text?: string) => Promise<void>
  edit: () => void
  close: () => void
}) {
  const r = h.retailers.find((r) => r.id === c.retailerId)!
  const [kind, choose] = useState<Kind | undefined>(quick ? "purchase" : undefined),
    [key, set] = useState(() => uuid())
  const [remaining, setRemaining] = useState(false)
  const financial = kind === "purchase" || kind === "adjust"
  const balance = c.balanceUnknown ? "Unknown" : money(c.balance, currency)
  const label = (k: Kind) => (k === "adjust" && c.balanceUnknown ? "Set balance" : titles[k])
  const open = (k: Kind) => {
    setRemaining(false)
    set(uuid())
    choose(k)
  }
  const actionDialog = kind && (
    <Modal title={label(kind)} close={quick ? close : () => choose(undefined)}>
      <Form
        submit={label(kind)}
        danger={kind === "delete"}
        onSave={async (f) => {
          const entered = financial ? parseMoney(data(f, "amount"), currency) : 0
          const byBalance = kind === "purchase" && remaining
          if (byBalance && entered >= c.balance)
            throw Error("Enter a new balance lower than the current balance.")
          const fields = financial
            ? {
                amount: byBalance ? c.balance - entered : entered,
                note: data(f, "note"),
                requestId: key,
              }
            : kind === "delete"
              ? { confirm: data(f, "confirm") }
              : {}
          await api(
            "/cards/" + c.id + (kind === "delete" ? "" : "/" + kind),
            kind === "delete" ? "DELETE" : "POST",
            { version: c.version, ...fields },
          )
          await refresh(
            {
              purchase: "Purchase recorded.",
              delete: "Card deleted.",
              adjust: "Balance adjusted.",
            }[kind],
          )
          close()
        }}
      >
        <p>
          {r.name} {c.lastFour && "•••• " + c.lastFour} · {owner(h, c.ownerId)} · Current balance{" "}
          {balance}
        </p>
        {financial ? (
          <>
            {kind === "purchase" && (
              <div className="switch" role="group" aria-label="Purchase entry">
                <button type="button" aria-pressed={!remaining} onClick={() => setRemaining(false)}>
                  Amount spent
                </button>
                <button type="button" aria-pressed={remaining} onClick={() => setRemaining(true)}>
                  New balance
                </button>
              </div>
            )}
            <Field
              key={String(remaining)}
              label={
                kind === "adjust"
                  ? c.balanceUnknown
                    ? "Current balance"
                    : "Corrected balance"
                  : remaining
                    ? "New balance"
                    : "Amount"
              }
              inputMode="decimal"
              name="amount"
              prefix="$"
              required
              placeholder={kind === "adjust" ? decimal(c.balance, currency) : "0"}
            />
            <Field label="Description" name="note" maxLength={160} />
          </>
        ) : (
          <>
            <p>
              {c.balance > 0 && (
                <strong className="error block">
                  This card still has {money(c.balance, currency)}. Deleting it removes that balance
                  from CardStack.
                </strong>
              )}
              Card details and descriptions will be removed. Redacted financial events and actor
              names remain.
            </p>
            <Field
              {...plain}
              autoCapitalize="characters"
              label="Type DELETE to confirm"
              name="confirm"
              required
              pattern="DELETE"
            />
          </>
        )}
      </Form>
    </Modal>
  )
  if (quick) return actionDialog
  const details: Record<CardProperty, string | null | undefined> = {
    owner: owner(h, c.ownerId),
    category: h.categories.find((a) => a.id === r.categoryId)?.name,
    type: c.type === "digital" ? "Digital" : "Physical",
    location: c.location,
    acquired: c.acquired && day(c.acquired),
    expires: c.expires && expiration(c.expires),
    notes: c.notes,
    added:
      day(c.createdAt) + " · " + (h.people.find((p) => p.id === c.creatorId)?.name ?? "Imported"),
    updated: day(c.updatedAt),
  }
  const shown = (Object.keys(details) as CardProperty[]).filter(
    (key) => details[key] && !hidden.includes(key),
  )
  return (
    <Modal title={r.name} close={close}>
      <div className="stack">
        <div className="row">
          <Mark r={r} />
          <div className="grow min-w-0">
            <small>{c.lastFour ? "•••• " + c.lastFour : "Gift card"}</small>
            <h1>
              <Rolling value={balance} />
            </h1>
          </div>
          <button className="secondary" onClick={edit}>
            <Pencil />
            Edit
          </button>
        </div>
        <div className="detail-actions">
          {c.balance > 0 && (
            <button className="primary" onClick={() => open("purchase")}>
              <Receipt />
              {titles.purchase}
            </button>
          )}
          <button className="secondary" onClick={() => open("adjust")}>
            <Scale />
            {label("adjust")}
          </button>
        </div>
        {!!r.accepts?.length && <p>{acceptedAt(h.retailers, r)}</p>}
        {shown.length > 0 && (
          <dl>
            {shown.map((key) => (
              <div key={key} className="row between fact">
                <dt className="muted">{cardProperties[key]}</dt>
                <dd className="text-right whitespace-pre-wrap wrap-anywhere">{details[key]}</dd>
              </div>
            ))}
          </dl>
        )}
        <h2>History</h2>
        <Feed h={h} currency={currency} card={c.id} />
        {allowDelete && (
          <div className="detail-danger">
            <button className="link error" onClick={() => open("delete")}>
              <Trash2 />
              {titles.delete}
            </button>
          </div>
        )}
      </div>
      {actionDialog}
    </Modal>
  )
}
