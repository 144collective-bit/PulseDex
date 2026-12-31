import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useAccount, useDisconnect } from 'wagmi'
import AccountButton from './AccountButton'
import {
  Home,
  Search,
  Flame,
  Wallet,
  TrendingUp,
  PieChart,
  ExternalLink,
  ChevronDown,
  LogOut,
  Zap,
  MessagesSquare,
  Radio,
  User,
  UserPlus,
  Sparkles,
} from 'lucide-react'
import { useSlimHeader } from '../hooks/useSlimHeader'
import { useHomeStyle } from '../hooks/useHomeStyle'
import { searchPulsePairs, getNativePlsPrice, getPulseGasPrice } from '../services/dexscreener'
import TokenLogo from './TokenLogo'
import { formatCompactCount, formatCryptoPrice } from '../utils/formatters'
import { useUserProfile } from '../context/UserProfileContext'
import { FEATURES } from '../config/features'
export default function Navbar({
  activeTab,
  setActiveTab,
  onSelectPair,
  watchlistCount = 0,
  onOpenWalletModal,
  onOpenPublicProfile,
}) {
  const slim = useSlimHeader()
  const [glowStyle, setGlowStyle] = useHomeStyle()
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const { profile, activeAvatarDef, openProfileModal, preferences } = useUserProfile()

  const [plsPrice, setPlsPrice] = useState(0)
  const [gasPrice, setGasPrice] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [showWalletMenu, setShowWalletMenu] = useState(false)
  const [showUserMenu, setShowUserMenu] = useState(false)

  const [mobileSearchExpanded, setMobileSearchExpanded] = useState(false)

  const searchRef = useRef(null)
  const mobileInputRef = useRef(null)
  const userMenuRef = useRef(null)
  const walletMenuRef = useRef(null)

  // Fetch PLS price & Gas periodically
  useEffect(() => {
    async function loadStats() {
      const price = await getNativePlsPrice()
      const gas = await getPulseGasPrice()
      setPlsPrice(price)
      setGasPrice(gas)
    }
    loadStats()
    const interval = setInterval(loadStats, 15000)
    return () => clearInterval(interval)
  }, [])

  // Handle Search Debounce
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([])
      setIsSearching(false)
      return
    }

    // From the first keystroke, so the wait never reads as "nothing found".
    setIsSearching(true)
    let stale = false
    const timer = setTimeout(async () => {
      const results = await searchPulsePairs(searchQuery)
      // A slow answer to an earlier query must not replace a newer one's.
      if (stale) return
      setSearchResults(results.slice(0, 8))
      setIsSearching(false)
      setIsSearchOpen(true)
    }, 300)

    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [searchQuery])

  // The phone's search covers the page, so the page behind it holds still.
  useEffect(() => {
    if (!mobileSearchExpanded) return
    const onKeyDown = (e) => e.key === 'Escape' && setMobileSearchExpanded(false)
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileSearchExpanded])

  // Close search and menus on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setIsSearchOpen(false)
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setShowUserMenu(false)
      }
      if (walletMenuRef.current && !walletMenuRef.current.contains(event.target)) {
        setShowWalletMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handlePairClick = (pair) => {
    onSelectPair(pair)
    setIsSearchOpen(false)
    setSearchQuery('')
    setMobileSearchExpanded(false)
    setActiveTab('screener')
  }

  const openMobileSearch = () => {
    setMobileSearchExpanded(true)
    setTimeout(() => {
      if (mobileInputRef.current) mobileInputRef.current.focus()
    }, 100)
  }

  return (
    <header className={`navbar-container ${slim ? 'is-slim' : ''}`}>
      {/* Top Banner Ticker */}
      <div className="top-stats-bar">
        <div className="stats-inner">
          <div className="stat-pill">
            <span className="live-dot"></span>
            <span className="stat-label">PulseChain:</span>
            <span className="stat-value text-pulse-green">Mainnet (369)</span>
          </div>

          <div className="stat-pill">
            <span className="stat-label">PLS:</span>
            <span className="stat-value font-mono">
              {plsPrice > 0 ? formatCryptoPrice(plsPrice) : '—'}
            </span>
          </div>

          <div className="stat-pill">
            <Flame size={13} className="text-pulse-purple" />
            <span className="stat-label">Gas:</span>
            <span className="stat-value font-mono">{gasPrice ? `${formatCompactCount(Number(gasPrice), 0)} Gwei` : '—'}</span>
          </div>

          <div className="stat-pill banner-dex-tag">
            <Zap size={13} className="text-pulse-cyan" />
            <span>DexScreener & PulseX</span>
          </div>
        </div>
      </div>

      {/* Main Navbar */}
      <div className="main-nav">
        <div className="nav-left">
          {/* Logo */}
          <div className="logo-box" onClick={() => setActiveTab('screener')}>
            <img src="/brand-logo.png" alt="PulseDex" className="brand-logo-img" />
            <img src="/PulseDex.png" alt="PulseDex" className="brand-text-img" />
          </div>

          {/* Desktop Navigation Tabs (Hidden on mobile <768px, shown in bottom nav) */}
          <nav className="nav-tabs desktop-only-nav">
            <button
              className={`btn-tab ${activeTab === 'home' ? 'active' : ''}`}
              aria-current={activeTab === 'home' ? 'page' : undefined}
              onClick={() => setActiveTab('home')}
            >
              <Home size={16} />
              <span>Home</span>
            </button>
            <button
              className={`btn-tab ${activeTab === 'screener' ? 'active' : ''}`}
              aria-current={activeTab === 'screener' ? 'page' : undefined}
              onClick={() => setActiveTab('screener')}
            >
              <TrendingUp size={16} />
              <span>Screener</span>
            </button>
            <button
              className={`btn-tab ${activeTab === 'trenches' ? 'active' : ''}`}
              aria-current={activeTab === 'trenches' ? 'page' : undefined}
              onClick={() => setActiveTab('trenches')}
            >
              <Flame size={16} />
              <span>Trenches</span>
            </button>
            {FEATURES.social && (
              <button
                className={`btn-tab ${activeTab === 'social' ? 'active' : ''}`}
                aria-current={activeTab === 'social' ? 'page' : undefined}
                onClick={() => setActiveTab('social')}
              >
                <MessagesSquare size={16} />
                <span>Chat</span>
              </button>
            )}
            {FEATURES.markets && (
              <button
                className={`btn-tab ${activeTab === 'markets' ? 'active' : ''}`}
              aria-current={activeTab === 'markets' ? 'page' : undefined}
                onClick={() => setActiveTab('markets')}
              >
                <Radio size={16} />
                <span>Markets</span>
              </button>
            )}
            <button
              className={`btn-tab ${activeTab === 'portfolio' ? 'active' : ''}`}
              aria-current={activeTab === 'portfolio' ? 'page' : undefined}
              onClick={() => setActiveTab('portfolio')}
            >
              <PieChart size={16} />
              <span>Portfolio</span>
            </button>
          </nav>
        </div>

        {/* Desktop Global Search Bar */}
        <div className="nav-center desktop-search" ref={searchRef}>
          <div className="search-bar-wrapper">
            <Search size={16} className="search-icon" />
            <input
              type="text"
              placeholder="Search pair, token or 0x address..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => {
                if (searchResults.length > 0) setIsSearchOpen(true)
              }}
              className="search-input font-mono"
            />
            {isSearching && <div className="search-spinner"></div>}
          </div>

          {/* Search Results Dropdown */}
          {isSearchOpen && (
            <div className="search-dropdown glass-panel">
              {searchResults.length === 0 ? (
                <div className="search-empty">
                  {isSearching ? 'Scanning PulseChain...' : 'No PulseChain pairs found for query'}
                </div>
              ) : (
                searchResults.map((pair) => {
                  const priceChange = pair.priceChange?.h24 || 0
                  return (
                    <div
                      key={pair.pairAddress}
                      className="search-item"
                      onClick={() => handlePairClick(pair)}
                    >
                      <div className="search-item-left">
                        <TokenLogo
                          symbol={pair.baseToken?.symbol}
                          address={pair.baseToken?.address}
                          customUrl={pair.info?.imageUrl}
                          size={22}
                        />
                        <span className="search-pair-name font-mono">
                          {pair.baseToken?.symbol} <span className="text-muted">/ {pair.quoteToken?.symbol}</span>
                        </span>
                        <span className="search-dex-badge">{pair.dexId}</span>
                      </div>
                      <div className="search-item-right">
                        <span className="search-price font-mono">{formatCryptoPrice(pair.priceUsd)}</span>
                        <span
                          className={`search-change font-mono ${
                            priceChange >= 0 ? 'text-pulse-green' : 'text-pulse-red'
                          }`}
                        >
                          {priceChange >= 0 ? '+' : ''}
                          {priceChange}%
                        </span>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}
        </div>

        {/* Right Action: Mobile Search Trigger + Buy DEX + Auth / Profile */}
        <div className="nav-right">
          {/* Also in settings, which only opens for someone signed in. */}
          {activeTab === 'home' && (
            <button
              type="button"
              className="nav-style-btn"
              aria-pressed={glowStyle}
              aria-label="Glow style"
              title={glowStyle ? 'Glow style is on' : 'Glow style is off'}
              onClick={() => setGlowStyle(!glowStyle)}
            >
              <Sparkles size={16} />
            </button>
          )}

          {/* Mobile Search Icon Button */}
          <button
            className="mobile-search-trigger-btn btn-icon-round"
            onClick={openMobileSearch}
            title="Search PulseChain Pairs"
            aria-label="Search tokens"
          >
            <Search size={16} />
          </button>

          {/* One account control. Signed out it reads "Sign in"; signed in it
              becomes the identity and the way into the profile. The $DEX buy
              button that used to sit here is gone until there is a token to
              buy - it was advertising a purchase nobody can make. */}
          <AccountButton
            onOpenProfile={() => setActiveTab('profile')}
            onOpenPublicProfile={onOpenPublicProfile}
            onOpenWalletModal={onOpenWalletModal}
          />



          {/* Connect Web3 Wallet - Temporarily hidden from UI; underlying functionality preserved */}
          {/*
          {isConnected ? (
            <div className="wallet-connected-wrapper" ref={walletMenuRef}>
              <button
                className="btn-secondary wallet-btn"
                onClick={() => setShowWalletMenu(!showWalletMenu)}
              >
                <div className="connected-dot"></div>
                <span className="font-mono wallet-addr-label">
                  {address?.slice(0, 5)}...{address?.slice(-4)}
                </span>
                <ChevronDown size={13} />
              </button>

              {showWalletMenu && (
                <div className="wallet-dropdown glass-panel">
                  <div className="wallet-drop-header">
                    <span className="wallet-drop-label">Connected Wallet</span>
                    <span className="wallet-drop-addr font-mono">{address}</span>
                  </div>
                  <div className="wallet-drop-actions">
                    <button
                      className="wallet-drop-item"
                      onClick={() => {
                        openProfileModal()
                        setShowWalletMenu(false)
                      }}
                    >
                      <User size={15} className="text-pulse-green" />
                      <span>User Profile & Settings</span>
                    </button>
                    {!isAuthenticated && (
                      <button
                        className="wallet-drop-item text-pulse-cyan"
                        onClick={() => {
                          openAuthModal('signup')
                          setShowWalletMenu(false)
                        }}
                      >
                        <UserPlus size={15} />
                        <span>Sign Up with this Wallet</span>
                      </button>
                    )}
                    <button
                      className="wallet-drop-item"
                      onClick={() => {
                        setActiveTab('portfolio')
                        setShowWalletMenu(false)
                      }}
                    >
                      <PieChart size={15} />
                      <span>View in Portfolio</span>
                    </button>
                    <a
                      href={`https://scan.pulsechain.com/address/${address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="wallet-drop-item"
                    >
                      <ExternalLink size={15} />
                      <span>View on PulseScan</span>
                    </a>
                    {isAuthenticated && (
                      <button
                        className="wallet-drop-item text-pulse-yellow"
                        onClick={() => {
                          signOut()
                          setShowWalletMenu(false)
                        }}
                      >
                        <LogOut size={15} />
                        <span>Log Out Account</span>
                      </button>
                    )}
                    <button
                      className="wallet-drop-item text-pulse-red"
                      onClick={() => {
                        disconnect()
                        setShowWalletMenu(false)
                      }}
                    >
                      <LogOut size={15} />
                      <span>Disconnect Wallet</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              className="btn-primary wallet-connect-btn"
              onClick={onOpenWalletModal}
            >
              <Wallet size={15} />
              <span className="wallet-btn-text">Connect</span>
            </button>
          )}
          */}
        </div>
      </div>

      {/* Mobile Fullscreen Search Overlay. In the body rather than here: the
          header's backdrop blur makes it the containing block for anything
          fixed inside it, which squeezed this into the header's own height. */}
      {mobileSearchExpanded && createPortal(
        <div className="mobile-search-overlay" role="dialog" aria-modal="true" aria-label="Search tokens">
          <div className="mobile-search-bar-row">
            <div className="search-bar-wrapper flex-1">
              <Search size={16} className="search-icon" />
              <input
                ref={mobileInputRef}
                type="text"
                aria-label="Search token, symbol or address"
                placeholder="Search token, symbol or 0x..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="search-input font-mono"
              />
              {isSearching && <div className="search-spinner"></div>}
            </div>
            <button
              className="mobile-search-close-btn"
              onClick={() => setMobileSearchExpanded(false)}
            >
              Cancel
            </button>
          </div>

          {/* Results list in mobile overlay */}
          <div className="mobile-search-results">
            {searchResults.length === 0 ? (
              <div className="search-empty">
                {searchQuery.trim()
                  ? isSearching
                    ? 'Searching PulseChain...'
                    : 'No matching tokens found'
                  : 'Type a token symbol (e.g. WPLS, PLSX, HEX, INC) or contract address...'}
              </div>
            ) : (
              searchResults.map((pair) => {
                const priceChange = pair.priceChange?.h24 || 0
                return (
                  <button
                    type="button"
                    key={pair.pairAddress}
                    className="mobile-search-item"
                    onClick={() => handlePairClick(pair)}
                  >
                    <div className="search-item-left">
                      <TokenLogo
                        symbol={pair.baseToken?.symbol}
                        address={pair.baseToken?.address}
                        customUrl={pair.info?.imageUrl}
                        size={26}
                      />
                      <div className="mobile-search-names">
                        <span className="search-pair-name font-mono">
                          {pair.baseToken?.symbol}{' '}
                          <span className="text-muted">/ {pair.quoteToken?.symbol}</span>
                        </span>
                        <span className="search-dex-badge">{pair.dexId}</span>
                      </div>
                    </div>
                    <div className="search-item-right text-right">
                      <span className="search-price font-mono">{formatCryptoPrice(pair.priceUsd)}</span>
                      <span
                        className={`search-change font-mono ${
                          priceChange >= 0 ? 'text-pulse-green' : 'text-pulse-red'
                        }`}
                      >
                        {priceChange >= 0 ? '+' : ''}
                        {priceChange}%
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </header>
  )
}

