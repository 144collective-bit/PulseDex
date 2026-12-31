import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'

const kept = new Map()
beforeEach(() => {
  kept.clear()
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) })
})
afterEach(() => vi.unstubAllGlobals())

/** The setter, as a component would be handed it. */
async function setter() {
  const { useHomeStyle } = await import('./useHomeStyle')
  let result
  renderToString(createElement(() => { result = useHomeStyle(); return null }))
  return result
}

describe('useHomeStyle', () => {
  it('starts on Classic and keeps what is chosen', async () => {
    const [glow, set] = await setter()
    expect(glow).toBe(false)
    set(true)
    expect(kept.get('pulsedex_home_style')).toBe('glow')
    set(false)
    expect(kept.get('pulsedex_home_style')).toBe('classic')
  })

  it('works with storage blocked', async () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
    const [glow, set] = await setter()
    expect(glow).toBe(false)
    expect(() => set(true)).not.toThrow()
  })
})
