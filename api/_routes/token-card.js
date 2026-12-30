import { getTokenData } from '../../src/services/pumptires.js'
import { rateLimit } from '../_lib/guard.js'
import { drawLinkCard } from '../_lib/linkCard.js'

const ADDRESS = /^0x[a-fA-F0-9]{40}$/

/** The picture a link to a token unfurls into. See token-page.js. */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const address = new URL(req.url, 'http://localhost').searchParams.get('address') || ''
  if (!ADDRESS.test(address)) return res.status(400).json({ error: 'A token address is required' })

  // Drawing is the dearest thing this API does, and most asks never get here:
  // the CDN answers them.
  const limit = rateLimit(req, { key: 'token-card', limit: 60, windowMs: 60_000 })
  if (!limit.ok) {
    res.setHeader('Retry-After', String(limit.retryAfter))
    return res.status(429).json({ error: 'Too many requests' })
  }

  try {
    const token = await getTokenData(address.toLowerCase())
    if (!token?.address) throw new Error('No such token')
    const picture = await drawLinkCard(token)
    res.setHeader('Content-Type', 'image/jpeg')
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600')
    res.status(200)
    return res.end(picture)
  } catch (err) {
    console.error('token-card:', err.message)
    // The site's own picture beats none at all.
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Location', '/link-preview.jpg')
    res.status(302)
    return res.end()
  }
}
