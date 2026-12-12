import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { env } from '../config/env.js';
import { PLAN_LOOKUP_KEYS } from '../config/plans.js';
import { CheckoutService } from './checkout.service.js';

/** The allow-list as a schema: anything but one of the 4 lookup keys is a 400 (rule 2). */
const createCheckoutBody = z.object({ lookupKey: z.enum(PLAN_LOOKUP_KEYS) });

@Controller('api')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  /**
   * GET /api/config: the publishable key Stripe.js needs in the browser. It's safe to expose;
   * the secret key never leaves the server.
   */
  @Get('config')
  config() {
    return { publishableKey: env.STRIPE_PUBLISHABLE_KEY };
  }

  /** POST /api/checkout: starts an embedded Checkout Session and returns its client secret. */
  @Post('checkout')
  async create(@Body({ schema: createCheckoutBody }) body: z.infer<typeof createCheckoutBody>) {
    return { clientSecret: await this.checkout.createSession(body.lookupKey) };
  }
}
