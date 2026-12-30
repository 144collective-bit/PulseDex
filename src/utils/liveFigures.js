/** What moves on a live figure, kept apart from how it is drawn. */

/** A formatted figure as characters, marking the digits that can roll. */
export function splitFigure(text) {
  return [...(text ?? '')].map((char) => ({
    char,
    digit: char >= '0' && char <= '9' ? Number(char) : null,
  }))
}

/**
 * The latest move of a price. `count` changes on every move so that two rises
 * in a row are two flashes. A price arriving or going missing is not a move.
 */
export function nextMove(move, before, now) {
  if (!(before > 0) || !(now > 0) || before === now) return move
  return { tone: now > before ? 'is-up' : 'is-down', count: move.count + 1 }
}

export const tradeKey = (trade) => trade.id || trade.txHash

/** Keys of the trades not in `known`; none until a first batch is known. */
export function arrivals(known, trades) {
  if (!known) return new Set()
  return new Set(trades.map(tradeKey).filter((key) => !known.has(key)))
}
