/** Links that leave for somewhere a token chose, and which to stop asking about. */

const STORE = 'pulsedex_trusted_links'
const MOST_KEPT = 300

/** Where a link really goes: the host, as the browser reads it, and the rest. */
export function addressOf(url) {
  const { hostname, pathname, search, hash } = new URL(url)
  return {
    host: hostname.replace(/^www\./, ''),
    rest: `${pathname.replace(/\/+$/, '')}${search}${hash}`,
  }
}

/** The whole address: one Telegram group says nothing about the next. */
const keyOf = (url) => {
  const { host, rest } = addressOf(url)
  return host + rest
}

function readTrusted() {
  try {
    const kept = JSON.parse(localStorage.getItem(STORE))
    return Array.isArray(kept) ? kept : []
  } catch {
    return []
  }
}

export const isTrusted = (url) => readTrusted().includes(keyOf(url))

export function trust(url) {
  const key = keyOf(url)
  try {
    const others = readTrusted().filter((k) => k !== key)
    localStorage.setItem(STORE, JSON.stringify([key, ...others].slice(0, MOST_KEPT)))
  } catch {
    // Private mode or a full disk. It simply asks again next time.
  }
}
