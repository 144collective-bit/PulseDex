import { describe, it, expect } from 'vitest'
import { SOCIAL_ROUTES, isRouteOff, needsDatabase } from './socialGate.js'
import { routeKey } from '../../api/router.js'

describe('isRouteOff', () => {
  it('closes every chat and forum route while social is off', () => {
    for (const key of SOCIAL_ROUTES) {
      expect(isRouteOff(key, { social: false })).toBe(true)
    }
  })

  it('opens them again when social is on', () => {
    for (const key of SOCIAL_ROUTES) {
      expect(isRouteOff(key, { social: true })).toBe(false)
    }
  })

  it('treats a missing flag as off', () => {
    expect(isRouteOff('chat/messages', {})).toBe(true)
    expect(isRouteOff('chat/messages', undefined)).toBe(true)
  })

  it('closes publishing a profile, which only chat ever showed', () => {
    for (const key of ['profile', 'profile/avatar', 'profile/banner']) {
      expect(isRouteOff(key, { social: false })).toBe(true)
    }
  })

  it('leaves sign-in, candles and health alone', () => {
    for (const key of ['auth/nonce', 'auth/verify', 'auth/me', 'auth/logout', 'candles', 'health']) {
      expect(isRouteOff(key, { social: false })).toBe(false)
    }
  })

  it('names only routes the router actually has', () => {
    // A typo here would leave the real route open while this list looked right.
    for (const key of SOCIAL_ROUTES) expect(routeKey(key)).toBe(key)
  })

  it('has nothing to say about a route that does not exist', () => {
    expect(isRouteOff(null, { social: false })).toBe(false)
  })
})

describe('needsDatabase', () => {
  it('needs one only while the social section is on', () => {
    expect(needsDatabase({ social: true })).toBe(true)
    expect(needsDatabase({ social: false })).toBe(false)
    expect(needsDatabase({})).toBe(false)
  })
})
