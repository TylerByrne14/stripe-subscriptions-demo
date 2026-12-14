# Sightline

A Stripe subscriptions demo for **Sightline**, a fictional streaming service. A viewer
picks a plan, subscribes through Stripe's embedded Checkout, sees their subscription
confirmed, and can then switch to annual billing or manage their subscription.

**Live demo:** https://sightline-demo-vudk.onrender.com (Stripe sandbox, so no real money
moves; see [test cards](#test-cards)).

Built with Angular 22 and NestJS 12. Nest serves the Angular build, so it's one service at
one URL. The decisions behind it are in [`docs/plan.md`](docs/plan.md).

## What it shows

- **Plans:** Basic and Premium, monthly or annual. Annual works out to about two months
  free, and monthly plans start with a 7-day free trial.
- **Embedded Checkout:** uses the Checkout Sessions API with `ui_mode: 'embedded_page'`, so
  the viewer stays on the site. Branding is set per session.
- **Payment methods:** cards, Apple Pay and Link, chosen in the Dashboard, not in code.
- **Tax:** Stripe Tax on every session. Streaming is taxed differently by state and
  country: Chicago charges a 10.25% amusement tax, New York charges none, and Germany
  charges 19% VAT.
- **Webhooks:** each event is checked against its signature and handled only once. A
  viewer only counts as subscribed once a webhook confirms it, not just because they
  reached the success page.
- **Success page:** shows the trial with its first charge, or the amount paid with tax,
  and waits for the webhook while the subscription is being confirmed.
- **Switch to annual:** a preview first shows today's charge with tax, minus any credit for
  time already paid, then the viewer confirms. If the card is declined, the plan stays monthly.
- **Customer portal:** *Manage billing* on the account page opens Stripe's portal to update
  the card, cancel, view invoices, and switch between Basic and Premium.

## Run it locally

You need Node 24 (see `.nvmrc`), the [Stripe CLI](https://docs.stripe.com/stripe-cli), and a
Stripe sandbox of your own.

1. **Set up the sandbox in the Dashboard:**
   - **Stripe Tax (required):** activate it and set a head-office address (Settings → Tax).
     Every Checkout Session turns on automatic tax. Add tax registrations on the Tax page's
     Locations tab to see tax charged (this demo uses Illinois with Chicago's amusement tax,
     New York and Germany); without any, tax shows as $0.
   - **Customer portal (required for Manage billing):** save the portal settings with
     cancellation, payment method updates and invoice history on. Turn on plan switching
     for both products to allow Basic ↔ Premium.
   - **Payment methods (optional):** the defaults work. This demo turns off Amazon Pay,
     Cash App Pay, Klarna and Affirm; Google Pay and Afterpay are already off by default.
2. **Install:**
   ```sh
   npm ci --prefix client && npm ci --prefix server
   ```
3. **Configure:** copy `.env.example` to `.env` and fill it in:
   | Name | Value |
   | --- | --- |
   | `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` | Sandbox keys (`sk_test_…` / `pk_test_…`). The server refuses to start with a live key. |
   | `STRIPE_WEBHOOK_SECRET` | Printed by `npm run listen` in step 5 (`whsec_…`). |
   | `BASE_URL` | `http://localhost:4200` |
   | `COOKIE_SECRET` | Any long random string, e.g. `openssl rand -hex 32` |
4. **Create the products and prices.** This is safe to re-run:
   ```sh
   cd server && npm run build && npm run seed
   ```
5. **Run it in three terminals:**
   ```sh
   npm run listen               # repo root: forwards Stripe webhooks to the server
   npm run start:dev            # server/: API on :3000, restarts on change
   npm start                    # client/: app on :4200, proxies /api to :3000
   ```
   Start `npm run listen` first and copy the `whsec_…` it prints into `.env`, then start
   the server. Open http://localhost:4200. The server reads `.env` only at startup, so
   restart it after you edit `.env`.

To run it the way Render does, as one service, set `BASE_URL=http://localhost:3000`,
then run `npm run build && npm start` from the root.

Apple Pay needs a registered domain served over HTTPS, so it doesn't appear on localhost.
Try it on the live URL in Safari.

Run the server tests with `npm test` in `server/`.

## Try it

1. **Pricing:** toggle monthly and annual. Annual shows the saving, and monthly shows the
   free trial.
2. **Subscribe to Basic monthly** with `4242 4242 4242 4242` and a Chicago address. Tax
   appears in Checkout, and the success page shows the trial and the exact first charge.
3. **Account:** choose *Switch to annual*. The preview shows today's charge with tax, minus a
   credit for unused time if they were already paying. Confirm, and the plan becomes annual
   right away.
4. **Manage billing:** open the customer portal to change the card, view invoices or
   cancel. If you cancel, the account page shows the end date.
5. **Stripe Dashboard:** if you're running your own sandbox, the Dashboard shows the
   customer, the subscription, the invoices with tax and the webhook deliveries.

## Test cards

Use any future expiry date, any CVC and any postcode.

| Card | Result |
| --- | --- |
| `4242 4242 4242 4242` | Succeeds |
| `4000 0025 0000 3155` | Asks for 3D Secure authentication |
| `4000 0000 0000 9995` | Declined at Checkout (insufficient funds) |
| `4000 0000 0000 0341` | On a monthly plan (trial), checkout succeeds but later charges fail. Use it to see a declined switch to annual. |

## Known limits

These are deliberate, to keep the demo small:

- **No database.** Stripe holds customers, subscriptions and invoices, and the app reads
  them live. Only what webhooks deliver (each subscription's status and the IDs of events
  already handled) is kept, in memory, so a restart clears it. In production that status
  would live in Postgres.
- **No login.** After checkout, a signed cookie stores the viewer's Stripe customer ID.
  Anyone holding a success-page link gets that customer's cookie. A real app would tie the
  customer to a signed-in account.
- **Every checkout creates a new customer,** even in a browser that already has the cookie.
  Passing that customer to Checkout would fix it for the same browser; across devices it
  needs a login.
- **Refunds, disputes and admin tasks** happen in the Stripe Dashboard. The demo has no
  admin screens.
