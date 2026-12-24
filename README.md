# Corner Store

A small e-commerce store with an admin area. Ergode Vibe Coder assessment, Challenge 2.

By Mikhil Mistry, full stack developer and educator: [mkhlz.net](https://mkhlz.net), [github.com/mkhlz](https://github.com/mkhlz).

![Shop](docs/screenshots/1-shop.jpg)

Customers browse, search, filter and sort products, keep a cart, check out (no real money) and follow their orders.
Admins add, edit and deactivate products and move orders through their statuses.

Bonus features: discount codes (checked on the server, managed by the admin), stock tracking with low-stock
alerts, an order timeline, and optional Razorpay test-mode payment (needs your test keys, see below).

**Project walkthrough:** download or clone the repository and open [docs/walkthrough.html](docs/walkthrough.html)
in a browser. It has an illustrated demo path, diagrams, a requirement-by-requirement map, a code tour,
small changes to try, and fixes for common problems.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Front end | React 19, react-router, Vite, plain CSS | Small and familiar; no UI framework to learn |
| Back end | Node, Express 5, TypeScript | One language across both sides; one process serves everything |
| Database | PostgreSQL (`pg`), or PGlite locally | Related tables and transactions; no install for reviewers |
| Validation and safety | Zod, Helmet, express-rate-limit, scrypt | Untrusted input is checked and unknown fields dropped |
| Tests | `node:test` | Built into Node |

## Prerequisites

Node.js 24 or newer. No database installation is needed for local use.

## Run locally

```
npm install
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
npm run build
npm start
```

Open http://localhost:3000 (change `PORT` in `.env` if that port is taken).

- Admin: the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your `.env`.
- Customer: use "Create an account".
- Sample discount code: `WELCOME10` (10% off orders of ₹500 or more).

## Environment variables

| Name | Purpose |
|---|---|
| `PORT` | Web server port (default 3000) |
| `DATABASE_URL` | PostgreSQL connection string. Empty: embedded Postgres (PGlite) in `./data` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First admin account, created only if that email does not exist |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Optional Razorpay **test** keys. Empty: cash on delivery only |
| `NODE_ENV` | `production` makes the session cookie HTTPS-only |

## Database setup

Nothing to run by hand. On start the server creates the tables from `server/schema.sql`
and, if there are no products, adds made-up sample data (`server/seed.ts`).
To start again locally, stop the server and delete `./data`.

## Checks

```
npm test            # 20 API and pricing tests on an in-memory database
npm run typecheck
```

## Develop

```
npm run dev         # API; restarts when a server file is saved
npm run dev:web     # screens with live reload on http://localhost:5173
```

## Deploy (for example Render with a Neon database)

1. Create a PostgreSQL database and copy its connection string (with `sslmode=require`).
2. Create a Node web service from this repository.
3. Build command: `npm ci --include=dev && npm run build`. Start command: `npm start`.
4. Set `DATABASE_URL`, `ADMIN_EMAIL`, a strong `ADMIN_PASSWORD` and `NODE_ENV=production`.

## Screenshots

| | |
|---|---|
| ![Filters](docs/screenshots/9-filters.jpg) | ![Product](docs/screenshots/8-product.jpg) |
| ![Checkout](docs/screenshots/2-checkout.jpg) | ![Order history](docs/screenshots/3-order.jpg) |
| ![Admin orders](docs/screenshots/4-admin-orders.jpg) | ![Admin products](docs/screenshots/5-admin-products.jpg) |
| ![Admin edit](docs/screenshots/10-admin-edit.jpg) | ![Admin discounts](docs/screenshots/7-admin-discounts.jpg) |

<img src="docs/screenshots/6-mobile.jpg" alt="Shop on a phone" width="260">

Six product photos are public domain or CC0 and six are AI-generated: see [docs/PHOTO-CREDITS.md](docs/PHOTO-CREDITS.md).

## AI tools used

Claude Code (Anthropic). It chose and set up the stack, wrote the application code, tests and
documentation, picked and cropped the CC0 sample photos, ran the tests, and checked the shopping and admin journeys in a browser.
It also drafted several page designs; I chose the marketplace layout used here. Six product photos were made with a
Google image generator (according to the files' own metadata).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, and below for what is not done.

## Known limitations

- Star ratings, review counts and crossed-out list prices are made-up sample data. Customers cannot leave reviews.
  "Delivery tomorrow" and "delivering to Mumbai" are fixed text; there is no delivery-date or location service.
- Razorpay payment is tested with a stand-in gateway only, not against Razorpay itself. No refunds or webhooks;
  unpaid online orders hold stock until an admin cancels them.
- No email verification, password reset or order emails.
- Tested on the embedded Postgres only, not yet on a separate PostgreSQL server. The concurrency tests
  therefore do not prove behaviour under real parallel connections.
- No automated browser tests; the screens were checked by hand-driving a browser.
- The login rate limit is kept in memory, so it resets on restart and is per server.
- No pagination.
- Product images are links, not uploads. Expired sessions are not cleaned up.
- Schema changes would need a migration tool.

## Assumptions

- Prices are in rupees and include tax; delivery is free. Cash on delivery is the default payment.
- Signing in is required to check out, so that order history is private to the customer.
- A cart holds at most 20 of one product and lives in the browser. The server enforces the same limit.
- One order can be worth at most ₹1 crore.
- Orders can be cancelled by an admin until they are shipped, which returns the stock.
