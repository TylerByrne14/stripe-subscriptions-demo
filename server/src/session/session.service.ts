import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { PLAN_LOOKUP_KEYS, type PlanLookupKey } from '../config/plans.js';
import { SubscriptionStatusStore } from '../events/subscription-status.store.js';
import { StripeService } from '../stripe/stripe.service.js';

/** What the return page shows. Only display values: never a price ID or customer ID. */
export type SessionView =
  | {
      state: 'trialing';
      planName: string;
      /** When the trial ends and the first charge happens, in Unix seconds. */
      firstChargeDate: number;
      /** The exact first charge, tax included, in the smallest currency unit. */
      firstChargeAmount: number;
      currency: string;
    }
  | {
      state: 'active';
      planName: string;
      amountPaid: number;
      taxPaid: number;
      currency: string;
      nextBillingDate: number;
    }
  /** Checkout is done but Stripe hasn't confirmed by webhook yet; the page asks again. */
  | { state: 'confirming'; planName: string }
  /** The payment is still clearing (e.g. a bank payment), or the subscription needs attention. */
  | { state: 'processing'; planName: string }
  /** The customer left Checkout before paying; the page links back to this plan. */
  | { state: 'open'; planName: string; lookupKey: PlanLookupKey | null }
  /** Expired, or no such session. */
  | { state: 'not_found' };

/** The view plus the customer to remember in the cookie, once the session is complete. */
export interface SessionResult {
  view: SessionView;
  customerId: string | null;
}

@Injectable()
export class SessionService {
  constructor(
    private readonly stripe: StripeService,
    private readonly subscriptions: SubscriptionStatusStore,
  ) {}

  /**
   * Reads a Checkout Session from Stripe and works out what the return page should show.
   * "Subscribed" comes only from the webhook store (rule 3); until a webhook has confirmed
   * this subscription, the state is `confirming`.
   */
  async get(sessionId: string): Promise<SessionResult> {
    let session: Stripe.Checkout.Session;
    try {
      session = await this.stripe.client.checkout.sessions.retrieve(sessionId, {
        // latest_invoice: the most recent charge, which is what the active state shows.
        expand: ['subscription.latest_invoice', 'line_items'],
      });
    } catch (error) {
      if (isMissing(error)) return { view: { state: 'not_found' }, customerId: null };
      throw error;
    }

    const lineItem = session.line_items?.data[0];
    // The line item's description is the product name, e.g. "Sightline Basic".
    const planName = lineItem?.description ?? 'Sightline';

    if (session.status === 'open') {
      return {
        view: { state: 'open', planName, lookupKey: toLookupKey(lineItem?.price?.lookup_key) },
        customerId: null,
      };
    }
    if (session.status !== 'complete') return { view: { state: 'not_found' }, customerId: null };

    const customerId = idOf(session.customer);
    const subscription = session.subscription as Stripe.Subscription | null;
    if (!customerId || !subscription) return { view: { state: 'not_found' }, customerId: null };

    // A complete session can still be waiting on the money, e.g. a bank payment.
    if (session.payment_status === 'unpaid') {
      return { view: { state: 'processing', planName }, customerId };
    }

    const confirmed = this.subscriptions.get(customerId);
    if (!confirmed || confirmed.subscriptionId !== subscription.id) {
      return { view: { state: 'confirming', planName }, customerId };
    }

    if (confirmed.status === 'trialing' && confirmed.trialEnd) {
      // Stripe's own preview of the invoice at the end of the trial, so the amount includes tax.
      const upcoming = await this.stripe.client.invoices.createPreview({
        subscription: subscription.id,
      });
      return {
        view: {
          state: 'trialing',
          planName,
          firstChargeDate: confirmed.trialEnd,
          firstChargeAmount: upcoming.total,
          currency: upcoming.currency,
        },
        customerId,
      };
    }

    if (confirmed.status === 'active') {
      // The latest invoice, not the session: if this checkout started a trial that has since
      // ended, the session says $0 but the customer has now paid the first period.
      const invoice = subscription.latest_invoice as Stripe.Invoice | null;
      return {
        view: {
          state: 'active',
          planName,
          amountPaid: invoice?.amount_paid ?? session.amount_total ?? 0,
          taxPaid: invoice
            ? (invoice.total_taxes ?? []).reduce((total, tax) => total + tax.amount, 0)
            : (session.total_details?.amount_tax ?? 0),
          currency: invoice?.currency ?? session.currency ?? 'usd',
          // The billing period lives on the subscription item in current API versions.
          nextBillingDate: subscription.items.data[0]?.current_period_end ?? 0,
        },
        customerId,
      };
    }

    // incomplete, past_due and the like: the webhook says it isn't settled yet.
    return { view: { state: 'processing', planName }, customerId };
  }
}

/** True when Stripe says the object doesn't exist (a made-up or other-account session ID). */
function isMissing(error: unknown): boolean {
  return error instanceof Stripe.errors.StripeInvalidRequestError && error.code === 'resource_missing';
}

/** Returns the lookup key only if it's one of ours, so the page never links to anything else. */
function toLookupKey(value: string | null | undefined): PlanLookupKey | null {
  return PLAN_LOOKUP_KEYS.find((key) => key === value) ?? null;
}

/** Stripe fields like customer can be an ID or an expanded object; this always gives the ID. */
function idOf(value: string | { id: string } | null): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}
