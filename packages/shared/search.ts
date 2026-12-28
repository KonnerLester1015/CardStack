const fold = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
// Rank exact and partial matches first, then tolerate small typing errors in a prefix.
function matchScore(name: string, term: string) {
  if (name === term) return 0
  const index = name.indexOf(term)
  if (index >= 0) return 1 + index
  // Numbers such as last four digits must match exactly, so a near miss never picks another card.
  if (/\p{N}/u.test(term) || term.length < 3 || term.length > name.length + 2) return Infinity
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
// The one search used everywhere. Lower is better, Infinity is no match, and a blank search matches.
export function searchScore(names: string[], search: string) {
  const term = fold(search)
  return term ? Math.min(...names.map((n) => matchScore(fold(n), term))) : 0
}
// Direct names outrank stores reached through a multi-store card.
export function rankScore(names: string[], through: string[], search: string) {
  const direct = searchScore(names, search)
  return Number.isFinite(direct) ? direct : searchScore(through, search) + 200
}
// The items that match, with their scores. A typing-error match (100 and up, or 300 and up through a
// store) is offered only when nothing matches what was actually typed.
export function matches<T>(items: T[], score: (item: T) => number) {
  const found = items
    .map((item) => ({ item, score: score(item) }))
    .filter((m) => Number.isFinite(m.score))
  const typed = found.filter((m) => m.score % 200 < 100)
  return typed.length ? typed : found
}
