import { parseAbi } from 'viem'

/**
 * The launchpads the trading desk trades on.
 *
 * None of these teams publishes its curve contract's source. The addresses and
 * signatures below were read from the platforms' own sites and docs, then
 * checked against the chain: each quote was simulated as a trade, which passed
 * at the quoted amount and failed just above it.
 */

export const WPLS = '0xA1077a294dDE1B09bB078844df40758a5D0f9a27'
export const PLSX = '0x95B303987A60C71504D99Aa1b13B4DA07b0790ab'
export const HEX = '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39'

export const BLOCK_SECONDS = 10

export const PUMP_CURVE = '0x6538A83a81d855B965983161AF6a83e616D16fD5'
export const PUMP_ABI = parseAbi([
  'function createToken(string name, string symbol) payable returns (address)',
  'function buyTokenExactIn(address token, uint256 minTokensOut) payable',
  'function sellToken(address token, uint256 tokensIn, uint256 minPlsOut)',
  // The second word is the fee, already taken out of the first.
  'function getBuyAmountOut(address token, uint256 plsIn) view returns (uint256 out, uint256 fee)',
  'function getSellAmountOut(address token, uint256 tokensIn) view returns (uint256 out, uint256 fee)',
])

/** Logged when a coin is launched: its token, then its creator. */
export const PUMP_CREATED = '0xc12630d761ddbf18b9530f31d91e67493535a2b635711bcff59fded8bf381cce'
export const PUMP_FOR_SALE = 820_000_000

/** PLSX.FUN runs one contract per coin its launches are bought with. */
export const PLSXFUN_PADS = [
  { curve: '0xfA91f61F256d9d5851cdD26cDE5408523F551d63', quote: { symbol: 'PLSX', address: PLSX, decimals: 18 }, goal: 198_000_000 },
  { curve: '0x926a6813cf7b9fe274ebef038f01b3d22065f456', quote: { symbol: 'HEX', address: HEX, decimals: 8 }, goal: 198_000 },
  { curve: '0x23d591fD3FEE844eA6464Ba7c6554cbd1B0Ae948', quote: { symbol: 'PLS', address: null, decimals: 18 }, goal: 198_000_000 },
]
const PAD_SHARED = [
  'function getBuyAmountOut(address token, uint256 quoteIn) view returns (uint256 out, uint256 fee)',
  'function getSellAmountOut(address token, uint256 tokensIn) view returns (uint256 out, uint256 fee)',
  'function sell(address token, uint256 tokensIn, uint256 minOut) returns (uint256)',
  'function tokenInfo(address token) view returns (address creator, address pair, uint256 tokensSold, uint256 raised, bool launched, uint64 createdAt)',
]
export const PAD_ABI = parseAbi([...PAD_SHARED, 'function buy(address token, uint256 quoteIn, uint256 minOut) returns (uint256)'])
/** The PLS pad takes the amount as the value sent, not as an argument. */
export const PAD_NATIVE_ABI = parseAbi([...PAD_SHARED, 'function buy(address token, uint256 minOut) payable returns (uint256)'])
export const PAD_CREATED = '0xcdd696caabf915a69182910229d9e030e783be79e21f45024d20dda735911763'

/** Liberty Launch gives every token a curve contract of its own. */
export const LIBERTY_FACTORY = '0x8e14d787bdbd70A681ba4CAab006741c17838670'
export const LIBERTY_CREATED = '0x9a9b06b8d301322c171f13b5e7ff63898daa5816e820ec4166f67cd37e74e968'
/** A block before Liberty's first launch, where reading its history starts. */
export const LIBERTY_FROM = 28_249_000n
export const LIBERTY_GOAL = 192_000_000
export const LIBERTY_ABI = parseAbi([
  'function buyTokens(uint256 minTokensOut) payable',
  'function sellTokens(uint256 tokensIn, uint256 minPlsOut)',
  'function curveClosed() view returns (bool)',
  'function pool() view returns (address)',
])
/** Its quote functions have no published names, so they are called by selector. */
export const LIBERTY_QUOTE = { buy: '0x34d44e1e', sell: '0xf8640d87' }

export const VENUES = {
  pump: { label: 'pump.tires', fee: '1%', url: (a) => `https://pump.tires/token/${a}` },
  plsxfun: { label: 'PLSX.FUN', fee: '2%', url: (a) => `https://plsx.fun/token/${a}` },
  liberty: { label: 'Liberty Launch', fee: '1%', url: () => 'https://launchpad.libertyswap.finance/' },
}
