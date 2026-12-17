import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, ChevronDown, Loader2 } from 'lucide-react'
import PostCard from './PostCard'
import { useIsModerator } from '../../hooks/useIsModerator'
import { useSiweAuth } from '../../context/SiweAuthContext'
import { usePostActions } from '../../hooks/usePostActions'
import { usePostReactions } from '../../hooks/usePostReactions'
import { useBookmarks } from '../../hooks/useBookmarks'

/**
 * A list of posts somebody asked for, with no composer.
 *
 * Used by the two profile tabs that are not a feed: Reacted and Saved. Both
 * are a fixed set fetched once - "the posts this account reacted to", "the
 * posts I saved" - rather than a window onto a stream, so neither wants
 * `useFeed`, whose realtime subscription and cursor paging exist for a
 * timeline that keeps growing from the top.
 *
 * One component for both rather than two near-copies, because the difference
 * between them is a loader function and a sentence. What they share is the
 * part worth not writing twice: every post in this app carries the same
 * controls, and a surface that quietly lacked removal or reporting would be a
 * hole in moderation exactly where somebody had collected things.
 *
 * @param {object} props
 * `load` answers either with the whole list, or with one page of it and where
 * the next page starts (`{ entries, next }`). The second is for Saved, which
 * can run to hundreds; the list then offers "Load more" until `next` is null.
 *
 * @param {(from?: number) => Promise<Array<{ post: object, badge?: string }> | { entries: Array<{ post: object, badge?: string }>, next: number | null }>} props.load
 * @param {string} props.empty what to say when there is nothing
 * @param {string} [props.loading] what to say while fetching
 */
export default function PostList({ load, empty, loading = 'Loading posts', onOpenProfile, onOpenPost }) {
  const { account } = useSiweAuth()
  const isModerator = useIsModerator()

  const [entries, setEntries] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState(null)
  // Where the next page starts, when the loader pages; null when there is no more.
  const [next, setNext] = useState(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState(null)

  const posts = entries.map((entry) => entry.post)
  const reactions = usePostReactions(posts)
  const bookmarks = useBookmarks()

  const { actionError, reported, noteAlreadyReported, onRemove, onReport, onBlock } =
    usePostActions({
      // Taken off this list as well as told to the endpoint, so a removal
      // does not leave the post sitting there until a reload.
      onRemoved: (id) => setEntries((current) => current.filter((e) => e.post.id !== id)),
    })

  useEffect(() => {
    let alive = true
    setStatus('loading')
    setNext(null)
    setMoreError(null)

    load()
      .then((found) => {
        if (!alive) return
        setEntries(Array.isArray(found) ? found : found.entries)
        setNext(Array.isArray(found) ? null : found.next)
        setStatus('ready')
      })
      .catch((err) => {
        if (!alive) return
        setError(err.message)
        setStatus('failed')
      })

    return () => {
      alive = false
    }
  }, [load])

  const onLoadMore = useCallback(async () => {
    if (next === null || loadingMore) return
    setLoadingMore(true)
    setMoreError(null)
    try {
      const found = await load(next)
      setEntries((current) => {
        // A post saved since the first page shifts the rest along by one, so
        // the same post can arrive twice. Keep the one already shown.
        const held = new Set(current.map((e) => e.post.id))
        return [...current, ...found.entries.filter((e) => !held.has(e.post.id))]
      })
      setNext(found.next)
    } catch (err) {
      setMoreError(err.message)
    } finally {
      setLoadingMore(false)
    }
  }, [load, next, loadingMore])

  const onEdited = useCallback((updated) => {
    setEntries((current) =>
      current.map((e) => (e.post.id === updated.id ? { ...e, post: updated } : e)),
    )
  }, [])

  const mine = account ? account.toLowerCase() : null

  if (status === 'loading') {
    return (
      <p className="chat-notice">
        <Loader2 size={15} className="chat-spin" />
        <span>{loading}</span>
      </p>
    )
  }

  if (status === 'failed') {
    return (
      <p className="chat-notice">
        <AlertTriangle size={15} />
        <span>{error || 'That could not be loaded.'}</span>
      </p>
    )
  }

  return (
    <div className="feed-panel">
      {(actionError || reactions.error || bookmarks.error || moreError) && (
        <p className="chat-error" role="alert">
          {actionError || reactions.error || bookmarks.error || moreError}
        </p>
      )}

      {entries.length === 0 && next !== null ? null : entries.length === 0 ? (
        <p className="chat-empty">{empty}</p>
      ) : (
        entries.map(({ post, badge }) => (
          <div key={post.id} className="feed-item">
            {/*
              What this row is doing here, when that is not obvious from the
              post itself. On the Reacted tab it is which of the six
              reactions was left - because there is no single "like" on this
              site, and flattening six into one would claim an endorsement
              nobody gave. 👀 "Watching" on a scam warning is not agreement
              with it.
            */}
            {badge && <p className="post-list-badge font-mono">{badge}</p>}

            <PostCard
              post={post}
              isOwn={Boolean(mine) && post.address === mine}
              isModerator={isModerator}
              onOpenProfile={onOpenProfile}
              onRemove={onRemove}
              onReport={reported.has(post.id) ? noteAlreadyReported : onReport}
              onBlock={onBlock}
              /* No thread here. These lists are a collection rather than a
                 conversation, and opening one would mean a composer inside a
                 list that has no composer of its own. The post's own page is
                 one press away through the share link or the quote card. */
              onToggleReplies={undefined}
              reactions={reactions.reactionsFor(post.id)}
              canReact={reactions.canReact}
              onToggleReaction={reactions.toggle}
              saved={bookmarks.isSaved(post.id)}
              onToggleSave={bookmarks.toggle || undefined}
              onOpenPost={onOpenPost}
              onEdited={onEdited}
            />
          </div>
        ))
      )}

      {next !== null && (
        <button
          type="button"
          className="chat-older font-mono"
          onClick={onLoadMore}
          disabled={loadingMore}
        >
          {loadingMore ? <Loader2 size={12} className="chat-spin" /> : <ChevronDown size={12} />}
          {loadingMore ? 'Loading' : 'Load more'}
        </button>
      )}
    </div>
  )
}
