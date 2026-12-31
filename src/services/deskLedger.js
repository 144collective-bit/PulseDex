/**
 * What this browser has bought and sold on the desk, for profit and loss.
 *
 * Kept in the coin each token is priced in. Only desk trades are known, so a
 * token partly bought elsewhere gets no figure rather than a wrong one.
 */
const KEY = 'pulsedex:desk-ledger'
const id = (wallet, token) => `${wallet}:${token}`.toLowerCase()

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {}
  } catch {
    return {}
  }
}

export function recordTrade({ wallet, token, ...trade }) {
  const all = readAll()
  all[id(wallet, token)] = applyTrade(all[id(wallet, token)], trade)
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Storage refused: the trade stands, only its profit figure is lost.
  }
}

/**
 * Average cost: a sale takes its share of the cost away with it.
 *
 * `unit` is the coin paid with. A token bought in PLSX and then in PLS, after it
 * graduated, has a cost in neither, so its cost is dropped rather than added up.
 */
export function applyTrade(entry, { side, paid, tokens, unit }) {
  const { cost = 0, held = 0, unit: was = unit } = entry || {}
  if (side === 'buy') {
    const known = was === unit && !(held > 0 && cost === 0)
    return { cost: known ? cost + paid : 0, held: held + tokens, unit }
  }
  const left = Math.max(0, held - tokens)
  return left > 0 ? { cost: cost * (left / held), held: left, unit: was } : null
}

/** Percent up or down on what is held, or null when the cost is not known. */
export function profitPct({ entry, balance, price, unit }) {
  if (!entry || entry.unit !== unit || !(entry.held > 0) || !(entry.cost > 0) || !(price > 0)) return null
  if (Math.abs(balance - entry.held) > entry.held * 0.02) return null
  return ((price * entry.held - entry.cost) / entry.cost) * 100
}

export const ledgerFor = (wallet, token) => readAll()[id(wallet, token)] ?? null
