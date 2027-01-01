// Adapted from Bencho's "Budget donut", MIT licensed: bencho.dev/licence
import { useEffect, useRef, useState } from "react"
import { AnimatePresence, MotionConfig, motion } from "framer-motion"
import { money } from "../../../packages/shared/money"

/* ══ Budget donut ═══════════════════════════════════════════
   The balance as a ring of soft slices, one a category. Tap one
   and it comes forward, the others step back, and the figure in the
   middle rolls to what that category holds. Tap it again, or the
   hole, and it settles back.

   ── DRAWN ──────────────────────────────────────────────────
   Plain SVG, the ring seen from straight above.

   ── SPRINGS ────────────────────────────────────────────────
   Each slice has a lift, a hover and a drop, all integrated
   here on one rAF that only runs while something is moving. Lift is
   slightly under-damped, so a slice comes out a touch past its mark
   and settles, the way a thing picked up does. */

export type Slice = { id: string; name: string; value: number; tone: number }

const PLOT = 320 /* the card's inner width */
const H = 204 /* the drawing's height */
const CX = PLOT / 2
const CY = H / 2 /* and where the figure sits */
const BIG = 92 /* outer radius */
const HOLE = 68 /* inner radius, percent of the outer */
const ROUND = 8 /* a slice's corners */
const GAP = 5 /* air between two slices */
const SWELL = 7 /* how far a picked slice grows outward */
const DROP = 46 /* px the slices fall from on first view */
/* degrees: below this the two gaps meet and a small category turns inside out */
const THIN = 6

const rad = (a: number) => ((a - 90) * Math.PI) / 180
type Pt = [number, number]

/* a slice from above, clockwise. Each corner is a small circle touching
   both the arc and the cut */
function outline(a0: number, a1: number, ri: number, ro: number, c: number, gap: number): Pt[] {
  const off = gap / 2 + c
  const out: Pt[] = []
  const bend = (x: number, y: number, rr: number, from: number, to: number, n: number) => {
    for (let k = 0; k <= n; k++) {
      const t = from + ((to - from) * k) / n
      out.push([x + rr * Math.cos(t), y + rr * Math.sin(t)])
    }
  }
  const A = rad(a0),
    B = rad(a1),
    Q = Math.PI / 2
  const go = Math.asin(off / (ro - c)),
    gi = Math.asin(off / (ri + c))
  const at = (t: number, rr: number): Pt => [rr * Math.cos(t), rr * Math.sin(t)]
  bend(...at(A + go, ro - c), c, A - Q, A + go, 6)
  bend(0, 0, ro, A + go, B - go, Math.ceil((a1 - a0) / 3))
  bend(...at(B - go, ro - c), c, B - go, B + Q, 6)
  bend(...at(B - gi, ri + c), c, B + Q, B - gi + Math.PI, 6)
  bend(0, 0, ri, B - gi, A + gi, Math.ceil((a1 - a0) / 3))
  bend(...at(A + gi, ri + c), c, A + gi - Math.PI, A - Q, 6)
  return out
}

/* the widest corner, up to ROUND, that still fits between a slice's two cuts */
function corner(span: number, ri: number) {
  const s = Math.sin(rad(Math.min(span / 2, 90) + 90))
  return s > 0.9 ? ROUND : Math.max(0, Math.min(ROUND, (s * ri - GAP / 2) / (1 - s)))
}

/* a spring per value, integrated by hand so one loop moves them all */
type Spring = { x: number; v: number; to: number }
type Springs = { lift: Spring; hov: Spring; drop: Spring }
const settle = (s: Spring) => Math.abs(s.x - s.to) < 0.001 && Math.abs(s.v) < 0.001
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches

function Figure({ v, up }: { v: string; up: boolean }) {
  return (
    <span className="bdg-roll" aria-hidden="true">
      {v.split("").map((c, i) => (
        <span key={v.length - i} className="bdg-wheel">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={c}
              className="bdg-digit"
              initial={{ y: up ? "0.3em" : "-0.3em", opacity: 0, filter: "blur(3px)" }}
              animate={{ y: "0em", opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(3px)", transition: { duration: 0.14 } }}
              transition={{ duration: 0.45, ease: [0.34, 1.45, 0.64, 1], delay: i * 0.03 }}
            >
              {c}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  )
}

export function BudgetDonut({ slices, currency }: { slices: Slice[]; currency: string }) {
  const root = useRef<HTMLDivElement>(null)
  const [picked, setSel] = useState<string | null>(null)
  const [hot, setHot] = useState<string | null>(null)
  const [, setFrame] = useState(0)
  /* keyed by category, as the list can change under the ring */
  const springs = useRef(new Map<string, Springs>())
  const raf = useRef(0)
  const seen = useRef(false)

  const spring = (id: string) => {
    let s = springs.current.get(id)
    if (!s) {
      const y = seen.current ? 0 : 1
      s = {
        lift: { x: 0, v: 0, to: 0 },
        hov: { x: 0, v: 0, to: 0 },
        drop: { x: y, v: 0, to: y },
      }
      springs.current.set(id, s)
    }
    return s
  }

  const kick = () => {
    if (raf.current) return
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000))
      last = now
      let moving = false
      const calm = still()
      const run = (s: Spring, k: number, c: number) => {
        /* two half steps keep a stiff spring stable at 30fps */
        for (let n = 0; n < 2; n++) {
          const a = -k * (s.x - s.to) - c * s.v
          s.v += a * (dt / 2)
          s.x += s.v * (dt / 2)
        }
        if (calm || settle(s)) {
          s.x = s.to
          s.v = 0
        } else moving = true
      }
      springs.current.forEach((s) => {
        run(s.lift, 320, 22) /* zeta 0.61: up a touch past, settles */
        run(s.hov, 500, 40)
        run(s.drop, 260, 20)
      })
      setFrame((f) => f + 1)
      raf.current = moving ? requestAnimationFrame(step) : 0
    }
    raf.current = requestAnimationFrame(step)
  }

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      raf.current = 0
    },
    [],
  )

  /* first view: the slices fall into the ring one after another */
  useEffect(() => {
    const el = root.current
    if (!el) return
    const timers: number[] = []
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting) || seen.current) return
      seen.current = true
      slices.forEach((c, i) => {
        timers.push(
          window.setTimeout(
            () => {
              spring(c.id).drop.to = 0
              kick()
            },
            still() ? 0 : 120 + i * 90,
          ),
        )
      })
    })
    io.observe(el)
    return () => {
      io.disconnect()
      timers.forEach(clearTimeout)
    }
  }, [])

  const total = slices.reduce((sum, c) => sum + c.value, 0)
  const chosen = slices.find((c) => c.id === picked)
  const sel = chosen?.id ?? null

  const pick = (id: string | null) => {
    const next = id === sel ? null : id
    slices.forEach((c) => (spring(c.id).lift.to = c.id === next ? 1 : 0))
    setSel(next)
    kick()
  }

  const point = (id: string | null) => {
    if (id === hot) return
    slices.forEach((c) => (spring(c.id).hov.to = c.id === id ? 1 : 0))
    setHot(id)
    kick()
  }

  /* the slices' angles, clockwise from the top */
  const widths = slices.map((c) => Math.max(THIN, (c.value / total) * 360))
  const whole = widths.reduce((sum, w) => sum + w, 0)
  let turned = 0
  const ring = slices.map((c, i) => {
    const span = (widths[i] / whole) * 360
    const s0 = turned
    turned += span
    const { lift, hov, drop } = spring(c.id)
    const L = lift.x,
      over = hov.x * (1 - Math.min(1, Math.max(0, L))),
      d = drop.x
    const inner = (BIG * HOLE) / 100
    const only = slices.length === 1 /* one category is a whole ring, with no cut */
    const pts = outline(
      s0,
      turned,
      inner - d * 14,
      BIG + L * SWELL + over * 2 - d * 14,
      only ? 0 : corner(span, inner - 14),
      only ? 0 : GAP,
    )
    return {
      ...c,
      path: `M ${pts.map(([x, y]) => `${(CX + x).toFixed(2)} ${(CY + y - d * DROP).toFixed(2)}`).join(" L ")} Z`,
      opacity: Math.min(1, Math.max(0, 1 - d) ** 2),
      share: Math.round((c.value / total) * 100),
    }
  })

  const figure = money(chosen?.value ?? total, currency)
  return (
    <MotionConfig reducedMotion="user">
      <div className="bdg" ref={root}>
        <div
          className="bdg-plot"
          onPointerLeave={() => point(null)}
          onClick={() => sel !== null && pick(null)}
        >
          <svg viewBox={`0 0 ${PLOT} ${H}`} aria-hidden>
            {ring.map((a) => (
              <path
                key={a.id}
                className={"bdg-top tone" + a.tone}
                d={a.path}
                style={{ opacity: a.opacity }}
                data-dim={(sel !== null && sel !== a.id) || undefined}
                onPointerEnter={() => point(a.id)}
                onClick={(e) => {
                  e.stopPropagation()
                  pick(a.id)
                }}
              />
            ))}
          </svg>

          <div className="bdg-mid">
            {/* long amounts shrink to stay inside the hole */}
            <span
              className="bdg-fig"
              role="img"
              aria-label={(chosen?.name ?? "Total") + " " + figure}
              style={{ fontSize: Math.min(30, 200 / figure.length) }}
            >
              <Figure v={figure} up />
            </span>
          </div>
        </div>

        <div className="bdg-keys" role="group" aria-label="Category">
          {ring.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={sel === c.id}
              className={"bdg-key tone" + c.tone}
              data-dim={(sel !== null && sel !== c.id) || undefined}
              onClick={() => pick(c.id)}
              onPointerEnter={() => point(c.id)}
              onPointerLeave={() => point(null)}
            >
              <span className="bdg-dot" />
              <span>{c.name}</span>
              <span className="bdg-key-pct">{c.share}%</span>
            </button>
          ))}
        </div>
      </div>
    </MotionConfig>
  )
}
