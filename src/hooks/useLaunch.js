import { useCallback, useState, useSyncExternalStore } from 'react'
import { useAccount, useWriteContract } from 'wagmi'
import { pulsechain } from '../config/pulsechain'
import { askToLaunch, keepPending, loadLaunches, readPending, saveLaunch } from '../services/launchBook'
import { runLaunch } from '../services/launchTrade'

// Outside React, so leaving the page does not lose track of a launch in the air.
let current = { step: 'idle' }
const listeners = new Set()
const publish = (next) => {
  current = next
  listeners.forEach((tell) => tell())
}
const subscribe = (tell) => {
  listeners.add(tell)
  return () => listeners.delete(tell)
}
const BUSY = new Set(['checking', 'sign', 'sending', 'saving'])

async function save(draft, tx) {
  const { address } = await saveLaunch(draft, tx)
  keepPending(null)
  loadLaunches({ force: true })
  return address
}

export function useLaunch() {
  const state = useSyncExternalStore(subscribe, () => current, () => current)
  const { address } = useAccount()
  const { writeContractAsync } = useWriteContract()
  const [pending, setPending] = useState(readPending)

  const start = useCallback(async (draft, buy) => {
    if (BUSY.has(current.step) || !address) return
    await runLaunch({
      coin: { name: draft.name, symbol: draft.symbol }, buy, owner: address,
      allowed: () => askToLaunch(draft),
      write: (call) => writeContractAsync({ ...call, account: address, chainId: pulsechain.id }),
      onSent: (tx) => keepPending({ tx, draft, wallet: address.toLowerCase() }),
      save: (tx) => save(draft, tx),
      onStep: publish,
    })
    // It never became a coin, so there is nothing to describe.
    if (current.step === 'failed') keepPending(null)
    setPending(readPending())
    return current.step
  }, [address, writeContractAsync])

  const retry = useCallback(async () => {
    const kept = readPending()
    if (!kept || BUSY.has(current.step)) return
    const about = { coin: kept.draft, hash: kept.tx }
    publish({ step: 'saving', ...about })
    try {
      publish({ step: 'done', ...about, address: await save(kept.draft, kept.tx) })
    } catch (err) {
      publish({ step: 'unsaved', ...about, message: err.message })
    }
    setPending(readPending())
  }, [])

  const forget = useCallback(() => {
    keepPending(null)
    setPending(null)
    publish({ step: 'idle' })
  }, [])

  return { state, busy: BUSY.has(state.step), start, retry, forget, pending, dismiss: () => publish({ step: 'idle' }) }
}
