import { beforeEach, expect, test, vi } from 'vitest'

const feed = vi.hoisted(() => ({ get: null }))
vi.mock('../../api/_lib/liberty.js', () => ({ getLibertyCoins: () => feed.get() }))
const { default: handler } = await import('../../api/_routes/liberty-coins.js')

const ask = async (method = 'GET') => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
  await handler({ method, headers: {}, url: '/api/liberty-coins' }, res)
  return res
}
beforeEach(() => { feed.get = vi.fn(async () => [{ symbol: 'A' }]) })

test('answers with the coins, cached, reading once for visitors who ask together', async () => {
  const [a] = await Promise.all([ask(), ask()])
  expect(a.code).toBe(200)
  expect(a.body.coins).toHaveLength(1)
  expect(a.headers['Cache-Control']).toMatch(/s-maxage=60/)
  expect(feed.get).toHaveBeenCalledTimes(1)
})
test('a failed read is never cached, and the next one tries again', async () => {
  feed.get = vi.fn(async () => { throw new Error('x') })
  const res = await ask()
  expect(res.code).toBe(502)
  expect(res.headers['Cache-Control']).toBe('no-store')
  await ask()
  expect(feed.get).toHaveBeenCalledTimes(2)
})
test('only reads are allowed', async () => expect((await ask('POST')).code).toBe(405))
