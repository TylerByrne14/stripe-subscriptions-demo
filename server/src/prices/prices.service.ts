import { Injectable, NotFoundException } from '@nestjs/common';
import type Stripe from 'stripe';
import { PLAN_LOOKUP_KEYS, type PlanLookupKey } from '../config/plans.js';
import { StripeService } from '../stripe/stripe.service.js';

/** What the pricing page needs for one price. Never the price ID: the browser sends the lookup key. */
export interface PriceView {
  lookupKey: PlanLookupKey;
  productName: string;
  productDescription: string | null;
  /** Smallest currency unit: 899 = $8.99. */
  unitAmount: number;
  currency: string;
  interval: 'month' | 'year';
}

@Injectable()
export class PricesService {
  constructor(private readonly stripe: StripeService) {}

  /** The 4 plan prices, read from Stripe so the page shows exactly what Checkout charges. */
  async list(): Promise<PriceView[]> {
    const { data } = await this.stripe.client.prices.list({
      lookup_keys: [...PLAN_LOOKUP_KEYS],
      active: true,
      expand: ['data.product'],
      limit: PLAN_LOOKUP_KEYS.length,
    });

    // Stripe doesn't promise an order, so sort to match the catalogue: Basic before Premium,
    // monthly before annual.
    return data
      .map(toView)
      .sort((a, b) => PLAN_LOOKUP_KEYS.indexOf(a.lookupKey) - PLAN_LOOKUP_KEYS.indexOf(b.lookupKey));
  }

  /** The active price behind an allow-listed lookup key (rule 2). */
  async findByLookupKey(lookupKey: PlanLookupKey): Promise<Stripe.Price> {
    const { data } = await this.stripe.client.prices.list({
      lookup_keys: [lookupKey],
      active: true,
      limit: 1,
    });
    const price = data[0];
    if (!price) throw new NotFoundException(`No active price for ${lookupKey}. Run the seed.`);
    return price;
  }
}

/** Strips a Stripe Price down to what the page shows. */
function toView(price: Stripe.Price): PriceView {
  // Expanded above, so product is the full object rather than an ID.
  const product = price.product as Stripe.Product;
  return {
    lookupKey: price.lookup_key as PlanLookupKey,
    productName: product.name,
    productDescription: product.description,
    unitAmount: price.unit_amount ?? 0,
    currency: price.currency,
    interval: price.recurring?.interval === 'year' ? 'year' : 'month',
  };
}
