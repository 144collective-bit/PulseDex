import { deduplicatePairs, getCorePulseRank } from '../services/dexscreener'

/** Which pairs the screener's list shows, and in what order. */

export const LIST_TABS = [
  { id: 'hot', label: 'Hot' },
  { id: 'gainers', label: 'Gainers' },
  { id: 'losers', label: 'Losers' },
  { id: 'volume', label: 'Volume' },
]

export const LIST_EXCHANGES = [
  { id: 'all', label: 'All' },
  { id: 'pulsex', label: 'PulseX' },
  { id: 'liberty', label: 'Liberty' },
  { id: '9mm', label: '9mm' },
  { id: '9inch', label: '9inch' },
]

const MOST_ROWS = 40

const ROUGH = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 })

/** "$643K": near enough to compare rows by, in the space there is. */
export const roughUsd = (value) => `$${ROUGH.format(Number(value) || 0)}`

const volume = (pair) => Number(pair.volume?.h24) || 0
const rank = (pair) => getCorePulseRank(pair)

/** A percentage move, or null where the listing gives none. That is not 0%. */
export function moveOf(pair, window = 'h24') {
  const value = pair?.priceChange?.[window]
  return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value)
}

/** Checked by contract address, so a copy of one of these never qualifies. */
export const isCore = (pair) => rank(pair) <= 4

/** Largest first by `sign`, with pairs that have no figure always last. */
const byMove = (sign) => (a, b) => {
  const [x, y] = [moveOf(a), moveOf(b)]
  if (x === null || y === null) return (x === null) - (y === null)
  return sign * (y - x)
}

const ORDER = {
  hot: (a, b) => rank(a) - rank(b) || volume(b) - volume(a),
  gainers: byMove(1),
  losers: byMove(-1),
  volume: (a, b) => volume(b) - volume(a),
}

const same = (a, b) => Boolean(a) && a.toLowerCase() === b?.toLowerCase()

/**
 * A token's row shows the pool that is open, when that is not its main one.
 * Swapped after sorting, so opening a pool never moves the list under a finger.
 */
function withOpen(list, open) {
  if (!open || list.some((p) => same(p.pairAddress, open.pairAddress))) return list
  const at = list.findIndex((p) => same(p.baseToken?.address, open.baseToken?.address))
  return list.map((p, i) => (i === at ? open : p))
}

/** @param {object|null} open  The pair on screen. */
export function listPairs({ pairs, watched = [], tab, exchange = 'all', text = '', open = null }) {
  const saved = tab === 'watchlist'
  let list = saved ? watched : pairs
  if (exchange !== 'all') list = list.filter((p) => (p.dexId || '').toLowerCase().includes(exchange))
  // One row for each token, on its main pool. Saved pairs were picked one by one.
  if (!saved) {
    list = deduplicatePairs(list).sort(ORDER[tab])
    if (exchange === 'all') list = withOpen(list, open)
  }

  const q = text.trim().toLowerCase()
  if (q) {
    list = list.filter((p) =>
      [p.baseToken?.symbol, p.baseToken?.name, p.quoteToken?.symbol, p.pairAddress, p.baseToken?.address]
        .some((field) => field?.toLowerCase().includes(q))
    )
  }
  return list.slice(0, MOST_ROWS)
}

const DAY = 24 * 60
const WINDOWS = [['h24', DAY], ['h6', 360], ['h1', 60], ['m5', 5]]

/**
 * The last day as a line, worked back from the listing's own moves.
 *
 * Five real points at most: the price now, and what it was where a move is
 * given. Null without a day's move or with fewer than three points.
 */
export function dayLine(pair) {
  const points = WINDOWS.flatMap(([key, ago]) => {
    const move = moveOf(pair, key)
    return move === null || move <= -100 ? [] : [[1 - ago / DAY, 100 / (1 + move / 100)]]
  })
  if (points.length < 2 || points[0][0] !== 0) return null
  points.push([1, 100])
  return { positions: points.map(([x]) => x), values: points.map(([, y]) => y) }
}
