import { createPublicClient, http, verifyMessage } from 'viem'

/**
 * PulseChain, read-only, for the signatures an elliptic-curve check cannot
 * settle.
 */
const client = createPublicClient({
  chain: {
    id: 369,
    name: 'PulseChain',
    nativeCurrency: { name: 'Pulse', symbol: 'PLS', decimals: 18 },
    rpcUrls: { default: { http: ['https://rpc.pulsechain.com'] } },
  },
  transport: http('https://rpc.pulsechain.com', { timeout: 6000 }),
})

/**
 * Did this address sign this message?
 *
 * Two checks, in an order that matters.
 *
 * First the pure one: recover the signer from the signature and compare. It
 * needs no network, and it is the whole answer for an ordinary wallet - so
 * signing in does not depend on a node being up.
 *
 * Only if that says no is the chain asked, through viem's public action,
 * which is what speaks EIP-1271 to a smart-contract wallet. Both callers used
 * to import `verifyMessage` from 'viem' and pass it a `client`, with a comment
 * saying that was what let a multisig through. That export is the pure helper
 * and ignores the argument, so no contract was ever asked and every contract
 * wallet was refused. A dev who launched from a multisig is exactly who the
 * claim flow has to work for.
 *
 * Fails closed: anything thrown, by either check, is a no.
 *
 * @returns {Promise<boolean>}
 */
export async function verifySignature({ address, message, signature }) {
  try {
    if (await verifyMessage({ address, message, signature })) return true
  } catch {
    // Not an elliptic-curve signature at all, which is what a contract
    // wallet's looks like. Fall through and ask the chain.
  }

  try {
    return (await client.verifyMessage({ address, message, signature })) === true
  } catch {
    return false
  }
}
