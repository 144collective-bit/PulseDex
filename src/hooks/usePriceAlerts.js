import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSiweAuth } from '../context/SiweAuthContext'
import { readScoped, subscribeScoped, writeScoped } from '../utils/profileStorage'
import {
  createAlert, createStudyAlert, normalizeAlerts, sameStudyAlert, setRepeat, settle,
} from '../utils/priceAlerts'

const STORE = 'price_alerts'

/**
 * The reader's alerts, for one pair or for all of them.
 *
 * Every write starts from what is stored rather than from this component's
 * copy: the chart, the token panel and the watcher all hold one, and whichever
 * wrote last would otherwise undo the others.
 */
export function usePriceAlerts(pairAddress = null) {
  const { account } = useSiweAuth()
  const read = useCallback(() => normalizeAlerts(readScoped(STORE, account, null)?.items), [account])
  const [all, setAll] = useState(read)

  useEffect(() => {
    setAll(read())
    return subscribeScoped(STORE, () => setAll(read()))
  }, [read])

  const change = useCallback(
    (fn) => writeScoped(STORE, account, { items: normalizeAlerts(fn(read())) }),
    [account, read]
  )

  const add = useCallback(
    (spec) => {
      // Asked for here because this is the press that wants it. Refusing is
      // fine: the alert still shows on the page.
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission()?.catch?.(() => {})
      }
      const made = spec.kind ? createStudyAlert(spec) : createAlert(spec)
      // Setting one that already went off replaces it.
      change((items) => [...items.filter((a) => !sameStudyAlert(made, a)), made])
    },
    [change]
  )
  const remove = useCallback((id) => change((items) => items.filter((a) => a.id !== id)), [change])
  const repeat = useCallback(
    (id, on) => change((items) => items.map((a) => (a.id === id ? setRepeat(a, on) : a))),
    [change]
  )
  /** `hits` are `{ id, on }`, with the candle for those that wait on one. */
  const markHit = useCallback(
    (hits) =>
      change((items) =>
        items.map((a) => {
          const hit = hits.find((h) => h.id === a.id)
          return hit ? settle(a, hit.on) : a
        })
      ),
    [change]
  )

  const id = pairAddress?.toLowerCase()
  const alerts = useMemo(() => (id ? all.filter((a) => a.pairAddress === id) : all), [all, id])
  return { alerts, add, remove, repeat, markHit }
}
