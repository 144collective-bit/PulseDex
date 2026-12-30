import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addressOf, isTrusted, trust } from './outbound'

describe('addressOf', () => {
  it('splits where a link really goes from the rest of it', () => {
    expect(addressOf('https://www.hexguy.dev/')).toEqual({ host: 'hexguy.dev', rest: '' })
    expect(addressOf('https://t.me/justahexguy/')).toEqual({ host: 't.me', rest: '/justahexguy' })
    expect(addressOf('https://x.io/a?ref=1#b')).toEqual({ host: 'x.io', rest: '/a?ref=1#b' })
  })

  it('is not fooled by an address dressed up as another', () => {
    expect(addressOf('https://pulsex.com@drain.io/').host).toBe('drain.io')
    // A Cyrillic "a" is shown in its raw form, not as the letter it imitates.
    expect(addressOf('https://pulsech\u0430in.com').host).toMatch(/^xn--/)
  })
})

describe('trusted links', () => {
  beforeEach(() => {
    const kept = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => kept.set(k, v),
    })
    return () => vi.unstubAllGlobals()
  })

  it('remembers one link, not everything on the same platform', () => {
    expect(isTrusted('https://t.me/one')).toBe(false)
    trust('https://t.me/one')
    expect(isTrusted('https://t.me/one/')).toBe(true)
    expect(isTrusted('https://t.me/two')).toBe(false)
  })

  it('keeps warning when storage is damaged or blocked', () => {
    localStorage.setItem('pulsedex_trusted_links', '{"not":"a list"}')
    expect(isTrusted('https://a.io')).toBe(false)
    vi.stubGlobal('localStorage', { getItem() { throw new Error() }, setItem() { throw new Error() } })
    expect(() => trust('https://a.io')).not.toThrow()
    expect(isTrusted('https://a.io')).toBe(false)
  })
})
