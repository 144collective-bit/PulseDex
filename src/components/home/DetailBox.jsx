import { useEffect, useLayoutEffect, useRef } from 'react'
import '../../styles/home-box.css'

const OPEN = { duration: 620, easing: 'cubic-bezier(0.2, 1.12, 0.32, 1)', fill: 'both' }
const SHUT = { duration: 400, easing: 'cubic-bezier(0.5, 0, 0.12, 1)', fill: 'both' }
const WHOLE = 'inset(0px 0px 0px 0px round 22px)'

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The card or tile on the board that a view belongs to. */
const cardFor = (view) => document.querySelector(`.home-page [data-box="${view}"]`)

/**
 * The panel as it looks lying exactly over `rect`.
 *
 * Scaled evenly to cover it and clipped to its shape, so nothing inside is
 * ever stretched on the way.
 */
function over(rect, panel) {
  const own = panel.getBoundingClientRect()
  const scale = Math.max(rect.width / own.width, rect.height / own.height)
  const right = Math.max(0, own.width - rect.width / scale)
  const bottom = Math.max(0, own.height - rect.height / scale)
  return {
    scale,
    frame: {
      transform: `translate(${rect.left - own.left}px, ${rect.top - own.top}px) scale(${scale})`,
      clipPath: `inset(0px ${right}px ${bottom}px 0px round ${16 / scale}px)`,
    },
  }
}

/**
 * A box that grows out of the card that was pressed, and goes back into it.
 *
 * @param {string} view       Whose box this is; also the card's `data-box`.
 *                            Changing it while open turns one into the other.
 * @param {object} [tone]     Whose colours it wears, as `--tone` and `--tones`.
 * @param {boolean} closing   Play the way back, then call onClosed.
 * @param {() => void} onDismiss  Escape, or a press outside.
 */
export default function DetailBox({ view, label, tone, closing, onDismiss, onClosed, children }) {
  const dialog = useRef(null)
  const panel = useRef(null)
  const ghost = useRef(null)
  const running = useRef([])
  const last = useRef({ view: null, rect: null })

  useLayoutEffect(() => {
    if (!dialog.current.open) dialog.current.showModal()
    const card = cardFor(view)
    const box = panel.current
    const rider = ghost.current
    const swapped = last.current.view && last.current.view !== view ? last.current.rect : null
    const rect = swapped || card?.getBoundingClientRect()
    last.current = { view, rect: box.getBoundingClientRect() }
    box.querySelector('.hb-scroll').scrollTop = 0

    if (isStill() || !rect) {
      running.current = [box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 })]
    } else {
      const { scale, frame } = over(rect, box)
      const grow = box.animate([frame, { transform: 'translate(0px, 0px) scale(1)', clipPath: WHOLE }], OPEN)
      running.current = [grow]
      if (!swapped) {
        // A copy of the card rides on the panel and fades, so the card itself
        // seems to become the box.
        const copy = card.cloneNode(true)
        copy.style.cssText = `width:${rect.width}px;height:${rect.height}px;transform:scale(${1 / scale})`
        rider.replaceChildren(copy)
        running.current.push(rider.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 190, easing: 'ease-out', fill: 'both' }))
      }
      // Clipping would also cut off the light round the edge, so it is dropped.
      grow.finished.then(() => grow.cancel(), () => {})
    }
    if (card) card.style.visibility = 'hidden'

    return () => {
      running.current.forEach((a) => a.cancel())
      running.current = []
      rider.replaceChildren()
      if (card) card.style.visibility = ''
    }
  }, [view])

  const closed = useRef(onClosed)
  useEffect(() => { closed.current = onClosed })

  useLayoutEffect(() => {
    if (!closing) return undefined
    const box = panel.current
    const card = cardFor(view)
    // Wherever it had got to, if it is closed while still opening.
    const { transform, clipPath } = getComputedStyle(box)
    running.current.forEach((a) => a.cancel())
    // A box that was turned into another may belong to a card out of sight.
    card?.scrollIntoView({ block: 'nearest' })

    let back
    if (isStill() || !card) {
      back = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'both' })
      running.current = [back]
    } else {
      const rect = card.getBoundingClientRect()
      const { scale, frame } = over(rect, box)
      const copy = card.cloneNode(true)
      copy.style.cssText = `width:${rect.width}px;height:${rect.height}px;transform:scale(${1 / scale})`
      ghost.current.replaceChildren(copy)
      const now = { transform: transform === 'none' ? 'translate(0px, 0px) scale(1)' : transform, clipPath: clipPath === 'none' ? WHOLE : clipPath }
      back = box.animate([now, frame], SHUT)
      running.current = [back, ghost.current.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: SHUT.duration * 0.9, fill: 'both' })]
    }
    let current = true
    back.finished.then(() => {
      if (!current) return
      // Seen again first: a hidden card cannot be given the focus back.
      if (card) card.style.visibility = ''
      dialog.current.close()
      card?.querySelector('.card-hit')?.focus({ preventScroll: true })
      closed.current()
    }, () => {})
    return () => { current = false }
    // Only the start of closing matters; the view cannot change after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing])

  return (
    <dialog
      ref={dialog}
      className={`hb ${closing ? 'is-closing' : ''}`}
      aria-label={label}
      onCancel={(e) => {
        if (e.target !== dialog.current) return
        e.preventDefault()
        onDismiss()
      }}
      // A browser may close it outright on a second Escape.
      onClose={(e) => e.target === dialog.current && closed.current()}
      onClick={(e) => e.target === dialog.current && onDismiss()}
    >
      <div ref={panel} className="hb-panel" style={tone || undefined}>
        <div className="hb-scroll">
          <div className="hb-content" key={view}>{children}</div>
        </div>
        <span className="hb-edge" key={`${view} edge`} aria-hidden="true" />
        <div ref={ghost} className="hb-ghost" aria-hidden="true" inert />
      </div>
    </dialog>
  )
}
