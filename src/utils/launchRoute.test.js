import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'

const A = '0x' + 'a'.repeat(40)
const B = '0x' + 'b'.repeat(40)
const COIN = '0x' + 'c'.repeat(40)
const TX = '0x' + '1'.repeat(64)

const world = vi.hoisted(() => ({ session: null, tables: {}, inserted: [], broken: false, coin: null, features: { launchpad: true }, stored: [], cleared: [] }))
vi.mock('../../api/_lib/session.js', () => ({ SESSION_COOKIE: 's', getCookie: () => 's', readSession: async () => world.session && { sub: world.session } }))
vi.mock('../../api/_lib/avatars.js', () => ({
  storeImage: async (_, o) => { world.stored.push(o); return 'https://pictures.example/x.jpg' },
  clearImages: async (_, o) => { world.cleared.push(o.address) },
}))
vi.mock('../config/features.js', () => ({ FEATURES: world.features }))
vi.mock('viem', async (real) => ({ ...(await real()), createPublicClient: () => ({ getTransactionReceipt: async () => ({}) }) }))
vi.mock('./launchRules.js', async (real) => ({ ...(await real()), launchIn: () => world.coin }))
vi.mock('../../api/_lib/supabase.js', () => ({
  serviceClient: () => ({
    from(table) {
      const filters = []
      const answer = () => world.broken ? { data: null, error: { message: 'down' } }
        : { data: (world.tables[table] || []).filter((r) => filters.every(([k, v]) => r[k] === v)), error: null }
      const q = {
        select: () => q, order: () => q, gte: () => q, limit: () => q,
        eq: (k, v) => { filters.push([k, v]); return q },
        insert: async (row) => { world.inserted.push(row); return { error: null } },
        upsert: async (row) => { world.inserted.push({ table, ...row }); return { error: null } },
        then: (ok, no) => Promise.resolve(answer()).then(ok, no),
      }
      return q
    },
  }),
}))
const { default: handler } = await import('../../api/_routes/launches.js')

const jpeg = (w = 256, h = 256) => `data:image/jpeg;base64,${createCanvas(w, h).toBuffer('image/jpeg').toString('base64')}`
const PICTURE = jpeg()
let ip = 0
async function call(method, body, { headers = {}, url = '/api/launches' } = {}) {
  const out = { headers: {} }
  const res = { setHeader: (k, v) => { out.headers[k] = v }, status: (s) => { out.status = s; return res }, json: (b) => { out.body = b; return res } }
  await handler({ method, url, body, headers: { host: 'pulsedex.net', origin: 'https://pulsedex.net', 'x-forwarded-for': `1.1.1.${ip++}`, ...headers } }, res)
  return out
}
const draft = { name: 'Moon Frog', symbol: 'FROG', image: PICTURE }

beforeEach(() => {
  Object.assign(world, { session: A, tables: {}, inserted: [], broken: false, stored: [], cleared: [], coin: { address: COIN, creator: A, name: 'Moon Frog', symbol: 'FROG', at: Date.now() / 1000 } })
  world.features.launchpad = true
  vi.stubEnv('ADMIN_ADDRESSES', B)
})

describe('/api/launches', () => {
  it('checks, then saves what the chain says rather than what was sent', async () => {
    expect((await call('POST', draft)).status).toBe(200)
    expect(world.inserted).toEqual([])
    const saved = await call('POST', { ...draft, tx: TX, name: 'HEX', symbol: 'HEX', address: B, creator: B, image_url: 'javascript:1' })
    expect(saved).toMatchObject({ status: 200, body: { address: COIN } })
    expect(world.inserted[0]).toMatchObject({ address: COIN, creator: A, name: 'Moon Frog', symbol: 'FROG', image_url: 'https://pictures.example/x.jpg' })
  })
  it('refuses strangers, other sites and other people’s coins', async () => {
    expect((await call('POST', draft, { headers: { origin: 'https://evil.example' } })).status).toBe(403)
    world.coin.creator = B
    expect((await call('POST', { ...draft, tx: TX })).status).toBe(403)
    world.session = null
    expect((await call('POST', draft)).status).toBe(401)
    expect(world.stored).toEqual([])
  })
  it('refuses a coin with a posing name even if it was launched elsewhere', async () => {
    world.coin.name = 'PulseX'
    expect((await call('POST', { ...draft, tx: TX })).status).toBe(400)
  })
  it('refuses anything that is not a picture our page makes', async () => {
    const png = `data:image/png;base64,${createCanvas(256, 256).toBuffer('image/png').toString('base64')}`
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}`
    const html = `data:image/jpeg;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`
    const stub = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64')}`
    for (const image of [png, svg, html, stub, jpeg(4000, 4000), 'https://evil.example/x.jpg', undefined, 5]) expect((await call('POST', { ...draft, image })).status).toBe(400)
  })
  it('will not change a coin once saved, describe an old one, or bring back a hidden one', async () => {
    world.tables.launches = [{ address: COIN, creator: B }]
    expect((await call('POST', { ...draft, tx: TX })).status).toBe(200)
    world.tables = { hidden_tokens: [{ address: COIN }] }
    expect((await call('POST', { ...draft, tx: TX })).status).toBe(403)
    world.tables = {}
    world.coin.at -= 90_000
    expect((await call('POST', { ...draft, tx: TX })).status).toBe(400)
    for (const tx of ['0x1', 5, null, {}]) expect((await call('POST', { ...draft, tx })).status).toBe(400)
    expect(world.inserted).toEqual([])
  })
  it('stops blocked wallets and the sixth launch in a day', async () => {
    world.tables = { blocked: [{ address: A }] }
    expect((await call('POST', draft)).status).toBe(403)
    world.tables = { launches: Array.from({ length: 5 }, (_, i) => ({ address: `${i}`, creator: A })) }
    expect((await call('POST', draft)).status).toBe(403)
  })
  it('stays shut to everyone but moderators while the feature is off', async () => {
    world.features.launchpad = false
    expect((await call('POST', draft)).status).toBe(403)
    world.session = B
    expect((await call('POST', draft)).status).toBe(200)
  })
  it('lets only a moderator hide a coin, and takes its picture down', async () => {
    const url = `/api/launches?address=${COIN}`
    expect((await call('DELETE', undefined, { url })).status).toBe(403)
    world.session = B
    expect((await call('DELETE', undefined, { url: '/api/launches?address=../x' })).status).toBe(400)
    expect((await call('DELETE', undefined, { url })).status).toBe(200)
    expect(world.cleared).toEqual([COIN])
  })
  it('lists without hidden coins, and refuses to guess when the database is down', async () => {
    world.tables = { launches: [{ address: COIN }, { address: A }], hidden_tokens: [{ address: COIN }] }
    const { body } = await call('GET')
    expect(body.hidden).toEqual([COIN])
    expect(body.launches.map((l) => l.address)).toEqual([A])
    world.broken = true
    expect((await call('POST', draft)).status).toBe(503)
    const down = await call('GET')
    expect(down.status).toBe(503)
    expect(down.headers['Cache-Control']).toBe('no-store')
  })
  it('limits how often one address may write', async () => {
    const headers = { 'x-forwarded-for': '9.9.9.9' }
    for (let i = 0; i < 20; i++) await call('POST', {}, { headers })
    expect((await call('POST', draft, { headers })).status).toBe(429)
  })
})
