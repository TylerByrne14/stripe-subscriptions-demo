import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Stripe from 'stripe';
import { baseUrl } from '../config/base-url.js';
import { ANNUAL_SWITCH, isPlanLookupKey, planNameFor } from '../config/plans.js';
import { PricesService } from '../prices/prices.service.js';
import { StripeService } from '../stripe/stripe.service.js';

/** How old a preview may be when the customer confirms; older ones must be previewed again. */
const PREVIEW_VALID_SECONDS = 15 * 60;

/** What the account page shows. Read live from Stripe on every load. */
export interface AccountView {
  planName: string;
  interval: 'month' | 'year';
  status: Stripe.Subscription.Status;
  /** The plan's price before tax, smallest currency unit. */
  unitAmount: number;
  currency: string;
  /** Unix seconds; null when not trialing. */
  trialEnd: number | null;
  /** When the current period ends: the next renewal, unless a cancel is scheduled. */
  currentPeriodEnd: number;
  /** Set when the customer has cancelled; the subscription ends then. */
  cancelAt: number | null;
  /** Present only when switching to annual is possible right now. */
  annualOffer: { unitAmount: number; savingPercent: number } | null;
}

/** Stripe's preview of switching to annual right now. */
export interface AnnualPreview {
  /** What the customer pays today, tax included. */
  amountDue: number;
  /** Credit for the unused part of the monthly period (0 during a free trial). */
  credit: number;
  tax: number;
  currency: string;
  /** The annual price before tax. */
  annualAmount: number;
  /** When the first annual period ends, i.e. the next renewal. */
  renewsOn: number;
  /** When the preview was made (Unix seconds). Sent back on confirm to expire old previews. */
  previewedAt: number;
}

/** The customer's subscription with the parts every method needs. */
interface Current {
  subscription: Stripe.Subscription;
  item: Stripe.SubscriptionItem;
}

@Injectable()
export class AccountService {
  constructor(
    private readonly stripe: StripeService,
    private readonly prices: PricesService,
  ) {}

  /** The customer's current subscription as the account page shows it, including the annual offer. */
  async get(customerId: string): Promise<AccountView> {
    const { subscription, item } = await this.current(customerId);
    const annualPrice = await this.annualPriceIfSwitchable({ subscription, item });
    const monthly = item.price.unit_amount ?? 0;
    const annual = annualPrice?.unit_amount ?? 0;

    return {
      planName: planNameFor(lookupKeyOf(item)),
      interval: item.price.recurring?.interval === 'year' ? 'year' : 'month',
      status: subscription.status,
      unitAmount: monthly,
      currency: item.price.currency,
      trialEnd: subscription.trial_end,
      currentPeriodEnd: item.current_period_end,
      cancelAt: subscription.cancel_at,
      annualOffer: annualPrice
        ? { unitAmount: annual, savingPercent: Math.round((1 - annual / (monthly * 12)) * 100) }
        : null,
    };
  }

  /**
   * Asks Stripe what switching to annual right now would cost: the annual price, minus credit
   * for unused monthly time, plus tax. Nothing changes on the subscription.
   */
  async previewAnnual(customerId: string): Promise<AnnualPreview> {
    const current = await this.current(customerId);
    const annualPrice = await this.requireAnnualPrice(current);
    const previewedAt = Math.floor(Date.now() / 1000);

    const invoice = await this.stripe.client.invoices.createPreview({
      subscription: current.subscription.id,
      subscription_details: switchChanges(current, annualPrice),
    });

    const lines = invoice.lines.data;
    return {
      amountDue: invoice.amount_due,
      // Proration credits are the negative lines.
      credit: -sum(lines.filter((line) => line.amount < 0).map((line) => line.amount)),
      tax: sum((invoice.total_taxes ?? []).map((tax) => tax.amount)),
      currency: invoice.currency,
      annualAmount: annualPrice.unit_amount ?? 0,
      renewsOn: Math.max(...lines.map((line) => line.period.end)),
      previewedAt,
    };
  }

  /**
   * Switches the subscription to annual with the same change as the preview. With
   * `pending_if_incomplete`, a declined card leaves the plan unchanged instead of switching
   * with an unpaid invoice.
   *
   * Stripe doesn't allow `proration_date` together with a billing cycle reset, so the credit is
   * worked out at the moment of the switch. A preview is at most 15 minutes old, which moves
   * the credit by a fraction of a cent.
   */
  async switchToAnnual(customerId: string, previewedAt: number): Promise<void> {
    const age = Math.floor(Date.now() / 1000) - previewedAt;
    if (age < -60 || age > PREVIEW_VALID_SECONDS) {
      throw new BadRequestException('That preview has expired. Please preview the switch again.');
    }

    const current = await this.current(customerId);
    const annualPrice = await this.requireAnnualPrice(current);

    let updated: Stripe.Subscription;
    try {
      updated = await this.stripe.client.subscriptions.update(
        current.subscription.id,
        { ...switchChanges(current, annualPrice), payment_behavior: 'pending_if_incomplete' },
        // A double click or a retried request for the same preview can't switch (and charge) twice.
        { idempotencyKey: `switch-annual:${current.subscription.id}:${previewedAt}` },
      );
    } catch (error) {
      if (error instanceof Stripe.errors.StripeCardError) throw paymentFailed();
      throw error;
    }

    // A pending update means the payment didn't go through, so Stripe kept the monthly plan.
    if (updated.pending_update) throw paymentFailed();
  }

  /** Creates a customer portal session (card, cancelling, invoices) and returns its URL. */
  async portalUrl(customerId: string): Promise<string> {
    const session = await this.stripe.client.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${baseUrl()}/account`,
    });
    return session.url;
  }

  /** The customer's most recent subscription. Each Checkout creates a new customer, so there's one. */
  private async current(customerId: string): Promise<Current> {
    const { data } = await this.stripe.client.subscriptions.list({
      customer: customerId,
      status: 'all',
      limit: 1,
    });
    const subscription = data[0];
    const item = subscription?.items.data[0];
    if (!subscription || !item) throw new NotFoundException('No subscription found.');
    return { subscription, item };
  }

  /**
   * The annual price to switch to, or null when switching isn't possible: the plan is already
   * annual, it isn't live (cancelled, unpaid), or a cancel is scheduled.
   */
  private async annualPriceIfSwitchable({ subscription, item }: Current): Promise<Stripe.Price | null> {
    const target = ANNUAL_SWITCH[lookupKeyOf(item)];
    const live = subscription.status === 'trialing' || subscription.status === 'active';
    if (!target || !live || subscription.cancel_at) return null;
    return this.prices.findByLookupKey(target);
  }

  /** Like annualPriceIfSwitchable, but a 409 when switching isn't possible. */
  private async requireAnnualPrice(current: Current): Promise<Stripe.Price> {
    const price = await this.annualPriceIfSwitchable(current);
    if (!price) throw new ConflictException("This subscription can't be switched to annual.");
    return price;
  }
}

/**
 * The change itself, shared by the preview and the real switch so they can't drift apart:
 * swap the item's price, start the annual period now and invoice the difference at once.
 * A trialing customer's trial ends now too, so the annual charge happens today.
 */
function switchChanges({ subscription, item }: Current, annualPrice: Stripe.Price) {
  return {
    items: [{ id: item.id, price: annualPrice.id }],
    // An object in this API version (older versions took the string 'now').
    billing_cycle_anchor: { type: 'now' as const },
    proration_behavior: 'always_invoice' as const,
    ...(subscription.status === 'trialing' && { trial_end: 'now' as const }),
  };
}

/** The item's lookup key, checked against our allow-list. */
function lookupKeyOf(item: Stripe.SubscriptionItem) {
  const key = item.price.lookup_key;
  if (!isPlanLookupKey(key)) throw new NotFoundException('This subscription is not a Sightline plan.');
  return key;
}

/** Adds up a list of amounts. */
function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** The 402 returned when the switch's payment fails; the plan stays monthly. */
function paymentFailed(): HttpException {
  return new HttpException(
    "Your payment didn't go through, so your plan hasn't changed. Update your card in Manage billing and try again.",
    HttpStatus.PAYMENT_REQUIRED,
  );
}
