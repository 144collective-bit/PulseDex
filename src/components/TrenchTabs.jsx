import { useEffect, useRef, useState } from 'react'
import { slimHeaderHeight } from '../hooks/useSlimHeader'
import { formatUnseen } from '../utils/unseen'

/**
 * The phone's way around the board: one panel at a time, picked from here.
 *
 * A phone is about 370px of usable width, and a token row needs most of that
 * to show a name, a price and a curve without cutting any of them. So below
 * 900px the board stops laying its five panels out together and shows the one
 * chosen here at full width. Swiping the board sideways moves along the same
 * list - see the handlers in TrenchesView.
 *
 * Every panel stays mounted behind the tabs. Their queries are what feed the
 * alerts and the filter bar's totals, and a column that kept its rows is one
 * that comes back instantly when its tab is tapped again.
 *
 * `counts` is what arrived on each panel since it was last open.
 */
export default function TrenchTabs({ tabs, active, counts = {}, onChange }) {
  const listRef = useRef(null)
  const dockRef = useRef(null)

  /*
   * Pinned by hand rather than with `position: sticky`.
   *
   * The app shell clips its horizontal overflow, which makes it the scroll
   * container as far as sticky is concerned - and it is the window that
   * actually scrolls, so a sticky bar in here never sticks. The dock below
   * holds the bar's place in the page; once it has scrolled under the slim
   * header, the bar is fixed just below that instead, and the dock keeps its height so
   * nothing underneath jumps.
   */
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const dock = dockRef.current
    if (!dock || typeof IntersectionObserver === 'undefined') return
    const header = slimHeaderHeight()
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top < header),
      { threshold: 0, rootMargin: `-${Math.round(header)}px 0px 0px` }
    )
    observer.observe(dock)
    return () => observer.disconnect()
  }, [])

  // Five tabs can outgrow a small phone; keep the chosen one in view.
  useEffect(() => {
    const el = listRef.current?.querySelector('[aria-selected="true"]')
    el?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [active])

  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const index = tabs.findIndex((t) => t.id === active)
    const step = e.key === 'ArrowRight' ? 1 : -1
    const next = tabs[(index + step + tabs.length) % tabs.length]
    onChange(next.id)
    listRef.current?.querySelector(`[data-tab="${next.id}"]`)?.focus()
  }

  return (
    <div ref={dockRef} className="trench-tabs-dock">
    {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- focus
        lives on the tabs inside; the list only relays their arrow keys. */}
    <div
      ref={listRef}
      className={`trench-tabs font-mono ${stuck ? 'is-stuck' : ''}`}
      role="tablist"
      aria-label="Board panels"
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active
        const unseen = selected ? 0 : counts[tab.id] || 0
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-tab={tab.id}
            id={`trench-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`trench-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className={`trench-tab accent-${tab.accent} ${selected ? 'is-active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            <span className="trench-tab-label">{tab.label}</span>
            {unseen > 0 && (
              <span className="trench-tab-count">
                {formatUnseen(unseen)}
                <span className="sr-only"> new</span>
              </span>
            )}
          </button>
        )
      })}
    </div>
    </div>
  )
}
