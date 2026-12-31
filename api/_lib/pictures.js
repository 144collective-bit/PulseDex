/** Fetching pictures other people uploaded, for passing along or drawing. */

/** Pictures only, and never SVG: that can carry script, and this is our origin. */
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
/** What we may answer with: the host caps a response at 4.5 MB. */
const MOST_BYTES = 4_000_000
/**
 * For a picture we draw and never send on. Launchpad logos are often a phone's
 * own photo or a GIF, of which the first frame is drawn.
 */
export const TO_DRAW = { timeout: 4000, most: 12_000_000, types: [...TYPES, 'image/gif'] }
const TIMEOUT_MS = 8000

const DEX_ART = 'https://cdn.dexscreener.com/cms/images/'
const DEX_SIZES = {
  banner: 'width=1500&height=500',
  logo: 'width=256&height=256',
  // A logo as a share image's backdrop, where the small one would be a blur.
  large: 'width=800&height=800',
}
const DEX_ID = /^[A-Za-z0-9_-]{8,80}$/

/** Where DexScreener keeps a picture, or null for an id or size that is not one. */
export function dexArtUrl(id, size) {
  if (!DEX_ID.test(id || '') || !Object.hasOwn(DEX_SIZES, size)) return null
  return `${DEX_ART}${id}?${DEX_SIZES[size]}&quality=90&format=auto`
}

/**
 * @param {string} url  Built here from an id, never an address from a request.
 * @returns {Promise<{type: string, bytes: Buffer}>} Throws if it is not a picture we take.
 */
export async function fetchPicture(url, { timeout = TIMEOUT_MS, most = MOST_BYTES, types = TYPES } = {}) {
  const upstream = await fetch(url, {
    headers: { Accept: types.join() },
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  })
  const type = (upstream.headers.get('content-type') || '').split(';')[0]
  if (!upstream.ok || !types.includes(type)) throw new Error('No such picture')
  if (Number(upstream.headers.get('content-length')) > most) throw new Error('Picture too large')

  const bytes = Buffer.from(await upstream.arrayBuffer())
  if (bytes.length > most) throw new Error('Picture too large')
  return { type, bytes }
}
