import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { CustomerId } from '../session/customer-id.decorator.js';
import { AccountService } from './account.service.js';

/** The confirm request carries only the preview's timestamp: never a price or an amount. */
const switchBody = z.object({ previewedAt: z.number().int().positive() });

/** Every route acts on the customer in the signed cookie; without it they return 401. */
@Controller('api/account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  /** GET /api/account: the current plan, status and dates, and whether annual is on offer. */
  @Get()
  get(@CustomerId() customerId: string) {
    return this.account.get(customerId);
  }

  /** GET /api/account/preview-annual: what switching to annual would charge today. */
  @Get('preview-annual')
  previewAnnual(@CustomerId() customerId: string) {
    return this.account.previewAnnual(customerId);
  }

  /** POST /api/account/switch-annual: makes the switch the customer just previewed. */
  @Post('switch-annual')
  @HttpCode(200)
  async switchAnnual(
    @CustomerId() customerId: string,
    @Body({ schema: switchBody }) body: z.infer<typeof switchBody>,
  ) {
    await this.account.switchToAnnual(customerId, body.previewedAt);
    return { switched: true };
  }

  /** POST /api/account/portal: a one-time link to Stripe's customer portal. */
  @Post('portal')
  @HttpCode(200)
  async portal(@CustomerId() customerId: string) {
    return { url: await this.account.portalUrl(customerId) };
  }
}
