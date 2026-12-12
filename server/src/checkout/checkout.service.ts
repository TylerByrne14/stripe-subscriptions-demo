import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { env } from '../config/env.js';
import { BRANDING, TRIAL_PERIOD_DAYS, type PlanLookupKey } from '../config/plans.js';
import { PricesService } from '../prices/prices.service.js';
import { StripeService } from '../stripe/stripe.service.js';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly stripe: StripeService,
    private readonly prices: PricesService,
  ) {}

  /**
   * Creates an embedded Checkout Session for one plan and returns its client secret,
   * which the browser uses to mount Checkout. The browser only ever chose the lookup key.
   */
  async createSession(lookupKey: PlanLookupKey): Promise<string> {
    const price = await this.prices.findByLookupKey(lookupKey);
    const isMonthly = price.recurring?.interval === 'month';

    const session = await this.stripe.client.checkout.sessions.create({
      mode: 'subscription',
      ui_mode: 'embedded_page',
      line_items: [{ price: price.id, quantity: 1 }],
      // Stripe Tax works out the rate from the customer's address; prices are tax-exclusive.
      automatic_tax: { enabled: true },
      branding_settings: BRANDING,
      // Trial on monthly only: annual charges on day one.
      ...(isMonthly && { subscription_data: { trial_period_days: TRIAL_PERIOD_DAYS } }),
      // {CHECKOUT_SESSION_ID} is filled in by Stripe, so it must not be URL-encoded.
      return_url: `${baseUrl()}/return?session_id={CHECKOUT_SESSION_ID}`,
    });

    if (!session.client_secret) {
      throw new InternalServerErrorException('Checkout Session has no client secret.');
    }
    return session.client_secret;
  }
}

/** BASE_URL without a trailing slash, so a value pasted with one still builds a clean URL. */
function baseUrl(): string {
  return env.BASE_URL.replace(/\/+$/, '');
}
