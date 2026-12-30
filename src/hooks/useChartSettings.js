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
      // What did not change stays the same object. The chart rebuilds what it
      // sees change, and it is told a dozen times a second while a colour is
      // being dragged.
      for (const key of Object.keys(settings)) {
        if (JSON.stringify(settings[key]) === JSON.stringify(now.settings[key])) settings[key] = now.settings[key]
      }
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

  /** Change the length of an average that is already on. */
  const replaceMa = useCallback(
    (kind, from, to) => {
      const { [kind]: periods, colors } = live.current.settings
      // Its own colour goes with it: it is the same line, made longer.
      const { [`${kind}${from}`]: own, ...rest } = colors
      update({
        [kind]: periods.map((p) => (p === from ? to : p)),
        colors: own ? { ...rest, [`${kind}${to}`]: own } : colors,
      })
    },
    [update]
  )

  /** Colour one part of a study. `null` for the part gives the whole study back to the theme. */
  const setColor = useCallback(
    (id, key, hex) => {
      const { [id]: own, ...rest } = live.current.settings.colors
      update({ colors: key ? { ...rest, [id]: { ...own, [key]: hex } } : rest })
    },
    [update]
  )

  const toggleHidden = useCallback(
    (id) => {
      const { hidden } = live.current.settings
      update({ hidden: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] })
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

  /** Change some of a study's numbers. `null` puts it back to its defaults. */
  const setParams = useCallback(
    (id, patch) => {
      const { params } = live.current.settings
      update({ params: { ...params, [id]: patch && { ...params[id], ...patch } } })
    },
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
    replaceMa,
    toggleHidden,
    togglePane,
    setParams,
    setColor,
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
