import { Controller, Get } from '@nestjs/common';
import { TRIAL_PERIOD_DAYS } from '../config/plans.js';
import { PricesService } from './prices.service.js';

@Controller('api/prices')
export class PricesController {
  constructor(private readonly prices: PricesService) {}

  /** GET /api/prices: the 4 plan prices plus the trial length, for the pricing page. */
  @Get()
  async list() {
    return { trialPeriodDays: TRIAL_PERIOD_DAYS, prices: await this.prices.list() };
  }
}
