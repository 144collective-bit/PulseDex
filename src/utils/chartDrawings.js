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
  { level: 1.272, color: '#7fe0d0' },
  { level: 1.618, color: '#3ba9ff' },
  { level: 2, color: '#a78bfa' },
  { level: 2.618, color: '#ff7ac6' },
  { level: 3.618, color: '#c084fc' },
  { level: 4.236, color: '#fb7185' },
]

/** The ones a new drawing starts with; the rest are a press away. */
export const DEFAULT_FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236]

/** Between these is where a pullback most often turns, so it is lit apart. */
export const GOLDEN_ZONE = [0.5, 0.618]

/** Which levels keep their label when there is no room for them all. */
export const FIB_PRIORITY = [0.618, 0, 1, 0.5, 0.382, 1.618, 0.786, 0.236, 2.618, 2, 1.272, 3.618, 4.236]

/**
 * Give each label a height of its own, near the thing it names.
 *
 * `items` have a `y` and a `rank`, low being the ones to keep. When they cannot
 * all fit between `min` and `max` without straying, the least important go; the
 * rest are pushed apart just enough, and come back top to bottom with `at`.
 */
export function spreadLabels(items, gap, min, max) {
  if (!items.length || max < min) return []
  const ys = items.map((i) => Math.min(max, Math.max(min, i.y)))
  // Half a label past either end is as far as one may wander.
  const room = Math.min(max - min, Math.max(...ys) - Math.min(...ys) + gap * 2)
  const kept = [...items]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, Math.floor(room / gap) + 1)
    .sort((a, b) => a.y - b.y)
    .map((i) => ({ ...i, at: Math.min(max, Math.max(min, i.y)) }))

  // Runs that touch become one block, centred on where its members wanted to be.
  const blocks = []
  for (const item of kept) {
    let block = { items: [item], sum: item.at, from: item.at }
    while (blocks.length) {
      const last = blocks.at(-1)
      if (last.from + last.items.length * gap <= block.from) break
      blocks.pop()
      // Each wanted place, less its offset in the block, is a vote for the top.
      const sum = last.sum + block.sum - block.items.length * last.items.length * gap
      const joined = [...last.items, ...block.items]
      const from = Math.max(min, Math.min(max - (joined.length - 1) * gap, sum / joined.length))
      block = { items: joined, sum, from }
    }
    blocks.push(block)
  }
  return blocks.flatMap((b) => b.items.map((item, i) => ({ ...item, at: b.from + i * gap })))
}

export const isFib = (tool) => tool === 'fib' || tool === 'fibext'

function fibChoice(raw) {
  if (!Array.isArray(raw)) return DEFAULT_FIB
  const chosen = FIB_LEVELS.map((l) => l.level).filter((l) => raw.includes(l))
  // A Fibonacci with every level off would be a drawing nobody could find.
  return chosen.length ? chosen : DEFAULT_FIB
}

/** The price each level of a Fibonacci drawing sits at. */
export function fibPrices(tool, points, levels = DEFAULT_FIB) {
  const [a, b, c] = points
  if (!a || !b || (tool === 'fibext' && !c)) return []
  const move = b.price - a.price
  // An extension runs on from the pullback; a retracement counts back.
  const at = tool === 'fibext' ? (l) => c.price + move * l : (l) => b.price - move * l
  return FIB_LEVELS.filter((l) => levels.includes(l.level))
    .map((l) => ({ ...l, price: at(l.level) }))
    .filter((l) => l.price > 0)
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

/**
 * What a measurement spans.
 *
 * Bars are counted, not worked out from the time: a quiet pool has no candle
 * where nothing traded, so an hour of it can be far fewer than twelve.
 */
export function measureStats(points, candles) {
  const [a, b] = points
  const change = b.price - a.price
  const [from, to] = [a, b]
    .map((p) => Math.round(logicalAtTime(candles, p.time) ?? 0))
    .sort((x, y) => x - y)
  const inside = (candles || []).slice(Math.max(0, from), Math.max(0, to + 1))
  return {
    change,
    pct: a.price > 0 ? (change / a.price) * 100 : null,
    seconds: Math.abs(b.time - a.time),
    bars: candles?.length ? to - from : null,
    volume: inside.reduce((sum, c) => sum + (c.volume || 0), 0),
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

export const DRAWING_COLORS = [
  '#00e5ff', '#3ba9ff', '#a78bfa', '#ff7ac6', '#f43f5e', '#fb923c',
  '#fbbf24', '#c6ff3d', '#00ff9d', '#2dd4bf', '#e2e8f0', '#7c8b99',
]

/** Pairs a line can run between, first point to second. */
export const DRAWING_GRADIENTS = [
  { label: 'Pulse', colors: ['#00e5ff', '#a78bfa'] },
  { label: 'Mint', colors: ['#00ff9d', '#00e5ff'] },
  { label: 'Orchid', colors: ['#ff7ac6', '#a78bfa'] },
  { label: 'Ember', colors: ['#fbbf24', '#f43f5e'] },
  { label: 'Deep', colors: ['#3ba9ff', '#2dd4bf'] },
  { label: 'Solar', colors: ['#c6ff3d', '#fb923c'] },
]

/** How solid the inside of a shape is. */
export const FILLS = [
  { label: 'None', value: 0 },
  { label: 'Light', value: 0.12 },
  { label: 'Medium', value: 0.22 },
  { label: 'Strong', value: 0.36 },
]

export const LINE_ENDS = [
  { id: 'none', label: 'Plain' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'both', label: 'Both ends' },
]

/** What can be changed about each tool. A ruler's colour is its direction. */
const STYLED = {
  trend: ['color', 'width', 'line', 'ends'],
  ray: ['color', 'width', 'line'],
  hline: ['color', 'width', 'line'],
  vline: ['color', 'width', 'line'],
  channel: ['color', 'width', 'line', 'fill'],
  rect: ['color', 'width', 'line', 'fill'],
  text: ['color'],
  fib: ['width', 'fill', 'levels'],
  fibext: ['width', 'fill', 'levels'],
  long: ['fill'],
  short: ['fill'],
  measure: [],
}
export const styleOptions = (tool) => STYLED[tool] || ['color', 'width', 'line', 'fill', 'ends']

export const DEFAULT_COLOR = DRAWING_COLORS[0]

/** What a new drawing looks like until it is told otherwise. */
export const DEFAULT_STYLE = {
  color: DRAWING_GRADIENTS[0].colors[0],
  color2: DRAWING_GRADIENTS[0].colors[1],
  width: 1.5,
  lineStyle: 'solid',
  fill: 0.12,
  ends: 'none',
  levels: DEFAULT_FIB,
}

/** A style with anything missing or unknown put right. Older drawings have one colour. */
const fitStyle = (raw) => ({
  color: DRAWING_COLORS.includes(raw.color) ? raw.color : DEFAULT_COLOR,
  color2: DRAWING_COLORS.includes(raw.color2) ? raw.color2 : null,
  width: LINE_WIDTHS.includes(raw.width) ? raw.width : 1.5,
  lineStyle: LINE_STYLES.some((l) => l.id === raw.lineStyle) ? raw.lineStyle : 'solid',
  fill: FILLS.some((f) => f.value === raw.fill) ? raw.fill : 0.12,
  ends: LINE_ENDS.some((e) => e.id === raw.ends) ? raw.ends : 'none',
})

/** How close a click must be, in pixels, to land on a drawing. */
export const HIT_TOLERANCE = 7

let seq = 0

export function createDrawing(tool, points, style = {}) {
  seq += 1
  return {
    id: `d${Date.now().toString(36)}${seq}`,
    tool,
    points,
    ...fitStyle(style),
    ...(tool === 'text' ? { text: 'Note' } : {}),
    ...(isFib(tool) ? { levels: fibChoice(style.levels) } : {}),
  }
}

const steps = new WeakMap()

/**
 * Seconds from one bar to the next.
 *
 * The shortest there is, because a candle nothing traded in is left out: taken
 * from the last two alone, one quiet spell would stretch everything drawn past
 * the newest candle, and the next trade would snap it back.
 */
export function barStep(candles) {
  if (!candles || candles.length < 2) return 0
  if (!steps.has(candles)) {
    let least = Infinity
    for (let i = 1; i < candles.length; i += 1) least = Math.min(least, candles[i].time - candles[i - 1].time)
    steps.set(candles, least)
  }
  return steps.get(candles)
}

/**
 * The time under a fractional bar position.
 *
 * Drawings are no longer pinned to candles, so a click between two bars has to
 * resolve to a time between their timestamps rather than to whichever is
 * nearer. Outside the loaded range it extrapolates at the bar spacing, which is
 * what lets a line be anchored past the newest candle and still hold its place
 * as new ones arrive.
 */
export function timeAtLogical(candles, logical) {
  const n = candles?.length || 0
  if (!n) return null

  const at = (i) => candles[i].time
  if (n === 1) return at(0)
  if (logical <= 0) return at(0) + logical * barStep(candles)
  if (logical >= n - 1) return at(n - 1) + (logical - (n - 1)) * barStep(candles)

  const i = Math.floor(logical)
  return at(i) + (logical - i) * (at(i + 1) - at(i))
}

/** The other way round: the fractional bar position a time sits at. */
export function logicalAtTime(candles, time) {
  const n = candles?.length || 0
  if (!n) return null

  const at = (i) => candles[i].time
  const step = barStep(candles) || 1
  if (time <= at(0)) return (time - at(0)) / step
  if (time >= at(n - 1)) return n - 1 + (time - at(n - 1)) / step

  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (at(mid) <= time) lo = mid
    else hi = mid
  }
  // Between two bars: interpolate so a drawing does not jump to a candle.
  return lo + (time - at(lo)) / (at(hi) - at(lo))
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
      ...fitStyle(d),
      ...(isFib(d.tool) ? { levels: fibChoice(d.levels) } : {}),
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
 * How far below its first rail a channel's second one runs, on screen.
 *
 * Measured from the rail at the third point rather than from the first anchor,
 * so the second rail passes through where the reader clicked.
 */
export function channelOffset([a, b, c]) {
  const t = b.x === a.x ? 0 : (c.x - a.x) / (b.x - a.x)
  return c.y - (a.y + t * (b.y - a.y))
}

/**
 * Distance to a ray through two points.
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

    if (isFib(d.tool)) {
      const { from, to } = fibSpan(pts)
      const onLevel =
        x >= from && x <= to &&
        fibPrices(d.tool, d.points, d.levels).some((l) => {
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
      const offset = channelOffset(pts)
      const far = distanceToSegment(x, y, a.x, a.y + offset, b.x, b.y + offset)
      if (far <= tolerance) return { drawing: d, handle: null }
    }
  }

  return null
}
