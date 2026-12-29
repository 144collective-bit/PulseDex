/** Price alerts, as data. Watching and announcing them happens elsewhere. */

const MAX_ALERTS = 40
let seq = 0

export function createAlert({ pairAddress, symbol, price, now }) {
  seq += 1
  return {
    id: `a${Date.now().toString(36)}${seq}`,
    pairAddress: pairAddress.toLowerCase(),
    symbol,
    price,
    // Fixed when it is set: an alert above the price waits for a rise, and
    // must not go off because the page was reloaded after it.
    direction: price >= now ? 'up' : 'down',
    hitAt: null,
  }
}

export function isHit(alert, price) {
  if (alert.hitAt || !(price > 0)) return false
  return alert.direction === 'up' ? price >= alert.price : price <= alert.price
}

export function normalizeAlerts(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (a) =>
        typeof a?.id === 'string' &&
        /^0x[0-9a-f]{40,64}$/.test(a.pairAddress || '') &&
        Number.isFinite(a.price) &&
        a.price > 0 &&
        (a.direction === 'up' || a.direction === 'down')
    )
    .map((a) => ({
      id: a.id,
      pairAddress: a.pairAddress,
      symbol: String(a.symbol || 'Token').slice(0, 24),
      price: a.price,
      direction: a.direction,
      hitAt: Number.isFinite(a.hitAt) ? a.hitAt : null,
    }))
    .slice(-MAX_ALERTS)
}

/** "$0.0000035", "0.0000035" or "480M" in, a number out; null if it is neither. */
export function parseAmount(text) {
  let clean = String(text).trim()
  // Commas only as thousands. "0,0000035" is a decimal to half the world, and
  // dropping its comma would set the alert at thirty-five dollars.
  if (/^\$?\s*[1-9]\d{0,2}(,\d{3})+(?!\d)/.test(clean)) clean = clean.replace(/,/g, '')
  const m = /^\$?\s*(\d*\.?\d+(?:e-?\d+)?)\s*([kmbt])?$/i.exec(clean)
  if (!m) return null
  const n = Number(m[1]) * { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2]?.toLowerCase()] || Number(m[1])
  return n > 0 && Number.isFinite(n) ? n : null
}
