import { rateLimit } from '../_lib/guard.js'
import { readTraders } from '../_lib/traders.js'

/** Lowercase only, so one pool is one cache entry. */
const POOL = /^0x[a-f0-9]{40}$/

/** Give up before the platform does, so a stall returns an error we chose. */
const TIMEOUT_MS = 45_000

/** One count per pool at a time, however many people ask for it at once. */
const running = new Map()

function count(pool) {
  if (!running.has(pool)) {
    running.set(pool, readTraders(pool, AbortSignal.timeout(TIMEOUT_MS)).finally(() => running.delete(pool)))
  }
  return running.get(pool)
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const pool = new URL(req.url, 'http://localhost').searchParams.get('pool') || ''
  if (!POOL.test(pool)) return res.status(400).json({ error: 'A pool address is required' })

  // Only counts that miss the cache get this far.
  const limited = rateLimit(req, { key: 'traders', limit: 40, windowMs: 60_000 })
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter))
    return res.status(429).json({ error: 'Too many requests' })
  }

  try {
    const counted = await count(pool)
    if (!counted) {
      res.setHeader('Cache-Control', 's-maxage=600')
      return res.status(404).json({ error: 'No count for this address' })
    }
    // Stale answers say when they were true, and the page judges by that.
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=3600')
    return res.status(200).json(counted)
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError'
    return res
      .status(timedOut ? 504 : 502)
      .json({ error: timedOut ? 'The node took too long' : 'Could not read the chain' })
  }
}
