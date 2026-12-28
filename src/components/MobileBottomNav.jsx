import {
  Home,
  TrendingUp,
  Flame,
  MessagesSquare,
  Radio,
  PieChart,
} from 'lucide-react'
import { FEATURES } from '../config/features'

/** Sections in thumb order. A switched-off feature never reaches the bar. */
const ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'screener', label: 'Screener', icon: TrendingUp },
  { id: 'trenches', label: 'Trenches', icon: Flame },
  FEATURES.social && { id: 'social', label: 'Chat', icon: MessagesSquare },
  FEATURES.markets && { id: 'markets', label: 'Markets', icon: Radio },
  { id: 'portfolio', label: 'Portfolio', icon: PieChart },
].filter(Boolean)

export default function MobileBottomNav({
  activeTab,
  setActiveTab,
  watchlistCount = 0,
}) {
  // The watchlist is a tab inside Portfolio, so that is where it lights up.
  const current = activeTab === 'watchlist' ? 'portfolio' : activeTab
  const index = ITEMS.findIndex((item) => item.id === current)

  return (
    <nav
      className="mobile-bottom-nav"
      aria-label="Main"
      style={{ '--nav-count': ITEMS.length, '--nav-index': Math.max(index, 0) }}
    >
      {/* One marker that travels, rather than a highlight per tab switching on
          and off. Absent on a view that has no tab of its own. */}
      {index >= 0 && <span className="mobile-nav-marker" aria-hidden="true" />}

      {ITEMS.map(({ id, label, icon: Icon }) => {
        const active = id === current
        return (
          <button
            key={id}
            type="button"
            className={`mobile-nav-item ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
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
        )
      })}
    </nav>
  )
}
