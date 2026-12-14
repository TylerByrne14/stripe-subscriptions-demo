# Build plan: Sightline, a Stripe subscriptions demo

Requirements: the take-home brief (kept locally as `docs/brief.md`, not committed).

Deliverables: a live URL, this repo, and a 1–2 page note covering the business, what I built, what I'd do with more time, and how I used AI.

**Progress:** Steps 0–8 done (scaffold, sandbox Dashboard setup, seed and config, deploy, pricing and embedded Checkout, webhooks, return page, account page and switch to annual, polish). Step 9 is next.

---

## What I'm building

A subscription demo for **Sightline**, a fictional streaming service. A viewer picks a plan, subscribes through Stripe's embedded Checkout, and lands on a page confirming the payment went through. After that, the viewer can switch from monthly to annual, or update their card and cancel in Stripe's customer portal.

The brief sets the minimum. On top of it, I'm adding what a real subscription business needs around checkout: tax, free trials, proration, cancelling, and payment methods chosen for the business. Failed renewals are handled by Dashboard settings (Smart Retries, emails, pause after the last retry). Refunds and disputes are handled in the Stripe Dashboard, and the card account updater is a paid Stripe feature; none are built into the app.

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
- **Payment methods: dynamic, from the Dashboard (cards, Apple Pay, Link).** No code: Stripe picks what to show per customer. Buy-now-pay-later is off: Klarna supports subscriptions but adds little to an $8.99 plan, and Affirm and Afterpay don't support subscriptions at all. Google Pay is deliberately off: with Stripe Tax enabled, Checkout only renders Google Pay if `shipping_address_collection` is on, and asking a streaming customer for a shipping address is worse than dropping one wallet. Amazon Pay and Cash App Pay are off too, because Stripe makes a single payment attempt on them with no Smart Retries.
- **Switching to annual: custom flow with a proration preview; the customer portal handles cards and cancelling.** It's the most valuable plan change, so the viewer sees the exact charge first.
- **Failed renewals: Dashboard settings (Smart Retries, emails, pause after retries).** Stripe already does this, so I don't rebuild it.
- **No database.** Stripe already stores customers, subscriptions, invoices and refunds, so the app reads them from Stripe instead of copying them. The only local data is an in-memory set of handled webhook event IDs, which resets on redeploy. In production I'd store each customer's subscription status in Postgres, updated from webhooks, and use it to decide who can watch: active or trialing can; canceled, unpaid or paused can't.
- **Sandbox only.** The server refuses to start with a live key.
- **API version: the newest, pinned from day one (`2026-11-18.endive`).** Confirmed current in Stripe's docs on 2026-12-10. Pausing after failed payments needs a recent version. Keep Stripe.js on the matching `endive` release train, as Stripe recommends.

---

## Non-negotiable Stripe rules

1. The secret key lives only on the server, in env vars. It never goes in Angular or the repo.
2. The browser sends a plan key, never a price or an amount. The server checks the key against an allow-list and looks up the price by `lookup_key`.
3. A customer only counts as subscribed once a **verified webhook** confirms it, not because the browser reached the return page. The webhook route uses the raw body.
4. Webhook handling must be safe to repeat: skip any event ID already handled, and return 200 quickly.
5. The server refuses to start if the secret key starts with `sk_live_`.
6. Every file, the core Stripe ones included (`checkout`, `webhooks`, `account` switch-to-annual), follows one loop: Claude checks the context (this plan, the code, Stripe's docs), interviews me to cover gaps, then drafts and explains the code; I review, test and refine it, and I own the result.

---

## Architecture

```
stripe-subscriptions-demo/
  client/                  Angular app
    src/app/
      pages/pricing         plans, monthly/annual toggle, "7 days free" on monthly
      pages/checkout        mounts embedded Checkout
      pages/return          confirming / slow / active / trialing / processing / open / not found
      pages/account         current plan, switch to annual, manage billing
      services/api.service.ts
      shared/_card.scss     card styles shared by the return and account pages
  server/                  NestJS app
    src/
      main.ts               rawBody: true, cookie parser
      config/               env validation + live-key guard, plans and allowed lookup keys,
                            brand settings, base URL
      stripe/               Stripe client, pinned API version
      health/               GET  /api/health
      prices/               GET  /api/prices
      checkout/             GET  /api/config, POST /api/checkout
      session/              GET  /api/session, signed customer cookie, @CustomerId() decorator
      account/              GET  /api/account
                            GET  /api/account/preview-annual
                            POST /api/account/switch-annual
                            POST /api/account/portal
      webhooks/             POST /webhooks/stripe
      events/               in-memory handled event IDs and subscription status store
      scripts/seed.ts       2 products (with tax code) and 4 prices; safe to re-run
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
| `COOKIE_SECRET` | Signs the customer cookie |

**Identifying the viewer (demo only, no login):** after a completed Checkout Session, the server sets a signed, httpOnly cookie with the Stripe customer ID. The account page reads it. The browser never picks the customer.

---

## Tools: Stripe MCP

Use Stripe's MCP server to check the current docs, not memory. Stripe renames things between API versions (for example, `ui_mode` values).

- **Connect:** the Stripe plugin already registers the server (`https://mcp.stripe.com`), so no `claude mcp add` is needed. Run `/mcp`, choose `plugin:stripe:stripe`, and sign in with OAuth.
- **Sandbox only:** pick the take-home sandbox when signing in. Confirm with the MCP's account listing, which must report `livemode: false`.
- **Docs first:** look up every Stripe parameter, enum and event name before using it.
- **Read only:** don't create objects through the MCP. Products and prices come from `seed.ts`.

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
1. Payment methods: cards, Apple Pay, Link on; Klarna, Affirm, Afterpay, Google Pay, Amazon Pay and Cash App Pay off. (Amazon Pay, Cash App Pay, Klarna and Affirm are on by default, so turn them off.)
2. Checkout branding: colours, logo, corners.
3. Stripe Tax: activate, set the head-office address and a default category of Electronically Supplied Services, then add test registrations for Illinois, New York, Germany, and Chicago's local amusement tax (`local_amusement_tax`, jurisdiction `14000`). Verified on $15.99 Premium with tax code `txcd_10402200`: Chicago $1.64 (10.25% amusement tax), New York $0 (`product_exempt`), Berlin $3.04 (19% VAT). Chicago is the only US jurisdiction here that taxes streaming, so it carries the US half of the tax story.
4. Billing: Smart Retries, failed-payment and card-expiring emails, pause the subscription after all retries fail.
5. Customer portal: card updates and cancelling on.

**Done when:** all five are saved.

### Step 2: Seed and config
1. `seed.ts` creates two products, Basic and Premium, each with `tax_code: 'txcd_10402200'` (Digital Audio Visual Works — streamed, subscription, conditional rights), and 4 USD prices with lookup keys: `basic_monthly` ($8.99), `basic_annual` ($89.99), `premium_monthly` ($15.99), `premium_annual` ($159.99).
2. Re-running it creates nothing new.
3. Config module validates env vars and refuses to start on `sk_live_`.

**Done when:** 4 prices exist after two runs, and a live key stops the server.

### Step 3: Deploy the skeleton
1. Render web service from the repo. Build: `npm run build`. Start: `npm start`.
   - Render reads `.nvmrc`, so it builds on Node 24.
   - Render sets `NODE_ENV=production`, which makes npm skip devDependencies — where the
     Angular and Nest CLIs live. The root `build` script passes `--include=dev` for this
     reason; without it the build fails with `ng: not found`.
2. Set the env vars in Render: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `BASE_URL`
   (the Render URL), `COOKIE_SECRET`. Leave `STRIPE_WEBHOOK_SECRET` unset
   until Step 5. `PORT` comes from Render and is read through the validated config.
3. Register the Render domain at Settings > Payments > Payment method domains, in this sandbox. Embedded Checkout runs in a cross-origin iframe, so Apple Pay only renders on a registered domain served over HTTPS. Register every domain and sub-domain, per environment.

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
     branding_settings: brand,
     ...(isMonthly && { subscription_data: { trial_period_days: 7 } }),
     return_url: `${BASE_URL}/return?session_id={CHECKOUT_SESSION_ID}`,
   });
   ```

   `brand` comes from `config/`, not from literals in this call, so the whole demo can be
   re-skinned by editing one file. Shape (all optional):
   `{ background_color, button_color, border_style, font_family, logo, icon, display_name }`
   — colours are `#`-prefixed hex, `border_style` is `pill` | `rectangular` | `rounded`,
   and `font_family` must be one of Stripe's supported families (for example `inter`).
   Values match the site design (navy `#0A1226`, teal `#2DD4BF`, `inter`). This parameter is rejected
   when `ui_mode` is `elements`, so it only works because Checkout is embedded.
3. Pricing page: monthly/annual toggle, savings badge, "7 days free" on monthly.
4. Checkout page: load Stripe.js with the publishable key, mount embedded Checkout with `fetchClientSecret`. Confirm the mount method name in the docs first.

**Done when:** a 4242 card payment works locally and on Render, with tax shown. Apple Pay doesn't appear on localhost (it needs a registered domain over HTTPS), so test it on the Render URL, or use ngrok locally. Apple Pay in embedded Checkout also needs Safari 17+.

### Step 5: Webhooks
1. `POST /webhooks/stripe`: verify with `stripe.webhooks.constructEvent(req.rawBody, signature, secret)`; return 400 on failure.
2. Skip already-handled event IDs, log each event, return 200. Unhandled types get 200 too.
3. Handle:
   - `checkout.session.completed`: log the sign-up.
   - `customer.subscription.created`, `.updated`, `.deleted`: store the latest status per
     customer in memory (written only by webhooks, rule 3). Events older than the stored
     state are ignored, since Stripe doesn't guarantee order. A pause after failed retries
     arrives as `updated` with status `paused`.
   - `invoice.payment_failed`: log the attempt count and next retry date (Smart Retries).
   Invoice events aren't needed for status: every status change also fires a subscription event.
4. Register the Render URL as a webhook endpoint in the Dashboard; put its secret in Render.

**Done when:** `stripe listen --forward-to localhost:3000/webhooks/stripe` shows verified events, Render deliveries succeed, and a wrong secret returns 400.

### Step 6: Return page
1. `GET /api/session?id=`: returns only what the page shows; sets the signed customer cookie once the session is complete.
2. Page states. "Subscribed" comes from the webhook store (rule 3), never from reaching this page:
   - `complete` + webhook says `active`: welcome, amount paid with tax, next billing date
   - `complete` + webhook says `trialing`: trial started, first charge date and exact amount
     with tax (from `invoices.createPreview`). A $0 trial session still reports
     `payment_status: 'paid'`, seen in testing on 2026-12-12, so the state comes from the
     subscription, not `payment_status`
   - `complete` + no webhook yet: "Confirming…", the page asks again every 2s; after ~20s it
     says "check again in a moment" rather than guessing
   - `complete` + `unpaid`: payment processing
   - `open`: link back to `/checkout/:plan`, which starts a fresh session
   - `expired` or not found: link back to pricing

**Done when:** each state has been seen once.

### Step 7: Account page and switch to annual
Every route reads the signed customer cookie (401 without it); data is read live from Stripe.
1. `GET /api/account`: plan, status, trial end / renewal / cancel date, and the annual offer.
2. `preview-annual`: `invoices.createPreview` with `subscription_details: { items: [{ id, price: annualPriceId }], billing_cycle_anchor: { type: 'now' }, proration_behavior: 'always_invoice' }`, plus `trial_end: 'now'` if still trialing. In this API version `billing_cycle_anchor` is an object, and Stripe rejects `proration_date` alongside it, so the preview can differ from the charge by a fraction of a cent.
3. `switch-annual`: the same change via `subscriptions.update` with `payment_behavior: 'pending_if_incomplete'` (a declined card leaves the plan monthly; returns 402) and an idempotency key tied to the preview. The server picks the annual price; the browser only says "switch".
4. `portal`: opens the customer portal for card updates, cancelling, invoices and Basic ↔ Premium (plan switching enabled in the portal's Dashboard settings, no code).
5. Header "Account" link on every page; "Go to your account" on the return page.

**Done when:** a monthly subscriber sees the prorated amount, confirms, and the Dashboard shows the annual subscription and charge; cancelling in the portal shows in the Dashboard.

### Step 8: Polish and demo moments
1. Loading and error states, mobile layout, styling that matches Checkout's branding.
2. Failed renewals: handled by Dashboard settings (Smart Retries, emails, pause after the last retry); the webhook logs `invoice.payment_failed`.
3. Checkout styling — the likely question is "how do you restyle the embedded fields?". Two answers, and the second is the better one:
   - **Account-wide:** Dashboard branding settings (logo, background colour, button colour, border style, font).
   - **Per session:** `branding_settings` on the Checkout Session, which takes `background_color` and `button_color` (hex), `border_style` (`pill` | `rectangular` | `rounded`), `font_family` (from Stripe's supported list), `logo`, `icon` and `display_name`. Notably it's **not allowed when `ui_mode` is `elements`**, so it's a point in favour of embedded Checkout.
   Either way it's branding controls, not CSS — worth saying plainly, since Stripe owning the fields is what keeps PCI scope and payment-method logic out of my code. Also check whether Stripe's testing assistant renders on embedded Checkout in a sandbox (the docs describe it for Elements); if it does, it's a good way to demo per-country payment methods and tax.

**Done when:** the full flow looks finished on desktop and mobile on the live URL.

### Step 9: README and review
1. README: what it is, run locally (copy `.env.example`, own sandbox keys, `seed`, `stripe listen`), demo script, test cards.
2. Fresh-eyes review of the code and the live URL.

### Step 10: Submit
Final click-through in a private window. Submit the URL, the repo and the note.

---

## Mention, don't build

Left to Stripe, not built in the app:
- **Refunds, disputes and admin:** handled in the Stripe Dashboard, no in-app admin. Staff refund from there; Stripe alerts on disputes, and Smart Disputes can prepare the evidence.
- **Card account updater:** Stripe fetches new card details from the card networks when cards are reissued, so renewals don't fail on expired cards. Part of Authorization Boost (paid; Optimization page in the Dashboard).

---

## Trade-offs

| Chose | Over | Why |
| --- | --- | --- |
| Render | AWS | Push-to-deploy, always on; AWS setup isn't worth it for a demo |
| One service | CDN front end + separate API | One deploy, one URL, no CORS; split in production |
| Angular + NestJS | Express or Next.js | The stack I know best; typed end to end, clean module structure |
| Embedded Checkout | Hosted or Elements | Viewers stay on-brand; Stripe runs the form, wallets, tax, 3D Secure |
| No database | Postgres | Nothing drifts from Stripe; production stores subscription status in Postgres via webhooks |
