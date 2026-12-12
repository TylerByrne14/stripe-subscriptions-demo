import { Module } from '@nestjs/common';
import { PricesModule } from '../prices/prices.module.js';
import { StripeModule } from '../stripe/stripe.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';

@Module({
  imports: [StripeModule, PricesModule],
  controllers: [CheckoutController],
  providers: [CheckoutService],
})
export class CheckoutModule {}
