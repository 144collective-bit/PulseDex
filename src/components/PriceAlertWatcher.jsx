import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BellRing, X } from 'lucide-react'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { isHit } from '../utils/priceAlerts'
import { formatCryptoPrice } from '../utils/formatters'
import { fetchWithTimeout } from '../utils/http'
import '../styles/chart-pro.css'

const POLL_MS = 20_000
/** The most pools the endpoint takes at once. */
const PER_CALL = 30

/**
 * Watches every price alert while PulseDex is open.
 *
 * Mounted once, above the pages, so an alert set on the chart still goes off
 * from the portfolio. There is no server behind it, which is why every place
 * that sets one says it only works while the site is open.
 */
export default function PriceAlertWatcher() {
  const { alerts, markHit } = usePriceAlerts()
  const [toasts, setToasts] = useState([])
  const live = useRef(alerts)
  useEffect(() => {
    live.current = alerts
  }, [alerts])

  const waiting = alerts.some((a) => !a.hitAt)

  useEffect(() => {
    if (!waiting) return undefined
    let stopped = false

    const check = async () => {
      const open = live.current.filter((a) => !a.hitAt)
      const pools = [...new Set(open.map((a) => a.pairAddress))]
      const prices = new Map()
      for (let i = 0; i < pools.length; i += PER_CALL) {
        try {
          const res = await fetchWithTimeout(
            `https://api.dexscreener.com/latest/dex/pairs/pulsechain/${pools.slice(i, i + PER_CALL).join(',')}`
          )
          const json = res.ok ? await res.json() : null
          for (const p of json?.pairs || []) prices.set(p.pairAddress.toLowerCase(), Number(p.priceUsd))
        } catch {
          // Missed one look; the next is seconds away.
        }
      }
      if (stopped) return

      const hits = open.filter((a) => isHit(a, prices.get(a.pairAddress)))
      if (!hits.length) return
      markHit(hits.map((a) => a.id))
      const made = hits.map((a) => ({
        id: a.id,
        title: `${a.symbol} ${a.direction === 'up' ? 'rose to' : 'fell to'} ${formatCryptoPrice(prices.get(a.pairAddress))}`,
        detail: `Your alert was set at ${formatCryptoPrice(a.price)}`,
      }))
      setToasts((prev) => [...prev, ...made].slice(-4))
      for (const t of made) {
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(t.title, { body: t.detail, tag: t.id })
          }
        } catch {
          // Android only allows these from a service worker; the page has it.
        }
      }
    }

    check()
    const timer = window.setInterval(check, POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [waiting, markHit])

  if (!toasts.length) return null
  // Left up until dismissed: the reader may have been away when it went off.
  return createPortal(
    <div className="price-alert-toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className="price-alert-toast">
          <BellRing size={16} />
          <div>
            <strong>{t.title}</strong>
            <span>{t.detail}</span>
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.fullscreenElement || document.body
  )
}
