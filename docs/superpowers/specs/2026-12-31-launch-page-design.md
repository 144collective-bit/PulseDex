# Launch page: coins on pump.tires, from PulseDEX

**Why.** People can trade pump.tires coins here but have to leave to make one. The page must not become a tool for impersonation or phishing.

**Approaches**
- **A (picked).** Call the pump.tires contract from the person's own wallet; keep the picture, words and links on PulseDEX.
- B. Fill in the form here and send people to pump.tires to finish. Nothing to moderate, but not a launch page.
- C. Post the picture to pump.tires through its private, signed-in endpoints. Needs its permission. Not done.

**Flow.** Sign in, fill in the form, server check, simulation, wallet, receipt, save. Everything that can refuse does so before money moves. If only the save fails, the details stay in the browser and can be sent again.

**What is enforced on the server**
- Same-site requests from a signed-in wallet only. Blocked wallets refused. Five launches a wallet a day, counted in the database.
- Address, name, symbol and creator come from the chain, never from the request.
- Names: English and accented letters only; look-alikes of known coins refused after folding (`H3X`, `ĤEX`, `HEX Official`).
- Links: https, no ports, no IPs, no foreign-letter hosts, no hosts posing as known projects; X and Telegram links only to those sites.
- Pictures: a 256px JPEG, which is what our page makes. Size and type are read from the file.
- Details are saved once and cannot be edited. A moderator can hide any coin, which also deletes its picture.
- While `FEATURES.launchpad` is off, only `ADMIN_ADDRESSES` can launch, whatever the browser says.

**Site-wide**
- A content security policy: no inline or third-party scripts. `connect-src` and `img-src` allow any https host, because wallets and coin art need it.
- Request limits on `candles`, `art` and `token-page`. These are per server; a firewall rule would make them global.
- Dependency updates. The audit warnings left all come from `zod`, inside packages whose `zod` code is not in the built site.

**What this cannot do.** Anyone can call the pump.tires contract directly, and those coins appear on the board. Name rules catch known names, not every bad idea. Moderation is by hand.
