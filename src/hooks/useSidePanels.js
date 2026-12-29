import { useCallback, useEffect, useState } from 'react'
import { useMediaQuery } from './useMediaQuery'
import { PANEL_KEYS, PANELS_OPEN, isFocused, readPanels, toggleFocus, togglePanel } from '../utils/sidePanels'

const KEY = 'pulsedex_side_panels'

function load() {
  try {
    return readPanels(localStorage.getItem(KEY))
  } catch {
    return PANELS_OPEN
  }
}

/**
 * The screener's side panels: what is closed, and how to change it.
 *
 * Only where there are sides. Below the stacking breakpoint each panel is a
 * tab of its own, and one closed on a desktop must not leave that tab empty.
 */
export function useSidePanels(active) {
  const [state, setState] = useState(load)
  const hasSides = useMediaQuery('(min-width: 1025px)')

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      // Storage unavailable: it holds for this visit.
    }
  }, [state])

  const toggle = useCallback((side) => {
    setState((s) => (side === 'both' ? toggleFocus(s) : togglePanel(s, side)))
  }, [])

  useEffect(() => {
    if (!active || !hasSides) return undefined
    const onKeyDown = (e) => {
      const side = PANEL_KEYS[e.key]
      // AltGr is how some keyboards type a bracket, and reads as Ctrl+Alt.
      const command = (e.metaKey || e.ctrlKey || e.altKey) && !e.getModifierState('AltGraph')
      if (!side || e.repeat || command) return
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      // With the chart over everything, the panels are out of sight either way.
      if (document.querySelector('.fullscreen-chart')) return
      e.preventDefault()
      toggle(side)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active, hasSides, toggle])

  return {
    hasSides,
    leftClosed: hasSides && state.left,
    rightClosed: hasSides && state.right,
    focused: hasSides && isFocused(state),
    toggle,
  }
}
