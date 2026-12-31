import { useSyncExternalStore } from 'react'

/*
 * A little past the height the header gives up (61-85px on a desktop), so the
 * content has already moved up under it by the time it shrinks and no empty
 * band opens beneath it. The gap between the two keeps a resting scroll
 * position from flipping it back and forth.
 */
export const SLIM_ABOVE = 96
export const FULL_BELOW = 84

/** Whether the header should be slim at scroll position `y`. */
export function nextSlim(slim, y) {
  return slim ? y > FULL_BELOW : y > SLIM_ABOVE
}

let slim = false

function subscribe(onChange) {
  window.addEventListener('scroll', onChange, { passive: true })
  return () => window.removeEventListener('scroll', onChange)
}

function getSnapshot() {
  slim = nextSlim(slim, window.scrollY)
  return slim
}

/** What the slim header covers at the top of the window, in pixels. */
export function slimHeaderHeight() {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-slim-h')) || 0
}

/** True once the page is scrolled, false again back at the top. */
export function useSlimHeader() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

export default useSlimHeader
