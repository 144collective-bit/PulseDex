import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, ShieldAlert } from 'lucide-react'
import { addressOf, isTrusted, trust } from '../utils/outbound'
import '../styles/outbound-link.css'

const EDGE = 12
const GAP = 12
const REL = 'noopener noreferrer nofollow'

/**
 * A small bubble by the link, saying where it really goes.
 *
 * A real modal dialog: it sits above the token popup without being clipped by
 * it, and a tap outside closes only the bubble.
 */
function LeavingBubble({ url, anchor, onClose }) {
  const dialog = useRef(null)
  const back = useRef(null)
  const title = useId()
  const [skip, setSkip] = useState(false)
  const { scheme, host, rest } = addressOf(url)

  useLayoutEffect(() => {
    const el = dialog.current
    if (!el.open) el.showModal()
    back.current.focus()

    const at = anchor.current.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = el
    const middle = at.left + at.width / 2
    const left = Math.max(EDGE, Math.min(middle - width / 2, window.innerWidth - width - EDGE))
    const above = at.bottom + GAP + height > window.innerHeight - EDGE && at.top - GAP - height >= EDGE
    const top = above ? at.top - GAP - height : at.bottom + GAP
    el.classList.toggle('is-above', above)
    el.style.left = `${left}px`
    el.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE))}px`
    el.style.setProperty('--tip', `${Math.max(20, Math.min(middle - left, width - 20))}px`)
  }, [anchor])

  // It points at the link, so it goes when the link moves out from under it.
  useEffect(() => {
    const close = (e) => {
      // A long address scrolls inside the bubble, which moves nothing.
      if (e.type === 'scroll' && dialog.current?.contains(e.target)) return
      dialog.current?.close()
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className="leaving"
      aria-labelledby={title}
      tabIndex={-1}
      onClose={onClose}
      // Escape is for the bubble, not for the popup underneath as well.
      onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="leaving-body">
        <p className="leaving-title" id={title}>
          <ShieldAlert size={16} aria-hidden="true" />
          You're leaving PulseDEX
        </p>
        <p className="leaving-address">{scheme}<b>{host}</b>{rest}</p>
        {scheme && <p className="leaving-note">This link is not encrypted, so others on your network could change what you see.</p>}
        <p className="leaving-note">
          Added by the token's team, not checked by us. Never share your seed phrase, and read before you sign.
        </p>
        <label className="leaving-skip">
          <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
          Don't ask again for this link
        </label>
        <div className="leaving-actions">
          <button type="button" ref={back} onClick={() => dialog.current.close()}>Go back</button>
          <a
            href={url}
            target="_blank"
            rel={REL}
            onClick={() => {
              if (skip) trust(url)
              dialog.current.close()
            }}
          >
            Continue
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
    </dialog>
  )
}

/** A link a token supplied. It asks before leaving, unless told not to. */
export default function OutboundLink({ url, children, ...rest }) {
  const anchor = useRef(null)
  const [asking, setAsking] = useState(false)

  const ask = (e) => {
    // Middle clicks open a tab too; a right click only opens the menu.
    if (e.button > 1 || isTrusted(url)) return
    e.preventDefault()
    setAsking(true)
  }

  return (
    <>
      <a {...rest} ref={anchor} href={url} target="_blank" rel={REL} onClick={ask} onAuxClick={ask}>
        {children}
      </a>
      {asking && <LeavingBubble url={url} anchor={anchor} onClose={() => setAsking(false)} />}
    </>
  )
}
