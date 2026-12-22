# Deployment

## Before you turn on money

Staking and coin sales are off until an owner turns them on. Keep them off until each of these is settled:

1. **Legal advice in every country you allow.** Entry stakes, a prize and a commission may count as gambling or a regulated competition, even for games of skill and even with a virtual coin that cannot be cashed out.
2. **Payment provider approval in writing.** Paystack's help pages say it does not support activities with an entry fee and a prize, including games of skill, without prior approval and proof that they are legal ([1](https://support.paystack.com/en/articles/2127042), [2](https://support.paystack.com/hc/en-us/articles/14382802457500-High-Risk-Business-Review-in-Ghana), [3](https://support.paystack.com/en/articles/5949186)). Ask Flutterwave the same question.
3. **App stores.** Check Apple's and Google's current rules on simulated gambling, contests and digital goods. Coins sold inside the phone apps may have to use Apple's and Google's own payments, which are **not** built.
4. **Names.** Scrabble and Monopoly are trademarks. Get a licence or change the names shown to players (admin, **Games**).
5. **Digital-asset advertising.** The Boardcoin teaser mentions a blockchain future. Some regulators want to approve such advertising first (Nigeria's SEC has [published rules](https://sec.gov.ng/wp-content/uploads/2024/12/B-Amendments-to-the-Rules-on-Digital-Assets.pdf) on this), and Google Play forbids [promoting potential earnings](https://android-developers.googleblog.com/2023/07/new-blockchain-based-content-opportunities-google-play.html) from play. Get advice, or turn the teaser off in the admin settings before launch. Never state a price, a date or a promise to convert.
6. **Identity checks.** No provider is connected. An administrator marks accounts as verified by hand.

## Server and web app

Any host that runs a container and PostgreSQL 16 will do. From this folder:

```sh
docker build -t boardman .
docker run -p 4000:4000 --env-file .env.production boardman
```

The image serves the API, the admin dashboard and the web app from one address, and applies database changes when it starts. Its health check is `/healthz`. Your proxy must allow WebSockets on `/ws`.

Settings are listed in `.env.example`. In production you need at least:

| Setting | Value |
|---|---|
| `DATABASE_URL`, `DATABASE_SSL` | Your database. On Supabase use the direct or *session* pooler address; live updates do not work through the transaction pooler |
| `APP_URL`, `PUBLIC_URL` | The https address |
| `SMTP_URL`, `MAIL_FROM` | Without these nobody can verify an email or reset a password |
| `TRUST_PROXY` | Number of proxies in front, usually `1` |
| `GEO_HEADER` | Your CDN's country header, for example `cf-ipcountry`. Set this before allowing staking, and block direct access that bypasses the CDN |

Never set `NODE_ENV=development` on a public server: it enables the pretend payment provider. The seed command refuses to run in production.

Create the first administrator: register in the app, then run in the container's `/app/server` folder:

```sh
node dist/cli.js admin you@example.com owner
```

Back up the database daily, practise restoring it, and schedule `node dist/cli.js reconcile`. It exits with an error if any wallet disagrees with the ledger.

## Payments

Add keys only to the server's environment. In each provider's dashboard set the webhook address:

- Paystack: `https://YOUR-SERVER/api/webhooks/paystack`
- Flutterwave: `https://YOUR-SERVER/api/webhooks/flutterwave`, with its secret hash also in `FLUTTERWAVE_WEBHOOK_HASH`. The integration uses the v3 API.

Then in the admin dashboard set package prices, choose the providers and turn sales on. Use test keys and the checklist in [TESTING.md](TESTING.md) first.

## Phone apps

You need an Expo account, an Apple Developer account and a Google Play account.

1. Change `app.boardman.club` in `mobile/app.json` to an identifier you own. It cannot change after publishing.
2. In your Expo project's environment variables, set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_APP_URL` for the `preview` and `production` environments.
3. From `mobile/`:

```sh
npx eas-cli@latest init
npx eas-cli@latest build --profile preview --platform android   # installable test build
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --platform all
```

Invitation links open the web app. Making them open the installed app needs your domain added to `app.json` and the matching files hosted on it.
