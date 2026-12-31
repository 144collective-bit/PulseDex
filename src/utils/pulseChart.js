/**
 * The PulseDEX chart: a glowing line, bars or candles, painted on a canvas.
 *
 * One painter for the Home boxes and every share image, in the browser and on
 * the server, so a chart looks the same wherever it is met. Nothing here
 * touches the page: it takes a context, a box to fill, and points.
 */

export const PULSE = ['#00d5ff', '#00ff9d']
export const FALLING = ['#8b5cf6', '#ff3d7f']
export const FLOW = ['#d946ef', '#7657ff']
const RISE = '#00ff9d'
const DROP = '#ff3d7f'

/** Fold candles into longer ones on whole multiples of `step` seconds. */
export function bucket(candles, step) {
  const out = []
  for (const c of candles) {
    const time = Math.floor(c.time / step) * step
    const last = out.at(-1)
    if (last?.time === time) {
      last.high = Math.max(last.high, c.high)
      last.low = Math.min(last.low, c.low)
      last.close = c.close
      last.volume += c.volume || 0
    } else {
      out.push({ time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume || 0 })
    }
  }
  return out
}

/** Up to `most` round numbers inside a range. */
export function niceTicks(low, high, most = 4) {
  const room = high - low
  if (!(room > 0)) return [low]
  const rough = room / most
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * size).find((s) => s >= rough)
  const ticks = []
  for (let n = Math.ceil(low / step); n * step <= high + step * 1e-6; n += 1) ticks.push(n * step)
  return ticks
}

/** "$600.00M" as an axis says it: "$600M". */
export const tidy = (text) => text.replace(/(\.\d*?)0+([A-Z%]?)$/, '$1$2').replace(/\.([A-Z%]?)$/, '$1')

/**
 * Where everything goes.
 *
 * @param {{time, close, open?, high?, low?, volume?}[]} data  Oldest first.
 * @param {{x, y, w, h}} box
 * @param {'line'|'bars'|'candles'} kind
 * @param {boolean} withVolume  Keep the foot of the box for volume.
 * @param {number[]} [cover]    Prices the scale has to reach besides.
 */
export function plot(data, box, kind, withVolume = false, cover = []) {
  const floor = box.y + box.h
  const foot = withVolume ? floor - box.h * 0.2 : floor
  let high = Math.max(...data.map((d) => (kind === 'candles' ? d.high : d.close)), ...cover)
  let low = kind === 'bars' ? 0 : Math.min(...data.map((d) => (kind === 'candles' ? d.low : d.close)), ...cover)
  if (high === low) {
    const lift = Math.abs(high) * 0.02 || 1
    high += lift
    if (kind !== 'bars') low -= lift
  }
  const slot = box.w / data.length
  const xOf = (i) => (kind === 'line'
    ? box.x + (data.length > 1 ? (i / (data.length - 1)) * box.w : box.w)
    : box.x + slot * (i + 0.5))
  const yOf = (v) => box.y + ((high - v) / (high - low)) * (foot - box.y)
  return { box, kind, data, high, low, floor, foot, slot, xOf, yOf, points: data.map((d, i) => [xOf(i), yOf(d.close)]) }
}

/**
 * A smooth line through the points, as SVG path text.
 *
 * Its curve never rises above or dips below the points it joins, so it does
 * not show a high or a low that never happened.
 */
export function smoothPath(points) {
  if (!points.length) return ''
  const n = points.length
  const slope = []
  for (let i = 0; i < n - 1; i += 1) slope.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]))
  const lean = points.map((_, i) => {
    const [a, b] = [slope[i - 1], slope[i]]
    if (a === undefined) return b ?? 0
    if (b === undefined) return a
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  const at = (v) => Math.round(v * 100) / 100
  let path = `M${at(points[0][0])} ${at(points[0][1])}`
  for (let i = 1; i < n; i += 1) {
    const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]]
    const third = (x1 - x0) / 3
    path += `C${at(x0 + third)} ${at(y0 + lean[i - 1] * third)} ${at(x1 - third)} ${at(y1 - lean[i] * third)} ${at(x1)} ${at(y1)}`
  }
  return path
}

/** Trace that text on a context: the server's canvas has no global Path2D. */
function trace(ctx, path) {
  ctx.beginPath()
  for (const [, op, rest] of path.matchAll(/([MC])([^MC]+)/g)) {
    const v = rest.split(' ').map(Number)
    if (op === 'M') ctx.moveTo(v[0], v[1])
    else ctx.bezierCurveTo(...v)
  }
}

function blend(ctx, [x0, y0, x1, y1], stops) {
  const fill = ctx.createLinearGradient(x0, y0, x1, y1)
  stops.forEach(([at, color]) => fill.addColorStop(at, color))
  return fill
}

function paintLine(ctx, p, colors, size, light) {
  const { points, box, foot, floor } = p
  const [from, to] = [colors[0], colors.at(-1)]
  const path = smoothPath(points)
  const across = blend(ctx, [box.x, 0, box.x + box.w, 0], colors.map((color, i) => [i / (colors.length - 1), color]))

  trace(ctx, path)
  ctx.lineTo(points.at(-1)[0], floor)
  ctx.lineTo(points[0][0], floor)
  ctx.closePath()
  ctx.save()
  ctx.clip()
  ctx.globalAlpha = light === 1 ? 1 : 0.45
  ctx.fillStyle = blend(ctx, [0, box.y, 0, floor], [[0, `${to}4d`], [0.5, `${from}1f`], [1, `${from}00`]])
  ctx.fillRect(box.x, box.y, box.w, floor - box.y)
  // Falling light: fine rays that fade before they reach the floor.
  ctx.fillStyle = blend(ctx, [0, box.y, 0, foot], [[0, `${to}38`], [1, `${from}00`]])
  if (light === 1) for (let x = box.x + 4 * size; x < box.x + box.w; x += 9 * size) ctx.fillRect(x, box.y, size, foot - box.y)
  ctx.restore()

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = across
  // Light built from many faint strokes, close enough that no edge shows
  // between them. A blur would cost far more a frame.
  trace(ctx, path)
  if (light) for (let wide = 24; wide > 4; wide -= 1.6) {
    ctx.globalAlpha = light * (0.011 + 0.045 * (1 - wide / 24) ** 1.5)
    ctx.lineWidth = wide * size
    ctx.stroke()
  }
  ctx.restore()
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  trace(ctx, path)
  ctx.strokeStyle = across
  ctx.lineWidth = (light === 1 ? 3 : 2) * size
  ctx.stroke()
  if (light === 1) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
    ctx.lineWidth = 0.9 * size
    ctx.stroke()
  }
  ctx.restore()
}

/** How far bar `i` has grown, each a little after the one before it. */
const grown = (progress, i, n) => {
  const t = Math.min(1, Math.max(0, progress * 1.7 - (i / n) * 0.7))
  return 1 - (1 - t) ** 3
}

function paintBars(ctx, p, [from, to], size, progress, light) {
  const { data, xOf, yOf, slot, floor, box } = p
  // A gap always shows between two bars.
  const wide = Math.min(30 * size, Math.max(1, Math.min(slot * 0.68, slot - 2 * size)))
  data.forEach((d, i) => {
    const tall = Math.max(d.close > 0 ? 2 * size : 0, (floor - yOf(d.close)) * grown(progress, i, data.length))
    if (!tall) return
    const [x, y, r] = [xOf(i) - wide / 2, floor - tall, Math.min(4 * size, wide / 2, tall)]
    ctx.shadowColor = `${from}99`
    ctx.shadowBlur = 16 * size * light
    ctx.fillStyle = blend(ctx, [0, box.y, 0, floor], [[0, from], [1, `${to}59`]])
    ctx.beginPath()
    ctx.roundRect(x, y, wide, tall, [r, r, 0, 0])
    ctx.fill()
    ctx.shadowBlur = 0
    if (light < 1) return
    // A lit cap, so each bar's height is the first thing seen of it.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
    ctx.fillRect(x + r / 2, y, wide - r, Math.max(1, 1.2 * size))
  })
}

function paintCandles(ctx, p, size, light, [rise, drop]) {
  const { data, xOf, yOf, slot } = p
  const wide = Math.min(16 * size, Math.max(1.5, slot * 0.62))
  data.forEach((d, i) => {
    const x = xOf(i)
    const color = d.close >= d.open ? rise : drop
    const top = yOf(Math.max(d.open, d.close))
    const tall = Math.max(2 * size, Math.abs(yOf(d.open) - yOf(d.close)))
    const r = Math.min(2.5 * size, tall / 2, wide / 2)
    ctx.fillStyle = color
    ctx.globalAlpha = 0.14 * light
    ctx.beginPath()
    ctx.roundRect(x - wide / 2 - 3 * size, top - 3 * size, wide + 6 * size, tall + 6 * size, r + 3 * size)
    ctx.fill()
    ctx.globalAlpha = 0.75
    ctx.fillRect(x - 0.75 * size, yOf(d.high), 1.5 * size, Math.max(1, yOf(d.low) - yOf(d.high)))
    ctx.globalAlpha = 1
    ctx.fillStyle = blend(ctx, [0, top, 0, top + tall], [[0, color], [1, `${color}b3`]])
    ctx.beginPath()
    ctx.roundRect(x - wide / 2, top, wide, tall, r)
    ctx.fill()
  })
}

function paintVolume(ctx, p, size, progress) {
  const { data, slot, xOf, floor, foot } = p
  const most = Math.max(...data.map((d) => d.volume || 0))
  if (!(most > 0)) return
  const wide = Math.max(1, Math.min(slot * 0.62, 16 * size))
  const room = floor - foot - 6 * size
  ctx.fillStyle = blend(ctx, [0, foot, 0, floor], [[0, '#a78bfacc'], [1, '#7657ff40']])
  data.forEach((d, i) => {
    // By square root, so one busy hour does not flatten all the others.
    const tall = Math.sqrt((d.volume || 0) / most) * room * grown(progress, i, data.length)
    ctx.beginPath()
    ctx.roundRect(xOf(i) - wide / 2, floor - tall, wide, tall, [Math.min(2 * size, wide / 2, tall), Math.min(2 * size, wide / 2, tall), 0, 0])
    ctx.fill()
  })
}

/**
 * @param {object} p           From plot.
 * @param {string[]} colors  Oldest to newest, or top to bottom of a bar.
 * @param {object} [how]
 * @param {number} [how.size]      1 on screen; larger on a larger picture.
 * @param {number} [how.progress]  0 to 1: how much of it has arrived.
 * @param {boolean} [how.volume]
 * @param {number} [how.light]     1 is the full neon of a share image; less is
 *   a thinner, quieter line, and 0 has no glow at all.
 * @param {string[]} [how.sides]   A rising and a falling candle.
 */
export function paintPulse(ctx, p, colors, { size = 1, progress = 1, volume = false, light = 1, sides = [RISE, DROP] } = {}) {
  const { box, kind } = p
  ctx.save()
  if (volume) {
    ctx.globalAlpha = light === 1 ? 1 : 0.55
    paintVolume(ctx, p, size, progress)
    ctx.globalAlpha = 1
  }
  if (kind === 'bars') {
    paintBars(ctx, p, colors, size, progress, light)
  } else {
    if (progress < 1) {
      ctx.beginPath()
      ctx.rect(box.x - 30, box.y - 40, 30 + box.w * progress, box.h + 80)
      ctx.clip()
    }
    if (kind === 'candles') paintCandles(ctx, p, size, light, sides)
    else paintLine(ctx, p, colors, size, light)
  }
  ctx.restore()
}
