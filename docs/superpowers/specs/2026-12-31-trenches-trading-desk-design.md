# Trenches trading desk

## Why
Meme coins on PulseChain launch on several platforms. The desk puts pump.tires,
PLSX.FUN and Liberty Launch in one place, under the Trenches board, and trades
each against its own contract from the visitor's wallet.

## Approaches
- pump.tires first, others later. Smaller, but not what was asked for.
- A dashboard with links out and no trading.
- **Chosen: all three platforms in one launch**, trading locked until a real
  buy and sell have gone through it.

## How it works
- Coins: pump.tires from its API, the other two from the chain. Liberty's list
  is read on the server (`/api/liberty-coins`) because it takes over 1 MB of
  requests.
- A coin on its curve trades on that curve. A graduated coin trades on PulseX.
- Each trade: check balance and gas, re-price, approve exactly the amount spent,
  re-price again, simulate, sign. Any step that fails stops before the next.
- No PulseDEX fee. No custody.
- On phones the desk replaces the board, whose list never ends.

## The lock
`FEATURES.deskTrading` is false. Visitors see coins and quotes but cannot trade.
Opening the site with `?desk=test` unlocks trading in that browser tab.
This hides the button; it is not security, and it needs none: a trade only ever
moves the money of the wallet that signs it.

## Known limits
- No curve contract publishes its source. The desk says so on every coin.
- Liberty: only launches priced in PLS, and only until they graduate, since
  they graduate to LibertySwap. The top 24 by PLS held and the newest 12 show.
- PLSX.FUN: only the PLSX, HEX and PLS launchers.
- Profit is known only for coins bought wholly on the desk in this browser.

## Later
A token launch page that creates coins on pump.tires. Wallet tracking and alerts.
