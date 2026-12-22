# Architecture

```
 app (iOS, Android, web)            admin dashboard
   | HTTPS: every command   ^ WebSocket: updates only
   v                        |
 Fastify server(s) -- engine (rules) -- one database transaction per command
   |                        ^
   v                        | LISTEN/NOTIFY
 PostgreSQL: users, rooms, game state, ledger, audit log
```

## Decisions

**The server owns every game.** The app sends an intention ("play this card"). The server locks the game row, checks the turn, runs the rules engine, saves the new state and settles the stakes, all in one transaction. The app never reports a result.

**One engine, pure functions.** Each game implements `init`, `actors`, `apply`, `timeout`, `eliminate`, `result`, `scores` and `view`. State is plain JSON. Dice, shuffles and draws use a cryptographic random source supplied by the server. The app imports the same package only for display help such as legal-move hints.

**Hidden information is removed on the server.** `view(state, player)` strips other players' cards, racks and the draw pile. Spectators get the view of nobody. The app never receives what it should not show.

**Commands over HTTPS, updates over WebSocket.** Commands get ordinary errors, retries and rate limits. A dropped socket loses nothing: the app fetches the room again when it reconnects.

**Plain PostgreSQL.** It works on Supabase or any host. Row-level security is on for every table with no policies, so Supabase's public API can read nothing; only the server's connection can. We did not use Supabase Auth or Realtime because turns, stakes and sessions must change in one transaction.

**Several servers can run together.** Events travel through PostgreSQL `LISTEN/NOTIFY`. Turn timers, forfeits, countdowns, room expiry and matchmaking run in a one-second sweeper that takes row locks, so two servers never act twice.

## Money

- `post()` in `server/src/wallet.ts` is the only code that changes a balance. It writes a ledger row and the balance together, with a unique key, so repeating a request changes nothing.
- Ledger rows cannot be edited or deleted: a database trigger refuses.
- Creating or joining a staked room moves the stake from *available* to *in play*. The game cannot start until every seat's stake is locked.
- Commission is copied onto the challenge when it is created, so changing the setting never affects a room that is already open.
- With 1,000 staked by each of two players at 10%, the pool is 2,000, commission is 200 and the winner receives 1,800. If a commission or a split between tied winners does not divide evenly, the remainder stays with the platform and is recorded.
- `reconcile` compares each wallet with the sum of its ledger rows.
- A purchase is credited only after the server asks the provider directly and the status, amount and currency match. Webhooks are authenticated, and a webhook body alone never credits anything. A job re-checks payments whose webhook never arrived.

## Daily play rewards

- A player with a confirmed email who finishes a game of at least six moves, without leaving it, earns Boardcoins once per UTC day. The database allows one reward per player per day, so simultaneous games cannot pay twice.
- Day 1 pays the base rate (20) and it climbs evenly to double on day 7. Missing a day restarts the streak.
- The base rate halves each time players have together earned one era of coins (1,000,000). This is a real schedule computed from the ledger, not a display.
- Ranks, from Pawn to King, count only coins earned this way. Bought coins and winnings do not move them, so the app never rewards spending.
- The numbers on the Boardcoin screen come from the ledger. No price or valuation is shown, because none exists.
- Administrators can edit or switch off the teaser. The statement below it, that Boardcoins have no cash value and nothing is promised, is fixed in the app.

## Policies

| Situation | What happens |
|---|---|
| Draw | Every stake is returned in full, no commission |
| Room expires, is closed, or an admin voids the game | Every stake is returned in full |
| A player goes offline | 60 seconds to return, then they forfeit |
| A player misses 3 turns in a row | They forfeit |
| A player resigns | They lose their stake; with 3 or 4 players the rest play on |
| The server itself was down | Clocks are moved forward by the length of the outage |
| Someone tries to join two live rooms | Refused |

Grace time, missed turns, commission, stake limits and room expiry can be changed in the admin dashboard.

## Who may stake

Off by default. A player must pass all of these, checked when they create and when they join: the main switch is on; the country on their account is on the allowed list; the visitor's country reported by your CDN is on it too (when `GEO_HEADER` is set); they are 18 or older; their email is verified; their identity is verified.

## Game rule choices

- **Chess**: full rules through `chess.js`, 10 minutes each.
- **Ayo**: a last seed that makes 2 or 3 in the opponent's pit captures. The admin can switch new games to relay sowing. Regional rules differ, so confirm which your players expect.
- **Whot**: when the market runs out, the lowest hand wins.
- **Scrabble**: words come from the MIT-licensed `word-list` package, not an official tournament list.
- **Monopoly**: standard property rules with original Nigerian place names and card text, 2 to 4 players. After 30 rounds the highest net worth wins, so staked games always end.
- **Ludo**: 2 to 4 players, four tokens each.

The full rules shown to players are in `packages/engine/src/rules.ts`.

## Security

Passwords use scrypt. Session tokens are random and stored only as hashes. Requests are validated with zod and rate-limited per player. Admin actions need a role and are written to the audit log. Location is rounded to about a kilometre before it is saved, expires after an hour, and other players see only a range. Staked games that end very quickly, share an address, or repeat one-sidedly between the same players are flagged for review; flags never move money by themselves.
