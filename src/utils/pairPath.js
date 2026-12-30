/** Turning /pair/0x... into the pair on the screener, and back. */

const PAIR_PATH = /^\/pair\/(0x[a-fA-F0-9]{40})\/?$/

/** The pair a path means, lowercased, or null when it is not one. */
export const readPairPath = (pathname) => PAIR_PATH.exec(pathname || '')?.[1].toLowerCase() ?? null

/** Where a pair lives, or null for one listed under something else than an address. */
export function pairPath(address) {
  const path = `/pair/${String(address || '').toLowerCase()}`
  return readPairPath(path) ? path : null
}
