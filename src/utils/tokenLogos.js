import { getAddress } from 'viem'
import { plsfolioLogoUrl } from './plsfolioLogos'

/**
 * Artwork shipped with the app for the tokens people meet most, by contract.
 *
 * Served from our own domain because the market's image host has nothing for
 * DAI, USDC, USDT, WETH, WBTC, HDRN or LINK, and answers ATROPA with a fully
 * transparent picture - which loads, so no fallback ever fires.
 *
 * Every address was read back from the chain (symbol, name and decimals) when
 * this was written. Several earlier entries named contracts that do not exist,
 * so check a new one the same way rather than copying it from a list.
 *
 * Bridged coins and PulseChain's own copies of them are separate contracts at
 * very different prices, and wear different rings: blue came over the bridge,
 * pink was copied at the fork. Never point one at the other's picture.
 */
export const TOKEN_LOGO_MAP = {
  '0xa1077a294dde1b09bb078844df40758a5d0f9a27': '/tokens/pls.png', // WPLS
  '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee': '/tokens/pls.png', // native PLS
  '0x95b303987a60c71504d99aa1b13b4da07b0790ab': '/tokens/plsx.png',
  '0x2b591e99afe9f32eaa6214f7b7629768c40eeb39': '/tokens/hex.png',
  '0x2fa878ab3f87cc1c9737fc071108f904c0b0c95d': '/tokens/inc.png',
  '0xf6f8db0aba00007681f8faf16a0fda1c9b030b11': '/tokens/prvx.png',

  // Bridged from Ethereum
  '0x57fde0a71132198bbec939b98976993d8d89d225': '/tokens/ehex.png',
  '0xefd766ccb38eaf1dfd701853bfce31359239f305': '/tokens/dai.png',
  '0x02dcdd04e3f455d838cd1249292c58f3b79e3c3c': '/tokens/weth.png',
  '0x15d38573d2feeb82e7ad5187ab8c1d52810b1f07': '/tokens/usdc.png',
  '0x0cb6f5a34ad42ec934882a05265a7d5f59b51a2f': '/tokens/usdt.png',
  '0xb17d901469b9208b17d916112988a3fed19b5ca1': '/tokens/wbtc.png',
  '0xee2d275dbb79c7871f8c6eb2a4d0687dd85409d1': '/tokens/link.png',

  // PulseChain's copies, at their Ethereum addresses
  '0x6b175474e89094c44da98b954eedeac495271d0f': '/tokens/pdai.png',
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': '/tokens/pusdc.png',
  '0xdac17f958d2ee523a2206206994597c13d831ec7': '/tokens/pusdt.png',
  '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599': '/tokens/pwbtc.png',
  '0x514910771af9ca656af840dff83e8264ecf986ca': '/tokens/plink.png',

  '0x3819f64f282bf135d62168c1e513280daf905e06': '/tokens/hdrn.png',
  '0x34f0915a5f15a66eba86f6a58be1a471fb7836a7': '/tokens/plsd.png',
  '0x5ee84583f67d5ecea5420dbb42b462896e7f8d06': '/tokens/plsb.png',
  '0xcfcffe432a48db53f59c301422d2edd77b2a88d7': '/tokens/texan.png',
  '0x9159f1d2a9f51998fc9ab03fbd8f265ab14a1b3b': '/tokens/loan.png',
  '0x9f8182ad65c53fd78bd07648a1b3ddcb675c6772': '/tokens/toni.png',
  '0x7b39712ef45f7dced2bbdf11f3d5046ba61da719': '/tokens/9mm.png',
  '0x3ca80d83277e721171284667829c686527b8b3c5': '/tokens/9inch.png',
  '0xcc78a0acdf847a2c1714d2a925bb4477df5d48a6': '/tokens/atropa.png',
}

/**
 * Artwork by symbol, for the few callers holding a name and no contract.
 *
 * Consulted only when there is no address. Anyone can deploy a token called
 * HEX, and lending it the real one's logo is how a buyer gets fooled.
 */
const LOGO_BY_SYMBOL = {
  PLS: '/tokens/pls.png',
  WPLS: '/tokens/pls.png',
  PLSX: '/tokens/plsx.png',
  HEX: '/tokens/hex.png',
  EHEX: '/tokens/ehex.png',
  INC: '/tokens/inc.png',
  PRVX: '/tokens/prvx.png',
  DAI: '/tokens/dai.png',
  USDC: '/tokens/usdc.png',
  USDT: '/tokens/usdt.png',
  WETH: '/tokens/weth.png',
  WBTC: '/tokens/wbtc.png',
  HDRN: '/tokens/hdrn.png',
}

const isImageUrl = (url) => typeof url === 'string' && /^(https?:\/\/|\/(?!\/))/.test(url)

/** Our own artwork for a contract, or null. */
export function curatedLogo(address) {
  return TOKEN_LOGO_MAP[String(address || '').toLowerCase().trim()] || null
}

/**
 * Every place a token's logo might be, best first. The component walks the
 * list until one loads, and shows initials when none does.
 */
export function logoCandidates({ symbol = '', address = '', customUrl = null } = {}) {
  const addr = String(address || '').toLowerCase().trim()
  const custom = isImageUrl(customUrl) ? customUrl : null

  if (!/^0x[0-9a-f]{40}$/.test(addr)) {
    const bySymbol = LOGO_BY_SYMBOL[String(symbol || '').toUpperCase().trim()]
    return [...new Set([custom, bySymbol].filter(Boolean))]
  }

  return [
    ...new Set(
      [
        curatedLogo(addr),
        // What the market lists for this pair.
        custom,
        // Community artwork ahead of DexScreener's thumbnail: it is larger, and
        // never blank.
        plsfolioLogoUrl(addr),
        `https://dd.dexscreener.com/ds-data/tokens/pulsechain/${addr}.png`,
        // Assets copied from Ethereum at the fork. Its folders are named by
        // checksummed address, and a lower-case one always 404s.
        `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/${getAddress(addr)}/logo.png`,
      ].filter(Boolean),
    ),
  ]
}
