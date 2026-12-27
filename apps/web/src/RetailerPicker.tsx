import { Choice, type Option } from "./Choice"
import { Mark } from "./Directory"
import type { Household } from "../../../packages/shared/schema"
export function RetailerPicker({
  h,
  value,
  pick,
  create,
}: {
  h: Household
  value: string
  pick: (id: string) => void
  create?: () => void
}) {
  const recent = new Set(h.cards.slice(0, 10).map((c) => c.retailerId))
  const popular = ["target", "amazon", "walmart", "starbucks", "best-buy"]
  const rank = (id: string, slug: string) => (recent.has(id) ? 0 : popular.includes(slug) ? 1 : 2)
  const options: Option[] = h.retailers
    .filter((r) => !create || !r.disabledAt || r.id === value)
    .sort((a, b) => rank(a.id, a.slug) - rank(b.id, b.slug))
    .map((r) => ({
      value: r.id,
      text: r.name,
      icon: <Mark r={r} />,
      detail: h.categories.find((c) => c.id === r.categoryId)?.name,
    }))
  if (!create) options.unshift({ value: "", text: "All retailers" })
  return (
    <label>
      Retailer
      <Choice
        label="Retailer"
        search
        hint={recent.size ? "Recently used retailers first" : "Popular retailers first"}
        options={options}
        value={value}
        onChange={(e) => pick(e.target.value)}
        placeholder="Select a retailer"
        create={create}
      />
    </label>
  )
}
