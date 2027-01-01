# Teal controls

**Why.** The navigation bars moved to a faded teal. Every other button still used bright
cyan-to-green or cyan-to-purple, so the two looked like different apps.

**Goal.** One teal for every button and tab, quiet enough that it does not take over the page.

**Approaches.** Mocked up on five pages at phone and computer sizes. Considered: everything as strong
as Sign in (too heavy), only the main action in teal (selected tabs still clash), and three strengths.
Three strengths was picked.

| Strength | Tokens | For |
| --- | --- | --- |
| Main | `--act-main*` | The action a page is for: Trade, Connect Wallet, Save, Share card |
| Selected | `--act-on*` | The chosen tab, filter, range or tool |
| Quiet | `--act-quiet*` | Everything else |

The tokens live in `src/styles/theme.css`. Each control's own rule uses them, so there is no override
sheet. The travelling light, the selected pair, Choose pool, Ratio, the price boxes and the pool picker
lost their purple as well.

**Kept.** Price green and red, token and exchange colours, the logo, the page background, and warnings.
The desk's Buy stays green and Sell stays red, in the same lit-to-dark finish.
