// A fake config: tests never read .env. The secret is only used to sign test payloads.
const { mockEnv } = vi.hoisted(() => ({
  mockEnv: {
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_secret',
  },
}));
vi.mock('../config/env.js', () => ({ env: mockEnv }));

import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ProcessedEventsService } from '../events/processed-events.service.js';
import { SubscriptionStatusStore } from '../events/subscription-status.store.js';
import { StripeService } from '../stripe/stripe.service.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksService } from './webhooks.service.js';

/** Builds a minimal customer.subscription.updated event with the given ID, time and status. */
function subscriptionEvent(id: string, created: number, status: string) {
  return {
    id,
    object: 'event',
    type: 'customer.subscription.updated',
    created,
    data: {
      object: {
        id: 'sub_1',
        customer: 'cus_1',
        status,
        cancel_at: null,
        trial_end: null,
        items: { data: [{ price: { lookup_key: 'basic_monthly' } }] },
      },
      previous_attributes: {},
    },
  };
}

describe('WebhooksController', () => {
  let stripe: StripeService;
  let store: SubscriptionStatusStore;
  let controller: WebhooksController;

  /** Signs a payload the same way Stripe does, so constructEvent accepts it. */
  function deliver(payload: object, secret = mockEnv.STRIPE_WEBHOOK_SECRET) {
    const body = JSON.stringify(payload);
    const signature = stripe.client.webhooks.generateTestHeaderString({ payload: body, secret });
    const req = { rawBody: Buffer.from(body) } as never;
    return controller.receive(req, signature);
  }

  beforeEach(() => {
    mockEnv.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
    stripe = new StripeService();
    store = new SubscriptionStatusStore();
    controller = new WebhooksController(
      stripe,
      new WebhooksService(new ProcessedEventsService(), store),
    );
  });

  it('accepts a correctly signed event and records the subscription status', () => {
    expect(deliver(subscriptionEvent('evt_1', 100, 'trialing'))).toEqual({ received: true });
    expect(store.get('cus_1')).toMatchObject({ status: 'trialing', lookupKey: 'basic_monthly' });
  });

  it('rejects an event signed with the wrong secret (400)', () => {
    expect(() => deliver(subscriptionEvent('evt_1', 100, 'active'), 'whsec_wrong')).toThrow(
      BadRequestException,
    );
    expect(store.get('cus_1')).toBeUndefined();
  });

  it('rejects a body that was changed after signing (400)', () => {
    const body = JSON.stringify(subscriptionEvent('evt_1', 100, 'trialing'));
    const signature = stripe.client.webhooks.generateTestHeaderString({
      payload: body,
      secret: mockEnv.STRIPE_WEBHOOK_SECRET,
    });
    const tampered = { rawBody: Buffer.from(body.replace('trialing', 'active')) } as never;
    expect(() => controller.receive(tampered, signature)).toThrow(BadRequestException);
  });

  it('refuses everything while the webhook secret is blank (503)', () => {
    mockEnv.STRIPE_WEBHOOK_SECRET = '';
    expect(() => controller.receive({ rawBody: Buffer.from('{}') } as never, 'sig')).toThrow(
      ServiceUnavailableException,
    );
  });

  it('handles a duplicate delivery only once', () => {
    deliver(subscriptionEvent('evt_1', 100, 'trialing'));
    deliver(subscriptionEvent('evt_2', 200, 'active'));
    // Same ID as the first event: must not roll the status back to trialing.
    deliver(subscriptionEvent('evt_1', 100, 'trialing'));
    expect(store.get('cus_1')?.status).toBe('active');
  });

  it('ignores an event older than the stored state (out-of-order delivery)', () => {
    deliver(subscriptionEvent('evt_new', 200, 'active'));
    deliver(subscriptionEvent('evt_old', 100, 'trialing'));
    expect(store.get('cus_1')?.status).toBe('active');
  });
});
