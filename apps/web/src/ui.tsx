import { Choice } from "./Choice"
import { useEffect, useId, useRef, useState, type ReactNode, type ComponentProps } from "react"
import { LockKeyhole, X } from "lucide-react"
import { currencies } from "../../../packages/shared/money"
export class Failure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message)
  }
}
export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch("/api/v1" + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => null))?.error
    if (err?.code === "session" || err?.code === "temporary")
      window.dispatchEvent(new Event("invalid"))
    throw new Failure(err?.message || "Server unavailable. Try again.", res.status, err?.code)
  }
  return res.json()
}
export const message = (e: unknown) =>
  e instanceof DOMException && e.name === "TimeoutError"
    ? "CardStack took too long to respond. Refresh to check whether your change was saved."
    : e instanceof TypeError
      ? "Unable to reach CardStack. Check your connection."
      : e instanceof Error
        ? e.message
        : "Operation failed."
// Calendar dates (YYYY-MM-DD) are local days; timestamps are instants.
export const day = (value: string) =>
  new Date(value.length === 10 ? value + "T00:00" : value).toLocaleDateString(undefined, {
    dateStyle: "medium",
  })
export function expiry(date: string) {
  const days = (new Date(date + "T23:59:59").getTime() - Date.now()) / 86400000
  return days < 0 ? "expired" : days <= 30 ? "soon" : "later"
}
// crypto.randomUUID is unavailable when CardStack is opened over plain HTTP on a private network.
export function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-")
}
export const data = (f: FormData, key: string) => String(f.get(key) ?? "")
export type Task = (f: FormData) => Promise<unknown>
export function Form({
  children,
  submit,
  onSave,
  onInvalid,
  danger = false,
  secondary = false,
  cancel,
}: {
  children: ReactNode
  submit: string
  onSave: Task
  // Runs when native validation stops the save, for checks the browser cannot make.
  onInvalid?: () => void
  danger?: boolean
  cancel?: () => void
  secondary?: boolean
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  return (
    <form
      className="stack"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy || e.target !== e.currentTarget) return
        const form = e.currentTarget
        setError("")
        if (!form.checkValidity()) {
          onInvalid?.()
          const first = form.querySelector<HTMLElement>(
            "input:invalid, select:invalid, textarea:invalid",
          )
          const details = first?.closest("details")
          if (details) details.open = true
          first?.focus()
          return
        }
        const fields = new FormData(form)
        setBusy(true)
        try {
          await onSave(fields)
        } catch (err) {
          setError(message(err))
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <div className={cancel ? "confirm-actions" : "contents"}>
        <button className={danger ? "danger" : secondary ? "secondary" : "primary"} disabled={busy}>
          {busy ? "Working…" : submit}
        </button>
        {cancel && (
          <button className="secondary" type="button" disabled={busy} onClick={cancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
export function Field({
  label,
  invalid,
  onChange,
  onInvalid,
  ...rest
}: ComponentProps<"input"> & { label: string; invalid?: string }) {
  const id = useId()
  const [error, setError] = useState("")
  // Lets CSS mute an empty date field, which browsers render like a filled one.
  const [empty, setEmpty] = useState(!(rest.value ?? rest.defaultValue))
  return (
    <label>
      <span id={id + "-label"}>{label}</span>
      <input
        aria-labelledby={rest["aria-label"] ? undefined : id + "-label"}
        {...rest}
        aria-invalid={error ? true : rest["aria-invalid"]}
        aria-describedby={
          [rest["aria-describedby"], error && id].filter(Boolean).join(" ") || undefined
        }
        onInvalid={(event) => {
          const input = event.currentTarget
          setError(
            invalid && (input.validity.patternMismatch || input.validity.typeMismatch)
              ? invalid
              : input.validity.patternMismatch
                ? input.pattern === "[0-9]{4}"
                  ? "Enter exactly four digits."
                  : "Enter " + input.pattern + " to confirm."
                : input.validationMessage,
          )
          onInvalid?.(event)
        }}
        data-empty={rest.type === "date" && empty ? "" : undefined}
        onClick={(event) => {
          // Open the calendar from anywhere in a date field, not just the icon.
          if (rest.type === "date") event.currentTarget.showPicker?.()
          rest.onClick?.(event)
        }}
        onChange={(event) => {
          setError("")
          setEmpty(!event.currentTarget.value)
          onChange?.(event)
        }}
      />
      {error && (
        <span className="field-error error" id={id} role="alert">
          {error}
        </span>
      )}
    </label>
  )
}
export function Currency({ value = "USD" }: { value?: string }) {
  return (
    <label>
      Household currency
      <Choice label="Household currency" name="currency" defaultValue={value}>
        {currencies.map((code) => (
          <option key={code}>{code}</option>
        ))}
      </Choice>
    </label>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      <div className="row between modal-head">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Restricted() {
  return (
    <small className="restricted row">
      <LockKeyhole /> Admin only
    </small>
  )
}
export function Brand() {
  return (
    <div className="brand">
      <svg
        aria-hidden
        width="38"
        height="38"
        style={{ width: 38, height: 38 }}
        viewBox="0 0 100 100"
      >
        <rect width="100" height="100" rx="24" fill="var(--primary)" />
        <g transform="rotate(-12 50 50)">
          <rect
            x="21"
            y="23"
            width="56"
            height="38"
            rx="7"
            fill="color-mix(in srgb,var(--primary),white 55%)"
          />
        </g>
        <rect x="20" y="39" width="62" height="40" rx="8" fill="#FFFFFF" />
        <path d="M51 39V79M20 54H82" stroke="var(--primary)" strokeWidth="5" />
        <path
          d="M51 39C27 39 32 19 44 29L51 39C75 39 70 19 58 29Z"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="4"
          strokeLinejoin="round"
        />
      </svg>
      CardStack
    </div>
  )
}
