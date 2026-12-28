import { existsSync, readFileSync } from 'node:fs'
import { getAddress } from 'viem'
import { describe, it, expect } from 'vitest'
import { curatedLogo, logoCandidates, TOKEN_LOGO_MAP } from './tokenLogos'
import { KNOWN_PULSE_TOKENS } from '../config/pulsechain'
import { CURATED_TOKENS } from '../config/dex'
import { CORE_ASSETS } from '../config/coreAssets'

/*
 * A logo is most of what someone reads before choosing a token from a list, so
 * the wrong one is a wrong trade. Each block below is a fault this app shipped.
 */

const UNKNOWN = '0x1111111111111111111111111111111111111111'

describe('the token list', () => {
  it('gives every token its own contract', () => {
    // PLSD was listed at PLSX's address, so buying it bought PLSX.
    const addresses = KNOWN_PULSE_TOKENS.map((t) => t.address.toLowerCase())
    expect(new Set(addresses).size).toBe(addresses.length)
  })

  it('writes every address with a valid checksum', () => {
    for (const t of KNOWN_PULSE_TOKENS) {
      expect(t.address).toBe(getAddress(t.address.toLowerCase()))
    }
  })

  it('has bundled artwork for everything it offers', () => {
    for (const t of [...CURATED_TOKENS, ...CORE_ASSETS]) {
      // Through the resolver, since native PLS has a sentinel for an address.
      expect(logoCandidates(t)[0], t.symbol).toMatch(/^\/tokens\//)
    }
  })

  it('gives different tokens different pictures', () => {
    const logos = KNOWN_PULSE_TOKENS.map((t) => curatedLogo(t.address))
    expect(new Set(logos).size).toBe(logos.length)
  })
})

describe('bundled artwork', () => {
  it('is a real image for every entry', () => {
    // Several of these files were empty, or held a saved 404 response.
    for (const path of Object.values(TOKEN_LOGO_MAP)) {
      const file = `public${path}`
      expect(existsSync(file), file).toBe(true)
      const bytes = readFileSync(file)
      expect(bytes.subarray(1, 4).toString(), file).toBe('PNG')
      expect(bytes.length, file).toBeGreaterThan(1000)
    }
  })

  it('is keyed by well-formed, lower-case addresses', () => {
    for (const key of Object.keys(TOKEN_LOGO_MAP)) {
      expect(key).toMatch(/^0x[0-9a-f]{40}$/)
    }
  })

  it('tells bridged coins from their PulseChain copies', () => {
    const pairs = [
      ['0xefd766ccb38eaf1dfd701853bfce31359239f305', '0x6b175474e89094c44da98b954eedeac495271d0f'],
      ['0x15d38573d2feeb82e7ad5187ab8c1d52810b1f07', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'],
      ['0x57fde0a71132198bbec939b98976993d8d89d225', '0x2b591e99afe9f32eaa6214f7b7629768c40eeb39'],
    ]
    for (const [bridged, copy] of pairs) {
      expect(curatedLogo(bridged)).not.toBe(curatedLogo(copy))
    }
  })
})

describe('logoCandidates', () => {
  it('puts our artwork ahead of the market image', () => {
    // ATROPA's market image loads and is blank, so nothing after it is tried.
    const [first] = logoCandidates({
      address: '0xcc78a0acdf847a2c1714d2a925bb4477df5d48a6',
      customUrl: 'https://cdn.example/blank.png',
    })
    expect(first).toBe('/tokens/atropa.png')
  })

  it('never lends a known logo to an unknown contract using its symbol', () => {
    const urls = logoCandidates({ symbol: 'HEX', address: UNKNOWN })
    expect(urls).not.toContain('/tokens/hex.png')
    expect(urls.every((u) => u.toLowerCase().includes(UNKNOWN))).toBe(true)
  })

  it('uses the symbol when there is no address to go by', () => {
    expect(logoCandidates({ symbol: 'pls' })).toEqual(['/tokens/pls.png'])
    expect(logoCandidates({ symbol: 'NOPE' })).toEqual([])
  })

  it('asks for the Ethereum artwork by checksummed address', () => {
    const address = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
    expect(logoCandidates({ address }).at(-1)).toContain(getAddress(address))
  })

  it('ignores a custom value that is not an image address', () => {
    for (const customUrl of ['javascript:alert(1)', '//evil.example/x.png', 42, '']) {
      expect(logoCandidates({ symbol: 'NOPE', customUrl })).toEqual([])
    }
  })
})
