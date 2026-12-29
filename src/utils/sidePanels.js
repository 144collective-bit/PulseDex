/**
 * Which of the screener's side panels are closed.
 *
 * `before` is what focusing the chart put away, so that leaving focus brings
 * back what was there rather than everything. Moving a panel by hand is a new
 * arrangement, and forgets it.
 */
export const PANELS_OPEN = { left: false, right: false, before: null }

export const isFocused = ({ left, right }) => left && right

export const togglePanel = (state, side) => ({ ...state, [side]: !state[side], before: null })

export function toggleFocus(state) {
  if (!isFocused(state)) return { left: true, right: true, before: { left: state.left, right: state.right } }
  return { ...PANELS_OPEN, ...state.before, before: null }
}

/** Whatever was stored, as something safe to use. */
export function readPanels(raw) {
  let saved = null
  try {
    saved = JSON.parse(raw)
  } catch {
    // Not ours, or cut short: start with everything open.
  }
  const sides = (s) => ({ left: s?.left === true, right: s?.right === true })
  const now = sides(saved)
  const before = sides(saved?.before)
  return { ...now, before: saved?.before && isFocused(now) && !isFocused(before) ? before : null }
}

/** The key that moves each panel; the last moves both. */
export const PANEL_KEYS = { '[': 'left', ']': 'right', '\\': 'both' }
