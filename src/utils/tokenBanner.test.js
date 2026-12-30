import { describe, expect, it } from 'vitest'
import { tokenBanner } from './tokenBanner'

const TOKEN = '0x00000000000000000000000000000000000000Aa'
const ART = 'https://cdn.dexscreener.com/cms/images/abc?width=1500&height=500'
const pool = (header, address = TOKEN) => ({ baseToken: { address }, info: { header } })

describe('tokenBanner', () => {
  it('finds the banner whichever pool carries it, and however the address is cased', () => {
    expect(tokenBanner([{ baseToken: { address: TOKEN } }, pool(ART)], TOKEN.toLowerCase())).toBe(ART)
  })

  it('never borrows the banner of the token on the other side of a pool', () => {
    const other = '0x00000000000000000000000000000000000000bb'
    expect(tokenBanner([{ ...pool(ART, other), quoteToken: { address: TOKEN } }], TOKEN)).toBeNull()
  })

  it('is blank for a token without one', () => {
    expect(tokenBanner([], TOKEN)).toBeNull()
    expect(tokenBanner(undefined, TOKEN)).toBeNull()
    expect(tokenBanner([pool(null)], TOKEN)).toBeNull()
    expect(tokenBanner([pool(ART)], undefined)).toBeNull()
  })

  it('takes images from DexScreener over https only', () => {
    expect(tokenBanner([pool('javascript:alert(1)')], TOKEN)).toBeNull()
    expect(tokenBanner([pool('http://cdn.dexscreener.com/a')], TOKEN)).toBeNull()
    expect(tokenBanner([pool('https://dexscreener.com.example.net/a')], TOKEN)).toBeNull()
    expect(tokenBanner([pool('not a url')], TOKEN)).toBeNull()
  })
})
