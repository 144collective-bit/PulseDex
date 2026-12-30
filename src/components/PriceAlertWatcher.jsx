import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BellRing, X } from 'lucide-react'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { describeStudyAlert, isHit, isStudyAlert, ratioStep, studyCrossing } from '../utils/priceAlerts'
import { getDatedCandles } from '../services/geckoterminal'
import { readRatios } from '../services/ratioPrices'
import { crosshairTime } from '../utils/chartFormat'
import { formatCryptoPrice } from '../utils/formatters'
import { fetchWithTimeout } from '../utils/http'
import { ratioText } from './pools/format'
import '../styles/chart-pro.css'

const POLL_MS = 20_000
/** Studies only move on when a candle closes, and candles are rate limited. */
const STUDY_POLL_MS = 60_000
/** The most pools the endpoint takes at once. */
const PER_CALL = 30

/** A page opened over the site covers everything outside it, messages included. */
const topmost = () => document.querySelector('dialog[open]') || document.fullscreenElement || document.body

/** Where messages can be seen and pressed, kept up to date while there are any. */
function useToastHost(showing) {
  const [host, setHost] = useState(topmost)
  useEffect(() => {
    if (!showing) return undefined
    const look = () => setHost(topmost())
    look()
    const watch = new MutationObserver(look)
    watch.observe(document.body, { subtree: true, childList: true, attributeFilter: ['open'] })
    document.addEventListener('fullscreenchange', look)
    return () => {
      watch.disconnect()
      document.removeEventListener('fullscreenchange', look)
    }
  }, [showing])
  return host
}

/**
 * Watches every alert while PulseDex is open.
 *
 * Mounted once, above the pages, so an alert set on the chart still goes off
 * from the portfolio. There is no server behind it, which is why every place
 * that sets one says it only works while the site is open.
 */
export default function PriceAlertWatcher() {
  const { alerts, markHit, arm } = usePriceAlerts()
  const [toasts, setToasts] = useState([])
  const live = useRef(alerts)
  useEffect(() => {
    live.current = alerts
  }, [alerts])

  const announce = useCallback(
    (hits) => {
      if (!hits.length) return
      markHit(hits)
      // One that goes off again takes its own place rather than a second.
      setToasts((prev) => [...prev.filter((t) => !hits.some((h) => h.id === t.id)), ...hits].slice(-4))
      for (const t of hits) {
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(t.title, { body: t.detail, tag: `${t.id}-${t.on ?? ''}` })
          }
        } catch {
          // Android only allows these from a service worker; the page has it.
        }
      }
    },
    [markHit]
  )

  const onPrice = alerts.some((a) => !a.hitAt && a.kind === 'price')
  const onStudy = alerts.some((a) => !a.hitAt && isStudyAlert(a))
  const onRatio = alerts.some((a) => !a.hitAt && a.kind === 'ratio')

  useEffect(() => {
    if (!onPrice) return undefined
    let stopped = false

    const check = async () => {
      const open = live.current.filter((a) => !a.hitAt && a.kind === 'price')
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
      announce(
        open
          .filter((a) => isHit(a, prices.get(a.pairAddress)))
          .map((a) => ({
            id: a.id,
            title: `${a.symbol} ${a.direction === 'up' ? 'rose to' : 'fell to'} ${formatCryptoPrice(prices.get(a.pairAddress))}`,
            detail: `Your alert was set at ${formatCryptoPrice(a.price)}`,
          }))
      )
    }

    check()
    const timer = window.setInterval(check, POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [onPrice, announce])

  useEffect(() => {
    if (!onStudy) return undefined
    let stopped = false
    let busy = false

    const check = async () => {
      if (busy) return
      busy = true
      // One read per set of candles, however many alerts are waiting on it.
      const sets = new Map()
      for (const a of live.current) {
        if (a.hitAt || !isStudyAlert(a)) continue
        const key = `${a.pairAddress}|${a.interval}|${a.tokenAddress}`
        sets.set(key, [...(sets.get(key) || []), a])
      }
      for (const group of sets.values()) {
        const [{ pairAddress, interval, tokenAddress }] = group
        try {
          const { candles, at: readAt } = await getDatedCandles(pairAddress, interval, { tokenAddress })
          if (stopped) return
          announce(
            group
              .map((a) => ({ a, on: studyCrossing(a, candles, readAt / 1000) }))
              .filter(({ on }) => on !== null)
              .map(({ a, on }) => ({
                id: a.id,
                on,
                title: `${a.symbol}: ${describeStudyAlert(a)}`,
                detail: `On the candle of ${crosshairTime(on, interval === '1d')}`,
              }))
          )
        } catch {
          // Rate limited or offline. Nothing is missed: the next look checks
          // every candle since the alert was set.
        }
      }
      busy = false
    }

    check()
    const timer = window.setInterval(check, STUDY_POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [onStudy, announce])

  useEffect(() => {
    if (!onRatio) return undefined
    let stopped = false

    const check = async () => {
      const open = live.current.filter((a) => !a.hitAt && a.kind === 'ratio')
      let prices
      try {
        prices = await readRatios(open.map((a) => ({ a: a.a, b: a.b, pool: a.pairAddress })), false)
      } catch {
        // Missed one look; the next is seconds away.
        return
      }
      if (stopped) return
      // Taken out while it was being looked at: say nothing about it.
      const still = new Set(live.current.map((a) => a.id))
      const steps = open.map((a, i) => ({ a, rate: prices[i]?.rate, step: ratioStep(a, prices[i]?.rate) })).filter(({ a }) => still.has(a.id))
      const back = steps.filter(({ step }) => step === 'arm').map(({ a }) => a.id)
      if (back.length) arm(back)
      announce(
        steps
          .filter(({ step }) => step === 'hit')
          .map(({ a, rate }) => ({
            id: a.id,
            on: Math.floor(Date.now() / 1000),
            title: `${a.symbol} ${a.direction === 'up' ? 'rose to' : 'fell to'} ${ratioText(rate)}`,
            detail: `1 ${a.a.symbol} is ${ratioText(rate)} ${a.b.symbol}. Your alert was set at ${ratioText(a.price)}.`,
          }))
      )
    }

    check()
    const timer = window.setInterval(check, POLL_MS)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [onRatio, announce, arm])

  const host = useToastHost(toasts.length > 0)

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
    host
  )
}
