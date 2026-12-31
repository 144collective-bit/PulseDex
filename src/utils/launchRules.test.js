import { describe, expect, it } from 'vitest'
import { KNOWN_PULSE_TOKENS } from '../config/pulsechain'
import { PUMP_CREATED, PUMP_CURVE } from '../config/launchpads'
import { checkLaunch, isImpostor, launchIn } from './launchRules'

const good = { name: 'Moon Frog', symbol: 'FROG' }
const errorsFor = (more) => checkLaunch({ ...good, ...more }).errors

describe('isImpostor', () => {
  it('knows every coin the site itself names', () => {
    for (const t of KNOWN_PULSE_TOKENS) expect(isImpostor(t.symbol), t.symbol).toBe(true)
  })
  it.each(['hex', '$HEX', 'H3X', 'ĤÉX', 'H-E-X', 'HEX™', 'PL$X', 'P1sx', 'Puls3Chain', 'HEX Official', 'The Real HEX', 'HEXcoin', 'pulse dex token', 'USDС'.replace('С', 'C'), 'Tether'])(
    'catches %s', (name) => expect(isImpostor(name)).toBe(true))
  it.each(['FROG', 'Hexagon', 'Pulsar', 'Moon Frog', 'Dailies', 'LibertyRUG', 'Linked Ducks', 'New Moon'])(
    'leaves %s alone', (name) => expect(isImpostor(name)).toBe(false))
})

describe('checkLaunch', () => {
  it('takes an ordinary coin and tidies its links', () => {
    expect(checkLaunch({ ...good, description: 'Ribbit', website: 'https://frog.example', twitter: '@frog', telegram: 't.me/frogs' })).toEqual({
      ok: true, errors: {},
      value: { ...good, description: 'Ribbit', website: 'https://frog.example/', twitter: 'https://x.com/frog', telegram: 'https://t.me/frogs' },
    })
  })
  it('refuses letters from other alphabets, hidden ones and markup', () => {
    // Cyrillic, Greek, fullwidth, zero-width, right-to-left, small capitals, a tag.
    for (const name of ['НЕХ', 'ΗΕΧ', 'HEX', 'Fr\u200bog', 'Fr\u202eog', 'ʜᴇx', '<b>Frog</b>', 'Frog\nX', '   ', '🐸']) expect(errorsFor({ name }).name, JSON.stringify(name)).toBeTruthy()
    for (const symbol of ['FR OG', 'FRОG', 'F.G', 'A'.repeat(13), '']) expect(errorsFor({ symbol }).symbol, symbol).toBeTruthy()
  })
  it.each([
    'javascript:alert(1)', 'data:text/html,x', 'http://frog.example', 'https://pulsex.com@evil.example', 'https://pulsedex-claim.com',
    'https://pulsedex.net.evil.example', 'https://pu1sex.app', 'https://xn--hx-dja.com', 'https://pulsеx.com', 'https://192.168.0.1', 'https://frog.example:8443', 'frog',
  ])('refuses the website %s', (website) => expect(errorsFor({ website }).website).toBeTruthy())
  it('lets a project link to the real thing', () => {
    expect(errorsFor({ website: 'https://app.pulsex.com/' })).toEqual({})
  })
  it('refuses social links that lead anywhere else', () => {
    for (const twitter of ['https://evil.example/frog', 'https://x.com.evil.example/frog', 'https://x.com/frog/status/1', 'x.com@evil.example', 'javascript:1']) expect(errorsFor({ twitter }).twitter, twitter).toBeTruthy()
    for (const telegram of ['https://evil.example', 'https://t.me/a/b', 'https://t.me/proxy?server=evil', 'ab']) {
      const { errors, value } = checkLaunch({ ...good, telegram })
      expect(errors.telegram || !value.telegram.includes('?'), telegram).toBeTruthy()
    }
  })
  it('keeps links and wallet phishing out of the description', () => {
    for (const description of ['go to https://evil.example', 'www.evil.example', 'Enter your seed phrase to claim', 'send your private key', 'x'.repeat(301)]) expect(errorsFor({ description }).description, description).toBeTruthy()
  })
  it('survives anything sent as a field', () => {
    for (const odd of [null, undefined, 7, {}, [], { name: {}, symbol: [], website: 5 }]) expect(checkLaunch(odd).ok).toBe(false)
  })
})

describe('launchIn', () => {
  // The launch of LibertyRUG, as the chain has it.
  const log = {
    address: PUMP_CURVE.toLowerCase(),
    topics: [PUMP_CREATED, '0x0000000000000000000000006efe4a0c71557e4950836c6e369e4820c43d1d9b', '0x0000000000000000000000001d9db90eff7bd61d020da06c73092a83e2a142ea'],
    data: '0x000000000000000000000000000000000000000000000000000000000000008000000000000000000000000000000000000000000000000000000000000000c000000000000000000000000000000000000000000000000000cb032035736db6000000000000000000000000000000000000000000000000000000006b35e17d000000000000000000000000000000000000000000000000000000000000000a4c69626572747952554700000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000a4c69626572747952554700000000000000000000000000000000000000000000',
  }
  it('reads the coin and who made it', () => {
    expect(launchIn({ status: 'success', logs: [log] })).toEqual({
      address: '0x6efe4a0c71557e4950836c6e369e4820c43d1d9b', creator: '0x1d9db90eff7bd61d020da06c73092a83e2a142ea', name: 'LibertyRUG', symbol: 'LibertyRUG', at: 1798693245,
    })
  })
  it('ignores the same log from any other contract, and failed transactions', () => {
    expect(launchIn({ status: 'success', logs: [{ ...log, address: '0x' + '1'.repeat(40) }] })).toBeNull()
    expect(launchIn({ status: 'reverted', logs: [log] })).toBeNull()
    expect(launchIn({ status: 'success', logs: [{ ...log, data: '0x' }] })).toBeNull()
    expect(launchIn(null)).toBeNull()
  })
})
