import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Search, ShieldCheck } from 'lucide-react'
import { Blank, Waiting } from '../States'
import { WPLS } from '../../config/dex'
import { useTokenSearch, useTradableTokens } from '../../hooks/useTradableTokens'
import { fetchTokenPairs } from '../../services/poolDepth'
import { rankTokens } from '../../services/tokenList'
import { formatAddress } from '../../utils/formatters'
import { partnersOf } from '../../utils/poolCompare'
import TokenLogo from '../TokenLogo'
import { dollars, plainSymbol } from './format'

const same = (a, b) => a?.toLowerCase() === b?.toLowerCase()
const usable = (t) => (t.isNative ? { ...t, address: WPLS } : t)

function Row({ token, note = '', onSelect }) {
  return (
    <li>
      <button type="button" className="pp-token" onClick={() => onSelect(token)}>
        <TokenLogo symbol={token.symbol} address={token.address} customUrl={token.logo} size={32} />
        <span>
          <b>{plainSymbol(token)}{token.verified && <ShieldCheck size={13} aria-label="Checked token" />}</b>
          {/* Names are anyone's to take. The address is what tells copies apart. */}
          <small>{token.name}{!token.verified && ` ${formatAddress(token.address)}`}</small>
        </span>
        {note && <em>{note}</em>}
      </button>
    </li>
  )
}

/** Choosing one side of a ratio, with what the other side trades against first. */
export default function TokenPicker({ label, against, onSelect, onBack }) {
  const [text, setText] = useState('')
  // On a phone the keyboard would cover the list it is meant to search.
  const [typing] = useState(() => window.matchMedia('(hover: hover)').matches)
  const query = text.trim()
  const { tokens, isLoading } = useTradableTokens()
  const { data: pairs } = useQuery({
    queryKey: ['tokenPools', against?.address.toLowerCase()],
    queryFn: () => fetchTokenPairs(against.address),
    enabled: Boolean(against),
    staleTime: 20_000,
    retry: 1,
  })

  const known = useMemo(() => new Map(tokens.map(usable).map((t) => [t.address.toLowerCase(), t])), [tokens])
  const listed = useMemo(
    () => rankTokens(tokens, { query }).map(usable).filter((t) => !same(t.address, against?.address)),
    [tokens, query, against]
  )
  const { tokens: found, isFetching } = useTokenSearch(query, { enabled: listed.length === 0 })
  const elsewhere = listed.length ? [] : found.filter((t) => !same(t.address, against?.address))
  const partners = query ? [] : partnersOf(pairs, against?.address)
  const paired = new Set(partners.map((t) => t.address.toLowerCase()))
  const rest = [...listed.filter((t) => !paired.has(t.address.toLowerCase())), ...elsewhere]

  return (
    <div className="pp-picker">
      <div className="pp-picker-head">
        <button type="button" className="pp-back is-shown" onClick={onBack}><ArrowLeft size={16} /> Back</button>
        <h3>{label}</h3>
      </div>
      <label className="pp-search">
        <Search size={15} aria-hidden="true" />
        <input type="search" autoFocus={typing} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search a name or paste an address" aria-label="Search tokens" />
      </label>
      {partners.length > 0 && (
        <>
          <h4>Has pools with {plainSymbol(against)}</h4>
          <ul>
            {partners.map((t) => (
              <Row key={t.address} token={known.get(t.address.toLowerCase()) || t} onSelect={onSelect} />
            ))}
          </ul>
        </>
      )}
      {rest.length > 0 && (
        <>
          {partners.length > 0 && <h4>All tokens</h4>}
          <ul>
            {rest.map((t) => (
              <Row key={t.address} token={t} note={Number.isFinite(t.liquidityUsd) && t.liquidityUsd > 0 ? `${dollars(t.liquidityUsd)} deep` : ''} onSelect={onSelect} />
            ))}
          </ul>
        </>
      )}
      {!rest.length && !partners.length && <div className="pp-empty">{isLoading || isFetching ? <Waiting label="Looking" /> : <Blank small icon={Search} title="No token found. Try its contract address." />}</div>}
    </div>
  )
}
