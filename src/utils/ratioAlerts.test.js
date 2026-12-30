import { describe, expect, it } from 'vitest'
import { createAlert, createRatioAlert, isHit, normalizeAlerts, ratioStep, sameRatioAlert, sameStudyAlert, setRepeat, settle } from './priceAlerts'

const at = (n) => `0x${n.toString(16).padStart(40, '0')}`
const make = (more) =>
  createRatioAlert({ pairAddress: at(9), a: { address: at(1), symbol: 'PLSX' }, b: { address: at(2), symbol: 'HEX' }, price: 100, now: 90, ...more })

describe('ratio alerts', () => {
  it('wait on the side they were set from', () => {
    expect(make().direction).toBe('up')
    expect(ratioStep(make(), 99.9)).toBeNull()
    expect(ratioStep(make(), 100)).toBe('hit')
    const down = make({ now: 110 })
    expect(ratioStep(down, 101)).toBeNull()
    expect(ratioStep(down, 100)).toBe('hit')
    expect(ratioStep(down, undefined)).toBeNull()
  })

  it('go off once unless asked for every time', () => {
    const once = settle(make(), 5, 7000)
    expect(once.hitAt).toBe(7000)
    expect(ratioStep(once, 200)).toBeNull()
  })

  it('go off again only after coming back past the level', () => {
    const rested = settle(make({ repeat: true }), 5, 7000)
    expect(rested).toMatchObject({ hitAt: null, armed: false, lastAt: 7 })
    expect(ratioStep(rested, 105)).toBeNull()
    // Hovering at the level is not coming back.
    expect(ratioStep(rested, 99.9)).toBeNull()
    expect(ratioStep(rested, 99.6)).toBe('arm')
    expect(ratioStep({ ...rested, armed: true }, 100)).toBe('hit')
  })

  it('wait for the next crossing when a finished one is set to repeat', () => {
    const again = setRepeat(settle(make(), 5, 7000), true)
    expect(again).toMatchObject({ repeat: true, hitAt: null, armed: false })
  })

  it('are kept through storage, and damaged ones are not', () => {
    const good = make({ repeat: true })
    expect(normalizeAlerts(JSON.parse(JSON.stringify([good])))).toEqual([good])
    const bad = [{ ...good, a: null }, { ...good, b: good.a }, { ...good, price: 'x' }, { ...good, pairAddress: `0x${'a'.repeat(64)}` }]
    expect(normalizeAlerts(bad)).toEqual([])
  })

  it('are never mistaken for the other kinds', () => {
    expect(isHit(make(), 1000)).toBe(false)
    expect(sameStudyAlert(make(), make())).toBe(false)
    expect(sameRatioAlert(make(), make())).toBe(true)
    expect(sameRatioAlert(make(), make({ price: 101 }))).toBe(false)
    expect(sameRatioAlert(make(), createAlert({ pairAddress: at(9), symbol: 'X', price: 100, now: 90 }))).toBe(false)
  })
})
