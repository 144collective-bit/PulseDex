import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Waiting } from '../States'
import { loadWithRetry } from '../../utils/lazyRetry'

const TradingDesk = lazy(() => loadWithRetry(() => import('./TradingDesk')))

/** Loads the desk as it nears the screen, so the board alone never pays for it. */
export default function DeskMount({ onConnect }) {
  const anchor = useRef(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '300px' })
    seen.observe(anchor.current)
    return () => seen.disconnect()
  }, [])
  return (
    <div id="trading-desk" className="desk-anchor" ref={anchor}>
      {near && <Suspense fallback={<div className="desk-wait"><Waiting label="Loading the trading desk" /></div>}><TradingDesk onConnect={onConnect} /></Suspense>}
    </div>
  )
}
