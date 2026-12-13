// A fake config: tests never read .env.
vi.mock('../config/env.js', () => ({ env: { STRIPE_SECRET_KEY: 'sk_test_fake' } }));

import Stripe from 'stripe';
import { SubscriptionStatusStore } from '../events/subscription-status.store.js';
import type { StripeService } from '../stripe/stripe.service.js';
import { SessionService } from './session.service.js';

/** A Stripe subscription with just the fields the service and store read. */
function subscription(status: string, extra: Record<string, unknown> = {}) {
  return {
    id: 'sub_1',
    customer: 'cus_1',
    status,
    cancel_at: null,
    trial_end: null,
    items: { data: [{ current_period_end: 1_800_000_000, price: { lookup_key: 'basic_monthly' } }] },
    latest_invoice: { amount_paid: 9890, total_taxes: [{ amount: 891 }], currency: 'usd' },
    ...extra,
  } as unknown as Stripe.Subscription;
}

/** A Checkout Session as retrieve() returns it with subscription and line_items expanded. */
function checkoutSession(fields: Record<string, unknown>) {
  return {
    id: 'cs_test_1',
    status: 'complete',
    payment_status: 'paid',
    customer: 'cus_1',
    subscription: subscription('active'),
    amount_total: 9890,
    total_details: { amount_tax: 891 },
    currency: 'usd',
    line_items: { data: [{ description: 'Sightline Basic', price: { lookup_key: 'basic_annual' } }] },
    ...fields,
  };
}

/** A SessionService over a fake Stripe client and a real (empty) webhook store. */
function setup(retrieve: () => Promise<unknown>) {
  const store = new SubscriptionStatusStore();
  const createPreview = vi.fn().mockResolvedValue({ total: 981, currency: 'usd' });
  const stripe = {
    client: { checkout: { sessions: { retrieve: vi.fn(retrieve) } }, invoices: { createPreview } },
  } as unknown as StripeService;
  return { service: new SessionService(stripe, store), store, createPreview };
}

describe('SessionService', () => {
  it('says confirming until a webhook has recorded the subscription (rule 3)', async () => {
    const { service } = setup(async () => checkoutSession({}));
    await expect(service.get('cs_test_1')).resolves.toEqual({
      view: { state: 'confirming', planName: 'Sightline Basic' },
      customerId: 'cus_1',
    });
  });

  it('shows the amount paid and next billing date once the webhook says active', async () => {
    const { service, store } = setup(async () => checkoutSession({}));
    store.record(subscription('active'), 100);
    const { view } = await service.get('cs_test_1');
    expect(view).toEqual({
      state: 'active',
      planName: 'Sightline Basic',
      amountPaid: 9890,
      taxPaid: 891,
      currency: 'usd',
      nextBillingDate: 1_800_000_000,
    });
  });

  it("shows the trial end and Stripe's previewed first charge when trialing", async () => {
    const trialing = subscription('trialing', { trial_end: 1_790_000_000 });
    const { service, store, createPreview } = setup(async () =>
      checkoutSession({ subscription: trialing, amount_total: 0 }),
    );
    store.record(trialing, 100);
    const { view } = await service.get('cs_test_1');
    expect(createPreview).toHaveBeenCalledWith({ subscription: 'sub_1' });
    expect(view).toMatchObject({
      state: 'trialing',
      firstChargeDate: 1_790_000_000,
      firstChargeAmount: 981,
    });
  });

  it('shows the latest invoice when a trial from this checkout has since ended', async () => {
    const ended = subscription('active', {
      latest_invoice: { amount_paid: 981, total_taxes: [{ amount: 82 }], currency: 'usd' },
    });
    const { service, store } = setup(async () =>
      checkoutSession({ subscription: ended, amount_total: 0, total_details: { amount_tax: 0 } }),
    );
    store.record(ended, 100);
    const { view } = await service.get('cs_test_1');
    expect(view).toMatchObject({ state: 'active', amountPaid: 981, taxPaid: 82 });
  });

  it('says processing when the session is complete but the payment has not cleared', async () => {
    const { service } = setup(async () => checkoutSession({ payment_status: 'unpaid' }));
    const { view } = await service.get('cs_test_1');
    expect(view.state).toBe('processing');
  });

  it('links back to the plan for an open session and sets no cookie', async () => {
    const { service } = setup(async () =>
      checkoutSession({ status: 'open', customer: null, subscription: null }),
    );
    await expect(service.get('cs_test_1')).resolves.toEqual({
      view: { state: 'open', planName: 'Sightline Basic', lookupKey: 'basic_annual' },
      customerId: null,
    });
  });

  it('treats an expired session as not found', async () => {
    const { service } = setup(async () => checkoutSession({ status: 'expired' }));
    await expect(service.get('cs_test_1')).resolves.toEqual({
      view: { state: 'not_found' },
      customerId: null,
    });
  });

  it('treats a session Stripe does not know as not found', async () => {
    const { service } = setup(async () => {
      throw new Stripe.errors.StripeInvalidRequestError({
        type: 'invalid_request_error',
        code: 'resource_missing',
        message: 'No such checkout.session',
      });
    });
    const { view } = await service.get('cs_test_nope');
    expect(view).toEqual({ state: 'not_found' });
  });
});
