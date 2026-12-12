// Tests never read .env: Vitest sets its own BASE_URL ('/'), and secrets don't belong in tests.
vi.mock('../config/env.js', () => ({ env: { BASE_URL: 'https://sightline.test/' } }));

import { CheckoutService } from './checkout.service.js';
import type { PricesService } from '../prices/prices.service.js';
import type { StripeService } from '../stripe/stripe.service.js';

/** A CheckoutService wired to fake Stripe and Prices, plus the mocked sessions.create to inspect. */
function setup(interval: 'month' | 'year') {
  const create = vi.fn().mockResolvedValue({ client_secret: 'cs_test_secret' });
  const stripe = { client: { checkout: { sessions: { create } } } } as unknown as StripeService;
  const prices = {
    findByLookupKey: vi.fn().mockResolvedValue({ id: 'price_123', recurring: { interval } }),
  } as unknown as PricesService;
  return { service: new CheckoutService(stripe, prices), create };
}

describe('CheckoutService', () => {
  it('creates an embedded subscription session with tax and returns the client secret', async () => {
    const { service, create } = setup('year');

    await expect(service.createSession('premium_annual')).resolves.toBe('cs_test_secret');

    const params = create.mock.calls[0][0];
    expect(params).toMatchObject({
      mode: 'subscription',
      ui_mode: 'embedded_page',
      line_items: [{ price: 'price_123', quantity: 1 }],
      automatic_tax: { enabled: true },
    });
    // Trailing slash on BASE_URL is trimmed; the placeholder stays unencoded for Stripe to fill in.
    expect(params.return_url).toBe('https://sightline.test/return?session_id={CHECKOUT_SESSION_ID}');
  });

  it('adds the 7-day trial to monthly plans', async () => {
    const { service, create } = setup('month');
    await service.createSession('basic_monthly');
    expect(create.mock.calls[0][0].subscription_data).toEqual({ trial_period_days: 7 });
  });

  it('charges annual plans on day one, with no trial', async () => {
    const { service, create } = setup('year');
    await service.createSession('basic_annual');
    expect(create.mock.calls[0][0].subscription_data).toBeUndefined();
  });
});
