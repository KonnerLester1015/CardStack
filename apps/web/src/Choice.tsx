import {
  Children,
  Fragment,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { Check, ChevronDown, Plus, Search, X } from "lucide-react"

export type Option = { value: string; text: string; detail?: string; icon?: ReactNode }
type Props = {
  label: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (event: { target: { value: string } }) => void
  options?: Option[]
  children?: ReactNode
  placeholder?: string
  create?: () => void
  search?: boolean
  hint?: string
}
function optionsOf(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string; children?: ReactNode }>(child)) return []
    if (child.type === Fragment) return optionsOf(child.props.children)
    const text = Children.toArray(child.props.children).join("")
    return [{ value: child.props.value ?? text, text }]
  })
}
const fold = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
// Rank exact and partial matches first, then tolerate small typing errors in a prefix.
function matchScore(name: string, term: string) {
  if (name === term) return 0
  const index = name.indexOf(term)
  if (index >= 0) return 1 + index
  if (term.length < 3 || term.length > name.length + 2) return Infinity
  const limit = term.length >= 6 ? 2 : 1
  const prefix = name.slice(0, term.length + limit)
  let previous = Array.from({ length: prefix.length + 1 }, (_, i) => i)
  let older = previous
  for (let i = 1; i <= term.length; i++) {
    const row = [i]
    for (let j = 1; j <= prefix.length; j++) {
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + Number(term[i - 1] !== prefix[j - 1]),
      )
      if (i > 1 && j > 1 && term[i - 1] === prefix[j - 2] && term[i - 2] === prefix[j - 1])
        row[j] = Math.min(row[j], older[j - 2] + 1)
    }
    older = previous
    previous = row
  }
  const distance = Math.min(...previous)
  return distance <= limit ? 100 + distance : Infinity
}
export function Choice({
  label,
  name,
  value,
  defaultValue,
  onChange,
  children,
  options = optionsOf(children),
  placeholder,
  create,
  search = options.length > 10,
  hint,
}: Props) {
  const [local, set] = useState(defaultValue ?? (placeholder ? "" : (options[0]?.value ?? "")))
  const selected = options.find((o) => o.value === (value ?? local))
  const [open, show] = useState(false),
    [q, filter] = useState(""),
    [index, focus] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const term = fold(q.trim())
  const rows = term
    ? options
        .map((option) => ({ option, score: matchScore(fold(option.text), term) }))
        .filter((item) => Number.isFinite(item.score))
        .sort((a, b) => a.score - b.score || a.option.text.length - b.option.text.length)
        .map((item) => item.option)
    : options
  const active = rows[index] ? id + "-" + index : undefined
  function close() {
    dialog.current?.close()
    show(false)
    trigger.current?.focus({ preventScroll: true })
  }
  function choose(o: Option) {
    set(o.value)
    onChange?.({ target: { value: o.value } })
    close()
  }
  function start() {
    filter("")
    focus(Math.max(0, options.indexOf(selected!)))
    show(true)
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = dialog.current!
    el.showModal()
    el.querySelector<HTMLElement>(search ? "input" : "[role=listbox]")?.focus()
    return () => el.close()
  }, [open, search])
  useLayoutEffect(() => {
    if (open && active) document.getElementById(active)?.scrollIntoView({ block: "nearest" })
  }, [open, active, q])
  const listId = id + "-list"
  return (
    <>
      {name && <input type="hidden" name={name} value={selected?.value ?? ""} />}
      <button
        type="button"
        ref={trigger}
        className="choice"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        onClick={start}
        onKeyDown={(e) => {
          if (["ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault()
            start()
          }
        }}
      >
        {selected?.icon}
        <span className={selected ? undefined : "muted"}>
          {selected?.text ?? placeholder}
          {selected?.detail && <small>{selected.detail}</small>}
        </span>
        <ChevronDown />
      </button>
      {open &&
        createPortal(
          <dialog
            className="picker"
            aria-label={label}
            ref={dialog}
            id={id}
            onCancel={(e) => {
              e.preventDefault()
              e.stopPropagation()
              close()
            }}
            onClick={(e) => {
              e.stopPropagation()
              if (e.target === dialog.current) {
                const box = e.currentTarget.getBoundingClientRect()
                if (
                  e.clientX < box.left ||
                  e.clientX > box.right ||
                  e.clientY < box.top ||
                  e.clientY > box.bottom
                )
                  close()
              }
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.target instanceof HTMLButtonElement) return
              if (e.key === "Enter" || (!search && e.key === " ")) {
                e.preventDefault()
                if (rows[index]) choose(rows[index])
                return
              }
              const next: Record<string, number> = {
                ArrowDown: index + 1,
                ArrowUp: index - 1,
                Home: 0,
                End: rows.length - 1,
              }
              if (Object.hasOwn(next, e.key) && (!search || e.key.startsWith("Arrow"))) {
                e.preventDefault()
                focus(Math.max(0, Math.min(rows.length - 1, next[e.key])))
              }
              if (!search && e.key.length === 1) {
                const i = rows.findIndex((o) => fold(o.text).startsWith(fold(e.key)))
                if (i >= 0) focus(i)
              }
            }}
          >
            <div className="row between">
              <h2>{label}</h2>
              <button type="button" aria-label="Close selection" className="icon" onClick={close}>
                <X />
              </button>
            </div>
            {search && (
              <div className="search">
                <Search />
                <input
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={active}
                  aria-autocomplete="list"
                  aria-label={"Search " + label.toLowerCase()}
                  placeholder={"Search " + label.toLowerCase()}
                  autoComplete="off"
                  value={q}
                  onChange={(e) => {
                    filter(e.target.value)
                    focus(0)
                  }}
                />
              </div>
            )}
            {hint && !q && <small>{hint}</small>}
            <div
              className="options"
              id={listId}
              role="listbox"
              aria-label={label}
              tabIndex={search ? undefined : 0}
              aria-activedescendant={search ? undefined : active}
            >
              {rows.map((o, i) => (
                <div
                  className="option row"
                  role="option"
                  aria-label={o.text}
                  id={id + "-" + i}
                  key={o.value}
                  aria-selected={o === selected}
                  data-focused={i === index}
                  onClick={() => choose(o)}
                >
                  {o.icon}
                  <span>
                    {o.text}
                    {o.detail && <small>{o.detail}</small>}
                  </span>
                  {o === selected && <Check />}
                </div>
              ))}
            </div>
            {!rows.length && (
              <p role="status">
                {label === "Retailer"
                  ? "No matching retailers."
                  : "No matches. Try a different search."}
              </p>
            )}
            {create && (
              <button
                className="link"
                type="button"
                onClick={() => {
                  close()
                  create()
                }}
              >
                <Plus />
                Create custom retailer
              </button>
            )}
          </dialog>,
          document.body,
        )}
    </>
  )
}
