import { useState } from 'react'

/**
 * A token's own banner across the top of its page. Draws nothing for a token
 * without one, or whose image fails, and takes up no room until it has loaded.
 */
export default function TokenBanner({ url }) {
  const [loadedUrl, setLoadedUrl] = useState(null)

  if (!url) return null

  return (
    <div className={`tm-banner ${loadedUrl === url ? 'is-ready' : ''}`} aria-hidden="true">
      {/* Fills the sides on a wide page, where the banner is shown whole. */}
      <span className="tm-banner-fill" style={{ backgroundImage: `url("${url}")` }} />
      <img src={url} alt="" decoding="async" onLoad={() => setLoadedUrl(url)} />
    </div>
  )
}
