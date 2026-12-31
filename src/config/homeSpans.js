const DAY = 86_400

/** How far back a core token's box goes, the candles it is read from, and how long each drawn one is. */
export const TOKEN_SPANS = [
  { id: '24h', label: '24H', words: '24 hours', interval: '15m', seconds: DAY, candle: 1800 },
  { id: '7d', label: '7D', words: '7 days', interval: '1h', seconds: 7 * DAY, candle: 3 * 3600 },
  { id: '30d', label: '30D', words: '30 days', interval: '4h', seconds: 30 * DAY, candle: 12 * 3600 },
  { id: '1y', label: '1Y', words: 'year', interval: '1d', seconds: 365 * DAY, candle: 7 * DAY },
]

/** The same for a total. The id is its length in hours. */
export const MARKET_SPANS = [
  { id: 24, label: '24H', words: '24 hours', each: 'each hour' },
  { id: 168, label: '7D', words: '7 days', each: 'every 6 hours' },
  { id: 720, label: '30D', words: '30 days', each: 'each day' },
]

/** The candles inside a span, counted back from the newest. */
export const withinSpan = (candles, span) => candles?.filter((c) => c.time > candles.at(-1).time - span.seconds)

/** A span in words, by the days there really are when the history stops short of it. */
export function spanWords(candles, span) {
  const held = candles?.length ? candles.at(-1).time - candles[0].time : 0
  return held && held < span.seconds * 0.9 && held >= 2 * DAY ? `${Math.round(held / DAY)} days` : span.words
}
