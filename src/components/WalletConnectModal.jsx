import { useState, useEffect, useRef } from 'react'
import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi'
import {
  X,
  ShieldCheck,
  ExternalLink,
  Check,
  Copy,
  AlertCircle,
  ArrowRight,
  Zap,
  Lock,
  Wallet,
} from 'lucide-react'
import { pulsechain } from '../config/pulsechain'
import { hasWalletConnect } from '../config/wagmi'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { useSiweAuth, AUTH_STATUS } from '../context/SiweAuthContext'
import { isRejection } from '../utils/walletErrors'
import '../styles/desk.css'
import {
  matchesWallet,
  detectWallet,
  walletHandoffLink,
  providerIsWallet,
  otherInjectedWallets,
  isPhoneBrowser,
  hasWalletOnPage,
} from '../utils/walletTargets'

// Curated supported wallet definitions with detection checks, official download links & SVGs
const SUPPORTED_WALLETS = [
  {
    id: 'rabby',
    name: 'Rabby Wallet',
    badge: 'Popular on PulseChain',
    badgeColor: 'blue',
    desc: 'Game-changing DeFi wallet with built-in multi-chain routing & security audit checks.',
    downloadUrl: 'https://rabby.io',
    detect: () => detectWallet('rabby'),
    icon: (
      <svg width="28" height="28" viewBox="0 0 40 40" fill="none">
        <rect width="40" height="40" rx="10" fill="#8697FF" fillOpacity="0.15" />
        <path
          d="M20 9C13.925 9 9 13.925 9 20C9 26.075 13.925 31 20 31C26.075 31 31 26.075 31 20C31 13.925 26.075 9 20 9ZM20 28.5C15.305 28.5 11.5 24.695 11.5 20C11.5 15.305 15.305 11.5 20 11.5C24.695 11.5 28.5 15.305 28.5 20C28.5 24.695 24.695 28.5 20 28.5Z"
          fill="#8697FF"
        />
        <path
          d="M24.2 16.8C23.6 15.7 22.4 15 21 15H17V25H19.5V21.5H21C22.4 21.5 23.6 20.8 24.2 19.7C24.5 19.2 24.7 18.6 24.7 18C24.7 17.4 24.5 16.8 24.2 16.8ZM21 19.5H19.5V17H21C21.6 17 22.2 17.4 22.2 18.25C22.2 19.1 21.6 19.5 21 19.5Z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    id: 'internetMoney',
    name: 'Internet Money Wallet',
    badge: 'PulseChain Native',
    badgeColor: 'green',
    desc: 'Built specifically for PulseChain by the community. Native multi-chain DEX swaps and accounts.',
    downloadUrl: 'https://internetmoney.io',
    detect: () => detectWallet('internetmoney'),
    icon: (
      <svg width="28" height="28" viewBox="0 0 40 40" fill="none">
        <rect width="40" height="40" rx="10" fill="#00FF9D" fillOpacity="0.15" />
        <circle cx="20" cy="20" r="12" stroke="#00FF9D" strokeWidth="2" />
        <path
          d="M16 14H24M20 14V26M16 26H24M16 18H22M16 22H22"
          stroke="#00FF9D"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'okx',
    name: 'OKX Wallet',
    badge: 'Multi-chain',
    badgeColor: 'blue',
    desc: 'Exchange-backed wallet with its own in-app browser on phones.',
    downloadUrl: 'https://web3.okx.com/download',
    detect: () => detectWallet('okx'),
    icon: (
      <svg width="28" height="28" viewBox="0 0 40 40" fill="none">
        <rect width="40" height="40" rx="10" fill="#FFFFFF" fillOpacity="0.08" />
        <g fill="#FFFFFF">
          <rect x="9" y="9" width="6.5" height="6.5" rx="1" />
          <rect x="24.5" y="9" width="6.5" height="6.5" rx="1" />
          <rect x="16.75" y="16.75" width="6.5" height="6.5" rx="1" />
          <rect x="9" y="24.5" width="6.5" height="6.5" rx="1" />
          <rect x="24.5" y="24.5" width="6.5" height="6.5" rx="1" />
        </g>
      </svg>
    ),
  },
  {
    id: 'zkxwallet',
    name: 'ZKX Wallet',
    badge: 'Account Abstraction',
    badgeColor: 'purple',
    desc: 'Next-generation Web3 smart account wallet with native PulseChain support.',
    downloadUrl: 'https://zkxwallet.com',
    detect: () => detectWallet('zkxwallet'),
    icon: (
      <div className="zkx-logo-img-wrapper">
        <img
          src="/apps/zkxwallet.png"
          alt="ZKX Wallet"
          width="28"
          height="28"
          style={{ borderRadius: '8px', objectFit: 'contain' }}
          onError={(e) => {
            e.target.style.display = 'none'
          }}
        />
      </div>
    ),
  },
]

/**
 * Wallets that can open this page inside their own browser.
 *
 * Needs nothing installed by us and no account of ours: a universal link hands
 * the current address to the wallet app, which opens it where a provider does
 * exist and the ordinary injected connector works. Every one is the wallet's
 * own documented format; see `walletHandoffLink`.
 */
const MOBILE_HANDOFF = [
  { id: 'okx-app', name: 'OKX Wallet', icon: SUPPORTED_WALLETS.find((w) => w.id === 'okx').icon },
  { id: 'metamask-app', name: 'MetaMask', icon: <Wallet size={22} className="text-pulse-cyan" /> },
]

/** One sentence for a failed connection, or nothing when it was declined. */
const describeConnectError = (err) =>
  !err || isRejection(err) ? '' : err.shortMessage || err.message || 'Could not connect. Please try again.'

export default function WalletConnectModal({ isOpen, onClose }) {
  useEscapeKey(isOpen, onClose)

  // The wallet's own chain, which `useChainId` does not report: that one is
  // wagmi's setting, and reads PulseChain while the wallet is elsewhere.
  const { address, isConnected, chainId, connector: activeConnector } = useAccount()
  const { connectors, connect, isPending, error } = useConnect()
  const { disconnect } = useDisconnect()
  const { switchChain } = useSwitchChain()

  const [connectingWalletId, setConnectingWalletId] = useState(null)
  const [copiedAddr, setCopiedAddr] = useState(false)
  const [connectError, setConnectError] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  const [linkShown, setLinkShown] = useState(false)

  /*
   * Opened by somebody signing in, as opposed to only connecting. Kept from
   * the moment of opening, because signing in again clears the flag.
   */
  const { needsWallet, signIn, status, isSignedIn, isBusy, error: authError } = useSiweAuth()
  const [wantsSignIn] = useState(needsWallet)
  const settled = useRef(false)

  /*
   * Measured on open rather than at module load, so a rotated tablet or a
   * resized window is judged as it is now.
   */
  const [isMobile, setIsMobile] = useState(() => isPhoneBrowser())
  const [injectedPresent, setInjectedPresent] = useState(() => hasWalletOnPage())

  // Reset states when opened
  useEffect(() => {
    if (isOpen) {
      setConnectError('')
      setConnectingWalletId(null)
      setIsMobile(isPhoneBrowser())
      setInjectedPresent(hasWalletOnPage())
    }
  }, [isOpen])

  /*
   * Some wallet browsers add their provider a few seconds after the page has
   * loaded. Read once, the list went on saying there was no wallet to somebody
   * already inside one.
   */
  useEffect(() => {
    if (!isOpen || injectedPresent) return undefined
    const look = () => hasWalletOnPage() && setInjectedPresent(true)
    const timer = setInterval(look, 500)
    window.addEventListener('ethereum#initialized', look)
    return () => {
      clearInterval(timer)
      window.removeEventListener('ethereum#initialized', look)
    }
  }, [isOpen, injectedPresent])

  useEffect(() => {
    if (!error) return
    setConnectError(describeConnectError(error))
    setConnectingWalletId(null)
  }, [error])

  /*
   * Connected. Somebody who was signing in is taken on to the signature, so
   * they do not have to find the button again.
   *
   * Only from a wallet on this page. Over WalletConnect the signature opens
   * another app, and a phone browser allows that only from a tap - asked for
   * here it would be blocked without a word - so that route gets a button.
   */
  const viaApp = activeConnector?.type === 'walletConnect'
  const finishHere = isConnected && wantsSignIn && viaApp && !isSignedIn
  useEffect(() => {
    if (!isConnected || settled.current || finishHere) return
    settled.current = true
    onClose()
    if (wantsSignIn && !isSignedIn) signIn()
  }, [isConnected, finishHere, wantsSignIn, isSignedIn, onClose, signIn])

  if (!isOpen) return null

  const handleConnect = async (walletDef) => {
    setConnectError('')
    setConnectingWalletId(walletDef.id)

    try {
      // Several connectors can match the same wallet name: our manually
      // configured one (from src/config/wagmi.js) plus any EIP-6963
      // auto-discovered connector for that same wallet. With more than one
      // wallet extension installed, only one can own `window.ethereum` at a
      // time, so the manual connector's provider can resolve to nothing even
      // though the wallet is genuinely installed. Try every match in order
      // and use the first one whose provider actually resolves.
      const candidates = connectors.filter((c) => matchesWallet(c, walletDef.id.toLowerCase()))

      let connector = null
      for (const candidate of candidates) {
        const provider = await candidate.getProvider().catch(() => undefined)
        if (provider) {
          connector = candidate
          break
        }
      }

      /*
       * Last resort: the bare `window.ethereum`, but only when it really is the
       * wallet that was asked for.
       *
       * Whichever extension won that object answers here, so connecting to it
       * unchecked means pressing "Rabby" can hand back an account from another
       * wallet entirely - and since MetaMask is no longer offered, it would be
       * connecting something the user was never shown. Refusing sends them to
       * their wallet's own download page instead, which is the honest outcome.
       */
      if (!connector) {
        const generic = connectors.find((c) => c.id === 'injected' || c.type === 'injected')
        const provider = generic ? await generic.getProvider().catch(() => undefined) : undefined
        if (provider && providerIsWallet(provider, walletDef.id.toLowerCase())) connector = generic
      }

      if (connector) {
        await connect({ connector })
      } else {
        window.open(walletDef.downloadUrl, '_blank')
        setConnectingWalletId(null)
      }
    } catch (err) {
      console.error('Wallet connection error:', err)
      setConnectError(describeConnectError(err))
      setConnectingWalletId(null)
    }
  }

  /**
   * Connect through a named connector rather than by sniffing the window.
   *
   * The mobile routes have no injected provider to find - that is the whole
   * reason they exist - so the detection dance above does not apply to them.
   */
  const connectVia = async (connectorId, label) => {
    setConnectError('')
    setConnectingWalletId(connectorId)
    try {
      const connector = connectors.find((c) => c.id === connectorId)
      if (!connector) {
        setConnectError(`${label} is not available on this deployment.`)
        setConnectingWalletId(null)
        return
      }
      await connect({ connector })
    } catch (err) {
      console.error('Wallet connection error:', err)
      setConnectError(describeConnectError(err))
      setConnectingWalletId(null)
    }
  }

  /*
   * For every wallet with a browser of its own and no link of its own, which
   * is most of them. If the clipboard is refused the address is shown instead,
   * to be copied by hand.
   */
  const copyPageLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2500)
    } catch {
      setLinkShown(true)
    }
  }

  const copyAddress = () => {
    if (!address) return
    navigator.clipboard.writeText(address)
    setCopiedAddr(true)
    setTimeout(() => setCopiedAddr(false), 2000)
  }

  /*
   * Wallets that announced themselves and are not among the four named above.
   *
   * This is the whole of the mobile fix. Most people reach a site like this
   * from a phone through their wallet's own in-app browser - MetaMask's,
   * Trust's, Coinbase's, Rainbow's - every one of which injects a working
   * provider. None of them is one of the four, so the modal detected nothing
   * and offered to install browser extensions to a browser that cannot have
   * any. There was no way to connect, from inside a wallet.
   */
  const isDetected = (w) =>
    // `w.detect()` only sees whichever wallet currently owns
    // `window.ethereum`. Also trust EIP-6963 auto-discovered connectors (their
    // id is the wallet's dotted rdns, e.g. "io.rabby") since their presence in
    // `connectors` means that wallet genuinely announced itself, regardless of
    // which extension is dominant.
    w.detect() || connectors.some((c) => c.id?.includes('.') && matchesWallet(c, w.id.toLowerCase()))

  const walletHere = injectedPresent || hasWalletOnPage(connectors)

  // Inside a wallet's browser the others cannot be installed, so "Get" would
  // lead away from the one wallet that works.
  const named = isMobile ? SUPPORTED_WALLETS.filter(isDetected) : SUPPORTED_WALLETS
  const discovered = otherInjectedWallets(connectors, {
    hasInjected: walletHere && !(isMobile && named.length),
  })

  const isWrongChain = isConnected && chainId !== pulsechain.id

  const walletConnectRow = hasWalletConnect && (
    <button
      type="button"
      className={`wallet-option-item ${connectingWalletId === 'walletConnect' ? 'is-connecting' : ''}`}
      onClick={() => connectVia('walletConnect', 'WalletConnect')}
      disabled={connectingWalletId === 'walletConnect'}
    >
      <div className="wallet-option-left">
        <div className="wallet-option-icon">
          <Zap size={22} className="text-pulse-cyan" />
        </div>
        <div className="wallet-option-meta">
          <div className="wallet-option-name-row">
            <span className="wallet-option-name">{isMobile ? 'Any wallet app' : 'A wallet on your phone'}</span>
            <span className="wallet-badge badge-blue">WalletConnect</span>
          </div>
          <span className="wallet-option-desc">
            {isMobile
              ? 'Rabby, Internet Money, Trust, Rainbow and most others.'
              : 'Scan a code with Rabby, Internet Money, Trust and most others.'}
          </span>
        </div>
      </div>
      <div className="wallet-option-right">
        {connectingWalletId === 'walletConnect' ? (
          <div className="wallet-spin-loader"></div>
        ) : (
          <span className="wallet-connect-cta-btn">Connect</span>
        )}
      </div>
    </button>
  )

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="wallet-modal-card glass-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Connect a wallet"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="wallet-modal-header">
          <div className="wallet-modal-title-box">
            <div className="wallet-modal-icon-shield">
              <ShieldCheck size={20} className="text-pulse-green" />
            </div>
            <div>
              <h2 className="wallet-modal-title">
                {isConnected ? 'Wallet connected' : 'Connect a wallet'}
              </h2>
              <span className="wallet-modal-sub">
                {finishHere ? 'One step left' : isConnected ? 'PulseChain Mainnet (369)' : isMobile && !walletHere ? 'Pick the app you use' : 'Pick the wallet you use'}
              </span>
            </div>
          </div>
          <button type="button" className="wallet-modal-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Wrong Chain Alert */}
        {isWrongChain && !finishHere && (
          <div className="wallet-chain-warning">
            <div className="warning-text-group">
              <AlertCircle size={16} className="text-pulse-yellow" />
              <span>You are connected to the wrong network.</span>
            </div>
            <button
              className="btn-switch-chain"
              onClick={() => switchChain({ chainId: pulsechain.id })}
            >
              Switch to PulseChain (369)
            </button>
          </div>
        )}

        {finishHere ? (
          <div className="wallet-connected-body">
            {authError && (
              <div className="wallet-error-banner">
                <AlertCircle size={14} />
                <span>{authError}</span>
              </div>
            )}
            <p className="wallet-finish-note">
              Sign a message in your wallet to finish. It is free and is not a transaction.
            </p>
            <button type="button" className="desk-go" onClick={signIn} disabled={isBusy}>
              {status === AUTH_STATUS.signing ? 'Check your wallet…' : isBusy ? 'One moment…' : 'Sign in'}
            </button>
          </div>
        ) : /* Connected Wallet Profile View */
        isConnected ? (
          <div className="wallet-connected-body">
            <div className="wallet-profile-chip">
              <div className="wallet-pulse-avatar">
                <span className="avatar-letter">{address?.slice(2, 4).toUpperCase()}</span>
                <span className="avatar-live-dot"></span>
              </div>
              <div className="wallet-profile-info">
                <div className="wallet-profile-addr-row">
                  <span className="wallet-full-addr">
                    {address?.slice(0, 8)}...{address?.slice(-6)}
                  </span>
                  <button className="btn-copy-addr" onClick={copyAddress} title="Copy Address">
                    {copiedAddr ? (
                      <Check size={13} className="text-pulse-green" />
                    ) : (
                      <span className="copy-label">Copy</span>
                    )}
                  </button>
                </div>
                <div className="wallet-chain-status text-pulse-green">
                  <span>● PulseChain Mainnet (Chain ID 369)</span>
                </div>
              </div>
            </div>

            <div className="wallet-modal-actions-row">
              <a
                href={`https://scan.pulsechain.com/address/${address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="wallet-action-link"
              >
                <span>View on PulseScan</span>
                <ExternalLink size={13} />
              </a>

              <button
                className="wallet-disconnect-cta"
                onClick={() => {
                  disconnect()
                  onClose()
                }}
              >
                Disconnect Wallet
              </button>
            </div>
          </div>
        ) : (
          /* Wallet Selector List */
          <div className="wallet-connect-body">
            {connectError && (
              <div className="wallet-error-banner">
                <AlertCircle size={14} />
                <span>{connectError}</span>
              </div>
            )}

            {/*
              On a phone the extension list below is unreachable by definition,
              so it is replaced rather than added to. Offering "Get Rabby" on a
              phone is offering a browser add-on to a browser that has none.
            */}
            {isMobile && !walletHere ? (
              <div className="wallet-options-list">
                {walletConnectRow}

                <p className="wallet-handoff-label">
                  {hasWalletConnect ? 'Or open PulseDEX inside your wallet' : 'Open PulseDEX inside your wallet'}
                </p>

                {MOBILE_HANDOFF.map((w) => (
                  <a
                    key={w.id}
                    className="wallet-option-item"
                    href={walletHandoffLink(w.id, window.location.href)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <div className="wallet-option-left">
                      <div className="wallet-option-icon">{w.icon}</div>
                      <div className="wallet-option-meta">
                        <span className="wallet-option-name">{w.name}</span>
                        <span className="wallet-option-desc">Opens this page in the app.</span>
                      </div>
                    </div>
                    <div className="wallet-option-right">
                      <span className="wallet-connect-cta-btn">Open</span>
                    </div>
                  </a>
                ))}

                <button type="button" className="wallet-option-item" onClick={copyPageLink}>
                  <div className="wallet-option-left">
                    <div className="wallet-option-icon">
                      <Copy size={20} className="text-pulse-cyan" />
                    </div>
                    <div className="wallet-option-meta">
                      <span className="wallet-option-name">Another wallet</span>
                      <span className="wallet-option-desc">
                        Copy the link, then paste it into the browser inside your wallet, such as Internet Money.
                      </span>
                      {linkShown && <span className="wallet-page-link">{window.location.href}</span>}
                    </div>
                  </div>
                  <div className="wallet-option-right">
                    <span className="wallet-connect-cta-btn" role="status">{linkCopied ? 'Copied' : 'Copy'}</span>
                  </div>
                </button>
              </div>
            ) : (
            <div className="wallet-options-list">
              {/* First, because unlike everything below them these are
                  certainly here - they said so. */}
              {discovered.map((w) => {
                const isThisConnecting = isPending && connectingWalletId === w.id
                return (
                  <button
                    key={w.id}
                    type="button"
                    className={`wallet-option-item ${isThisConnecting ? 'is-connecting' : ''}`}
                    onClick={() => connectVia(w.id, w.name)}
                    disabled={isThisConnecting}
                    aria-label={`Connect ${w.name}`}
                  >
                    <div className="wallet-option-left">
                      <div className="wallet-option-icon">
                        {/* The icon the wallet announced, when it sent one.
                            It is a data URI from the page's own provider, so
                            it loads with no request leaving the device. */}
                        {w.icon ? (
                          <img className="wallet-option-icon-img" src={w.icon} alt="" />
                        ) : (
                          <Wallet size={22} className="text-pulse-cyan" />
                        )}
                      </div>
                      <div className="wallet-option-meta">
                        <div className="wallet-option-name-row">
                          <span className="wallet-option-name">{w.name}</span>
                          <span className="wallet-detected-pill">Detected</span>
                        </div>
                        <span className="wallet-option-desc">
                          Found on this device. Connects straight away.
                        </span>
                      </div>
                    </div>
                    <div className="wallet-option-right">
                      {isThisConnecting ? (
                        <div className="wallet-spin-loader"></div>
                      ) : (
                        <span className="wallet-connect-cta-btn">Connect</span>
                      )}
                    </div>
                  </button>
                )
              })}

              {!isMobile && walletConnectRow}

              {named.map((w) => {
                const detected = isDetected(w)
                const isThisConnecting = isPending && connectingWalletId === w.id

                return (
                  /* A real button, not a clickable div. Connecting a wallet is
                     the primary action of the app; as a div it could not be
                     reached by Tab, took no focus ring, and was not announced
                     as actionable by a screen reader. */
                  <button
                    key={w.id}
                    type="button"
                    className={`wallet-option-item ${isThisConnecting ? 'is-connecting' : ''}`}
                    onClick={() => handleConnect(w)}
                    disabled={isThisConnecting}
                    aria-label={
                      detected ? `Connect ${w.name}` : `Install ${w.name}`
                    }
                  >
                    <div className="wallet-option-left">
                      <div className="wallet-option-icon">{w.icon}</div>
                      <div className="wallet-option-meta">
                        <div className="wallet-option-name-row">
                          <span className="wallet-option-name">{w.name}</span>
                          {w.badge && (
                            <span className={`wallet-badge badge-${w.badgeColor}`}>
                              {w.badge}
                            </span>
                          )}
                          {detected && (
                            <span className="wallet-detected-pill">Detected</span>
                          )}
                        </div>
                        <span className="wallet-option-desc">{w.desc}</span>
                      </div>
                    </div>

                    <div className="wallet-option-right">
                      {isThisConnecting ? (
                        <div className="wallet-spin-loader"></div>
                      ) : detected ? (
                        <span className="wallet-connect-cta-btn">Connect</span>
                      ) : (
                        <div className="wallet-install-link" title="Open official download site">
                          <span>Get</span>
                          <ArrowRight size={13} />
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
            )}

            {/* Security Guarantee Footnote */}
            <div className="wallet-security-footnote">
              <Lock size={13} className="text-pulse-cyan" />
              <span>
                We never ask for your private key or seed phrase.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
