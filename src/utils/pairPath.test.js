import { describe, expect, it } from 'vitest'
import { pairPath, readPairPath } from './pairPath'

const PLSX = '0x1b45b9148791d3a104184Cd5DFE5CE57193a3ee9'

describe('pair links', () => {
  it('reads back what it writes, however the address is cased', () => {
    expect(pairPath(PLSX)).toBe(`/pair/${PLSX.toLowerCase()}`)
    expect(readPairPath(pairPath(PLSX))).toBe(PLSX.toLowerCase())
    expect(readPairPath(`/pair/${PLSX}/`)).toBe(PLSX.toLowerCase())
  })

  it('is nothing for anything else', () => {
    for (const path of ['/', '/pair/', '/pair/plsx', `/token/${PLSX}`, `/pair/${PLSX}/x`, undefined]) {
      expect(readPairPath(path)).toBe(null)
    }
    for (const address of [null, '', 'plsx', `${PLSX}:4`]) expect(pairPath(address)).toBe(null)
  })
})
