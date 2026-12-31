import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Copy, Download, Link2, Share2, X } from 'lucide-react'
import { BrandLogo } from '../SocialLinks'
import { drawShareCard } from '../../utils/drawShareCard'
import { fileName, postUrl, shareText } from '../../utils/shareCard'
import '../../styles/share-dialog.css'

const canCopyImage = () => Boolean(navigator.clipboard?.write && window.ClipboardItem)

/** A phone's own share menu, where it takes pictures. */
const canShareImage = (file) =>
  window.matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [file] }))

const copyImage = (blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])

/**
 * The finished image, and the ways to send it.
 *
 * @param {object|null} card  What to draw, or null while it is still loading.
 *                            Drawn once: it is a snapshot, not a live view.
 * @param {string} [title]    The heading.
 * @param {string} url        The page the post should lead back to.
 */
export default function ShareDialog({ card, url, title = 'Share this chart', onClose }) {
  const dialog = useRef(null)
  const [image, setImage] = useState(null)
  const [failed, setFailed] = useState(false)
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
        setImage({ blob, src, file: new File([blob], fileName(card.symbol), { type: 'image/png' }) })
      })
      .catch(() => current && setFailed(true))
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

  const text = card ? shareText(card) : ''

  const share = async () => {
    try {
      await navigator.share({ files: [image.file], text: `${text} ${url}` })
    } catch (err) {
      if (err?.name !== 'AbortError') setDone({ id: 'share', note: 'Your phone would not share it. Download it instead.' })
    }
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

        <div className={`share-frame ${image ? 'is-ready' : ''}`} aria-busy={!image && !failed}>
          {image && <img src={image.src} alt={text} width={1200} height={675} />}
          {!image && (
            <p role="status">
              {failed ? 'The image could not be made. Close this and try again.' : 'Making your image'}
            </p>
          )}
        </div>

        <div className="share-main">
          {phone && (
            <button type="button" className="is-lead" onClick={share}>
              <Share2 size={18} aria-hidden="true" />Share image
            </button>
          )}
          {!phone && canCopyImage() && (
            <button type="button" className="is-lead" onClick={copy} disabled={!image}>
              {mark('copy', <Copy size={18} aria-hidden="true" />)}Copy image
            </button>
          )}
          <a
            className={image ? '' : 'is-off'}
            href={image?.src}
            download={image?.file.name}
            aria-disabled={!image}
          >
            <Download size={18} aria-hidden="true" />Download
          </a>
        </div>
        <div className="share-more">
          <button type="button" onClick={() => post('x')} disabled={!image}>
            {mark('x', <BrandLogo kind="x" size={16} />)}Post on X
          </button>
          <button type="button" className="is-telegram" onClick={() => post('telegram')} disabled={!image}>
            {mark('telegram', <BrandLogo kind="telegram" size={17} />)}Telegram
          </button>
          <button type="button" onClick={copyLink}>
            {mark('link', <Link2 size={17} aria-hidden="true" />)}Copy link
          </button>
        </div>
        <p className="share-note" role="status">{done.note}</p>
      </div>
    </dialog>
  )
}
