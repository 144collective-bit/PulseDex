/** Below this a trade is noise on a chart, unless the pool sees nothing bigger. */
export const LARGE_TRADE_USD = 250
const MIN_SHOWN = 8

/**
 * A pool's larger swaps, placed on the candles they happened in.
 *
 * Valued at that candle's close rather than at today's price, so a trade from
 * last week is worth what it was worth. A swap older than the loaded candles,
 * or in a gap between them, has no bar to stand on and is left out.
 *
 * Where a pool never sees a large trade its eight biggest are shown instead:
 * an empty layer on a quiet pool looks broken rather than quiet.
 *
 * @returns {{ marks: {index:number, time:number, side:string, usd:number, count:number}[], since: number|null, large: boolean }}
 */
export function tradeMarks(swaps, candles, barSeconds) {
  if (!swaps?.length || !candles?.length || !(barSeconds > 0)) return { marks: [], since: null, large: true }

  const indexOf = (t) => {
    let lo = 0
    let hi = candles.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (candles[mid].time <= t) lo = mid
      else hi = mid - 1
    }
    return candles[lo].time <= t && t < candles[lo].time + barSeconds ? lo : -1
  }

  const placed = []
  let since = null
  for (const s of swaps) {
    const t = Date.parse(s.timestamp) / 1000
    if (!Number.isFinite(t)) continue
    since = since === null ? t : Math.min(since, t)
    const index = indexOf(t)
    if (index >= 0) placed.push({ index, side: s.side, usd: s.baseAmount * candles[index].close })
  }

  placed.sort((a, b) => b.usd - a.usd)
  let shown = placed.filter((p) => p.usd >= LARGE_TRADE_USD)
  const large = shown.length > 0
  if (!large) shown = placed.slice(0, MIN_SHOWN)

  const byBar = new Map()
  for (const p of shown) {
    const key = `${p.index}${p.side}`
    const at = byBar.get(key) || { index: p.index, time: candles[p.index].time, side: p.side, usd: 0, count: 0 }
    at.usd += p.usd
    at.count += 1
    byBar.set(key, at)
  }
  return { marks: [...byBar.values()].sort((a, b) => a.index - b.index), since, large }
}
