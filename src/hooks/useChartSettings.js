import { useCallback, useEffect, useRef, useState } from 'react'
import { useSiweAuth } from '../context/SiweAuthContext'
import { DEFAULT_CHART_SETTINGS, normalizeChartSettings } from '../config/chartTools'
import { starterById } from '../config/chartLayouts'
import {
  addLayout, addStarter, openChart, removeLayout, renameLayout, saveSettings, selectLayout,
} from '../utils/chartLayoutStore'

/**
 * The reader's chart setup and saved layouts, remembered between visits.
 *
 * Scoped per account like the watchlist and the board filters: a chart set up
 * with three studies is a working preference, and on a shared machine the next
 * person to sign in should get their own, not inherit it.
 *
 * One setup for every pair rather than one per pair. Someone who works with
 * EMAs wants them on whatever they open next; having to re-enable them per
 * token would make the memory worse than useless.
 *
 * Every change is saved as it is made, into the layout that is open.
 */
export function useChartSettings() {
  const { account } = useSiweAuth()

  // Read before the first paint rather than after it: the timeframe is part of
  // this, and starting from the default would fetch candles nobody asked for.
  const [state, setState] = useState(() => openChart(account))

  // The state as it is right now. Two changes in one tick each build on the last.
  const live = useRef(state)
  const put = useCallback((next) => {
    live.current = next
    setState(next)
  }, [])

  useEffect(() => {
    if (live.current.account !== account) put(openChart(account))
  }, [account, put])

  const update = useCallback(
    (patch) => {
      const now = live.current
      const settings = normalizeChartSettings({ ...now.settings, ...patch })
      saveSettings(now.account, now.activeId, settings)
      put({
        ...now,
        settings,
        main: now.activeId ? now.main : settings,
        layouts: now.layouts.map((l) => (l.id === now.activeId ? { ...l, settings } : l)),
      })
    },
    [put]
  )

  /** Add or remove one moving-average period. */
  const toggleMa = useCallback(
    (kind, period) => {
      const current = live.current.settings[kind] || []
      update({
        [kind]: current.includes(period) ? current.filter((p) => p !== period) : [...current, period],
      })
    },
    [update]
  )

  const togglePane = useCallback(
    (id) => {
      const { panes } = live.current.settings
      update({ panes: { ...panes, [id]: !panes[id] } })
    },
    [update]
  )

  /**
   * Choosing a period also switches RSI on.
   *
   * Picking "21" from a menu is the act of asking for RSI; making that a
   * second click on a separate toggle would be a step that exists only because
   * the state has two fields in it.
   */
  const setRsiPeriod = useCallback(
    (period) => update({ rsiPeriod: period, panes: { ...live.current.settings.panes, rsi: true } }),
    [update]
  )

  /**
   * Back to how it started.
   *
   * For a layout made from a starter that is the starter; for anything else a
   * bare chart, on the timeframe being looked at.
   */
  const reset = useCallback(() => {
    const { layouts, activeId, settings } = live.current
    const from = starterById(layouts.find((l) => l.id === activeId)?.starter)
    update(from ? from.settings : { ...DEFAULT_CHART_SETTINGS, interval: settings.interval })
  }, [update])

  /* Each returns null, or a sentence on why it could not be done. */
  const reopen = (error) => {
    if (!error) put(openChart(live.current.account))
    return error || null
  }
  const failed = (ok) => (ok ? null : 'This browser has no room left to save it.')

  return {
    settings: state.settings,
    update,
    toggleMa,
    togglePane,
    setRsiPeriod,
    reset,
    layoutId: state.activeId,
    layouts: state.layouts,
    mainSettings: state.main,
    layoutActions: {
      select: (id) => put(selectLayout(live.current.account, id)),
      saveAs: (name) => {
        const { account: scope, settings, activeId } = live.current
        return reopen(addLayout(scope, { name, settings, from: activeId }))
      },
      addStarter: (id) => reopen(addStarter(live.current.account, id)),
      rename: (id, name) => reopen(failed(renameLayout(live.current.account, id, name))),
      remove: (id) => reopen(failed(removeLayout(live.current.account, id))),
    },
  }
}
