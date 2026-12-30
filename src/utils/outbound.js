/** Links that leave for somewhere a token chose, and which to stop asking about. */

const STORE = 'pulsedex_trusted_links'
const MOST_KEPT = 300

/**
 * Where a link really goes: the host, as the browser reads it, and the rest.
 *
 * An unusual port is part of the host, since another one is another site.
 * `scheme` is only there when the link is not encrypted.
 */
export function addressOf(url) {
  const { protocol, host, pathname, search, hash } = new URL(url)
  return {
    scheme: protocol === 'http:' ? 'http://' : '',
    host: host.replace(/^www\./, ''),
    rest: `${pathname.replace(/\/+$/, '')}${search}${hash}`,
  }
}

/** The whole address: one Telegram group says nothing about the next, nor https about http. */
const keyOf = (url) => {
  const { scheme, host, rest } = addressOf(url)
  return scheme + host + rest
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
