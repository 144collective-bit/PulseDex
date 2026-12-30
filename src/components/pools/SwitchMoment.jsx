import { useEffect, useRef } from 'react'
import { Exchange, PoolMark } from './PoolMark'

const LASTS_MS = 950

/** A beat to show the choice landed, then on to the pool. */
export default function SwitchMoment({ pool, onDone }) {
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => done.current(), still ? 0 : LASTS_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="pp-moment" role="status">
      <span className="pp-moment-burst" aria-hidden="true"><i /><i /><i /></span>
      <svg viewBox="0 0 64 64" width="92" height="92" aria-hidden="true">
        <defs>
          <linearGradient id="pp-moment-tone" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#00e5ff" />
            <stop offset="1" stopColor="#00ff9d" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="28" pathLength="1" />
        <path d="M21 33.5l8 8 15-17" pathLength="1" />
      </svg>
      <p>
        <PoolMark pool={pool} size={24} />
        <b>Switched to {pool.token.symbol}/{pool.other.symbol}</b>
      </p>
      <Exchange pool={pool} />
    </div>
  )
}
