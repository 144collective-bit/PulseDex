/**
 * Drawings on the price chart: trend lines, rays, price levels and channels.
 *
 * Every anchor is stored as a time and a price - never a pixel, and never a
 * bar index. Pixels are meaningless the moment the chart is panned or resized;
 * a bar index shifts under the drawing every time a new candle closes or the
 * interval changes. A time and a price are what the reader actually meant, and
 * they survive all three. It is the one modelling decision here that would be
 * expensive to change later, so it is made once, at the bottom.
 */

export const TOOLS = [
  { id: 'trend', label: 'Trend line', points: 2, hint: 'Click two points', key: 't' },
  { id: 'ray', label: 'Ray', points: 2, hint: 'Extends past the second point', key: 'r' },
  { id: 'hline', label: 'Price level', points: 1, hint: 'Click a price', key: 'h' },
  { id: 'channel', label: 'Channel', points: 3, hint: 'Two points, then the width', key: 'c' },
  { id: 'vline', label: 'Time line', points: 1, hint: 'Click a candle', key: 'l' },
  { id: 'fib', label: 'Fib retracement', points: 2, hint: 'From the start of the move to its end', key: 'f' },
  { id: 'fibext', label: 'Fib extension', points: 3, hint: 'Start, end, then the pullback', key: 'e' },
  { id: 'rect', label: 'Rectangle', points: 2, hint: 'Two opposite corners', key: 'b' },
  { id: 'text', label: 'Note', points: 1, hint: 'Click where the note goes', key: 'n' },
  { id: 'measure', label: 'Measure', points: 2, hint: 'Change in price, bars and time', key: 'g' },
  // One click places a whole position; its target and stop are then dragged.
  { id: 'long', label: 'Long position', points: 3, clicks: 1, hint: 'Click the entry', key: 'p' },
  { id: 'short', label: 'Short position', points: 3, clicks: 1, hint: 'Click the entry', key: 's' },
]

/** How the rail groups them. A group of one is a plain button. */
export const TOOL_GROUPS = [
  { id: 'lines', label: 'Lines', tools: ['trend', 'ray', 'hline', 'vline', 'channel'] },
  { id: 'fib', label: 'Fibonacci', tools: ['fib', 'fibext'] },
  { id: 'position', label: 'Position planner', tools: ['long', 'short'] },
  { id: 'measure', label: 'Measure', tools: ['measure'] },
  { id: 'shapes', label: 'Shapes and notes', tools: ['rect', 'text'] },
]

/** Clicks it takes to place a tool, where that is fewer than its anchors. */
export const clicksFor = (tool) => {
  const spec = TOOLS.find((t) => t.id === tool)
  return spec?.clicks ?? spec?.points ?? 1
}

export const MAX_NOTE = 80

/**
 * Fibonacci levels, each with the colour it always takes.
 *
 * Retracement counts back from the end of the move, so 0 sits on the second
 * point and 1 on the first - the way every other package draws it.
 */
export const FIB_LEVELS = [
  { level: 0, color: '#94a3b8' },
  { level: 0.236, color: '#f43f5e' },
  { level: 0.382, color: '#f97316' },
  { level: 0.5, color: '#fbbf24' },
  { level: 0.618, color: '#00ff9d' },
  { level: 0.786, color: '#00e5ff' },
  { level: 1, color: '#94a3b8' },
]

export const FIB_EXTENSIONS = [
  { level: 0, color: '#94a3b8' },
  { level: 0.618, color: '#fbbf24' },
  { level: 1, color: '#00ff9d' },
  { level: 1.272, color: '#00e5ff' },
  { level: 1.618, color: '#3ba9ff' },
  { level: 2, color: '#a78bfa' },
  { level: 2.618, color: '#ff7ac6' },
]

/** The price each level of a Fibonacci drawing sits at. */
export function fibPrices(tool, points) {
  const [a, b, c] = points
  if (!a || !b) return []
  const move = b.price - a.price
  if (tool === 'fibext') {
    if (!c) return []
    return FIB_EXTENSIONS.map((l) => ({ ...l, price: c.price + move * l.level })).filter((l) => l.price > 0)
  }
  return FIB_LEVELS.map((l) => ({ ...l, price: b.price - move * l.level })).filter((l) => l.price > 0)
}

/** Share of the entry price a new position starts with at risk; target is twice it. */
const DEFAULT_RISK = 0.05

/** The three anchors of a position, from the one click that places it. */
export function positionPoints(tool, entry, span, risk = DEFAULT_RISK) {
  const sign = tool === 'short' ? -1 : 1
  const time = entry.time + span
  return [
    entry,
    { time, price: entry.price * (1 + sign * risk * 2) },
    { time, price: entry.price * (1 - sign * risk) },
  ]
}

/** What a position risks and stands to make, both as a share of the entry. */
export function positionStats(points) {
  const [entry, target, stop] = points
  const reward = Math.abs(target.price - entry.price) / entry.price
  const risk = Math.abs(entry.price - stop.price) / entry.price
  return { reward, risk, ratio: risk > 0 ? reward / risk : null }
}

/** What a measurement spans. `bars` is null when there is nothing to count by. */
export function measureStats(points, barSeconds) {
  const [a, b] = points
  const change = b.price - a.price
  const seconds = Math.abs(b.time - a.time)
  return {
    change,
    pct: a.price > 0 ? (change / a.price) * 100 : null,
    seconds,
    bars: barSeconds > 0 ? Math.round(seconds / barSeconds) : null,
  }
}

/**
 * Move one anchor, keeping the shape one its tool can mean.
 *
 * A position's target and stop share their right edge and stay on their own
 * sides of the entry: a long whose stop is dragged above it is not a long, and
 * the ratio printed on it would be a number about nothing.
 */
export function moveAnchor(drawing, index, point) {
  const { tool, points } = drawing
  if (tool !== 'long' && tool !== 'short') {
    return points.map((p, i) => (i === index ? point : p))
  }

  const [entry, target, stop] = points
  const [lo, hi] = tool === 'long' ? [stop, target] : [target, stop]
  if (index === 0) {
    // The entry slides between them and can never leave.
    const price = Math.min(hi.price, Math.max(lo.price, point.price))
    return [{ time: Math.min(point.time, target.time), price }, target, stop]
  }

  const above = (index === 1) === (tool === 'long')
  const price = above ? Math.max(entry.price, point.price) : Math.min(entry.price, point.price)
  const time = Math.max(point.time, entry.time)
  return points.map((p, i) => (i === 0 ? p : { time, price: i === index ? price : p.price }))
}

/** Line weights offered in the style menu. */
export const LINE_WIDTHS = [1, 1.5, 2, 3]

/** Dash patterns, as the renderer understands them. */
export const LINE_STYLES = [
  { id: 'solid', label: 'Solid', dash: null },
  { id: 'dashed', label: 'Dashed', dash: [6, 4] },
  { id: 'dotted', label: 'Dotted', dash: [2, 3] },
]

export const DRAWING_COLORS = ['#00e5ff', '#fbbf24', '#00ff9d', '#f43f5e', '#a78bfa', '#e2e8f0']

export const DEFAULT_COLOR = DRAWING_COLORS[0]

/** How close a click must be, in pixels, to land on a drawing. */
export const HIT_TOLERANCE = 7

let seq = 0

export function createDrawing(tool, points, style = {}) {
  seq += 1
  return {
    id: `d${Date.now().toString(36)}${seq}`,
    tool,
    points,
    color: style.color || DEFAULT_COLOR,
    width: style.width || 1.5,
    lineStyle: style.lineStyle || 'solid',
    ...(tool === 'text' ? { text: 'Note' } : {}),
  }
}

/**
 * The time under a fractional bar position.
 *
 * Drawings are no longer pinned to candles, so a click between two bars has to
 * resolve to a time between their timestamps rather than to whichever is
 * nearer. Outside the loaded range it extrapolates at the local bar spacing,
 * which is what lets a line be anchored past the newest candle and still hold
 * its place as new ones arrive.
 */
export function timeAtLogical(candles, logical) {
  const n = candles?.length || 0
  if (!n) return null

  const at = (i) => candles[i].time

  if (n === 1) return at(0)

  if (logical <= 0) {
    const step = at(1) - at(0)
    return at(0) + logical * step
  }
  if (logical >= n - 1) {
    const step = at(n - 1) - at(n - 2)
    return at(n - 1) + (logical - (n - 1)) * step
  }

  const i = Math.floor(logical)
  return at(i) + (logical - i) * (at(i + 1) - at(i))
}

/**
 * Pull an anchor onto the nearest open, high, low or close.
 *
 * What the magnet is for: a trend line off a wick is only useful if it lands
 * exactly on the wick, and by hand it never quite does. Only the bar under the
 * cursor is considered - snapping to a neighbour would move the anchor
 * somewhere the reader was not pointing.
 */
export function magnetize(candles, logical, price) {
  const n = candles?.length || 0
  if (!n) return null

  const candle = candles[Math.max(0, Math.min(n - 1, Math.round(logical)))]
  const levels = [candle.open, candle.high, candle.low, candle.close].filter((v) =>
    Number.isFinite(v)
  )
  if (!levels.length) return null

  let best = levels[0]
  for (const level of levels) {
    if (Math.abs(level - price) < Math.abs(best - price)) best = level
  }

  return { time: candle.time, price: best }
}

/** Anything hand-edited in storage has to survive reaching the renderer. */
export function normalizeDrawings(raw) {
  if (!Array.isArray(raw)) return []

  const ids = new Set()
  const out = []

  for (const d of raw) {
    const spec = TOOLS.find((t) => t.id === d?.tool)
    if (!spec) continue

    const points = Array.isArray(d.points)
      ? d.points
          .filter((p) => Number.isFinite(p?.time) && Number.isFinite(p?.price))
          .map((p) => ({ time: p.time, price: p.price }))
      : []
    if (points.length !== spec.points) continue

    // A duplicated id would make selection and deletion ambiguous.
    const id = typeof d.id === 'string' && !ids.has(d.id) ? d.id : `d${out.length}${Date.now()}`
    ids.add(id)

    out.push({
      id,
      tool: d.tool,
      points,
      color: DRAWING_COLORS.includes(d.color) ? d.color : DEFAULT_COLOR,
      width: LINE_WIDTHS.includes(d.width) ? d.width : 1.5,
      lineStyle: LINE_STYLES.some((l) => l.id === d.lineStyle) ? d.lineStyle : 'solid',
      ...(d.tool === 'text' ? { text: String(d.text ?? '').slice(0, MAX_NOTE) || 'Note' } : {}),
    })
  }

  return out
}

/* --------------------------------------------------------------------------
   Geometry, in screen space
   -------------------------------------------------------------------------- */

/** Distance from a point to a segment, for hit-testing a trend line. */
export function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSq = dx * dx + dy * dy

  // A zero-length segment is a point; fall back to point distance rather than
  // dividing by zero.
  if (lengthSq === 0) return Math.hypot(px - x1, py - y1)

  let t = ((px - x1) * dx + (py - y1) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))

  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/**
 * Distance to an infinite-to-the-right ray through two points.
 *
 * Clamped only at the near end: past the second point the ray keeps going, so
 * a click out there should still find it.
 */
export function distanceToRay(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(px - x1, py - y1)

  const t = Math.max(0, ((px - x1) * dx + (py - y1) * dy) / lengthSq)
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/** Shapes with an inside, which is where a hand goes to move them. */
const FILLED = new Set(['rect', 'measure', 'long', 'short'])

/** How far across the chart a Fibonacci's levels run, never too short to read. */
export function fibSpan(pts) {
  const xs = pts.map((p) => p.x)
  const from = Math.min(...xs)
  return { from, to: Math.max(...xs, from + 120) }
}

/**
 * The box a note is drawn in.
 *
 * Worked out from the letter count rather than measured, so the click test and
 * the renderer agree without a canvas to ask. The font is monospaced, which is
 * what makes that exact.
 */
export function noteBox(text, at) {
  const width = Math.max(1, [...(text || 'Note')].length) * 7.25 + 16
  return { x: at.x, y: at.y - 24, width, height: 22 }
}

/**
 * Which drawing a click lands on, and on what part of it.
 *
 * Handles win over bodies, and later drawings win over earlier ones, so a
 * click on an overlap grabs the thing drawn most recently - which is what the
 * reader was last looking at.
 */
export function hitTest(drawings, x, y, project, tolerance = HIT_TOLERANCE) {
  for (let i = drawings.length - 1; i >= 0; i -= 1) {
    const d = drawings[i]
    const pts = d.points.map(project).filter(Boolean)
    if (pts.length !== d.points.length) continue

    for (let h = 0; h < pts.length; h += 1) {
      if (Math.hypot(x - pts[h].x, y - pts[h].y) <= tolerance + 2) {
        return { drawing: d, handle: h }
      }
    }

    if (d.tool === 'hline') {
      if (Math.abs(y - pts[0].y) <= tolerance) return { drawing: d, handle: null }
      continue
    }

    if (d.tool === 'vline') {
      if (Math.abs(x - pts[0].x) <= tolerance) return { drawing: d, handle: null }
      continue
    }

    if (d.tool === 'text') {
      const box = noteBox(d.text, pts[0])
      if (x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height) {
        return { drawing: d, handle: null }
      }
      continue
    }

    if (FILLED.has(d.tool)) {
      const xs = pts.map((p) => p.x)
      const ys = pts.map((p) => p.y)
      const inside =
        x >= Math.min(...xs) - tolerance && x <= Math.max(...xs) + tolerance &&
        y >= Math.min(...ys) - tolerance && y <= Math.max(...ys) + tolerance
      if (inside) return { drawing: d, handle: null }
      continue
    }

    if (d.tool === 'fib' || d.tool === 'fibext') {
      const { from, to } = fibSpan(pts)
      const onLevel =
        x >= from && x <= to &&
        fibPrices(d.tool, d.points).some((l) => {
          const at = project({ time: d.points[0].time, price: l.price })
          return at && Math.abs(y - at.y) <= tolerance
        })
      if (onLevel) return { drawing: d, handle: null }
    }

    const [a, b] = pts
    const dist =
      d.tool === 'ray'
        ? distanceToRay(x, y, a.x, a.y, b.x, b.y)
        : distanceToSegment(x, y, a.x, a.y, b.x, b.y)

    if (dist <= tolerance) return { drawing: d, handle: null }

    // A channel is two parallel lines; the second is the first plus an offset.
    if (d.tool === 'channel' && pts[2]) {
      const offset = pts[2].y - pts[0].y
      const far = distanceToSegment(x, y, a.x, a.y + offset, b.x, b.y + offset)
      if (far <= tolerance) return { drawing: d, handle: null }
    }
  }

  return null
}
