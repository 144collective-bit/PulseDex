import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Copy, Download, Link2, RotateCw, Share2, X } from 'lucide-react'
import { BrandLogo } from '../SocialLinks'
import { drawShareCard } from '../../utils/drawShareCard'
import { fileName, postUrl, shareText } from '../../utils/shareCard'
import '../../styles/share-dialog.css'

const canCopyImage = () => Boolean(navigator.clipboard?.write && window.ClipboardItem)

/** A phone's own share menu, where it takes pictures. */
const canShareImage = (file) =>
  window.matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [file] }))

const copyImage = (blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])

/** Said while a card is up without its chart, which joins it if it comes. */
const RETRYING = 'The price history is slow to arrive. Still trying.'
const LOST = 'The price history did not arrive, so this picture has no chart yet.'

/**
 * The finished image, and the ways to send it.
 *
 * @param {object|null} card  What to draw, or null while it is still loading.
 *                            Drawn once each: a snapshot, not a live view.
 * @param {React.ReactNode} [options]  What can be changed about it.
 * @param {object} [chart]    From `chartState`. Until its chart is in, the picture
 *                            is shown but cannot be sent.
 * @param {string} [hint]     Something to know about the picture.
 * @param {string} [title]    The heading.
 * @param {string} url        The page the post should lead back to.
 */
export default function ShareDialog({ card, url, title = 'Share this chart', options, chart, hint = '', onClose }) {
  const dialog = useRef(null)
  const [made, setMade] = useState(null)
  // The card that could not be drawn, so that choosing another tries again.
  const [broken, setBroken] = useState(null)
  // Until the next one is drawn the last stays in view, but cannot be sent.
  const image = card && made?.card === card ? made : null
  const waiting = Boolean(card && chart?.waiting)
  const lost = Boolean(chart?.lost)
  const held = !image || waiting || lost
  // The button stays while it tries, so a keyboard does not lose its place.
  const [retried, setRetried] = useState(false)
  const stuck = lost || (retried && Boolean(chart?.waiting))
  const failed = Boolean(card) && broken === card
  // What the last press did: which button, and what to say about it.
  const [done, setDone] = useState({ id: null, note: '' })

  useLayoutEffect(() => {
    if (!dialog.current.open) dialog.current.showModal()
  }, [])

  useEffect(() => {
    if (!card) return undefined
    let current = true
    let src = null
    drawShareCard(card)
      .then((blob) => {
        if (!current) return
        src = URL.createObjectURL(blob)
        setMade({ card, blob, src, file: new File([blob], fileName(card.symbol), { type: 'image/png' }) })
      })
      .catch(() => current && setBroken(card))
    return () => {
      current = false
      if (src) URL.revokeObjectURL(src)
    }
  }, [card])

  useEffect(() => {
    if (!done.id) return undefined
    const timer = setTimeout(() => setDone({ id: null, note: '' }), 6000)
    return () => clearTimeout(timer)
  }, [done])

  // The chart came, and the button that fetched it has gone: on to sending it.
  useEffect(() => {
    if (!retried || stuck || held) return
    setRetried(false)
    if (!dialog.current.contains(document.activeElement) || document.activeElement === dialog.current) {
      dialog.current.querySelector('.share-main > *')?.focus()
    }
  }, [retried, stuck, held])

  const text = card ? shareText(card) : ''

  const share = async () => {
    try {
      await navigator.share({ files: [image.file], text: `${text} ${url}` })
    } catch (err) {
      if (err?.name !== 'AbortError') setDone({ id: 'share', note: 'Your phone would not share it. Download it instead.' })
    }
  }

  const retry = () => {
    if (!lost) return
    setRetried(true)
    chart.retry()
  }

  const copy = async () => {
    try {
      await copyImage(image.blob)
      setDone({ id: 'copy', note: 'Image copied. Paste it into any post or chat.' })
    } catch {
      setDone({ id: 'blocked', note: 'Your browser blocked copying. Download it instead.' })
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setDone({ id: 'link', note: 'Link copied.' })
    } catch {
      setDone({ id: 'blocked', note: 'Your browser blocked copying the link.' })
    }
  }

  const post = async (site) => {
    // Copied before the new tab takes the focus, which would refuse it.
    const copied = canCopyImage() && (await copyImage(image.blob).then(() => true, () => false))
    const tab = window.open(postUrl[site](text, url), '_blank')
    if (tab) tab.opener = null
    const add = copied ? 'Image copied. Paste it into your post.' : 'Download the image, then add it to your post.'
    setDone({ id: site, note: tab ? add : 'Your browser blocked the new tab. Allow pop-ups and try again.' })
  }

  const phone = image && canShareImage(image.file)
  const mark = (id, icon) => (done.id === id ? <Check size={18} aria-hidden="true" /> : icon)

  return (
    <dialog
      ref={dialog}
      className="share"
      aria-label={title}
      onClose={onClose}
      // Escape is for this, not for the token popup underneath as well.
      onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="share-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="share-close" onClick={() => dialog.current.close()} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        {options && <div className="share-options">{options}</div>}

        <div className={`share-frame ${image ? 'is-ready' : ''}`} aria-busy={!image && !failed}>
          {made && !failed && <img src={made.src} alt={text} width={1200} height={675} />}
          {(!made || failed) && (
            <p role="status">
              {failed ? 'The image could not be made. Try again in a moment.' : 'Making your image'}
            </p>
          )}
        </div>

        {stuck && (
          <div className="share-stuck">
            <p role="status">{lost ? LOST : RETRYING}</p>
            <button type="button" onClick={retry} aria-disabled={!lost}>
              <RotateCw size={16} aria-hidden="true" />{lost ? 'Try again' : 'Trying'}
            </button>
          </div>
        )}

        <div className="share-main">
          {phone && (
            <button type="button" className="is-lead" onClick={share} disabled={held}>
              <Share2 size={18} aria-hidden="true" />Share image
            </button>
          )}
          {!phone && canCopyImage() && (
            <button type="button" className="is-lead" onClick={copy} disabled={held}>
              {mark('copy', <Copy size={18} aria-hidden="true" />)}Copy image
            </button>
          )}
          <a
            className={held ? 'is-off' : ''}
            href={held ? undefined : image.src}
            download={image?.file.name}
            aria-disabled={held}
          >
            <Download size={18} aria-hidden="true" />Download
          </a>
        </div>
        <div className="share-more">
          <button type="button" onClick={() => post('x')} disabled={held}>
            {mark('x', <BrandLogo kind="x" size={16} />)}Post on X
          </button>
          <button type="button" className="is-telegram" onClick={() => post('telegram')} disabled={held}>
            {mark('telegram', <BrandLogo kind="telegram" size={17} />)}Telegram
          </button>
          <button type="button" onClick={copyLink}>
            {mark('link', <Link2 size={17} aria-hidden="true" />)}Copy link
          </button>
        </div>
        <p className="share-note" role="status">{done.note || (stuck ? '' : waiting ? RETRYING : hint)}</p>
      </div>
    </dialog>
  )
}
