import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { StripeModule } from '../stripe/stripe.module.js';
import { SessionController } from './session.controller.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [StripeModule, EventsModule],
  controllers: [SessionController],
  providers: [SessionService],
})
export class SessionModule {}
