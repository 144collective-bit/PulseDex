import { defineChain } from 'viem'
import { curatedLogo } from '../utils/tokenLogos'

export const pulsechain = defineChain({
  id: 369,
  name: 'PulseChain',
  nativeCurrency: {
    name: 'Pulse',
    symbol: 'PLS',
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: ['https://rpc.pulsechain.com', 'https://pulsechain-rpc.publicnode.com'],
      webSocket: ['wss://rpc.pulsechain.com'],
    },
  },
  blockExplorers: {
    default: {
      name: 'PulseScan',
      url: 'https://scan.pulsechain.com',
    },
    otterscan: {
      name: 'Otterscan',
      url: 'https://otter.pulsechain.com',
    },
  },
  contracts: {
    multicall3: {
      address: '0xcA11bde05977b3631167028862bE2a173976CA11',
      blockCreated: 14353601,
    },
  },
})

// Top PulseChain Tokens with metadata & standard contract addresses
const TOKENS = [
  {
    address: '0xA1077a294dDE1B09bB078844df40758a5D0f9a27',
    symbol: 'WPLS',
    name: 'Wrapped Pulse',
    decimals: 18,
    isNative: true,
  },
  {
    address: '0x95B303987A60C71504D99Aa1b13B4DA07b0790ab',
    symbol: 'PLSX',
    name: 'PulseX',
    decimals: 18,
  },
  {
    address: '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39',
    symbol: 'HEX',
    name: 'HEX (PulseChain)',
    decimals: 8,
  },
  {
    address: '0x57fde0a71132198BBeC939B98976993d8D89D225',
    // Bridged HEX, distinct from PulseChain's own at 0x2b59... and holding
    // separate pools. Both report "HEX" on chain and through the explorer, so
    // the picker would otherwise offer two identical rows for two different
    // tokens - and choosing the wrong one is a trade into the wrong pool.
    // eHEX is what the chain's own users call it.
    symbol: 'eHEX',
    name: 'HEX from Ethereum',
    decimals: 8,
  },
  {
    address: '0x2fa878Ab3F87CC1C9737Fc071108F904c0B0C95d',
    symbol: 'INC',
    name: 'Incentive Token',
    decimals: 18,
  },
  {
    address: '0xefD766cCb38EaF1dfd701853BFCe31359239F305',
    symbol: 'DAI',
    name: 'DAI from Ethereum',
    decimals: 18,
  },
  {
    address: '0x02DcdD04e3F455D838cd1249292C58f3B79e3C3C',
    symbol: 'WETH',
    name: 'ETH from Ethereum',
    decimals: 18,
  },
  {
    address: '0x15D38573d2feeb82e7ad5187aB8c1D52810B1f07',
    symbol: 'USDC',
    name: 'USDC from Ethereum',
    decimals: 6,
  },
  {
    address: '0x0Cb6F5a34ad42ec934882A05265A7d5F59b51A2f',
    symbol: 'USDT',
    name: 'USDT from Ethereum',
    decimals: 6,
  },
  {
    address: '0x3819f64f282bf135d62168C1e513280dAF905e06',
    symbol: 'HDRN',
    name: 'Hedron',
    decimals: 9,
  },
  {
    // This entry used to carry PLSX's address, so choosing PLSD bought PLSX.
    address: '0x34F0915a5f15a66Eba86F6a58bE1A471FB7836A7',
    symbol: 'PLSD',
    name: 'PulseDogecoin',
    decimals: 12,
  },
  {
    // The bridged token. 0x5149... is PulseChain's own copy, worth a fraction
    // of a cent, and was listed here under this name.
    address: '0xEe2D275Dbb79c7871F8C6eB2A4D0687dD85409D1',
    symbol: 'LINK',
    name: 'Chainlink from Ethereum',
    decimals: 18,
  },
]

export const KNOWN_PULSE_TOKENS = TOKENS.map((t) => ({ ...t, logo: curatedLogo(t.address) }))

// Default featured pair: PLSX / WPLS (PulseX v2 primary liquidity pool)
export const DEFAULT_PAIR_ADDRESS = '0x1b45b9148791d3a104184Cd5DFE5CE57193a3ee9'
export const PULSEX_ROUTER_V2 = '0x165C3410fC91EF562C50559f7d2289fEbed552d9'
export const PULSEX_ROUTER_V1 = '0x98bf93ebf5c380C0e6Ae8e192A7e2AE08edAcc02'
