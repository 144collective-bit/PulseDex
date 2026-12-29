import { formatCryptoPrice, formatUsd } from './formatters'

/** Axis and crosshair prices, tuned for values that run to eight decimals. */
export function formatPrice(value) {
  const n = Number(value)
  if (!isFinite(n) || n === 0) return '0'
  // Studies built on differences go below zero; prices never do.
  if (n < 0) return `−${formatPrice(-n)}`
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (n >= 1) return n.toFixed(4)
  if (n >= 0.0001) return n.toFixed(6)
  // The app's own notation (0.0₅3142), not 3.1420e-6.
  return formatCryptoPrice(n).replace('$', '')
}

/** Market caps. Four figures after the unit, so neighbouring candles differ. */
export function formatCap(value) {
  const n = Number(value)
  if (!isFinite(n) || n === 0) return '0'
  if (n < 0) return `−${formatCap(-n)}`
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (n >= size) {
      const v = n / size
      return `${v.toFixed(v >= 100 ? 1 : v >= 10 ? 2 : 3)}${unit}`
    }
  }
  return n.toFixed(2)
}

export const formatVolumeAxis = (v) => (Number(v) > 0 ? formatUsd(v, v >= 1000 ? 1 : 0) : '0')

/** 5400 -> "1h 30m". The two largest units; past that it is noise. */
export function formatDuration(seconds) {
  const s = Math.abs(Math.round(seconds))
  const parts = [
    [Math.floor(s / 86_400), 'd'],
    [Math.floor((s % 86_400) / 3600), 'h'],
    [Math.floor((s % 3600) / 60), 'm'],
  ].filter(([n]) => n > 0)
  return parts.length ? parts.slice(0, 2).map(([n, u]) => `${n}${u}`).join(' ') : `${s}s`
}

const pad = (n) => String(n).padStart(2, '0')
const day = (d) => d.toLocaleDateString([], { day: 'numeric', month: 'short' })

/**
 * Chart times in the reader's own time zone.
 *
 * The library writes UTC, which put the chart hours away from the swaps list
 * beside it. Daily candles stay in UTC: they open at midnight there, and in
 * local time half the world would see each one labelled with the day before.
 */
export function crosshairTime(time, daily) {
  const d = new Date(time * 1000)
  if (daily) {
    return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  }
  return `${day(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** An axis label. `kind` is the library's TickMarkType: 0 year … 2 day, 3 time. */
export function axisTime(time, kind, daily) {
  const d = new Date(time * 1000)
  if (daily) {
    const opts = kind === 0 ? { year: 'numeric' } : kind === 1 ? { month: 'short' } : { day: 'numeric' }
    return d.toLocaleDateString([], { ...opts, timeZone: 'UTC' })
  }
  const clock = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (kind >= 3) return clock
  // The library picks its day marks in UTC. Where that is not midnight here
  // the date alone would be wrong for the candles beside it.
  return d.getHours() === 0 && d.getMinutes() === 0 ? day(d) : `${day(d)} ${clock}`
}
