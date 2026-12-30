import { WPLS } from '../../config/dex'
import { formatCompactCount, formatCryptoPrice, formatTimeAgo, formatUsd } from '../../utils/formatters'

/** Pools hold wrapped PLS. To a reader it is PLS. */
export const plainSymbol = (t) => (t?.address?.toLowerCase() === WPLS.toLowerCase() ? 'PLS' : t?.symbol)
/** Below a dollar the exact figure says nothing that "under $1" does not. */
export const dollars = (v) => (v > 0 && v < 1 ? 'Under $1' : formatUsd(v, 1))
/** A size someone typed: $500, not $500.00. */
export const sizeText = (v) => `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
export const percent = (v, digits = 2) => {
  const n = v * 100
  if (n && Math.abs(n) < 0.01) return 'Under 0.01%'
  return `${n > 0 ? '+' : ''}${n.toFixed(Math.abs(n) >= 100 ? 0 : digits)}%`
}
export const feeText = (fee) => (fee === null || fee === undefined ? 'Not known' : `${+(fee * 100).toFixed(4)}%`)
/** So many of one coin for one of another, written like a price without the dollar. */
export const ratioText = (v) => (v > 0 ? formatCryptoPrice(v).replace('$', '') : '—')
export const amount = (v) => formatCompactCount(v, 2)

const UNITS = { s: 'second', m: 'minute', h: 'hour', d: 'day', mo: 'month' }
export function ageText(created) {
  if (!created) return 'Not known'
  const [, n, unit] = /^(\d+)(\w+)$/.exec(formatTimeAgo(created / 1000)) || []
  if (!n) return 'Just now'
  if (unit === 'mo' && n >= 24) return `${Math.floor(n / 12)} years`
  return `${n} ${UNITS[unit]}${n === '1' ? '' : 's'}`
}

/** How hard a trade hits a pool: nothing to mind, worth a look, or costly. */
export const strain = (move) => (Math.abs(move) < 0.01 ? 'easy' : Math.abs(move) < 0.05 ? 'some' : 'hard')
