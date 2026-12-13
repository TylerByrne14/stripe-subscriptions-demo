// A fake config: tests never read .env.
vi.mock('../config/env.js', () => ({
  env: { STRIPE_SECRET_KEY: 'sk_test_fake', BASE_URL: 'https://sightline.test/' },
}));

import { BadRequestException, ConflictException, HttpException, NotFoundException } from '@nestjs/common';
import type { PricesService } from '../prices/prices.service.js';
import type { StripeService } from '../stripe/stripe.service.js';
import { AccountService } from './account.service.js';

const NOW = 1_800_000_000;

/** A subscription as subscriptions.list returns it, with the fields the service reads. */
function subscription(fields: Record<string, unknown> = {}, price: Record<string, unknown> = {}) {
  return {
    id: 'sub_1',
    status: 'active',
    trial_end: null,
    cancel_at: null,
    pending_update: null,
    items: {
      data: [
        {
          id: 'si_1',
          current_period_end: NOW + 20 * 86_400,
          price: {
            lookup_key: 'basic_monthly',
            unit_amount: 899,
            currency: 'usd',
            recurring: { interval: 'month' },
            ...price,
          },
        },
      ],
    },
    ...fields,
  };
}

/** An AccountService over a fake Stripe client, returning `sub` as the customer's subscription. */
function setup(sub: unknown) {
  const stripe = {
    client: {
      subscriptions: {
        list: vi.fn().mockResolvedValue({ data: sub ? [sub] : [] }),
        update: vi.fn().mockResolvedValue({ pending_update: null }),
      },
      invoices: {
        createPreview: vi.fn().mockResolvedValue({
          amount_due: 8762,
          currency: 'usd',
          total_taxes: [{ amount: 803 }],
          lines: {
            data: [
              { amount: -40, period: { start: NOW, end: NOW + 20 * 86_400 } },
              { amount: 8999, period: { start: NOW, end: NOW + 365 * 86_400 } },
            ],
          },
        }),
      },
      billingPortal: {
        sessions: { create: vi.fn().mockResolvedValue({ url: 'https://billing.stripe.test/p' }) },
      },
    },
  };
  const prices = {
    findByLookupKey: vi.fn().mockResolvedValue({ id: 'price_annual', unit_amount: 8999 }),
  } as unknown as PricesService;
  return { service: new AccountService(stripe as unknown as StripeService, prices), stripe };
}

describe('AccountService', () => {
  beforeEach(() => vi.useFakeTimers({ now: NOW * 1000 }));
  afterEach(() => vi.useRealTimers());

  it('shows the plan and offers annual with the saving worked out from real prices', async () => {
    const { service } = setup(subscription());
    await expect(service.get('cus_1')).resolves.toMatchObject({
      planName: 'Sightline Basic',
      interval: 'month',
      status: 'active',
      unitAmount: 899,
      annualOffer: { unitAmount: 8999, savingPercent: 17 },
    });
  });

  it('offers no switch when already annual or when a cancel is scheduled', async () => {
    const annual = setup(subscription({}, { lookup_key: 'basic_annual', recurring: { interval: 'year' } }));
    expect((await annual.service.get('cus_1')).annualOffer).toBeNull();
    const cancelling = setup(subscription({ cancel_at: NOW + 86_400 }));
    expect((await cancelling.service.get('cus_1')).annualOffer).toBeNull();
  });

  it('previews the switch: today’s charge, the proration credit, tax and the new renewal date', async () => {
    const { service, stripe } = setup(subscription());
    await expect(service.previewAnnual('cus_1')).resolves.toEqual({
      amountDue: 8762,
      credit: 40,
      tax: 803,
      currency: 'usd',
      annualAmount: 8999,
      renewsOn: NOW + 365 * 86_400,
      previewedAt: NOW,
    });
    expect(stripe.client.invoices.createPreview).toHaveBeenCalledWith({
      subscription: 'sub_1',
      subscription_details: {
        items: [{ id: 'si_1', price: 'price_annual' }],
        billing_cycle_anchor: { type: 'now' },
        proration_behavior: 'always_invoice',
      },
    });
  });

  it('ends a trial as part of the switch, so the annual charge happens today', async () => {
    const { service, stripe } = setup(subscription({ status: 'trialing', trial_end: NOW + 86_400 }));
    await service.previewAnnual('cus_1');
    const params = stripe.client.invoices.createPreview.mock.calls[0][0];
    expect(params.subscription_details.trial_end).toBe('now');
  });

  it('switches with pending_if_incomplete and an idempotency key tied to the preview', async () => {
    const { service, stripe } = setup(subscription());
    await service.switchToAnnual('cus_1', NOW - 30);
    expect(stripe.client.subscriptions.update).toHaveBeenCalledWith(
      'sub_1',
      {
        items: [{ id: 'si_1', price: 'price_annual' }],
        billing_cycle_anchor: { type: 'now' },
        proration_behavior: 'always_invoice',
        payment_behavior: 'pending_if_incomplete',
      },
      { idempotencyKey: `switch-annual:sub_1:${NOW - 30}` },
    );
  });

  it('refuses a preview older than 15 minutes', async () => {
    const { service, stripe } = setup(subscription());
    await expect(service.switchToAnnual('cus_1', NOW - 16 * 60)).rejects.toThrow(BadRequestException);
    expect(stripe.client.subscriptions.update).not.toHaveBeenCalled();
  });

  it('reports a 402 when the payment fails and Stripe keeps the monthly plan', async () => {
    const { service, stripe } = setup(subscription());
    stripe.client.subscriptions.update.mockResolvedValue({ pending_update: { expires_at: NOW } });
    const error = await service.switchToAnnual('cus_1', NOW).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(402);
  });

  it('refuses to switch a plan that is already annual (409)', async () => {
    const { service } = setup(subscription({}, { lookup_key: 'basic_annual', recurring: { interval: 'year' } }));
    await expect(service.previewAnnual('cus_1')).rejects.toThrow(ConflictException);
  });

  it('returns 404 when the customer has no subscription', async () => {
    const { service } = setup(null);
    await expect(service.get('cus_1')).rejects.toThrow(NotFoundException);
  });

  it('opens the portal with a return link to the account page', async () => {
    const { service, stripe } = setup(subscription());
    await expect(service.portalUrl('cus_1')).resolves.toBe('https://billing.stripe.test/p');
    expect(stripe.client.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: 'cus_1',
      return_url: 'https://sightline.test/account',
    });
  });
});
