import { useSyncExternalStore } from 'react'
import { LAUNCH_OPEN } from '../config/features.js'
import { fetchWithTimeout } from '../utils/http.js'
import { Refused } from '../utils/walletErrors.js'

/** What PulseDEX knows about coins launched here: pictures, words, links, and which are hidden. */

const EMPTY = { launches: [], byAddress: new Map(), hidden: new Set() }
const FRESH_MS = 60_000
let book = EMPTY
let asked = 0
let pending = null
const listeners = new Set()

/** Loads it at most once a minute. Gives up quickly, since the board waits on it, and never throws: without it a coin has no picture. */
export function loadLaunches({ force = false } = {}) {
  if (!LAUNCH_OPEN) return Promise.resolve(book)
  if (pending || (!force && Date.now() - asked < FRESH_MS)) return pending || Promise.resolve(book)
  asked = Date.now()
  pending = fetchWithTimeout('/api/launches', { timeout: 4000 })
    .then(async (res) => {
      if (!res.ok) return book
      const { launches, hidden } = await res.json()
      book = { launches, byAddress: new Map(launches.map((l) => [l.address, l])), hidden: new Set(hidden) }
      listeners.forEach((tell) => tell())
      return book
    })
    .catch(() => book)
    .finally(() => { pending = null })
  return pending
}

const subscribe = (tell) => {
  listeners.add(tell)
  loadLaunches()
  return () => listeners.delete(tell)
}
export const useLaunchBook = () => useSyncExternalStore(subscribe, () => book, () => EMPTY)

/** The coin with the details it was launched with. pump.tires' own always win. */
export function withLaunch(token, { byAddress }) {
  const own = token && byAddress.get(token.address?.toLowerCase())
  if (!own) return token
  return {
    ...token,
    description: token.description || own.description || '',
    website: token.website || own.website,
    twitter: token.twitter || own.twitter,
    telegram: token.telegram || own.telegram,
  }
}

async function send(method, path, body) {
  const res = await fetchWithTimeout(path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    timeout: 20_000,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Refused(data.error || 'PulseDEX could not be reached. Try again shortly.')
  return data
}
export const askToLaunch = (draft) => send('POST', '/api/launches', draft)
export const saveLaunch = (draft, tx) => send('POST', '/api/launches', { ...draft, tx })
export const hideCoin = (address) => send('DELETE', `/api/launches?address=${address}`)

/*
 * A launch whose details are not saved yet, kept until they are. The coin is
 * already on the chain by then, so closing the tab must not lose its picture.
 */
const KEY = 'pulsedex:launch-pending'
export function keepPending(pendingLaunch) {
  try {
    if (pendingLaunch) window.localStorage.setItem(KEY, JSON.stringify(pendingLaunch))
    else window.localStorage.removeItem(KEY)
  } catch {
    // No storage. The page still holds it while it is open.
  }
}
export function readPending() {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY))
    return kept?.tx && kept.draft && kept.wallet ? kept : null
  } catch {
    return null
  }
}
