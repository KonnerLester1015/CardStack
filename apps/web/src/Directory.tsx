import { Choice } from "./Choice"
import { useRef, useState } from "react"
import {
  Shirt,
  ShoppingBag,
  Coffee,
  ShoppingCart,
  Film,
  Fuel,
  CreditCard,
  Heart,
  House,
  Gamepad2,
  Tag,
  Tags,
  Layers,
  Plus,
  Search,
  ChevronRight,
  X,
  Upload,
} from "lucide-react"
import {
  reservedCategory,
  storesSeed,
  type Category,
  type Household,
  type Retailer,
} from "../../../packages/shared/schema"
import { findRetailers } from "../../../packages/shared/collection"
import { Field, Modal, Form, api, data, message, plain, searching } from "./ui"
import { RetailerPicker } from "./RetailerPicker"
export const icons = {
  shirt: Shirt,
  bag: ShoppingBag,
  coffee: Coffee,
  cart: ShoppingCart,
  film: Film,
  fuel: Fuel,
  card: CreditCard,
  heart: Heart,
  house: House,
  game: Gamepad2,
  tag: Tag,
  stores: Layers,
}
// Uploaded logo first, then the icon the server fetched from the retailer's website, then initials.
type Logo = Pick<Retailer, "name" | "color" | "assetId" | "siteUrl">
const source = (r: Logo) => {
  if (r.assetId) return "/api/v1/retailers/assets/" + r.assetId
  try {
    return r.siteUrl
      ? "/api/v1/retailers/icons/" + encodeURIComponent(new URL(r.siteUrl).hostname)
      : ""
  } catch {
    return ""
  }
}
// Logos already shown this session appear at once instead of fading in again.
const shown = new Set<string>(),
  full = new Set<string>()
// True when a square picture is solid at its edges and just inside its rounded corners.
function fills(img: HTMLImageElement) {
  const size = img.naturalWidth
  const g = document.createElement("canvas").getContext("2d")
  if (!g || img.naturalHeight !== size) return false
  const near = Math.floor(size * 0.02),
    in9 = Math.floor(size * 0.09),
    mid = size >> 1,
    far = (v: number) => size - 1 - v
  const points = [
    [mid, near],
    [mid, far(near)],
    [near, mid],
    [far(near), mid],
    [in9, in9],
    [far(in9), in9],
    [in9, far(in9)],
    [far(in9), far(in9)],
  ]
  return points.every(([x, y]) => {
    g.clearRect(0, 0, 1, 1)
    g.drawImage(img, x, y, 1, 1, 0, 0, 1, 1)
    return g.getImageData(0, 0, 1, 1).data[3] === 255
  })
}
export function Mark({ r }: { r: Logo }) {
  const src = source(r)
  const [state, setState] = useState({ src: "", loaded: false, failed: false })
  const current = state.src === src ? state : { src, loaded: shown.has(src), failed: false }
  return (
    <span
      className={"mark" + (current.loaded && full.has(src) ? " full" : "")}
      style={{ "--brand": r.color } as React.CSSProperties}
      aria-hidden
    >
      {r.name
        .split(/\s+/)
        .filter((w) => /^[\p{L}\p{N}]/u.test(w))
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase()}
      {src && !current.failed && (
        <img
          src={src}
          alt=""
          loading="lazy"
          className={current.loaded ? "loaded" : ""}
          onLoad={(e) => {
            if (fills(e.currentTarget)) full.add(src)
            shown.add(src)
            setState({ src, loaded: true, failed: false })
          }}
          onError={() => setState({ src, loaded: false, failed: true })}
        />
      )}
    </span>
  )
}
export function Categories({ h, value, omit }: { h: Household; value?: string; omit?: string }) {
  return (
    <label>
      {omit ? "Move retailers to" : "Category"}
      <Choice
        label={omit ? "Move retailers to" : "Category"}
        name="categoryId"
        defaultValue={value ?? h.categories.find((c) => c.seed === "category-tag")?.id}
      >
        {h.categories
          .filter((c) => c.id !== omit)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </Choice>
    </label>
  )
}
// A host such as example.com or a full http(s) address; the server adds https:// when missing.
const address = {
  ...plain,
  inputMode: "url",
  maxLength: 500,
  pattern: String.raw`(https?:\/\/)?([a-zA-Z0-9\-]+\.)+[a-zA-Z]{2,63}(:\d+)?([\/?#]\S*)?`,
} as const
type Props = { h: Household; refresh: () => Promise<void>; close: () => void }
export async function base64(file: File) {
  if (file.size > 1048576) throw Error("Choose a file up to 1 MiB.")
  const bytes = new Uint8Array(await file.arrayBuffer())
  let raw = ""
  for (const byte of bytes) raw += String.fromCharCode(byte)
  return btoa(raw)
}
export function RetailForm({
  h,
  refresh,
  close,
  r,
  onCreated,
  store = false,
}: {
  r?: Retailer
  onCreated?: (id: string) => void
  // Adding a store from a multi-store card's list, which cannot be multi-store itself.
  store?: boolean
} & Props) {
  const [accepts, accept] = useState(r?.accepts ?? []),
    [adding, add] = useState(false),
    [name, rename] = useState(r?.name ?? ""),
    [color, paint] = useState(r?.color ?? "#4f46e5"),
    [preview, show] = useState(""),
    [cleared, clear] = useState(false),
    [problem, fail] = useState("")
  const picker = useRef<HTMLInputElement>(null)
  const listed = !!r && h.retailers.some((other) => other.accepts?.includes(r.id))
  const toggle = (id: string) =>
    accept((list) => (list.includes(id) ? list.filter((other) => other !== id) : [...list, id]))
  const assetId = cleared ? null : (r?.assetId ?? null)
  return (
    <Modal title={r ? "Edit retailer" : "New retailer"} close={close}>
      <Form
        submit="Save retailer"
        onSave={async (f) => {
          const file = f.get("logo") as File | null
          let uploaded = assetId
          if (file?.size)
            uploaded = (
              await api<{ id: string }>("/retailers/assets", "POST", { image: await base64(file) })
            ).id
          const result = await api<{ id: string }>(
            "/retailers" + (r ? "/" + r.id : ""),
            r ? "PATCH" : "POST",
            {
              name: data(f, "name"),
              aliases: data(f, "aliases")
                .split(",")
                .map((a) => a.trim())
                .filter(Boolean),
              categoryId: data(f, "categoryId"),
              color,
              siteUrl: data(f, "siteUrl") || null,
              assetId: uploaded,
              accepts,
              // An edit leaves out the balance-check link, so a saved one is kept.
              ...(r ? { retired: f.has("retired") } : { balanceUrl: null }),
            },
          )
          await refresh()
          onCreated?.(result.id)
          close()
        }}
      >
        <div className="logo-row row flex-wrap">
          {preview ? (
            <span className="mark" aria-hidden>
              <img src={preview} alt="" className="loaded" />
            </span>
          ) : (
            <Mark r={{ name, color, assetId, siteUrl: r?.siteUrl ?? null }} />
          )}
          <label className="secondary upload">
            <Upload />
            {preview || assetId ? "Change logo" : "Upload logo"}
            <input
              ref={picker}
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
              onChange={async (e) => {
                const input = e.currentTarget,
                  file = input.files?.[0]
                fail("")
                try {
                  show(file ? "data:" + file.type + ";base64," + (await base64(file)) : "")
                } catch (error) {
                  input.value = ""
                  show("")
                  fail(message(error))
                }
              }}
            />
          </label>
          {(preview || assetId) && (
            <button
              type="button"
              className="link"
              onClick={() => {
                // Drops a newly chosen file first, then the saved logo.
                if (!preview) return clear(true)
                picker.current!.value = ""
                show("")
              }}
            >
              Remove logo
            </button>
          )}
        </div>
        {problem && (
          <small className="error" role="alert">
            {problem}
          </small>
        )}
        <Field
          label="Retailer name"
          required
          name="name"
          {...plain}
          autoCapitalize="words"
          defaultValue={r?.name}
          maxLength={64}
          onChange={(e) => rename(e.target.value)}
        />
        {!store && !listed && (
          <div className="stack tight">
            <RetailerPicker
              h={h}
              label="Accepted at"
              placeholder="Add stores for a multi-store card"
              exclude={r ? [r.id] : []}
              values={accepts}
              pick={toggle}
              create={() => add(true)}
            />
            {accepts.length > 0 && (
              <div className="row flex-wrap">
                {accepts.map((id) => {
                  const store = h.retailers.find((other) => other.id === id)?.name
                  return (
                    <button
                      key={id}
                      type="button"
                      className="secondary chip"
                      aria-label={"Remove " + store}
                      onClick={() => toggle(id)}
                    >
                      {store}
                      <X />
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
        {/* A list of stores puts the card in the Multi-store category. */}
        {accepts.length > 0 && (
          <input
            type="hidden"
            name="categoryId"
            value={h.categories.find((c) => c.seed === storesSeed)?.id ?? ""}
          />
        )}
        <div className="form-grid">
          {!accepts.length && (
            <Categories h={h} value={r?.accepts?.length ? undefined : r?.categoryId} />
          )}
          <Field
            label="Brand color"
            type="color"
            value={color}
            onChange={(e) => paint(e.target.value)}
          />
        </div>
        <Field
          label="Website"
          name="siteUrl"
          placeholder="example.com"
          defaultValue={r?.siteUrl ?? ""}
          {...address}
          invalid="Enter a valid website address."
        />
        <Field
          label="Also known as"
          name="aliases"
          {...plain}
          autoCapitalize="words"
          placeholder="Nicknames, separated by commas"
          defaultValue={r?.aliases?.join(", ")}
        />
        {r && (
          <label className="row">
            <input type="checkbox" name="retired" defaultChecked={!!r.disabledAt} />
            Hide from new cards
          </label>
        )}
      </Form>
      {adding && (
        <RetailForm h={h} store refresh={refresh} onCreated={toggle} close={() => add(false)} />
      )}
    </Modal>
  )
}
export function Directory({ h, refresh, admin }: { admin: boolean } & Omit<Props, "close">) {
  const [r, choose] = useState<Retailer | null>(),
    [cat, pick] = useState<Category | null>(),
    [search, filter] = useState(""),
    [chosen, narrow] = useState(""),
    [managing, manage] = useState(false)
  // A category deleted while it was the filter falls back to showing everything.
  const within = h.categories.some((c) => c.id === chosen) ? chosen : ""
  const found = findRetailers(h.retailers, search).filter(
    (item) => !within || item.categoryId === within,
  )
  return (
    <>
      <div className="stack">
        {/* Stays in reach while scrolling a long directory. */}
        <div className="retailer-toolbar">
          <div className="search grow min-w-0">
            <Search />
            <input
              {...searching}
              aria-label="Find retailer"
              placeholder="Find retailer"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
          </div>
          {admin && (
            <button className="secondary" aria-label="Categories" onClick={() => manage(true)}>
              <Tags />
              <span>Categories</span>
            </button>
          )}
          <button className="primary" aria-label="New retailer" onClick={() => choose(null)}>
            <Plus />
            <span>New retailer</span>
          </button>
        </div>
        <div className="filterbar" role="group" aria-label="Filters">
          <Choice pill label="Category" value={within} onChange={(e) => narrow(e.target.value)}>
            <option value="">All categories</option>
            {h.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Choice>
          {(search || within) && (
            <button
              className="link"
              onClick={() => {
                filter("")
                narrow("")
              }}
            >
              Clear
            </button>
          )}
        </div>
        {!found.length && (
          <p role="status">
            No matching retailers. Try another name or category, or create a retailer.
          </p>
        )}
        <ul className="retailer-grid">
          {found.map((item) => {
            const tile = (
              <>
                <Mark r={item} />
                <strong>{item.name}</strong>
                {!!item.accepts?.length && (
                  <small>
                    {item.accepts.length} {item.accepts.length === 1 ? "store" : "stores"}
                  </small>
                )}
                {item.disabledAt && <small>Retired</small>}
              </>
            )
            const className = "retailer-tile" + (item.disabledAt ? " retired" : "")
            return (
              <li key={item.id}>
                <button
                  className={className}
                  aria-label={"Edit " + item.name}
                  onClick={() => choose(item)}
                >
                  {tile}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      {managing && (
        <Modal title="Categories" close={() => manage(false)}>
          <div className="stack rows">
            {h.categories.map((c) => {
              const Icon = icons[c.icon]
              return (
                <button key={c.id} className="setting" onClick={() => pick(c)}>
                  <Icon />
                  {c.name}
                  <ChevronRight />
                </button>
              )
            })}
            <button className="secondary" onClick={() => pick(null)}>
              <Plus />
              New category
            </button>
          </div>
        </Modal>
      )}
      {r !== undefined && (
        <RetailForm h={h} r={r ?? undefined} refresh={refresh} close={() => choose(undefined)} />
      )}
      {cat !== undefined && (
        <Modal title={cat ? "Edit category" : "New category"} close={() => pick(undefined)}>
          <Form
            submit="Save category"
            onSave={async (f) => {
              await api("/categories" + (cat ? "/" + cat.id : ""), cat ? "PATCH" : "POST", {
                ...Object.fromEntries(f),
                sortOrder: Number(f.get("sortOrder")),
              })
              await refresh()
              pick(undefined)
            }}
          >
            <Field
              required
              label="Name"
              name="name"
              defaultValue={cat?.name}
              readOnly={reservedCategory(cat?.seed)}
            />
            <Field
              required
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              label="Display order"
              name="sortOrder"
              defaultValue={cat?.sortOrder ?? h.categories.length}
            />
            <label>
              Icon
              <Choice label="Icon" name="icon" defaultValue={cat?.icon ?? "tag"}>
                {Object.keys(icons).map((key) => (
                  <option key={key}>{key}</option>
                ))}
              </Choice>
            </label>
          </Form>
          {cat && !reservedCategory(cat.seed) && (
            <details className="mt-4">
              <summary>Delete category</summary>
              <Form
                danger
                submit="Move and delete"
                onSave={async (f) => {
                  await api("/categories/" + cat.id, "DELETE", { to: data(f, "categoryId") })
                  await refresh()
                  pick(undefined)
                }}
              >
                <Categories h={h} omit={cat.id} />
              </Form>
            </details>
          )}
        </Modal>
      )}
    </>
  )
}
