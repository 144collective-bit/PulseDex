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
 *
 * A pool's `info` describes its base token, so pools where this token is the
 * quote side are skipped: their banner belongs to the other token.
 */
export function tokenBanner(pairs, address) {
  if (!address) return null
  const wanted = address.toLowerCase()
  for (const pair of pairs || []) {
    if (pair.baseToken?.address?.toLowerCase() !== wanted) continue
    const url = bannerUrl(pair.info?.header)
    if (url) return url
  }
  return null
}
