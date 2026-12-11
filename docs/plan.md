# Build plan: Sightline, a Stripe subscriptions demo

Requirements: the take-home brief (kept locally as `docs/brief.md`, not committed).

Deliverables: a live URL, this repo, and a 1–2 page note covering the business, what I built, what I'd do with more time, and how I used AI.

---

## What I'm building

A subscription demo for **Sightline**, a fictional streaming service. A viewer picks a plan, subscribes through Stripe's embedded Checkout, and lands on a page confirming the payment went through. After that, the viewer can switch from monthly to annual. Staff get an admin page to see subscriptions, issue refunds and track disputes.

The brief sets the minimum. On top of it, I'm adding what a real subscription business needs after checkout: tax, proration, failed renewals, trials, the right payment methods, fraud protection, refunds and disputes, and an admin view for staff.

---

## My decisions

One line of "why" for each. The full reasoning goes in the note.

- **Industry: streaming.** Its problems are what Stripe Billing solves: many small monthly payments where failed cards drive churn, trials as the norm, annual as an upsell, and mobile sign-ups in many tax regions.
- **Plans: Basic ($8.99/month or $89.99/year) and Premium ($15.99/month or $159.99/year); 7-day trial on monthly only.** Annual is about two months free. The trial lowers the bar for monthly sign-ups, and annual still charges on day one, so the "payment went through" page is real.
- **Stack: Angular + NestJS.** The stack I know best, as the brief suggests, and TypeScript end to end with Nest's modules and guards keeps the Stripe logic organized and easy to review.
- **One service: Nest serves the Angular build and the API.** One deploy, one URL, no CORS. In production I'd split them.
- **Hosting: Render, always-on plan.** Push-to-deploy with no cold starts; AWS needs more setup than a demo justifies.
- **Checkout: embedded (`ui_mode: 'embedded_page'`).** Viewers stay on my site while Stripe handles the form, wallets, tax and 3D Secure.
- **Tax: Stripe Tax on every session (`automatic_tax`).** Digital-services tax differs by state and country and keeps changing.
- **Payment methods: dynamic, from the Dashboard (cards, Apple Pay, Google Pay, Link, Klarna).** Klarna supports subscriptions; Affirm and Afterpay don't.
- **Switching to annual: custom flow with a proration preview; the customer portal handles cards and cancelling.** It's the most valuable plan change, so the viewer sees the exact charge first.
- **Failed renewals: Dashboard settings (Smart Retries, emails, pause after retries).** Stripe already does this, so I don't rebuild it.
- **No database.** Stripe already stores customers, subscriptions, invoices and refunds, so the app reads them from Stripe instead of copying them. The only local data is an in-memory list of recent webhook events for the admin view, which resets on redeploy. In production I'd store each customer's subscription status in Postgres, updated from webhooks, and use it to decide who can watch: active or trialing can; canceled, unpaid or paused can't.
- **Sandbox only.** The server refuses to start with a live key.
- **API version: the newest, pinned from day one (`2026-11-18.endive`).** Confirmed current in Stripe's docs on 2026-12-10. Pausing after failed payments needs a recent version. Keep Stripe.js on the matching `endive` release train, as Stripe recommends.

---

## Non-negotiable Stripe rules

1. The secret key lives only on the server, in env vars. It never goes in Angular or the repo.
2. The browser sends a plan key, never a price or an amount. The server checks the key against an allow-list and looks up the price by `lookup_key`.
3. A customer only counts as subscribed once a **verified webhook** confirms it, not because the browser reached the return page. The webhook route uses the raw body.
4. Webhook handling must be safe to repeat: skip any event ID already handled, and return 200 quickly.
5. The server refuses to start if the secret key starts with `sk_live_`.
6. I write the core Stripe files myself (`checkout`, `webhooks`, `account` switch-to-annual, admin refund). AI can draft layouts, styling and boilerplate, and has to explain anything it writes.

---

## Architecture

```
stripe-subscriptions-demo/
  client/                  Angular app
    src/app/
      pages/pricing         plans, monthly/annual toggle, "7 days free" on monthly
      pages/checkout        mounts embedded Checkout
      pages/return          paid / trialing / processing / not found
      pages/account         current plan, switch to annual, manage billing
      pages/admin           subscriptions, refunds, disputes, events
      services/api.service.ts
  server/                  NestJS app
    src/
      main.ts               rawBody: true, cookie parser, live-key guard
      config/               env validation, allowed lookup keys
      stripe/               Stripe client, pinned API version
      prices/               GET  /api/prices
      checkout/             GET  /api/config, POST /api/checkout, GET /api/session
      account/              GET  /api/account
                            POST /api/account/preview-annual
                            POST /api/account/switch-annual
                            POST /api/account/portal
      admin/                GET  /api/admin/subscriptions, POST /api/admin/refund,
                            GET  /api/admin/disputes, GET /api/admin/events
                            (all behind a password guard)
      webhooks/             POST /webhooks/stripe
      events/               in-memory event log + handled event IDs
    scripts/seed.ts         2 products (with tax code) and 4 prices; safe to re-run
  docs/                     plan.md (brief.md is local only)
  .env.example
  README.md
```

**Env vars** (`.env` locally, Render settings in prod; `.env.example` has names only):

| Name | Purpose |
| --- | --- |
| `STRIPE_SECRET_KEY` | Sandbox secret key (`sk_test_...`) |
| `STRIPE_PUBLISHABLE_KEY` | Sent to the browser by `GET /api/config` |
| `STRIPE_WEBHOOK_SECRET` | Stripe CLI value locally; the Dashboard endpoint's value in prod (they differ) |
| `BASE_URL` | Builds `return_url`: `http://localhost:3000` locally, the Render URL in prod |
| `ADMIN_PASSWORD` | Protects `/admin` |
| `COOKIE_SECRET` | Signs the customer cookie |

**Identifying the viewer (demo only, no login):** after a completed Checkout Session, the server sets a signed, httpOnly cookie with the Stripe customer ID. The account page reads it. The browser never picks the customer.

---

## Tools: Stripe MCP

Use Stripe's MCP server to check the current docs, not memory. Stripe renames things between API versions (for example, `ui_mode` values).

- **Connect:** the Stripe plugin already registers the server (`https://mcp.stripe.com`), so no `claude mcp add` is needed. Run `/mcp`, choose `plugin:stripe:stripe`, and sign in with OAuth.
- **Sandbox only:** pick the take-home sandbox when signing in. Confirm with the MCP's account listing, which must report `livemode: false`.
- **Docs first:** look up every Stripe parameter, enum and event name before using it.
- **Read only:** don't create objects through the MCP. Products and prices come from `seed.ts`.
- **Tool approval on**, so every call is reviewed.

**Done when:** `/mcp` shows Stripe connected, and a docs search returns results.

---

## Build steps

Each step ends with a **done when** check. One commit per step, with a clear message.

### Step 0: Scaffold
1. Create `client/` (Angular CLI) and `server/` (Nest CLI).
2. Nest serves the Angular build with `@nestjs/serve-static`, excluding `/api` and `/webhooks`. Point it at Angular's actual output folder (recent Angular versions build to `dist/<app>/browser`).
3. Root `package.json` scripts:
   - `build`: build the client, then the server
   - `start`: `node server/dist/main.js`
4. `.gitignore` covering `.env`, `node_modules` and `dist`. Add `.env.example`.
5. `GET /api/health` returns `{ ok: true }`; the Angular home page displays it.

**Done when:** `npm run build && npm start` serves the page at `localhost:3000`, showing the health response.

### Step 1: Sandbox Dashboard setup (manual)
1. Payment methods: cards, Apple Pay, Google Pay, Link, Klarna on; Affirm and Afterpay off.
2. Checkout branding: colours, logo, corners.
3. Stripe Tax: registrations for a few states and one EU country.
4. Billing: Smart Retries, failed-payment and card-expiring emails, pause the subscription after all retries fail.
5. Radar: default rules.
6. Customer portal: card updates and cancelling on.
7. Card updater: turn on automatic card-network updates, so a renewed or reissued card keeps the subscription alive. Without this the `payment_method.automatically_updated` event in Step 5 never fires.

**Done when:** all seven are saved.

### Step 2: Seed and config
1. `seed.ts` creates two products, Basic and Premium (each with a digital-streaming tax code), and 4 USD prices with lookup keys: `basic_monthly` ($8.99), `basic_annual` ($89.99), `premium_monthly` ($15.99), `premium_annual` ($159.99).
2. Re-running it creates nothing new.
3. Config module validates env vars and refuses to start on `sk_live_`.

**Done when:** 4 prices exist after two runs, and a live key stops the server.

### Step 3: Deploy the skeleton
1. Render web service from the repo. Build: `npm run build`. Start: `npm start`.
2. Set the env vars in Render, with `BASE_URL` = the Render URL.

**Done when:** the health page loads on the Render URL.

### Step 4: Pricing and embedded Checkout
1. `GET /api/prices`: the 4 prices by lookup key.
2. `POST /api/checkout`: takes `{ lookupKey }`, checks the allow-list, creates the session, returns `{ clientSecret }`:

   ```ts
   stripe.checkout.sessions.create({
     mode: 'subscription',
     ui_mode: 'embedded_page',
     line_items: [{ price: price.id, quantity: 1 }],
     automatic_tax: { enabled: true },
     ...(isMonthly && { subscription_data: { trial_period_days: 7 } }),
     return_url: `${BASE_URL}/return?session_id={CHECKOUT_SESSION_ID}`,
   });
   ```
3. Pricing page: monthly/annual toggle, savings badge, "7 days free" on monthly.
4. Checkout page: load Stripe.js with the publishable key, mount embedded Checkout with `fetchClientSecret`. Confirm the mount method name in the docs first.

**Done when:** a 4242 card payment works locally and on Render, with tax shown.

### Step 5: Webhooks
1. `POST /webhooks/stripe`: verify with `stripe.webhooks.constructEvent(req.rawBody, signature, secret)`; return 400 on failure.
2. Skip already-handled event IDs, log each event, return 200.
3. Handle:
   - `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`
   - `invoice.paid`, `invoice.payment_failed`
   - `customer.subscription.updated`, `customer.subscription.trial_will_end`, `customer.subscription.deleted` (and `customer.subscription.paused`, if it exists in the docs)
   - `charge.refunded`, `charge.dispute.created`
   - `payment_method.automatically_updated`
4. Register the Render URL as a webhook endpoint in the Dashboard; put its secret in Render.

**Done when:** `stripe listen --forward-to localhost:3000/webhooks/stripe` shows verified events, Render deliveries succeed, and a wrong secret returns 400.

### Step 6: Return page
1. `GET /api/session?id=`: returns only what the page shows; sets the customer cookie once the session is complete.
2. Page states:
   - `complete` + `paid`: welcome, amount paid with tax, next billing date
   - `complete` + `no_payment_required`: trial started, first charge date and amount
   - `complete` + `unpaid`: payment processing
   - `open`: mount Checkout again
   - not found: link back to pricing

**Done when:** each state has been seen once.

### Step 7: Account page and switch to annual
1. `preview-annual`: `invoices.createPreview` with `subscription_details: { items: [{ id, price: annualPriceId }], billing_cycle_anchor: 'now', proration_behavior: 'always_invoice' }`.
2. `switch-annual`: the same change via `subscriptions.update`; add `trial_end: 'now'` if still trialing.
3. `portal`: opens the customer portal.
4. Confirm these parameter names in the docs first.

**Done when:** a monthly subscriber sees the prorated amount, confirms, and the Dashboard shows the annual subscription and charge.

### Step 8: Admin page
1. Password guard on all `/api/admin` routes.
2. Subscriptions: email, plan, status, next renewal.
3. Refund the latest payment, and cancel at period end. Confirm in the docs how invoices link to payments first.
4. Disputes from `charge.dispute.created`, linking to the Dashboard for evidence.
5. Recent events feed.

**Done when:** a refund works and `charge.refunded` shows in the feed.

### Step 9: Polish and demo moments
1. Loading and error states, mobile layout, styling that matches Checkout's branding.
2. Verify three moments on the live URL (confirm each card on Stripe's testing page):
   - Failed renewal: test clock + 4000 0000 0000 0341 → past due → retries → paused
   - Radar block: 4100 0000 0000 0019
   - Dispute: 4000 0000 0000 0259
3. Sandbox dev-tools overlay: with sandbox keys, Checkout renders a helper overlay that switches the simulated customer location, so payment methods and tax can be shown for specific countries, and that drives field styling from the Dashboard. It does not render under live keys. Worth rehearsing, since it answers "how do you restyle the embedded fields?" live.

**Done when:** all three work on the live URL.

### Step 10: README and review
1. README: what it is, run locally (copy `.env.example`, own sandbox keys, `seed`, `stripe listen`), demo script, test cards.
2. Fresh-eyes review of the code and the live URL.

### Step 11: Submit
Final click-through in a private window. Submit the URL, the repo and the note.

---

## Trade-offs

| Chose | Over | Why |
| --- | --- | --- |
| Render | AWS | Push-to-deploy, always on; AWS setup isn't worth it for a demo |
| One service | CDN front end + separate API | One deploy, one URL, no CORS; split in production |
| Angular + NestJS | Express or Next.js | The stack I know best; typed end to end, clean module structure |
| Embedded Checkout | Hosted or Elements | Viewers stay on-brand; Stripe runs the form, wallets, tax, 3D Secure |
| No database | Postgres | Nothing drifts from Stripe; production stores subscription status in Postgres via webhooks |

---

## Still to decide
- Visual direction
