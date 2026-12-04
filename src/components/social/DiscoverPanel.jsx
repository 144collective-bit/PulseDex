import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Loader2, Search, Sparkles, Users } from 'lucide-react'
import PersonCard from './PersonCard'
import { searchProfiles, fetchActiveProfiles } from '../../services/discover'
import { useFollowSuggestions } from '../../hooks/useFollowSuggestions'
import { useFollowSet } from '../../hooks/useFollowSet'

/**
 * Finding people.
 *
 * The problem this solves is specific and easy to miss: a new account signs
 * in, opens the Following feed, and it is empty - with nothing on the page
 * saying who exists or how to change that. Following only works once there is
 * somewhere to find people to follow.
 *
 * Two ways in, and no ranking. Search for a name, or look at who has been
 * posting. A "top accounts" list on a site this young is a list of whoever
 * arrived first, and putting it on the discovery page is how that becomes
 * permanent.
 */
export default function DiscoverPanel({ onOpenProfile, initialTerm = null, onUsedInitialTerm }) {
  /*
   * A term handed over from somewhere else - today, from a room filter that
   * matched no rooms, where somebody had plainly typed a person's name.
   *
   * Seeded into state rather than kept as a prop, because the moment it is on
   * screen it belongs to whoever is typing. A controlled value that a parent
   * could change underneath them is how a search box starts fighting the
   * person using it.
   */
  const [term, setTerm] = useState(() => (typeof initialTerm === 'string' ? initialTerm : ''))
  const [results, setResults] = useState(null)
  const [active, setActive] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState(null)

  /*
   * Whoever is on screen, so the follow state for all of them is one query.
   * Results when a search is showing, the active list otherwise - the two are
   * never shown together, so this is always exactly what is rendered.
   */
  const shown = results !== null ? results : active
  const follow = useFollowSet(shown.map((p) => p.address))

  useEffect(() => {
    let alive = true

    fetchActiveProfiles()
      .then((people) => {
        if (!alive) return
        setActive(people)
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
  }, [])

  /*
   * Searched when asked rather than on every keystroke.
   *
   * A query per character would be a query per character - and a search that
   * fires while somebody is still typing shows them results for half a word,
   * which reads as "no such person" right up until it does not.
   */
  const search = useCallback(
    async (event) => {
      event.preventDefault()

      if (!term.trim()) {
        setResults(null)
        return
      }

      setError(null)
      try {
        setResults(await searchProfiles(term))
      } catch (err) {
        setError(err.message)
      }
    },
    [term],
  )

  /*
   * Run the handed-over search once, on arrival.
   *
   * Without this the box is filled in and nothing has happened, which reads
   * as a search that found nobody - the exact wrong answer to "looking for a
   * person?". The parent is told it has been used so the term is not handed
   * over again the next time this panel mounts.
   */
  const handedOver = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (handedOver.current || !initialTerm?.trim()) return
    handedOver.current = true

    /*
     * Guarded by whether the panel is still mounted, not by this effect's own
     * cleanup. Telling the parent the term was used clears it, which changes
     * `initialTerm`, which runs the cleanup - so a flag set there was flipped
     * before the search could answer and the results it came back with were
     * thrown away every time.
     */
    searchProfiles(initialTerm)
      .then((people) => mounted.current && setResults(people))
      .catch((err) => mounted.current && setError(err.message))

    onUsedInitialTerm?.()
  }, [initialTerm, onUsedInitialTerm])

  const { suggestions } = useFollowSuggestions()

  return (
    <div className="discover">
      <form className="discover-search" onSubmit={search}>
        <Search size={14} className="discover-search-icon" aria-hidden="true" />
        <input
          className="discover-input"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value)
            // Clearing the box clears the results, so an empty search box
            // never sits above somebody else's search.
            if (!e.target.value.trim()) setResults(null)
          }}
          placeholder="Search names"
          aria-label="Search for people by name"
          maxLength={32}
        />
        <button type="submit" className="chat-send">
          Search
        </button>
      </form>

      {(error || follow.error) && (
        <p className="chat-error" role="alert">
          {error || follow.error}
        </p>
      )}

      {results !== null ? (
        <section className="discover-section">
          <h2 className="discover-title font-mono">
            <Search size={12} />
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </h2>

          {results.length === 0 ? (
            /* Said rather than shown as emptiness, and it names the reason:
               only handles are searched, so somebody who never set one cannot
               be found this way. */
            <p className="chat-empty">
              Nobody by that name. Only accounts that have set a display name can
              be found here.
            </p>
          ) : (
            results.map((profile) => (
              <PersonCard
                key={profile.address}
                profile={profile}
                onOpenProfile={onOpenProfile}
                following={follow.isFollowing(profile.address)}
                canFollow={follow.canFollow(profile.address)}
                busy={follow.isBusy(profile.address)}
                onToggle={follow.toggle}
              />
            ))
          )}
        </section>
      ) : (
        <>
        {/*
          Suggestions from what this reader has actually done, above the list
          of who is here.

          Above, because it is the better answer when there is one - somebody
          whose posts you reacted to and never followed is a fact about you
          rather than a guess. And absent entirely rather than padded when
          there is nothing: a reader with no history gets no suggestions and
          the list below, which is what a new account needs. See
          src/services/discover.js, which argues that recency beats popularity
          on a site this young, and src/utils/followSuggestions.js, which
          reads no popularity signal at all for the same reason.
        */}
        {suggestions.length > 0 && (
          <section className="discover-section">
            <h2 className="discover-title font-mono">
              <Sparkles size={12} />
              Because of what you read
            </h2>

            {suggestions.map(({ address, profile, reason }) => (
              <PersonCard
                key={address}
                profile={profile}
                onOpenProfile={onOpenProfile}
                following={follow.isFollowing(address)}
                canFollow={follow.canFollow(address)}
                busy={follow.isBusy(address)}
                onToggle={follow.toggle}
                /* Why this person, in words. A suggestion that cannot say why
                   is one nobody should act on - which is the opposite call
                   from a ranked post, where time explains most of them. */
                note={reason}
              />
            ))}
          </section>
        )}

        <section className="discover-section">
          <h2 className="discover-title font-mono">
            <Users size={12} />
            Recently active
          </h2>

          {status === 'loading' && (
            <p className="chat-notice">
              <Loader2 size={15} className="chat-spin" />
              <span>Looking for people</span>
            </p>
          )}

          {status === 'failed' && (
            <p className="chat-notice">
              <AlertTriangle size={15} />
              <span>{error || 'Could not load anyone right now.'}</span>
            </p>
          )}

          {status === 'ready' && active.length === 0 && (
            <p className="chat-empty">
              Nobody has posted yet. Be the first and you will show up here.
            </p>
          )}

          {status === 'ready' &&
            active.map((profile) => (
              <PersonCard
                key={profile.address}
                profile={profile}
                onOpenProfile={onOpenProfile}
                following={follow.isFollowing(profile.address)}
                canFollow={follow.canFollow(profile.address)}
                busy={follow.isBusy(profile.address)}
                onToggle={follow.toggle}
              />
            ))}
        </section>
        </>
      )}
    </div>
  )
}
