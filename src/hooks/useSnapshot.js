import { useState } from 'react'

/**
 * Made once for each `key`, when `ready`, and then left alone.
 *
 * A share image is a moment: prices arriving behind it must not redraw it
 * while someone is about to send it. Null until there is one for this key.
 */
export function useSnapshot(key, ready, make) {
  const [kept, setKept] = useState(null)
  if (ready && kept?.key !== key) setKept({ key, value: make() })
  return kept?.key === key ? kept.value : null
}
