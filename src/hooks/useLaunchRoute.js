import { useCallback, useEffect, useState } from 'react'

const isLaunch = () => /^\/launch\/?$/.test(window.location.pathname)

/** The launch page at /launch, linkable like a token page. See useTokenRoute. */
export function useLaunchRoute() {
  const [launching, setLaunching] = useState(isLaunch)
  useEffect(() => {
    const onPop = () => setLaunching(isLaunch())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const openLaunch = useCallback(() => {
    window.history.pushState({}, '', '/launch')
    setLaunching(true)
    window.scrollTo(0, 0)
  }, [])
  // The address is left to whoever opens the next page.
  const closeLaunch = useCallback(() => setLaunching(false), [])
  return { launching, openLaunch, closeLaunch }
}
