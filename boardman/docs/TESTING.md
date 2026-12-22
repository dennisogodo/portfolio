# Testing

## Automatic tests

```sh
npm run typecheck
npm test
```

The server tests need PostgreSQL and a user who may create databases. The default is `postgres://boardman:boardman@localhost:5432/boardman_test`; change it with `TEST_DATABASE_URL`. They create their own databases next to it (`boardman_test_1` and so on) and never touch your development data.

- **Engine (42 tests)**: rules, scoring, hidden information, timeouts and forfeits, plus complete random games of all six.
- **Server (40 tests)**: the 1,800/200 payout, daily rewards and streaks, double-spend races, two people joining the last seat at once, refunds, forfeits, outage handling, staking eligibility, ledger protection and reconciliation, hidden hands, private rooms, matchmaking, blocking, nearby ranges, live updates, accounts, admin roles, and payment webhooks against *simulated* Paystack and Flutterwave replies.

`.github/workflows/boardman.yml` runs the same checks and both builds on every push that touches this folder.

## The real app in a browser

Needs Playwright with Chromium.

```sh
npm run build -w server && npm run build:web -w mobile
npm run migrate && npm run seed
npm run admin -w server -- dayo@demo.boardman owner
cd server && DATABASE_URL=postgres://boardman:boardman@localhost:5432/boardman \
  SERVE_WEB=true PAYMENTS_SANDBOX=true APP_URL=http://localhost:4000 npm start
# In another terminal, from the boardman folder:
node e2e/smoke.mjs http://localhost:4000 ./shots
```

The purchase step needs a package price: set one in the admin dashboard first. The run signs in two players, plays a 1,000-coin chess challenge to checkmate, checks the 1,800 payout, offers a rematch, uses matchmaking, takes a turn in every other game with a spectator, buys coins from the pretend provider, follows an invitation through registration and opens every admin page.

## Check by hand before launch

These have not been done:

- [ ] Install on real iPhones and Android phones; play each game to the end
- [ ] Lose signal mid-game, lock the phone, switch apps, then return
- [ ] Nearby play with two phones, including refusing location permission
- [ ] Opening invitation links on phones with and without the app
- [ ] Paystack and Flutterwave test-mode payments: success, failure, abandoned, repeated webhook, refund
- [ ] Verification and reset emails arriving in Gmail, Yahoo and Outlook
- [ ] Screen readers and large text
- [ ] Load test at the number of simultaneous games you expect
- [ ] Independent security review before any real payment
