import { useState, useEffect, useMemo, useRef } from 'react'
import { FEATURES } from '../config/features'
import {
  User, Save, LogIn, LogOut,
  ShieldCheck, Volume2, VolumeX, Eye, EyeOff,
  Zap, CheckCircle2, Radio,
  FileText, Mail, Camera, Loader2, Trash2, Lock,
  Link2, MessagesSquare, UserRound, ImageIcon,
} from 'lucide-react'
import { useUserProfile } from '../context/UserProfileContext'
import { useSiweAuth } from '../context/SiweAuthContext'
import {
  fileToAvatarDataUrl,
  fileToBannerDataUrl,
  isSafeAvatarUrl,
  isSafeAvatarSrc,
  ACCEPT_ATTRIBUTE,
} from '../utils/avatarImage'
import {
  fetchMyProfile,
  saveMyProfile,
  uploadMyAvatar,
  removeAvatar,
  uploadMyBanner,
  removeBanner,
  setShowHoldings,
} from '../services/profile'
import { MAX_LINKS, normaliseLink } from '../utils/profileFields'
import { hasSupabase } from '../config/supabase'
import { useMutes } from '../hooks/useMutes'
import { formatAddress } from '../utils/formatters'

function ToggleSwitch({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`profile-toggle-switch${checked ? ' active' : ''}`}
      onClick={onChange}
    >
      <span className="profile-toggle-thumb" />
    </button>
  )
}

/**
 * Field limits.
 *
 * Unbounded fields accepted 20,000 characters, which fills the browser's
 * storage quota, breaks any layout that renders them, and becomes an abuse
 * vector the moment profiles are public and server-backed. Enforced in the
 * change handler as well as via maxLength, because the attribute does not
 * cover every paste path and does nothing for a value read back from storage.
 */
const LIMITS = {
  displayName: 40,
  username: 20,
  email: 254, // RFC 5321 maximum
  bio: 160,
  // Well under the 500 normaliseLink refuses at. A URL this long in a profile
  // card is a tracking parameter train, not a link somebody meant to share.
  link: 200,
}

/** Three empty boxes, which is what an account with no links looks like. */
const EMPTY_LINKS = Array.from({ length: MAX_LINKS }, () => '')

const clamp = (value, max) => String(value ?? '').slice(0, max)

function FormField({ label, hint, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{
          fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 800,
          letterSpacing: '1px', textTransform: 'uppercase', color: 'rgba(255,255,255,0.48)',
        }}>
          {label}
        </span>
        {hint && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
            {hint}
          </span>
        )}
      </div>
      {children}
    </div>
  )
}

function StyledInput({ icon: Icon, rightSlot, ...props }) {
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      {Icon && (
        <Icon size={14} style={{ position: 'absolute', left: 13, color: 'rgba(255,255,255,0.28)', pointerEvents: 'none' }} />
      )}
      <input
        style={{
          width: '100%', height: 40,
          padding: Icon ? '0 14px 0 38px' : '0 14px',
          paddingRight: rightSlot ? 40 : 14,
          borderRadius: 10, background: 'rgba(8,12,20,0.8)',
          border: '1px solid rgba(255,255,255,0.09)', color: '#f0f4f8',
          fontFamily: 'var(--font-mono)', fontSize: 12.5, outline: 'none', transition: 'all 0.2s ease',
        }}
        onFocus={e => { e.target.style.borderColor = 'var(--pulse-cyan)'; e.target.style.boxShadow = '0 0 0 3px rgba(0,229,255,0.1)' }}
        onBlur={e => { e.target.style.borderColor = 'rgba(255,255,255,0.09)'; e.target.style.boxShadow = 'none' }}
        {...props}
      />
      {rightSlot && (
        <div style={{ position: 'absolute', right: 10, display: 'flex', alignItems: 'center' }}>
          {rightSlot}
        </div>
      )}
    </div>
  )
}

function SectionCard({ icon: Icon, iconColor = 'var(--pulse-cyan)', title, subtitle, children, noPadding, className = '' }) {
  return (
    <div className={`profile-section-card ${className}`}>
      <div className="profile-card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="profile-card-icon-badge">
            <Icon size={15} style={{ color: iconColor }} />
          </div>
          <div>
            <h3 className="profile-card-title">{title}</h3>
            <p className="profile-card-subtitle">{subtitle}</p>
          </div>
        </div>
      </div>
      {noPadding ? children : <div className="profile-card-form">{children}</div>}
    </div>
  )
}

export default function ProfileView({ onOpenPublicProfile }) {
  // Wallet sign-in replaced the password vault. The rest of this view still
  // reads from the local profile store; wiring it to the backend is the next
  // step, so `currentUser` is shaped from the session for now.
  const { account, isSignedIn, signIn, signOut } = useSiweAuth()
  // Memoised on the address: built inline it was a new object every render,
  // which re-ran the sync effect below on every pass.
  const currentUser = useMemo(
    () => (account ? { username: account.slice(2, 8), displayName: null, email: null } : null),
    [account]
  )
  const isAuthenticated = isSignedIn
  const openAuthModal = signIn
  const { profile, preferences, updateProfile, updatePreferences, triggerSound } = useUserProfile()

  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [links, setLinks] = useState(EMPTY_LINKS)
  const fileInputRef = useRef(null)

  /*
   * The picture the chat is currently showing, or null.
   *
   * Held apart from `avatarUrl` because they are two different things that
   * happen to look alike. `avatarUrl` is the picture on this device; this is
   * the one published to everybody, which is a decision somebody made rather
   * than a consequence of having saved a form. Conflating them is how a
   * picture someone set months ago, before this feature existed, gets
   * published by the next save they make for an unrelated reason.
   */
  const [published, setPublished] = useState(null)
  const [publishBusy, setPublishBusy] = useState(false)

  /*
   * The banner, which is simpler than the avatar and deliberately so.
   *
   * An avatar has a local copy that predates this feature, so it needs a
   * separate "published" state and a decision about when to push it. A banner
   * has only ever existed on the server, so picking one publishes it and there
   * is nothing to keep in step.
   */
  /*
   * Did the server's copy of this profile actually arrive?
   *
   * It matters because of the links, which exist only on the server. When the
   * read failed this form held the empty set it starts with, and Save sent
   * that empty set as the new truth - so a database hiccup while somebody
   * opened this page, followed by them changing their display name, silently
   * deleted every link they had. The write endpoint leaves out what a request
   * does not mention, so not knowing is a reason to say nothing about links
   * rather than to assert there are none.
   */
  const [serverLoaded, setServerLoaded] = useState(false)

  const [banner, setBanner] = useState(null)
  const [bannerBusy, setBannerBusy] = useState(false)
  const [bannerError, setBannerError] = useState('')

  /*
   * Whether this account shows its token holdings on its public page.
   *
   * Written the moment the switch moves rather than on Save, unlike every
   * other field on this form. That is deliberate and it is the one exception:
   * the rest of this form is a draft until Save, and a draft is exactly what
   * a privacy switch must not be. Somebody who turns this off and closes the
   * tab has turned it off. Somebody who turns it on and walks away has
   * published - and has been told so, which is the other half of it.
   */
  /*
   * The mute list, held here so the form can offer a way out of it.
   *
   * One request for the whole list, like every other set in this app - and the
   * only place it is drawn with names and pictures, which is why the hook
   * returns both shapes.
   */
  const mutes = useMutes()

  const [holdingsPublic, setHoldingsPublic] = useState(false)
  const [holdingsBusy, setHoldingsBusy] = useState(false)
  const [holdingsError, setHoldingsError] = useState('')
  const bannerInputRef = useRef(null)

  // Whether publishing is possible at all here. On a deployment with no
  // database the chat is not offered, so neither is this.
  const canPublish = isSignedIn && hasSupabase

  useEffect(() => {
    if (!canPublish) {
      setPublished(null)
      return undefined
    }

    let active = true
    fetchMyProfile()
      .then((server) => {
        if (!active) return
        setServerLoaded(true)
        setPublished(server.avatarUrl || null)
        setBanner(server.bannerUrl || null)
        // Against `true` rather than truthy, so a row written before 0019 ran
        // - where the column reads as null - is off rather than ambiguous.
        setHoldingsPublic(server.showHoldings === true)
        // The server is the authority on links, since they only exist there.
        const saved = (server.links || []).map((l) => l.url)
        setLinks([...saved, ...EMPTY_LINKS].slice(0, MAX_LINKS))
      })
      /*
       * Still no page-level banner: somebody who came here to change their
       * slippage does not need an alert about the chat. But it is no longer
       * silent either - the links field says so, because that is the one part
       * of this form a failed read would otherwise quietly destroy.
       */
      .catch(() => {
        if (active) setServerLoaded(false)
      })

    return () => {
      active = false
    }
  }, [canPublish])

  /**
   * Read a picked file, shrink it, and hold it until Save.
   *
   * Nothing is written on pick: a picture the user has not saved should not
   * survive navigating away, and the rest of the form works the same way.
   */
  const pickAvatar = async (event) => {
    const file = event.target.files?.[0]
    // Reset the input so picking the same file twice still fires a change.
    event.target.value = ''
    if (!file) return

    setAvatarError('')
    setAvatarBusy(true)
    const { dataUrl, error } = await fileToAvatarDataUrl(file)
    setAvatarBusy(false)

    if (error) {
      setAvatarError(error)
      return
    }
    setAvatarUrl(dataUrl)
  }
  const [saveMsg, setSaveMsg] = useState(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    // The saved profile wins over anything derived from the address. Reading
    // the session stub first silently replaced a saved username with the hex
    // fragment on every load, so an edited handle never survived a reload.
    setDisplayName(clamp(profile.displayName || currentUser?.displayName || '', LIMITS.displayName))
    setUsername(clamp(profile.username || currentUser?.username || '', LIMITS.username))
    setEmail(clamp(profile.email || currentUser?.email || '', LIMITS.email))
    setBio(clamp(profile.bio || '', LIMITS.bio))
    // Storage is hand-editable, so what comes back is untrusted: only an image
    // data URL is allowed to reach an <img src>.
    setAvatarUrl(isSafeAvatarUrl(profile.avatarUrl) ? profile.avatarUrl : '')
  }, [profile, currentUser])

  const initials = (displayName || username || 'PT').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
  const displayedName = displayName || currentUser?.displayName || 'Pulse Trader'
  const displayedHandle = username || currentUser?.username || 'pulse_degen'

  const saveProfile = async e => {
    e?.preventDefault()
    setIsSaving(true)
    setAvatarError('')

    const name = displayName.trim() || 'Pulse Trader'
    const text = bio.trim()

    updateProfile({
      displayName: name,
      username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') || 'pulse_degen',
      email: email.trim(),
      bio: text,
      avatarUrl,
    })

    let message = 'Saved on this device'

    if (canPublish) {
      try {
        /*
         * The name, the bio and the links go up together, always as a set.
         * Sending only what changed would mean the endpoint could not tell a
         * field left alone from one cleared, and the reading it would have to
         * pick - absent means unchanged - makes deleting a bio impossible.
         *
         * The email is deliberately not among them. It is the one thing on
         * this form nobody else is meant to see, and this request writes to a
         * table any visitor can read.
         */
        /*
         * Links are mentioned only when we know what they were. The endpoint
         * writes a field when the request names it and leaves it alone when it
         * does not, which is exactly the distinction needed here: having failed
         * to read somebody's links is not the same as their having none.
         */
        await saveMyProfile({
          handle: name,
          avatarId: profile.avatarId || null,
          bio: text,
          ...(serverLoaded ? { links: links.filter(Boolean) } : {}),
        })
        message = 'Saved and published'
      } catch (err) {
        // Said out loud. A handle somebody else has taken is the common case
        // and the person can do something about it.
        setAvatarError(err.message)
        message = 'Saved on this device'
      }

      /*
       * The published picture follows the local one only when it was already
       * published. Somebody who has not shown their face in the chat does not
       * start doing so because they saved a slippage preference.
       */
      if (published && avatarUrl !== profile.avatarUrl) {
        try {
          if (avatarUrl) setPublished(await uploadMyAvatar(avatarUrl))
          else {
            await removeAvatar()
            setPublished(null)
          }
        } catch (err) {
          setAvatarError(err.message)
        }
      }
    }

    triggerSound('success')
    setSaveMsg(message)
    setTimeout(() => { setSaveMsg(null); setIsSaving(false) }, 2500)
  }

  /**
   * Pick a banner, crop it and publish it in one go.
   *
   * Unlike the avatar there is no "save later" step: the file is cropped in
   * the browser, sent, and the page shows what the server now holds. A banner
   * has no meaning on this device alone - it exists to be the top of a public
   * page - so holding one locally would be storing something that does
   * nothing until it is published anyway.
   */
  const pickBanner = async (event) => {
    const file = event.target.files?.[0]
    // Reset, so picking the same file twice still fires a change.
    event.target.value = ''
    if (!file) return

    setBannerError('')
    setBannerBusy(true)

    const { dataUrl, error } = await fileToBannerDataUrl(file)
    if (error) {
      setBannerError(error)
      setBannerBusy(false)
      return
    }

    try {
      setBanner(await uploadMyBanner(dataUrl))
    } catch (err) {
      setBannerError(err.message)
    } finally {
      setBannerBusy(false)
    }
  }

  /*
   * Show or hide holdings, written immediately.
   *
   * Moved optimistically so the switch does not sit still while a request is
   * in flight, and put back if the write fails - a privacy control that
   * appears to have changed and has not is the worst version of this.
   */
  const toggleHoldings = async (next) => {
    setHoldingsError('')
    setHoldingsPublic(next)
    setHoldingsBusy(true)
    try {
      await setShowHoldings(next)
    } catch (err) {
      setHoldingsPublic(!next)
      setHoldingsError(err.message)
    } finally {
      setHoldingsBusy(false)
    }
  }

  const clearBanner = async () => {
    setBannerError('')
    setBannerBusy(true)
    try {
      await removeBanner()
      setBanner(null)
    } catch (err) {
      setBannerError(err.message)
    } finally {
      setBannerBusy(false)
    }
  }

  /**
   * Show this picture in the chat, or stop showing it.
   *
   * Its own control rather than part of Save, because it is its own decision.
   * Everything else on this form is between somebody and their browser; this
   * puts a photograph on a public CDN, beside every message they have posted,
   * for anybody who opens a room. That deserves a button that says so.
   *
   * It is also not undoable in the way the rest of the form is. Hiding it
   * deletes the file, but not any copy made while it was up.
   */
  const togglePublished = async () => {
    setAvatarError('')
    setPublishBusy(true)
    try {
      if (published) {
        await removeAvatar()
        setPublished(null)
      } else {
        setPublished(await uploadMyAvatar(avatarUrl))
      }
    } catch (err) {
      setAvatarError(err.message)
    } finally {
      setPublishBusy(false)
    }
  }


  return (
    <div className="profile-page-frame">
      <div className="profile-page-shell">

        <div className="profile-hero-card">
          <div className="profile-hero-content">
            <div className="profile-avatar-badge">
              <div className="profile-avatar-glow-ring" />
              {isAuthenticated && avatarUrl ? (
                <img className="profile-avatar-img" src={avatarUrl} alt="" />
              ) : (
                <span className="profile-avatar-text">
                  {isAuthenticated ? initials : <Lock size={20} />}
                </span>
              )}

              {/* Editing a picture is only offered to the account that owns
                  it; signed out there is nothing here to change. */}
              {isAuthenticated && (
                <>
                  <button
                    type="button"
                    className="profile-avatar-edit"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={avatarBusy}
                    aria-label={avatarUrl ? 'Change profile picture' : 'Add profile picture'}
                    title={avatarUrl ? 'Change profile picture' : 'Add profile picture'}
                  >
                    {avatarBusy ? <Loader2 size={13} className="tch-spin" /> : <Camera size={13} />}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPT_ATTRIBUTE}
                    onChange={pickAvatar}
                    className="visually-hidden-input"
                    tabIndex={-1}
                  />
                </>
              )}
            </div>
            <div className="profile-identity-col">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h1 className="profile-display-name">
                  {isAuthenticated ? displayedName : 'Signed out'}
                </h1>
                {/* Only claimed while a wallet signature actually backs it.
                    Shown unconditionally, it told signed-out visitors their
                    wallet was verified when no wallet was connected at all. */}
                {isAuthenticated ? (
                  <span className="profile-status-badge"><ShieldCheck size={9} /> Wallet Verified</span>
                ) : (
                  <span className="profile-status-badge is-muted">Not signed in</span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {/* Handle and bio are the person's own details, so they leave
                    the screen with the session rather than lingering for
                    whoever is at the machine next. */}
                {isAuthenticated && (
                  <>
                    <span className="profile-handle-sub">@{displayedHandle}</span>
                    <span className="profile-dot-separator">·</span>
                  </>
                )}
                <span className="profile-network-sub"><Radio size={10} style={{ marginRight: 4 }} />PulseChain · 369</span>
              </div>
              {isAuthenticated && bio && (
                <p style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--text-secondary)', fontStyle: 'italic', margin: 0 }}>
                  &ldquo;{bio}&rdquo;
                </p>
              )}

              {isAuthenticated && avatarUrl && (
                <button
                  type="button"
                  className="profile-avatar-remove"
                  onClick={() => { setAvatarUrl(''); setAvatarError('') }}
                >
                  <Trash2 size={11} />
                  Remove picture
                </button>
              )}

              {/* Offered whenever there is something to publish or something
                  already published - the second half matters, because hiding
                  has to stay reachable after the local copy is cleared. */}
              {canPublish && (avatarUrl || published) && (
                <div className="profile-publish-row">
                  <button
                    type="button"
                    className={`profile-publish-btn${published ? ' is-live' : ''}`}
                    onClick={togglePublished}
                    disabled={publishBusy || (!published && !avatarUrl)}
                  >
                    {publishBusy ? (
                      <Loader2 size={11} className="tch-spin" />
                    ) : published ? (
                      <EyeOff size={11} />
                    ) : (
                      <MessagesSquare size={11} />
                    )}
                    {published ? 'Hide from chat' : 'Show in chat'}
                  </button>

                  <span className="profile-publish-note">
                    {published
                      ? 'Everyone in the rooms can see this picture.'
                      : 'This picture stays on this device until you publish it.'}
                  </span>
                </div>
              )}

              {avatarError && (
                <p className="profile-avatar-error" role="alert">{avatarError}</p>
              )}
            </div>
          </div>
          {/* The round trip closed. These settings produce a page, and until
              now nothing on this screen said so or led to it. */}
          {isAuthenticated && onOpenPublicProfile && (
            <button type="button" className="profile-view-public" onClick={onOpenPublicProfile}>
              <UserRound size={13} />
              View my public profile
            </button>
          )}

          <div className="profile-hero-actions">
            {!isAuthenticated ? (
              <button className="btn-sm btn-glow-pulse" onClick={() => openAuthModal('signin')}><LogIn size={13} />Sign In</button>
            ) : (
              <button className="btn-sm" style={{ background: 'rgba(244,63,94,0.1)', border: '1px solid rgba(244,63,94,0.3)', color: 'var(--pulse-red)' }} onClick={signOut}><LogOut size={13} />Sign Out</button>
            )}
          </div>
        </div>

        <div className="profile-cards-grid">

          {/* Full width now that the security card it used to sit beside has
              gone with password sign-in. */}
          {isAuthenticated ? (
            <SectionCard className="profile-cards-grid-full" icon={User} iconColor="var(--pulse-cyan)" title="Identity & Profile" subtitle="Your public trader persona on PulseChain">
              <form onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <FormField label="Display Name">
                  <StyledInput icon={User} type="text" maxLength={LIMITS.displayName} value={displayName} onChange={e => setDisplayName(clamp(e.target.value, LIMITS.displayName))} placeholder="e.g. Satoshi Whale" required />
                </FormField>
                <FormField label="Username" hint="a–z 0–9 _">
                  <StyledInput type="text" maxLength={LIMITS.username} value={username} onChange={e => setUsername(clamp(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''), LIMITS.username))} placeholder="pulse_whale" required />
                </FormField>
                <FormField label="Email Address" hint="Optional">
                  <StyledInput icon={Mail} type="email" maxLength={LIMITS.email} value={email} onChange={e => setEmail(clamp(e.target.value, LIMITS.email))} placeholder="name@domain.com" />
                </FormField>
                <FormField label="Trader Bio" hint="Optional">
                  <StyledInput icon={FileText} type="text" maxLength={LIMITS.bio} value={bio} onChange={e => setBio(clamp(e.target.value, LIMITS.bio))} placeholder="e.g. PulseChain LP provider & swing trader" />
                </FormField>
                {/*
                  Links are shown on the profile card in the chat, which is
                  why the hint says https rather than leaving somebody to
                  discover it when one silently fails to save. Anything that
                  is not an https URL is dropped on the way to the server; the
                  rest are kept, so one bad line does not cost the others.

                  What the reader sees is the host, never a label - that is
                  enforced in normaliseLink and is the reason a link here
                  cannot be made to read as somewhere it does not go.
                */}
                {/*
                  Its own control, outside the save flow, because a banner is
                  not a field. Picking one uploads it - there is nothing to
                  hold locally, since a banner exists only to be the top of a
                  public page.
                */}
                {canPublish && (
                  <FormField label="Profile Banner" hint="Shown across the top of your page">
                    <div className="banner-edit">
                      <div
                        className={`banner-preview ${banner ? 'has-image' : ''}`}
                        style={
                          isSafeAvatarSrc(banner)
                            ? { backgroundImage: `url(${JSON.stringify(banner)})` }
                            : undefined
                        }
                      >
                        {!banner && (
                          <span className="banner-preview-empty font-mono">
                            No banner - your page uses a pattern from your address
                          </span>
                        )}
                      </div>

                      <div className="banner-actions">
                        <button
                          type="button"
                          className="banner-upload-btn"
                          onClick={() => bannerInputRef.current?.click()}
                          disabled={bannerBusy}
                        >
                          {bannerBusy ? (
                            <Loader2 size={12} className="tch-spin" />
                          ) : (
                            <ImageIcon size={12} />
                          )}
                          {bannerBusy ? 'Working' : banner ? 'Replace banner' : 'Upload banner'}
                        </button>

                        {banner && !bannerBusy && (
                          <button
                            type="button"
                            className="profile-avatar-remove"
                            onClick={clearBanner}
                          >
                            <Trash2 size={11} />
                            Remove
                          </button>
                        )}

                        <input
                          ref={bannerInputRef}
                          type="file"
                          accept={ACCEPT_ATTRIBUTE}
                          onChange={pickBanner}
                          className="visually-hidden-input"
                          tabIndex={-1}
                        />
                      </div>

                      {bannerError && (
                        <p className="profile-avatar-error" role="alert">
                          {bannerError}
                        </p>
                      )}

                      <p className="banner-note">
                        Cropped to 1200 by 400 in your browser before it is sent, so
                        nothing but the visible band leaves this device. It is public
                        the moment it uploads.
                      </p>
                    </div>
                  </FormField>
                )}

                {canPublish && (
                  <FormField
                    label="Profile Links"
                    hint={
                      serverLoaded
                        ? `Up to ${MAX_LINKS} · https only · shown in chat`
                        : 'Your published links could not be loaded, so saving will leave them as they are.'
                    }
                  >
                    <div className="profile-links-stack">
                      {links.map((value, i) => (
                        <StyledInput
                          key={i}
                          icon={Link2}
                          type="url"
                          inputMode="url"
                          maxLength={LIMITS.link}
                          value={value}
                          onChange={e => setLinks(prev => prev.map((v, j) => (j === i ? clamp(e.target.value, LIMITS.link) : v)))}
                          placeholder="https://example.com"
                          aria-invalid={Boolean(value) && !normaliseLink(value)}
                        />
                      ))}
                    </div>
                  </FormField>
                )}

                {canPublish && (
                  <FormField
                    label="Show my holdings"
                    hint="Off unless you turn it on · saves immediately"
                  >
                    <div className="profile-holdings-toggle">
                      <label className="profile-holdings-switch">
                        <input
                          type="checkbox"
                          checked={holdingsPublic}
                          disabled={holdingsBusy}
                          onChange={(e) => toggleHoldings(e.target.checked)}
                        />
                        <span>
                          {holdingsPublic
                            ? 'Anyone can see what this wallet holds'
                            : 'Nobody can see what this wallet holds here'}
                        </span>
                      </label>

                      {/*
                        Said in full, once, at the point of decision.

                        The honest framing matters more here than anywhere else
                        on this form. Balances are already public - a block
                        explorer shows anybody's to anybody - so this switch
                        does not make them secret and must not imply it does.
                        What it controls is whether they are reachable by name
                        rather than only by address, which is the part that
                        actually changes somebody's exposure. And turning it
                        off later cannot unsee what was already seen.
                      */}
                      <p className="profile-field-note">
                        Your balances are already on the chain, where anyone with
                        your address can read them. This only decides whether
                        they are shown on your page, next to your name - which
                        is what makes them findable by people who have never
                        seen your address. You can turn it off at any time;
                        that hides the panel, it does not un-see anything.
                      </p>

                      {holdingsError && (
                        <p className="chat-error" role="alert">
                          {holdingsError}
                        </p>
                      )}
                    </div>
                  </FormField>
                )}

                {/*
                  Who this reader has muted, listed where they can undo it.

                  Here rather than on a screen of its own, because a mute is
                  invisible by design: nothing on the site ever mentions it
                  again, the muted account is never told, and the posts simply
                  stop arriving. That is what makes it the right tool - and it
                  means a mute somebody set six weeks ago and forgot has no
                  other way of being found. A control with no way back is not a
                  preference, it is a trap.

                  Not behind `canPublish`. Muting needs no handle and no
                  profile worth publishing; somebody who has only ever read the
                  site is exactly who mutes first.
                */}
                {mutes.people.length > 0 && (
                  <FormField
                    label="Muted accounts"
                    hint="Only you can see this list · they are not told"
                  >
                    <ul className="profile-muted-list">
                      {mutes.people.map((person) => (
                        <li key={person.address} className="profile-muted-row">
                          <span className="font-mono" title={person.address}>
                            {person.handle || formatAddress(person.address)}
                          </span>
                          <button
                            type="button"
                            className="xp-button"
                            onClick={() => mutes.toggle?.(person.address, false)}
                          >
                            Unmute
                          </button>
                        </li>
                      ))}
                    </ul>

                    {mutes.error && (
                      <p className="chat-error" role="alert">
                        {mutes.error}
                      </p>
                    )}
                  </FormField>
                )}

                <div className="profile-form-action-row">
                  <button type="submit" className="profile-save-btn" disabled={isSaving}><Save size={14} />{isSaving ? 'Saving…' : 'Save Changes'}</button>
                  {saveMsg && <span className="profile-success-chip animate-fade-in"><CheckCircle2 size={12} />{saveMsg}</span>}
                </div>
              </form>
            </SectionCard>
          ) : (
            /* Signed out, the form is not merely disabled but absent - a
               disabled field still shows whose details it holds, which is
               exactly what should leave the screen with the session. */
            <div className="profile-locked-card profile-cards-grid-full">
              <Lock size={20} />
              <h3>Your profile is hidden</h3>
              <p>
                Sign in with your wallet to view and edit your profile. Nothing
                is shown here while you are signed out.
              </p>
              <button type="button" className="btn-sm btn-glow-pulse" onClick={() => openAuthModal('signin')}>
                <LogIn size={13} />
                Sign in with wallet
              </button>
            </div>
          )}


          <div className="profile-cards-grid-full">
            {/*
              Slippage and gas priority are settings for a swap, and there is
              no swap while `dexSwapLive` is off. Offering them anyway asked
              people to tune something that does nothing. They come back with
              the flag; sound and privacy apply everywhere and stay.
            */}
            <SectionCard
              icon={Zap}
              iconColor="var(--pulse-green)"
              title={FEATURES.dexSwapLive ? 'Trading Preferences' : 'Preferences'}
              subtitle={FEATURES.dexSwapLive ? 'Global swap and DEX engine settings' : 'Sound and privacy, on this device'}
              noPadding
            >
              <div className="profile-prefs-list">
                {FEATURES.dexSwapLive && (
                <div className="profile-pref-row">
                  <div className="profile-pref-label-col">
                    <span className="profile-pref-title">Slippage Tolerance</span>
                    <p className="profile-pref-desc">Applied to all DEX aggregator swaps</p>
                  </div>
                  <div className="profile-slippage-pills">
                    {['0.5','1.0','2.5','5.0'].map(val => (
                      <button key={val} type="button" className={`profile-slippage-pill${preferences.slippage === val ? ' active' : ''}`} onClick={() => { updatePreferences({ slippage: val }); triggerSound('click') }}>{val}%</button>
                    ))}
                  </div>
                </div>
                )}
                <div className="profile-pref-row">
                  <div style={{ display:'flex', alignItems:'center', gap:10, flex:1 }}>
                    {preferences.soundFxEnabled ? <Volume2 size={15} style={{ color:'var(--pulse-cyan)' }} /> : <VolumeX size={15} style={{ color:'var(--text-muted)' }} />}
                    <div className="profile-pref-label-col">
                      <span className="profile-pref-title">Audio Cues & Sound FX</span>
                      <p className="profile-pref-desc">Cyber feedback for trades and actions</p>
                    </div>
                  </div>
                  <ToggleSwitch checked={!!preferences.soundFxEnabled} onChange={() => { updatePreferences({ soundFxEnabled: !preferences.soundFxEnabled }); triggerSound('toggle') }} />
                </div>
                <div className="profile-pref-row">
                  <div style={{ display:'flex', alignItems:'center', gap:10, flex:1 }}>
                    {preferences.privacyMode ? <EyeOff size={15} style={{ color:'var(--pulse-purple)' }} /> : <Eye size={15} style={{ color:'var(--text-muted)' }} />}
                    <div className="profile-pref-label-col">
                      <span className="profile-pref-title">Privacy Mode</span>
                      <p className="profile-pref-desc">Masks USD balances and amounts app-wide</p>
                    </div>
                  </div>
                  <ToggleSwitch checked={!!preferences.privacyMode} onChange={() => { updatePreferences({ privacyMode: !preferences.privacyMode }); triggerSound('toggle') }} />
                </div>
                {FEATURES.dexSwapLive && (
                <div className="profile-pref-row">
                  <div style={{ display:'flex', alignItems:'center', gap:10, flex:1 }}>
                    <Zap size={15} style={{ color:'var(--pulse-yellow)' }} />
                    <div className="profile-pref-label-col">
                      <span className="profile-pref-title">Fast Gas Priority</span>
                      <p className="profile-pref-desc">Auto-suggests high-priority gas in volatile markets</p>
                    </div>
                  </div>
                  <ToggleSwitch checked={!!preferences.fastGasPriority} onChange={() => { updatePreferences({ fastGasPriority: !preferences.fastGasPriority }); triggerSound('toggle') }} />
                </div>
                )}
              </div>
            </SectionCard>
          </div>

        </div>

        <div className="profile-security-footer">
          <ShieldCheck size={15} style={{ color:'var(--pulse-green)', flexShrink:0 }} />
          <span>
            {isAuthenticated ? (
              <>
                <strong>Signed in with your wallet.</strong> PulseDex never sees a
                private key and cannot move your funds — signing in only proves you
                control this address. Your name, bio and links are saved to your
                account and shown beside your messages in the chat. Your email
                stays on this device and is never published. A picture is shown
                to everyone only once you publish it.
              </>
            ) : (
              <>
                <strong>Signed out.</strong> Your profile details are hidden and stay
                on this device. Sign in with your wallet to view or edit them.
              </>
            )}
          </span>
        </div>

      </div>
    </div>
  )
}
