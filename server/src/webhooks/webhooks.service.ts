import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { ProcessedEventsService } from '../events/processed-events.service.js';
import { SubscriptionStatusStore } from '../events/subscription-status.store.js';

/**
 * Acts on verified Stripe events. Signature checks happen in the controller; by the time an
 * event gets here it's known to be from Stripe.
 */
@Injectable()
export class WebhooksService {
  private readonly logger = new Logger('Webhooks');

  constructor(
    private readonly processed: ProcessedEventsService,
    private readonly subscriptions: SubscriptionStatusStore,
  ) {}

  /** Runs the handler for a verified event's type, skipping event IDs already handled. */
  handle(event: Stripe.Event): void {
    // Stripe can deliver the same event more than once; handle each ID only once (rule 4).
    if (this.processed.has(event.id)) {
      this.logger.log(`${event.type} ${event.id}: duplicate, skipped`);
      return;
    }

    // The typed union narrows event.data.object in each case.
    switch (event.type) {
      case 'checkout.session.completed':
        this.onCheckoutCompleted(event.data.object);
        break;

      // created arrives right after Checkout; updated covers trial → active, past_due,
      // paused (after retries run out) and scheduled cancels; deleted is the end.
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        this.onSubscriptionChanged(event);
        break;

      case 'invoice.payment_failed':
        this.onPaymentFailed(event.data.object);
        break;

      default:
        // Acknowledged so Stripe stops retrying; nothing to do for this type.
        this.logger.debug(`${event.type} ${event.id}: not handled`);
    }

    // Marked only after the handler ran without throwing. If it throws, the controller
    // returns 500 and Stripe retries the event later.
    this.processed.add(event.id);
  }

  /** Logs a finished sign-up. The subscription events carry the status, so nothing is stored here. */
  private onCheckoutCompleted(session: Stripe.Checkout.Session): void {
    this.logger.log(
      `Checkout completed: customer ${idOf(session.customer)}, subscription ` +
        `${idOf(session.subscription)}, payment_status ${session.payment_status}`,
    );
  }

  /** Saves the subscription's new state (unless the event is stale) and logs what changed. */
  private onSubscriptionChanged(
    event:
      | Stripe.CustomerSubscriptionCreatedEvent
      | Stripe.CustomerSubscriptionUpdatedEvent
      | Stripe.CustomerSubscriptionDeletedEvent,
  ): void {
    const subscription = event.data.object;
    const stored = this.subscriptions.record(subscription, event.created);
    if (!stored) {
      this.logger.log(`${event.type} ${event.id}: older than stored state, ignored`);
      return;
    }

    // previous_attributes lists only what changed, so a status change shows as "from → to".
    const previous = (event.data.previous_attributes as Partial<Stripe.Subscription> | undefined)
      ?.status;
    const change = previous ? `${previous} → ${subscription.status}` : subscription.status;
    const cancel = subscription.cancel_at
      ? `, cancels ${new Date(subscription.cancel_at * 1000).toISOString().slice(0, 10)}`
      : '';
    this.logger.log(
      `Subscription ${subscription.id} (${idOf(subscription.customer)}): ${change}${cancel}`,
    );
  }

  /**
   * Logs a warning when a renewal (or the first charge after a trial) fails, with the next
   * retry date. Smart Retries does the retrying; the app only reports it.
   */
  private onPaymentFailed(invoice: Stripe.Invoice): void {
    const retry = invoice.next_payment_attempt
      ? `Stripe retries on ${new Date(invoice.next_payment_attempt * 1000).toISOString().slice(0, 10)}`
      : 'no more automatic retries';
    this.logger.warn(
      `Payment failed: customer ${idOf(invoice.customer)}, ${formatAmount(invoice.amount_due, invoice.currency)}, ` +
        `attempt ${invoice.attempt_count}; ${retry}`,
    );
  }
}

/** Stripe fields like customer can be an ID or an expanded object; this always gives the ID. */
function idOf(value: string | { id: string } | null): string {
  if (!value) return 'none';
  return typeof value === 'string' ? value : value.id;
}

/** Formats an amount in the smallest currency unit for logs: (2000, 'usd') → "20.00 USD". */
function formatAmount(cents: number, currency: string): string {
  return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
}
