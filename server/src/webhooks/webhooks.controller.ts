import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  type RawBodyRequest,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import type Stripe from 'stripe';
import { env } from '../config/env.js';
import { StripeService } from '../stripe/stripe.service.js';
import { WebhooksService } from './webhooks.service.js';

@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger('Webhooks');

  constructor(
    private readonly stripe: StripeService,
    private readonly webhooks: WebhooksService,
  ) {}

  /**
   * Stripe's webhook endpoint. Verifies the signature against the raw request bytes (main.ts
   * sets rawBody: true; a re-serialised JSON body would never match), then hands the event on.
   * Returns 200 quickly so Stripe doesn't time out and retry.
   */
  @Post('stripe')
  @HttpCode(200)
  receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ) {
    if (!env.STRIPE_WEBHOOK_SECRET) {
      // Not configured yet: refuse rather than accept unverified events.
      throw new ServiceUnavailableException('Webhook secret is not configured.');
    }
    if (!req.rawBody || !signature) {
      throw new BadRequestException('Missing body or Stripe-Signature header.');
    }

    let event: Stripe.Event;
    try {
      event = this.stripe.client.webhooks.constructEvent(
        req.rawBody,
        signature,
        env.STRIPE_WEBHOOK_SECRET,
      );
    } catch (error) {
      // Wrong secret, tampered body, or a replay outside Stripe's time tolerance.
      this.logger.warn(`Rejected webhook: ${error instanceof Error ? error.message : String(error)}`);
      throw new BadRequestException('Invalid Stripe signature.');
    }

    this.webhooks.handle(event);
    return { received: true };
  }
}
