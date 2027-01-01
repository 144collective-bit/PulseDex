import { SECTIONS, sectionOf } from '../config/sections'
import NavKey from './NavKey'

/** The phone's floating dock. */
export default function MobileBottomNav({ activeTab, setActiveTab, watchlistCount = 0 }) {
  const current = sectionOf(activeTab)
  const index = SECTIONS.findIndex((section) => section.id === current)

  return (
    <nav
      className="mobile-bottom-nav"
      aria-label="Main"
      style={{ '--nav-count': SECTIONS.length, '--nav-index': Math.max(index, 0) }}
    >
      {/* Absent on a view that has no section of its own. */}
      {index >= 0 && <NavKey beat={current} />}

      {SECTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={`mobile-nav-item ${id === current ? 'active' : ''}`}
          aria-current={id === current ? 'page' : undefined}
          onClick={() => setActiveTab(id)}
        >
          <span className="mobile-nav-icon-wrapper">
            <Icon size={22} aria-hidden="true" />
            {id === 'portfolio' && watchlistCount > 0 && (
              <span className="mobile-badge-count">{watchlistCount}</span>
            )}
          </span>
          <span className="mobile-nav-label">{label}</span>
        </button>
      ))}
    </nav>
  )
}
