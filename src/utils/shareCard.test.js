import { describe, expect, it, vi } from 'vitest'
import art from '../../api/_routes/art.js'
import { axisDate, cardCandles, chartPrice, drawableUrl, fileName, intervalName, postUrl, shareText } from './shareCard'

const bar = (time, close = 1) => ({ time, open: 1, high: 2, low: 0.5, close })
const ID = 'eaIYazqJ9R3UMyMN'

describe('share card', () => {
  it('sends DexScreener artwork through our own origin, and nothing else', () => {
    const upload = `https://cdn.dexscreener.com/cms/images/${ID}`
    expect(drawableUrl(`${upload}?width=1500`, 'banner')).toBe(`/api/art?id=${ID}&size=banner`)
    expect(drawableUrl('https://ipfs.io/ipfs/abc', 'logo')).toBe('https://ipfs.io/ipfs/abc')
    expect(drawableUrl(`https://evil.io/${upload}`, 'logo')).toMatch(/^https:\/\/evil/)
    expect(drawableUrl(null, 'logo')).toBe(null)
  })

  it('keeps the newest candles and drops broken ones', () => {
    const many = Array.from({ length: 90 }, (_, i) => bar(i + 1))
    expect(cardCandles(many)).toHaveLength(64)
    expect(cardCandles(many).at(-1).time).toBe(90)
    expect(cardCandles([bar(1), bar(2, NaN), bar(3, 0)])).toHaveLength(1)
    expect(cardCandles(undefined)).toEqual([])
  })

  it('names things plainly', () => {
    expect([60, 900, 3600, 14400, 86400].map(intervalName))
      .toEqual(['1 minute chart', '15 minute chart', '1 hour chart', '4 hour chart', '1 day chart'])
    expect(chartPrice(0.7318, 'PLS')).toBe('0.7318')
    expect(chartPrice(0.7318, 'USD')).toBe('$0.7318')
    expect(axisDate(0, [bar(0), bar(3600)])).toBe('00:00')
    expect(axisDate(0, [bar(0), bar(900_000)])).toBe('1 Jan')
    expect(fileName('$WEN MOON!')).toBe('pulsedex-wen-moon.png')
    expect(fileName('火')).toBe('pulsedex-token.png')
  })

  it('writes a post without inventing a move', () => {
    expect(shareText({ symbol: 'A', priceUsd: 1, change24h: null })).not.toContain('24h')
    expect(shareText({ symbol: 'A', priceUsd: 1, change24h: 4 })).toContain('(+4.0% in 24h)')
    expect(new URL(postUrl.x('a & b', 'https://p.net/?q=1')).searchParams.get('text')).toBe('a & b')
  })
})

describe('/api/art', () => {
  const picture = (type, size = 4) => ({
    ok: true,
    headers: new Headers({ 'content-type': type }),
    arrayBuffer: async () => new ArrayBuffer(size),
  })

  async function call(query, reply = picture('image/png')) {
    const fetched = vi.fn(async () => reply)
    vi.stubGlobal('fetch', fetched)
    const res = { headers: {} }
    res.setHeader = (name, value) => { res.headers[name] = value }
    res.status = (code) => { res.code = code; return res }
    res.json = () => res
    res.end = () => res
    await art({ method: 'GET', headers: {}, url: `/api/router?path=art&${query}` }, res)
    return { res, fetched }
  }

  it('passes a picture along', async () => {
    const { res, fetched } = await call(`id=${ID}&size=banner`, picture('image/jpeg'))
    expect(res.code).toBe(200)
    expect(res.headers['Content-Type']).toBe('image/jpeg')
    expect(fetched.mock.calls[0][0].startsWith(`https://cdn.dexscreener.com/cms/images/${ID}?`)).toBe(true)
  })

  it('has a logo large enough to fill a card', async () => {
    const { res, fetched } = await call(`id=${ID}&size=large`)
    expect(res.code).toBe(200)
    expect(fetched.mock.calls[0][0]).toContain('width=800')
  })

  it('goes nowhere it is told to', async () => {
    const asked = ['id=../../secret&size=logo', 'id=https://evil.io&size=logo', `id=${ID}&size=huge`, `id=${ID}&size=constructor`, '']
    for (const query of asked) {
      const { res, fetched } = await call(query)
      expect(res.code).toBe(400)
      expect(fetched).not.toHaveBeenCalled()
    }
  })

  it('refuses what is not a plain picture', async () => {
    for (const reply of [picture('image/svg+xml'), picture('text/html'), picture('image/png', 5_000_000)]) {
      const { res } = await call(`id=${ID}&size=logo`, reply)
      expect(res.code).toBe(502)
      expect(res.headers['Cache-Control']).toBe('no-store')
    }
  })
})
