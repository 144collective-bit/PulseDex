import { describe, expect, it } from 'vitest'
import { PANELS_OPEN, isFocused, readPanels, toggleFocus, togglePanel } from './sidePanels'

describe('side panels', () => {
  it('close one at a time', () => {
    const left = togglePanel(PANELS_OPEN, 'left')
    expect(left).toMatchObject({ left: true, right: false })
    expect(isFocused(left)).toBe(false)
    expect(isFocused(togglePanel(left, 'right'))).toBe(true)
    expect(togglePanel(left, 'left')).toEqual(PANELS_OPEN)
  })

  it('come back from focus as they were', () => {
    const left = togglePanel(PANELS_OPEN, 'left')
    expect(toggleFocus(toggleFocus(left))).toEqual(left)
    expect(toggleFocus(toggleFocus(PANELS_OPEN))).toEqual(PANELS_OPEN)
  })

  it('both open when each was closed by hand', () => {
    const both = togglePanel(togglePanel(PANELS_OPEN, 'left'), 'right')
    expect(toggleFocus(both)).toEqual(PANELS_OPEN)
  })

  it('survive storage, and open when it makes no sense', () => {
    const focused = toggleFocus(togglePanel(PANELS_OPEN, 'right'))
    expect(readPanels(JSON.stringify(focused))).toEqual(focused)
    for (const bad of [null, '', '{', '7', 'null', '{"left":"yes"}', '[]']) expect(readPanels(bad)).toEqual(PANELS_OPEN)
    // A memory that would leave focus stuck on is dropped.
    expect(readPanels('{"left":true,"right":true,"before":{"left":true,"right":true}}').before).toBeNull()
  })
})
