import { Module } from '@nestjs/common';
import { PricesModule } from '../prices/prices.module.js';
import { StripeModule } from '../stripe/stripe.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';

@Module({
  imports: [StripeModule, PricesModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
