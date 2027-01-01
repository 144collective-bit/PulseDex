import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serviceClient } from '../../api/_lib/supabase.js'

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const late = () => reply(401, { code: 'PGRST303', message: 'JWT issued at future' })

describe('the database client', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv('VITE_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'key')
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  const insert = async (...replies) => {
    const sent = vi.fn(async () => replies.shift())
    vi.stubGlobal('fetch', sent)
    const asked = serviceClient().from('launches').insert({ a: 1 }).then((r) => r)
    await vi.runAllTimersAsync()
    return { sent, result: await asked }
  }

  it('asks again, with the same body, when the first answer misread the time', async () => {
    const { sent, result } = await insert(late(), new Response(null, { status: 201 }))
    expect(result.error).toBeNull()
    expect(sent).toHaveBeenCalledTimes(2)
    expect(sent.mock.calls[1]).toEqual(sent.mock.calls[0])
  })
  it('gives up after one more try', async () => {
    const { sent, result } = await insert(late(), late())
    expect(sent).toHaveBeenCalledTimes(2)
    expect(result.error.message).toMatch(/issued at future/)
  })
  it('never repeats a request refused for any other reason', async () => {
    for (const other of [reply(401, { code: 'PGRST301', message: 'bad key' }), reply(409, { code: '23505', message: 'duplicate' })]) {
      expect((await insert(other)).sent).toHaveBeenCalledTimes(1)
    }
  })
})
