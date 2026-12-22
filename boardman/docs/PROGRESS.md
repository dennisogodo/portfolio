# Development progress

Last updated 22 December 2026.

## Completed

| Area | State |
|---|---|
| Six games | Playable with their own boards, rules, timers, scoring, endings, resignation, forfeits and rematch |
| Play Anywhere | Matchmaking (optionally by rating), public and private rooms, codes and links |
| Play Nearby | Opt-in, coarse location, ranges only |
| Staked challenges | Equal locked stakes, configurable commission, payout, refunds, draws, ledger, fraud flags |
| Boardrooms | Filters, open challenges, live rooms, spectators without hidden information |
| Four-player rooms | Seats, invitations, ready state, countdown; never starts with an empty seat |
| Wallet and shop | Balances, history, five packages priced by the admin, receipts, reconciliation |
| Boardcoin | Daily play rewards, seven-day streaks, halving eras, ranks, live totals, editable teaser and news list |
| Look and feel | Brighter palette; wooden boards, moving pieces, tumbling dice, sowing, dealing and confetti, all reduced when the device asks for less motion |
| Accounts and social | Registration, verification, reset, profiles, avatars, friends, blocking, reports, room chat, notifications, achievements |
| Admin | Users, rooms, reports, transactions, payments, packages, revenue, games, settings, audit log, four roles |
| Delivery | Migrations, seed, Dockerfile, CI workflow, app-store build profiles, documentation |

## Built but not proven

| Item | What is missing |
|---|---|
| Paystack and Flutterwave | Tested only against simulated replies. Needs your keys and a test-mode run |
| Email | Needs an SMTP account |
| iOS and Android | The native code bundles and native projects generate, but no app has been compiled or run on a phone |
| Docker image | Its install and start steps were run by hand; the image itself has not been built |
| EAS build profiles | Written, not yet used for a build |

## Outstanding

1. Automated identity checks (today an administrator does them by hand)
2. Push notifications when the app is closed (today only inside the app)
3. Apple and Google in-app purchases
4. Invitation links that open the installed app
5. Sign-in with Google or Apple
6. Automatic coin refunds after a provider refund or dispute (today it is flagged for an administrator)
7. Load testing and an independent security review
8. A licensed tournament word list, if players expect one

## Known problems

- `npm audit` reports 17 advisories (5 moderate, 12 high), in the Expo build tools. The server's own production packages report none. The offered fix downgrades Expo, so wait for upstream updates.
- On a small phone, names on the Monopoly board are tiny; tap a space to read its title deed.
- The original brief ended mid-sentence ("challenge one another and participate"). Anything after that has not been considered.

## Needs from you

Legal advice, payment-provider approval, trademark decision, domain, hosting, SMTP account, Apple and Google developer accounts. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Roadmap

1. **Private test**: host it, connect email, install on phones, free games only.
2. **Public free launch**: push notifications, link handling, load test, store review.
3. **Coin sales**: provider approval, test-mode checks, in-app purchases.
4. **Staking**, one country at a time: legal sign-off, identity provider, security review.

## Testing status

| Check | Result |
|---|---|
| Engine tests | 42 of 42 pass |
| Server tests | 40 of 40 pass |
| Type checks | Clean |
| GitHub CI (type checks, tests, server and web builds) | Passes |
| Browser run through the app | Passes |
| Web, iOS and Android bundles | Build |
| Devices, live payments, email delivery, load | Not tested |
