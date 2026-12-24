# Architecture

One Node.js process serves both the JSON API and the built React app. On Vercel, the same Express app runs as
a function (`api/index.ts`) and the built files are served as static files.

```
Browser (React + TypeScript, built with Vite)
   │  /api  JSON, HttpOnly session cookie
Express 5 server (TypeScript, run directly by Node)
   │  parameterised SQL
PostgreSQL (server in production, PGlite locally)
```

## Why this stack

- **Express and React:** small, familiar, and easy to read and explain.
- **PostgreSQL:** orders need related tables and transactions.
- **PGlite:** reviewers can run the project without installing a database.
- **Zod:** every request is checked, and unknown fields are dropped.

## Where things are

| Path | Content |
|---|---|
| `server/app.ts` | Security headers, request checks, routes, errors |
| `server/auth.ts` | Passwords, sessions, `requireUser`, `requireAdmin` |
| `server/orders.ts` | Checkout transaction, status rules |
| `server/pricing.ts` | All money arithmetic |
| `server/payments.ts` | Razorpay test orders and signature check |
| `server/routes/` | Account, catalog, order and admin endpoints |
| `web/src/` | Screens and cart state |

## Data model

```
users 1──* sessions
users 1──* orders 1──* order_items *──1 products
orders 1──* order_events
discount_codes 1──* orders
```

`order_items` copies the product name and price, so editing a product does not rewrite past orders.
`products.mrp_paise` is an optional list price for display only; totals always use `price_paise`.
`orders` is unique on `(user_id, request_id)`.

## Decisions that matter

- **The browser is not trusted.** Checkout sends only product ids, quantities, address and a code.
  Prices, discount and total come from the database. The total the customer saw is sent only for comparison:
  if a price changed meanwhile, the order is refused and the new total is shown first.
- **Money is whole paise** (integers), so there are no floating-point errors.
- **No overselling:** stock is checked and reduced in one `UPDATE`, inside the order's transaction.
  If any line fails, nothing is saved.
- **No duplicate orders:** a repeated `request_id` returns the first order.
- **Admin protection is on the server:** `requireAdmin` covers the whole `/api/admin` router.
  Hiding the Admin link in the browser is only convenience.
- **Accounts:** scrypt password hashes; only a hash of each session token is stored; registration cannot set a role.
- **Forged requests:** `SameSite=Lax` cookies, and state-changing calls must be JSON.
- **Payments:** the amount comes from the saved order; an order is marked paid only after an HMAC signature
  check with the secret key, which never reaches the browser.
