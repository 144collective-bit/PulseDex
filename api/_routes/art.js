import { rateLimit } from '../_lib/guard.js'
import { dexArtUrl, fetchPicture } from '../_lib/pictures.js'

/**
 * Artwork a project uploaded to DexScreener, passed along from our own origin.
 *
 * Pictures on their host can be shown on a page but not drawn into one: it
 * sends no CORS header, so a canvas holding one may never be saved, and the
 * share image is made on a canvas.
 *
 * Takes the picture's id and nothing else, so there is no address for a caller
 * to choose.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const limited = rateLimit(req, { key: 'art', limit: 120, windowMs: 60_000 })
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter))
    return res.status(429).json({ error: 'Too many requests' })
  }

  const query = new URL(req.url, 'http://localhost').searchParams
  const url = dexArtUrl(query.get('id'), query.get('size'))
  if (!url) return res.status(400).json({ error: 'Unknown picture' })

  try {
    const { type, bytes } = await fetchPicture(url)
    res.setHeader('Content-Type', type)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    // An id always names the same picture.
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000')
    res.status(200)
    return res.end(bytes)
  } catch {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(502).json({ error: 'No such picture' })
  }
}
