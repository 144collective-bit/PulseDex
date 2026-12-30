import { poolsOf } from './tokenMarket.js'

/** Only the host DexScreener serves uploaded artwork from. */
function bannerUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'cdn.dexscreener.com' ? url.href : null
  } catch {
    return null
  }
}

/**
 * The 3:1 banner a project uploaded to DexScreener, or null if it has none.
 */
export function tokenBanner(pairs, address) {
  for (const pool of poolsOf(pairs, address)) {
    const url = bannerUrl(pool.info?.header)
    if (url) return url
  }
  return null
}
