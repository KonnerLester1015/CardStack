import { money } from "../../../packages/shared/money"

export type Slice = { id: string; name: string; value: number; tone: number }
const width = 360,
  radius = 52,
  edge = 63,
  gap = 30

// A donut with each segment's category, amount and share written beside it.
export function Donut({ slices, currency }: { slices: Slice[]; currency: string }) {
  const total = slices.reduce((sum, s) => sum + s.value, 0)
  let before = 0
  const arcs = slices.map((s) => {
    const share = (s.value / total) * 100
    const angle = ((before + share / 2) / 100) * 2 * Math.PI - Math.PI / 2
    const arc = { ...s, share, offset: before, x: Math.cos(angle), y: Math.sin(angle) }
    before += share
    return arc
  })
  const sides = [1, -1].map((side) =>
    arcs.filter((a) => (a.x >= 0 ? 1 : -1) === side).sort((a, b) => a.y - b.y),
  )
  const height = Math.max(180, Math.max(...sides.map((s) => s.length)) * gap + 20)
  const cx = width / 2,
    cy = height / 2
  // Labels sit level with their segment, pushed apart where small segments would collide.
  const labels = sides.flatMap((list, index) => {
    const ys = list.map((a) => cy + a.y * (edge + 12))
    ys.forEach((y, i) => (ys[i] = Math.max(y, i ? ys[i - 1] + gap : 16)))
    for (let i = ys.length - 1; i >= 0; i--)
      ys[i] = Math.min(ys[i], i < ys.length - 1 ? ys[i + 1] - gap : height - 16)
    return list.map((a, i) => ({ ...a, side: index ? -1 : 1, at: ys[i] }))
  })
  return (
    <svg className="donut" viewBox={"0 0 " + width + " " + height} role="group">
      {arcs.map((a) => (
        <circle
          key={a.id}
          className={"tone" + a.tone}
          cx={cx}
          cy={cy}
          r={radius}
          pathLength="100"
          fill="none"
          stroke="var(--tone)"
          strokeWidth={(edge - radius) * 2}
          strokeDasharray={a.share + " " + (100 - a.share)}
          strokeDashoffset={-a.offset}
          transform={"rotate(-90 " + cx + " " + cy + ")"}
          aria-hidden
        />
      ))}
      {labels.map((a) => {
        const x = cx + a.side * 92
        return (
          <g key={a.id} className={"tone" + a.tone}>
            <polyline
              points={[
                [cx + a.x * edge, cy + a.y * edge],
                [cx + a.side * 80, a.at],
                [x - a.side * 3, a.at],
              ].join(" ")}
              fill="none"
              stroke="var(--tone)"
            />
            <text x={x} y={a.at - 2} textAnchor={a.side > 0 ? "start" : "end"}>
              <title>{a.name}</title>
              {a.name.length > 16 ? a.name.slice(0, 15) + "…" : a.name}
              <tspan x={x} dy="12" className="amounts">
                {money(a.value, currency)} ({Math.round(a.share)}%)
              </tspan>
            </text>
          </g>
        )
      })}
    </svg>
  )
}
