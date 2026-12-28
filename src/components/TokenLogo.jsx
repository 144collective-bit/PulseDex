import { useState } from 'react'
import { logoCandidates } from '../utils/tokenLogos'

export default function TokenLogo({
  symbol = 'PLS',
  address = '',
  customUrl = null,
  size = 24,
  className = '',
}) {
  const sources = logoCandidates({ symbol, address, customUrl })

  // Attempts are stamped with the sources they belong to, so a row reused for
  // another token starts again instead of keeping the last one's failures.
  const key = sources.join('|')
  const [attempt, setAttempt] = useState({ key, index: 0 })
  const index = attempt.key === key ? attempt.index : 0
  const currentSrc = sources[index]

  const cleanSym = (symbol || 'PLS').toUpperCase().trim()
  const displayLetters = cleanSym.slice(0, 3)

  // Gradient background palette for initials fallback
  const getGradient = (str) => {
    const hash = str.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
    const gradients = [
      'linear-gradient(135deg, #00ff9d 0%, #00c97b 100%)',
      'linear-gradient(135deg, #d946ef 0%, #a855f7 100%)',
      'linear-gradient(135deg, #00e5ff 0%, #3b82f6 100%)',
      'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)',
      'linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)',
      'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)',
    ]
    return gradients[hash % gradients.length]
  }

  if (currentSrc) {
    return (
      <img
        src={currentSrc}
        alt={`${symbol} logo`}
        className={`token-logo-img ${className}`}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          minWidth: `${size}px`,
          minHeight: `${size}px`,
          borderRadius: '50%',
          objectFit: 'cover',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          display: 'block',
          flexShrink: 0,
        }}
        onError={() => setAttempt({ key, index: index + 1 })}
        loading="lazy"
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className={`token-logo-fallback ${className}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
        borderRadius: '50%',
        background: getGradient(cleanSym),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#000000',
        fontWeight: '800',
        fontSize: `${Math.max(8, Math.floor(size * 0.38))}px`,
        letterSpacing: '-0.5px',
        border: '1px solid rgba(255, 255, 255, 0.2)',
        userSelect: 'none',
        flexShrink: 0,
      }}
    >
      {displayLetters}
    </div>
  )
}
