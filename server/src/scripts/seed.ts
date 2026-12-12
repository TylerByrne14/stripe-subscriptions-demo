/**
 * Creates the Sightline products and prices in the Stripe sandbox.
 *
 * Safe to re-run: products are upserted by a fixed ID, prices are matched by
 * lookup_key. A second run creates nothing new.
 *
 *   npm run build && npm run seed   (from server/)
 */
import Stripe from 'stripe';
import { env } from '../config/env.js';
import {
  CATALOG,
  CURRENCY,
  PLAN_LOOKUP_KEYS,
  STREAMING_TAX_CODE,
  TAX_BEHAVIOR,
  type PlanPrice,
  type PlanProduct,
} from '../config/plans.js';
import { STRIPE_API_VERSION } from '../stripe/stripe.service.js';

const stripe = new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: STRIPE_API_VERSION });

/** True when Stripe answered 404, i.e. the object doesn't exist yet. */
function isNotFound(error: unknown): boolean {
  return error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404;
}

/** Creates the product with its fixed ID, or updates it if it already exists. */
async function upsertProduct(plan: PlanProduct): Promise<'created' | 'updated'> {
  // `satisfies` rather than a type annotation: ProductUpdateParams makes `name`
  // optional, but products.create requires it, so the inferred type is kept.
  const body = {
    name: plan.name,
    description: plan.description,
    tax_code: STREAMING_TAX_CODE,
  } satisfies Stripe.ProductUpdateParams;

  try {
    await stripe.products.retrieve(plan.id);
    // Re-running keeps Stripe in step with the catalogue, including the tax code.
    await stripe.products.update(plan.id, body);
    return 'updated';
  } catch (error) {
    if (!isNotFound(error)) throw error;
    // `id` is an optional override on create, which is what makes this idempotent.
    await stripe.products.create({ id: plan.id, type: 'service', ...body });
    return 'created';
  }
}

/** Creates the price unless one with the same lookup key already exists. Prices are never updated. */
async function ensurePrice(
  productId: string,
  price: PlanPrice,
): Promise<{ status: 'created' | 'exists'; id: string }> {
  // Prices have no custom ID, so lookup_key is the stable handle.
  const existing = await stripe.prices.list({ lookup_keys: [price.lookupKey], limit: 1 });
  const found = existing.data[0];
  if (found) return { status: 'exists', id: found.id };

  const created = await stripe.prices.create({
    product: productId,
    currency: CURRENCY,
    unit_amount: price.unitAmount,
    recurring: { interval: price.interval },
    lookup_key: price.lookupKey,
    tax_behavior: TAX_BEHAVIOR,
    nickname: `${price.lookupKey} (${price.interval}ly)`,
  });
  return { status: 'created', id: created.id };
}

/** Formats cents as dollars for the seed's output: 899 → $8.99. */
function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Seeds every product and price in the catalogue, then checks all lookup keys resolve. */
async function main(): Promise<void> {
  console.log(`Seeding Stripe (API ${STRIPE_API_VERSION}, tax code ${STREAMING_TAX_CODE})\n`);

  for (const plan of CATALOG) {
    const productStatus = await upsertProduct(plan);
    console.log(`${plan.id.padEnd(20)} product ${productStatus}`);

    for (const price of plan.prices) {
      const result = await ensurePrice(plan.id, price);
      console.log(
        `  ${price.lookupKey.padEnd(18)} ${money(price.unitAmount).padStart(8)} / ${price.interval}` +
          `  ${result.status.padEnd(7)} ${result.id}`,
      );
    }
  }

  // Verify the allow-list resolves, so a typo here fails the seed rather than
  // a customer's checkout.
  const found = await stripe.prices.list({ lookup_keys: [...PLAN_LOOKUP_KEYS], limit: 100 });
  const active = found.data.filter((price) => price.active);
  console.log(`\n${active.length} of ${PLAN_LOOKUP_KEYS.length} lookup keys resolve to active prices.`);

  if (active.length !== PLAN_LOOKUP_KEYS.length) {
    const missing = PLAN_LOOKUP_KEYS.filter(
      (key) => !active.some((price) => price.lookup_key === key),
    );
    throw new Error(`Missing or inactive prices for: ${missing.join(', ')}`);
  }
  console.log('Done.');
}

main().catch((error: unknown) => {
  console.error('\nSeed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
