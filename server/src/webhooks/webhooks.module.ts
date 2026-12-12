import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { StripeModule } from '../stripe/stripe.module.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksService } from './webhooks.service.js';

@Module({
  imports: [StripeModule, EventsModule],
  controllers: [WebhooksController],
  providers: [WebhooksService],
})
export class WebhooksModule {}
