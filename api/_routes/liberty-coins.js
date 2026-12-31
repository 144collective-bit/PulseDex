import { rateLimit } from '../_lib/guard.js'
import { getLibertyCoins } from '../../src/services/deskFeed.js'

/**
 * The Liberty Launch coins the trading desk lists.
 *
 * Finding them means asking every curve the factory ever made what it holds,
 * which is over a megabyte of request. Done here once a minute for everyone,
 * rather than by each visitor's phone.
 */
let running = null

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const limited = rateLimit(req, { key: 'liberty-coins', limit: 40, windowMs: 60_000 })
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter))
    return res.status(429).json({ error: 'Too many requests' })
  }
  try {
    running ??= getLibertyCoins().finally(() => { running = null })
    const coins = await running
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=600')
    return res.status(200).json({ coins })
  } catch {
    return res.status(502).json({ error: 'Could not read the chain' })
  }
}
