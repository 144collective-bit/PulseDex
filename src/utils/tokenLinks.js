import { poolsOf } from './tokenMarket'

/** Platforms with a logo of their own, by the hosts they answer on. */
const PLATFORMS = [
  { kind: 'x', name: 'X', hosts: ['x.com', 'twitter.com'] },
  { kind: 'telegram', name: 'Telegram', hosts: ['t.me', 'telegram.me', 'telegram.org'] },
  { kind: 'discord', name: 'Discord', hosts: ['discord.gg', 'discord.com'] },
  { kind: 'youtube', name: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
  { kind: 'tiktok', name: 'TikTok', hosts: ['tiktok.com'] },
  { kind: 'instagram', name: 'Instagram', hosts: ['instagram.com'] },
  { kind: 'facebook', name: 'Facebook', hosts: ['facebook.com', 'fb.com'] },
  { kind: 'reddit', name: 'Reddit', hosts: ['reddit.com'] },
  { kind: 'twitch', name: 'Twitch', hosts: ['twitch.tv'] },
  { kind: 'medium', name: 'Medium', hosts: ['medium.com'] },
  { kind: 'github', name: 'GitHub', hosts: ['github.com'] },
  { kind: 'gitbook', name: 'GitBook', hosts: ['gitbook.io'] },
  { kind: 'linktree', name: 'Linktree', hosts: ['linktr.ee'] },
  { kind: 'farcaster', name: 'Farcaster', hosts: ['warpcast.com', 'farcaster.xyz'] },
  { kind: 'coinmarketcap', name: 'CoinMarketCap', hosts: ['coinmarketcap.com'] },
]
const ORDER = ['website', ...PLATFORMS.map((p) => p.kind)]

/** Known by its address rather than by the type it was listed under. */
function readLink(value, title) {
  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null

  const host = url.hostname.replace(/^www\./, '')
  const path = url.pathname.replace(/\/+$/, '')
  const platform = PLATFORMS.find((p) => p.hosts.some((h) => host === h || host.endsWith(`.${h}`)))
  // A platform's front page is not anybody's account.
  if (platform && !path && platform.hosts.includes(host)) return null

  return {
    kind: platform?.kind ?? 'website',
    label: platform?.name ?? (title || host),
    account: path.split('/').pop(),
    url: url.href,
    key: `${platform?.kind ?? host}${path}${url.search}`.toLowerCase(),
  }
}

/**
 * Every link a token really has: what its deployer gave the launchpad, then
 * what the project listed on DexScreener, without repeats.
 */
export function tokenLinks(token, pairs) {
  const info = poolsOf(pairs, token?.address).map((p) => p.info || {})
  const found = [
    readLink(token?.website, 'Website'),
    readLink(token?.twitter),
    readLink(token?.telegram),
    ...info.flatMap((i) => i.websites || []).map((w) => readLink(w?.url, w?.label)),
    ...info.flatMap((i) => i.socials || []).map((s) => readLink(s?.url)),
  ].filter(Boolean)

  const links = [...new Map(found.map((l) => [l.key, l]).reverse()).values()].reverse()
  return links
    .map(({ kind, label, account, url }) => {
      const shared = kind !== 'website' && links.filter((l) => l.kind === kind).length > 1
      return { kind, url, label: shared ? `@${account.replace(/^@/, '')}` : label }
    })
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}
