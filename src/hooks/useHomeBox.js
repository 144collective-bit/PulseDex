import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Which Home box is open, with Back closing it.
 *
 * Opening adds a history entry, and every way of closing goes back over it, so
 * there is one road out and no dead entry is left behind.
 */
export function useHomeBox() {
  const [view, setView] = useState(null)
  const [closing, setClosing] = useState(false)
  const after = useRef(null)
  const isOpen = useRef(false)

  useEffect(() => {
    const onPop = () => { if (isOpen.current && !window.history.state?.homeBox) setClosing(true) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const open = useCallback((next) => {
    if (isOpen.current) return
    isOpen.current = true
    window.history.pushState({ ...window.history.state, homeBox: true }, '')
    setView(next)
  }, [])

  /** @param {() => void} [then]  Run once the box has gone. */
  const dismiss = useCallback((then) => {
    if (typeof then === 'function') after.current = then
    if (window.history.state?.homeBox) window.history.back()
    else setClosing(true)
  }, [])

  const closed = useCallback(() => {
    if (!isOpen.current) return
    isOpen.current = false
    // Shut by the browser itself, without going back first.
    if (window.history.state?.homeBox) window.history.back()
    setView(null)
    setClosing(false)
    after.current?.()
    after.current = null
  }, [])

  return { view, closing, open, change: setView, dismiss, closed }
}
