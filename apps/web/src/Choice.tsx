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
import { rankScore } from "../../../packages/shared/search"
import { Check, ChevronDown, Plus, Search, X } from "lucide-react"
import { plain } from "./ui"

export type Option = {
  value: string
  text: string
  detail?: string
  icon?: ReactNode
  aliases?: string[]
  // Matches found only here rank after direct ones.
  through?: string[]
}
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
  // A compact filter button: shows the label until something other than "" is chosen.
  pill?: boolean
  icon?: ReactNode
  // Picks several: the list stays open and onChange reports each one tapped.
  values?: string[]
}
function optionsOf(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string; children?: ReactNode }>(child)) return []
    if (child.type === Fragment) return optionsOf(child.props.children)
    const text = Children.toArray(child.props.children).join("")
    return [{ value: child.props.value ?? text, text }]
  })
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
  pill,
  icon,
  values,
}: Props) {
  const [local, set] = useState(defaultValue ?? (placeholder ? "" : (options[0]?.value ?? "")))
  const selected = values ? undefined : options.find((o) => o.value === (value ?? local))
  const chosen = (o: Option) => (values ? values.includes(o.value) : o === selected)
  // The first option is the resting state of a filter, so it is not highlighted.
  const on = !!selected?.value && selected !== options[0]
  const [open, show] = useState(false),
    [q, filter] = useState(""),
    [index, focus] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const rows = q.trim()
    ? options
        .map((option) => ({
          option,
          score: rankScore([option.text, ...(option.aliases ?? [])], option.through ?? [], q),
        }))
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
    if (!values) return close()
    // While typing, the next keystroke starts a new search. A dismissed keyboard stays away.
    const input = dialog.current?.querySelector("input")
    if (input && input === document.activeElement) input.select()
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
        className={"choice" + (pill ? " pill" : "") + (pill && on ? " on" : "")}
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
        {icon ?? selected?.icon}
        {pill ? (
          <span>{selected?.value ? selected.text : label}</span>
        ) : (
          <span className={selected ? undefined : "muted"}>
            {selected?.text ?? placeholder}
            {selected?.detail && <small>{selected.detail}</small>}
          </span>
        )}
        <ChevronDown />
      </button>
      {open &&
        createPortal(
          <dialog
            className={"picker" + (search ? " searchable" : "")}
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
                const i = rows.findIndex((o) =>
                  o.text.toLowerCase().startsWith(e.key.toLowerCase()),
                )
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
                  {...plain}
                  enterKeyHint={values ? "enter" : "done"}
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
              aria-multiselectable={values ? true : undefined}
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
                  aria-selected={chosen(o)}
                  data-focused={i === index}
                  // Keeps focus in the search box, so the keyboard does not close between picks.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  {o.icon}
                  <span>
                    {o.text}
                    {o.detail && <small>{o.detail}</small>}
                  </span>
                  {chosen(o) && <Check />}
                </div>
              ))}
            </div>
            {!rows.length && (
              <p role="status">
                {label === "Retailer" || create
                  ? "No matching retailers."
                  : "No matches. Try a different search."}
              </p>
            )}
            {(create || values) && (
              <div className="row picker-foot">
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
                {values && (
                  <button className="primary grow" type="button" onClick={close}>
                    Done
                  </button>
                )}
              </div>
            )}
          </dialog>,
          document.body,
        )}
    </>
  )
}
