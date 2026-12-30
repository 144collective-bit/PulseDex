import { describe, expect, it } from 'vitest'
import { tokenLinks } from './tokenLinks'

const TOKEN = '0x00000000000000000000000000000000000000aa'
const pool = (info, address = TOKEN) => ({ baseToken: { address }, info })
const brief = (links) => links.map((l) => [l.kind, l.label])

describe('tokenLinks', () => {
  it('joins what the launchpad and DexScreener each know, once each', () => {
    const token = { address: TOKEN, website: 'https://freerh.com/', twitter: 'https://x.com/FreeRHpls' }
    const links = tokenLinks(token, [pool({
      websites: [{ label: 'Website', url: 'https://FreeRH.com' }, { label: 'Docs', url: 'https://docs.freerh.com/a' }],
      socials: [{ type: 'twitter', url: 'https://twitter.com/freerhpls/' }, { type: 'telegram', url: 'https://t.me/FREERH369' }],
    })])
    expect(brief(links)).toEqual([['website', 'Website'], ['website', 'Docs'], ['x', 'X'], ['telegram', 'Telegram']])
  })

  it('goes by where a link leads, not by what it claims to be', () => {
    const links = tokenLinks({ address: TOKEN }, [pool({ socials: [{ type: 'telegram', url: 'https://t.me.example.com/a' }] })])
    expect(brief(links)).toEqual([['website', 't.me.example.com']])
  })

  it('names the account when there are two on one platform', () => {
    const links = tokenLinks({ address: TOKEN, twitter: 'https://x.com/dev' }, [pool({ socials: [{ url: 'https://x.com/token' }] })])
    expect(brief(links)).toEqual([['x', '@dev'], ['x', '@token']])
  })

  it('drops links that go nowhere or are not web pages', () => {
    const links = tokenLinks(
      { address: TOKEN, website: 'javascript:alert(1)', telegram: 'https://t.me/' },
      [pool({ socials: [{ url: 'nope' }, {}], websites: [null] })]
    )
    expect(links).toEqual([])
    expect(tokenLinks(null, undefined)).toEqual([])
  })

  it('ignores the links of the token on the other side of a pool', () => {
    expect(tokenLinks({ address: TOKEN }, [pool({ websites: [{ url: 'https://a.com' }] }, '0xbb')])).toEqual([])
  })
})
