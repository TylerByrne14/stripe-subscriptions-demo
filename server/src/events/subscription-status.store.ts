import { Injectable } from '@nestjs/common';
import type Stripe from 'stripe';

/** What the app knows about a customer's subscription, as last confirmed by a webhook. */
export interface SubscriptionStatus {
  customerId: string;
  subscriptionId: string;
  status: Stripe.Subscription.Status;
  /** e.g. basic_monthly; null if the price has no lookup key. */
  lookupKey: string | null;
  /** Set when a cancel is scheduled (flexible billing mode uses this, not cancel_at_period_end). */
  cancelAt: number | null;
  trialEnd: number | null;
  /** event.created of the event that last wrote this entry, in Unix seconds. */
  asOf: number;
}

/**
 * Latest subscription status per customer, written only by verified webhooks. This is what
 * makes "subscribed" mean "Stripe confirmed it" rather than "the browser reached /return"
 * (plan rule 3). In memory, so it resets on redeploy; production would use Postgres.
 */
@Injectable()
export class SubscriptionStatusStore {
  private readonly byCustomer = new Map<string, SubscriptionStatus>();

  /** The last known subscription status for a customer, or undefined if no webhook has arrived yet. */
  get(customerId: string): SubscriptionStatus | undefined {
    return this.byCustomer.get(customerId);
  }

  /**
   * Stores the subscription's state from an event. Stripe doesn't guarantee delivery order, so
   * an event older than what's already stored is ignored instead of overwriting newer state.
   * Returns false when the event was stale.
   */
  record(subscription: Stripe.Subscription, eventCreated: number): boolean {
    const customerId =
      typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;

    const current = this.byCustomer.get(customerId);
    if (current && current.asOf > eventCreated) return false;

    this.byCustomer.set(customerId, {
      customerId,
      subscriptionId: subscription.id,
      status: subscription.status,
      lookupKey: subscription.items.data[0]?.price.lookup_key ?? null,
      cancelAt: subscription.cancel_at,
      trialEnd: subscription.trial_end,
      asOf: eventCreated,
    });
    return true;
  }
}
