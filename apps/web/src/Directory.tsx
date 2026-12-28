import { Choice } from "./Choice"
import { useState } from "react"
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
  Plus,
  Search,
  ChevronRight,
} from "lucide-react"
import type { Category, Household, Retailer } from "../../../packages/shared/schema"
import { Field, Modal, Form, api, data } from "./ui"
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
}
// Uploaded logo first, then the icon the server fetched from the retailer's website, then initials.
const source = (r: Retailer) => {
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
const shown = new Set<string>()
export function Mark({ r }: { r: Retailer }) {
  const src = source(r)
  const [state, setState] = useState({ src: "", loaded: false, failed: false })
  const current = state.src === src ? state : { src, loaded: shown.has(src), failed: false }
  return (
    <span className="mark" style={{ "--brand": r.color } as React.CSSProperties} aria-hidden>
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
          onLoad={() => {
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
  inputMode: "url",
  autoCapitalize: "off",
  spellCheck: false,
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
  admin,
}: { r?: Retailer; onCreated?: (id: string) => void; admin: boolean } & Props) {
  return (
    <Modal title={r ? "Edit retailer" : "New retailer"} close={close}>
      <Form
        submit="Save retailer"
        onSave={async (f) => {
          const file = f.get("logo") as File | null
          let assetId = f.has("clear") ? null : (r?.assetId ?? null)
          if (file?.size)
            assetId = (
              await api<{ id: string }>("/retailers/assets", "POST", { image: await base64(file) })
            ).id
          const result = await api<{ id: string }>(
            "/retailers" + (r ? "/" + r.id : ""),
            r ? "PATCH" : "POST",
            {
              name: data(f, "name"),
              categoryId: data(f, "categoryId"),
              color: data(f, "color"),
              siteUrl: data(f, "siteUrl") || null,
              balanceUrl: data(f, "balanceUrl") || null,
              assetId,
              ...(r ? { retired: f.has("retired") } : {}),
            },
          )
          await refresh()
          onCreated?.(result.id)
          close()
        }}
      >
        <Field label="Retailer name" required name="name" defaultValue={r?.name} maxLength={64} />
        <Categories h={h} value={r?.categoryId} />
        <Field label="Brand color" name="color" type="color" defaultValue={r?.color ?? "#4f46e5"} />
        <Field
          label="Website"
          name="siteUrl"
          placeholder="example.com"
          defaultValue={r?.siteUrl ?? ""}
          {...address}
          invalid="Enter a valid website address."
        />
        {r && (
          <div className="row">
            <Mark r={r} />
            <span className="muted">
              {r.assetId
                ? "Uploaded logo"
                : r.siteUrl
                  ? "Logo from the website, or initials when it has none"
                  : "Initials · add a website or upload a logo"}
            </span>
          </div>
        )}
        <Field
          label="Logo · PNG, JPEG, WebP or SVG up to 1 MiB"
          name="logo"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
        />
        {r?.assetId && (
          <label className="row">
            <input type="checkbox" name="clear" />
            Remove uploaded logo
          </label>
        )}
        {admin && (
          <details>
            <summary>Balance check link</summary>
            <Field
              label="Balance check link"
              name="balanceUrl"
              defaultValue={r?.balanceUrl ?? ""}
              {...address}
              invalid="Enter a valid balance-check address."
            />
          </details>
        )}
        {r && (
          <label className="row">
            <input type="checkbox" name="retired" defaultChecked={!!r.disabledAt} />
            Retired · hide for new cards
          </label>
        )}
      </Form>
    </Modal>
  )
}
export function Directory({ h, refresh, close, admin }: { admin: boolean } & Props) {
  const [r, choose] = useState<Retailer | null>(),
    [cat, pick] = useState<Category | null>(),
    [search, filter] = useState("")
  return (
    <Modal title={admin ? "Retailers & categories" : "Retailers"} close={close}>
      <div className="stack">
        {admin && (
          <details>
            <summary>Manage categories</summary>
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
          </details>
        )}
        <button className="primary" onClick={() => choose(null)}>
          <Plus />
          New retailer
        </button>
        <div className="search">
          <Search />
          <input
            type="search"
            aria-label="Find retailer"
            placeholder="Find retailer"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        {!h.retailers.some((r) => r.name.toLowerCase().includes(search.toLowerCase())) && (
          <p role="status">No matching retailers. Try another name or create a retailer.</p>
        )}
        {h.retailers
          .filter((r) => r.name.toLowerCase().includes(search.toLowerCase()))
          .map((item) => (
            <div key={item.id} className="row">
              <Mark r={item} />
              <strong className="grow">
                {item.name} {item.disabledAt ? "(Retired)" : ""}
              </strong>
              {admin && (
                <button
                  className="link"
                  aria-label={"Edit " + item.name}
                  onClick={() => choose(item)}
                >
                  Edit
                </button>
              )}
            </div>
          ))}
      </div>
      {r !== undefined && (
        <RetailForm
          admin={admin}
          h={h}
          r={r ?? undefined}
          refresh={refresh}
          close={() => choose(undefined)}
        />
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
              readOnly={cat?.seed === "category-tag"}
            />
            <Field
              required
              type="number"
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
          {cat && cat.seed !== "category-tag" && (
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
    </Modal>
  )
}
