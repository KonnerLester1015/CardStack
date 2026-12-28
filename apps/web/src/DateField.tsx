import { Fragment, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from "lucide-react"
import { day } from "./ui"

// Calendar dates are YYYY-MM-DD. UTC arithmetic keeps daylight saving from shifting a day.
const iso = (d: Date) => d.toISOString().slice(0, 10)
const at = (value: string) => new Date(value + "T00:00Z")
const today = () => {
  const d = new Date()
  return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())))
}
const addDays = (value: string, days: number) => {
  const d = at(value)
  d.setUTCDate(d.getUTCDate() + days)
  return iso(d)
}
const addMonths = (value: string, months: number) => {
  const d = at(value),
    date = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(date, last))
  return iso(d)
}
const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

export function DateField({
  label,
  name,
  value,
  defaultValue = "",
  onChange,
  pill,
}: {
  label: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  // A compact filter button.
  pill?: boolean
}) {
  const [local, set] = useState(defaultValue)
  const selected = value ?? local
  const [open, show] = useState(false),
    [cursor, move] = useState(today)
  const trigger = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    refocus = useRef(false)
  function close() {
    dialog.current?.close()
    show(false)
    trigger.current?.focus({ preventScroll: true })
  }
  function choose(next: string) {
    set(next)
    onChange?.(next)
    close()
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [open])
  useLayoutEffect(() => {
    if (!open || !refocus.current) return
    refocus.current = false
    dialog.current?.querySelector<HTMLButtonElement>('[data-date="' + cursor + '"]')?.focus()
  }, [open, cursor])
  const first = cursor.slice(0, 8) + "01"
  const length = at(addDays(addMonths(first, 1), -1)).getUTCDate()
  const jump = (text: string, months: number, Icon: typeof ChevronLeft) => (
    <button
      type="button"
      className="icon"
      aria-label={text}
      onClick={() => move(addMonths(cursor, months))}
    >
      <Icon />
    </button>
  )
  // A filter button stands alone; a form field has its label above it.
  const Wrap = pill ? Fragment : "label"
  return (
    <Wrap>
      {!pill && label}
      {name && <input type="hidden" name={name} value={selected} />}
      <button
        type="button"
        ref={trigger}
        className={"choice" + (pill ? " pill" : "") + (pill && selected ? " on" : "")}
        aria-label={label + (selected ? ", " + day(selected) : "")}
        aria-haspopup="dialog"
        onClick={() => {
          move(selected || today())
          refocus.current = true
          show(true)
        }}
      >
        <span className={selected || pill ? undefined : "muted"}>
          {selected ? day(selected) : pill ? label : "Select date"}
        </span>
        <CalendarDays />
      </button>
      {open &&
        createPortal(
          <dialog
            className="picker calendar"
            aria-label={label}
            ref={dialog}
            onCancel={(e) => {
              e.preventDefault()
              e.stopPropagation()
              close()
            }}
            onClick={(e) => {
              e.stopPropagation()
              if (e.target === dialog.current) close()
            }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="calendar-body">
              <div className="row between">
                <h2>{label}</h2>
                <button type="button" aria-label="Close calendar" className="icon" onClick={close}>
                  <X />
                </button>
              </div>
              <div className="row between">
                {jump("Previous year", -12, ChevronsLeft)}
                {jump("Previous month", -1, ChevronLeft)}
                <strong className="grow text-center" aria-live="polite">
                  {at(first).toLocaleDateString(undefined, {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </strong>
                {jump("Next month", 1, ChevronRight)}
                {jump("Next year", 12, ChevronsRight)}
              </div>
              <div
                className="days"
                onKeyDown={(e) => {
                  if (!(e.key in steps)) return
                  e.preventDefault()
                  refocus.current = true
                  move(addDays(cursor, steps[e.key]))
                }}
              >
                {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                  <small key={d} aria-hidden>
                    {d}
                  </small>
                ))}
                {Array.from({ length: at(first).getUTCDay() }, (_, i) => (
                  <span key={"blank" + i} />
                ))}
                {Array.from({ length }, (_, i) => {
                  const date = addDays(first, i)
                  return (
                    <button
                      key={date}
                      type="button"
                      data-date={date}
                      aria-label={day(date)}
                      aria-pressed={date === selected}
                      aria-current={date === today() ? "date" : undefined}
                      onClick={() => choose(date)}
                    >
                      {i + 1}
                    </button>
                  )
                })}
              </div>
              <div className="row between">
                <button type="button" className="link" onClick={() => choose(today())}>
                  Today
                </button>
                <button type="button" className="link" onClick={() => choose("")}>
                  Clear
                </button>
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </Wrap>
  )
}
