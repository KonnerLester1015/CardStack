import { Choice, type Option } from "./Choice"
import { Mark } from "./Directory"
import { owner } from "./Collection"
import { acceptedAt, cardTerms } from "../../../packages/shared/collection"
import { money } from "../../../packages/shared/money"
import type { Card, Household } from "../../../packages/shared/schema"
export function CardPicker({
  h,
  cards,
  currency,
  value,
  pick,
  pill,
}: {
  h: Household
  cards: Card[]
  currency: string
  value: string
  pick: (id: string) => void
  // A filter button, with an "All cards" choice.
  pill?: boolean
}) {
  const options: Option[] = cards.map((c) => {
    const r = h.retailers.find((r) => r.id === c.retailerId)!
    const digits = c.lastFour ?? ""
    return {
      value: c.id,
      text: r.name + (digits ? " •••• " + digits : " · Gift card"),
      aliases: cardTerms(h, c),
      detail: [
        c.balanceUnknown ? "Unknown balance" : money(c.balance, currency),
        owner(h, c.ownerId),
        !digits && c.id.slice(0, 6),
        acceptedAt(h.retailers, r),
      ]
        .filter(Boolean)
        .join(" · "),
      icon: <Mark r={r} />,
    }
  })
  if (pill) options.unshift({ value: "", text: "All cards" })
  const choice = (
    <Choice
      label="Card"
      search
      pill={pill}
      options={options}
      value={value}
      onChange={(e) => pick(e.target.value)}
      placeholder="Select a card"
    />
  )
  if (pill) return choice
  return (
    <label>
      Card
      {choice}
    </label>
  )
}
