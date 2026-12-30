import { Globe } from 'lucide-react'
import { BRAND_PATHS } from './brandPaths'
import OutboundLink from './OutboundLink'
import '../styles/social-links.css'

/** A platform's own logo, or a globe for a website. */
export function BrandLogo({ kind, size = 16 }) {
  const path = BRAND_PATHS[kind]
  if (!path) return <Globe size={size} aria-hidden="true" />
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

/** A token's links as buttons, each lit in its platform's colour. */
export default function SocialLinks({ links, size = 16 }) {
  if (!links.length) return null
  return (
    <ul className="social-links">
      {links.map(({ kind, label, url }) => (
        <li key={url}>
          <OutboundLink className={`social-link is-${kind}`} url={url} title={url}>
            <BrandLogo kind={kind} size={size} />
            <span>{label}</span>
          </OutboundLink>
        </li>
      ))}
    </ul>
  )
}
