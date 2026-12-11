import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { env } from '../config/env.js';

/**
 * Pinned from day one so a Stripe-side release can never change behaviour
 * underneath the demo. stripe@23 ships with this same version, so the types
 * match the wire format exactly.
 */
export const STRIPE_API_VERSION = '2026-11-18.endive';

@Injectable()
export class StripeService {
  /** The one Stripe client for the whole server. */
  readonly client = new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: STRIPE_API_VERSION,
    appInfo: { name: 'Sightline subscriptions demo' },
  });
}
