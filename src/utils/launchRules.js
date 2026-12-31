import { decodeAbiParameters } from 'viem'
import { PUMP_CREATED, PUMP_CURVE } from '../config/launchpads.js'
import { normaliseBio, normaliseLink } from './profileFields.js'

/**
 * What a coin launched from PulseDEX may be called and say.
 *
 * Shared: the form uses it to explain, the server uses it to decide. Anyone can
 * still launch on the pump.tires contract directly. What these rules control is
 * what PulseDEX helps launch and puts a picture and links beside.
 */

export const MAX_NAME = 32
export const MAX_SYMBOL = 12
export const LAUNCHES_PER_DAY = 5
export const LAUNCH_PICTURE_SIZE = 256

/** Coins and projects people would trust by name. Compared after folding. */
const RESERVED = [
  'PLS', 'WPLS', 'PLSX', 'HEX', 'eHEX', 'pHEX', 'INC', 'DAI', 'eDAI', 'pDAI', 'WETH', 'ETH', 'USDC', 'USDT', 'USDL',
  'HDRN', 'ICSA', 'PLSD', 'PLSB', 'ASIC', 'LINK', 'BTC', 'WBTC', 'BNB', 'SOL', 'XRP', 'LOAN', 'ZKX', 'DEX',
  'Pulse Chain', 'PulseX', 'PulseDEX', 'Pulse Bridge', 'Pulse', 'Incentive', 'Hedron', 'Icosa', 'pump.tires', 'PLSX.FUN',
  'Liberty Swap', 'Liberty Launch', 'Bitcoin', 'Ethereum', 'Ether', 'Tether', 'Tether USD', 'USD Coin', 'Chainlink',
  'Dai Stablecoin', 'Wrapped Pulse', 'Wrapped Ether', 'Wrapped Bitcoin', 'Solana', 'MetaMask', 'Rabby', 'Internet Money',
]
/** Look like another letter, or are one that does not come apart when folded. */
const LOOKALIKES = { 0: 'o', 1: 'l', i: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', $: 's', '|': 'l', '!': 'l', '@': 'a', ı: 'l', ł: 'l', ø: 'o', đ: 'd', ħ: 'h', ŧ: 't', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'p', ð: 'd', ŋ: 'n', ĸ: 'k', ſ: 's' }

/** Text as it looks at a glance: "ĤEX", "H3X" and "h e x" are all "hex". */
export function fold(text) {
  return String(text).trim().replace(/^\$+/, '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/./gsu, (c) => LOOKALIKES[c] ?? c)
    .replace(/[^a-z]/g, '')
}
const FOLDED = new Set(RESERVED.map(fold))
const FILLER = ['official', 'original', 'real', 'the', 'new', 'token', 'coin'].map(fold).join('|')
const PADDING = new RegExp(`^(?:${FILLER})+|(?:${FILLER})+$`, 'g')

/** Whether a name would be taken for a coin or project people already trust. */
export function isImpostor(text) {
  const plain = fold(text)
  return FOLDED.has(plain) || FOLDED.has(plain.replace(PADDING, ''))
}

/** Sites people sign in to or trade on, and the only address each really has. */
const HOMES = { pulsedex: 'pulsedex.net', pulsex: 'pulsex.com', pumptires: 'pump.tires', metamask: 'metamask.io', rabby: 'rabby.io', walletconnect: 'walletconnect.com' }

function website(raw) {
  const link = normaliseLink(raw)
  if (!link) return null
  const { hostname, port } = new URL(link.url)
  // Foreign letters show as xn-- here and as a lookalike in the address bar.
  if (port || /(^|\.)xn--/.test(hostname) || !/\.[a-z][a-z0-9-]*$/.test(hostname)) return null
  const looks = fold(hostname)
  const posing = Object.entries(HOMES).some(([name, home]) =>
    looks.includes(fold(name)) && hostname !== home && !hostname.endsWith(`.${home}`))
  return posing ? null : link.url
}

/** A handle, or a link to one, and nothing else on that site. */
function handle(raw, hosts, shape, base) {
  let text = raw
  if (/[/.]/.test(raw)) {
    let url
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    } catch {
      return null
    }
    if (url.username || url.password || url.port || !hosts.includes(url.hostname.replace(/^(www|mobile)\./, ''))) return null
    text = url.pathname.replace(/^\/|\/$/g, '')
  }
  text = text.replace(/^@/, '')
  return shape.test(text) ? `${base}${text}` : null
}

const LINKS = {
  website: { read: website, bad: 'Use a full https:// address. Sites posing as another project are refused.' },
  twitter: { read: (v) => handle(v, ['x.com', 'twitter.com'], /^[A-Za-z0-9_]{1,15}$/, 'https://x.com/'), bad: 'Use an X handle or a link to an X account.' },
  telegram: { read: (v) => handle(v, ['t.me', 'telegram.me'], /^(?:[A-Za-z][A-Za-z0-9_]{3,31}|\+[A-Za-z0-9_-]{8,40})$/, 'https://t.me/'), bad: 'Use a Telegram name or a t.me link.' },
}

const POSING = 'That is too close to a coin or project people already know.'
const asText = (v) => (typeof v === 'string' ? v : '')

/**
 * @param {object} raw whatever was typed or sent
 * @returns {{ ok: boolean, errors: Record<string, string>, value: object }}
 */
export function checkLaunch(raw) {
  const errors = {}
  const name = asText(raw?.name).trim()
  const symbol = asText(raw?.symbol).trim()

  // Letters from other alphabets are refused outright: some are identical to ours.
  if (!name) errors.name = 'Give the coin a name.'
  else if (name.length > MAX_NAME) errors.name = `Keep the name to ${MAX_NAME} characters.`
  else if (!/^[\x20-\x7e\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u017f]+$/.test(name) || !/[A-Za-z0-9]/.test(name)) errors.name = 'Use English letters, accents, numbers and simple punctuation.'
  else if (/[<>]|:\/\/|www\./i.test(name) || / {2}/.test(name)) errors.name = 'No links, brackets or double spaces in the name.'
  else if (isImpostor(name)) errors.name = POSING

  if (!symbol) errors.symbol = 'Give the coin a symbol.'
  else if (!/^\$?[A-Za-z0-9]+$/.test(symbol)) errors.symbol = 'Use only letters and numbers.'
  else if (symbol.length > MAX_SYMBOL) errors.symbol = `Keep the symbol to ${MAX_SYMBOL} characters.`
  else if (isImpostor(symbol)) errors.symbol = POSING

  const typed = asText(raw?.description).trim()
  const description = typed ? normaliseBio(typed) : null
  if (typed && !description) errors.description = 'Keep the description to 300 characters.'
  else if (/:\/\/|www\.|t\.me\//i.test(description || '')) errors.description = 'Put links in the link boxes, not here.'
  else if (/(seed|recovery|secret)\s*(phrase|words)|private\s*key/i.test(description || '')) errors.description = 'Descriptions cannot ask about wallet keys or phrases.'

  const value = { name, symbol, description }
  for (const [field, { read, bad }] of Object.entries(LINKS)) {
    const text = asText(raw?.[field]).trim()
    value[field] = text ? read(text) : null
    if (text && !value[field]) errors[field] = bad
  }
  return { ok: Object.keys(errors).length === 0, errors, value }
}

/** The coin a transaction launched on pump.tires, read from what the contract logged. */
export function launchIn(receipt) {
  if (receipt?.status !== 'success') return null
  const log = receipt.logs.find((l) => l.address.toLowerCase() === PUMP_CURVE.toLowerCase() && l.topics[0] === PUMP_CREATED)
  if (!log) return null
  try {
    const [name, symbol, , at] = decodeAbiParameters(
      [{ type: 'string' }, { type: 'string' }, { type: 'uint256' }, { type: 'uint256' }], log.data)
    return { address: `0x${log.topics[1].slice(-40)}`.toLowerCase(), creator: `0x${log.topics[2].slice(-40)}`.toLowerCase(), name, symbol, at: Number(at) }
  } catch {
    return null
  }
}
