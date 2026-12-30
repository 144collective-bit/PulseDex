/**
 * Artwork a project uploaded to DexScreener, passed along from our own origin.
 *
 * Pictures on their host can be shown on a page but not drawn into one: it
 * sends no CORS header, so a canvas holding one may never be saved, and the
 * share image is made on a canvas.
 *
 * Takes the picture's id and nothing else. The host, the path and the sizes are
 * written here, so there is no address for a caller to choose.
 */

const UPSTREAM = 'https://cdn.dexscreener.com/cms/images/'
const SIZES = {
  banner: 'width=1500&height=500',
  logo: 'width=256&height=256',
}
const ID = /^[A-Za-z0-9_-]{8,80}$/
/** Pictures only, and never SVG: that can carry script, and this is our origin. */
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MOST_BYTES = 4_000_000
const UPSTREAM_TIMEOUT_MS = 8000

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const query = new URL(req.url, 'http://localhost').searchParams
  const id = query.get('id') || ''
  const size = query.get('size') || ''
  if (!ID.test(id) || !Object.hasOwn(SIZES, size)) {
    return res.status(400).json({ error: 'Unknown picture' })
  }

  const refuse = (status, error) => {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(status).json({ error })
  }

  try {
    const upstream = await fetch(`${UPSTREAM}${id}?${SIZES[size]}&quality=90&format=auto`, {
      headers: { Accept: 'image/webp,image/png,image/jpeg' },
      redirect: 'error',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
    const type = (upstream.headers.get('content-type') || '').split(';')[0]
    if (!upstream.ok || !TYPES.has(type)) return refuse(502, 'No such picture')

    const bytes = Buffer.from(await upstream.arrayBuffer())
    if (bytes.length > MOST_BYTES) return refuse(502, 'Picture too large')

    res.setHeader('Content-Type', type)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    // An id always names the same picture.
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000')
    res.status(200)
    return res.end(bytes)
  } catch {
    return refuse(502, 'Could not reach the picture')
  }
}
