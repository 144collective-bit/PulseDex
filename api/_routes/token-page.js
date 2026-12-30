import { getTokenData } from '../../src/services/pumptires.js'

/**
 * What X, Telegram and the like read when somebody posts a link to a token.
 *
 * They fetch the page without running it, and the app's page is the same empty
 * shell for every token. vercel.json sends only those readers here, by name;
 * people and search engines still get the app.
 */

const SITE = 'https://www.pulsedex.net'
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

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const address = (new URL(req.url, 'http://localhost').searchParams.get('address') || '').toLowerCase()
  const token = ADDRESS.test(address) ? await getTokenData(address) : null
  const home = origin()

  const page = token?.address
    ? {
        url: `${home}/token/${address}`,
        title: `${token.symbol} · ${token.name} | PulseDEX`,
        description: `Live price, chart, trades and holders for ${token.symbol} on PulseChain.`,
        image: `${home}/api/token-card?address=${address}`,
        width: 1935,
        height: 1012,
      }
    : {
        url: ADDRESS.test(address) ? `${home}/token/${address}` : `${home}/`,
        title: 'PulseDEX | PulseChain DEX Screener & Portfolio Tracker',
        description: 'Live charts, trades and portfolios for PulseChain.',
        image: `${home}/link-preview.jpg`,
        width: 1290,
        height: 675,
      }

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // The readers get this page and people get the app, at one address.
  res.setHeader('Vary', 'User-Agent')
  res.setHeader('Cache-Control', 'no-store')
  res.status(200)
  return res.end(previewPage(page))
}
