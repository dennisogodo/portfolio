# PrintBazaar: a multi-vendor print marketplace (PWA)

PrintBazaar is a marketplace in the style of Fiverr, built for printing. Independent printers list their print services ("gigs"). Each gig has up to three priced packages (Basic, Standard and Premium). Anyone, anywhere, can browse services, compare prices, message a printer about a specific job, receive a custom offer and place an order.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/dennisogodo/portfolio)

It is an installable Progressive Web App: it works on phones and desktops, can be added to the home screen, keeps pages you have already viewed available offline, and updates the inbox in real time.

## Features

**For buyers**
- Browse 12 print categories: business cards, flyers, banners, posters, apparel, stickers, packaging, books, photo and canvas prints, 3D printing, promo items and invitations.
- Search and filter by keywords, category, **"delivers to my country"** (printers based in that country or shipping worldwide), budget and delivery time. Sort by rating, price, speed or newest.
- Gig pages have tabs for each package and a comparison table. Each gig also shows the printer's profile (location, equipment, last seen) and reviews.
- **Contact printer**: start a chat from any gig or printer profile, with an artwork file attached if needed (PDF, AI, PSD, PNG, SVG, STL, ZIP and more, up to 15 MB).
- Order a package (choose a quantity, add requirements and a delivery address), or **accept a custom offer** the printer sends in the chat.
- Track an order through Placed → In production → Shipped (with a tracking number) → Completed, then leave a 1–5★ review.

**For printers**
- A dashboard showing earnings, work in progress, new orders to confirm and the printer's rating.
- A gig editor for the title, category, tags, description, optional cover image and three pricing tiers (name, what's included, quantity, price, delivery days, revisions).
- **Custom offers** sent from inside a chat, for jobs that don't fit a package.
- Accept or decline incoming orders and mark them as shipped or ready for pickup.
- A public printer profile with a bio, equipment list and a "ships worldwide" flag.

**PWA and real time**
- Web app manifest with app icons (including a maskable icon), shortcuts (Explore, Inbox, Orders) and a custom install banner.
- A service worker caches the app shell. API requests try the network first and fall back to the cache, so catalogue pages you have already viewed still open offline. Private attachments and the live event stream are never cached.
- Live messaging, offers and order updates through Server-Sent Events. The unread badge also shows on the installed app icon, and you get notifications while the app is in the background.
- Responsive layout with a bottom tab bar on mobile. Dark mode follows the system setting.

## Running it

Requires **Node.js 22.5+**, which includes the built-in `node:sqlite` module.

```bash
npm install
npm start            # http://localhost:3000
```

On first start the database is filled with 7 demo printers (Lagos, Berlin, Chennai, Austin, Lisbon, Accra and Manchester), 17 gigs and some reviews. All demo accounts use the password **`password123`**:

| Role    | Email               |
|---------|---------------------|
| Buyer   | `buyer@demo.print`  |
| Printer | `amara@demo.print` (Lagos) |
| Printer | `jonas@demo.print` (Berlin) |

The sign-in page also has one-click demo buttons. To try the chat, open two browsers (or a normal window and a private one) and sign in as a buyer in one and a printer in the other.

Other commands:

```bash
npm run dev     # restart on file changes
npm run seed    # wipe and reseed the demo data
npm test        # API tests: permissions, offer → order → review lifecycle
```

Environment variables: `PORT` (default 3000), `DATA_DIR` (default `./data`; holds the SQLite database and uploads), `NODE_ENV=production` (HTTPS redirect, HSTS and a Secure session cookie), and `SEED=0` (turns off the demo data).

## Putting it online (website + installable app)

A PWA must be served over **HTTPS** before phones and browsers offer "Install app". The quickest route is Render, which provides HTTPS automatically.

1. Click **Deploy to Render** above (or in Render choose **New → Blueprint** and pick this repository). Sign in with GitHub when asked.
2. Render reads `render.yaml` and sets everything up: Node 22, production mode, a health check and a 1 GB persistent disk for the database and uploaded files.
3. Click **Apply**. After a few minutes your site is live at `https://printbazaar-xxxx.onrender.com`.
4. Open that address on a phone. Chrome on Android shows **Install app**; on iPhone use Safari → Share → **Add to Home Screen**.
5. *(Optional)* Use your own domain: in Render open the service → **Settings → Custom Domains**, add e.g. `print.yourdomain.com`, and create the DNS record Render shows you. HTTPS for the domain is issued automatically.

**Cost:** the persistent disk needs a paid instance (Render's *Starter* plan). If you change `plan: starter` to `plan: free` in `render.yaml` it costs nothing, but the free instance sleeps when idle and **all accounts, gigs and messages are wiped on every restart**, so only use that for a quick demo.

Every push to the branch Render watches redeploys the site automatically. Tests run on GitHub Actions for every push and pull request.

In production the server redirects plain HTTP to HTTPS, sends HSTS, and marks the login cookie `Secure`.

### Docker (any other host)

```bash
docker build -t printbazaar .
docker run -p 3000:3000 -v printbazaar-data:/data printbazaar
```

Put it behind an HTTPS reverse proxy (Caddy, Nginx + Let's Encrypt) that sets `X-Forwarded-Proto`. Fly.io and Railway also work: mount a volume and set `DATA_DIR` to it.

## Project structure

```
server/
  index.js        start-up (seeds demo data on first run)
  app.js          Express app: REST API, uploads, SSE, static PWA
  db.js           SQLite schema (users, gigs, packages, conversations, messages, offers, orders, reviews)
  auth.js         scrypt password hashing, cookie sessions
  categories.js   print job categories
  seed.js         demo marketplace
public/
  index.html, manifest.webmanifest, sw.js, icons/
  css/app.css
  js/app.js       hash router, nav, install prompt, notifications
  js/lib.js       safe HTML templating, API client, modals, toasts
  js/store.js     session state and the live event stream
  js/views/       home, search, gig, printer, auth, inbox, orders, dashboard, gig-editor, settings
test/api.test.js
```

There is no build step: the front end is plain ES modules and the back end uses Express and the built-in `node:sqlite`.

## Security notes

- Passwords are hashed with scrypt. Sessions use random tokens in an HttpOnly, SameSite=Lax cookie.
- Every request that changes data must carry a custom `X-Requested-With` header, which blocks cross-site form posts.
- All user content is escaped when rendered. Chat attachments are served only to the two people in that conversation, with `nosniff` and a sandboxing CSP. Only common image types are shown inline; everything else downloads.
- The server enforces who may do what: only the printer can send or withdraw offers and accept or ship orders; only the buyer can accept offers, confirm receipt and leave reviews.

## Not included yet (next steps)

- **Payments and escrow.** Orders record the agreed price, but no card is charged. Payment is arranged directly with the printer. Integrating Stripe Connect, Paystack or Flutterwave is the natural next step for a real launch.
- Multiple currencies (all prices are in USD), email notifications and web push while the app is fully closed (this needs VAPID keys and a push service), password reset, an admin and moderation panel, and disputes.
