import { rateLimit } from '../_lib/guard.js'
import { getTokenData } from '../../src/services/pumptires.js'
import { getPair, SITE } from '../_lib/market.js'

/**
 * What X, Telegram and the like read when somebody posts a link to a token,
 * or to a pair on the screener.
 *
 * They fetch the page without running it, and the app's page is the same empty
 * shell for every token. vercel.json sends only those readers here, by name;
 * people and search engines still get the app.
 */

const ADDRESS = /^0x[a-fA-F0-9]{40}$/

/** A preview deployment points at itself, so a change can be seen before it ships. */
const origin = () =>
  process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : SITE

/** A token's name is whatever its maker typed, and this is HTML. */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const safe = (text) => String(text).replace(/[&<>"']/g, (c) => ENTITIES[c])

export function previewPage({ url, title, description, image, width, height }) {
  const tags = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'PulseDEX'],
    ['property', 'og:url', url],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:image', image],
    ['property', 'og:image:type', 'image/jpeg'],
    ['property', 'og:image:width', width],
    ['property', 'og:image:height', height],
    ['property', 'og:image:alt', title],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'description', description],
  ]
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${safe(title)}</title>
<link rel="canonical" href="${safe(url)}">
${tags.map(([kind, name, content]) => `<meta ${kind}="${name}" content="${safe(content)}">`).join('\n')}
</head>
<body><h1>${safe(title)}</h1><p>${safe(description)}</p></body>
</html>
`
}

async function describeToken(address) {
  const token = await getTokenData(address)
  return token?.address
    ? {
        title: `${token.symbol} · ${token.name} | PulseDEX`,
        description: `Live price, chart, trades and holders for ${token.symbol} on PulseChain.`,
      }
    : null
}

async function describePair(address) {
  const pair = await getPair(address).catch(() => null)
  if (!pair?.baseToken) return null
  const { baseToken: base, quoteToken: quote } = pair
  return {
    title: `${base.symbol} / ${quote?.symbol} · ${base.name} | PulseDEX`,
    description: `Live price, chart and trades for ${base.symbol} on PulseChain.`,
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const limited = rateLimit(req, { key: 'token-page', limit: 120, windowMs: 60_000 })
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter))
    return res.status(429).json({ error: 'Too many requests' })
  }

  const query = new URL(req.url, 'http://localhost').searchParams
  const kind = query.has('pair') ? 'pair' : 'address'
  const address = (query.get(kind) || '').toLowerCase()
  const known = ADDRESS.test(address)
  const home = origin()
  const url = known ? `${home}/${kind === 'pair' ? 'pair' : 'token'}/${address}` : `${home}/`
  const named = known ? await (kind === 'pair' ? describePair(address) : describeToken(address)) : null

  const page = named
    ? { ...named, url, image: `${home}/api/token-card?${kind}=${address}`, width: 1935, height: 1012 }
    : {
        url,
        title: 'PulseDEX | PulseChain DEX Screener & Portfolio Tracker',
        description: 'Live charts, trades and portfolios for PulseChain.',
        image: `${home}/link-preview.jpg`,
        width: 1935,
        height: 1013,
      }

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // The readers get this page and people get the app, at one address.
  res.setHeader('Vary', 'User-Agent')
  res.setHeader('Cache-Control', 'no-store')
  res.status(200)
  return res.end(previewPage(page))
}
