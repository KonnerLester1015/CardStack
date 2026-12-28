import { useRef, useState } from "react"
import { CircleMinus, CirclePlus } from "lucide-react"
import { cardProperties, type CardProperty, type Household } from "../../../packages/shared/schema"
import { api, message, Modal } from "./ui"

// In the same order and widths as the card form. Entries without a key are always shown.
const form: { label: string; key?: CardProperty; wide?: boolean; required?: boolean }[] = [
  { label: "Retailer", wide: true, required: true },
  { label: "Available balance", wide: true, required: true },
  { label: "Owner", key: "owner" },
  { label: "Last four digits" },
  { label: "Card type", key: "type" },
  { label: "Location", key: "location" },
  { label: "Date acquired", key: "acquired" },
  { label: "Expiration date", key: "expires" },
  { label: "Notes", key: "notes", wide: true },
]
const details: CardProperty[] = ["category", "added", "updated"]

export function CardFields({
  h,
  refresh,
  close,
}: {
  h: Household
  refresh: () => Promise<void>
  close: () => void
}) {
  const [hidden, set] = useState(h.hidden),
    [error, fail] = useState("")
  const latest = useRef(h.hidden),
    queue = useRef(Promise.resolve())
  const toggle = (key: CardProperty) => {
    const next = latest.current.includes(key)
      ? latest.current.filter((k) => k !== key)
      : [...latest.current, key]
    latest.current = next
    set(next)
    fail("")
    // One request at a time, so quick clicks are saved in the order they were made.
    queue.current = queue.current.then(async () => {
      try {
        await api("/settings", "PATCH", { hidden: next })
        await refresh()
      } catch (e) {
        latest.current = h.hidden
        set(h.hidden)
        fail(message(e))
      }
    })
  }
  const tile = (label: string, key?: CardProperty, wide?: boolean, required?: boolean) => {
    const off = !!key && hidden.includes(key)
    const content = (
      <>
        <span>
          {label}
          {required && <span className="required">*</span>}
        </span>
        <i />
      </>
    )
    const className = "tile" + (wide ? " wide" : "") + (off ? " off" : "")
    return key ? (
      <button
        key={label}
        type="button"
        className={className}
        aria-label={(off ? "Show " : "Hide ") + label}
        onClick={() => toggle(key)}
      >
        {content}
        {off ? <CirclePlus className="toggle" /> : <CircleMinus className="toggle" />}
      </button>
    ) : (
      <div key={label} className={className + " fixed-field"}>
        {content}
      </div>
    )
  }
  return (
    <Modal title="Card fields" close={close}>
      <div className="stack">
        <p>
          Tap a field to remove it for everyone in the household, or to add it back. Saved values
          are kept.
        </p>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <div className="form-grid">{form.map((f) => tile(f.label, f.key, f.wide, f.required))}</div>
        <h2>Also in card details</h2>
        <div className="form-grid">{details.map((key) => tile(cardProperties[key], key))}</div>
      </div>
    </Modal>
  )
}
