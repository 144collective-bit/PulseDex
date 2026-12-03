# CLAUDE.md

Guidance for Claude Code when working in this repository. README.md covers what
the app is and how to run it; this covers what takes a while to work out by
reading.

## Commands

```bash
npm run dev            # Vite dev server on 5173, also serves api/ (see "The api shim")
npm test               # full suite, once
npm run test:changed   # only the tests covering the files you touched
npm run lint           # oxlint
npm run check:api      # imports every API handler the way Vercel's Node runtime does
npm run build          # production build into dist/
npm run smoke:browser -- <url>   # opens every page in Chromium
npm run stress -- <url>          # hostile data, a phone, signed out, fast tab switching
npm run smoke -- <url>           # asks a deployment whether it works
npm run logos          # regenerates src/data/plsfolioLogos.json
```

One test file, or one test:

```bash
npx vitest run src/utils/chatMessage.test.js
npx vitest run -t "refuses a message past the limit"
```

Node 24, per `.nvmrc`, matching the Vercel project. The lockfile is written by
npm 11: `npm ci` on npm 10 can fail with `Missing: ox@... from lock file`, which
is the npm major and not a broken lockfile.

The browser passes need a build made with `VITE_SUPABASE_URL` and
`VITE_SUPABASE_ANON_KEY` set (any value; the harness answers Supabase itself)
and served by `vite preview`. They look for Chromium at `CHROMIUM_PATH`.

## Architecture

A React SPA built by Vite, deployed on Vercel, with serverless handlers in
`api/`. There is no framework router and no server rendering.

**Navigation is state, not routes.** `App.jsx` holds `activeTab` and renders one
view per value. Two things have URLs, each through `history.pushState`: a token
(`/token/<address>`, `src/hooks/useTokenRoute.js`) and a profile
(`/u/<address>`, `src/hooks/useProfileRoute.js`). `vercel.json` rewrites every
non-`/api` path to `index.html` so those survive a reload. Nothing else is
linkable, including which chat room or social tab is open.

**Features are flags.** `src/config/features.js` decides what exists. Switching
something off hides it and deletes nothing, which is why the swap terminal
(`DexTerminal`, `SwapPanel`, `src/services/swap*.js` and their tests) is still
present and tested while unreachable. Commented-out blocks marked as
temporarily hidden, such as the wallet menu in `Navbar.jsx`, follow the same
rule - the unused state around them is kept on purpose.

**One serverless function.** Every route is a handler in `api/_routes/`,
dispatched by an explicit table in `api/router.js` and reached through a
rewrite in `vercel.json`. The Hobby plan's function limit is why; the comment
at the top of `router.js` has the history. Adding a route means adding the
file and a line in that table.

**Logic lives in `src/`, handlers stay thin.** Vitest only collects
`src/**/*.test.js`, so anything decided inside `api/` or `middleware.js` is
untested where it sits. Put the decision in `src/utils/` and import it:

| Thin caller | Tested logic it imports |
|---|---|
| `middleware.js` | `src/utils/siteGate.js` |
| `api/_routes/chat/messages.js` | `src/utils/chatMessage.js`, `chatAdmin.js`, `chatRate.js`, `src/config/rooms.js` |
| `api/_routes/posts.js` | `src/utils/post.js`, `chatAdmin.js`, `chatRate.js` |
| `api/_routes/profile.js` | `src/utils/profileFields.js`, `chatMessage.js` |
| `api/_routes/profile/avatar.js`, `banner.js` | `src/utils/avatarUpload.js` |
| `api/_lib/notify.js` | `src/utils/mentions.js` |

Imports inside `api/` need file extensions. Vite resolves without them and
Node does not, so a handler can pass lint, test and build and still fail at the
first request. `npm run check:api` is what catches it.

### Auth

Wallet sign-in (SIWE). `auth/nonce` issues a nonce in a signed cookie,
`auth/verify` checks the signature against it, and the session is a JWT in an
httpOnly cookie - no datastore. `api/_lib/session.js` has the details;
`api/_lib/guard.js` holds the CSRF check and an in-memory per-IP rate limiter.

The session cookie is the only source of identity on the server. Never read an
address from a request body.

### Social

Reads and writes go to different places on purpose:

- **Read**: the browser queries Supabase directly with the public key. Row
  level security grants `select` and defines no insert, update or delete policy
  for any role, so the key in the bundle can only read. Realtime delivers new
  chat messages.
- **Write**: a `POST` to `api/` verifies the sign-in cookie, validates,
  rate-limits, then writes with the service-role key, which never reaches the
  browser.

The select strings live in `src/config/queries.js` and are shared by the
browser and `api/_routes/health.js`, which runs them against the real database.
A select string is valid JavaScript whatever it says; `/api/health` is the
check that it is also valid to Postgres.

Rooms are a fixed list in `src/config/rooms.js`, validated on every write.
Removal is a `deleted_at` timestamp, not a delete. Moderators come from
`ADMIN_ADDRESSES`, resolved server-side.

Schema changes are SQL files in `supabase/migrations/`, **run by hand** against
the Supabase project. Nothing applies them automatically, so a change needing
one is not finished when the code merges. There is no `0006`.

### Market data

`src/services/` wraps DexScreener, GeckoTerminal, PulseScan and pump.tires.
Candles go through the `candles` route rather than the browser: GeckoTerminal
drops its CORS header when rate-limited, which is indistinguishable from being
offline, and proxying lets one upstream request serve every visitor.

### Wallets

`src/config/wagmi.js` builds the connector list at module load. WalletConnect
is included only when `VITE_WALLETCONNECT_PROJECT_ID` is set - a connector with
no id fails the moment someone taps it. The connector tests are in separate
files because the list is decided at load time and they cannot share a module
registry.

### The site gate

`middleware.js` puts a password over everything at the edge when
`SITE_PASSWORD` is set, assets included. Unset, every request passes through.

## Testing

Node environment, no DOM. Components are not unit-tested; they are checked by
driving the real app, which is what `smoke:browser` and `stress` do. When a
change touches a component, a wallet or a chart, run those or open it in a
browser - the suite cannot see it.

Shared fakes are in `src/test/fixtures.js`.

The suite has been green and broken at the same time before: an unhandled
rejection makes vitest exit non-zero while reporting every test passed. Check
the exit code, not just the output.

## Deployment

Vercel builds from `main` and deploys to pulsedex.net. CI runs install, lint,
the API import check, tests, build and both browser passes, but does **not**
gate the deploy. A second workflow smokes each deployment once Vercel reports
it ready.

`VITE_`-prefixed variables are inlined into the bundle at build time:

1. Changing one in the Vercel dashboard does nothing until a **new build**.
   Code behind an unset flag is removed entirely, not merely inactive.
2. Anything secret must not carry the prefix.

`vite.config.js` lifts a named list of server-only variables into `process.env`
for local development, rather than everything.

### The api shim

`vite.config.js` includes a plugin that serves `api/` from the dev server,
adapting Node's req/res to the small Express-like surface the handlers use.
Without it the auth and social endpoints would only exist after a deploy.

## Gotchas

- **`VISIBLE_TABS` and `isTabVisible` in `features.js` are exported and used by
  nothing.** The nav is hardcoded in `Navbar.jsx`, `MobileBottomNav.jsx` and
  the conditional rendering in `App.jsx`; adding a tab means editing all three.
  The list still names `'dashboard'`, which is not reachable.
- **Lint reports about 110 warnings on a clean tree and exits zero.** Check
  that a change does not add to the count. Read them: three unused-parameter
  warnings in `avatarImage.js` were a real bug that cropped every banner
  square.
- Commit messages here explain why, not what, in prose. Match the style.
