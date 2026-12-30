import { readFileSync } from 'node:fs'
import { imageSize } from 'image-size'
import { describe, expect, it, vi } from 'vitest'
import router, { routeKey } from '../../api/router.js'
import { drawableText } from '../../api/_lib/linkCard.js'
import { fetchPicture, TO_DRAW } from '../../api/_lib/pictures.js'
import { launchpadCard } from './shareCard'

const ADDRESS = `0x${'ab'.repeat(20)}`

async function call(path, token) {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const fetched = vi.fn(async () => (token ? Response.json({ token, holders: [] }) : new Response('', { status: 404 })))
  vi.stubGlobal('fetch', fetched)
  const res = { headers: {} }
  res.setHeader = (name, value) => { res.headers[name] = value }
  res.status = (code) => { res.code = code; return res }
  res.json = () => res
  res.end = (body) => { res.body = body; return res }
  await router({ method: 'GET', headers: {}, url: `/api/router?path=${path}` }, res)
  return { res, fetched }
}

describe('who is sent to the preview page', () => {
  const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const rule = rewrites.find((r) => r.source === '/token/:address')
  const reader = new RegExp(`^${rule.has[0].value}$`)

  it('the sites that unfurl links', () => {
    for (const agent of [
      'Twitterbot/1.0',
      'TelegramBot (like TwitterBot)',
      'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'WhatsApp/2.23.20.0',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
    ]) expect(agent).toMatch(reader)
  })

  it('and not people, or search engines', () => {
    for (const agent of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/10.60',
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 Telegram-Android/11.2',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    ]) expect(agent).not.toMatch(reader)
  })

  it('before the rule that sends everything to the app, and to a real route', () => {
    expect(rewrites.indexOf(rule)).toBeLessThan(rewrites.findIndex((r) => r.destination === '/index.html'))
    expect(routeKey(new URL(rule.destination, 'http://localhost').searchParams.get('path'))).toBe('token-page')
  })
})

describe('a pair on the screener', () => {
  const pair = { chainId: 'pulsechain', baseToken: { symbol: 'PLSX', name: 'PulseX' }, quoteToken: { symbol: 'WPLS' } }
  const answer = (pairs) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ pairs })))
  async function ask(address) {
    const res = { setHeader: () => {}, status: () => res, json: () => res, end: (body) => { res.body = body; return res } }
    await router({ method: 'GET', headers: {}, url: `/api/router?path=token-page&pair=${address}` }, res)
    return res.body
  }

  it('has a rule of its own, for the same readers', () => {
    const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'))
    const [token, own] = ['/token/:address', '/pair/:address'].map((source) => rewrites.find((r) => r.source === source))
    expect(own.has).toEqual(token.has)
    expect(own.destination).toBe('/api/router?path=token-page&pair=:address')
    expect(rewrites.indexOf(own)).toBeLessThan(rewrites.findIndex((r) => r.destination === '/index.html'))
  })

  it('is named by both its sides, at its own address', async () => {
    answer([pair])
    const page = await ask(ADDRESS)
    expect(page).toContain('<title>PLSX / WPLS · PulseX | PulseDEX</title>')
    expect(page).toContain(`content="https://www.pulsedex.net/pair/${ADDRESS}"`)
    expect(page).toContain(`token-card?pair=${ADDRESS}"`)
  })

  it('gets the site card when it is not listed, or is on another chain', async () => {
    for (const pairs of [null, [{ ...pair, chainId: 'ethereum' }]]) {
      answer(pairs)
      expect(await ask(ADDRESS)).toContain('/link-preview.jpg')
    }
  })
})

describe('the preview page', () => {
  it('states the size the site picture really is, as the site does', async () => {
    const { width, height } = imageSize(readFileSync('public/link-preview.jpg'))
    const { res } = await call('token-page&address=')
    for (const page of [res.body, readFileSync('index.html', 'utf8')]) {
      expect(page).toContain(`og:image:width" content="${width}"`)
      expect(page).toContain(`og:image:height" content="${height}"`)
    }
  })

  it('names the token and its picture', async () => {
    const { res } = await call(`token-page&address=${ADDRESS}`, { address: ADDRESS, symbol: 'WEN', name: 'Wen Moon' })
    expect(res.code).toBe(200)
    expect(res.body).toContain('<title>WEN · Wen Moon | PulseDEX</title>')
    expect(res.body).toContain(`content="https://www.pulsedex.net/api/token-card?address=${ADDRESS}"`)
  })

  it('keeps a hostile name as text', async () => {
    const address = `0x${'cd'.repeat(20)}`
    const { res } = await call(`token-page&address=${address}`, { address, symbol: '"><script>x</script>', name: "' onload='x" })
    expect(res.body).not.toContain('<script')
    expect(res.body).not.toContain("' onload")
  })

  it('falls back to the site for a token it does not know, and asks nobody about a bad address', async () => {
    const { res } = await call(`token-page&address=0x${'ef'.repeat(20)}`)
    expect(res.body).toContain('/link-preview.jpg')
    const bad = await call('token-page&address=../../x')
    expect(bad.fetched).not.toHaveBeenCalled()
    expect(bad.res.body).toContain('content="https://www.pulsedex.net/"')
  })
})

describe('the picture', () => {
  it('takes larger logos and GIFs to draw, but never to pass along', async () => {
    const serve = (type, size) => vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array(size), { headers: { 'content-type': type } })))
    for (const [type, size] of [['image/jpeg', 4_102_367], ['image/gif', 1000]]) {
      serve(type, size)
      expect((await fetchPicture('https://x.test/a', TO_DRAW)).bytes).toHaveLength(size)
      await expect(fetchPicture('https://x.test/a')).rejects.toThrow()
    }
    serve('image/png', TO_DRAW.most + 1)
    await expect(fetchPicture('https://x.test/a', TO_DRAW)).rejects.toThrow('too large')
    serve('image/svg+xml', 10)
    await expect(fetchPicture('https://x.test/a', TO_DRAW)).rejects.toThrow('No such picture')
  })

  it('sends the site picture when it cannot draw one, and does not keep that answer', async () => {
    const { res } = await call(`token-card&address=0x${'12'.repeat(20)}`)
    expect([res.code, res.headers.Location, res.headers['Cache-Control']]).toEqual([302, '/link-preview.jpg', 'no-store'])
    expect((await call('token-card&address=nope')).res.code).toBe(400)
  })

  it('leaves out what its one font cannot draw', () => {
    expect(drawableText('🚀 Wen Moon 火')).toBe('Wen Moon')
    expect(drawableText('Čau $1 – ок')).toBe('Čau $1 – ок')
    expect(drawableText('火')).toBe('')
  })

  it('shows the curve only while a token is on it', () => {
    const token = { symbol: 'A', name: 'A', volumeUsd: 5, bondingProgress: 78.81 }
    const labels = (card) => card.stats.map(([label]) => label)
    const card = (extra) => launchpadCard({ token: { ...token, ...extra }, holders: 3, seconds: 300, candles: [] })
    expect(labels(card({}))).toEqual(['Market cap', 'Total volume', 'Holders', 'Bonding curve'])
    expect(labels(card({ isLaunched: true }))).toEqual(['Market cap', 'Total volume', 'Holders'])
    expect(card({}).change24h).toBe(null)
  })
})
