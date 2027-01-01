import { useLayoutEffect, useRef, useState } from 'react'
import { SECTIONS, sectionOf } from '../config/sections'
import NavKey from './NavKey'

/** The header's sections. Hidden on a phone, where the bottom dock has them. */
export default function NavTabs({ activeTab, setActiveTab }) {
  const nav = useRef(null)
  const current = sectionOf(activeTab)
  const [key, setKey] = useState(null)

  // Tabs are as wide as their labels, and a narrow window drops most of those,
  // so the key is fitted to the selected one whenever any of them changes size.
  useLayoutEffect(() => {
    const fit = () => {
      const tab = nav.current.querySelector('[aria-current]')
      setKey(tab?.offsetWidth ? { '--key-x': `${tab.offsetLeft}px`, '--key-w': `${tab.offsetWidth}px` } : null)
    }
    fit()
    const watcher = new ResizeObserver(fit)
    for (const tab of nav.current.querySelectorAll('button')) watcher.observe(tab)
    return () => watcher.disconnect()
  }, [current])

  return (
    <nav ref={nav} className="nav-tabs desktop-only-nav" aria-label="Main" style={key}>
      {key && <NavKey beat={current} />}
      {SECTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`btn-tab ${id === current ? 'active' : ''}`}
          aria-current={id === current ? 'page' : undefined}
          aria-label={label}
          onClick={() => setActiveTab(id)}
        >
          <Icon size={16} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
