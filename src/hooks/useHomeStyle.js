import { useCallback, useSyncExternalStore } from 'react'

const KEY = 'pulsedex_home_style'
const listeners = new Set()

function read() {
  try {
    return localStorage.getItem(KEY) === 'glow'
  } catch {
    return false
  }
}

let glow = read()

function show(next) {
  glow = next
  listeners.forEach((tell) => tell())
}

function subscribe(tell) {
  listeners.add(tell)
  return () => listeners.delete(tell)
}

// Changed in another tab, or all storage cleared there.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => (e.key === KEY || e.key === null) && show(read()))
}

/**
 * Whether Home wears the Glow style. Classic is what everyone starts with.
 *
 * Kept for the device rather than in the profile's preferences: those are
 * stored per wallet, and this has a switch for people who are not signed in.
 *
 * @returns {[boolean, (on: boolean) => void]}
 */
export function useHomeStyle() {
  const on = useSyncExternalStore(subscribe, () => glow, () => false)
  const set = useCallback((next) => {
    try {
      localStorage.setItem(KEY, next ? 'glow' : 'classic')
    } catch {
      // Storage unavailable: it holds for this visit.
    }
    show(next)
  }, [])
  return [on, set]
}
