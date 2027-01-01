import { describe, expect, it, vi } from 'vitest'
import { chartState } from './chartState.js'

const asking = { isPending: true, fetchStatus: 'fetching' }
const answered = { isPending: false, fetchStatus: 'idle', data: [] }
const refused = (error = new Error('rate limited')) => ({ isPending: false, fetchStatus: 'idle', isLoadingError: true, error, refetch: vi.fn() })

describe('chartState', () => {
  it('waits while anything is still being asked for', () => {
    expect(chartState([refused(), asking])).toMatchObject({ waiting: true, lost: false })
  })

  it('lets an answer through, even an empty one', () => {
    expect(chartState([answered])).toMatchObject({ waiting: false, lost: false })
  })

  it('does not wait on a query that is switched off', () => {
    expect(chartState([{ isPending: true, fetchStatus: 'idle' }])).toMatchObject({ waiting: false, lost: false })
  })

  it('is lost once every try was refused, and asks only those again', () => {
    const query = refused()
    const state = chartState([answered, query])
    expect(state).toMatchObject({ waiting: false, lost: true })
    state.retry()
    expect(query.refetch).toHaveBeenCalledOnce()
  })

  it('does not hold a token that has no history to wait for', () => {
    expect(chartState([refused(Object.assign(new Error('x'), { noHistory: true }))]).lost).toBe(false)
  })
})
