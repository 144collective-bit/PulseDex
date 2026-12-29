import { ChevronLeft, ChevronRight } from 'lucide-react'
import { PANEL_KEYS } from '../utils/sidePanels'

/** What a closed side panel leaves at the edge of the screen: the way back. */
export default function SideTab({ side, label, onOpen }) {
  const Arrow = side === 'left' ? ChevronRight : ChevronLeft
  const key = Object.keys(PANEL_KEYS).find((k) => PANEL_KEYS[k] === side)
  const title = `Open the ${label.toLowerCase()} panel`
  return (
    <button
      type="button"
      className={`side-tab is-${side}`}
      data-opens={side}
      onClick={onOpen}
      title={`${title} ( ${key} )`}
      aria-label={title}
    >
      <Arrow size={15} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
