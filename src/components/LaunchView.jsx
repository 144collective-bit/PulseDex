import { useEffect, useId, useState } from 'react'
import { useAccount } from 'wagmi'
import { formatEther } from 'viem'
import { ArrowLeft, ImagePlus } from 'lucide-react'
import OutboundLink from './OutboundLink'
import TrenchTokenLogo from './TrenchTokenLogo'
import { useSiweAuth } from '../context/SiweAuthContext'
import { FEATURES, LAUNCH_OPEN, LAUNCH_TEST } from '../config/features'
import { useIsModerator } from '../hooks/useIsModerator'
import { useLaunch } from '../hooks/useLaunch'
import { usePulsechainGuard } from '../hooks/usePulsechainGuard'
import { usePlsPrice } from '../hooks/usePumpTires'
import { hideCoin, loadLaunches, useLaunchBook } from '../services/launchBook'
import { firstBuyOut } from '../services/launchTrade'
import { getTokenList } from '../services/pumptires'
import { parseAmountRaw } from '../services/swapFlow'
import { ACCEPT_ATTRIBUTE, fileToAvatarDataUrl } from '../utils/avatarImage'
import { explorerTxUrl } from '../utils/explorer'
import { formatCompactCount, formatTimeAgo, formatUsd } from '../utils/formatters'
import { MAX_NAME, MAX_SYMBOL, checkLaunch, fold } from '../utils/launchRules'
import '../styles/trenches.css'
import '../styles/token-hero.css'
import '../styles/desk.css'
import '../styles/launch.css'

const BLANK = { name: '', symbol: '', description: '', website: '', twitter: '', telegram: '' }
const BUYS = ['100000', '1000000', '5000000']
const SUPPLY = 1_000_000_000

const STATUS = {
  checking: () => 'Checking the coin, your balance and the contract…',
  sign: () => 'Confirm the launch in your wallet.',
  sending: (s) => `Launching ${s.coin.symbol}. Waiting for the chain…`,
  saving: (s) => `${s.coin.symbol} is live. Saving its picture and links…`,
  done: (s) => `${s.coin.symbol} is live${s.got ? `, and you hold ${formatCompactCount(Number(formatEther(s.got)))}` : ''}.`,
  unsaved: (s) => `${s.coin.symbol} is live, but its picture and links are not saved yet. ${s.message}`,
  unknown: () => 'Sent, but the chain has not answered yet. Check the transaction before launching again.',
  failed: (s) => s.message,
}

function Field({ label, hint, error, children }) {
  const id = useId()
  return (
    <div className="launch-field">
      <label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <p id={`${id}-error`} className="is-bad">{error}</p>}
    </div>
  )
}

/** How many pump.tires coins already use this symbol. Not a reason to stop, but worth knowing. */
function useTwins(symbol) {
  const [found, setFound] = useState({ symbol: '', count: 0 })
  useEffect(() => {
    if (!symbol) return undefined
    const wait = setTimeout(async () => {
      const { tokens } = await getTokenList('created_timestamp', { search: symbol, limit: 50 })
      setFound({ symbol, count: tokens.filter((t) => fold(t.symbol) === fold(symbol)).length })
    }, 500)
    return () => clearTimeout(wait)
  }, [symbol])
  return found.symbol === symbol ? found.count : 0
}

function Recent({ onOpenToken }) {
  const { launches } = useLaunchBook()
  const moderator = useIsModerator()
  const [address, setAddress] = useState('')
  const [note, setNote] = useState('')
  const hide = async (coin) => {
    if (!window.confirm(`Hide ${coin} on PulseDEX and delete its picture?`)) return
    try {
      await hideCoin(coin)
      setNote('Hidden. It can take a minute or two to disappear for everyone.')
      setAddress('')
      loadLaunches({ force: true })
    } catch (err) {
      setNote(err.message)
    }
  }
  if (!launches.length && !moderator) return null
  return (
    <section className="desk-panel launch-recent">
      <h3>Launched on PulseDEX</h3>
      <ul>
        {launches.slice(0, 20).map((c) => (
          <li key={c.address}>
            <button type="button" className="desk-row" onClick={() => onOpenToken(c.address)}>
              <TrenchTokenLogo address={c.address} symbol={c.symbol} size={32} />
              <span className="desk-row-id"><b>{c.symbol}</b><small>{c.name}</small></span>
              <small>{formatTimeAgo(Date.parse(c.createdAt) / 1000)}</small>
            </button>
            {moderator && <button type="button" className="desk-chip" onClick={() => hide(c.address)}>Hide</button>}
          </li>
        ))}
        {!launches.length && <li className="desk-note">No coins yet.</li>}
      </ul>
      {moderator && (
        <form className="launch-hide" onSubmit={(e) => { e.preventDefault(); hide(address.trim()) }}>
          <input aria-label="Address of a coin to hide" placeholder="Hide any coin by address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <button type="submit" className="desk-chip" disabled={!/^0x[0-9a-fA-F]{40}$/.test(address.trim())}>Hide</button>
        </form>
      )}
      {note && <p className="desk-note" role="status">{note}</p>}
    </section>
  )
}

export default function LaunchView({ onBack, onOpenToken, onOpenWalletModal }) {
  const { address } = useAccount()
  const auth = useSiweAuth()
  const guard = usePulsechainGuard()
  const { data: plsPrice } = usePlsPrice()
  const { state, busy, start, retry, forget, pending, dismiss } = useLaunch()

  const [draft, setDraft] = useState(BLANK)
  const [image, setImage] = useState(null)
  const [imageError, setImageError] = useState('')
  const [buy, setBuy] = useState('')
  const [promised, setPromised] = useState(false)
  const [touched, setTouched] = useState({})

  const { ok, errors, value } = checkLaunch(draft)
  const shown = (field) => (touched[field] ? errors[field] : undefined)
  const twins = useTwins(errors.symbol ? '' : value.symbol)
  const input = (field, props) => ({
    ...props,
    value: draft[field],
    disabled: busy,
    autoComplete: 'off',
    onChange: (e) => setDraft({ ...draft, [field]: e.target.value }),
    onBlur: () => setTouched({ ...touched, [field]: true }),
  })

  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const made = await fileToAvatarDataUrl(file)
    setImageError(made.error || '')
    if (made.dataUrl) setImage(made.dataUrl)
  }

  const buyRaw = buy ? parseAmountRaw(buy, 18) : 0n
  const out = buyRaw ? firstBuyOut(buyRaw) : 0n
  const coins = out ? Number(formatEther(out)) : 0
  const share = (coins / SUPPLY) * 100
  const signedIn = auth.isSignedIn && auth.account?.toLowerCase() === address?.toLowerCase()

  const missing = !ok ? 'Finish the details above'
    : !image ? 'Add a picture'
    : buyRaw === null ? 'Check the first buy'
    : out === null ? 'First buy is more than is on sale'
    : !promised ? 'Tick the box above'
    : null

  const press = async () => {
    const step = await start({ ...draft, name: value.name, symbol: value.symbol, image }, buy)
    if (step !== 'done') return
    // Cleared, so a second press cannot launch the same coin twice.
    setDraft(BLANK)
    setTouched({})
    setImage(null)
    setBuy('')
    setPromised(false)
  }

  let button
  if (!LAUNCH_OPEN) button = <button type="button" className="desk-go" disabled>Launching opens soon</button>
  else if (!address) button = <button type="button" className="desk-go" onClick={onOpenWalletModal}>Connect wallet</button>
  else if (guard.isWrongChain) button = <button type="button" className="desk-go" onClick={guard.switchToPulsechain}>Switch to PulseChain</button>
  else if (!signedIn) button = <button type="button" className="desk-go" disabled={auth.isBusy} onClick={auth.signIn}>{auth.isBusy ? 'Check your wallet…' : 'Sign in to launch'}</button>
  else button = <button type="button" className="desk-go is-buy" disabled={busy || Boolean(missing) || Boolean(pending)} onClick={press}>{busy ? 'Working…' : missing || `Launch ${value.symbol}`}</button>

  return (
    <div className="launch-page">
      <button type="button" className="token-page-back" onClick={onBack}><ArrowLeft size={15} /><span>Back to the board</span></button>
      <header>
        <h1>Launch a coin</h1>
        <p>Creates your coin on the pump.tires bonding curve, straight from your wallet.</p>
      </header>

      <div className="launch-grid">
        <section className="desk-panel launch-form" aria-label="Coin details">
          <div className="launch-top">
            <label className={`launch-picture ${image ? 'has-picture' : ''}`}>
              {image ? <img src={image} alt="Your coin's picture" /> : <><ImagePlus size={22} aria-hidden="true" /><span>Add a picture</span></>}
              <input type="file" accept={ACCEPT_ATTRIBUTE} onChange={pick} disabled={busy} aria-label="Coin picture" />
            </label>
            <div>
              <Field label="Name" error={shown('name')}>{(p) => <input {...input('name', p)} maxLength={MAX_NAME} placeholder="Moon Frog" />}</Field>
              <Field label="Symbol" error={shown('symbol')}>{(p) => <input {...input('symbol', p)} maxLength={MAX_SYMBOL} placeholder="FROG" />}</Field>
            </div>
          </div>
          {imageError && <p className="is-bad" role="alert">{imageError}</p>}
          {twins > 0 && <p className="desk-note">{twins >= 50 ? '50 or more' : twins} {twins === 1 ? 'coin' : 'coins'} on pump.tires already {twins === 1 ? 'uses' : 'use'} this symbol.</p>}
          <Field label="Description" hint="Optional" error={shown('description')}>{(p) => <textarea {...input('description', p)} rows={3} maxLength={300} />}</Field>
          <Field label="Website" hint="Optional" error={shown('website')}>{(p) => <input {...input('website', p)} inputMode="url" placeholder="https://" />}</Field>
          <div className="launch-pair">
            <Field label="X" hint="Optional" error={shown('twitter')}>{(p) => <input {...input('twitter', p)} placeholder="@handle" />}</Field>
            <Field label="Telegram" hint="Optional" error={shown('telegram')}>{(p) => <input {...input('telegram', p)} placeholder="t.me/group" />}</Field>
          </div>
        </section>

        <section className="desk-panel desk-ticket" aria-label="Launch">
          <label className="desk-amount">
            <span>Buy some first<em>Optional</em></span>
            <div>
              <input inputMode="decimal" placeholder="0" value={buy} disabled={busy} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setBuy(e.target.value)} />
              <b>PLS</b>
            </div>
          </label>
          <div className="desk-chips">
            {BUYS.map((b) => <button key={b} type="button" className="desk-chip" disabled={busy} aria-pressed={buy === b} onClick={() => setBuy(buy === b ? '' : b)}>{formatCompactCount(Number(b), 0)}</button>)}
          </div>
          <dl className="desk-checks">
            <div className="desk-check is-main"><dt>You get about</dt><dd>{coins ? `${formatCompactCount(coins)} ${value.symbol}` : '-'}</dd></div>
            <div className="desk-check"><dt>Share of all coins</dt><dd className={share >= 10 ? 'is-bad' : ''}>{coins ? `${share.toFixed(2)}%` : '-'}</dd></div>
            <div className="desk-check"><dt>Worth</dt><dd>{buyRaw && plsPrice ? formatUsd(Number(buy) * plsPrice) : '-'}</dd></div>
            <div className="desk-check"><dt>Total coins</dt><dd>1 billion</dd></div>
            <div className="desk-check"><dt>Fee</dt><dd>Gas, and 1% of a first buy to pump.tires</dd></div>
          </dl>
          <p className="desk-note">Your first buy happens in the same transaction as the launch, so nobody can buy before you.</p>

          <label className="launch-promise">
            <input type="checkbox" checked={promised} disabled={busy} onChange={(e) => setPromised(e.target.checked)} />
            <span>This is my own coin and it does not pose as another project. I know it can never be renamed or deleted, and its links cannot be changed here.</span>
          </label>

          {button}

          {state.step !== 'idle' && (
            <div className={`desk-status is-${state.step === 'unsaved' ? 'failed' : state.step}`} role="status">
              <span>{STATUS[state.step](state)}</span>
              {state.address && <button type="button" onClick={() => onOpenToken(state.address)}>Open its page</button>}
              {state.hash && <OutboundLink href={explorerTxUrl(state.hash)}>View transaction</OutboundLink>}
              {!busy && <button type="button" onClick={dismiss}>Dismiss</button>}
            </div>
          )}
          {pending && !busy && (
            <div className="desk-status">
              <span>{state.step !== 'unsaved' && `${pending.draft.symbol} was sent, but its picture and links are not saved. `}{signedIn && pending.wallet !== address.toLowerCase() ? 'Switch to the wallet that launched it.' : ''}</span>
              <button type="button" disabled={!signedIn} onClick={retry}>{signedIn ? 'Save them now' : 'Sign in to save them'}</button>
              <button type="button" onClick={() => window.confirm('Launch without this picture and these links? They cannot be brought back.') && forget()}>Discard them</button>
            </div>
          )}
          {auth.error && <p className="desk-note is-bad">{auth.error}</p>}
          {guard.switchError && <p className="desk-note is-bad">{guard.switchError}</p>}
          {LAUNCH_TEST && !FEATURES.launchpad && <p className="desk-note is-bad">Test mode. This launches a real coin with real money, and only moderator wallets can use it.</p>}
          <p className="desk-note">The picture and links show on PulseDEX. pump.tires will list the coin without them.</p>
        </section>

        <Recent onOpenToken={onOpenToken} />
      </div>
    </div>
  )
}
