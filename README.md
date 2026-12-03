# PulseDex

A screener, charting, portfolio and social app for [PulseChain](https://pulsechain.com),
live at **[pulsedex.net](https://pulsedex.net)**.

## What's in it

| | |
|---|---|
| **Home** | Core PulseChain assets, movers and a ticker |
| **Screener** | Live pairs with candlestick charts, indicators, drawing tools and trade history |
| **Trenches** | The pump.tires bonding-curve board: new launches, graduations, quality filters, alerts |
| **Social** | A feed of posts and replies, profiles with a picture and a banner, follows, mentions and notifications, a way to find people, and five chat rooms. Anyone can read; writing needs a wallet signature |
| **Portfolio** | Balances and holdings across wallets, with a watchlist |
| **Token and profile pages** | The two parts of the app with their own URLs: `/token/<address>` and `/u/<address>` |

Three things are built and deliberately switched off in `src/config/features.js`:
the **swap terminal**, the **markets** overview, and candles built from on-chain
swaps. Nothing is deleted - the code and its tests are still here. The widget
dashboard in `src/dashboard/` is likewise present, tested and not reachable.

## Running it

Node 24 (see `.nvmrc`). The lockfile is written by npm 11, which ships with it;
`npm ci` on an older npm can refuse it with `Missing: ... from lock file`.

```bash
npm ci
npm run dev
```

That starts Vite on port 5173 and also serves the handlers in `api/`, so
sign-in and the social section work locally rather than only after a deploy.

The app runs without configuration: home, the screener, charts, trenches and
portfolio all read public APIs. Sign-in and the social section need the
variables below.

### Configuration

Copy `.env.example` to `.env.local`. Each variable is documented there, with
what it does and whether it is secret - except `SITE_PASSWORD`, which is
described at the top of `middleware.js`. In short:

| Variable | Needed for | Public? |
|---|---|---|
| `SESSION_SECRET` | wallet sign-in | **secret** |
| `VITE_SUPABASE_URL` | the social section | public |
| `VITE_SUPABASE_ANON_KEY` | reading it, under row level security | public |
| `SUPABASE_SERVICE_ROLE_KEY` | every write, server only | **secret** |
| `ADMIN_ADDRESSES` | moderation | public |
| `VITE_WALLETCONNECT_PROJECT_ID` | mobile wallets | public |
| `SITE_PASSWORD` | puts a password over the whole site | **secret** |

Anything named `VITE_*` is inlined into the browser bundle by design. A secret
must never carry that prefix.

Absent configuration is handled the same way throughout: the feature is not
offered rather than offered broken. No `SESSION_SECRET` and sign-in is
unavailable; no Supabase variables and the social page says so; no
WalletConnect id and that option is simply not listed.

### The database

The social section needs a [Supabase](https://supabase.com) project. Run the
SQL files in `supabase/migrations/` against it in order - nothing applies them
automatically - then set the three Supabase variables and rebuild. `VITE_*`
values are baked in at build time, so setting them is not enough on its own.

The migrations are the security model, not just a schema. Reads are open to the
public key, and there is deliberately no insert, update or delete policy for
any role, which is what makes that key safe to ship. Every write goes through
`api/`, which checks the sign-in cookie first.

`GET /api/health` runs the app's real queries against the database and reports
which ones work. It is the quickest way to learn that a migration was missed.

## Tests

```bash
npm test              # once
npm run test:watch    # re-runs only what a change affects
npm run test:changed  # only the tests covering the files you touched
npm run test:coverage # writes coverage/ and prints a summary
```

Vitest, sharing `vite.config.js` so tests resolve modules exactly as the app
does — the source imports without file extensions, which plain Node cannot
follow.

The suite is deliberately weighted toward logic that has broken before rather
than toward coverage: the swap reconstruction and its explorer field names, the
candle service's distinction between an unreadable response and an empty pool,
the dashboard reducer and its undo stack, the module error boundary's reset
state machine, the request deadline, the explorer retry policy, scoped storage
and the write notification that stops two surfaces overwriting each other, the
SIWE message round trip, the indicator maths, the launch quality filters, and a
guard that fails if the wallet connectors ever go back to being extension-only.

Everything runs in Node with no DOM. Anything needing a browser is verified by
driving the real app instead - see the next section.

Shared fakes live in `src/test/fixtures.js` - responses, a memory
`localStorage`, a `window` complete enough for wallet discovery, candle
builders. They are there because the same three fakes were being rewritten in
every file that needed them, each slightly differently, which is how a test
starts passing for the wrong reason.

Coverage is measured only over the logic these tests aim at - services, utils,
the dashboard reducer, the connector config. Counting components would report a
number near zero and mean nothing, since they are checked by driving the app.

Almost all of the wall-clock time is importing wagmi and viem for the two
connector-config tests; the assertions themselves take under a third of a
second in total.

## Checking more than the code

```bash
npm run lint           # oxlint
npm run check:api      # loads every API handler the way Vercel's Node runtime does
npm run build
npm run smoke:browser -- http://127.0.0.1:4173   # opens every page in a real browser
npm run stress -- http://127.0.0.1:4173          # empty, refusing and null-filled databases, a phone, signed out
npm run smoke -- https://pulsedex.net            # asks a deployment whether it works
```

The two browser passes need a built app being served (`npm run build`, then
`npm run preview`) and answer Supabase themselves, so they need no credentials.
Build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set to any value
first, or the social pages ask for nothing and prove nothing.

CI (`.github/workflows/ci.yml`) runs all of it except the last on every push. A
second workflow runs `smoke` against each deployment once Vercel reports it
ready.

## Layout

```
src/
  components/   views and UI, including dex/ and social/
  dashboard/    a separate widget system, currently unreachable
  services/     every external API, the social reads, and the swap machinery
  hooks/        data loading, routing and wallet interaction
  utils/        pure logic, which is where the tests point
  config/       feature flags, chains, rooms, query strings, wagmi connectors
api/
  router.js     the one serverless function every route sits behind
  _routes/      the handlers: sign-in, posts, chat, follows, profiles, notifications, candles, health
  _lib/         session, guards and the server-side database client
supabase/       SQL migrations, run by hand
scripts/        the smoke, stress and measurement harnesses
middleware.js   the optional site-wide password, enforced at the edge
```

Rules that a server handler enforces live in `src/utils/` and are imported by
it, because the test runner only collects `src/**/*.test.js`. `middleware.js`
and `src/utils/siteGate.js` are the clearest example of the split.

## Deploying

Vercel builds from `main` and deploys to pulsedex.net. CI does not gate the
deploy - a red run means the commit is broken, not that the site is stuck.

## Stack

React 19, Vite 8, wagmi and viem for wallets, TanStack Query for data,
lightweight-charts for candles, Supabase for the social section, oxlint,
Vitest, and Playwright's browser driver for the smoke passes.
