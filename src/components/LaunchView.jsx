import { useEffect, useId, useState } from 'react'
import { useAccount } from 'wagmi'
import { formatEther } from 'viem'
import { ArrowLeft, ImagePlus } from 'lucide-react'
import OutboundLink from './OutboundLink'
import TrenchTokenLogo from './TrenchTokenLogo'
import { useSiweAuth } from '../context/SiweAuthContext'
import { NATIVE_PLS } from '../config/dex'
import { FEATURES, LAUNCH_OPEN, LAUNCH_TEST } from '../config/features'
import { useIsModerator } from '../hooks/useIsModerator'
import { useLaunch } from '../hooks/useLaunch'
import { usePulsechainGuard } from '../hooks/usePulsechainGuard'
import { usePlsPrice } from '../hooks/usePumpTires'
import { useGasPrice, useTokenBalance } from '../hooks/useTokenBalance'
import { hideCoin, loadLaunches, useLaunchBook } from '../services/launchBook'
import { LAUNCH_GAS, curvePrice, firstBuyOut } from '../services/launchTrade'
import { getTokenList } from '../services/pumptires'
import { estimateGasReserve, parseAmountRaw } from '../services/swapFlow'
import { ACCEPT_ATTRIBUTE, fileToAvatarDataUrl } from '../utils/avatarImage'
import { explorerTxUrl } from '../utils/explorer'
import { formatCompactCount, formatCryptoPrice, formatTimeAgo, formatUsd } from '../utils/formatters'
import { MAX_NAME, MAX_SYMBOL, checkLaunch, fold } from '../utils/launchRules'
import '../styles/trenches.css'
import '../styles/token-hero.css'
import '../styles/desk.css'
import '../styles/launch.css'

const BLANK = { name: '', symbol: '', description: '', website: '', twitter: '', telegram: '' }
const LABELS = { name: 'name', symbol: 'symbol', description: 'description', website: 'website', twitter: 'X link', telegram: 'Telegram link' }
const BUYS = ['100000', '1000000', '5000000']
const PLS = { address: NATIVE_PLS, isNative: true }
const SUPPLY = 1_000_000_000
/** Coins sold when pump.tires moves a coin to PulseX. */
const GRADUATES_AT = 800_000_000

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

function Field({ label, hint, error, grow = false, children }) {
  const id = useId()
  return (
    <div className={`launch-field ${grow ? 'is-tall' : ''}`}>
      <label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <p id={`${id}-error`} className="is-bad">{error}</p>}
    </div>
  )
}

/*
 * The price every new coin follows, from the first sale to the move to PulseX.
 * Drawn from the contract's own numbers, so it is the same for every coin.
 */
const CURVE = { width: 320, height: 96 }
const curvePoint = (sold) => {
  const y = CURVE.height - 4 - ((curvePrice(sold) - curvePrice(0)) / (curvePrice(GRADUATES_AT) - curvePrice(0))) * (CURVE.height - 12)
  return `${((sold / GRADUATES_AT) * CURVE.width).toFixed(1)},${y.toFixed(1)}`
}
const curveTo = (sold) => Array.from({ length: 41 }, (_, i) => curvePoint((sold * i) / 40)).join(' ')
const WHOLE_CURVE = curveTo(GRADUATES_AT)

/** The coin as people will meet it, filled in while it is being typed. */
function Preview({ value, image, coins, plsPrice }) {
  const sold = Math.min(coins, GRADUATES_AT)
  const price = (at) => (plsPrice ? formatCryptoPrice(curvePrice(at) * plsPrice) : null)
  const links = [value.website && 'Website', value.twitter && 'X', value.telegram && 'Telegram'].filter(Boolean)
  return (
    <section className="desk-panel launch-preview" aria-label="Preview of your coin">
      <div className="launch-coin">
        <span className="launch-coin-art">{image ? <img src={image} alt="" /> : <ImagePlus size={24} aria-hidden="true" />}</span>
        <div>
          <h2 className={value.symbol ? '' : 'is-blank'}>{value.symbol || 'Your symbol'}</h2>
          <p className="launch-coin-name">{value.name || 'Your coin’s name'}</p>
          {value.description && <p className="launch-coin-words">{value.description}</p>}
          {links.length > 0 && <ul>{links.map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>
      </div>
      <figure className="launch-curve">
        <svg viewBox={`0 0 ${CURVE.width} ${CURVE.height}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="launch-curve-line"><stop stopColor="#1f8f9b" /><stop offset="1" stopColor="#25b98d" /></linearGradient>
            <linearGradient id="launch-curve-fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#25b98d" stopOpacity="0.2" /><stop offset="1" stopColor="#1f8f9b" stopOpacity="0" /></linearGradient>
          </defs>
          <polygon className="is-whole" points={`0,${CURVE.height} ${WHOLE_CURVE} ${CURVE.width},${CURVE.height}`} />
          {sold > 0 && <polygon points={`0,${CURVE.height} ${curveTo(sold)} ${((sold / GRADUATES_AT) * CURVE.width).toFixed(1)},${CURVE.height}`} />}
          <polyline points={WHOLE_CURVE} />
          {sold > 0 && <polyline className="is-yours" points={curveTo(sold)} />}
          {/* A line with no length is a round dot that the stretched box cannot squash. */}
          <path className={sold > 0 ? 'is-yours' : ''} d={`M${curvePoint(sold)}h0.01`} />
        </svg>
        <figcaption>
          <span>Opens at<b>{price(0) || '…'}</b></span>
          {sold > 0 && <span className="is-yours">After your buy<b>{price(sold) || '…'}</b></span>}
          <span>Moves to PulseX at<b>{price(GRADUATES_AT) || '…'}</b></span>
        </figcaption>
      </figure>
    </section>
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
        <details className="launch-moderate">
        <summary>Hide another coin</summary>
        <form className="launch-hide" onSubmit={(e) => { e.preventDefault(); hide(address.trim()) }}>
          <input aria-label="Address of a coin to hide" placeholder="Coin address, 0x…" value={address} onChange={(e) => setAddress(e.target.value)} />
          <button type="submit" className="desk-chip" disabled={!/^0x[0-9a-fA-F]{40}$/.test(address.trim())}>Hide</button>
        </form>
        </details>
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
  const balance = useTokenBalance({ token: PLS, owner: address, enabled: Boolean(address) })
  const gasPrice = useGasPrice({ enabled: Boolean(address) })
  const needed = (buyRaw || 0n) + estimateGasReserve(gasPrice.data, { gasUnits: LAUNCH_GAS })
  const short = Boolean(address) && balance.data !== undefined && balance.data < needed
  const signedIn = auth.isSignedIn && auth.account?.toLowerCase() === address?.toLowerCase()

  const wrong = Object.keys(errors)[0]
  const missing = !image ? 'Add a picture'
    : !value.name ? 'Add a name'
    : !value.symbol ? 'Add a symbol'
    : !ok ? `Check the ${LABELS[wrong]}`
    : buyRaw === null ? 'Check the first buy'
    : out === null ? 'First buy is more than is on sale'
    : short ? 'Not enough PLS'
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
        <span className="launch-eyebrow"><i aria-hidden="true" />Launchpad</span>
        <h1>Launch a coin</h1>
        <p>One billion coins on the pump.tires curve, from your own wallet.</p>
      </header>

      <div className="launch-grid">
        <Preview value={value} image={image} coins={coins} plsPrice={plsPrice} />

        <section className="desk-panel launch-form" aria-label="Coin details">
          <div className="launch-top">
            <label className={`launch-picture ${image ? 'has-picture' : ''}`}>
              {image ? <><img src={image} alt="Your coin's picture" /><span className="launch-swap">Change</span></> : <><ImagePlus size={22} aria-hidden="true" /><span>Add a picture</span></>}
              <input type="file" accept={ACCEPT_ATTRIBUTE} onChange={pick} disabled={busy} aria-label="Coin picture" />
            </label>
            <div>
              <Field label="Name" error={shown('name')}>{(p) => <input {...input('name', p)} maxLength={MAX_NAME} placeholder="Moon Frog" />}</Field>
              <Field label="Symbol" error={shown('symbol')}>{(p) => <input {...input('symbol', p)} maxLength={MAX_SYMBOL} placeholder="FROG" />}</Field>
            </div>
          </div>
          {imageError && <p className="is-bad" role="alert">{imageError}</p>}
          {twins > 0 && <p className="desk-note">{twins >= 50 ? '50 or more' : twins} {twins === 1 ? 'coin' : 'coins'} on pump.tires already {twins === 1 ? 'uses' : 'use'} this symbol.</p>}
          <Field label="Description" grow hint={draft.description.length > 200 ? `${300 - draft.description.length} left` : 'Optional'} error={shown('description')}>{(p) => <textarea {...input('description', p)} rows={3} maxLength={300} />}</Field>
          <div className="launch-links">
            <Field label="Website" hint="Optional" error={shown('website')}>{(p) => <input {...input('website', p)} inputMode="url" placeholder="https://" />}</Field>
            <Field label="X" hint="Optional" error={shown('twitter')}>{(p) => <input {...input('twitter', p)} placeholder="@handle" />}</Field>
            <Field label="Telegram" hint="Optional" error={shown('telegram')}>{(p) => <input {...input('telegram', p)} placeholder="t.me/group" />}</Field>
          </div>
        </section>

        <section className="desk-panel desk-ticket" aria-label="Launch">
          <label className="desk-amount">
            <span>Buy some first<em>{balance.data === undefined ? 'Optional' : `Balance ${formatCompactCount(Number(formatEther(balance.data)))}`}</em></span>
            <div>
              <input inputMode="decimal" placeholder="0" value={buy} disabled={busy} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && setBuy(e.target.value)} />
              <b>PLS</b>
            </div>
          </label>
          <div className="desk-chips">
            {BUYS.map((b) => <button key={b} type="button" className="desk-chip" disabled={busy} aria-pressed={buy === b} onClick={() => setBuy(buy === b ? '' : b)}>{formatCompactCount(Number(b), 0)}</button>)}
          </div>
          {coins > 0 ? (
            <dl className="desk-checks">
              <div className="desk-check is-main"><dt>You get about</dt><dd>{formatCompactCount(coins)} {value.symbol}</dd></div>
              <div className="desk-check"><dt>Share of all coins</dt><dd className={share >= 10 ? 'is-bad' : ''}>{share.toFixed(2)}%</dd></div>
              <div className="desk-check"><dt>You pay</dt><dd>{plsPrice ? `${formatUsd(Number(buy) * plsPrice)} and gas` : `${formatCompactCount(Number(buy))} PLS and gas`}</dd></div>
              <div className="desk-check"><dt>pump.tires fee, included</dt><dd>1%</dd></div>
            </dl>
          ) : null}
          <p className="desk-note">
            {share >= 10 ? 'Holding this much of a coin puts many buyers off.'
              : coins > 0 ? 'This buy is part of the launch, so nobody can get in before you.'
              : 'Skip this and you pay only gas. A first buy is part of the launch, so nobody can get in before you.'}
          </p>

          <label className="launch-promise">
            <input type="checkbox" checked={promised} disabled={busy} onChange={(e) => setPromised(e.target.checked)} />
            <span>This is my own coin and it does not pose as another project. I know it can never be renamed or deleted, and its links cannot be changed here.</span>
          </label>

          {button}

          {state.step !== 'idle' && (
            <div className={`desk-status is-${state.step === 'unsaved' ? 'failed' : state.step}`} role="status">
              <span>{STATUS[state.step](state)}</span>
              {state.address && <button type="button" className="launch-open" onClick={() => onOpenToken(state.address)}>Open its page</button>}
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
          {short && <p className="desk-note is-bad">You need about {formatCompactCount(Number(formatEther(needed)))} PLS for this, gas included.</p>}
          {LAUNCH_TEST && !FEATURES.launchpad && <p className="desk-note launch-test">Test mode. This launches a real coin with real money, and only moderator wallets can use it.</p>}
          <p className="desk-note">The picture and links show on PulseDEX. pump.tires will list the coin without them.</p>
        </section>

        <Recent onOpenToken={onOpenToken} />
      </div>
    </div>
  )
}
