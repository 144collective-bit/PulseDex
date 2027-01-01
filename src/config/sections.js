import { Flame, Home, MessagesSquare, PieChart, Radio, TrendingUp } from 'lucide-react'
import { FEATURES } from './features'

/** The app's sections, in the order both bars show them. A switched-off feature never reaches either. */
export const SECTIONS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'screener', label: 'Screener', icon: TrendingUp },
  { id: 'trenches', label: 'Trenches', icon: Flame },
  FEATURES.social && { id: 'social', label: 'Chat', icon: MessagesSquare },
  FEATURES.markets && { id: 'markets', label: 'Markets', icon: Radio },
  { id: 'portfolio', label: 'Portfolio', icon: PieChart },
].filter(Boolean)

/** The section a view lights up. The watchlist is a tab inside Portfolio; some views have none. */
export const sectionOf = (view) => (view === 'watchlist' ? 'portfolio' : view)
