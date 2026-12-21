# Boardman

Live multiplayer board games for iOS, Android and the web: **Chess, Ludo, Whot, Scrabble, Monopoly and Ayo**. Players meet by matchmaking, nearby play, public boardrooms or private invitations, and can (where you allow it) stake Boardcoins on the result.

| Folder | What it is |
|---|---|
| `packages/engine` | Rules of all six games as pure functions, shared by server and app |
| `server` | API, live updates, wallet ledger, payments, admin dashboard (Node, Fastify, PostgreSQL) |
| `mobile` | The app (Expo, React Native, also exports to web) |
| `e2e` | Browser run through the real app |

More: [architecture](docs/ARCHITECTURE.md) · [testing](docs/TESTING.md) · [deployment and launch checklist](docs/DEPLOYMENT.md) · [progress, gaps and known problems](docs/PROGRESS.md)

## Run it on your computer

You need Node 22.12 or newer, and PostgreSQL 16 (or Docker). Run everything from this folder.

```sh
npm ci
cp .env.example .env
docker compose up -d      # skip if you have PostgreSQL; then set DATABASE_URL in .env
npm run migrate
npm run seed              # demo players, development only
npm run dev:server        # http://localhost:4000
npm run dev:mobile        # in a second terminal; press w for web, or scan the code with a phone
```

Sign in as `ada@demo.boardman`, `bola@demo.boardman`, `chidi@demo.boardman` or `dayo@demo.boardman`, password `password123`. Use two browsers (or one private window) to play yourself. Without `SMTP_URL`, emails such as verification codes are printed in the server log.

A phone must be on the same network as the computer. If it cannot reach the server, put `EXPO_PUBLIC_API_URL=http://YOUR-COMPUTER-IP:4000` in `mobile/.env`. If your version of Expo Go does not support this Expo SDK, make a development build instead (see deployment).

## Admin dashboard

```sh
npm run admin -w server -- dayo@demo.boardman owner
```

Then open http://localhost:4000/admin/. Roles: `owner`, `finance`, `moderator`, `support`.

The seed turns on staking for Nigeria and the pretend payment provider, in your local database only. Packages have no price until you set one under **Packages**, so nothing is on sale until then.

## Commands

| Command | Does |
|---|---|
| `npm test` | Engine and server tests (needs PostgreSQL) |
| `npm run typecheck` | Type-checks all three parts |
| `npm run build -w server` / `npm run build:web -w mobile` | Production builds |
| `npm run reconcile -w server` | Checks every wallet against the ledger |
