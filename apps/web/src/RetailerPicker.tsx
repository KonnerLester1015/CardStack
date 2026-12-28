import { Choice, type Option } from "./Choice"
import { Mark } from "./Directory"
import { Required } from "./ui"
import { namesOf, storesOf } from "../../../packages/shared/collection"
import type { Household } from "../../../packages/shared/schema"
export function RetailerPicker({
  h,
  value = "",
  values,
  pick,
  create,
  label = "Retailer",
  placeholder = "Select a retailer",
  exclude = [],
  required,
  pill,
}: {
  h: Household
  value?: string
  // Given to pick several stores for a multi-store card.
  values?: string[]
  pick: (id: string) => void
  create?: () => void
  label?: string
  placeholder?: string
  exclude?: string[]
  required?: boolean
  // A filter button, with an "All retailers" choice.
  pill?: boolean
}) {
  const recent = new Set(h.cards.slice(0, 10).map((c) => c.retailerId))
  const popular = ["target", "amazon", "walmart", "starbucks", "best-buy"]
  const rank = (id: string, slug: string) => (recent.has(id) ? 0 : popular.includes(slug) ? 1 : 2)
  const options: Option[] = h.retailers
    .filter(
      (r) =>
        !exclude.includes(r.id) &&
        // A list of stores never holds another multi-store card.
        (!values || !r.accepts?.length) &&
        (pill || !r.disabledAt || r.id === value || values?.includes(r.id)),
    )
    .sort((a, b) => rank(a.id, a.slug) - rank(b.id, b.slug))
    .map((r) => {
      const stores = storesOf(h.retailers, r)
      return {
        value: r.id,
        text: r.name,
        aliases: r.aliases,
        through: stores.flatMap(namesOf),
        icon: <Mark r={r} />,
        detail: stores.length
          ? stores.map((s) => s.name).join(", ")
          : h.categories.find((c) => c.id === r.categoryId)?.name,
      }
    })
  if (pill) options.unshift({ value: "", text: "All retailers" })
  const choice = (
    <Choice
      label={label}
      search
      pill={pill}
      hint={recent.size ? "Recently used retailers first" : "Popular retailers first"}
      options={options}
      value={value}
      values={values}
      onChange={(e) => pick(e.target.value)}
      placeholder={placeholder}
      create={create}
    />
  )
  if (pill) return choice
  return (
    <label>
      <span>
        {label}
        {required && <Required />}
      </span>
      {choice}
    </label>
  )
}
