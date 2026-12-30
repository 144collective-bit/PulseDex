import { useCallback, useEffect, useState } from 'react'
import { useSiweAuth } from '../context/SiweAuthContext'
import { readScoped, subscribeScoped, writeScoped } from '../utils/profileStorage'
import { MOST_SAVED, normalizeRatios, ratioKey } from '../utils/ratioFavourites'

const STORE = 'ratio_favourites'

/**
 * The reader's saved ratios, newest first.
 *
 * The token panel and the pool page show the same list at once, so every write
 * starts from what is stored and tells the other.
 */
export function useRatioFavourites() {
  const { account } = useSiweAuth()
  const read = useCallback(() => normalizeRatios(readScoped(STORE, account, null)?.items), [account])
  const [ratios, setRatios] = useState(read)

  useEffect(() => {
    setRatios(read())
    return subscribeScoped(STORE, () => setRatios(read()))
  }, [read])

  const write = useCallback((items) => writeScoped(STORE, account, { items: normalizeRatios(items) }), [account])

  const toggle = useCallback(
    (ratio) => {
      const key = ratioKey(ratio.a, ratio.b)
      const items = read()
      const rest = items.filter((r) => ratioKey(r.a, r.b) !== key)
      if (rest.length < items.length) write(rest)
      else if (items.length < MOST_SAVED) write([ratio, ...items])
    },
    [read, write]
  )

  /** The deepest pool of a pair can change. The saved ratio follows it. */
  const reprice = useCallback(
    (a, b, pool) => {
      const key = ratioKey(a, b)
      const items = read()
      if (!items.some((r) => ratioKey(r.a, r.b) === key && r.pool !== pool)) return
      write(items.map((r) => (ratioKey(r.a, r.b) === key ? { ...r, pool } : r)))
    },
    [read, write]
  )

  return { ratios, toggle, reprice, full: ratios.length >= MOST_SAVED }
}
