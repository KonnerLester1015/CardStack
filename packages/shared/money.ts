export const currencies = Intl.supportedValuesOf("currency")
export const maxMinor = 999_999_999_999
export function precision(currency: string) {
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  )
}
export function parseMoney(input: string, currency: string) {
  const digits = precision(currency)
  const symbol = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find((p) => p.type === "currency")!.value
  // Pasted amounts carry spaces, invisible direction marks, or the currency symbol.
  let raw = input.replace(/\p{Cf}/gu, "").trim()
  if (raw.startsWith(symbol)) raw = raw.slice(symbol.length).trim()
  if (
    !new RegExp(digits ? "^[0-9]{1,12}(?:[.][0-9]{1," + digits + "})?$" : "^[0-9]{1,12}$").test(raw)
  )
    throw new Error("Enter a nonnegative amount with up to " + digits + " decimal places.")
  const [whole, part = ""] = raw.split(".")
  const amount = Number(whole + part.padEnd(digits, "0"))
  if (amount > maxMinor) throw new Error("Amount is too large.")
  return amount
}
export function decimal(value: number, currency: string) {
  const places = precision(currency),
    s = String(value).padStart(places + 1, "0")
  return places ? s.slice(0, -places) + "." + s.slice(-places) : s
}
export function money(value: number, currency: string) {
  const format = new Intl.NumberFormat(undefined, { style: "currency", currency })
  // Keep cents exact even when the collection total approaches MAX_SAFE_INTEGER.
  const sign = value < 0 ? "-" : ""
  return sign + format.format(decimal(Math.abs(value), currency) as unknown as number)
}
