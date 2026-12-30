/**
 * How each indicator looks: the same light on glass as the drawings.
 *
 * The library still plots every line, which is what keeps scales and axis tags
 * right. This adds what a plotted line cannot have: its bloom, the washes that
 * fade away from it, the zones that light up, and the marks where it turns.
 *
 * One primitive per study, on its first series, so it shares that pane's scale.
 */

import { barScale } from '../../utils/chartScale'
import { FONT, glass } from './drawingPaint'

export const UP = '#00ff9d'
export const DOWN = '#f43f5e'
export const HOT = '#ff9f43'
export const COLD = '#2ee6ff'

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')
const alpha = (hex, a) => `rgba(${rgb(hex)},${a})`

/** How many steps a wash fades over. Fewer show as stripes. */
const STEPS = 9

/** The points on screen. A line has one per bar, so where it starts is enough. */
function inView(points, { from, to }) {
  if (!points?.length) return []
  const first = points[0].index
  return points.slice(Math.max(0, Math.floor(from) - 1 - first), Math.max(0, Math.ceil(to) + 2 - first))
}

/** Split where it changes side. */
function runsOf(points) {
  const runs = []
  for (const p of points) {
    if (runs.length && runs.at(-1)[0].up === p.up) runs.at(-1).push(p)
    else runs.push([p])
  }
  return runs
}

function path(ctx, spots) {
  ctx.beginPath()
  for (const s of spots) ctx.lineTo(s.x, s.y)
}

function bloom(ctx, spots, color, width) {
  if (spots.length < 2) return
  path(ctx, spots)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  for (const [spread, strength] of width >= 1.5 ? [[12, 0.05], [5, 0.13]] : [[6, 0.08]]) {
    ctx.globalAlpha = strength
    ctx.lineWidth = width + spread
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

/** The hot centre of the tube. */
function core(ctx, spots) {
  if (spots.length < 2) return
  path(ctx, spots)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 0.7
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.stroke()
}

/**
 * A wash strongest along one line and gone by the other.
 *
 * Laid down as shrinking layers. A gradient per bar left a seam between every
 * two, and one for the whole run cannot follow a line that climbs.
 */
function fade(ctx, pairs, color, strength) {
  if (pairs.length < 2) return
  ctx.fillStyle = alpha(color, strength / STEPS)
  for (let step = 1; step <= STEPS; step += 1) {
    const share = step / STEPS
    ctx.beginPath()
    for (const p of pairs) ctx.lineTo(p.x, p.y)
    for (let i = pairs.length - 1; i >= 0; i -= 1) ctx.lineTo(pairs[i].x, pairs[i].y + (pairs[i].to - pairs[i].y) * share)
    ctx.fill()
  }
}

/** Between two lines, in the colour of whichever is on top. */
function ribbon(ctx, points, { xAt, yAt, sideOf }, { strength, edges }) {
  let run = []
  const close = () => {
    if (run.length > 1) {
      const color = sideOf(run.at(-1).lead)
      ctx.beginPath()
      for (const p of run) ctx.lineTo(p.x, p.a)
      for (let i = run.length - 1; i >= 0; i -= 1) ctx.lineTo(run[i].x, run[i].b)
      ctx.fillStyle = alpha(color, strength * 0.45)
      ctx.fill()
      fade(ctx, run.map((p) => ({ x: p.x, y: p.a, to: p.b })), color, strength)
      if (edges) {
        bloom(ctx, run.map((p) => ({ x: p.x, y: p.a })), sideOf(true), 1)
        bloom(ctx, run.map((p) => ({ x: p.x, y: p.b })), sideOf(false), 1)
      }
    }
    run = []
  }
  for (const p of points) {
    const [a, b] = [p.a, p.b].map((v) => (v === null || v === undefined ? null : yAt(v)))
    if (a === null || b === null) {
      close()
      continue
    }
    const spot = { x: xAt(p.index), a, b, lead: p.a >= p.b }
    const last = run.at(-1)
    if (last && last.lead !== spot.lead) {
      // Meet at the point where they cross, so neither colour runs over.
      const t = (last.b - last.a) / (last.b - last.a - (spot.b - spot.a))
      const meet = { x: last.x + (spot.x - last.x) * t, a: last.a + (spot.a - last.a) * t }
      meet.b = meet.a
      run.push({ ...meet, lead: last.lead })
      close()
      run.push({ ...meet, lead: spot.lead })
    }
    run.push(spot)
  }
  close()
  if (!edges) return
  ctx.lineWidth = 1.2
  for (const [key, color] of [['a', sideOf(true)], ['b', sideOf(false)]]) {
    ctx.strokeStyle = alpha(color, 0.75)
    ctx.beginPath()
    let open = false
    for (const p of points) {
      const y = p[key] === null || p[key] === undefined ? null : yAt(p[key])
      if (y !== null) ctx[open ? 'lineTo' : 'moveTo'](xAt(p.index), y)
      open = y !== null
    }
    ctx.stroke()
  }
}

function dot(ctx, x, y, color, r = 2.6) {
  for (const [radius, fill] of [[r * 2.8, alpha(color, 0.16)], [r + 1.4, color], [r, '#0a0f18'], [r * 0.45, '#ffffff']]) {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
  }
}

/** Where a stop changed side: a dot on it, and the word where there is room. */
function paintFlips(ctx, points, { xAt, yAt, sideOf, size, spacing, top: clear }, wordless) {
  const taken = { up: Infinity, down: Infinity }
  ctx.font = `700 10px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const p of [...points].reverse()) {
    const [x, y] = [xAt(p.index), yAt(p.value)]
    if (y === null || x < -20 || x > size.width + 20) continue
    const color = sideOf(p.up)
    dot(ctx, x, y, color, spacing < 4 ? 1.6 : 2.6)
    const side = p.up ? 'up' : 'down'
    if (wordless || spacing < 3 || taken[side] - x < 46) continue
    const text = p.up ? 'Buy' : 'Sell'
    const [w, h] = [ctx.measureText(text).width + 14, 18]
    // Half behind the readouts it would say nothing, and look like a mistake.
    if (!p.up && y - h - 11 < clear) continue
    taken[side] = x
    const left = Math.max(3, Math.min(size.width - w - 3, x - w / 2))
    const top = Math.max(3, Math.min(size.height - h - 3, p.up ? y + 11 : y - h - 11))
    glass(ctx, left, top, w, h, 6, color)
    ctx.fillStyle = color
    ctx.fillText(text, left + w / 2, top + h / 2 + 0.5)
  }
}

/** Everything a line does past the levels, lit; and what is between them, tinted. */
function paintZone(ctx, spots, { high, low }, yAt, { width, height }) {
  const [top, bottom] = [yAt(high), yAt(low)]
  if (top === null || bottom === null) return
  ctx.fillStyle = 'rgba(167,139,250,0.055)'
  ctx.fillRect(0, top, width, bottom - top)
  for (const [color, edge, y, h] of [[HOT, top, 0, top], [COLD, bottom, bottom, height - bottom]]) {
    if (h <= 0) continue
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y, width, h)
    ctx.clip()
    const wash = ctx.createLinearGradient(0, edge, 0, color === HOT ? 0 : height)
    wash.addColorStop(0, alpha(color, 0.12))
    wash.addColorStop(1, alpha(color, 0.6))
    ctx.fillStyle = wash
    ctx.beginPath()
    ctx.moveTo(spots[0].x, edge)
    for (const s of spots) ctx.lineTo(s.x, s.y)
    ctx.lineTo(spots.at(-1).x, edge)
    ctx.fill()
    ctx.restore()
  }
}

/** The line itself, in the colour of the zone it is in. */
function relight(ctx, spots, { high, low }, yAt, { width, height }) {
  const [top, bottom] = [yAt(high), yAt(low)]
  if (top === null || bottom === null) return
  for (const [color, y, h] of [[HOT, 0, top], [COLD, bottom, height - bottom]]) {
    if (h <= 0) continue
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y, width, h)
    ctx.clip()
    bloom(ctx, spots, color, 2)
    path(ctx, spots)
    ctx.lineWidth = 2
    ctx.strokeStyle = color
    ctx.stroke()
    ctx.restore()
  }
}

/** An axis's levels, named on the plot. Right of the readout, clear of the line. */
function paintLevels(ctx, levels, yAt, { width, height }) {
  ctx.font = `600 9px ${FONT}`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  ctx.fillStyle = 'rgba(160,180,210,0.6)'
  const taken = []
  // The outer two first: the middle is the one to give way.
  for (const level of new Set([levels[0], levels.at(-1), ...levels])) {
    const y = yAt(level)
    if (y === null || y < 11 || y > height || taken.some((t) => Math.abs(t - y) < 11)) continue
    taken.push(y)
    ctx.fillText(String(level).replace('-', '−'), width - 5, y - 1)
  }
}

/** Under the candles: everything soft. */
function paintUnder(ctx, study, env) {
  const { xAt, yAt, sideOf, range, size } = env
  const spotsOf = (points) =>
    points.map((p) => ({ x: xAt(p.index), y: yAt(p.value), to: p.to === undefined ? null : yAt(p.to), up: p.up })).filter((s) => s.y !== null)

  if (study.zone) {
    const spots = spotsOf(inView(study.lines[0].points, range))
    if (spots.length) paintZone(ctx, spots, study.zone, yAt, size)
  }
  for (const r of study.ribbons || []) ribbon(ctx, inView(r.points, range), env, r)
  for (const f of study.fades || []) {
    for (const run of runsOf(inView(f.points, range))) {
      fade(ctx, spotsOf(run).filter((s) => s.to !== null), f.color || sideOf(run[0].up), f.strength)
    }
  }
  if (study.area) {
    const spots = spotsOf(inView(study.lines[0].points, range))
    if (spots.length > 1) {
      const wash = ctx.createLinearGradient(0, Math.min(...spots.map((s) => s.y)), 0, size.height)
      wash.addColorStop(0, alpha(study.area, 0.3))
      wash.addColorStop(1, alpha(study.area, 0))
      path(ctx, spots)
      ctx.lineTo(spots.at(-1).x, size.height)
      ctx.lineTo(spots[0].x, size.height)
      ctx.fillStyle = wash
      ctx.fill()
    }
  }
  for (const line of study.lines) {
    for (const run of runsOf(inView(line.points, range))) {
      bloom(ctx, spotsOf(run), line.color || sideOf(run[0].up), line.width)
    }
  }
}

/** Over them: what has to be seen. */
function paintOver(ctx, study, env) {
  const { xAt, yAt, sideOf, range, size, spacing } = env
  const spotsOf = (points) => points.map((p) => ({ x: xAt(p.index), y: yAt(p.value) })).filter((s) => s.y !== null)

  if (study.levels) paintLevels(ctx, study.levels, yAt, size)
  for (const line of study.lines) {
    if (line.width < 1.5) continue
    for (const run of runsOf(inView(line.points, range))) core(ctx, spotsOf(run))
  }
  if (study.zone) {
    const spots = spotsOf(inView(study.lines[0].points, range))
    if (spots.length > 1) relight(ctx, spots, study.zone, yAt, size)
  }
  if (study.dots && spacing >= 4) {
    for (const p of inView(study.dots, range)) {
      const y = yAt(p.value)
      if (y === null) continue
      ctx.beginPath()
      ctx.arc(xAt(p.index), y, 4.5, 0, Math.PI * 2)
      ctx.fillStyle = alpha(sideOf(p.up), 0.2)
      ctx.fill()
    }
  }
  for (const c of study.crosses || []) {
    if (c.index < range.from - 1 || c.index > range.to + 1) continue
    const y = yAt(c.value)
    if (y !== null) dot(ctx, xAt(c.index), y, sideOf(c.up), spacing < 4 ? 1.4 : 2.2)
  }
  if (study.flips) paintFlips(ctx, study.flips, env, study.wordless)

  // Where each line stands now.
  for (const line of study.lines) {
    const p = line.end && line.points.at(-1)
    const y = p ? yAt(p.value) : null
    if (y === null || y === undefined || p.index > range.to + 1) continue
    const color = line.color || sideOf(p.up)
    for (const [r, fill] of [[6, alpha(color, 0.18)], [2.6, color], [1.1, '#ffffff']]) {
      ctx.beginPath()
      ctx.arc(xAt(p.index), y, r, 0, Math.PI * 2)
      ctx.fillStyle = fill
      ctx.fill()
    }
  }
}

export function createStudyPrimitive(clearTop = () => 0) {
  let chart = null
  let series = null
  let requestUpdate = null
  let study = null
  let hidden = false

  const layer = (paint) => ({
    draw(target) {
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const bars = barScale(chart?.timeScale())
        if (!study || hidden || !series || !bars) return
        context.save()
        const { xAt, range, spacing } = bars
        const { up = UP, down = DOWN } = study.colors
        const sideOf = (rising) => (rising ? up : down)
        paint(context, study, { xAt, range, spacing, sideOf, size: mediaSize, top: clearTop(), yAt: (v) => series.priceToCoordinate(v) })
        context.restore()
      })
    },
  })
  const [under, over] = [layer(paintUnder), layer(paintOver)]
  const views = [
    { renderer: () => under, zOrder: () => 'bottom' },
    { renderer: () => over, zOrder: () => 'top' },
  ]

  return {
    attached(param) {
      chart = param.chart
      series = param.series
      requestUpdate = param.requestUpdate
    },
    detached() {
      chart = null
      series = null
      requestUpdate = null
    },
    paneViews: () => views,
    updateAllViews: () => {},
    set(next) {
      study = next
      requestUpdate?.()
    },
    hide(next) {
      hidden = next
      requestUpdate?.()
    },
  }
}
